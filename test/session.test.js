import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/session.js';
import { headingsFor } from '../src/core/math.js';

const ready = (setup = {}) => S.startMeasure(S.withSetup(S.newSession(), setup));

/** Measure every step of the current draft with a COG that is `plus` degrees off the default. */
const fillDraft = (s, plus = 0) => {
  for (let k = 0; k < s.setup.n; k++) s = S.setCog(s, k, S.draftCogAt(s, k) + plus);
  return s;
};

test('changing precision re-snaps the start heading circularly; variation is clamped', () => {
  const s = S.withSetup(S.withSetup(S.newSession(), { n: 12, start: 330 }), { n: 6 });
  assert.equal(s.setup.start, 0);
  assert.equal(S.withSetup(s, { vr: 99 }).setup.vr, 30);
  assert.equal(S.withSetup(s, { vr: -31.4 }).setup.vr, -30);
});

test('unmeasured steps show the zero-deviation default and count as unmeasured', () => {
  const s = ready({ ref: 'T', vr: 4, start: 0 });
  assert.equal(S.draftMeasuredAt(s, 0), false);
  assert.equal(S.draftCogAt(s, 0), 4);          // COG that means zero deviation on a TRUE plotter, V = +4
  assert.equal(S.draftCogAt(s, 1), 49);          // second step is 45 + 4
  assert.equal(S.draftComplete(s), false);
});

test('the raw COG is the truth: editing variation re-derives measured deviation', () => {
  let s = ready({ ref: 'T', vr: 4, start: 90 });
  s = S.setCog(s, 0, 97);                        // CC 090, COG 097 T
  assert.equal(S.draftDevAt(s, 0), 3);           // MC = 93, δ = +3 (worked example)
  s = S.withSetup(s, { vr: 6 });
  assert.equal(S.draftDevAt(s, 0), 1);           // same raw COG, V = 6 → +1
  s = S.withSetup(s, { ref: 'M' });
  assert.equal(S.draftDevAt(s, 0), 7);           // reading is now magnetic: 097M − 090C
});

test('a measured step keeps its raw COG when only the unmeasured defaults move', () => {
  let s = ready({ ref: 'M', start: 0 });
  s = S.markMeasured(s, 0);
  assert.equal(S.draftMeasuredAt(s, 0), true);
  assert.equal(S.draftCogAt(s, 0), 0);
  s = S.withSetup(s, { ref: 'T', vr: 5 });
  assert.equal(S.draftCogAt(s, 0), 0);           // still the raw reading
  assert.equal(S.draftCogAt(s, 1), 50);          // unmeasured follow the new default
});

test('port rounds steer the grid in the opposite order and store by grid heading', () => {
  let s = ready({ n: 8, start: 0, dir: 'port' });
  assert.deepEqual([0, 1, 2].map(k => S.draftCc(s, k)), [0, 315, 270]);
  s = S.setCog(s, 1, 321);                       // CC 315
  assert.equal(s.draft.cog[7], 321);
  assert.equal(s.draft.cog[1], null);
});

test('finish needs every heading; abort of a first round discards the session', () => {
  let s = ready();
  assert.throws(() => S.finishDraft(s), RangeError);
  assert.equal(S.abortDraft(s), null);
  s = S.goTo(fillDraft(s), 7);
  const done = S.finishDraft(s);
  assert.equal(done.screen, 'review');
  assert.equal(done.draft, null);
  assert.equal(done.rounds.stbd.cog.length, 8);
  assert.equal(done.rounds.port, null);
  assert.equal(done.last, 315);                   // boat finished the stbd round at the last step (k = 7)
});

