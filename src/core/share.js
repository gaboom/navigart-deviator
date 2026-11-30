/* Backend-free sharing: a self-contained URL hash plus a human-readable chat text (AGENTS.md §3). Pure, no DOM. */

import { APP_N, ROUNDS } from './store.js';
import { isIsoUtc } from './time.js';
import { fmt3, fmtDev, headingsFor } from './math.js';

export const SHARE_ORIGIN = 'https://deviator.navigart.net/';
const MAX_TITLE = 120;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `#t=v1&title=…&d=YYYY-MM-DD&n=8&dev=…&c=…&r=…` for a saved table. An empty title is left out. */
export function encodeShare(t) {
  const q = new URLSearchParams();
  q.set('t', 'v1');
  if (t.title) q.set('title', t.title);
  q.set('d', t.createdAt.slice(0, 10));
  q.set('n', String(t.n));
  q.set('dev', t.dev.join(','));
  q.set('c', t.createdAt);
  q.set('r', t.rounds);
  return '#' + q.toString().replace(/%2C/gi, ',').replace(/%3A/gi, ':');
}

/**
 * Parse a location hash into the input of store.importTable, or null when it is not a valid v1 share.
 * Rejects n outside 6/8/12, wrong dev length and non-finite or absurd values; never throws.
 */
export function parseShare(hash) {
  try {
    const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    if (q.get('t') !== 'v1') return null;
    const n = Number(q.get('n'));
    if (!APP_N.includes(n)) return null;
    const dev = String(q.get('dev') || '').split(',').map(Number);
    if (dev.length !== n || !dev.every(v => Number.isFinite(v) && Math.abs(v) <= 90)) return null;
    const d = q.get('d'), c = q.get('c'), r = q.get('r');
    let createdAt;
    if (c && isIsoUtc(c)) createdAt = c;
    else if (d && DATE_RE.test(d) && isIsoUtc(d + 'T00:00:00Z')) createdAt = d + 'T00:00:00Z';
    else return null;
    return {
      title: (q.get('title') || '').trim().slice(0, MAX_TITLE),
      n, dev, createdAt,
      rounds: ROUNDS.includes(r) ? r : 'both'
    };
  } catch (e) { return null; }
}

/** The text pasted into WhatsApp / Signal / SMS: a header, the table and the import link. */
export function shareText(t, label) {
  const lines = headingsFor(t.n).map((h, i) => `${fmt3(h).slice(0, 3)}: ${fmtDev(t.dev[i])}`);
  const head = `${label} · deviation${t.title ? ` (${t.createdAt.slice(0, 10)})` : ''}`;
  return `${head}\n${lines.join('\n')}\n${SHARE_ORIGIN}${encodeShare(t)}`;
}
