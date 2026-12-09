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
import gzip
import json
import math
import mimetypes
import os
import re
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
JOURNAL = ROOT / "agent" / "journal.jsonl"

# path -> cache seconds. Only these spectator routes are forwarded.
SPECTATOR = {
    "/api/spectator/overview": 10,
    "/api/spectator/leaderboards": 30,
    "/api/spectator/events": 10,
    "/api/spectator/newspaper": 60,
    "/api/spectator/forum": 30,
    "/api/spectator/market/summary": 30,
    "/api/spectator/market/kline": 30,
}
PUBLIC_PASSTHROUGH = {"/rules": 300, "/recipes": 300}
ALLOWED_QUERY_PARAMS = {"town_id", "limit"}
# Routes that need more than the default params get their own allow-list.
ROUTE_QUERY_PARAMS = {
    "/api/spectator/market/summary": {"town_id", "source", "category", "quality_tier"},
    "/api/spectator/market/kline": {"town_id", "source", "item_code", "quality_tier", "interval", "limit"},
}
MAX_CACHE_ENTRIES = 256
# local alias -> (upstream GET path, cache seconds). Read-only by construction.
# Keep TTLs gentle so a spectator tab leaves ample headroom in the 45 req/min account quota.
LOCAL_AUTHED = {
    "/local/me": ("/me", 8),
    "/local/block": ("/block/info", 12),
    "/local/orders": ("/orders", 30),
    "/local/offers": ("/trade/offers", 15),
    "/local/subusers": ("/subusers", 15),  # used by the WWE plugin (public/plugins/wwe)
}
# /local/forum-replies?id=fp_xxx -> GET /forum/posts/{id}/replies (same read-only call as
# `wt.py forum-replies`; unlocking a paid post is a separate POST we never make).
POST_ID_RE = re.compile(r"^fp_[A-Za-z0-9_-]{4,32}$")
RETRY_WAIT_RE = re.compile(r"请等待\s*(\d+(?:\.\d+)?)\s*秒")
# Response keys containing any of these are blanked before anything reaches the browser.
SENSITIVE_KEY_PARTS = ("token", "secret", "password", "passwd", "authorization", "api_key", "apikey", "cookie")

_cache: dict = {}
_cache_lock = threading.Lock()
_inflight: dict = {}  # key -> [threading.Event, result | None]
_auth_cooldown_until = 0.0
_auth_cooldown_lock = threading.Lock()
_certifi_ctx = None


def sanitize_query(query: str, allowed=ALLOWED_QUERY_PARAMS) -> str:
    if not query:
        return ""
    pairs = []
    for k, v in urllib.parse.parse_qsl(query, keep_blank_values=False):
        if k in allowed and len(v) <= 64:
            pairs.append((k, v))
    pairs.sort()
    return urllib.parse.urlencode(pairs)


def redact(obj):
    if isinstance(obj, dict):
        return {k: ("[REDACTED]" if any(p in str(k).lower() for p in SENSITIVE_KEY_PARTS) else redact(v)) for k, v in obj.items()}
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


def _get_certifi_context():
    global _certifi_ctx
    if _certifi_ctx is None:
        try:
            import certifi
            _certifi_ctx = ssl.create_default_context(cafile=certifi.where())
        except Exception:
            _certifi_ctx = False
    return _certifi_ctx or None


def _parse_retry_after(headers, body: bytes, default_sec: float = 3.0) -> float:
    """Extract Retry-After header or JSON/Chinese wait hint from a 429 response, clamped to [1.0, 8.0]s."""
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
                    sources = [obj]
                    if isinstance(obj.get("error"), dict):
                        sources.append(obj["error"])
                    for src in sources:
                        for k in ("retry_after_sec", "retry_after", "wait_seconds", "wait_sec"):
                            if src.get(k) is not None:
                                val = float(src[k])
                                break
                        if val is not None:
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
    return max(1.0, min(8.0, float(val)))


