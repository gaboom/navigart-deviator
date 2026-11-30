/* In-progress measurement session (pure: no DOM, no storage). See AGENTS.md §1.1 and §2 item 3.

   The raw chartplotter reading is the source of truth: a round stores `cog[i]` (or null while unmeasured) per grid
   heading i (heading = i · 360/n). Deviation is always derived from it with the session's *current* ref/variation.
   Every function returns a new session object; callers persist it with store.setActive. */

import { APP_N } from './store.js';
import { norm, steerHeading, defaultCog, deviationFromCog, consolidate, snapHeading, headingsFor } from './math.js';

const SCREENS = ['setup', 'measure', 'review'];
const DIRS = ['stbd', 'port'];
const isNum = x => typeof x === 'number' && Number.isFinite(x);
const opposite = dir => (dir === 'stbd' ? 'port' : 'stbd');

export const stepOf = n => 360 / n;
export const gridIndex = (n, heading) => Math.round(norm(heading) / stepOf(n)) % n;

export function defaultSetup() {
  return { n: 8, start: 0, dir: 'stbd', ref: 'M', vr: 0, geoTried: false };
}

export function newSession(setup = defaultSetup()) {
  return { screen: 'setup', setup: { ...defaultSetup(), ...setup }, rounds: { stbd: null, port: null }, draft: null, last: null };
}

/* ---------- setup ---------- */

/** Change one setup field; precision changes re-snap the start heading onto the new grid. */
export function withSetup(s, patch) {
  const setup = { ...s.setup, ...patch };
  if ('n' in patch) setup.start = snapHeading(setup.start, headingsFor(setup.n));
  if ('vr' in patch) setup.vr = Math.max(-30, Math.min(30, Math.round(setup.vr)));
  return { ...s, setup };
}

/* ---------- derived values ---------- */

export const roundDir = (s, which) => (which === 'first' ? s.setup.dir : opposite(s.setup.dir));

/** Compass course steered at step k of the draft round. */
export const draftCc = (s, k) => steerHeading(s.setup.start, s.draft.dir, k, s.setup.n);

/** The COG shown for step k: the raw reading, or the zero-deviation default while unmeasured. */
export function draftCogAt(s, k) {
  const i = gridIndex(s.setup.n, draftCc(s, k));
  const raw = s.draft.cog[i];
  return raw == null ? defaultCog(draftCc(s, k), s.setup.ref, s.setup.vr) : raw;
}
export const draftMeasuredAt = (s, k) => s.draft.cog[gridIndex(s.setup.n, draftCc(s, k))] != null;
export const draftComplete = s => s.draft.cog.every(v => v != null);

/** Deviation of a measured step, derived from its raw COG with the current ref/variation. */
export const draftDevAt = (s, k) => deviationFromCog({ cc: draftCc(s, k), cog: draftCogAt(s, k), ref: s.setup.ref, variation: s.setup.vr });

/** Derived deviations per round ({ stbd, port }, each null if not swung), indexed by grid heading. */
export function roundDevs(s) {
  const { n, ref, vr } = s.setup, H = headingsFor(n), out = { stbd: null, port: null };
  for (const dir of DIRS) {
    const r = s.rounds[dir];
    if (r) out[dir] = r.cog.map((cog, i) => deviationFromCog({ cc: H[i], cog, ref, variation: vr }));
  }
  return out;
}

/** Consolidated table ready for store.addTable, or throws if no round is complete. */
export function tableFromSession(s) {
  const d = roundDevs(s);
  const { dev, rounds } = consolidate(d.stbd, d.port);
  return { n: s.setup.n, dev, rounds };
}

export const hasBothRounds = s => Boolean(s.rounds.stbd && s.rounds.port);
export const secondRoundDir = s => opposite(s.setup.dir);
/** The round (if any) that has not been swung yet. */
export const missingRound = s => (hasBothRounds(s) ? null : s.rounds.stbd ? 'port' : 'stbd');

/* ---------- transitions ---------- */

/** Step number k at which a round turning `dir` from the setup start reaches the given compass heading. */
const stepIndexOf = (s, dir, heading) => {
  const { n, start } = s.setup;
  for (let k = 0; k < n; k++) if (gridIndex(n, steerHeading(start, dir, k, n)) === gridIndex(n, heading)) return k;
  return 0;
};

