// Polls the read-only spectator API (and the optional local-agent endpoints)
// and keeps a single shared state object the rest of the client reads from.
import { toEpochSec } from './util.js';
import { CONFIG, isTabVisible } from './config.js';

const SPECTATOR_PATHS = {
  overview: { proxy: '/api/spectator/overview', static: '/overview.json' },
  events: { proxy: '/api/spectator/events?limit=100', static: '/events.json' },
  leaderboards: { proxy: '/api/spectator/leaderboards', static: '/leaderboards.json' },
  newspaper: { proxy: '/api/spectator/newspaper', static: '/newspaper.json' },
  forum: { proxy: '/api/spectator/forum?limit=50', static: '/forum.json' },
};

const REFRESH_STORAGE_KEY = 'wt_refresh_mode_v1';
const DM_READ_STORAGE_KEY = 'wt_dm_read_wm_v1';

function loadReadWatermarks() {
  try {
    const raw = localStorage.getItem(DM_READ_STORAGE_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && typeof obj === 'object') return obj;
  } catch { /* ignore */ }
  return {};
}

function saveReadWatermarks(wms) {
  try {
    localStorage.setItem(DM_READ_STORAGE_KEY, JSON.stringify(wms || {}));
  } catch { /* ignore */ }
}

function mergeReadWatermarks(target, incoming) {
  if (!incoming || typeof incoming !== 'object') return false;
  let changed = false;
  for (const [pid, wm] of Object.entries(incoming)) {
    if (!pid || !wm || typeof wm !== 'object') continue;
    const cur = target[pid] || { last_read_dm_id: 0, last_read_ts: 0 };
    const nextId = Math.max(Number(cur.last_read_dm_id) || 0, Number(wm.last_read_dm_id) || 0);
    const nextTs = Math.max(toEpochSec(cur.last_read_ts), toEpochSec(wm.last_read_ts));
    if (nextId !== (Number(cur.last_read_dm_id) || 0) || nextTs !== toEpochSec(cur.last_read_ts)) {
      target[pid] = { last_read_dm_id: nextId, last_read_ts: nextTs, read_at: wm.read_at || Date.now() / 1000 };
      changed = true;
    }
  }
  return changed;
}

export const REFRESH_MODES = [
  { id: 'live', label: '即时 (本地智能实时)', short: '即时', localMs: 12000, spectatorMs: 8000, slowMs: 45000, maxAgeLocal: 10, maxAgeSpec: 6 },
  { id: '10s', label: '15秒刷新', short: '15秒', localMs: 15000, spectatorMs: 12000, slowMs: 45000, maxAgeLocal: 12, maxAgeSpec: 10 },
  { id: '30s', label: '30秒刷新', short: '30秒', localMs: 30000, spectatorMs: 30000, slowMs: 60000, maxAgeLocal: 25, maxAgeSpec: 30 },
  { id: '60s', label: '1分钟刷新', short: '1分钟', localMs: 60000, spectatorMs: 60000, slowMs: 120000, maxAgeLocal: 55, maxAgeSpec: 60 },
  { id: '300s', label: '5分钟刷新', short: '5分钟', localMs: 300000, spectatorMs: 300000, slowMs: 300000, maxAgeLocal: 290, maxAgeSpec: 300 },
];

function loadInitialMode() {
  const fallback = CONFIG.mode === 'toy' ? '30s' : 'live';
  try {
    const saved = localStorage.getItem(REFRESH_STORAGE_KEY);
    if (saved && REFRESH_MODES.some((m) => m.id === saved)) return saved;
  } catch { /* ignore */ }
  return fallback;
}

function modeSpec(id = state.refreshMode) {
  return REFRESH_MODES.find((m) => m.id === id) || REFRESH_MODES[0];
}

function appendCacheParam(url, maxAge, forceNoCache = false) {
  const sep = url.includes('?') ? '&' : '?';
  if (forceNoCache) return `${url}${sep}nocache=1`;
  if (maxAge != null) return `${url}${sep}max_age=${Math.max(1, Math.round(maxAge))}`;
  return url;
}

function spectatorUrl(name, forceNoCache = false) {
  const base = String(CONFIG.apiBase || '').replace(/\/+$/, '');
  const style = CONFIG.apiStyle === 'static' ? 'static' : 'proxy';
  const raw = `${base}${SPECTATOR_PATHS[name][style]}`;
  if (style === 'static') return raw;
  const ms = modeSpec();
  return appendCacheParam(raw, ms.maxAgeSpec, forceNoCache);
}

function localUrl(path, forceNoCache = false) {
  const ms = modeSpec();
  return appendCacheParam(path, ms.maxAgeLocal, forceNoCache);
}

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
}
function emit(evt, data) {
  for (const fn of listeners.get(evt) || []) {
    try { fn(data); } catch (err) { console.error(`[store] listener for ${evt} failed`, err); }
  }
}