def _auth_cooldown_remaining(now: float | None = None) -> float:
    t = time.time() if now is None else now
    with _auth_cooldown_lock:
        return max(0.0, _auth_cooldown_until - t)


def _note_auth_429(retry_after: float) -> None:
    global _auth_cooldown_until
    until = time.time() + max(1.0, min(8.0, float(retry_after)))
    with _auth_cooldown_lock:
        if until > _auth_cooldown_until:
            _auth_cooldown_until = until


def _clear_auth_cooldown() -> None:
    global _auth_cooldown_until
    with _auth_cooldown_lock:
        _auth_cooldown_until = 0.0


def _cache_store(key: str, status: int, body: bytes) -> None:
    if status != 200:
        return
    now = time.time()
    with _cache_lock:
        if key not in _cache and len(_cache) >= MAX_CACHE_ENTRIES:
            oldest = min(_cache, key=lambda k: _cache[k][0])
            del _cache[oldest]
        _cache[key] = (now, status, body)


def upstream_get_ex(path, query, ttl, token=None, *, allow_retry: bool = True):
    """Fetch upstream read-only GET with:
    - stale-on-429 / stale-on-5xx / stale-on-network-error fallback
    - single-flight coalescing for concurrent identical requests
    - shared authenticated 429 cooldown respecting Retry-After / Chinese wait hints
    - single bounded retry (<= 2.5s) on uncached transient 429 / 5xx
    Returns (status, body, meta).
    """
    key = f"{'auth' if token else 'pub'}:{path}?{query}"
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1], hit[2], {"stale": False, "upstream_status": hit[1], "cached": True}

    # During an active authenticated 429 cooldown, serve stale cache immediately without hitting upstream.
    if token:
        rem = _auth_cooldown_remaining(now)
        if rem > 0.0:
            with _cache_lock:
                stale = _cache.get(key)
            if stale:
                return stale[1], stale[2], {"stale": True, "upstream_status": 429, "retry_after": rem}

    # Single-flight coalescing: only one thread fetches a given uncached/expired key at a time.
    flight = None
    is_owner = False
    with _cache_lock:
        now2 = time.time()
        hit2 = _cache.get(key)
        if hit2 and now2 - hit2[0] < ttl:
            return hit2[1], hit2[2], {"stale": False, "upstream_status": hit2[1], "cached": True}
        flight = _inflight.get(key)
        if flight is None:
            flight = [threading.Event(), None]
            _inflight[key] = flight
            is_owner = True

    if not is_owner:
        flight[0].wait(timeout=18.0)
        shared = flight[1]
        if shared is not None:
            return shared[0], shared[1], dict(shared[2])
        with _cache_lock:
            stale = _cache.get(key)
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
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.status, _maybe_gunzip(resp.read(), getattr(resp, "headers", None)), getattr(resp, "headers", None), None
        except urllib.error.HTTPError as exc:
            return exc.code, _maybe_gunzip(exc.read(), getattr(exc, "headers", None)), getattr(exc, "headers", None), None
        except urllib.error.URLError as exc:
            if isinstance(getattr(exc, "reason", None), ssl.SSLCertVerificationError):
                ctx = _get_certifi_context()
                if ctx is not None:
                    try:
                        with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
                            return resp.status, _maybe_gunzip(resp.read(), getattr(resp, "headers", None)), getattr(resp, "headers", None), None
                    except urllib.error.HTTPError as exc2:
                        return exc2.code, _maybe_gunzip(exc2.read(), getattr(exc2, "headers", None)), getattr(exc2, "headers", None), None
                    except (urllib.error.URLError, TimeoutError, OSError) as exc2:
                        return 0, b"", None, exc2
            return 0, b"", None, exc
        except (TimeoutError, OSError) as exc:
            return 0, b"", None, exc

    result: tuple[int, bytes, dict] = (502, b'{"error":"UPSTREAM_UNREACHABLE"}', {"stale": False, "upstream_status": 502})
    try:
        waited_for_cooldown = False
        if token:
            rem = _auth_cooldown_remaining()
            if rem > 0.0 and allow_retry:
                time.sleep(min(2.5, max(0.25, rem)))
                waited_for_cooldown = True

        status, body, resp_headers, net_err = _do_fetch()
        ra = _parse_retry_after(resp_headers, body) if status == 429 else 0.0
        if status == 429 and token:
            _note_auth_429(ra)

        # Serve the last good cached copy on 429, 5xx, or transient network errors.
        if net_err is not None or status == 429 or status >= 500:
            with _cache_lock:
                stale = _cache.get(key)
            if stale:
                result = (stale[1], stale[2], {"stale": True, "upstream_status": status or 502, "retry_after": ra})
                return result

            # No cached copy yet: 1 brief bounded retry on transient 429 / 5xx / network error.
            if allow_retry and not waited_for_cooldown and (net_err is not None or status in (429, 502, 503, 504)):
                wait_s = min(2.5, max(1.0, ra)) if status == 429 else 1.0
                time.sleep(wait_s)
                status, body, resp_headers, net_err = _do_fetch()
                if status == 429:
                    ra = _parse_retry_after(resp_headers, body)
                    if token:
                        _note_auth_429(ra)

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
            if token:
                _clear_auth_cooldown()
            _cache_store(key, status, body)
            result = (status, body, {"stale": False, "upstream_status": 200})
        else:
            meta = {"stale": False, "upstream_status": status}
            if status == 429 and ra > 0:
                meta["retry_after"] = ra
            result = (status, body, meta)
        return result
    finally:
        flight[1] = result
        with _cache_lock:
            if _inflight.get(key) is flight:
                del _inflight[key]
        flight[0].set()


