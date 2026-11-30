/* Persistence: the only module that touches localStorage. Keys (AGENTS.md §3):
     deviator.theme   'light' | 'night' | 'auto'
     deviator.active  in-progress measurement session (opaque to this module apart from the {v:1} envelope)
     deviator.nav     {screen, id?, from?}: where a reload resumes outside a measurement session
     deviator.tables  saved deviation tables (validated on every read)
   Storage can be missing, full or corrupt (private windows, blocked site data): reads fall back to defaults,
   writes never throw, and `writeOk` tells the UI whether the last write persisted. */

import { round05 } from './math.js';
import { isIsoUtc, nowUtc } from './time.js';

export const KEYS = Object.freeze({
  theme: 'deviator.theme',
  active: 'deviator.active',
  nav: 'deviator.nav',
  tables: 'deviator.tables'
});
export const PREFIX = 'deviator.';
export const APP_N = Object.freeze([6, 8, 12]);
export const ROUNDS = Object.freeze(['both', 'stbd', 'port']);
export const THEMES = Object.freeze(['light', 'night', 'auto']);

/** In-memory Storage stand-in (fallback when localStorage is unavailable, and for tests). */
export function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    clear: () => m.clear()
  };
}

/** localStorage if it really works (probe write), otherwise memory. */
export function browserStorage() {
  try {
    const ls = globalThis.localStorage;
    const probe = PREFIX + 'probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch (e) {
    return memoryStorage();
  }
}

/** Validate one saved table; returns a clean copy or null. Deviations are forced to 0.5° precision. */
export function normalizeTable(t) {
  if (!t || typeof t !== 'object') return null;
  const { n, dev } = t;
  if (!APP_N.includes(n) || !Array.isArray(dev) || dev.length !== n || !dev.every(Number.isFinite)) return null;
  if (typeof t.id !== 'string' || !t.id || !isIsoUtc(t.createdAt)) return null;
  return {
    id: t.id,
    title: typeof t.title === 'string' ? t.title.trim() : '',
    createdAt: t.createdAt,
    n,
    rounds: ROUNDS.includes(t.rounds) ? t.rounds : 'both',
    dev: dev.map(round05)
  };
}

const sameDev = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export function createStore(storage = browserStorage()) {
  const store = { writeOk: true };

  const read = key => { try { return storage.getItem(key); } catch (e) { return null; } };
  const write = (key, value) => {
    try {
      if (value === null) storage.removeItem(key); else storage.setItem(key, value);
      store.writeOk = true;
    } catch (e) { store.writeOk = false; }
    return store.writeOk;
  };
  const readJson = key => { const s = read(key); if (s == null) return null; try { return JSON.parse(s); } catch (e) { return null; } };

  /* ----- theme ----- */
  store.getTheme = () => { const t = read(KEYS.theme); return THEMES.includes(t) ? t : 'auto'; };
  store.setTheme = t => (THEMES.includes(t) ? write(KEYS.theme, t) : false);

  /* ----- active session and nav: versioned opaque envelopes ----- */
  const envelope = key => () => { const o = readJson(key); return o && typeof o === 'object' && !Array.isArray(o) && o.v === 1 ? o : null; };
  const putEnvelope = key => o => {
    if (o === null) return write(key, null);
    if (typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`${key} must be an object or null`);
    return write(key, JSON.stringify({ ...o, v: 1 }));
  };
  store.getActive = envelope(KEYS.active);
  store.setActive = putEnvelope(KEYS.active);
  store.getNav = envelope(KEYS.nav);
  store.setNav = putEnvelope(KEYS.nav);

  /* ----- saved tables, newest first ----- */
  store.listTables = () => {
    const a = readJson(KEYS.tables);
    return Array.isArray(a) ? a.map(normalizeTable).filter(Boolean) : [];
  };
  const saveList = list => write(KEYS.tables, JSON.stringify(list));
  store.getTable = id => store.listTables().find(t => t.id === id) || null;

  const uniqueId = (createdAt, list) => {
    const taken = new Set(list.map(t => t.id));
    const base = `${createdAt.slice(0, 10)}-${Date.now().toString(36)}`;
    let id = base, i = 1;
    while (taken.has(id)) id = base + (i++).toString(36);
    return id;
  };

  /** Save a freshly measured table (title defaults to ""). Throws RangeError on invalid input. */
  store.addTable = ({ n, dev, rounds = 'both', title = '', createdAt = nowUtc() }) => {
    const list = store.listTables();
    const t = normalizeTable({ id: uniqueId(createdAt, list), title, createdAt, n, rounds, dev });
    if (!t) throw new RangeError('addTable: invalid table');
    list.unshift(t);
    saveList(list);
    return t;
  };

  store.renameTable = (id, title) => {
    const list = store.listTables();
    const i = list.findIndex(t => t.id === id);
    if (i < 0) return null;
    list[i] = { ...list[i], title: String(title ?? '').trim() };
    saveList(list);
    return list[i];
  };

  store.deleteTable = id => {
    const list = store.listTables();
    const next = list.filter(t => t.id !== id);
    if (next.length === list.length) return false;
    saveList(next);
    return true;
  };

  /**
   * Import a table received through a share link. Returns { table, duplicate } or null if invalid.
   * A table with the same title, n and deviations as an existing one is a duplicate and is not added again.
   */
  store.importTable = ({ n, dev, rounds = 'both', title = '', createdAt = nowUtc() }) => {
    const list = store.listTables();
    const candidate = normalizeTable({ id: 'import', title, createdAt, n, rounds, dev });
    if (!candidate) return null;
    const dup = list.find(t => t.title === candidate.title && t.n === candidate.n && sameDev(t.dev, candidate.dev));
    if (dup) return { table: dup, duplicate: true };
    const table = { ...candidate, id: uniqueId(candidate.createdAt, list) };
    list.unshift(table);
    saveList(list);
    return { table, duplicate: false };
  };

  /** Remove every deviator.* key (and nothing else on the origin). */
  store.eraseAll = () => {
    const keys = [];
    try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); } } catch (e) { /* ignore */ }
    keys.forEach(k => write(k, null));
    return keys.length;
  };

  return store;
}