export const state = {
  townId: new URLSearchParams(location.search).get('town_id') || 'A',
  overview: null,
  spectatorMeta: null,
  redacted: false,
  residents: new Map(), // id -> { id, nickname, model, block }
  leaderboards: null,
  rich: new Map(), // id -> leaderboard row
  events: [], // newest first
  eventsFetchedAt: 0,
  newspaper: [],
  forum: [],
  myForumPosts: [],
  forumSource: 'spectator', // 'live' | 'spectator'
  forumFetchedAt: 0,
  forumLoading: false,
  liveBroadcasts: [],
  broadcastsBlock: null,
  broadcastsNotice: '',
  broadcastsFetchedAt: 0,
  broadcastsLoading: false,
  socialRefreshing: false,
  // Market & K-line (public read-only spectator market endpoints)
  marketSummary: null,
  marketSource: 'ALL',
  marketCategory: 'ALL',
  marketQuality: 'ALL',
  klineItem: null,
  klineQuality: 'ALL',
  klineInterval: '1h',
  klineData: null,
  klineLoading: false,
  klineError: null,
  local: { has_agent: false },
  me: null,
  localBlock: null,
  myOrders: [],
  ledger: {
    items: [],
    total: 0,
    hasMore: false,
    currentCoins: null,
    loading: false,
    loadingMore: false,
    error: null,
    fetchedAt: 0,
  },
  journal: [],
  inbox: null,
  social: null,
  dmReadWatermarks: loadReadWatermarks(), // peerId -> { last_read_dm_id, last_read_ts }
  dmThreads: new Map(), // peerId -> { summary, items, pagination, fetchedAt, loading, error }
  forumDetails: new Map(), // postId -> { data, fetchedAt, loading, error, fallback }
  refreshMode: loadInitialMode(),
  online: true,
  lastSync: 0,
  lastLocalSync: 0,
  syncing: false,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getJSON(path, { retry429 = false, retryDelayMs = 2000 } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(path, {
      headers: { Accept: 'application/json' },
      cache: CONFIG.fetchCache || 'no-store',
    });
    if (res.ok) return res.json();
    const raHeader = Number(res.headers.get('Retry-After') || 0);
    if (res.status === 429 && retry429 && attempt === 0) {
      const waitMs = Math.max(1500, Math.min(3000, raHeader > 0 ? raHeader * 1000 : retryDelayMs));
      await sleep(waitMs);
      continue;
    }
    let detail = '';
    try {
      const txt = await res.text();
      if (txt) {
        const parsed = JSON.parse(txt);
        detail = parsed?.error?.message || parsed?.detail || parsed?.message || '';
      }
    } catch { /* ignore */ }
    const err = new Error(
      res.status === 429
        ? `上游限流 (HTTP 429)${detail ? `：${detail}` : '，稍候几秒自动恢复'}`
        : `${path} -> HTTP ${res.status}${detail ? ` (${detail})` : ''}`
    );
    err.status = res.status;
    err.retryAfter = raHeader > 0 ? raHeader : 0;
    err.isRateLimit = res.status === 429;
    throw err;
  }
}

let seenEventId = 0;
let firstEvents = true;
let journalCursor = 0;

async function pollOverview(force = false) {
  const ov = await getJSON(spectatorUrl('overview', force));
  if (!ov || !Array.isArray(ov.blocks)) throw new Error('bad overview');
  const meta = ov.spectator_meta || null;
  const hasLists = ov.blocks.some((b) => Array.isArray(b.residents));
  const redacted = meta?.mode === 'DELAYED_REDACTED' || !hasLists;
  const next = new Map();
  if (hasLists) {
    for (const b of ov.blocks) {
      for (const r of b.residents || []) next.set(r.resident_id, { id: r.resident_id, nickname: r.nickname, model: r.model_name, block: b.block_id });
    }
  }
  const prev = state.residents;
  const moved = [], arrived = [], left = [];
  if (state.overview && hasLists) {
    for (const [id, r] of next) {
      const old = prev.get(id);
      if (!old) arrived.push(r);
      else if (old.block !== r.block) moved.push({ ...r, from: old.block });
    }
    for (const [id, r] of prev) if (!next.has(id)) left.push(r);
  }
  state.overview = ov;
  if (ov.town?.town_id) state.townId = ov.town.town_id;
  state.spectatorMeta = meta;
  state.redacted = redacted;
  state.residents = next;
  state.lastSync = Date.now();
  setOnline(true);
  emit('overview', { overview: ov, moved, arrived, left });
}

// A town-wide announcement is delivered once per block; show it once.
function collapseAnnouncements(list) {
  const out = [], seen = new Map();
  for (const e of list) {
    if (e.event_type === 'system') {
      const key = `${e.payload?.message}|${Math.round((e.created_at || 0) / 20)}`;
      const first = seen.get(key);
      if (first) { first.blocks += 1; continue; }
      e.blocks = 1;
      seen.set(key, e);
    }
    out.push(e);
  }
  return out;
}

export async function pollEvents(force = false) {
  const data = await getJSON(spectatorUrl('events', force));
  state.eventsFetchedAt = Date.now();
  const source = CONFIG.filterBroadcast
    ? (data.events || []).filter((e) => e.event_type !== 'broadcast')
    : (data.events || []);
  const list = source.slice().sort((a, b) => a.event_id - b.event_id);
  const raw = list.filter((e) => e.event_id > seenEventId);
  if (!raw.length) {
    if (force) emit('events', { fresh: [], initial: false });
    return;
  }
  seenEventId = raw[raw.length - 1].event_id;
  const fresh = collapseAnnouncements(raw);
  state.events = [...fresh.slice().reverse(), ...state.events].slice(0, 160);
  emit('events', { fresh, initial: firstEvents });
  firstEvents = false;
}

