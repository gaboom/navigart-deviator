/* End-to-end flow in a real browser (dev only). Run: npm run e2e   (set E2E_SHOTS=<dir> to also save screenshots) */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newPage, overflow } from './helpers.mjs';

let env;
before(async () => { env = await launch(); });
after(async () => { await env.close(); });

const shot = async (page, name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); };
const tables = page => page.evaluate(() => JSON.parse(localStorage.getItem('deviator.tables') || '[]'));
const screenOf = page => page.evaluate(() => document.getElementById('app').className.replace('app ', '').split(' ')[0]);
const noProblems = page => assert.deepEqual(page.problems, []);

/** Measure every heading of the current round by tapping the COG box then TURN, finishing on the last. */
async function measureRound(page, n) {
  for (let i = 0; i < n; i++) {
    await page.click('#cogMag');
    if (i < n - 1) await page.click('#next');
  }
}

test('full flow: start → setup → measure → review → save → deviation → saved → settings', async () => {
  const page = await newPage(env.browser, env.base);
  assert.equal(await screenOf(page), 'start');
  await shot(page, '1-start');

  await page.click('#start');
  assert.equal(await screenOf(page), 'setup');
  await shot(page, '2-setup');
  await page.click('[data-k="n"][data-v="6"]');
  await page.click('#go');
  assert.equal(await screenOf(page), 'measure');
  assert.equal(await page.locator('#lights .lt').count(), 6);
  assert.equal(await page.textContent('#exit'), 'ABORT');
  await shot(page, '3-measure');

  await measureRound(page, 6);
  assert.equal(await page.textContent('#exit'), 'FINISH');
  await shot(page, '3b-measure-finish');
  await page.click('#exit');
  assert.equal(await screenOf(page), 'review');
  assert.equal(await page.locator('#rows button.row').count(), 6);
  await shot(page, '4-review');

  await page.click('#save');
  assert.equal(await screenOf(page), 'deviation');
  const saved = await tables(page);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].n, 6);
  assert.equal(saved[0].rounds, 'stbd');
  assert.deepEqual(saved[0].dev, [0, 0, 0, 0, 0, 0]);   // default readings = zero deviation
  assert.equal(await page.evaluate(() => localStorage.getItem('deviator.active')), null);
  await shot(page, '5-deviation');

  await page.click('#settings');
  assert.equal(await screenOf(page), 'settings');
  await shot(page, '7-settings');
  await page.click('[data-k="theme"][data-v="night"]');
  assert.equal(await page.evaluate(() => document.body.classList.contains('night')), true);
  await page.click('#close');
  assert.equal(await screenOf(page), 'deviation');             // returns to the screen that opened Settings
  await page.click('#close');
  assert.equal(await screenOf(page), 'start');                 // opened after saving → close goes to start

  await page.click('#saved');
  assert.equal(await screenOf(page), 'saved');
  await shot(page, '6-saved');
  await page.click('[data-open] .k');   // the timestamp itself toggles local/UTC
  assert.equal(await screenOf(page), 'deviation');
  await page.click('#close');
  assert.equal(await screenOf(page), 'saved');                 // opened from Saved → close returns to Saved
  noProblems(page);
});

test('reload resumes the measurement exactly where it was', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('#go');
  await page.click('#cogMag');
  await page.click('#next');
  await page.click('#plus'); await page.click('#plus');
  const before = await page.textContent('#cogNum');
  await page.reload();
  await page.waitForSelector('#cogNum');
  assert.equal(await screenOf(page), 'measure');
  assert.equal(await page.textContent('#cogNum'), before);
  assert.equal(await page.locator('#lights .lt.meas').count(), 2);
  noProblems(page);
});

test('setup BACK returns to start and discards the setup', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('#back');
  assert.equal(await screenOf(page), 'start');
  assert.equal(await page.evaluate(() => localStorage.getItem('deviator.active')), null);
  noProblems(page);
});

test('aborting the first round discards the session', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('#go');
  await page.click('#cogMag');
  const box = await page.locator('#exit').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1400);
  await page.mouse.up();
  assert.equal(await screenOf(page), 'start');
  assert.equal(await page.evaluate(() => localStorage.getItem('deviator.active')), null);
  noProblems(page);
});

test('a share link imports silently, once, and opens the table', async () => {
  const page = await newPage(env.browser, env.base);
  const hash = '#t=v1&title=Seagull&d=2026-10-09&n=8&dev=-1.5,2,4,3,-0.5,-3,-3.5,-3&c=2026-10-09T14:22:00Z&r=both';
  await page.goto(env.base + hash);
  await page.waitForSelector('#headBar');
  assert.equal(await screenOf(page), 'deviation');
  assert.equal(await page.textContent('#titleBtn'), 'Seagull');
  assert.equal((await tables(page)).length, 1);
  assert.equal(await page.evaluate(() => location.hash), '');
  await page.reload();                                         // a reload must not import twice
  await page.waitForSelector('#headBar');
  assert.equal((await tables(page)).length, 1);
  await page.goto(env.base + hash);                            // the same link again is a duplicate
  await page.waitForSelector('#headBar');
  assert.equal((await tables(page)).length, 1);
  await page.click('#close');
  assert.equal(await screenOf(page), 'start');
  noProblems(page);
});

test('hostile titles are rendered as text, never as markup', async () => {
  const page = await newPage(env.browser, env.base);
  await page.goto(env.base + '#t=v1&title=%3Cimg%20src=x%20onerror=alert(1)%3E&d=2026-10-09&n=6&dev=0,0,0,0,0,0');
  await page.waitForSelector('#headBar');
  assert.equal(await page.locator('#headBar img').count(), 0);
  assert.equal(await page.textContent('#titleBtn'), '<img src=x onerror=alert(1)>');
  noProblems(page);
});

test('an invalid share link is ignored and the app still opens', async () => {
  const page = await newPage(env.browser, env.base);
  await page.goto(env.base + '#t=v1&n=9&dev=1,2');
  await page.waitForSelector('#start');
  assert.equal(await screenOf(page), 'start');
  assert.equal((await tables(page)).length, 0);
});

test('the system back gesture does nothing', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.goBack().catch(() => {});
  assert.equal(await screenOf(page), 'setup');
});

test('no overflow on any screen at phone, landscape and tablet sizes', async () => {
  const sizes = { phone: [390, 844], tablet: [1024, 768] };
  for (const [name, [width, height]] of Object.entries(sizes)) {
    const page = await newPage(env.browser, env.base, { viewport: { width, height } });
    for (const go of [async () => {}, async () => page.click('#start'), async () => page.click('#go')]) {
      await go();
      const o = await overflow(page);
      assert.ok(o.sw <= o.iw && o.sh <= o.ih, `${name} ${await screenOf(page)}: ${JSON.stringify(o)}`);
    }
    noProblems(page);
  }
});