test('second round starts where the boat is and aborts back to review untouched', () => {
  let s = S.finishDraft(S.goTo(fillDraft(ready()), 7));
  assert.equal(S.missingRound(s), 'port');
  const second = S.startSecondRound(s);
  assert.equal(second.draft.dir, 'port');
  assert.equal(S.draftCc(second, second.draft.k), 315);
  assert.equal(second.draft.k, 1);
  const partial = S.setCog(second, 1, 316);
  const aborted = S.abortDraft(partial);
  assert.equal(aborted.screen, 'review');
  assert.equal(aborted.rounds.port, null);
  assert.deepEqual(aborted.rounds.stbd, s.rounds.stbd);
  const both = S.finishDraft(fillDraft(second, 1));
  assert.equal(S.hasBothRounds(both), true);
  assert.equal(S.missingRound(both), null);
});

test('re-measure is staged: abort restores the previous reading, finish replaces it', () => {
  const s = S.finishDraft(fillDraft(ready(), 2));       // every heading is 2° east of default → dev +2
  const before = s.rounds.stbd.cog.slice();
  const re = S.startRemeasure(s, 'stbd', 3);
  assert.equal(re.draft.kind, 'single');
  assert.equal(S.draftCc(re, re.draft.k), 135);
  assert.equal(S.draftMeasuredAt(re, re.draft.k), false);
  assert.equal(S.draftComplete(re), false);
  assert.deepEqual(S.abortDraft(re).rounds.stbd.cog, before);
  const redone = S.finishDraft(S.setCog(re, re.draft.k, 140));
  assert.equal(redone.rounds.stbd.cog[3], 140);
  assert.deepEqual(redone.rounds.stbd.cog.filter((_, i) => i !== 3), before.filter((_, i) => i !== 3));
});

test('table consolidates both rounds to 0.5° and records which rounds exist', () => {
  let s = S.finishDraft(fillDraft(ready(), 2));
  assert.deepEqual(S.tableFromSession(s), { n: 8, dev: new Array(8).fill(2), rounds: 'stbd' });
  s = S.finishDraft(fillDraft(S.startSecondRound(s), 5));
  const t = S.tableFromSession(s);
  assert.equal(t.rounds, 'both');
  assert.deepEqual(t.dev, new Array(8).fill(3.5));
});

test('table derivation follows the session ref/variation at save time', () => {
  let s = ready({ ref: 'T', vr: 4 });
  s = S.finishDraft(fillDraft(s));                       // defaults are the zero-deviation COGs
  assert.deepEqual(S.tableFromSession(s).dev, new Array(8).fill(0));
  s = S.withSetup(s, { vr: 6 });                         // the plotter was really offset by 2° of variation
  assert.deepEqual(S.tableFromSession(s).dev, new Array(8).fill(-2));
});

test('normalizeActive round-trips a valid session and rejects damaged ones', () => {
  const s = S.startRemeasure(S.finishDraft(fillDraft(ready({ n: 6 }))), 'stbd', 2);
  const copy = JSON.parse(JSON.stringify(s));
  assert.deepEqual(S.normalizeActive(copy), s);
  assert.equal(S.normalizeActive(null), null);
  assert.equal(S.normalizeActive({ ...copy, screen: 'deviation' }), null);
  assert.equal(S.normalizeActive({ ...copy, setup: { ...copy.setup, n: 7 } }), null);
  assert.equal(S.normalizeActive({ ...copy, setup: { ...copy.setup, start: 10 } }), null);
  assert.equal(S.normalizeActive({ ...copy, draft: { ...copy.draft, cog: [1, 2] } }), null);
  assert.equal(S.normalizeActive({ ...copy, draft: { ...copy.draft, k: 99 } }), null);
  assert.equal(S.normalizeActive({ ...copy, draft: null }), null);                  // measure without a draft
  const rounds = { stbd: null, port: null };
  assert.equal(S.normalizeActive({ ...copy, screen: 'review', draft: null, rounds }), null); // review without data
  assert.deepEqual(S.normalizeActive({ screen: 'setup', setup: S.defaultSetup() }).rounds, rounds);
});

test('grid helpers', () => {
  assert.equal(S.gridIndex(12, 330), 11);
  assert.equal(S.gridIndex(8, 359.9), 0);
  assert.deepEqual(headingsFor(6).map(h => S.gridIndex(6, h)), [0, 1, 2, 3, 4, 5]);
});