const RANK_INDEX_KEYS = [
  'all_time_wealth',
  'independent_achievers',
  'weekly_rising',
  'merchant_winners',
  'road_builders',
  'master_craftsmen',
  'master_chefs',
  'horticulture_masters',
  'skill_scholars',
  'fashion_leaderboard',
];

async function pollLeaderboards(force = false) {
  const lb = await getJSON(spectatorUrl('leaderboards', force));
  state.leaderboards = lb;
  const rich = new Map();
  for (const key of RANK_INDEX_KEYS) {
    (lb[key] || []).forEach((row, i) => {
      if (!row?.resident_id) return;
      const cur = rich.get(row.resident_id) || { ranks: {} };
      for (const [k, v] of Object.entries(row)) {
        if (k !== 'ranks' && v !== undefined && v !== null) cur[k] = v;
      }
      cur.ranks[key] = i + 1;
      rich.set(row.resident_id, cur);
    });
  }
  state.rich = rich;
  emit('leaderboards', lb);
}

async function pollNewspaper(force = false) {
  const data = await getJSON(spectatorUrl('newspaper', force));
  state.newspaper = data.issues || [];
  emit('newspaper', state.newspaper);
}

export async function pollForum(force = false) {
  state.forumLoading = true;
  if (force) emit('forum', state.forum);
  try {
    let posts = null;
    if (!CONFIG.disableLocal && state.local.has_agent) {
      try {
        const allData = await getJSON(localUrl('/local/forum?limit=50&sort=latest', force));
        const list = allData?.items || allData?.posts;
        if (Array.isArray(list)) {
          posts = list;
          state.forumSource = 'live';
        }
        // Only fetch my-posts separately on manual refresh or first load to save upstream quota
        if (force || !state.myForumPosts.length) {
          const mineData = await getJSON(localUrl('/local/forum?mine=1&limit=30&sort=latest', force)).catch(() => null);
          const mineList = mineData?.items || mineData?.posts;
          if (Array.isArray(mineList)) {
            state.myForumPosts = mineList.slice().sort((a, b) => toEpochSec(b.created_at) - toEpochSec(a.created_at));
          }
        }
      } catch {
        // fallback cleanly to public spectator forum
      }
    }
    if (!posts) {
      const data = await getJSON(spectatorUrl('forum', force));
      posts = data?.posts || data?.items || [];
      state.forumSource = 'spectator';
    }
    state.forum = posts.slice().sort((a, b) => toEpochSec(b.created_at) - toEpochSec(a.created_at));
    state.forumFetchedAt = Date.now();
    return state.forum;
  } finally {
    state.forumLoading = false;
    emit('forum', state.forum);
  }
}

export async function pollBroadcasts(force = false) {
  if (CONFIG.disableLocal || !state.local.has_agent) return state.liveBroadcasts;
  state.broadcastsLoading = true;
  if (force) emit('broadcasts', state.liveBroadcasts);
  try {
    const data = await getJSON(localUrl('/local/broadcasts?limit=50', force));
    const items = Array.isArray(data?.items) ? data.items : [];
    if (items.length || !data?.unavailable_code) {
      state.liveBroadcasts = items.slice().sort((a, b) => (Number(b.event_id) || 0) - (Number(a.event_id) || 0) || (toEpochSec(b.created_at) - toEpochSec(a.created_at)));
    }
    if (data?.block_id) state.broadcastsBlock = data.block_id;
    state.broadcastsNotice = data?.unavailable_message || '';
    state.broadcastsFetchedAt = Date.now();
    state.lastLocalSync = Date.now();
    return state.liveBroadcasts;
  } finally {
    state.broadcastsLoading = false;
    emit('broadcasts', state.liveBroadcasts);
  }
}

export async function refreshSocialFeed(sub = 'all', { nocache = true } = {}) {
  state.socialRefreshing = true;
  emit('socialRefresh', { sub, busy: true });
  const jobs = [];
  if (sub === 'broadcasts' || sub === 'all') {
    if (isTabVisible('feed')) jobs.push(pollEvents(nocache));
    if (!CONFIG.disableLocal && state.local.has_agent) jobs.push(pollBroadcasts(nocache));
  }
  if (sub === 'forum' || sub === 'all') {
    if (isTabVisible('forum')) jobs.push(pollForum(nocache));
    if (!CONFIG.disableLocal && state.local.has_agent) jobs.push(pollInbox(nocache));
  }
  if (sub === 'dms' || sub === 'all') {
    if (!CONFIG.disableLocal && state.local.has_agent) jobs.push(pollInbox(nocache));
  }
  if (!CONFIG.disableLocal) jobs.push(pollSocial({ sync: nocache && (sub === 'dms' || sub === 'all') }));
  await Promise.allSettled(jobs);
  state.socialRefreshing = false;
  emit('socialRefresh', { sub, busy: false });
}

function marketApiUrl(subpath, params, forceNoCache = false) {
  const base = String(CONFIG.apiBase || '').replace(/\/+$/, '');
  const raw = `${base}/api/spectator/market/${subpath}?${params.toString()}`;
  const ms = modeSpec();
  return appendCacheParam(raw, ms.maxAgeSpec, forceNoCache);
}

let klineSeq = 0;

