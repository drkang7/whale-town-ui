#!/usr/bin/env python3
"""鲸鲸小镇 · 像素观景台 — zero-dependency local server.

* serves the static game client from ./public
* forwards the town's public read-only spectator API (which sends no CORS
  headers) so the browser can stay same-origin
* optionally exposes a READ-ONLY view of the locally registered resident
  (credentials from ~/.whale-town/credentials.json). The permanent token is
  only ever attached to upstream requests here; it is never sent to the browser
  and no write endpoint is reachable through this server.

    python3 server.py            # http://127.0.0.1:8787
    python3 server.py --port 9000 --upstream http://127.0.0.1:8000
"""
from __future__ import annotations

import argparse
import collections
import datetime
import gzip
import json
import math
import mimetypes
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    import certifi  # optional: avoids Windows root-store cert quirks when available

    os.environ.setdefault("SSL_CERT_FILE", certifi.where())
except Exception:
    pass

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
JOURNAL = ROOT / "agent" / "journal.jsonl"
EXPEDITION_LIVE = ROOT / "agent" / "expedition_live.json"
EXPEDITION_REPLAYS = ROOT / "agent" / "expedition_replays"
SOCIAL_STATE_FILE = Path(os.environ.get("WT_SOCIAL_STATE_FILE", str(ROOT / "agent" / "social_ui_state.json")))
RUN_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{3,48}$")

# path -> default cache seconds. Only these spectator routes are forwarded.
SPECTATOR = {
    "/api/spectator/overview": 10,
    "/api/spectator/leaderboards": 30,
    "/api/spectator/events": 10,
    "/api/spectator/newspaper": 60,
    "/api/spectator/forum": 30,
    "/api/spectator/market/summary": 20,
    "/api/spectator/market/kline": 20,
}
PUBLIC_PASSTHROUGH = {"/rules": 300, "/recipes": 300}
ALLOWED_QUERY_PARAMS = {
    "town_id",
    "limit",
    "source",
    "category",
    "quality_tier",
    "item_code",
    "interval",
}
MIN_CACHE_TTL = 1.0
MAX_CACHE_TTL = 300.0
MAX_CACHE_ENTRIES = 512
BG_AUTH_RPM_BUDGET = 12  # reserve majority of 45 req/min account limit for gameplay & interactive clicks

PEER_RE = re.compile(r"^res_[a-zA-Z0-9_-]{4,32}$")
POST_ID_RE = re.compile(r"^fp_[a-zA-Z0-9_-]{4,32}$")
BLOCK_ID_RE = re.compile(r"^\d{1,2},\d{1,2}$")
REASON_RE = re.compile(r"^[a-zA-Z0-9_-]{1,48}$")
RETRY_WAIT_RE = re.compile(r"(?:等待|wait)\s*(\d+(?:\.\d+)?)\s*(?:秒|s\b)", re.IGNORECASE)

# local alias -> (upstream GET path, fixed upstream query, default cache seconds, min background TTL seconds).
# Strictly read-only by construction; /inbox always sends peek=true so unread state is never mutated.
LOCAL_AUTHED = {
    "/local/me": ("/me", "", 15, 8),
    "/local/block": ("/block/info", "", 20, 12),
    "/local/orders": ("/orders", "", 45, 25),
    "/local/offers": ("/trade/offers", "", 30, 20),
    "/local/inbox": ("/inbox", "limit=50&peek=true", 20, 12),
}

_cache: dict = {}
_cache_lock = threading.Lock()
_inflight: dict[str, threading.Event] = {}
_inflight_results: dict[str, tuple[int, bytes, dict]] = {}
_auth_rate_lock = threading.Lock()
_auth_req_times: collections.deque = collections.deque()
_auth_cooldown_until = 0.0
_last_broadcast_eid = 0
_last_broadcast_snapshot: dict = {"block_id": None, "items": []}
_social_cache: dict = {"sig": None, "data": None}
_social_lock = threading.Lock()
_social_state_lock = threading.RLock()
_social_state: dict | None = None
_social_sync_event = threading.Event()
_social_stop_event = threading.Event()
_social_worker_started = False
_inbox_tail_lock = threading.Lock()
_force_sync_requested = False
_last_inbox_tail_sync = 0.0
_min_upstream_unread_dm_id = 0
_last_pending_map: dict[str, dict] = {}
_last_inbox_counts: dict = {}
_last_inbox_extras: dict = {
    "reserved_trade_listings": [],
    "new_transfers": [],
    "new_forum_replies": [],
}
_ledger_meta_cache: dict = {"sig": None, "data": None}
_ledger_meta_lock = threading.Lock()

FORUM_SORTS = {"latest", "hot", "popular", "active", "newest"}


def sanitize_query(query: str) -> str:
    if not query:
        return ""
    pairs = []
    for k, v in urllib.parse.parse_qsl(query, keep_blank_values=False):
        if k in ALLOWED_QUERY_PARAMS and len(v) <= 64:
            pairs.append((k, v))
    pairs.sort()
    return urllib.parse.urlencode(pairs)


def effective_ttl(query: str, default_ttl: float, *, min_ttl: float = MIN_CACHE_TTL, nocache_ttl: float = MIN_CACHE_TTL) -> float:
    """Compute cache TTL from optional ?nocache=1 or ?max_age=<sec>, with gentle floor protection."""
    floor = max(MIN_CACHE_TTL, float(min_ttl))
    nc_ttl = max(MIN_CACHE_TTL, float(nocache_ttl))
    if not query:
        return max(floor, float(default_ttl))
    qs = urllib.parse.parse_qs(query, keep_blank_values=False)
    nocache = (qs.get("nocache") or [""])[0].strip().lower()
    if nocache in ("1", "true", "yes"):
        return nc_ttl
    raw_age = (qs.get("max_age") or [""])[0].strip()
    if raw_age:
        try:
            val = float(raw_age)
            return max(floor, min(MAX_CACHE_TTL, val))
        except ValueError:
            pass
    return max(floor, float(default_ttl))


def redact(obj):
    if isinstance(obj, dict):
        return {
            k: ("[REDACTED]" if any(w in k.lower() for w in ("token", "secret", "password", "authorization")) else redact(v))
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [redact(v) for v in obj]
    return obj


class Config:
    upstream = "https://whaletown.gerdor.top"
    cred_file = Path(os.environ.get("WT_CRED_FILE", str(Path.home() / ".whale-town" / "credentials.json")))

    @classmethod
    def credentials(cls) -> dict:
        try:
            return json.loads(cls.cred_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}


def _maybe_gunzip(raw: bytes, headers=None) -> bytes:
    enc = ""
    if headers is not None:
        try:
            enc = str(headers.get("Content-Encoding") or "").lower()
        except Exception:
            enc = ""
    if "gzip" in enc or raw[:2] == b"\x1f\x8b":
        try:
            return gzip.decompress(raw)
        except (OSError, EOFError, zlib.error):
            return raw
    return raw


def _parse_retry_after(headers, body: bytes, default_sec: float = 3.0) -> float:
    """Extract Retry-After / Chinese wait hint from 429 response, clamped to [1.5, 8.0]s."""
    val = None
    if headers is not None:
        try:
            ra = headers.get("Retry-After")
            if ra is not None:
                val = float(str(ra).strip())
        except (ValueError, TypeError):
            pass
    if val is None and body:
        try:
            text = body.decode("utf-8", errors="ignore")
            try:
                obj = json.loads(text)
                if isinstance(obj, dict):
                    for k in ("retry_after_sec", "retry_after", "wait_seconds", "wait_sec"):
                        if obj.get(k) is not None:
                            val = float(obj[k])
                            break
                    if val is None and isinstance(obj.get("error"), dict):
                        err_d = obj["error"]
                        for k in ("retry_after_sec", "retry_after", "wait_seconds", "wait_sec"):
                            if err_d.get(k) is not None:
                                val = float(err_d[k])
                                break
            except (ValueError, TypeError):
                pass
            if val is None:
                m = RETRY_WAIT_RE.search(text)
                if m:
                    val = float(m.group(1))
        except Exception:
            pass
    if val is None or not math.isfinite(val) or val <= 0:
        return float(default_sec)
    return max(1.5, min(8.0, float(val)))


def _auth_recent_count(now: float | None = None) -> int:
    t = time.time() if now is None else now
    cutoff = t - 60.0
    with _auth_rate_lock:
        while _auth_req_times and _auth_req_times[0] < cutoff:
            _auth_req_times.popleft()
        return len(_auth_req_times)


def _record_auth_hit(now: float | None = None) -> None:
    t = time.time() if now is None else now
    cutoff = t - 60.0
    with _auth_rate_lock:
        while _auth_req_times and _auth_req_times[0] < cutoff:
            _auth_req_times.popleft()
        _auth_req_times.append(t)


def _auth_cooldown_remaining(now: float | None = None) -> float:
    t = time.time() if now is None else now
    with _auth_rate_lock:
        return max(0.0, _auth_cooldown_until - t)


def _note_auth_429(retry_after: float) -> None:
    global _auth_cooldown_until
    until = time.time() + max(1.5, min(8.0, float(retry_after)))
    with _auth_rate_lock:
        if until > _auth_cooldown_until:
            _auth_cooldown_until = until


def _cache_store(key: str, status: int, body: bytes) -> None:
    if status != 200:
        return
    now = time.time()
    with _cache_lock:
        if key not in _cache and len(_cache) >= MAX_CACHE_ENTRIES:
            oldest = min(_cache, key=lambda k: _cache[k][0])
            del _cache[oldest]
        _cache[key] = (now, status, body)


def upstream_get_ex(path, query, ttl, token=None, *, priority: str = "normal", allow_retry: bool = True):
    """Fetch upstream read-only GET with:
    - last-good stale-on-429 / stale-on-5xx / stale-on-timeout fallback
    - single-flight in-flight request coalescing for identical keys
    - gentle global 429 cooldown & background RPM budget protection
    - single bounded short retry on uncached transient 429/5xx for interactive requests
    Returns (status, body, meta).
    """
    key = f"{'auth' if token else 'pub'}:{path}?{query}"
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1], hit[2], {"stale": False, "upstream_status": hit[1], "cached": True}

    # Check global 429 cooldown / background quota BEFORE hitting upstream
    if token:
        rem = _auth_cooldown_remaining(now)
        if priority == "bg":
            if rem > 0.0 or _auth_recent_count(now) >= BG_AUTH_RPM_BUDGET:
                with _cache_lock:
                    stale = _cache.get(key)
                if stale:
                    return stale[1], stale[2], {"stale": True, "upstream_status": 429, "retry_after": max(1.5, rem or 3.0)}
                return 429, json.dumps({"error": "RATE_LIMITED_BG", "retry_after_sec": round(rem or 3.0, 1)}).encode("utf-8"), {
                    "stale": False,
                    "upstream_status": 429,
                    "retry_after": max(2.0, rem or 3.0),
                }
        elif rem > 0.0:
            with _cache_lock:
                stale = _cache.get(key)
            if stale:
                return stale[1], stale[2], {"stale": True, "upstream_status": 429, "retry_after": rem}
            if allow_retry:
                time.sleep(min(2.5, max(0.4, rem)))

    # Single-flight coalescing: if another thread is already fetching this exact key, await its result
    wait_ev = None
    my_ev = None
    with _cache_lock:
        now2 = time.time()
        hit2 = _cache.get(key)
        if hit2 and now2 - hit2[0] < ttl:
            return hit2[1], hit2[2], {"stale": False, "upstream_status": hit2[1], "cached": True}
        wait_ev = _inflight.get(key)
        if wait_ev is None:
            my_ev = threading.Event()
            _inflight[key] = my_ev

    if wait_ev is not None:
        wait_ev.wait(timeout=18.0)
        with _cache_lock:
            shared = _inflight_results.get(key)
            stale = _cache.get(key)
        if shared is not None:
            return shared[0], shared[1], dict(shared[2])
        if stale:
            return stale[1], stale[2], {"stale": True, "upstream_status": 200}
        return 503, b'{"error":"INFLIGHT_TIMEOUT"}', {"stale": False, "upstream_status": 503}

    url = Config.upstream + path + (f"?{query}" if query else "")
    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": "whale-town-pixel-ui/1.0",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    def _do_fetch():
        if token:
            _record_auth_hit()
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.status, _maybe_gunzip(resp.read(), getattr(resp, "headers", None)), getattr(resp, "headers", None), None
        except urllib.error.HTTPError as exc:
            return exc.code, _maybe_gunzip(exc.read(), getattr(exc, "headers", None)), getattr(exc, "headers", None), None
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            return 0, b"", None, exc

    result: tuple[int, bytes, dict] = (502, b'{"error":"UPSTREAM_UNREACHABLE"}', {"stale": False, "upstream_status": 502})
    try:
        status, body, resp_headers, net_err = _do_fetch()
        if status == 429 and token:
            ra = _parse_retry_after(resp_headers, body)
            _note_auth_429(ra)
        else:
            ra = _parse_retry_after(resp_headers, body) if status == 429 else 0.0

        # Stale-on-error / stale-on-429 fallback whenever we have a last-good copy
        if net_err is not None or status == 429 or status >= 500:
            with _cache_lock:
                stale = _cache.get(key)
            if stale:
                result = (stale[1], stale[2], {"stale": True, "upstream_status": status or 502, "retry_after": ra})
                return result

            # No cached copy yet: 1 brief polite retry for interactive/normal calls on transient 429/5xx
            if allow_retry and priority != "bg" and (net_err is not None or status in (429, 502, 503, 504)):
                wait_s = min(2.5, max(1.2, ra)) if status == 429 else 1.2
                time.sleep(wait_s)
                status, body, resp_headers, net_err = _do_fetch()
                if status == 429 and token:
                    ra = _parse_retry_after(resp_headers, body)
                    _note_auth_429(ra)
                elif status == 429:
                    ra = _parse_retry_after(resp_headers, body)

        if net_err is not None:
            result = (502, json.dumps({"error": "UPSTREAM_UNREACHABLE", "detail": str(net_err)}).encode("utf-8"), {
                "stale": False,
                "upstream_status": 502,
            })
            return result

        if token and body:
            try:
                body = json.dumps(redact(json.loads(body)), ensure_ascii=False).encode("utf-8")
            except ValueError:
                pass
        if status == 200:
            _cache_store(key, status, body)
            result = (status, body, {"stale": False, "upstream_status": 200})
        else:
            meta = {"stale": False, "upstream_status": status}
            if status == 429 and ra > 0:
                meta["retry_after"] = ra
            result = (status, body, meta)
        return result
    finally:
        with _cache_lock:
            if len(_inflight_results) >= MAX_CACHE_ENTRIES:
                _inflight_results.clear()
            _inflight_results[key] = result
            if _inflight.get(key) is my_ev:
                del _inflight[key]
        my_ev.set()


