import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COEFF, EPOCH, VALID_UNTIL, decimalYear, declinationAt, declination, toVariation, detectVariation } from '../src/core/wmm.js';

const fixture = name => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8').split(/\r?\n/);

test('embedded coefficients equal NOAA WMM2025 WMM.COF exactly (no transcription errors)', () => {
  const rows = fixture('WMM2025.COF').slice(1)
    .map(l => l.trim().split(/\s+/)).filter(a => a.length === 6 && /^\d+$/.test(a[0])).map(a => a.map(Number));
  assert.equal(rows.length, 90);
  assert.equal(COEFF.length, 90);
  rows.forEach((row, i) => assert.deepEqual(COEFF[i].map(v => v + 0), row.map(v => v + 0), `row ${i} (n=${row[0]}, m=${row[1]})`));
  assert.equal(EPOCH, 2025.0);
  assert.equal(VALID_UNTIL, 2030.0);
});

test("matches NOAA's published WMM2025 test values (declination, 0 and 100 km, 2025.0 and 2027.5)", () => {
  const rows = fixture('WMM2025_TEST_VALUES.txt').filter(l => l.trim() && !l.startsWith('#'))
    .map(l => l.trim().split(/\s+/).map(Number));
  assert.equal(rows.length, 12);
  for (const r of rows) {
    const [year, height, lat, lon, , , , , , , decl] = r;
    const got = declinationAt(lat, lon, year, height);
    assert.ok(Math.abs(got - decl) < 0.01, `${year} h=${height} lat=${lat} lon=${lon}: expected ${decl}, got ${got.toFixed(4)}`);
  }
});

test('decimalYear', () => {
  assert.equal(decimalYear(new Date(Date.UTC(2025, 0, 1))), 2025);
  assert.equal(decimalYear(new Date(Date.UTC(2026, 0, 1) + (365 / 2) * 86400000)), 2026.5);
  const leap = decimalYear(new Date(Date.UTC(2028, 6, 1, 12))); // 2028 is a leap year
  assert.ok(leap > 2028.49 && leap < 2028.51);
});

test('declination(lat, lon, date) uses the date and defaults to sea level', () => {
  const d = new Date(Date.UTC(2026, 10, 30));
  assert.equal(declination(60.17, 24.94, d), declinationAt(60.17, 24.94, decimalYear(d), 0));
  assert.notEqual(declination(60.17, 24.94, new Date(Date.UTC(2025, 0, 1))), declination(60.17, 24.94, new Date(Date.UTC(2029, 0, 1))));
});

test('toVariation rounds half away from zero, clamps to ±30 and never returns -0', () => {
  assert.equal(toVariation(2.5), 3);
  assert.equal(toVariation(-2.5), -3);
  assert.equal(toVariation(31.7), 30);
  assert.equal(toVariation(-45), -30);
  assert.ok(Object.is(toVariation(-0.4), 0));
});

const fakeGeo = (impl) => { const calls = []; return { calls, getCurrentPosition: (ok, err, opts) => { calls.push(opts); impl(ok, err); } }; };

test('detectVariation: success resolves a rounded WMM variation', async () => {
  const date = new Date(Date.UTC(2026, 10, 30));
  const geo = fakeGeo(ok => ok({ coords: { latitude: 60.17, longitude: 24.94 } }));
  const r = await detectVariation({ geo, date });
  assert.equal(r.source, 'wmm');
  assert.equal(r.variation, toVariation(declination(60.17, 24.94, date)));
  assert.ok(Number.isInteger(r.variation));
  assert.equal(geo.calls[0].timeout, 4000);
});

test('detectVariation falls back to 0° on denial, error, missing or throwing geolocation', async () => {
  const fb = { variation: 0, source: 'fallback' };
  assert.deepEqual(await detectVariation({ geo: fakeGeo((ok, err) => err({ code: 1 })) }), fb);
  assert.deepEqual(await detectVariation({ geo: null }), fb);
  assert.deepEqual(await detectVariation({ geo: {} }), fb);
  assert.deepEqual(await detectVariation({ geo: { getCurrentPosition() { throw new Error('boom'); } } }), fb);
  assert.deepEqual(await detectVariation({ geo: fakeGeo(ok => ok({ coords: { latitude: NaN, longitude: NaN } })), date: new Date(NaN) }), fb);
});