def upstream_get(path, query, ttl, token=None):
    status, body, _ = upstream_get_ex(path, query, ttl, token=token)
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
                    entry = json.loads(line)
                except ValueError:
                    continue
                if isinstance(entry, dict):
                    entries.append({"n": total, **redact(entry)})
    except OSError:
        pass
    return {"total": total, "entries": entries[-limit:]}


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

    def _send_upstream(self, status, body, meta):
        extra = {}
        if meta.get("stale"):
            extra["X-Stale-Fallback"] = "1"
            if meta.get("upstream_status"):
                extra["X-Upstream-Status"] = str(meta["upstream_status"])
        if status == 429 and meta.get("retry_after"):
            extra["Retry-After"] = str(max(1, math.ceil(float(meta["retry_after"]))))
        self._send(status, body, "application/json; charset=utf-8", extra_headers=extra or None)

    def _json(self, status, obj):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        path, query = parsed.path, parsed.query

        if path in SPECTATOR or path in PUBLIC_PASSTHROUGH:
            ttl = SPECTATOR.get(path) or PUBLIC_PASSTHROUGH[path]
            allowed = ROUTE_QUERY_PARAMS.get(path, ALLOWED_QUERY_PARAMS)
            status, body, meta = upstream_get_ex(path, sanitize_query(query, allowed), ttl)
            return self._send_upstream(status, body, meta)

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
            up_path, ttl = LOCAL_AUTHED[path]
            status, body, meta = upstream_get_ex(up_path, "", ttl, token=token)
            return self._send_upstream(status, body, meta)

        if path == "/local/forum-replies":
            post_id = (urllib.parse.parse_qs(query).get("id") or [""])[0].strip()
            if not POST_ID_RE.match(post_id):
                return self._json(400, {"error": "INVALID_POST_ID"})
            token = Config.credentials().get("permanent_token")
            if not token:
                return self._json(404, {"error": "NO_LOCAL_AGENT"})
            status, body, meta = upstream_get_ex(f"/forum/posts/{post_id}/replies", "limit=50&offset=0", 20, token=token)
            return self._send_upstream(status, body, meta)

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

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    httpd.daemon_threads = True
    who = Config.credentials().get("nickname")
    print(f"鲸鲸小镇像素观景台  http://{args.host}:{args.port}")
    print(f"   upstream: {Config.upstream}")
    print(f"   本地角色: {who or '未检测到凭证（仅观战模式）'}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    main()