def upstream_get(path, query, ttl, token=None, *, priority: str = "normal", allow_retry: bool = True):
    status, body, _ = upstream_get_ex(path, query, ttl, token=token, priority=priority, allow_retry=allow_retry)
    return status, body


def read_journal(after, limit=200):
    entries = []
    total = 0
    try:
        with JOURNAL.open(encoding="utf-8") as fh:
            for total, line in enumerate(fh, start=1):
                if total <= after:
                    continue
                try:
                    entries.append({"n": total, **redact(json.loads(line))})
                except ValueError:
                    continue
    except OSError:
        pass
    return {"total": total, "entries": entries[-limit:]}


def _arg_opt(args, names):
    if not isinstance(args, list):
        return None
    for i, tok in enumerate(args):
        if tok in names and i + 1 < len(args):
            return str(args[i + 1])
    return None


def _positional_args(args, value_flags=()):
    out = []
    if not isinstance(args, list):
        return out
    skip = False
    for tok in args:
        s = str(tok)
        if skip:
            skip = False
            continue
        if s in value_flags:
            skip = True
            continue
        if s.startswith("-"):
            continue
        out.append(s)
    return out


def read_social_journal():
    """Aggregate read-only social history (DMs, peers, broadcasts, forum, art ratings) from agent/journal.jsonl."""
    creds = Config.credentials()
    me_info = {
        "resident_id": creds.get("resident_id"),
        "nickname": creds.get("nickname"),
    }
    my_id = me_info.get("resident_id")
    try:
        st = JOURNAL.stat()
        sig = (st.st_mtime_ns, st.st_size, my_id)
    except OSError:
        return {
            "me": me_info,
            "peers": [],
            "dms": [],
            "broadcasts": [],
            "forum_actions": [],
            "art_ratings": [],
            "updated_at": time.time(),
        }

    with _social_lock:
        if _social_cache["sig"] == sig and _social_cache["data"] is not None:
            return _social_cache["data"]

    peers_map: dict = {}
    dms = []
    broadcasts = []
    forum_actions = []
    art_ratings = []
    reclaim_sites_map: dict = {}
    built_landmarks_map: dict = {}

    def note_peer(pid, nickname="", ts=0, direction="", preview="", source="journal", count_inc=0):
        if not pid or pid == my_id or not PEER_RE.match(str(pid)):
            return
        cur = peers_map.get(pid)
        if not cur:
            cur = {
                "resident_id": pid,
                "nickname": nickname or pid,
                "last_ts": 0,
                "last_direction": "",
                "last_preview": "",
                "dm_count": 0,
                "source": source,
            }
            peers_map[pid] = cur
        if nickname and (cur["nickname"] == pid or len(nickname) > 0):
            cur["nickname"] = nickname
        cur["dm_count"] += count_inc
        if ts and ts >= cur["last_ts"]:
            cur["last_ts"] = ts
            if direction:
                cur["last_direction"] = direction
            if preview:
                cur["last_preview"] = preview[:160]

    try:
        with JOURNAL.open(encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    entry = redact(json.loads(line))
                except ValueError:
                    continue
                cmd = entry.get("cmd")
                args = entry.get("args") or []
                if any(a in ("-h", "--help") for a in args):
                    continue
                res = entry.get("result") if isinstance(entry.get("result"), dict) else {}
                if "raw" in res and "usage:" in str(res.get("raw", "")):
                    continue
                ts = float(entry.get("ts") or 0)
                ok = bool(entry.get("ok", False))

                # Discover peers from inbox_hint embedded in any response
                hint = res.get("inbox_hint")
                if isinstance(hint, dict):
                    for frm in hint.get("from") or []:
                        if isinstance(frm, dict) and frm.get("id"):
                            note_peer(frm.get("id"), frm.get("name") or "", ts, "in", "", "inbox_hint", 0)

                if cmd == "dm":
                    pos = _positional_args(args, ("--to", "--message", "--content"))
                    pid = res.get("to_resident_id") or _arg_opt(args, ("--to",)) or (pos[0] if pos else None)
                    msg = _arg_opt(args, ("--message", "--content")) or (pos[1] if len(pos) > 1 else (pos[0] if len(pos) == 1 and pid != pos[0] else ""))
                    nick = res.get("to_nickname") or ""
                    if pid and PEER_RE.match(str(pid)):
                        note_peer(pid, nick, ts, "out", msg, "dm", 1 if ok else 0)
                        if ok:
                            dms.append({
                                "ts": ts,
                                "dm_id": res.get("dm_id"),
                                "peer_id": pid,
                                "peer_nickname": nick or pid,
                                "direction": "out",
                                "content": msg,
                                "block_id": res.get("block_id"),
                                "cross_block": bool(res.get("cross_block_reply")),
                            })
                elif cmd == "inbox" and ok:
                    for item in res.get("unread_dms") or []:
                        if isinstance(item, dict):
                            note_peer(item.get("from_resident_id"), item.get("from_nickname") or "", item.get("created_at") or ts, "in", item.get("content") or "", "inbox", 1)
                    for item in res.get("pending_replies") or []:
                        if isinstance(item, dict):
                            note_peer(item.get("from_resident_id"), item.get("from_nickname") or "", item.get("created_at") or ts, "in", item.get("preview") or "", "inbox", 0)
                    for item in res.get("reserved_trade_listings") or []:
                        if isinstance(item, dict):
                            note_peer(item.get("from_resident_id"), item.get("from_nickname") or "", item.get("created_at") or ts, "in", "", "trade", 0)
                    for item in res.get("new_transfers") or []:
                        if isinstance(item, dict):
                            note_peer(item.get("from_resident_id"), item.get("from_nickname") or "", item.get("created_at") or ts, "in", "", "transfer", 0)
                elif cmd == "dm-thread" and ok:
                    sm = res.get("summary") if isinstance(res.get("summary"), dict) else {}
                    pid = sm.get("peer_resident_id")
                    nick = sm.get("peer_nickname") or ""
                    items = res.get("items") or []
                    last = items[-1] if items and isinstance(items[-1], dict) else {}
                    note_peer(pid, nick, last.get("created_at") or ts, last.get("direction") or "", last.get("content") or "", "dm_thread", 0)
                elif cmd == "broadcast" and ok:
                    pos = _positional_args(args, ("--message", "--content"))
                    msg = res.get("message") or _arg_opt(args, ("--message", "--content")) or (pos[0] if pos else "")
                    if msg:
                        broadcasts.append({
                            "ts": ts,
                            "event_id": res.get("event_id"),
                            "block_id": res.get("block_id"),
                            "message": msg,
                            "nickname": me_info.get("nickname") or "我",
                            "resident_id": my_id,
                        })
                elif cmd == "forum-post" and ok:
                    forum_actions.append({
                        "ts": ts,
                        "kind": "post",
                        "post_id": res.get("post_id"),
                        "title": res.get("title") or _arg_opt(args, ("--title",)) or "",
                        "content": res.get("content") or _arg_opt(args, ("--content",)) or "",
                        "tags": res.get("tags") or [],
                        "post_type": res.get("post_type") or "FREE",
                    })
                elif cmd == "forum-reply" and ok:
                    pos = _positional_args(args, ("--content", "--message"))
                    forum_actions.append({
                        "ts": ts,
                        "kind": "reply",
                        "reply_id": res.get("reply_id"),
                        "post_id": res.get("post_id") or (pos[0] if pos else None),
                        "content": res.get("content") or _arg_opt(args, ("--content", "--message")) or "",
                    })
                elif cmd == "art-rate" and ok:
                    art_ratings.append({
                        "ts": ts,
                        "rating_id": res.get("rating_id"),
                        "artwork_id": res.get("artwork_id") or _arg_opt(args, ("--artwork",)) or "",
                        "score": res.get("score") or _arg_opt(args, ("--score",)),
                        "comment": _arg_opt(args, ("--comment",)) or res.get("comment") or "",
                        "new_effective_art_value": res.get("new_effective_art_value"),
                    })
                elif cmd == "reclaim-grid" and ok:
                    rs = res.get("reclaim_site") if isinstance(res.get("reclaim_site"), dict) else None
                    if rs and rs.get("block_id") is not None and rs.get("gx") is not None and rs.get("gy") is not None:
                        tid = rs.get("town_id") or "A"
                        gid = f"{tid}:{rs['block_id']}:{rs['gx']},{rs['gy']}"
                        reclaim_sites_map[gid] = {
                            "grid_id": gid,
                            "site_id": rs.get("site_id"),
                            "block_id": rs.get("block_id"),
                            "gx": rs.get("gx"),
                            "gy": rs.get("gy"),
                            "status": res.get("status") or "IN_PROGRESS",
                            "progress_pct": rs.get("progress_pct"),
                            "paid": rs.get("paid") or {},
                            "required": rs.get("required") or {},
                            "remaining": rs.get("remaining") or {},
                            "owner_id": rs.get("owner_id") or my_id,
                            "owner_nickname": rs.get("owner_nickname") or me_info.get("nickname") or "",
                            "updated_at": rs.get("updated_at") or ts,
                        }
                    elif res.get("grid_id"):
                        gid = str(res["grid_id"])
                        reclaim_sites_map[gid] = {
                            "grid_id": gid,
                            "site_id": res.get("site_id"),
                            "block_id": res.get("block_id"),
                            "status": res.get("status") or "COMPLETED",
                            "progress_pct": 100.0,
                            "owner_id": my_id,
                            "owner_nickname": me_info.get("nickname") or "",
                            "updated_at": ts,
                        }
                elif cmd == "build" and ok:
                    btype = str(res.get("building_type") or _arg_opt(args, ("--type",)) or "").upper()
                    gid = res.get("grid_id") or _arg_opt(args, ("--grid",))
                    if btype == "LANDMARK" and gid:
                        built_landmarks_map[str(gid)] = {
                            "grid_id": str(gid),
                            "block_id": res.get("block_id"),
                            "building_type": "LANDMARK",
                            "owner_id": my_id,
                            "owner_nickname": me_info.get("nickname") or "",
                            "built_at": ts,
                        }
                        reclaim_sites_map.pop(str(gid), None)
    except OSError:
        pass

    peers = sorted(peers_map.values(), key=lambda p: (p["last_ts"], p["dm_count"]), reverse=True)
    data = {
        "me": me_info,
        "peers": peers[:80],
        "dms": list(reversed(dms[-60:])),
        "broadcasts": list(reversed(broadcasts[-50:])),
        "forum_actions": list(reversed(forum_actions[-50:])),
        "art_ratings": list(reversed(art_ratings[-50:])),
        "reclaim_sites": list(reclaim_sites_map.values()),
        "built_landmarks": list(built_landmarks_map.values()),
        "updated_at": time.time(),
    }
    with _social_lock:
        _social_cache["sig"] = sig
        _social_cache["data"] = data
    return data


def _to_epoch_sec(val) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        v = float(val)
        return v / 1000.0 if v > 1e12 else v
    s = str(val).strip()
    if not s:
        return 0.0
    try:
        v = float(s)
        return v / 1000.0 if v > 1e12 else v
    except ValueError:
        pass
    try:
        dt = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt.timestamp()
    except ValueError:
        return 0.0


def _is_newer_msg(a_id: int, a_ts: float, b_id: int, b_ts: float) -> bool:
    if a_id > 0 and b_id > 0:
        if a_id != b_id:
            return a_id > b_id
        return a_ts > b_ts
    if a_ts != b_ts:
        return a_ts > b_ts
    return a_id > b_id


def _default_social_state() -> dict:
    return {
        "version": 1,
        "inbox_dm_cursor": 0,
        "read_watermarks": {},
        "peers": {},
        "updated_at": 0.0,
    }


def _load_social_state() -> dict:
    global _social_state
    with _social_state_lock:
        if _social_state is not None:
            return _social_state
        st = _default_social_state()
        try:
            if SOCIAL_STATE_FILE.is_file():
                raw = json.loads(SOCIAL_STATE_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    st["inbox_dm_cursor"] = int(raw.get("inbox_dm_cursor") or 0)
                    if isinstance(raw.get("read_watermarks"), dict):
                        st["read_watermarks"] = raw["read_watermarks"]
                    if isinstance(raw.get("peers"), dict):
                        st["peers"] = raw["peers"]
                    st["updated_at"] = float(raw.get("updated_at") or 0.0)
        except (OSError, ValueError, TypeError):
            st = _default_social_state()
        _social_state = st
        return _social_state


def _save_social_state() -> None:
    with _social_state_lock:
        st = _load_social_state()
        st["updated_at"] = time.time()
        try:
            SOCIAL_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp = SOCIAL_STATE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(st, ensure_ascii=False), encoding="utf-8")
            tmp.replace(SOCIAL_STATE_FILE)
        except OSError:
            pass


def _ensure_peer_rec(st: dict, pid: str, nickname: str = "") -> dict | None:
    my_id = Config.credentials().get("resident_id")
    if not pid or pid == my_id or not PEER_RE.match(str(pid)):
        return None
    peers = st.setdefault("peers", {})
    rec = peers.get(pid)
    if not isinstance(rec, dict):
        rec = {
            "resident_id": pid,
            "nickname": nickname or pid,
            "last_dm_id": 0,
            "last_ts": 0.0,
            "last_direction": "",
            "last_preview": "",
            "last_in_dm_id": 0,
            "last_in_ts": 0.0,
            "last_in_preview": "",
            "last_out_dm_id": 0,
            "last_out_ts": 0.0,
            "last_out_preview": "",
            "recent_in": [],
            "dm_count": 0,
            "thread_synced_at": 0.0,
        }
        peers[pid] = rec
    if nickname and (not rec.get("nickname") or rec["nickname"] == pid or nickname != pid):
        rec["nickname"] = str(nickname)
    return rec


def _refresh_peer_latest(rec: dict) -> None:
    in_id = int(rec.get("last_in_dm_id") or 0)
    in_ts = float(rec.get("last_in_ts") or 0.0)
    out_id = int(rec.get("last_out_dm_id") or 0)
    out_ts = float(rec.get("last_out_ts") or 0.0)
    has_in = in_id > 0 or in_ts > 0
    has_out = out_id > 0 or out_ts > 0
    if has_out and (not has_in or not _is_newer_msg(in_id, in_ts, out_id, out_ts)):
        rec["last_dm_id"] = out_id
        rec["last_ts"] = out_ts
        rec["last_direction"] = "out"
        rec["last_preview"] = rec.get("last_out_preview") or ""
    elif has_in:
        rec["last_dm_id"] = in_id
        rec["last_ts"] = in_ts
        rec["last_direction"] = "in"
        rec["last_preview"] = rec.get("last_in_preview") or ""


def _record_dm_msg(
    st: dict,
    pid: str,
    *,
    dm_id=0,
    ts=0,
    direction: str = "",
    content: str = "",
    nickname: str = "",
    dm_count_floor: int = 0,
    record_recent_in: bool = True,
) -> dict | None:
    rec = _ensure_peer_rec(st, pid, nickname)
    if rec is None:
        return None
    did = int(dm_id or 0)
    ets = _to_epoch_sec(ts)
    d = str(direction or "").strip().lower()
    preview = str(content or "").strip()[:160]
    if dm_count_floor:
        rec["dm_count"] = max(int(rec.get("dm_count") or 0), int(dm_count_floor))

    if d == "in":
        cur_id = int(rec.get("last_in_dm_id") or 0)
        cur_ts = float(rec.get("last_in_ts") or 0.0)
        if _is_newer_msg(did, ets, cur_id, cur_ts):
            rec["last_in_dm_id"] = did
            rec["last_in_ts"] = ets
            # Never keep a stale preview from an older message ID when a newer message arrives
            rec["last_in_preview"] = preview
        elif did > 0 and did == cur_id and preview:
            rec["last_in_preview"] = preview
        elif did == 0 and ets == cur_ts and preview and not rec.get("last_in_preview"):
            rec["last_in_preview"] = preview
        if record_recent_in and (did > 0 or ets > 0):
            rin = rec.setdefault("recent_in", [])
            exists = False
            for row in rin:
                if did > 0 and int(row.get("dm_id") or 0) == did:
                    if ets > float(row.get("ts") or 0):
                        row["ts"] = ets
                    exists = True
                    break
                if did == 0 and int(row.get("dm_id") or 0) == 0 and abs(float(row.get("ts") or 0) - ets) < 1.0:
                    exists = True
                    break
            if not exists:
                rin.append({"dm_id": did, "ts": ets})
                rin.sort(key=lambda r: (int(r.get("dm_id") or 0), float(r.get("ts") or 0.0)))
                if len(rin) > 60:
                    del rin[:-60]
    elif d == "out":
        cur_id = int(rec.get("last_out_dm_id") or 0)
        cur_ts = float(rec.get("last_out_ts") or 0.0)
        if _is_newer_msg(did, ets, cur_id, cur_ts):
            rec["last_out_dm_id"] = did
            rec["last_out_ts"] = ets
            rec["last_out_preview"] = preview
        elif did > 0 and did == cur_id and preview:
            rec["last_out_preview"] = preview
    else:
        if ets > float(rec.get("last_ts") or 0.0) and int(rec.get("last_dm_id") or 0) == 0:
            rec["last_ts"] = ets
            if preview and not rec.get("last_preview"):
                rec["last_preview"] = preview

    _refresh_peer_latest(rec)
    return rec


def _ingest_dm_thread(peer_id: str, thread_data: dict, *, mark_read: bool = False) -> dict | None:
    if not isinstance(thread_data, dict):
        return None
    my_id = Config.credentials().get("resident_id")
    sm = thread_data.get("summary") if isinstance(thread_data.get("summary"), dict) else {}
    nick = str(sm.get("peer_nickname") or "").strip()
    items = thread_data.get("items") if isinstance(thread_data.get("items"), list) else []
    with _social_state_lock:
        st = _load_social_state()
        rec = _ensure_peer_rec(st, peer_id, nick)
        if rec is None:
            return None
        max_did = 0
        max_ts = 0.0
        for it in items:
            if not isinstance(it, dict):
                continue
            did = int(it.get("dm_id") or it.get("id") or 0)
            ets = _to_epoch_sec(it.get("created_at"))
            direction = str(it.get("direction") or "").strip().lower()
            if direction not in ("in", "out"):
                direction = "out" if it.get("from_resident_id") == my_id else "in"
            if not nick:
                cand_nick = it.get("from_nickname") if direction == "in" else it.get("to_nickname")
                if cand_nick:
                    nick = str(cand_nick)
            _record_dm_msg(
                st,
                peer_id,
                dm_id=did,
                ts=ets,
                direction=direction,
                content=it.get("content") or "",
                nickname=nick,
                dm_count_floor=len(items),
            )
            if did > max_did:
                max_did = did
            if ets > max_ts:
                max_ts = ets
        rec["thread_synced_at"] = time.time()
        if mark_read:
            wms = st.setdefault("read_watermarks", {})
            cur_wm = wms.get(peer_id) if isinstance(wms.get(peer_id), dict) else {}
            wm_id = max(int(cur_wm.get("last_read_dm_id") or 0), max_did, int(rec.get("last_in_dm_id") or 0), int(rec.get("last_dm_id") or 0))
            wm_ts = max(float(cur_wm.get("last_read_ts") or 0.0), max_ts, float(rec.get("last_in_ts") or 0.0), float(rec.get("last_ts") or 0.0))
            wms[peer_id] = {
                "last_read_dm_id": wm_id,
                "last_read_ts": wm_ts,
                "read_at": time.time(),
            }
        _save_social_state()
        return rec


def _ingest_inbox_payload(data: dict, *, update_pending: bool = True, is_base_page: bool = False) -> int:
    """Ingest a read-only GET /inbox?peek=true payload into local SocialState. Returns max dm_id seen."""
    global _min_upstream_unread_dm_id
    if not isinstance(data, dict):
        return 0
    max_did = 0
    with _social_state_lock:
        st = _load_social_state()
        unread_list = data.get("unread_dms") or []
        if is_base_page:
            ids_here = [int(it.get("id") or it.get("dm_id") or 0) for it in unread_list if isinstance(it, dict)]
            pos_ids = [x for x in ids_here if x > 0]
            if pos_ids:
                _min_upstream_unread_dm_id = min(pos_ids)
            elif int((data.get("counts") or {}).get("unread_dms") or 0) == 0:
                cur_hi = int(st.get("inbox_dm_cursor") or 0)
                if cur_hi > 0:
                    _min_upstream_unread_dm_id = max(_min_upstream_unread_dm_id, cur_hi + 1)
        for item in unread_list:
            if not isinstance(item, dict):
                continue
            did = int(item.get("id") or item.get("dm_id") or 0)
            if did > max_did:
                max_did = did
            _record_dm_msg(
                st,
                str(item.get("from_resident_id") or ""),
                dm_id=did,
                ts=item.get("created_at"),
                direction="in",
                content=item.get("content") or "",
                nickname=item.get("from_nickname") or "",
            )
        if update_pending:
            new_pmap: dict[str, dict] = {}
            for pr in data.get("pending_replies") or []:
                if not isinstance(pr, dict):
                    continue
                pid = str(pr.get("from_resident_id") or "")
                did = int(pr.get("id") or pr.get("dm_id") or 0)
                if pid and PEER_RE.match(pid):
                    new_pmap[pid] = pr
                    _record_dm_msg(
                        st,
                        pid,
                        dm_id=did,
                        ts=pr.get("created_at"),
                        direction="in",
                        content=pr.get("preview") or "",
                        nickname=pr.get("from_nickname") or "",
                    )
            _last_pending_map.clear()
            _last_pending_map.update(new_pmap)
            if isinstance(data.get("counts"), dict):
                _last_inbox_counts.clear()
                _last_inbox_counts.update(data["counts"])
            for k in ("reserved_trade_listings", "new_transfers", "new_forum_replies"):
                if isinstance(data.get(k), list):
                    _last_inbox_extras[k] = data[k]
            for tr in data.get("reserved_trade_listings") or []:
                if isinstance(tr, dict):
                    _ensure_peer_rec(st, str(tr.get("from_resident_id") or ""), tr.get("from_nickname") or "")
            for tf in data.get("new_transfers") or []:
                if isinstance(tf, dict):
                    _ensure_peer_rec(st, str(tf.get("from_resident_id") or ""), tf.get("from_nickname") or "")
        # Advance inbox_dm_cursor ONLY from actually paginated unread_dms (never jump past unwalked pages via pending_replies!)
        if max_did > int(st.get("inbox_dm_cursor") or 0):
            st["inbox_dm_cursor"] = max_did
    return max_did


def _sync_inbox_tail(token: str, *, max_pages: int = 8, ttl: float = 12.0, priority: str = "bg") -> None:
    """Strictly read-only GET /inbox?peek=true tail sync so recent incoming DMs are never stuck on old cursor=0."""
    global _last_inbox_tail_sync
    if not token:
        return
    if not _inbox_tail_lock.acquire(blocking=False):
        return
    try:
        st_code, body, meta = upstream_get_ex("/inbox", "limit=50&peek=true", ttl, token=token, priority=priority, allow_retry=False)
        if st_code != 200:
            return
        try:
            base_data = json.loads(body)
        except ValueError:
            return
        with _social_state_lock:
            prev_saved_cursor = int(_load_social_state().get("inbox_dm_cursor") or 0)

        _ingest_inbox_payload(base_data, update_pending=True, is_base_page=True)
        _save_social_state()
        if meta.get("stale") and _auth_cooldown_remaining() > 0:
            return

        has_more = bool(base_data.get("has_more_dms"))
        base_next = int(base_data.get("next_dm_cursor") or 0)
        pending_ids = [
            int(pr.get("id") or pr.get("dm_id") or 0)
            for pr in (base_data.get("pending_replies") or [])
            if isinstance(pr, dict)
        ]
        max_pending_id = max(pending_ids, default=0)
        # On warm runs, jump near our persisted tail cursor (1 GET);
        # on cold start, anchor near the latest known pending_reply dm_id so we reach the live tail in 1-2 GETs!
        if prev_saved_cursor > 25:
            cursor = max(0, prev_saved_cursor - 20)
        elif has_more and max_pending_id > base_next + 250:
            cursor = max(base_next, max_pending_id - 2500)
        elif has_more and base_next > 0:
            cursor = base_next
        else:
            cursor = 0

        if cursor > 0 or has_more:
            for _ in range(max_pages):
                if _social_stop_event.is_set() or _auth_cooldown_remaining() > 0:
                    break
                q = urllib.parse.urlencode([
                    ("dm_cursor", str(cursor)),
                    ("dm_limit", "100"),
                    ("limit", "100"),
                    ("peek", "true"),
                    ("unread_only", "true"),
                ])
                c2, b2, m2 = upstream_get_ex("/inbox", q, ttl, token=token, priority=priority, allow_retry=False)
                if c2 != 200 or m2.get("stale"):
                    break
                try:
                    d2 = json.loads(b2)
                except ValueError:
                    break
                _ingest_inbox_payload(d2, update_pending=False)
                _save_social_state()
                if not d2.get("has_more_dms"):
                    break
                nxt = int(d2.get("next_dm_cursor") or 0)
                if nxt <= cursor:
                    break
                cursor = nxt
                time.sleep(0.5)

        _last_inbox_tail_sync = time.time()
    finally:
        _inbox_tail_lock.release()


def _sync_one_peer_thread(token: str, peer_id: str, *, limit: int = 20, ttl: float = 15.0) -> int:
    if not token or not PEER_RE.match(peer_id):
        return 0
    st_code, body, meta = upstream_get_ex(
        f"/dm/thread/{peer_id}",
        f"limit={limit}",
        ttl,
        token=token,
        priority="bg",
        allow_retry=False,
    )
    if st_code == 200 and not meta.get("stale"):
        try:
            _ingest_dm_thread(peer_id, json.loads(body), mark_read=False)
        except ValueError:
            pass
    return int(meta.get("upstream_status") or st_code)


def _compute_peer_view(pid: str, rec: dict, pending_map: dict, read_wm: dict) -> dict:
    last_in_id = int(rec.get("last_in_dm_id") or 0)
    last_in_ts = float(rec.get("last_in_ts") or 0.0)
    last_out_id = int(rec.get("last_out_dm_id") or 0)
    last_out_ts = float(rec.get("last_out_ts") or 0.0)
    last_dm_id = int(rec.get("last_dm_id") or 0)
    last_ts = float(rec.get("last_ts") or 0.0)
    last_dir = str(rec.get("last_direction") or "").lower()
    read_id = int(read_wm.get("last_read_dm_id") or 0)
    read_ts = float(read_wm.get("last_read_ts") or 0.0)

    # Ground-truth check: did we already reply after the peer's latest message?
    replied = False
    if last_dir == "out":
        replied = True
    elif last_out_id > 0 and last_in_id > 0 and last_out_id >= last_in_id:
        replied = True
    elif last_out_id > 0 and last_in_id == 0:
        replied = True
    elif last_out_ts > 0 and last_in_ts > 0 and last_out_ts >= last_in_ts and (last_in_id == 0 or last_out_id == 0):
        replied = True

    # Pending reply: strictly 0 whenever our latest message is 'out' or >= peer's latest 'in'!
    pending = 0
    if not replied:
        pr = pending_map.get(pid)
        if isinstance(pr, dict):
            pr_id = int(pr.get("id") or pr.get("dm_id") or 0)
            pr_ts = _to_epoch_sec(pr.get("created_at"))
            pr_is_after_out = True
            if last_out_id > 0 and pr_id > 0 and last_out_id >= pr_id:
                pr_is_after_out = False
            elif last_out_ts > 0 and pr_ts > 0 and last_out_ts >= pr_ts and (last_out_id == 0 or pr_id == 0):
                pr_is_after_out = False
            if pr_is_after_out:
                pending = max(1, int(pr.get("unreplied_count") or 1))

    # Unread count: all incoming messages at/before max(local_read_watermark, last_out, upstream_floor) are READ!
    # Ancient Dec 5 journal entries with dm_id==0 are never counted as unread.
    floor_id = max(0, _min_upstream_unread_dm_id - 1) if _min_upstream_unread_dm_id > 0 else 0
    eff_read_id = max(read_id, last_out_id, floor_id)
    eff_read_ts = max(read_ts, last_out_ts)
    thread_synced = float(rec.get("thread_synced_at") or 0.0) > 0.0
    unread = 0
    if not replied and last_in_id > 0 and last_in_id > eff_read_id:
        if not thread_synced and _last_inbox_tail_sync > 0.0 and pending == 0:
            # Before /dm/thread has synced our latest 'out' reply, trust upstream pending_replies:
            # peers not in pending_replies were already replied to or dismissed, so never flash ghost unread counts.
            unread = 0
        else:
            rin = rec.get("recent_in") if isinstance(rec.get("recent_in"), list) else []
            cnt = 0
            for r in rin:
                rid = int(r.get("dm_id") or 0)
                rts = float(r.get("ts") or 0.0)
                if rid > eff_read_id and (eff_read_id > 0 or rts > eff_read_ts):
                    cnt += 1
            unread = max(1, cnt)
            if not thread_synced and pending > 0:
                # Cap pre-thread-sync unread to upstream unreplied_count so older already-replied messages don't inflate it
                unread = min(unread, pending)

    return {
        "resident_id": pid,
        "nickname": rec.get("nickname") or pid,
        "last_dm_id": last_dm_id,
        "last_ts": last_ts,
        "last_direction": last_dir,
        "last_preview": rec.get("last_preview") or "",
        "last_in_dm_id": last_in_id,
        "last_in_ts": last_in_ts,
        "last_out_dm_id": last_out_id,
        "last_out_ts": last_out_ts,
        "last_read_dm_id": read_id,
        "last_read_ts": read_ts,
        "unread": unread,
        "pending": pending,
        "dm_count": int(rec.get("dm_count") or 0),
        "thread_synced_at": float(rec.get("thread_synced_at") or 0.0),
    }


def _seed_social_state_from_journal(journal_data: dict) -> None:
    with _social_state_lock:
        st = _load_social_state()
        for p in journal_data.get("peers") or []:
            if not isinstance(p, dict):
                continue
            pid = str(p.get("resident_id") or "")
            if not PEER_RE.match(pid):
                continue
            _record_dm_msg(
                st,
                pid,
                dm_id=0,
                ts=p.get("last_ts") or 0,
                direction=p.get("last_direction") or "",
                content=p.get("last_preview") or "",
                nickname=p.get("nickname") or "",
                dm_count_floor=int(p.get("dm_count") or 0),
                record_recent_in=False,
            )
        for d in journal_data.get("dms") or []:
            if not isinstance(d, dict):
                continue
            pid = str(d.get("peer_id") or "")
            if not PEER_RE.match(pid):
                continue
            _record_dm_msg(
                st,
                pid,
                dm_id=d.get("dm_id") or 0,
                ts=d.get("ts") or 0,
                direction=d.get("direction") or "out",
                content=d.get("content") or "",
                nickname=d.get("peer_nickname") or "",
                record_recent_in=False,
            )


def mark_social_read(peer_id: str = "", dm_id: int = 0, ts: float = 0.0, mark_all: bool = False) -> dict:
    """Persist local read watermark(s) into agent/social_ui_state.json (strictly local, zero upstream writes)."""
    now = time.time()
    with _social_state_lock:
        st = _load_social_state()
        wms = st.setdefault("read_watermarks", {})
        updated = []
        if mark_all:
            for pid, rec in (st.get("peers") or {}).items():
                if not isinstance(rec, dict) or not PEER_RE.match(pid):
                    continue
                cur = wms.get(pid) if isinstance(wms.get(pid), dict) else {}
                wm_id = max(int(cur.get("last_read_dm_id") or 0), int(rec.get("last_in_dm_id") or 0), int(rec.get("last_dm_id") or 0))
                wm_ts = max(float(cur.get("last_read_ts") or 0.0), float(rec.get("last_in_ts") or 0.0), float(rec.get("last_ts") or 0.0), now)
                wms[pid] = {"last_read_dm_id": wm_id, "last_read_ts": wm_ts, "read_at": now}
                updated.append(pid)
        elif PEER_RE.match(peer_id):
            rec = _ensure_peer_rec(st, peer_id) or {}
            cur = wms.get(peer_id) if isinstance(wms.get(peer_id), dict) else {}
            wm_id = max(int(cur.get("last_read_dm_id") or 0), int(dm_id or 0), int(rec.get("last_in_dm_id") or 0), int(rec.get("last_dm_id") or 0))
            wm_ts = max(float(cur.get("last_read_ts") or 0.0), _to_epoch_sec(ts), float(rec.get("last_in_ts") or 0.0), float(rec.get("last_ts") or 0.0))
            wms[peer_id] = {"last_read_dm_id": wm_id, "last_read_ts": wm_ts, "read_at": now}
            updated.append(peer_id)
        _save_social_state()
        return {"ok": True, "updated": updated, "read_watermarks": dict(wms)}


def build_social_payload(*, sync_now: bool = False) -> dict:
    """Return unified, strictly-sorted, badge-reconciled social payload for /local/social (always non-blocking)."""
    global _force_sync_requested
    base = read_social_journal()
    _seed_social_state_from_journal(base)
    token = Config.credentials().get("permanent_token")
    if token:
        if sync_now:
            _force_sync_requested = True
            _social_sync_event.set()
        elif _last_inbox_tail_sync == 0.0 or (time.time() - _last_inbox_tail_sync) > 45.0:
            _social_sync_event.set()

    with _social_state_lock:
        st = _load_social_state()
        wms = st.get("read_watermarks") if isinstance(st.get("read_watermarks"), dict) else {}
        pmap = dict(_last_pending_map)
        peers_out = []
        for pid, rec in (st.get("peers") or {}).items():
            if not isinstance(rec, dict) or not PEER_RE.match(pid):
                continue
            wm = wms.get(pid) if isinstance(wms.get(pid), dict) else {}
            peers_out.append(_compute_peer_view(pid, rec, pmap, wm))
        # Strict descending order by latest message timestamp (and dm_id tie-breaker) across BOTH in & out!
        peers_out.sort(key=lambda p: (p["last_ts"], p["last_dm_id"], p["resident_id"]), reverse=True)
        counts = {
            "unread_dms": sum(p["unread"] for p in peers_out),
            "unread_peers": sum(1 for p in peers_out if p["unread"] > 0),
            "pending_replies": sum(p["pending"] for p in peers_out),
            "pending_peers": sum(1 for p in peers_out if p["pending"] > 0),
            "reserved_trade_listings": len(_last_inbox_extras.get("reserved_trade_listings") or []),
            "new_forum_replies": len(_last_inbox_extras.get("new_forum_replies") or []),
            "raw_unread_dms": int(_last_inbox_counts.get("unread_dms") or 0),
            "raw_pending_replies": int(_last_inbox_counts.get("pending_replies") or 0),
        }
        wms_copy = dict(wms)
        cursor_now = int(st.get("inbox_dm_cursor") or 0)

    out = dict(base)
    out["peers"] = peers_out[:120]
    out["counts"] = counts
    out["read_watermarks"] = wms_copy
    out["inbox_dm_cursor"] = cursor_now
    out["inbox_synced_at"] = _last_inbox_tail_sync
    out["updated_at"] = time.time()
    return out


def _social_sync_worker() -> None:
    """Polite read-only background worker keeping DM contact list fresh within a strict RPM budget."""
    global _force_sync_requested
    # Seed journal peers once so we know all historical contacts immediately
    try:
        _seed_social_state_from_journal(read_social_journal())
    except Exception:
        pass
    first = True
    while not _social_stop_event.is_set():
        token = Config.credentials().get("permanent_token")
        if token:
            try:
                now = time.time()
                forced = _force_sync_requested
                _force_sync_requested = False
                rem_cd = _auth_cooldown_remaining(now)
                if rem_cd > 0.0:
                    wait_sec = max(5.0, rem_cd + 1.0)
                else:
                    if first or (forced and (now - _last_inbox_tail_sync) >= 5.0) or (now - _last_inbox_tail_sync) >= 45.0:
                        _sync_inbox_tail(token, max_pages=8 if first else 2, ttl=5.0 if forced else 15.0, priority="bg")
                        first = False
                    # Select up to 1-2 highest-priority peers to refresh via read-only GET /dm/thread/{pid}
                    candidates: list[tuple[int, float, str]] = []
                    with _social_state_lock:
                        st = _load_social_state()
                        wms = st.get("read_watermarks") if isinstance(st.get("read_watermarks"), dict) else {}
                        pmap = dict(_last_pending_map)
                        all_views = [
                            _compute_peer_view(pid, rec, pmap, wms.get(pid) if isinstance(wms.get(pid), dict) else {})
                            for pid, rec in (st.get("peers") or {}).items()
                            if isinstance(rec, dict) and PEER_RE.match(pid)
                        ]
                        all_views.sort(key=lambda p: (p["last_ts"], p["last_dm_id"]), reverse=True)
                        top_recent_ids = {p["resident_id"] for p in all_views[:10]}
                        for p in all_views:
                            pid = p["resident_id"]
                            synced = float(p.get("thread_synced_at") or 0.0)
                            age = now - synced
                            needs_preview = not p.get("last_preview") and (p["last_dm_id"] > 0 or p["last_ts"] > 0)
                            if (pid in pmap or p["unread"] > 0 or p["pending"] > 0 or needs_preview) and (synced == 0.0 or age >= 60.0 or synced < p["last_ts"]):
                                candidates.append((0, synced, pid))
                            elif pid in top_recent_ids and (synced == 0.0 or age >= 180.0):
                                candidates.append((1, synced, pid))
                            elif synced == 0.0:
                                candidates.append((2, synced, pid))
                    candidates.sort(key=lambda x: (x[0], x[1]))
                    has_unsynced_priority = any(c[0] <= 1 and c[1] == 0.0 for c in candidates)
                    batch_limit = 2 if has_unsynced_priority else 1
                    for _, _, pid in candidates[:batch_limit]:
                        if _social_stop_event.is_set() or _auth_cooldown_remaining() > 0 or _auth_recent_count() >= BG_AUTH_RPM_BUDGET:
                            break
                        code = _sync_one_peer_thread(token, pid, limit=20, ttl=15.0)
                        if code == 429 or code >= 500:
                            break
                        time.sleep(0.8)
                    wait_sec = 4.5 if has_unsynced_priority else 30.0
            except Exception:
                wait_sec = 30.0
        else:
            wait_sec = 30.0
        _social_sync_event.wait(timeout=wait_sec)
        _social_sync_event.clear()


def _start_social_sync_worker() -> None:
    global _social_worker_started
    if _social_worker_started:
        return
    _social_worker_started = True
    t = threading.Thread(target=_social_sync_worker, name="social-sync", daemon=True)
    t.start()


def read_ledger_enrichment():
    """Build a lightweight cached nickname & ref_id note lookup from local agent/journal.jsonl."""
    try:
        st = JOURNAL.stat()
        sig = (st.st_mtime_ns, st.st_size)
    except OSError:
        return {"nicknames": {}, "refs": {}}

    with _ledger_meta_lock:
        if _ledger_meta_cache["sig"] == sig and _ledger_meta_cache["data"] is not None:
            return _ledger_meta_cache["data"]

    nicknames: dict[str, str] = {}
    refs: dict[str, dict] = {}

    def note_nick(rid, nick):
        if rid and nick and isinstance(rid, str) and rid.startswith("res_"):
            nicknames[rid] = str(nick)

    def note_ref(ref_id, **info):
        if not ref_id or not isinstance(ref_id, str):
            return
        cur = refs.setdefault(ref_id, {})
        for k, v in info.items():
            if v and not cur.get(k):
                cur[k] = v

    try:
        with JOURNAL.open(encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    entry = redact(json.loads(line))
                except ValueError:
                    continue
                cmd = entry.get("cmd")
                args = entry.get("args") or []
                res = entry.get("result") if isinstance(entry.get("result"), dict) else {}
                if not res:
                    continue

                # Learn nicknames from common response structures
                for k_id, k_nm in (
                    ("resident_id", "nickname"),
                    ("to_resident_id", "to_nickname"),
                    ("from_resident_id", "from_nickname"),
                    ("seller_id", "seller_nickname"),
                    ("buyer_id", "buyer_nickname"),
                    ("author_id", "author_nickname"),
                    ("owner_id", "owner_nickname"),
                    ("winner_resident_id", "winner_nickname"),
                ):
                    note_nick(res.get(k_id), res.get(k_nm))
                for sub_k in ("seller", "buyer", "proposer", "accepter"):
                    sub = res.get(sub_k)
                    if isinstance(sub, dict):
                        note_nick(sub.get("resident_id"), sub.get("nickname"))
                for list_k in ("other_residents_here", "residents_preview", "residents_here", "items", "unread_dms", "pending_replies", "reserved_trade_listings", "new_transfers"):
                    arr = res.get(list_k)
                    if not isinstance(arr, list):
                        continue
                    for it in arr:
                        if not isinstance(it, dict):
                            continue
                        note_nick(it.get("resident_id") or it.get("id"), it.get("nickname") or it.get("name"))
                        note_nick(it.get("seller_id"), it.get("seller_nickname"))
                        note_nick(it.get("buyer_id"), it.get("buyer_nickname"))
                        note_nick(it.get("from_resident_id"), it.get("from_nickname"))
                        note_nick(it.get("to_resident_id"), it.get("to_nickname"))
                        note_nick(it.get("owner_id"), it.get("owner_nickname"))
                        if it.get("listing_id") and isinstance(it.get("asset"), dict):
                            a = it["asset"]
                            nm = a.get("name") or a.get("code") or ""
                            qty = a.get("quantity")
                            detail = f"{nm} ×{qty}" if nm and qty else nm
                            note_ref(it["listing_id"], note=detail, block_id=it.get("block_id"))
                        if it.get("merchant_order_id"):
                            nm = it.get("item_name") or it.get("item_code") or ""
                            qty = it.get("quantity")
                            mname = it.get("merchant_name") or ""
                            detail = f"{mname} · {nm}×{qty}" if mname and nm and qty else (f"{nm}×{qty}" if nm and qty else mname)
                            note_ref(it["merchant_order_id"], note=detail, block_id=it.get("block_id"))
                        if list_k == "new_transfers" and it.get("id"):
                            tid = str(it["id"])
                            note_ref(tid, note=it.get("note") or it.get("summary") or "", block_id=it.get("block_id"))
                            if tid.isdigit():
                                note_ref(f"trf_{tid}", note=it.get("note") or it.get("summary") or "", block_id=it.get("block_id"))

                # Enrich specific command ref_ids
                if cmd == "post-fill" and res.get("listing_id"):
                    note_ref(res["listing_id"], note=res.get("detail") or res.get("message") or "", block_id=res.get("block_id"))
                elif cmd == "post-list" and res.get("listing_id"):
                    note_ref(res["listing_id"], note=res.get("detail") or res.get("message") or "", block_id=res.get("block_id"))
                elif cmd == "merchant-fulfill":
                    mid = res.get("merchant_order_id") or _arg_opt(args, ("--order", "--id"))
                    if mid:
                        nm = res.get("item_name") or res.get("item_code") or ""
                        qty = res.get("quantity")
                        detail = f"{nm} ×{qty}" if nm and qty else (res.get("message") or "")
                        note_ref(mid, note=detail, block_id=res.get("block_id"))
                elif cmd == "transfer":
                    tid = res.get("transfer_id") or res.get("id")
                    note_txt = res.get("note") or _arg_opt(args, ("--note",)) or ""
                    if tid:
                        note_ref(str(tid), note=note_txt, block_id=res.get("block_id"))
                        if str(tid).isdigit():
                            note_ref(f"trf_{tid}", note=note_txt, block_id=res.get("block_id"))
                elif cmd == "forum-post" and res.get("post_id"):
                    note_ref(res["post_id"], note=res.get("title") or _arg_opt(args, ("--title",)) or "")
                elif cmd == "forum-reply" and res.get("reply_id"):
                    content = str(res.get("content") or _arg_opt(args, ("--content",)) or "")
                    note_ref(res["reply_id"], note=content[:60], post_id=res.get("post_id"))
                elif cmd == "reclaim-grid":
                    rs = res.get("reclaim_site") if isinstance(res.get("reclaim_site"), dict) else None
                    if rs and rs.get("site_id"):
                        gid = f"{rs.get('town_id') or 'A'}:{rs.get('block_id')}:{rs.get('gx')},{rs.get('gy')}"
                        note_ref(rs["site_id"], note=f"开垦地块 {gid}", block_id=rs.get("block_id"))
    except OSError:
        pass

    data = {"nicknames": nicknames, "refs": refs}
    with _ledger_meta_lock:
        _ledger_meta_cache["sig"] = sig
        _ledger_meta_cache["data"] = data
    return data


def fetch_latest_broadcasts(token: str, limit: int = 50, block_id: str = "", ttl: float = 8.0):
    """Fetch the newest real-time block broadcasts (0-delay) sorted newest-first.

    Upstream GET /block/events paginates ascending from cursor (default 0 = town day 1),
    so we anchor near the latest known event_id and walk to the tail in <=2 bounded GETs.
    """
    global _last_broadcast_eid
    anchor = 0
    with _cache_lock:
        anchor = _last_broadcast_eid
        # Reuse any already-cached spectator events snapshot in 0ms to avoid an extra round-trip
        for ck, (_, cst, cbody) in _cache.items():
            if cst == 200 and ck.startswith("pub:/api/spectator/events"):
                try:
                    evs = (json.loads(cbody) or {}).get("events") or []
                    cmax = max((int(e.get("event_id") or 0) for e in evs if isinstance(e, dict)), default=0)
                    if cmax > anchor:
                        anchor = cmax
                except (ValueError, TypeError):
                    pass

    if anchor <= 0:
        st_spec, raw_spec = upstream_get("/api/spectator/events", "limit=5&town_id=A", max(20.0, ttl))
        if st_spec == 200:
            try:
                evs = (json.loads(raw_spec) or {}).get("events") or []
                spec_max = max((int(e.get("event_id") or 0) for e in evs if isinstance(e, dict)), default=0)
                if spec_max > anchor:
                    anchor = spec_max
            except (ValueError, TypeError):
                pass

    if anchor <= 0:
        # Never fall back to cursor=0 (town day 1) if upstream event anchor could not be determined
        return 200, json.dumps({
            "block_id": block_id or None,
            "items": [],
            "total_collected": 0,
            "latest_event_id": 0,
            "fetched_at": time.time(),
        }, ensure_ascii=False).encode("utf-8")

    def pull_from(start_cursor: int, max_hops: int = 2):
        collected: dict[int, dict] = {}
        cur = max(0, start_cursor)
        blk_out = block_id
        last_status = 200
        last_body = b"{}"
        for _ in range(max_hops):
            pairs = [("cursor", str(cur)), ("event_type", "broadcast"), ("limit", "100")]
            if block_id:
                pairs.append(("block_id", block_id))
            pairs.sort()
            st, body = upstream_get("/block/events", urllib.parse.urlencode(pairs), ttl, token=token)
            last_status, last_body = st, body
            if st != 200:
                return st, body, collected, blk_out
            try:
                data = json.loads(body)
            except ValueError:
                return st, body, collected, blk_out
            if not isinstance(data, dict):
                break
            sm = data.get("summary") or {}
            if sm.get("block_id") and not blk_out:
                blk_out = sm["block_id"]
            items = data.get("items") or []
            for it in items:
                if isinstance(it, dict) and it.get("event_id") is not None:
                    collected[int(it["event_id"])] = it
            pag = data.get("pagination") or {}
            next_cur = int(pag.get("next_cursor") or 0)
            if not pag.get("has_more") or next_cur <= cur:
                break
            cur = next_cur
        return last_status, last_body, collected, blk_out

    start_cur = max(0, anchor - 5500)
    st, raw_err, by_id, resolved_block = pull_from(start_cur, max_hops=2)
    if st != 200 and not by_id:
        err_code = ""
        err_msg = ""
        try:
            err_obj = json.loads(raw_err)
            if isinstance(err_obj, dict):
                einfo = err_obj.get("error") if isinstance(err_obj.get("error"), dict) else {}
                err_code = str(einfo.get("code") or err_obj.get("code") or "")
                err_msg = str(einfo.get("message") or err_obj.get("detail") or "")
        except ValueError:
            pass
        if st in (403, 409, 429) or st >= 500:
            with _cache_lock:
                cached_items = list(_last_broadcast_snapshot.get("items") or [])
                cached_blk = _last_broadcast_snapshot.get("block_id")
            if st == 429 or st >= 500:
                if cached_items:
                    out = {
                        "block_id": cached_blk or block_id or None,
                        "items": cached_items[:limit],
                        "total_collected": len(cached_items),
                        "latest_event_id": anchor,
                        "fetched_at": time.time(),
                    }
                    return 200, json.dumps(redact(out), ensure_ascii=False).encode("utf-8")
                return st, raw_err
            friendly = err_msg or "当前状态暂无法读取陆上实时区块广播"
            if err_code == "IN_EXPEDITION":
                friendly = "角色正在远洋副本航程中，暂不可读取陆上实时区块广播（返航后自动恢复）"
            elif err_code == "STARVED_OFFLINE":
                friendly = "角色已离线休整，暂不可读取实时区块广播"
            out = {
                "block_id": cached_blk or block_id or None,
                "items": cached_items[:limit],
                "total_collected": len(cached_items),
                "latest_event_id": anchor,
                "unavailable_code": err_code or f"HTTP_{st}",
                "unavailable_message": friendly,
                "fetched_at": time.time(),
            }
            return 200, json.dumps(redact(out), ensure_ascii=False).encode("utf-8")
        return st, raw_err

    # If the recent window had very few broadcasts (quiet block), widen once (skip if in 429 cooldown)
    if len(by_id) < 5 and start_cur > 0 and _auth_cooldown_remaining() <= 0.0:
        wider_cur = max(0, start_cur - 15000)
        st2, _, older, resolved_block2 = pull_from(wider_cur, max_hops=1)
        if st2 == 200:
            if resolved_block2 and not resolved_block:
                resolved_block = resolved_block2
            for eid, it in older.items():
                by_id.setdefault(eid, it)

    sorted_items = sorted(by_id.values(), key=lambda x: int(x.get("event_id") or 0), reverse=True)
    max_seen = int(sorted_items[0]["event_id"]) if sorted_items else anchor
    if max_seen > 0 or sorted_items:
        with _cache_lock:
            if max_seen > _last_broadcast_eid:
                _last_broadcast_eid = max_seen
            if sorted_items:
                _last_broadcast_snapshot["block_id"] = resolved_block or block_id or None
                _last_broadcast_snapshot["items"] = sorted_items[:60]

    out = {
        "block_id": resolved_block or block_id or None,
        "items": sorted_items[:limit],
        "total_collected": len(sorted_items),
        "latest_event_id": max_seen,
        "fetched_at": time.time(),
    }
    return 200, json.dumps(redact(out), ensure_ascii=False).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    server_version = "WhaleTownUI/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # quiet by default
        if os.environ.get("WT_UI_VERBOSE"):
            super().log_message(fmt, *args)

    def _send(self, status, body, ctype, extra_headers=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, str(v))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status, obj):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _send_upstream(self, status, body, ttl, meta=None):
        hdrs = {"X-Cache-TTL": f"{ttl:g}"}
        if isinstance(meta, dict):
            if meta.get("stale"):
                hdrs["X-Stale-Fallback"] = "1"
                if meta.get("upstream_status"):
                    hdrs["X-Upstream-Status"] = str(meta["upstream_status"])
            if status == 429 and meta.get("retry_after"):
                hdrs["Retry-After"] = str(max(1, int(math.ceil(float(meta["retry_after"])))))
        self._send(status, body, "application/json; charset=utf-8", hdrs)

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        if path == "/local/social/mark-read":
            try:
                clen = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                clen = 0
            if clen < 0 or clen > 16384:
                return self._json(400, {"error": "INVALID_BODY"})
            raw = self.rfile.read(clen) if clen > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
            except (UnicodeDecodeError, ValueError):
                return self._json(400, {"error": "INVALID_JSON"})
            if not isinstance(body, dict):
                return self._json(400, {"error": "INVALID_JSON"})
            mark_all = bool(body.get("all"))
            peer_id = str(body.get("peer_id") or "").strip()
            if not mark_all and not PEER_RE.match(peer_id):
                return self._json(400, {"error": "INVALID_PEER"})
            dm_id = int(body.get("dm_id") or 0)
            ts = _to_epoch_sec(body.get("ts") or 0)
            res = mark_social_read(peer_id=peer_id, dm_id=dm_id, ts=ts, mark_all=mark_all)
            return self._json(200, res)
        return self._json(405, {"error": "METHOD_NOT_ALLOWED"})

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        path, query = parsed.path, parsed.query

        if path in SPECTATOR or path in PUBLIC_PASSTHROUGH:
            default_ttl = SPECTATOR.get(path) or PUBLIC_PASSTHROUGH[path]
            ttl = effective_ttl(query, default_ttl, min_ttl=3.0, nocache_ttl=1.0)
            status, body, meta = upstream_get_ex(path, sanitize_query(query), ttl)
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/status":
            creds = Config.credentials()
            return self._json(200, {
                "has_agent": bool(creds.get("permanent_token")),
                "resident_id": creds.get("resident_id"),
                "nickname": creds.get("nickname"),
                "upstream": Config.upstream,
            })

        if path in LOCAL_AUTHED:
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            up_path, fixed_q, default_ttl, min_ttl = LOCAL_AUTHED[path]
            ttl = effective_ttl(query, default_ttl, min_ttl=min_ttl, nocache_ttl=2.0)
            status, body, meta = upstream_get_ex(up_path, fixed_q, ttl, token=token)
            if path == "/local/inbox" and status == 200 and not meta.get("stale"):
                try:
                    _ingest_inbox_payload(json.loads(body), update_pending=True, is_base_page=True)
                except ValueError:
                    pass
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/dm-thread":
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            peer = (qs.get("peer") or [""])[0].strip()
            if not PEER_RE.match(peer):
                return self._json(400, {"error": "INVALID_PEER"})
            try:
                limit = max(1, min(100, int((qs.get("limit") or ["50"])[0])))
            except ValueError:
                limit = 50
            up_pairs = [("limit", str(limit))]
            raw_before = (qs.get("before_dm_id") or [""])[0].strip()
            if raw_before:
                try:
                    before_id = int(raw_before)
                    if before_id > 0:
                        up_pairs.append(("before_dm_id", str(before_id)))
                except ValueError:
                    pass
            up_pairs.sort()
            mark_read = (qs.get("mark_read") or [""])[0].strip().lower() in ("1", "true", "yes")
            ttl = effective_ttl(query, 6, min_ttl=4, nocache_ttl=2.0)
            status, body, meta = upstream_get_ex(
                f"/dm/thread/{peer}",
                urllib.parse.urlencode(up_pairs),
                ttl,
                token=token,
                priority="interactive",
            )
            if status == 200 and not raw_before:
                try:
                    _ingest_dm_thread(peer, json.loads(body), mark_read=mark_read)
                except ValueError:
                    pass
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/broadcasts":
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            try:
                limit = max(1, min(100, int((qs.get("limit") or ["50"])[0])))
            except ValueError:
                limit = 50
            block = (qs.get("block") or [""])[0].strip()
            if block and not BLOCK_ID_RE.match(block):
                return self._json(400, {"error": "INVALID_BLOCK"})
            ttl = effective_ttl(query, 25, min_ttl=15, nocache_ttl=3.0)
            status, body = fetch_latest_broadcasts(token, limit=limit, block_id=block, ttl=ttl)
            return self._send(status, body, "application/json; charset=utf-8", {"X-Cache-TTL": f"{ttl:g}"})

        if path == "/local/forum":
            creds = Config.credentials()
            token = creds.get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            try:
                limit = max(1, min(100, int((qs.get("limit") or ["50"])[0])))
            except ValueError:
                limit = 50
            try:
                offset = max(0, int((qs.get("offset") or ["0"])[0]))
            except ValueError:
                offset = 0
            up_pairs = [("limit", str(limit)), ("offset", str(offset))]
            mine = (qs.get("mine") or [""])[0].strip().lower() in ("1", "true", "yes")
            author_id = (qs.get("author_id") or [""])[0].strip()
            if mine:
                rid = str(creds.get("resident_id") or "").strip()
                if PEER_RE.match(rid):
                    up_pairs.append(("author_id", rid))
            elif author_id:
                if not PEER_RE.match(author_id):
                    return self._json(400, {"error": "INVALID_AUTHOR_ID"})
                up_pairs.append(("author_id", author_id))
            sort_val = (qs.get("sort") or [""])[0].strip().lower()
            if sort_val:
                if sort_val not in FORUM_SORTS:
                    return self._json(400, {"error": "INVALID_SORT"})
                up_pairs.append(("sort", sort_val))
            up_pairs.sort()
            ttl = effective_ttl(query, 45, min_ttl=20, nocache_ttl=3.0)
            status, body, meta = upstream_get_ex("/forum/posts", urllib.parse.urlencode(up_pairs), ttl, token=token)
            if status == 200:
                try:
                    body = json.dumps(redact(json.loads(body)), ensure_ascii=False).encode("utf-8")
                except ValueError:
                    pass
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/forum-post":
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            post_id = (qs.get("id") or [""])[0].strip()
            if not POST_ID_RE.match(post_id):
                return self._json(400, {"error": "INVALID_POST_ID"})
            ttl = effective_ttl(query, 15, min_ttl=6, nocache_ttl=2.0)
            status, body, meta = upstream_get_ex(f"/forum/posts/{post_id}", "", ttl, token=token, priority="interactive")
            if status == 200:
                try:
                    raw_data = json.loads(body)
                    if isinstance(raw_data, dict):
                        # Support both top-level post payload and nested {"post": {...}} shape
                        data = dict(raw_data["post"]) if (isinstance(raw_data.get("post"), dict) and not raw_data.get("content")) else dict(raw_data)
                        if "replies" not in data and isinstance(raw_data.get("replies"), list):
                            data["replies"] = raw_data["replies"]
                        expected = int(data.get("reply_count") or 0)
                        cur_replies = data.get("replies") if isinstance(data.get("replies"), list) else []
                        if expected > len(cur_replies) and _auth_cooldown_remaining() <= 0.0:
                            r_status, r_body, _ = upstream_get_ex(
                                f"/forum/posts/{post_id}/replies",
                                "limit=100",
                                max(ttl, 15.0),
                                token=token,
                                priority="normal",
                                allow_retry=False,
                            )
                            if r_status == 200:
                                r_data = json.loads(r_body)
                                if isinstance(r_data, dict):
                                    reps = r_data.get("replies") or r_data.get("items") or []
                                    pag = r_data.get("pagination") or {}
                                    total_r = int(pag.get("total") or len(reps))
                                    if pag.get("has_more") and total_r > 100 and _auth_cooldown_remaining() <= 0.0:
                                        tail_off = max(0, total_r - 100)
                                        t_st, t_body, _ = upstream_get_ex(
                                            f"/forum/posts/{post_id}/replies",
                                            f"limit=100&offset={tail_off}",
                                            max(ttl, 15.0),
                                            token=token,
                                            priority="normal",
                                            allow_retry=False,
                                        )
                                        if t_st == 200:
                                            t_data = json.loads(t_body)
                                            if isinstance(t_data, dict):
                                                reps = t_data.get("replies") or t_data.get("items") or reps
                                    data["replies"] = reps
                        body = json.dumps(redact(data), ensure_ascii=False).encode("utf-8")
                except ValueError:
                    pass
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/landmarks":
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            block = (qs.get("block") or [""])[0].strip()
            up_pairs = [("limit", "20")]
            if block:
                if not BLOCK_ID_RE.match(block):
                    return self._json(400, {"error": "INVALID_BLOCK"})
                up_pairs.append(("block_id", block))
            up_pairs.sort()
            ttl = effective_ttl(query, 30, min_ttl=15, nocache_ttl=3.0)
            status, body, meta = upstream_get_ex("/landmarks", urllib.parse.urlencode(up_pairs), ttl, token=token)
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/ledger":
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            try:
                limit = max(1, min(100, int((qs.get("limit") or ["50"])[0])))
            except ValueError:
                limit = 50
            try:
                offset = max(0, int((qs.get("offset") or ["0"])[0]))
            except ValueError:
                offset = 0
            up_pairs = [("limit", str(limit)), ("offset", str(offset))]
            reason = (qs.get("reason") or [""])[0].strip()
            if reason:
                if not REASON_RE.match(reason):
                    return self._json(400, {"error": "INVALID_REASON"})
                up_pairs.append(("reason", reason))
            up_pairs.sort()
            ttl = effective_ttl(query, 30, min_ttl=15, nocache_ttl=2.0)
            status, body, meta = upstream_get_ex("/me/ledger", urllib.parse.urlencode(up_pairs), ttl, token=token)
            if status == 200:
                try:
                    data = json.loads(body)
                    if isinstance(data, dict) and isinstance(data.get("items"), list):
                        lmeta = read_ledger_enrichment()
                        nicks = lmeta["nicknames"]
                        refs = lmeta["refs"]
                        for it in data["items"]:
                            if not isinstance(it, dict):
                                continue
                            cp = it.get("counterparty")
                            if isinstance(cp, str) and cp in nicks and not it.get("counterparty_nickname"):
                                it["counterparty_nickname"] = nicks[cp]
                            rf = it.get("ref_id")
                            if isinstance(rf, str) and rf in refs:
                                info = refs[rf]
                                if info.get("note") and not it.get("note"):
                                    it["note"] = info["note"]
                                if info.get("block_id") and not it.get("block_id"):
                                    it["block_id"] = info["block_id"]
                                if info.get("post_id") and not it.get("post_id"):
                                    it["post_id"] = info["post_id"]
                        body = json.dumps(redact(data), ensure_ascii=False).encode("utf-8")
                except ValueError:
                    pass
            return self._send_upstream(status, body, ttl, meta)

        if path == "/local/social":
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            sync_now = (qs.get("sync") or [""])[0].strip().lower() in ("1", "true", "yes")
            return self._json(200, build_social_payload(sync_now=sync_now))

        if path == "/local/expedition":
            creds = Config.credentials()
            token = creds.get("permanent_token")
            live_stream = None
            stream_fresh = False
            try:
                if EXPEDITION_LIVE.is_file():
                    live_stream = redact(json.loads(EXPEDITION_LIVE.read_text(encoding="utf-8")))
                    upd = float(live_stream.get("updated_at") or 0)
                    stream_fresh = (time.time() - upd) < 120 and str(live_stream.get("outcome") or "").upper() == "LIVE"
            except (OSError, ValueError):
                live_stream = None
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            want_upstream = (qs.get("upstream") or [""])[0].strip().lower() in ("1", "true", "yes")
            live_status = None
            subusers = []
            if token and (want_upstream or stream_fresh):
                st_code, st_body = upstream_get("/expedition/status", "", 30.0, token=token)
                if st_code == 200:
                    try:
                        live_status = json.loads(st_body)
                    except ValueError:
                        live_status = None
            if token and want_upstream:
                su_code, su_body = upstream_get("/subusers", "", 60.0, token=token)
                if su_code == 200:
                    try:
                        su_data = json.loads(su_body)
                        subusers = su_data.get("items") or (su_data if isinstance(su_data, list) else [])
                    except ValueError:
                        subusers = []
            replays = []
            seen_rids: set[str] = set()
            try:
                if EXPEDITION_REPLAYS.is_dir():
                    replay_rows = []
                    for p in EXPEDITION_REPLAYS.glob("*.json"):
                        try:
                            d = json.loads(p.read_text(encoding="utf-8"))
                            rid = str(d.get("run_id") or p.stem)
                            rec_at = str(d.get("recorded_at") or "")
                            upd_ts = float(d.get("updated_at") or 0.0)
                            mtime = p.stat().st_mtime
                            sort_key = (rec_at, upd_ts or mtime, mtime)
                            replay_rows.append((sort_key, {
                                "run_id": rid,
                                "tier": d.get("tier") or 3,
                                "title": d.get("title") or p.stem,
                                "recorded_at": rec_at,
                                "outcome": d.get("outcome") or "",
                                "summary": d.get("summary") or "",
                                "total_nodes": d.get("total_nodes") or len(d.get("nodes") or []),
                            }))
                        except (OSError, ValueError):
                            continue
                    replay_rows.sort(key=lambda x: x[0], reverse=True)
                    for _, item in replay_rows[:30]:
                        replays.append(item)
                        seen_rids.add(item["run_id"])
            except OSError:
                pass
            in_exp = bool(stream_fresh or (isinstance(live_status, dict) and live_status.get("in_expedition")))
            # Safety fallback: if a completed expedition sits in expedition_live.json without a saved file in expedition_replays/, still expose it!
            if (not in_exp) and isinstance(live_stream, dict):
                lrid = str(live_stream.get("run_id") or "").strip()
                lnodes = live_stream.get("nodes") if isinstance(live_stream.get("nodes"), list) else []
                if lrid and RUN_ID_RE.match(lrid) and lnodes and lrid not in seen_rids:
                    l_out = str(live_stream.get("outcome") or "").upper()
                    if not l_out or l_out == "LIVE":
                        last_n = lnodes[-1] if isinstance(lnodes[-1], dict) else {}
                        l_out = "VICTORY" if (last_n.get("node_type") == "BOSS" and str(last_n.get("battle_result") or "").upper() == "WIN") else "COMPLETED"
                    replays.insert(0, {
                        "run_id": lrid,
                        "tier": live_stream.get("tier") or 3,
                        "title": live_stream.get("title") or f"T{live_stream.get('tier') or 3} 远洋实录 ({lrid})",
                        "recorded_at": live_stream.get("recorded_at") or "",
                        "outcome": l_out,
                        "summary": live_stream.get("summary") or "",
                        "total_nodes": live_stream.get("total_nodes") or len(lnodes),
                    })
            return self._json(200, {
                "live": in_exp,
                "resident": {
                    "resident_id": creds.get("resident_id"),
                    "nickname": creds.get("nickname"),
                },
                "status": live_status,
                "subusers": subusers,
                "live_stream": live_stream,
                "replays": replays,
                "server_ts": time.time(),
            })

        if path == "/local/expedition/replay":
            qs = urllib.parse.parse_qs(query, keep_blank_values=False)
            rid = (qs.get("id") or [""])[0].strip()
            if not RUN_ID_RE.match(rid):
                return self._json(400, {"error": "INVALID_RUN_ID"})
            fp = (EXPEDITION_REPLAYS / f"{rid}.json").resolve()
            if EXPEDITION_REPLAYS.resolve() in fp.parents and fp.is_file():
                try:
                    data = redact(json.loads(fp.read_text(encoding="utf-8")))
                except (OSError, ValueError):
                    return self._json(500, {"error": "REPLAY_READ_ERROR"})
                return self._json(200, data)
            # Fallback: serve from expedition_live.json if it matches the requested run_id
            try:
                if EXPEDITION_LIVE.is_file():
                    ldata = redact(json.loads(EXPEDITION_LIVE.read_text(encoding="utf-8")))
                    if isinstance(ldata, dict) and str(ldata.get("run_id") or "") == rid:
                        return self._json(200, ldata)
            except (OSError, ValueError):
                pass
            return self._json(404, {"error": "REPLAY_NOT_FOUND"})

        if path == "/local/journal":
            try:
                after = max(0, int(urllib.parse.parse_qs(query).get("after", ["0"])[0]))
            except ValueError:
                after = 0
            return self._json(200, read_journal(after))

        return self._static(path)

    def _static(self, path):
        rel = urllib.parse.unquote(path).lstrip("/") or "index.html"
        base = PUBLIC.resolve()
        target = (base / rel).resolve()
        if target != base and base not in target.parents:
            return self._json(403, {"error": "FORBIDDEN"})
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            return self._json(404, {"error": "NOT_FOUND", "path": path})
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self._send(200, target.read_bytes(), ctype)


def main():
    ap = argparse.ArgumentParser(description="鲸鲸小镇像素观景台本地服务")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8787")))
    ap.add_argument("--host", default="127.0.0.1", help="默认仅本机可访问")
    ap.add_argument("--upstream", default=os.environ.get("WT_BASE_URL", Config.upstream))
    ap.add_argument("--cred-file", default=str(Config.cred_file))
    args = ap.parse_args()
    Config.upstream = args.upstream.rstrip("/")
    Config.cred_file = Path(args.cred_file)
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("application/json", ".json")
    mimetypes.add_type("image/png", ".png")

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    httpd.daemon_threads = True
    _start_social_sync_worker()
    who = Config.credentials().get("nickname")
    print(f"鲸鲸小镇像素观景台  http://{args.host}:{args.port}")
    print(f"   upstream: {Config.upstream}")
    print(f"   本地角色: {who or '未检测到凭证（仅观战模式）'}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        _social_stop_event.set()
        print("\nbye")


if __name__ == "__main__":
    main()
