/* Boot: storage, theme, shell guards, share-link import, resume, service worker. */
import { createStore, browserStorage } from '../core/store.js';
import { normalizeActive } from '../core/session.js';
import { detectVariation } from '../core/wmm.js';
import { parseShare } from '../core/share.js';
import { createRouter } from './router.js';
import { applyTheme, followSystemTheme, installGuards, installBackTrap } from '../ui/shell.js';
import * as start from '../screens/start.js';
import * as setup from '../screens/setup.js';
import * as measure from '../screens/measure.js';
import * as review from '../screens/review.js';
import * as deviation from '../screens/deviation.js';
import * as saved from '../screens/saved.js';
import * as settings from '../screens/settings.js';

const storage = browserStorage();
const persistent = (() => { try { return storage === globalThis.localStorage; } catch (e) { return false; } })();
const store = createStore(storage);

applyTheme(store.getTheme());
followSystemTheme(store.getTheme);
installGuards();
installBackTrap();

/* A thin banner when nothing can be saved (private mode, quota, blocked storage). Never blocks the app. */
let noticeEl = null, noticeTimer = 0;
function notify(msg) {
  const text = msg || 'Storage is unavailable: your data will not be kept.';
  if (!noticeEl) { noticeEl = document.createElement('div'); noticeEl.className = 'notice'; document.body.appendChild(noticeEl); }
  noticeEl.textContent = text;
  noticeEl.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeEl.hidden = true; }, 7000);
}

const sess = {
  load: () => normalizeActive(store.getActive()),
  save(s) { store.setActive(s); if (!store.writeOk) notify(); },
  clear() { store.setActive(null); }
};

const root = document.getElementById('app');
const router = createRouter({
  root, store, base: { store, sess, detectVariation, notify },
  screens: { start, setup, measure, review, deviation, saved, settings },
  /* A measurement still in progress (e.g. a share link was opened mid-swing) takes over whenever Start would show. */
  intercept: (name, params) => {
    if (name === 'start') { const a = sess.load(); if (a) return [a.screen, {}]; }
    return [name, params];
  }
});

/** `#t=v1&…`: save the table silently, clear the hash so a reload cannot import twice, open it. Returns true if handled. */
function importFromHash() {
  const hash = location.hash;
  if (!hash.startsWith('#t=')) return false;
  const parsed = parseShare(hash);
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ignore */ }
  const result = parsed && store.importTable(parsed);
  if (!result) { notify('This share link is not valid.'); return false; }
  if (!store.writeOk) notify();
  router.go('deviation', { id: result.table.id, from: 'start' });
  return true;
}

function resume() {
  const active = sess.load();
  if (active) return router.go(active.screen);
  const nav = store.getNav();
  if (nav) {
    if (nav.screen === 'deviation' && store.getTable(nav.id)) return router.go('deviation', { id: nav.id, from: nav.from });
    if (nav.screen === 'saved') return router.go('saved', { from: 'start' });
    if (nav.screen === 'settings') return router.go('settings', { from: nav.from, id: nav.id, origin: nav.origin });
  }
  return router.go('start');
}

if (!persistent) notify();
if (!importFromHash()) resume();
/* A share link opened while the app is already running only changes the hash. */
window.addEventListener('hashchange', () => { importFromHash(); });

/* Offline: the service worker precaches the app. A new version takes over only on the next cold start. */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