const blank = n => new Array(n).fill(null);

/** Setup → first round. */
export function startMeasure(s) {
  const { n, dir } = s.setup;
  return { ...s, screen: 'measure', rounds: { stbd: null, port: null }, last: null, draft: { kind: 'first', dir, cog: blank(n), k: 0 } };
}

/** Review → swing the round that has not been done yet; it starts where the boat currently is. */
export function startSecondRound(s) {
  const dir = secondRoundDir(s), n = s.setup.n;
  const draft = { kind: 'second', dir, cog: blank(n), k: 0 };
  return { ...s, screen: 'measure', draft: { ...draft, k: s.last == null ? 0 : stepIndexOf(s, dir, s.last) } };
}

/** Review → re-measure a single grid heading of an existing round (staged: nothing changes until FINISH). */
export function startRemeasure(s, dir, idx) {
  const cog = s.rounds[dir].cog.slice();
  cog[idx] = null;
  return { ...s, screen: 'measure', draft: { kind: 'single', dir, cog, k: stepIndexOf(s, dir, idx * stepOf(s.setup.n)) } };
}

export const goTo = (s, k) => ({ ...s, draft: { ...s.draft, k: ((k % s.setup.n) + s.setup.n) % s.setup.n } });

/** Set (and thereby mark measured) the raw COG of step k. */
export function setCog(s, k, value) {
  const i = gridIndex(s.setup.n, draftCc(s, k)), cog = s.draft.cog.slice();
  cog[i] = norm(Math.round(value));
  return { ...s, draft: { ...s.draft, cog } };
}

/** Mark step k measured at its current (default) value, e.g. a tap on the white COG box. */
export const markMeasured = (s, k) => (draftMeasuredAt(s, k) ? s : setCog(s, k, draftCogAt(s, k)));

/** FINISH: commit the draft into its round and go to review. */
export function finishDraft(s) {
  if (!s.draft || !draftComplete(s)) throw new RangeError('finishDraft: not every heading is measured');
  const last = draftCc(s, s.draft.k);
  return { ...s, screen: 'review', rounds: { ...s.rounds, [s.draft.dir]: { cog: s.draft.cog.slice() } }, draft: null, last };
}

/** ABORT: a first round discards the whole session (returns null); later rounds and re-measures return to review untouched. */
export function abortDraft(s) {
  if (s.draft.kind === 'first') return null;
  return { ...s, screen: 'review', draft: null };
}

/* ---------- persistence shape ---------- */

const okCogs = (a, n) => Array.isArray(a) && a.length === n && a.every(v => v === null || (isNum(v) && v >= 0 && v < 360));

/** Validate a stored `deviator.active` record; returns a clean session or null. Never trusts the stored shape. */
export function normalizeActive(o) {
  if (!o || typeof o !== 'object') return null;
  const su = o.setup;
  if (!SCREENS.includes(o.screen) || !su || !APP_N.includes(su.n)) return null;
  const n = su.n;
  if (!DIRS.includes(su.dir) || !['M', 'T'].includes(su.ref) || !isNum(su.vr) || !isNum(su.start)) return null;
  if (!headingsFor(n).includes(su.start)) return null;
  const setup = { n, start: su.start, dir: su.dir, ref: su.ref, vr: Math.max(-30, Math.min(30, Math.round(su.vr))), geoTried: Boolean(su.geoTried) };
  const rounds = { stbd: null, port: null };
  for (const dir of DIRS) {
    const r = o.rounds && o.rounds[dir];
    if (r) { if (!okCogs(r.cog, n) || r.cog.includes(null)) return null; rounds[dir] = { cog: r.cog.slice() }; }
  }
  let draft = null;
  if (o.draft) {
    const d = o.draft;
    if (!DIRS.includes(d.dir) || !['first', 'second', 'single'].includes(d.kind) || !okCogs(d.cog, n) || !Number.isInteger(d.k) || d.k < 0 || d.k >= n) return null;
    draft = { kind: d.kind, dir: d.dir, cog: d.cog.slice(), k: d.k };
  }
  const last = isNum(o.last) ? norm(o.last) : null;
  if (o.screen === 'measure' && !draft) return null;
  if (o.screen === 'review' && !(rounds.stbd || rounds.port)) return null;
  return { screen: o.screen, setup, rounds, draft: o.screen === 'measure' ? draft : null, last };
}
