/* Behaviours that wire the session model to the UI: raw-COG truth, rounds, staged re-measure, rename, delete, erase, geolocation. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newPage } from './helpers.mjs';

let env;
before(async () => { env = await launch(); });
after(async () => { await env.close(); });

const screenOf = page => page.evaluate(() => document.getElementById('app').className.replace('app ', '').split(' ')[0]);
const tables = page => page.evaluate(() => JSON.parse(localStorage.getItem('deviator.tables') || '[]'));
async function holdEl(page, sel, ms = 1400) {
  const box = await page.locator(sel).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
async function measureAll(page, n) {
  for (let i = 0; i < n; i++) { await page.click('#cogMag'); if (i < n - 1) await page.click('#next'); }
}
const seed = t => ({ 'deviator.tables': [t] });
const T8 = { id: '2026-11-17-aaa', title: '', createdAt: '2026-11-17T21:15:08Z', n: 8, rounds: 'both', dev: [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3] };

test('the raw COG is the truth: correcting variation re-derives the measured deviation', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('[data-k="ref"][data-v="T"]');
  for (let i = 0; i < 4; i++) await page.click('#vp');           // variation +4
  await page.click('#go');
  await page.click('#cogMag');                                    // measured at the default COG 004°T → deviation 0
  assert.equal(await page.textContent('#devAmbVal'), '0°');
  for (let i = 0; i < 3; i++) await page.click('#plus');          // COG 007°T → MC 003, CC 000 → +3
  assert.equal(await page.textContent('#devAmbVal'), '+3°');
  await page.click('#cogUnit');                                   // open the editor on the measured value
  await page.click('#vp'); await page.click('#vp');               // variation +6 → +1
  await page.click('#steerT');                                    // tap outside closes the editor
  assert.equal(await page.textContent('#devAmbVal'), '+1°');
  await page.click('#cogUnit');
  await page.click('#refM');                                      // the plotter now reads magnetic: 007M − 000C
  await page.click('#steerT');
  assert.equal(await page.textContent('#devAmbVal'), '+7°');
});

test('second round starts from review where the boat is; abort leaves review untouched', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('[data-k="n"][data-v="6"]');
  await page.click('#go');
  await measureAll(page, 6);
  await page.click('#exit');                                      // FINISH at 300°
  assert.equal(await screenOf(page), 'review');
  await holdEl(page, '#rePort');                                  // round 2 (port)
  assert.equal(await screenOf(page), 'measure');
  assert.equal((await page.textContent('#steer')).trim(), '300°C');
  assert.equal(await page.locator('#lights.port').count(), 1);
  assert.equal(await page.locator('#lights .lt.meas').count(), 0);
  await page.click('#cogMag');
  await holdEl(page, '#exit');                                    // ABORT a second round → back to review, nothing kept
  assert.equal(await screenOf(page), 'review');
  assert.equal(await page.locator('#rows .row .p').count(), 1);   // only the header's ◀ marker: no port values
  await page.click('#rows button.row >> nth=2');                  // pin 120°
  await holdEl(page, '#reStbd');                                  // re-measure that heading of the stbd round
  assert.equal(await screenOf(page), 'measure');
  assert.equal((await page.textContent('#steer')).trim(), '120°C');
  assert.equal(await page.locator('#lights .lt.meas').count(), 5);
  assert.equal(await page.textContent('#exit'), 'ABORT');
  await holdEl(page, '#exit');
  assert.equal(await screenOf(page), 'review');                   // previous reading restored
  assert.equal(await page.locator('#rows button.row').count(), 6);
});

test('finishing both rounds saves a PORT-STBD table', async () => {
  const page = await newPage(env.browser, env.base);
  await page.click('#start');
  await page.click('[data-k="n"][data-v="6"]');
  await page.click('#go');
  await measureAll(page, 6);
  await page.click('#exit');
  await holdEl(page, '#rePort');
  await measureAll(page, 6);
  await page.click('#exit');
  assert.equal(await screenOf(page), 'review');
  await page.click('#save');
  const [t] = await tables(page);
  assert.equal(t.rounds, 'both');
  assert.equal(t.n, 6);
});

test('rename from the deviation header, then from Saved, with an example chip', async () => {
  const page = await newPage(env.browser, env.base, { storage: { ...seed(T8), 'deviator.nav': { v: 1, screen: 'deviation', id: T8.id, from: 'saved' } } });
  await page.click('#tsBtn', { trial: true });
  await page.evaluate(() => document.getElementById('tsBtn').click());   // untitled: the header is the timestamp, not a rename trigger
  assert.equal((await tables(page))[0].title, '');
  await page.click('#close');
  assert.equal(await screenOf(page), 'saved');
  await page.click('[data-ren]');
  await page.fill('#renIn', 'Kittiwake');
  await page.click('[data-ex="Main navigation compass"]');
  assert.equal(await page.inputValue('#renIn'), 'Kittiwake · Main navigation compass');
  await page.click('#renSave');
  assert.equal((await tables(page))[0].title, 'Kittiwake · Main navigation compass');
  await page.click('[data-open] .k');
  await page.click('#titleBtn');                                  // now the title opens the rename box
  assert.equal(await page.locator('#renBox.open').count(), 1);
  await page.fill('#renIn', '');
  await page.press('#renIn', 'Enter');
  assert.equal((await tables(page))[0].title, '');
});

test('delete needs a hold; a tap does nothing', async () => {
  const page = await newPage(env.browser, env.base, { storage: { ...seed(T8), 'deviator.nav': { v: 1, screen: 'saved' } } });
  await page.click('[data-del]');
  assert.equal((await tables(page)).length, 1);
  await holdEl(page, '[data-del]');
  assert.equal((await tables(page)).length, 0);
  assert.equal(await page.locator('.empty').count(), 1);
});

test('erase all data removes only deviator keys and returns to a fresh start', async () => {
  const page = await newPage(env.browser, env.base, { storage: { ...seed(T8), 'deviator.theme': 'night', 'deviator.nav': { v: 1, screen: 'settings', from: 'start' } } });
  await page.evaluate(() => localStorage.setItem('other.app', 'keep'));
  await page.click('#erase');
  assert.equal(await screenOf(page), 'settings');                 // a tap does nothing
  await holdEl(page, '#erase');
  assert.equal(await screenOf(page), 'start');
  const keys = await page.evaluate(() => Object.keys(localStorage).sort());
  assert.deepEqual(keys, ['__seeded', 'other.app']);              // __seeded is the test harness marker
  assert.equal(await page.evaluate(() => document.body.classList.contains('night')), false);
  assert.equal(await page.locator('#saved').count(), 0);
});

test('conversion: out tiles switch the input mode and compass error follows variation', async () => {
  const page = await newPage(env.browser, env.base, { storage: { ...seed(T8), 'deviator.nav': { v: 1, screen: 'deviation', id: T8.id, from: 'start' } } });
  assert.equal(await page.textContent('#inSideLbl'), 'COMPASS');
  await page.click('#out1');                                      // Magnetic becomes the input
  assert.equal(await page.textContent('#inSideLbl'), 'MAGNETIC');
  await page.click('#devAmb');
  for (let i = 0; i < 3; i++) await page.click('#vp');
  await page.click('#out2');                                      // True becomes the input
  assert.equal(await page.textContent('#inSideLbl'), 'TRUE');
  assert.match(await page.textContent('#out3Val'), /^[+−]\d+°$|^0°$/);
});

test('geolocation fills the variation once when TRUE is chosen (offline WMM2025)', async () => {
  const context = await env.browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 43.51, longitude: 16.44 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(env.base);
  await page.click('#start');
  await page.click('[data-k="ref"][data-v="T"]');
  await page.waitForFunction(() => /\d°E/.test(document.getElementById('varVal').textContent));
  const text = await page.textContent('#varVal');
  const v = parseInt(text, 10);
  assert.ok(v >= 4 && v <= 7, `Split, Croatia is about 5–6°E, got ${text}`);
  assert.equal(await page.locator('#vp.on').count(), 1);
  await context.close();
});

test('damaged stored state never breaks the boot: the app falls back to Start', async () => {
  const bad = [
    { 'deviator.active': '[[[' },
    { 'deviator.active': { v: 1, screen: 'measure', setup: { n: 7 } } },
    { 'deviator.nav': { v: 1, screen: 'deviation', id: 'does-not-exist' } },
    { 'deviator.nav': 'garbage', 'deviator.tables': '{"not":"an array"}' },
    { 'deviator.theme': 'purple' }
  ];
  for (const storage of bad) {
    const page = await newPage(env.browser, env.base, { storage });
    assert.equal(await screenOf(page), 'start', JSON.stringify(storage));
    assert.deepEqual(page.problems, [], JSON.stringify(storage));
    await page.context().close();
  }
});