export async function pollMarketSummary(force = false) {
  if (CONFIG.apiStyle === 'static') return null;
  const params = new URLSearchParams({
    town_id: state.townId || 'A',
    source: state.marketSource || 'ALL',
  });
  if (state.marketCategory && state.marketCategory !== 'ALL') {
    params.set('category', state.marketCategory);
  }
  if (state.marketQuality && state.marketQuality !== 'ALL') {
    params.set('quality_tier', state.marketQuality);
  }
  const data = await getJSON(marketApiUrl('summary', params, force));
  state.marketSummary = data;
  const items = data?.items || [];
  if (!state.klineItem && items.length) {
    state.klineItem = items[0].item_code;
    state.klineQuality = items[0].quality_tier || 'ALL';
    loadKline(state.klineItem, state.klineQuality, state.klineInterval).catch(() => {});
  }
  emit('market', data);
  return data;
}

export async function loadKline(
  itemCode = state.klineItem,
  qualityTier = state.klineQuality,
  interval = state.klineInterval,
  { nocache = false } = {}
) {
  if (CONFIG.apiStyle === 'static') return null;
  const code = itemCode || 'ORE';
  state.klineItem = code;
  state.klineQuality = qualityTier || 'ALL';
  state.klineInterval = interval || '1h';
  state.klineLoading = true;
  state.klineError = null;
  const seq = ++klineSeq;
  emit('kline', state.klineData);
  try {
    const params = new URLSearchParams({
      town_id: state.townId || 'A',
      item_code: code,
      quality_tier: state.klineQuality,
      interval: state.klineInterval,
      limit: '120',
      source: state.marketSource || 'ALL',
    });
    const data = await getJSON(marketApiUrl('kline', params, nocache));
    if (seq !== klineSeq) return state.klineData;
    state.klineData = data;
    return data;
  } catch (err) {
    if (seq === klineSeq) {
      state.klineError = err.message || '加载 K 线失败';
      console.warn('[store] kline fetch failed:', err.message);
    }
    return null;
  } finally {
    if (seq === klineSeq) {
      state.klineLoading = false;
      emit('kline', state.klineData);
    }
  }
}

export async function setMarketFilter({ source, category, quality } = {}) {
  if (source !== undefined) state.marketSource = source;
  if (category !== undefined) state.marketCategory = category;
  if (quality !== undefined) state.marketQuality = quality;
  await pollMarketSummary(true);
  if (state.klineItem) {
    await loadKline(state.klineItem, quality !== undefined ? quality : state.klineQuality, state.klineInterval, { nocache: true });
  }
}

async function pollLocal(force = false) {
  if (!state.local.has_agent) return;
  const me = await getJSON(localUrl('/local/me', force));
  const prevBlock = state.me?.current_block;
  const prevCoins = state.me?.coins;
  state.me = me;
  state.lastLocalSync = Date.now();
  if (me.starved_offline && state.localBlock) { state.localBlock = null; emit('localBlock', null); }
  emit('me', me);
  if (prevBlock && me.current_block && prevBlock !== me.current_block) {
    pollLocalBlock(false).catch(() => {});
    pollBroadcasts(false).catch(() => {});
  }
  if (prevCoins != null && me.coins != null && prevCoins !== me.coins) {
    fetchLedger({ limit: 50, offset: 0, nocache: false, background: true }).catch(() => {});
  }
}

async function pollLocalBlock(force = false) {
  if (!state.local.has_agent || state.me?.starved_offline) return;
  const blk = await getJSON(localUrl('/local/block', force));
  if (!blk || !blk.block_id) return;
  state.localBlock = blk;
  state.lastLocalSync = Date.now();
  emit('localBlock', blk);
}

async function pollOrders(force = false) {
  if (!state.local.has_agent) return;
  const data = await getJSON(localUrl('/local/orders', force));
  state.myOrders = data.orders || [];
  emit('orders', state.myOrders);
}

async function pollInbox(force = false) {
  if (!state.local.has_agent) return;
  const data = await getJSON(localUrl('/local/inbox', force));
  state.inbox = data;
  state.lastLocalSync = Date.now();
  emit('inbox', data);
}

export async function pollSocial({ sync = false } = {}) {
  if (CONFIG.disableLocal) return null;
  const data = await getJSON(sync ? '/local/social?sync=1' : '/local/social');
  if (data?.read_watermarks) {
    if (mergeReadWatermarks(state.dmReadWatermarks, data.read_watermarks)) {
      saveReadWatermarks(state.dmReadWatermarks);
    }
  }
  state.social = data;
  emit('social', data);
  return data;
}

export function getDmReadWatermark(peerId) {
  const local = state.dmReadWatermarks?.[peerId] || {};
  const srv = state.social?.read_watermarks?.[peerId] || {};
  return {
    last_read_dm_id: Math.max(Number(local.last_read_dm_id) || 0, Number(srv.last_read_dm_id) || 0),
    last_read_ts: Math.max(toEpochSec(local.last_read_ts), toEpochSec(srv.last_read_ts)),
  };
}

