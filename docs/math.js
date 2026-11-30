/* Pure navigation math for Deviator (no DOM, no storage). See AGENTS.md §1.
   Conventions: East = +, West = −; every course is normalised to [0, 360). */

export const RAD = Math.PI / 180;

/** Normalise any angle to [0, 360). */
export const norm = d => ((d % 360) + 360) % 360;

/** Wrap any angle to [−180, +180). */
export const wrap180 = d => ((((d + 180) % 360) + 360) % 360) - 180;

/** Round half away from zero (JS Math.round rounds −2.5 to −2; navigation tables must be symmetric). */
const roundSym = x => (x < 0 ? -Math.round(-x) : Math.round(x));

/** Round to the nearest 0.5° (symmetric). Saved deviations use this precision. */
export const round05 = x => {
  const r = roundSym(x * 2) / 2;
  return r === 0 ? 0 : r; // never return −0
};

/** Whole-degree deviation for display, symmetric, never −0. */
export const roundDev = d => {
  if (!Number.isFinite(d)) return 0;
  const r = roundSym(d);
  return r === 0 ? 0 : r;
};

/** `000°`–`359°`. */
export const fmt3 = d => String(Math.round(norm(d)) % 360).padStart(3, '0') + '°';

/** `4°E`, `3°W`, `0°`. */
export const fmtDev = d => {
  const r = roundDev(d);
  return r === 0 ? '0°' : Math.abs(r) + '°' + (r > 0 ? 'E' : 'W');
};

/** `+4°`, `−3°`, `0°` (true minus sign U+2212, as used on screen). */
export const fmtSigned = d => {
  const r = roundDev(d);
  return r === 0 ? '0°' : (r > 0 ? '+' : '−') + Math.abs(r) + '°';
};

/* ---------- Headings ---------- */

/** The n evenly spaced compass headings 0, 360/n, … (n in 4, 6, 8, 10, 12). */
export const headingsFor = n => Array.from({ length: n }, (_, i) => (i * 360) / n);

/** The compass course steered at step k of a round that starts at `start` and turns `dir` ('stbd' = +, 'port' = −). */
export const steerHeading = (start, dir, k, n) => norm(start + (dir === 'stbd' ? 1 : -1) * k * (360 / n));

/**
 * Snap a starting heading onto the available grid `H` after the precision changed.
 * Distance is circular, and exact ties round toward north (down in the first half < 180°,
 * up in the second half ≥ 180°) so the rule is mirror-symmetric. Result is within [0, 360).
 */
export function snapHeading(cur, H) {
  const c = norm(cur);
  if (H.includes(c)) return c;
  const up = c >= 180;
  let bestPos = null, bestDist = Infinity;
  for (const h of H) {
    const pos = c + wrap180(h - c); // h unwrapped to the side of c (may be < 0 or > 360)
    const d = Math.abs(pos - c);
    const tie = Math.abs(d - bestDist) <= 1e-9;
    if (d < bestDist - 1e-9 || (tie && (up ? pos > bestPos : pos < bestPos))) { bestPos = pos; bestDist = d; }
  }
  return norm(bestPos);
}

/* ---------- Measurement → deviation (AGENTS §1.1) ---------- */

/** Magnetic course implied by a chartplotter reading. ref: 'M' | 'T'; variation: East +. */
export const mcFromCog = (cog, ref, variation) => norm(ref === 'T' ? cog - variation : cog);

/** δ = wrap(MC − CC), in [−180, +180). Pure function of the raw reading, so editing variation re-derives every heading. */
export const deviationFromCog = ({ cc, cog, ref, variation }) => wrap180(mcFromCog(cog, ref, variation) - cc);

/** The COG that represents zero deviation, used as the unmeasured default (KISS baseline). */
export const defaultCog = (cc, ref, variation) => norm(cc + (ref === 'T' ? variation : 0));

/**
 * Consolidate the starboard and port rounds into one table at 0.5° precision.
 * Pass null for a round that was not swung. Returns { dev, rounds }.
 */
export function consolidate(stbd, port) {
  if (!stbd && !port) throw new RangeError('consolidate: at least one round is required');
  if (stbd && port && stbd.length !== port.length) throw new RangeError('consolidate: rounds differ in length');
  const dev = (stbd || port).map((_, i) => round05(stbd && port ? (stbd[i] + port[i]) / 2 : (stbd || port)[i]));
  return { dev, rounds: stbd && port ? 'both' : stbd ? 'stbd' : 'port' };
}

/* ---------- 5-coefficient harmonic fit (AGENTS §1.2) ---------- */

export const SUPPORTED_N = [4, 6, 8, 10, 12];

/**
 * δ(c) = A + B sin c + C cos c + D sin 2c + E cos 2c, fitted by discrete Fourier orthogonality.
 * H: n evenly spaced headings in degrees, D: deviations in degrees.
 * At n = 4, sin 2c ≡ 0 (D unobservable) and cos 2c is at the Nyquist frequency, so E scales by 1/n instead of 2/n.
 */
export function fit(H, D) {
  const n = H.length;
  if (!SUPPORTED_N.includes(n) || D.length !== n) throw new RangeError(`fit: need ${SUPPORTED_N.join('/')} evenly spaced points`);
  let A = 0, B = 0, C = 0, Ds = 0, E = 0;
  H.forEach((h, i) => {
    const r = h * RAD, d = D[i];
    A += d; B += d * Math.sin(r); C += d * Math.cos(r); Ds += d * Math.sin(2 * r); E += d * Math.cos(2 * r);
  });
  A /= n; B *= 2 / n; C *= 2 / n;
  Ds = n === 4 ? 0 : Ds * (2 / n);
  E *= n === 4 ? 1 / n : 2 / n;
  const dev = c => { const r = c * RAD; return A + B * Math.sin(r) + C * Math.cos(r) + Ds * Math.sin(2 * r) + E * Math.cos(2 * r); };
  const toMC = cc => norm(cc + dev(cc));
  /* Fixed-point inverse. Convergence is geometric with ratio |dδ/dc| (≈ 0.017 per degree of amplitude:
     ~0.2 for a 10° curve, ~0.8 for an absurd 45° one), so iterate to a tolerance instead of a fixed count.
     Realistic tables stop after under 15 steps; the cap only matters for pathological curves. */
  const toCC = mc => {
    let c = mc;
    for (let i = 0; i < 100; i++) {
      const next = mc - dev(c);
      const done = Math.abs(next - c) < 1e-10;
      c = next;
      if (done) break;
    }
    return norm(c);
  };
  return { A, B, C, D: Ds, E, dev, toMC, toCC };
}

/** Fit directly from a saved table `{ n, dev }`. */
export const fitTable = t => fit(headingsFor(t.n), t.dev);

/* ---------- Converter (Compass ↔ Magnetic ↔ True) ---------- */

/**
 * Convert from `mode` ('cc' | 'mc' | 'tc') at `value`, using the saved fit F and the current variation V.
 * Returns every course plus deviation and compass error: CE = V + δ(CC), TC = CC + CE (mod 360).
 */
export function convert(F, mode, value, V) {
  const cc = mode === 'cc' ? norm(value) : mode === 'mc' ? F.toCC(norm(value)) : F.toCC(norm(value - V));
  const dev = F.dev(cc);
  const mc = mode === 'mc' ? norm(value) : F.toMC(cc);
  const tc = mode === 'tc' ? norm(value) : norm(mc + V);
  return { cc, mc, tc, dev, ce: V + dev };
}
