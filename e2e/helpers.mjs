/* Shared helpers for the browser tests (dev only: needs playwright-core and its Chromium). */
import { chromium } from 'playwright-core';
import { createServer } from '../scripts/serve.mjs';

export const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  tablet: { width: 1024, height: 768 }
};

export async function launch() {
  const server = createServer();
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  return { base, browser, close: async () => { await browser.close(); server.close(); } };
}

/** New page that records console errors, page errors and failed requests. */
export async function newPage(browser, base, { viewport = VIEWPORTS.phone, theme = 'light', storage } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: theme === 'night' ? 'dark' : 'light', permissions: [], serviceWorkers: 'block' });
  const page = await context.newPage();
  page.problems = [];
  page.on('console', m => { if (m.type() === 'error') page.problems.push('console: ' + m.text()); });
  page.on('pageerror', e => page.problems.push('pageerror: ' + e.message));
  page.on('requestfailed', r => page.problems.push('requestfailed: ' + r.url()));
  if (storage) await page.addInitScript(s => { if (!localStorage.getItem('__seeded')) { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))); localStorage.setItem('__seeded', '1'); } }, storage);
  await page.goto(base);
  await page.waitForSelector('#app > *');
  return page;
}

/** Page overflow metrics used by the viewport matrix (AGENTS.md §4). */
export const overflow = page => page.evaluate(() => ({
  sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight
}));
