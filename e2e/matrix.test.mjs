/* Viewport × theme × screen matrix (AGENTS.md §4): no overflow, no console errors, tilt guard in landscape.
   Run: npm run e2e   (set E2E_SHOTS=<dir> to save a screenshot of every cell) */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newPage, overflow, VIEWPORTS } from './helpers.mjs';
import * as S from '../src/core/session.js';

let env;
before(async () => { env = await launch(); });
after(async () => { await env.close(); });

/* ----- seeded states built with the real session model ----- */
const sample = { stbd: [-2, 1.5, 4, 2.5, 0, -3, -4.5, -4], port: [-1, 2.5, 5, 3.5, 1, -2, -3.5, -3] };
const swing = (s, devs) => {
  for (let k = 0; k < 8; k++) s = S.setCog(s, k, S.draftCc(s, k) + devs[S.gridIndex(8, S.draftCc(s, k))] + (s.setup.ref === 'T' ? s.setup.vr : 0));
  return S.goTo(s, 7);
};
const setup = S.withSetup(S.newSession(), { ref: 'T', vr: 4 });
let first = S.startMeasure(setup);
const midMeasure = S.goTo(swing(first, sample.stbd), 3);
const midMeasurePartial = (() => { let s = S.startMeasure(setup); for (let k = 0; k < 3; k++) s = S.setCog(s, k, S.draftCc(s, k) + 4 + sample.stbd[k]); return S.goTo(s, 3); })();
const reviewBoth = (() => {
  let s = S.finishDraft(swing(S.startMeasure(setup), sample.stbd));
  s = S.finishDraft(swing(S.startSecondRound(s), sample.port));
  return s;
})();
const tables = [
  { id: '2026-11-17-aaa', title: '', createdAt: '2026-11-17T21:15:08Z', n: 8, rounds: 'both', dev: [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3] },
  { id: '2026-10-09-bbb', title: 'Kittiwake · Main navigation compass', createdAt: '2026-10-09T14:22:00Z', n: 12, rounds: 'stbd', dev: [-1.5, 1, 3, 4.5, 4, 2.5, 0.5, -1.5, -3, -4, -4, -3] },
  { id: '2026-06-02-ccc', title: 'Seagull · Hand bearing compass', createdAt: '2026-06-02T09:10:00Z', n: 6, rounds: 'port', dev: [-1.5, 3, 3.5, 0.5, -3.5, -4] }
];
const env1 = o => ({ ...o, v: 1 });
const SCREENS = {
  start: {},
  setup: { 'deviator.active': env1(setup) },
  measure: { 'deviator.active': env1(midMeasurePartial) },
  'measure-finish': { 'deviator.active': env1(midMeasure) },
  review: { 'deviator.active': env1(reviewBoth) },
  deviation: { 'deviator.tables': tables, 'deviator.nav': env1({ screen: 'deviation', id: tables[1].id, from: 'saved' }) },
  saved: { 'deviator.tables': tables, 'deviator.nav': env1({ screen: 'saved' }) },
  settings: { 'deviator.nav': env1({ screen: 'settings', from: 'start' }) }
};

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of ['light', 'night']) {
    test(`${vpName} · ${theme}: every screen fits, renders and is error-free`, async () => {
      for (const [name, seed] of Object.entries(SCREENS)) {
        const storage = { 'deviator.theme': theme, ...seed };
        const page = await newPage(env.browser, env.base, { viewport, theme, storage });
        await page.waitForTimeout(150);
        const o = await overflow(page);
        assert.ok(o.sw <= o.iw && o.sh <= o.ih, `${vpName}/${theme}/${name} overflows: ${JSON.stringify(o)}`);
        assert.equal(await page.evaluate(() => document.body.classList.contains('night')), theme === 'night');
        if (vpName === 'landscape') {
          assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.tilt-guard')).display), 'flex', 'tilt guard shows in landscape');
        }
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/m-${vpName}-${theme}-${name}.png` });
        assert.deepEqual(page.problems, [], `${vpName}/${theme}/${name}`);
        await page.context().close();
      }
    });
  }
}