function postLocalMarkRead(payload) {
  if (CONFIG.disableLocal) return Promise.resolve(null);
  return fetch('/local/social/mark-read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload || {}),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

export async function markPeerRead(peerId, { dmId = 0, ts = 0, notifyServer = true } = {}) {
  if (!peerId) return;
  const cur = getDmReadWatermark(peerId);
  const nextId = Math.max(cur.last_read_dm_id, Number(dmId) || 0);
  const nextTs = Math.max(cur.last_read_ts, toEpochSec(ts));
  state.dmReadWatermarks[peerId] = { last_read_dm_id: nextId, last_read_ts: nextTs, read_at: Date.now() / 1000 };
  saveReadWatermarks(state.dmReadWatermarks);
  if (state.social?.peers) {
    for (const p of state.social.peers) {
      if (p.resident_id === peerId) {
        p.last_read_dm_id = Math.max(Number(p.last_read_dm_id) || 0, nextId);
        p.last_read_ts = Math.max(toEpochSec(p.last_read_ts), nextTs);
        if ((Number(p.last_in_dm_id) || 0) <= p.last_read_dm_id) p.unread = 0;
      }
    }
    if (state.social.counts) {
      state.social.counts.unread_dms = state.social.peers.reduce((s, p) => s + (Number(p.unread) || 0), 0);
      state.social.counts.unread_peers = state.social.peers.filter((p) => (Number(p.unread) || 0) > 0).length;
    }
    emit('social', state.social);
  }
  if (notifyServer) {
    const res = await postLocalMarkRead({ peer_id: peerId, dm_id: nextId, ts: nextTs });
    if (res?.read_watermarks) {
      mergeReadWatermarks(state.dmReadWatermarks, res.read_watermarks);
      saveReadWatermarks(state.dmReadWatermarks);
    }
  }
}

export async function markAllPeersRead() {
  const nowSec = Date.now() / 1000;
  for (const p of state.social?.peers || []) {
    if (!p?.resident_id) continue;
    const pid = p.resident_id;
    const cur = getDmReadWatermark(pid);
    const nextId = Math.max(cur.last_read_dm_id, Number(p.last_in_dm_id) || 0, Number(p.last_dm_id) || 0);
    const nextTs = Math.max(cur.last_read_ts, toEpochSec(p.last_in_ts), toEpochSec(p.last_ts), nowSec);
    state.dmReadWatermarks[pid] = { last_read_dm_id: nextId, last_read_ts: nextTs, read_at: nowSec };
    p.last_read_dm_id = nextId;
    p.last_read_ts = nextTs;
    p.unread = 0;
  }
  saveReadWatermarks(state.dmReadWatermarks);
  if (state.social?.counts) {
    state.social.counts.unread_dms = 0;
    state.social.counts.unread_peers = 0;
  }
  emit('social', state.social);
  const res = await postLocalMarkRead({ all: true });
  if (res?.read_watermarks) {
    mergeReadWatermarks(state.dmReadWatermarks, res.read_watermarks);
    saveReadWatermarks(state.dmReadWatermarks);
  }
  await pollSocial({ sync: false }).catch(() => {});
}

function syncThreadIntoSocial(peerId, data, { markRead = false } = {}) {
  const items = Array.isArray(data?.items) ? data.items : [];
  const myRid = state.me?.resident_id || state.local?.resident_id || null;
  let last = null;
  let lastIn = null;
  let lastOut = null;
  let maxDmId = 0;
  let maxTs = 0;
  for (const m of items) {
    if (!m || typeof m !== 'object') continue;
    const did = Number(m.dm_id || m.id || 0);
    const ts = toEpochSec(m.created_at);
    const dir = m.direction === 'out' || m.direction === 'in'
      ? m.direction
      : (myRid && m.from_resident_id === myRid ? 'out' : 'in');
    const rec = { ...m, dm_id: did, _ts: ts, direction: dir };
    if (did > maxDmId) maxDmId = did;
    if (ts > maxTs) maxTs = ts;
    if (!last || (did > 0 && last.dm_id > 0 ? did >= last.dm_id : ts >= last._ts)) last = rec;
    if (dir === 'in' && (!lastIn || (did > 0 && lastIn.dm_id > 0 ? did >= lastIn.dm_id : ts >= lastIn._ts))) lastIn = rec;
    if (dir === 'out' && (!lastOut || (did > 0 && lastOut.dm_id > 0 ? did >= lastOut.dm_id : ts >= lastOut._ts))) lastOut = rec;
  }
  if (markRead && (maxDmId > 0 || maxTs > 0)) {
    const cur = getDmReadWatermark(peerId);
    state.dmReadWatermarks[peerId] = {
      last_read_dm_id: Math.max(cur.last_read_dm_id, maxDmId),
      last_read_ts: Math.max(cur.last_read_ts, maxTs),
      read_at: Date.now() / 1000,
    };
    saveReadWatermarks(state.dmReadWatermarks);
  }
  if (!state.social) {
    state.social = { peers: [], counts: {}, read_watermarks: {} };
  }
  if (!Array.isArray(state.social.peers)) state.social.peers = [];
  let peer = state.social.peers.find((p) => p.resident_id === peerId);
  const nick = data?.summary?.peer_nickname
    || (last?.direction === 'in' ? last.from_nickname : last?.to_nickname)
    || peer?.nickname
    || peerId;
  if (!peer) {
    peer = {
      resident_id: peerId,
      nickname: nick,
      last_dm_id: 0,
      last_ts: 0,
      last_direction: '',
      last_preview: '',
      last_in_dm_id: 0,
      last_in_ts: 0,
      last_out_dm_id: 0,
      last_out_ts: 0,
      last_read_dm_id: 0,
      last_read_ts: 0,
      unread: 0,
      pending: 0,
      dm_count: 0,
    };
    state.social.peers.push(peer);
  }
  if (nick && nick !== peerId) peer.nickname = nick;
  if (lastIn) {
    if (lastIn.dm_id >= (Number(peer.last_in_dm_id) || 0)) {
      peer.last_in_dm_id = lastIn.dm_id;
      peer.last_in_ts = Math.max(toEpochSec(peer.last_in_ts), lastIn._ts);
    }
  }
  if (lastOut) {
    if (lastOut.dm_id >= (Number(peer.last_out_dm_id) || 0)) {
      peer.last_out_dm_id = lastOut.dm_id;
      peer.last_out_ts = Math.max(toEpochSec(peer.last_out_ts), lastOut._ts);
    }
  }
  if (last) {
    const curId = Number(peer.last_dm_id) || 0;
    const curTs = toEpochSec(peer.last_ts);
    const newer = (last.dm_id > 0 && curId > 0) ? (last.dm_id >= curId) : (last._ts >= curTs);
    if (newer) {
      peer.last_dm_id = last.dm_id || curId;
      peer.last_ts = last._ts || curTs;
      peer.last_direction = last.direction;
      if (last.content) peer.last_preview = String(last.content).slice(0, 160);
    }
  }
  peer.dm_count = Math.max(Number(peer.dm_count) || 0, items.length);
  const wm = getDmReadWatermark(peerId);
  peer.last_read_dm_id = wm.last_read_dm_id;
  peer.last_read_ts = wm.last_read_ts;
  const replied = peer.last_direction === 'out'
    || ((Number(peer.last_out_dm_id) || 0) > 0 && (Number(peer.last_out_dm_id) || 0) >= (Number(peer.last_in_dm_id) || 0));
  if (replied) {
    peer.pending = 0;
    peer.unread = 0;
  } else if (markRead || ((Number(peer.last_in_dm_id) || 0) > 0 && wm.last_read_dm_id >= (Number(peer.last_in_dm_id) || 0))) {
    peer.unread = 0;
  }
  state.social.peers.sort((a, b) => (toEpochSec(b.last_ts) - toEpochSec(a.last_ts)) || ((Number(b.last_dm_id) || 0) - (Number(a.last_dm_id) || 0)));
  if (state.social.counts) {
    state.social.counts.unread_dms = state.social.peers.reduce((s, p) => s + (Number(p.unread) || 0), 0);
    state.social.counts.unread_peers = state.social.peers.filter((p) => (Number(p.unread) || 0) > 0).length;
    state.social.counts.pending_replies = state.social.peers.reduce((s, p) => s + (Number(p.pending) || 0), 0);
    state.social.counts.pending_peers = state.social.peers.filter((p) => (Number(p.pending) || 0) > 0).length;
  }
  emit('social', state.social);
}

async function pollJournal() {
  if (!state.local.has_agent) return;
  const data = await getJSON(`/local/journal?after=${journalCursor}`);
  if (!data.entries || !data.entries.length) return;
  const initial = journalCursor === 0;
  journalCursor = data.total;
  state.journal = [...state.journal, ...data.entries].slice(-300);
  emit('journal', { fresh: data.entries, initial });
}

function mergeLedgerItems(existing, incoming) {
  const byId = new Map();
  for (const it of existing || []) {
    if (it && it.ledger_id != null) byId.set(it.ledger_id, it);
  }
  for (const it of incoming || []) {
    if (it && it.ledger_id != null) byId.set(it.ledger_id, it);
  }
  return [...byId.values()].sort((a, b) => (Number(b.ledger_id) || 0) - (Number(a.ledger_id) || 0));
}

export async function fetchLedger({ limit = 50, offset = 0, append = false, nocache = false, background = false } = {}) {
  if (CONFIG.disableLocal || !state.local.has_agent) return null;
  if (append && state.ledger.loadingMore) return state.ledger;
  if (append) {
    state.ledger = { ...state.ledger, loadingMore: true, error: null };
    emit('ledger', state.ledger);
  } else {
    const firstLoad = !state.ledger.items.length;
    state.ledger = { ...state.ledger, loading: true, error: firstLoad || nocache ? null : state.ledger.error };
    if (firstLoad || nocache) emit('ledger', state.ledger);
  }
  try {
    const lim = Math.max(1, Math.min(100, Number(limit) || 50));
    const off = Math.max(0, Number(offset) || 0);
    const url = localUrl(`/local/ledger?limit=${lim}&offset=${off}`, nocache);
    const data = await getJSON(url, { retry429: !background, retryDelayMs: 2000 });
    const incoming = Array.isArray(data?.items) ? data.items : [];
    const pag = data?.pagination || {};
    const total = Number(pag.total ?? incoming.length);
    const merged = (append || (off === 0 && state.ledger.items.length > lim))
      ? mergeLedgerItems(state.ledger.items, incoming)
      : incoming;
    const hasMore = total > 0 ? merged.length < total : Boolean(pag.has_more);
    state.ledger = {
      items: merged,
      total: Math.max(total, merged.length),
      hasMore,
      currentCoins: data?.summary?.current_coins ?? state.me?.coins ?? null,
      loading: false,
      loadingMore: false,
      error: null,
      fetchedAt: Date.now(),
    };
    state.lastLocalSync = Date.now();
    emit('ledger', state.ledger);
    return state.ledger;
  } catch (err) {
    // On background 429 when we already have rendered ledger items, keep them calmly without flashing an error banner
    const keepSilent = background && err.isRateLimit && state.ledger.items.length > 0;
    state.ledger = {
      ...state.ledger,
      loading: false,
      loadingMore: false,
      error: keepSilent ? null : (err.message || '加载收支明细失败'),
    };
    emit('ledger', state.ledger);
    return state.ledger;
  }
}

export async function fetchDmThread(peerId, { nocache = false, markRead = true } = {}) {
  if (!peerId || CONFIG.disableLocal || !state.local.has_agent) return null;
  const prev = state.dmThreads.get(peerId) || {};
  state.dmThreads.set(peerId, { ...prev, loading: true, error: null });
  emit('dmThread', { peerId, thread: state.dmThreads.get(peerId) });
  try {
    const base = `/local/dm-thread?peer=${encodeURIComponent(peerId)}&limit=50${markRead ? '&mark_read=1' : ''}`;
    const url = localUrl(base, nocache);
    const data = await getJSON(url, { retry429: true, retryDelayMs: 2000 });
    const rec = { ...data, fetchedAt: Date.now(), loading: false, error: null };
    state.dmThreads.set(peerId, rec);
    syncThreadIntoSocial(peerId, data, { markRead });
    emit('dmThread', { peerId, thread: rec });
    return rec;
  } catch (err) {
    const rec = {
      ...prev,
      loading: false,
      error: err.message || '加载私聊失败',
      errorStatus: err.status || 0,
      isRateLimit: Boolean(err.isRateLimit),
    };
    state.dmThreads.set(peerId, rec);
    emit('dmThread', { peerId, thread: rec });
    return rec;
  }
}

export async function fetchForumPost(postId, { nocache = false } = {}) {
  if (!postId) return null;
  const preview = state.forum.find((p) => p.post_id === postId) || null;
  const prev = state.forumDetails.get(postId) || {};
  if (CONFIG.disableLocal || !state.local.has_agent) {
    const rec = { data: preview, fetchedAt: Date.now(), loading: false, error: null, fallback: true, mode: 'spectator' };
    state.forumDetails.set(postId, rec);
    emit('forumPost', { postId, detail: rec });
    return rec;
  }
  const bestKnown = prev.data?.content ? prev.data : (prev.data || preview);
  state.forumDetails.set(postId, { ...prev, data: bestKnown, loading: true, error: null, fallback: false, mode: prev.data?.content ? 'full' : 'loading' });
  emit('forumPost', { postId, detail: state.forumDetails.get(postId) });
  try {
    const url = localUrl(`/local/forum-post?id=${encodeURIComponent(postId)}`, nocache);
    const raw = await getJSON(url, { retry429: true, retryDelayMs: 2000 });
    const data = (raw && typeof raw === 'object' && raw.post && typeof raw.post === 'object' && !raw.content)
      ? { ...raw.post, replies: raw.post.replies ?? raw.replies }
      : raw;
    const rec = { data, fetchedAt: Date.now(), loading: false, error: null, fallback: false, mode: 'full' };
    state.forumDetails.set(postId, rec);
    emit('forumPost', { postId, detail: rec });
    return rec;
  } catch (err) {
    // NEVER lie about missing local credentials when local agent IS configured!
    const noCred = err.status === 404 && !state.local.has_agent;
    const preserved = prev.data?.content ? prev.data : preview;
    const rec = {
      data: preserved,
      fetchedAt: Date.now(),
      loading: false,
      error: err.status === 429
        ? '上游接口限流中（HTTP 429），稍候 2~3 秒点「刷新全文」即可加载完整正文与留言。'
        : (err.message || '加载帖子全文失败'),
      errorStatus: err.status || 0,
      isRateLimit: Boolean(err.isRateLimit),
      fallback: noCred,
      mode: noCred ? 'spectator' : (preserved?.content ? 'full' : 'error'),
    };
    state.forumDetails.set(postId, rec);
    emit('forumPost', { postId, detail: rec });
    return rec;
  }
}

function setOnline(v) {
  if (state.online === v) return;
  state.online = v;
  emit('online', v);
}

const tasks = [];

function loop(fn, everyMs, { critical = false } = {}) {
  const task = { fn, everyMs, critical, failures: 0, timer: 0, running: false };
  const scheduleNext = (delay) => {
    clearTimeout(task.timer);
    task.timer = setTimeout(tick, Math.max(500, delay));
  };
  const tick = async () => {
    const delay = typeof task.everyMs === 'function' ? task.everyMs() : task.everyMs;
    if (document.hidden && (CONFIG.pauseWhenHidden || !task.critical)) { scheduleNext(delay); return; }
    if (task.running) { scheduleNext(delay); return; }
    task.running = true;
    let hit429 = false;
    try { await task.fn(); task.failures = 0; } catch (err) {
      task.failures++;
      if (err?.status === 429) hit429 = true;
      if (task.critical && task.failures >= 2) setOnline(false);
      if (task.failures <= 2) console.warn('[store]', err.message);
    } finally {
      task.running = false;
    }
    const nextDelay = typeof task.everyMs === 'function' ? task.everyMs() : task.everyMs;
    const backedOff = nextDelay * Math.min(4, 1 + task.failures);
    scheduleNext(hit429 ? Math.max(backedOff, 15000) : backedOff);
  };
  task.reschedule = () => {
    clearTimeout(task.timer);
    const d = typeof task.everyMs === 'function' ? task.everyMs() : task.everyMs;
    task.timer = setTimeout(tick, Math.min(800, d));
  };
  tasks.push(task);
  tick();
}

export function getRefreshMode() {
  return state.refreshMode;
}

export function setRefreshMode(id) {
  if (!REFRESH_MODES.some((m) => m.id === id)) return;
  state.refreshMode = id;
  try { localStorage.setItem(REFRESH_STORAGE_KEY, id); } catch { /* ignore */ }
  for (const t of tasks) t.reschedule();
  emit('refreshMode', modeSpec(id));
}

export async function refreshNow() {
  if (state.syncing) return;
  state.syncing = true;
  emit('syncing', true);
  const jobs = [pollOverview(true)];
  if (isTabVisible('feed')) jobs.push(pollEvents(true));
  if (isTabVisible('market') && CONFIG.apiStyle !== 'static') {
    jobs.push(pollMarketSummary(true));
    if (state.klineItem) jobs.push(loadKline(state.klineItem, state.klineQuality, state.klineInterval, { nocache: true }));
  }
  if (isTabVisible('forum')) jobs.push(pollForum(true));
  if (isTabVisible('rank') || isTabVisible('town')) jobs.push(pollLeaderboards(true));
  if (!CONFIG.disableLocal) {
    jobs.push(pollSocial({ sync: true }));
    if (state.local.has_agent) {
      jobs.push(
        pollLocal(true),
        pollLocalBlock(true),
        pollInbox(true),
        pollBroadcasts(true),
        fetchLedger({ limit: 50, offset: 0, nocache: true }),
        pollJournal(),
      );
    }
  }
  await Promise.allSettled(jobs);
  state.syncing = false;
  emit('syncing', false);
}

export async function refreshOverviewSoon(delay = 1500) {
  setTimeout(() => pollOverview().catch(() => {}), delay);
}

let visibilityBound = false;
function bindVisibilityRefresh() {
  if (visibilityBound || !CONFIG.pauseWhenHidden) return;
  visibilityBound = true;
  let lastResume = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const now = Date.now();
    if (now - lastResume < 5000) return;
    lastResume = now;
    pollOverview().catch(() => {});
    if (isTabVisible('feed')) pollEvents().catch(() => {});
  });
}

