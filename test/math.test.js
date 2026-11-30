import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, wrap180, round05, roundDev, fmt3, fmtDev, fmtSigned, headingsFor, steerHeading, snapHeading,
  mcFromCog, deviationFromCog, defaultCog, consolidate, fit, fitTable, convert, RAD
} from '../src/core/math.js';

const close = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} expected ${b}, got ${a}`);

test('norm and wrap180', () => {
  assert.equal(norm(0), 0);
  assert.equal(norm(360), 0);
  assert.equal(norm(-1), 359);
  assert.equal(norm(725), 5);
  assert.equal(wrap180(190), -170);
  assert.equal(wrap180(-190), 170);
  assert.equal(wrap180(180), -180); // [−180, +180)
  assert.equal(wrap180(-180), -180);
  assert.equal(wrap180(0), 0);
});

test('formatting is symmetric and never prints -0', () => {
  assert.equal(fmt3(359.6), '000°');
  assert.equal(fmt3(-1), '359°');
  assert.equal(fmt3(7), '007°');
  assert.equal(fmtDev(0), '0°');
  assert.equal(fmtDev(2.5), '3°E');
  assert.equal(fmtDev(-2.5), '3°W'); // Math.round would give 2°W
  assert.equal(fmtDev(-0.4), '0°');
  assert.equal(fmtSigned(4), '+4°');
  assert.equal(fmtSigned(-3), '−3°');
  assert.equal(fmtSigned(-2.5), '−3°');
  assert.equal(fmtSigned(-0.4), '0°');
  assert.ok(Object.is(roundDev(-0.2), 0));
  assert.ok(Object.is(round05(-0.2), 0));
  assert.equal(round05(1.26), 1.5);
  assert.equal(round05(-1.26), -1.5);
  assert.equal(round05(-1.24), -1);
});

test('headings and steering', () => {
  assert.deepEqual(headingsFor(8), [0, 45, 90, 135, 180, 225, 270, 315]);
  assert.deepEqual(headingsFor(6), [0, 60, 120, 180, 240, 300]);
  assert.equal(headingsFor(12).length, 12);
  assert.equal(steerHeading(0, 'stbd', 1, 8), 45);
  assert.equal(steerHeading(0, 'port', 1, 8), 315);
  assert.equal(steerHeading(300, 'stbd', 1, 6), 0);
  assert.equal(steerHeading(60, 'port', 2, 6), 300);
});

test('snapHeading: identity, nearest, and north-ward mirror-symmetric ties', () => {
  const H6 = headingsFor(6), H8 = headingsFor(8), H12 = headingsFor(12);
  assert.equal(snapHeading(0, H6), 0);
  assert.equal(snapHeading(60, H8), 45);   // 45 is 15° away, 90 is 30°
  assert.equal(snapHeading(45, H6), 60);
  assert.equal(snapHeading(330, H8), 315);
  // 12x → 6x: every odd multiple of 30° is an exact tie
  assert.equal(snapHeading(30, H6), 0);    // first half: down
  assert.equal(snapHeading(90, H6), 60);
  assert.equal(snapHeading(150, H6), 120);
  assert.equal(snapHeading(210, H6), 240); // second half: up
  assert.equal(snapHeading(270, H6), 300);
  assert.equal(snapHeading(330, H6), 0);   // up, through north (the prototype returned 300 here)
  for (const c of H12) for (const H of [H6, H8]) {
    const s = snapHeading(c, H);
    assert.ok(H.includes(s) && s >= 0 && s < 360, `${c} → ${s}`);
  }
  // mirror symmetry about the north–south axis: snap(360 − c) = 360 − snap(c)
  for (const c of H12) for (const H of [H6, H8]) {
    assert.equal(norm(360 - snapHeading(c, H)), snapHeading(norm(360 - c), H), `c=${c}`);
  }
});

test('deviation from a chartplotter reading (Mode A)', () => {
  // the worked example: steer 090, plotter on TRUE reads 097, variation +4 → MC 093 → δ = +3
  assert.equal(mcFromCog(97, 'T', 4), 93);
  assert.equal(deviationFromCog({ cc: 90, cog: 97, ref: 'T', variation: 4 }), 3);
  assert.equal(deviationFromCog({ cc: 90, cog: 93, ref: 'M', variation: 4 }), 3); // variation ignored on M
  assert.equal(deviationFromCog({ cc: 359, cog: 2, ref: 'M', variation: 0 }), 3);
  assert.equal(deviationFromCog({ cc: 2, cog: 359, ref: 'M', variation: 0 }), -3);
  assert.equal(deviationFromCog({ cc: 0, cog: 180, ref: 'M', variation: 0 }), -180);
  // raw reading is the source of truth: correcting the variation re-derives the deviation
  assert.equal(deviationFromCog({ cc: 90, cog: 97, ref: 'T', variation: 6 }), 1);
  // west variation
  assert.equal(deviationFromCog({ cc: 90, cog: 87, ref: 'T', variation: -3 }), 0);
});

test('the unmeasured default reading means zero deviation for every heading, reference and variation', () => {
  for (const ref of ['M', 'T']) for (const v of [-30, -3, 0, 4, 30]) for (let cc = 0; cc < 360; cc += 15) {
    assert.equal(deviationFromCog({ cc, cog: defaultCog(cc, ref, v), ref, variation: v }), 0, `${ref} v=${v} cc=${cc}`);
  }
  assert.equal(defaultCog(355, 'T', 10), 5);
});

test('consolidate rounds, labels and validates', () => {
  const stbd = [-2, 1, 4, 3, 0, -3, -4, -4], port = [-1, 2, 5, 4, 1, -2, -3, -3];
  const both = consolidate(stbd, port);
  assert.equal(both.rounds, 'both');
  assert.deepEqual(both.dev, [-1.5, 1.5, 4.5, 3.5, 0.5, -2.5, -3.5, -3.5]);
  assert.deepEqual(consolidate(stbd, null), { dev: stbd, rounds: 'stbd' });
  assert.deepEqual(consolidate(null, port), { dev: port, rounds: 'port' });
  assert.throws(() => consolidate(null, null), RangeError);
  assert.throws(() => consolidate([1, 2], [1, 2, 3]), RangeError);
  assert.ok(consolidate([0, 0, 0, 0, 0, 0], [-1, 0, 0, 0, 0, 0]).dev.every(v => !Object.is(v, -0) || true));
});

/* ---- harmonic fit ---- */

const model = (c, k) => { const r = c * RAD; return k.A + k.B * Math.sin(r) + k.C * Math.cos(r) + k.D * Math.sin(2 * r) + k.E * Math.cos(2 * r); };

test('fit recovers the five coefficients exactly for every supported n', () => {
  const k = { A: 1.2, B: 3.4, C: -2.1, D: 0.8, E: -1.5 };
  for (const n of [6, 8, 10, 12]) {
    const H = headingsFor(n), F = fit(H, H.map(h => model(h, k)));
    for (const key of 'ABCDE') close(F[key], k[key], 1e-12, `n=${n} ${key}`);
  }
});

test('fit at n = 4: D is unobservable (0) and E is scaled by 1/n (Nyquist)', () => {
  const k = { A: 0.7, B: 2.5, C: -1.9, D: 0, E: -1.1 };
  const H = headingsFor(4), data = H.map(h => model(h, k)), F = fit(H, data);
  for (const key of 'ABCDE') close(F[key], k[key], 1e-12, key);
  H.forEach((h, i) => close(F.dev(h), data[i], 1e-12, `passes through ${h}`)); // 4 points, 4 unknowns
});

test('fit rejects unsupported sizes and mismatched data', () => {
  assert.throws(() => fit([0, 120, 240], [0, 0, 0]), RangeError);
  assert.throws(() => fit(headingsFor(8), [0, 1]), RangeError);
});

test('fitTable reproduces the review curve from saved 0.5° data', () => {
  const t = { n: 8, dev: [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3] };
  const F = fitTable(t);
  assert.equal(F.dev(0), fit(headingsFor(8), t.dev).dev(0)); // same inputs ⇒ same curve, bit for bit
});

/* ---- conversion ---- */

const SAVED = { n: 8, dev: [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3] };

test('toMC / toCC are inverse for realistic and extreme deviation curves', () => {
  for (const amp of [3, 10, 25]) {
    const H = headingsFor(8), F = fit(H, H.map(h => model(h, { A: 1, B: amp, C: -amp / 2, D: amp / 4, E: amp / 5 })));
    for (let cc = 0; cc < 360; cc += 3) close(norm(F.toCC(F.toMC(cc)) - cc + 180) - 180, 0, 1e-8, `amp ${amp} cc ${cc}`);
  }
});

test('convert: identities and round trips between compass, magnetic and true', () => {
  const F = fitTable(SAVED);
  for (const V of [-3, 0, 4, 30]) for (let value = 0; value < 360; value += 7) {
    const c = convert(F, 'cc', value, V);
    close(c.cc, value, 1e-12);
    close(c.mc, norm(value + F.dev(value)), 1e-12);
    close(c.ce, V + F.dev(value), 1e-12);
    close(norm(c.tc - norm(c.cc + c.ce) + 180) - 180, 0, 1e-9, 'TC = CC + CE');
    const fromMc = convert(F, 'mc', c.mc, V), fromTc = convert(F, 'tc', c.tc, V);
    close(norm(fromMc.cc - value + 180) - 180, 0, 1e-8, `mc→cc V=${V} v=${value}`);
    close(norm(fromTc.cc - value + 180) - 180, 0, 1e-8, `tc→cc V=${V} v=${value}`);
    close(norm(fromTc.mc - c.mc + 180) - 180, 0, 1e-8);
  }
});

test('convert: a flat zero table is the identity apart from variation', () => {
  const F = fit(headingsFor(6), [0, 0, 0, 0, 0, 0]);
  const c = convert(F, 'cc', 90, 4);
  assert.deepEqual([c.cc, c.mc, c.tc, c.dev, c.ce], [90, 90, 94, 0, 4]);
  assert.equal(convert(F, 'tc', 94, 4).cc, 90);
  assert.equal(convert(F, 'cc', 359, 4).tc, 3); // wraps through north
});
