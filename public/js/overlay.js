// Core-owned overlays that plugins reach through `api.ui`:
//   notify()      – a dismissible notice card at the top of the map (one at a time)
//   openOverlay() – a full-screen dialog over the map. Its body is either a sandboxed iframe
//                   (`url`, e.g. a live-match viewer) or an element the plugin draws into
//                   itself (`mount(el)`, e.g. a canvas theater).
// Plugins never build these themselves, so every overlay gets the same escaping, URL rules,
// sandbox and keyboard handling: one overlay at a time, Esc / the close button / a click on
// the backdrop close it, and while it is open the rest of the page is inert and the map's
// keyboard shortcuts are off (body.overlay-open).
import { escapeHtml as h } from './util.js';

let noticeEl = null, overlayEl = null;
// The open overlay: { owner, body, onClose, onKey, cleanup, closed, inerted, restoreFocus }
let current = null;

function el(tag, cls, html = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
}

// notify({ badge, title, desc, actions: [{ label, primary, onClick }] })
export function notify({ badge = '', title = '', desc = '', actions = [] } = {}) {
  if (!noticeEl) {
    noticeEl = el('div', 'frame wood plugin-notice');
    noticeEl.setAttribute('role', 'status');
    noticeEl.hidden = true;
    document.body.appendChild(noticeEl);
  }
  noticeEl.innerHTML = `${badge ? `<span class="chip paid">${h(badge)}</span>` : ''}<div class="pn-title">${h(title)}</div>${desc ? `<div class="pn-desc">${h(desc)}</div>` : ''}<div class="pn-actions"></div>`;
  const row = noticeEl.querySelector('.pn-actions');
  const close = () => { noticeEl.hidden = true; };
  for (const a of actions) {
    const b = el('button', a.primary ? 'frame btn' : 'subtab');
    b.type = 'button';
    b.textContent = String(a.label || '好的');
    b.addEventListener('click', () => { close(); a.onClick?.(); });
    row.appendChild(b);
  }
  const later = el('button', 'subtab');
  later.type = 'button';
  later.textContent = actions.length ? '稍后再看' : '知道了';
  later.addEventListener('click', close);
  row.appendChild(later);
  noticeEl.hidden = false;
  return close;
}

