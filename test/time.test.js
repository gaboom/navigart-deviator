import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nowUtc, isIsoUtc, fmtTime } from '../src/core/time.js';

test('nowUtc is the shortest ISO-8601 UTC form', () => {
  assert.equal(nowUtc(new Date(Date.UTC(2026, 10, 17, 21, 15, 8, 999))), '2026-11-17T21:15:08Z');
});

test('isIsoUtc accepts only YYYY-MM-DDTHH:MM:SSZ', () => {
  assert.ok(isIsoUtc('2026-11-17T21:15:08Z'));
  assert.ok(!isIsoUtc('2026-11-17T21:15:08.000Z'));
  assert.ok(!isIsoUtc('2026-11-17'));
  assert.ok(!isIsoUtc('2026-11-17T21:15:08+01:00'));
  assert.ok(!isIsoUtc('2026-13-45T99:15:08Z'));
  assert.ok(!isIsoUtc(null));
});

test('fmtTime UTC', () => {
  assert.equal(fmtTime('2026-11-17T21:15:08Z', { utc: true, sec: true }), '2026-11-17 21:15:08Z');
  assert.equal(fmtTime('2026-11-17T21:15:08Z', { utc: true }), '2026-11-17 21:15Z');
});

test('fmtTime local with explicit offsets, including day rollover and half-hour zones', () => {
  const iso = '2026-11-17T21:15:08Z';
  assert.equal(fmtTime(iso, { offsetMin: 60, sec: true }), '2026-11-17 22:15:08+01:00');
  assert.equal(fmtTime(iso, { offsetMin: 180 }), '2026-11-18 00:15+03:00');
  assert.equal(fmtTime(iso, { offsetMin: -210 }), '2026-11-17 17:45-03:30');
  assert.equal(fmtTime(iso, { offsetMin: 330 }), '2026-11-18 02:45+05:30');
  assert.equal(fmtTime(iso, { offsetMin: 0 }), '2026-11-17 21:15+00:00');
});

test('fmtTime tolerates empty and invalid input', () => {
  assert.equal(fmtTime(''), '');
  assert.equal(fmtTime(undefined), '');
  assert.equal(fmtTime('garbage'), 'garbage');
});
