/* Offline: the service worker precaches the whole app; a measurement survives going offline and a reload. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

let env;
before(async () => { env = await launch(); });
after(async () => { await env.close(); });

test('the app starts, runs and resumes with no network after the first visit', async () => {
  const context = await env.browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.goto(env.base);
  await page.waitForSelector('#start');

  /* The worker installs and activates; it does not claim this first page (updates only apply on a cold start). */
  await page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; return reg.active.state; });
  const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length);
  assert.ok(cached >= 25, `precached ${cached} files`);

  await page.reload();                                   // now controlled by the worker
  await page.waitForSelector('#start');
  assert.ok(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'page is controlled');

  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#start');
  await page.click('#start');
  await page.click('#go');
  await page.click('#cogMag');
  await page.click('#next');
  await page.click('#plus');
  const shown = await page.textContent('#cogNum');
  await page.reload();                                   // offline reload resumes the same step
  await page.waitForSelector('#cogNum');
  assert.equal(await page.textContent('#cogNum'), shown);

  /* A share link opened offline still imports (it is only a hash on the cached shell). */
  await page.goto(env.base + '#t=v1&title=Offline&d=2026-10-09&n=6&dev=0,1,0,-1,0.5,0');
  await page.waitForSelector('#headBar');
  assert.equal(await page.textContent('#titleBtn'), 'Offline');
  assert.deepEqual(problems, []);
  await context.close();
});

test('the worker never skips waiting or claims clients, so updates wait for a cold start', async () => {
  const res = await fetch(env.base + 'sw.js');
  const code = (await res.text()).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/skipWaiting\s*\(/.test(code));
  assert.ok(!/clients\.claim\s*\(/.test(code));
});