// Only https pages (or http on this machine, for local development) may be framed.
export function checkFrameUrl(url) {
  let u;
  try { u = new URL(String(url), location.href); } catch { throw new Error('无效的地址'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('只能打开 https 页面');
  return u;
}

export const overlayOpen = () => !!current;

const tag = (owner) => (owner ? `[plugin:${owner}]` : '[overlay]');
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

function setTitles(title, subtitle) {
  overlayEl.querySelector('.po-title').textContent = String(title ?? '');
  overlayEl.querySelector('.po-sub').textContent = String(subtitle ?? '');
}

// Capture phase on window, so it runs before the map's handler and anything else on the page.
function onKeyDown(e) {
  if (!current || e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopImmediatePropagation();
    closeOverlay();
    return;
  }
  if (!current.onKey) return;
  // Typing in a field inside the overlay is the plugin's own business.
  if (e.target instanceof Element && overlayEl.contains(e.target) && e.target.closest(EDITABLE)) return;
  current.onKey(e);
  // A key the plugin handled (preventDefault) goes no further.
  if (e.defaultPrevented) e.stopPropagation();
}

function ensureOverlay() {
  if (overlayEl) return;
  overlayEl = el('div', 'plugin-overlay', `<div class="frame wood po-box" role="dialog" aria-modal="true" aria-labelledby="po-title"><div class="po-bar"><div class="po-head"><b class="po-title" id="po-title"></b><span class="po-sub muted"></span></div><button class="frame btn po-close" type="button">回到小镇 (Esc)</button></div></div>`);
  overlayEl.hidden = true;
  overlayEl.querySelector('.po-close').addEventListener('click', () => closeOverlay());
  overlayEl.addEventListener('click', (e) => { if (e.target === overlayEl) closeOverlay(); });
  window.addEventListener('keydown', onKeyDown, true);
  document.body.appendChild(overlayEl);
}

// Everything else on the page stops taking clicks and focus while an overlay is open.
function setPageInert(on, session) {
  if (on) {
    session.inerted = [...document.body.children].filter((n) => n !== overlayEl && !n.inert);
    for (const n of session.inerted) n.inert = true;
  } else {
    for (const n of session.inerted || []) n.inert = false;
    session.inerted = null;
  }
}

function adoptCleanup(session, fn) {
  if (typeof fn !== 'function') return;
  if (!session.closed) { session.cleanup = fn; return; }
  try { fn(); } catch (err) { console.error(tag(session.owner), 'overlay cleanup failed', err); }
}

function showMountError(session) {
  if (!session.closed) session.body.replaceChildren(el('p', 'po-error', '浮层内容加载失败，详情见浏览器控制台。'));
}

// closeOverlay() closes whatever is open; closeOverlay(owner) only that plugin's overlay.
export function closeOverlay(owner) {
  const session = current;
  if (!session || (owner !== undefined && session.owner !== owner)) return false;
  current = null;
  session.closed = true;
  overlayEl.hidden = true;
  document.body.classList.remove('overlay-open');
  setPageInert(false, session);
  try { session.cleanup?.(); } catch (err) { console.error(tag(session.owner), 'overlay cleanup failed', err); }
  session.body.remove(); // also stops an iframe
  // Focus goes back before onClose, so an overlay that onClose opens keeps the focus it takes.
  if (session.restoreFocus?.isConnected) session.restoreFocus.focus({ preventScroll: true });
  try { session.onClose?.(); } catch (err) { console.error(tag(session.owner), 'overlay onClose failed', err); }
  return true;
}

// Close whatever is open before a new overlay takes the screen. The old overlay's cleanup or
// onClose may itself open an overlay; the newer request wins, so close that one as well (it gets
// its own cleanup and onClose too), but give up rather than loop forever.
const MAX_REPLACED = 5;
function closeForReplacement() {
  for (let i = 0; current; i++) {
    if (i === MAX_REPLACED) throw new Error('openOverlay：旧浮层的关闭回调一直在打开新浮层');
    closeOverlay();
  }
}

// openOverlay({ title, subtitle, url | mount, onKey, onClose, owner }) -> { close(), setTitle(title, subtitle), open }
//   url:   https page shown in a sandboxed iframe.
//   mount: (el, handle) => cleanup?  The plugin fills `el` (DOM, canvas, ...). It may return a
//          cleanup function (or a promise of one), called when the overlay closes.
//   onKey: (KeyboardEvent) => void   mount overlays only: every key except Esc while open, even
//          when focus has left `el`. Call e.preventDefault() on keys you handle.
export function openOverlay({ title = '', subtitle = '', url, mount, onKey, onClose, owner } = {}) {
  const hasUrl = url !== undefined && url !== null && url !== '';
  if (hasUrl === (typeof mount === 'function')) throw new Error('openOverlay 需要 url 或 mount(el) 二选一');
  const u = hasUrl ? checkFrameUrl(url) : null;
  closeForReplacement(); // one at a time; replaced overlays still get their cleanup and onClose
  ensureOverlay();

  let body;
  if (u) {
    body = document.createElement('iframe');
    body.className = 'po-frame';
    body.title = String(title || '外部页面');
    body.referrerPolicy = 'no-referrer';
    body.allow = 'autoplay; fullscreen';
    // Cross-origin pages keep their own origin (cookies, storage). A same-origin page loses it,
    // otherwise allow-scripts + allow-same-origin would let it lift its own sandbox.
    const sameOrigin = u.origin === location.origin;
    body.setAttribute('sandbox', `allow-scripts allow-popups allow-forms${sameOrigin ? '' : ' allow-same-origin'}`);
    body.src = u.href;
  } else {
    body = el('div', 'po-content');
    body.tabIndex = -1; // focusable, so keys land inside the overlay
  }

  const session = {
    owner,
    body,
    onClose: typeof onClose === 'function' ? onClose : null,
    onKey: !u && typeof onKey === 'function' ? onKey : null,
    cleanup: null,
    closed: false,
    inerted: null,
    restoreFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
  };
  const handle = Object.freeze({
    close: () => (current === session ? closeOverlay() : false),
    setTitle: (t, s) => { if (current === session) setTitles(t, s); },
    get open() { return current === session; },
  });

  overlayEl.querySelector('.po-box').appendChild(body);
  setTitles(title, subtitle);
  current = session;
  overlayEl.hidden = false;
  document.body.classList.add('overlay-open');
  setPageInert(true, session);
  (u ? overlayEl.querySelector('.po-close') : body).focus({ preventScroll: true });

  if (!u) {
    let ret;
    try {
      ret = mount(body, handle);
    } catch (err) {
      showMountError(session);
      throw err;
    }
    if (ret && typeof ret.then === 'function') {
      ret.then((fn) => adoptCleanup(session, fn), (err) => {
        showMountError(session);
        console.error(tag(owner), 'overlay mount failed', err);
      });
    } else {
      adoptCleanup(session, ret);
    }
  }
  return handle;
}