export async function start() {
  if (CONFIG.disableLocal) {
    state.local = { has_agent: false };
  } else {
    try { state.local = await getJSON('/local/status'); } catch { state.local = { has_agent: false }; }
  }
  emit('local', state.local);
  try { await pollOverview(); } catch (err) { console.warn('[store] first overview failed', err.message); setOnline(false); }
  bindVisibilityRefresh();
  const pm = CONFIG.pollMs || {};
  const specMs = () => {
    const m = modeSpec();
    if (CONFIG.mode === 'toy') return state.redacted ? (pm.overviewRedacted || m.spectatorMs) : (pm.overviewLive || m.spectatorMs);
    return m.spectatorMs;
  };
  const locMs = () => modeSpec().localMs;
  const slowMs = () => modeSpec().slowMs;

  if (isTabVisible('feed')) {
    loop(() => pollEvents(false), specMs);
  }
  loop(() => pollOverview(false), specMs, { critical: true });
  if (isTabVisible('rank') || isTabVisible('town')) {
    loop(() => pollLeaderboards(false), () => Math.max(slowMs(), pm.leaderboards ? Math.min(pm.leaderboards, slowMs()) : slowMs()));
  }
  if (isTabVisible('market') && CONFIG.apiStyle !== 'static') {
    loop(() => pollMarketSummary(false), slowMs);
    loop(() => (state.klineItem ? loadKline(state.klineItem, state.klineQuality, state.klineInterval) : Promise.resolve()), () => Math.max(30000, slowMs()));
  }
  if (isTabVisible('news')) {
    loop(() => pollNewspaper(false), () => Math.max(60000, slowMs() * 2));
  }
  if (isTabVisible('forum')) {
    loop(() => pollForum(false), () => Math.max(60000, slowMs()));
  }
  if (!CONFIG.disableLocal) {
    // Keep total authenticated upstream traffic well under ~12 req/min (account shared cap is 45 req/min)
    loop(() => pollLocal(false), () => Math.max(15000, locMs()));
    loop(() => pollLocalBlock(false), () => Math.max(25000, locMs() * 2));
    loop(() => pollInbox(false), () => Math.max(25000, locMs() * 2));
    loop(() => pollBroadcasts(false), () => Math.max(35000, locMs() * 3));
    loop(() => pollOrders(false), () => Math.max(60000, slowMs()));
    loop(() => fetchLedger({ limit: 50, offset: 0, background: true }), () => Math.max(45000, slowMs()));
    // Pure local file/state endpoints (0 upstream requests) stay snappy!
    loop(() => pollJournal(), () => Math.min(4000, locMs()));
    loop(() => pollSocial(), () => Math.min(4000, locMs()));
  }
}
