/* World Magnetic Model WMM2025 (epoch 2025.0, valid to 2030.0): offline magnetic variation (declination).
   Zero dependencies. East = +, West = −.

   Coefficients are NOAA/NCEI's official degree-12 WMM2025 set (public domain, US Government work),
   generated from WMM.COF, never retyped. test/wmm.test.js asserts this table equals test/fixtures/WMM2025.COF
   and reproduces NOAA's published test values.

   Why degree 12 and not a truncated degree 6: truncating costs more than 1° of declination at ~7% of sea-level
   positions within 60° of the equator (worst case ≈ 3.8°). Degree 12 costs ~2 KB more and matches NOAA to 0.01°. */

const RAD = Math.PI / 180;

export const EPOCH = 2025.0;
export const VALID_UNTIL = 2030.0;
const MAX_N = 12;

/* [n, m, g, h, dg/dt, dh/dt]: Schmidt semi-normalised Gauss coefficients (nT) and secular variation (nT/yr). */
export const COEFF = [
  [1,0,-29351.8,0,12,0],[1,1,-1410.8,4545.4,9.7,-21.5],
  [2,0,-2556.6,0,-11.6,0],[2,1,2951.1,-3133.6,-5.2,-27.7],[2,2,1649.3,-815.1,-8,-12.1],
  [3,0,1361,0,-1.3,0],[3,1,-2404.1,-56.6,-4.2,4],[3,2,1243.8,237.5,0.4,-0.3],[3,3,453.6,-549.5,-15.6,-4.1],
  [4,0,895,0,-1.6,0],[4,1,799.5,278.6,-2.4,-1.1],[4,2,55.7,-133.9,-6,4.1],[4,3,-281.1,212,5.6,1.6],[4,4,12.1,-375.6,-7,-4.4],
  [5,0,-233.2,0,0.6,0],[5,1,368.9,45.4,1.4,-0.5],[5,2,187.2,220.2,0,2.2],[5,3,-138.7,-122.9,0.6,0.4],[5,4,-142,43,2.2,1.7],[5,5,20.9,106.1,0.9,1.9],
  [6,0,64.4,0,-0.2,0],[6,1,63.8,-18.4,-0.4,0.3],[6,2,76.9,16.8,0.9,-1.6],[6,3,-115.7,48.8,1.2,-0.4],[6,4,-40.9,-59.8,-0.9,0.9],[6,5,14.9,10.9,0.3,0.7],[6,6,-60.7,72.7,0.9,0.9],
  [7,0,79.5,0,0,0],[7,1,-77,-48.9,-0.1,0.6],[7,2,-8.8,-14.4,-0.1,0.5],[7,3,59.3,-1,0.5,-0.8],[7,4,15.8,23.4,-0.1,0],[7,5,2.5,-7.4,-0.8,-1],[7,6,-11.1,-25.1,-0.8,0.6],[7,7,14.2,-2.3,0.8,-0.2],
  [8,0,23.2,0,-0.1,0],[8,1,10.8,7.1,0.2,-0.2],[8,2,-17.5,-12.6,0,0.5],[8,3,2,11.4,0.5,-0.4],[8,4,-21.7,-9.7,-0.1,0.4],[8,5,16.9,12.7,0.3,-0.5],[8,6,15,0.7,0.2,-0.6],[8,7,-16.8,-5.2,0,0.3],[8,8,0.9,3.9,0.2,0.2],
  [9,0,4.6,0,0,0],[9,1,7.8,-24.8,-0.1,-0.3],[9,2,3,12.2,0.1,0.3],[9,3,-0.2,8.3,0.3,-0.3],[9,4,-2.5,-3.3,-0.3,0.3],[9,5,-13.1,-5.2,0,0.2],[9,6,2.4,7.2,0.3,-0.1],[9,7,8.6,-0.6,-0.1,-0.2],[9,8,-8.7,0.8,0.1,0.4],[9,9,-12.9,10,-0.1,0.1],
  [10,0,-1.3,0,0.1,0],[10,1,-6.4,3.3,0,0],[10,2,0.2,0,0.1,0],[10,3,2,2.4,0.1,-0.2],[10,4,-1,5.3,0,0.1],[10,5,-0.6,-9.1,-0.3,-0.1],[10,6,-0.9,0.4,0,0.1],[10,7,1.5,-4.2,-0.1,0],[10,8,0.9,-3.8,-0.1,-0.1],[10,9,-2.7,0.9,0,0.2],[10,10,-3.9,-9.1,0,0],
  [11,0,2.9,0,0,0],[11,1,-1.5,0,0,0],[11,2,-2.5,2.9,0,0.1],[11,3,2.4,-0.6,0,0],[11,4,-0.6,0.2,0,0.1],[11,5,-0.1,0.5,-0.1,0],[11,6,-0.6,-0.3,0,0],[11,7,-0.1,-1.2,0,0.1],[11,8,1.1,-1.7,-0.1,0],[11,9,-1,-2.9,-0.1,0],[11,10,-0.2,-1.8,-0.1,0],[11,11,2.6,-2.3,-0.1,0],
  [12,0,-2,0,0,0],[12,1,-0.2,-1.3,0,0],[12,2,0.3,0.7,0,0],[12,3,1.2,1,0,-0.1],[12,4,-1.3,-1.4,0,0.1],[12,5,0.6,0,0,0],[12,6,0.6,0.6,0.1,0],[12,7,0.5,-0.1,0,0],[12,8,-0.1,0.8,0,0],[12,9,-0.4,0.1,0,0],[12,10,-0.2,-1,-0.1,0],[12,11,-1.3,0.1,0,0],[12,12,-0.7,0.2,-0.1,-0.1]
];

/** Decimal year (e.g. 2026.9) for a Date, in UTC. */
export function decimalYear(date) {
  const t = date instanceof Date ? date.getTime() : Date.now();
  const y = new Date(t).getUTCFullYear();
  const t0 = Date.UTC(y, 0, 1), t1 = Date.UTC(y + 1, 0, 1);
  return y + (t - t0) / (t1 - t0);
}

/** Declination in degrees (East +) at geodetic lat/lon, decimal year and height above the WGS84 ellipsoid (km). */
export function declinationAt(latDeg, lonDeg, decYear, heightKm = 0) {
  const dt = decYear - EPOCH;
  const latC = Math.max(-89.9, Math.min(89.9, +latDeg || 0));
  const lat = latC * RAD, lon = (+lonDeg || 0) * RAD;

  /* WGS84 geodetic → geocentric spherical coordinates */
  const a = 6378.137, b = 6356.7523142, r0 = 6371.2;
  const e2 = 1 - (b * b) / (a * a);
  const sinLat = Math.sin(lat), cosLat = Math.cos(lat);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const p = (N + heightKm) * cosLat, z = (N * (1 - e2) + heightKm) * sinLat;
  const r = Math.hypot(p, z), gcLat = Math.atan2(z, p);
  const theta = Math.PI / 2 - gcLat, cosT = Math.cos(theta), sinT = Math.max(1e-10, Math.sin(theta));

  /* Gauss-normalised Legendre functions with colatitude derivatives, and Schmidt conversion factors S */
  const grid = () => Array.from({ length: MAX_N + 1 }, () => new Float64Array(MAX_N + 1));
  const P = grid(), dP = grid(), S = grid();
  P[0][0] = 1; S[0][0] = 1;
  for (let n = 1; n <= MAX_N; n++) {
    P[n][n] = sinT * P[n - 1][n - 1];
    dP[n][n] = sinT * dP[n - 1][n - 1] + cosT * P[n - 1][n - 1];
    S[n][0] = S[n - 1][0] * (2 * n - 1) / n;
    for (let m = 0; m < n; m++) {
      const k = n === 1 ? 0 : ((n - 1) ** 2 - m * m) / ((2 * n - 1) * (2 * n - 3));
      P[n][m] = cosT * P[n - 1][m] - k * (n >= 2 ? P[n - 2][m] : 0);
      dP[n][m] = cosT * dP[n - 1][m] - sinT * P[n - 1][m] - k * (n >= 2 ? dP[n - 2][m] : 0);
    }
    for (let m = 1; m <= n; m++) S[n][m] = S[n][m - 1] * Math.sqrt((n - m + 1) * (m === 1 ? 2 : 1) / (n + m));
  }

  let Xc = 0, Y = 0, Zc = 0;
  for (const [n, m, g0, h0, dg, dh] of COEFF) {
    const g = (g0 + dg * dt) * S[n][m], h = (h0 + dh * dt) * S[n][m];
    const ratio = (r0 / r) ** (n + 2);
    const cosM = Math.cos(m * lon), sinM = Math.sin(m * lon), gm = g * cosM + h * sinM;
    Xc += ratio * gm * dP[n][m];
    Y += ratio * m * (g * sinM - h * cosM) * P[n][m] / sinT;
    Zc -= (n + 1) * ratio * gm * P[n][m];
  }
  const psi = gcLat - lat;
  const X = Xc * Math.cos(psi) - Zc * Math.sin(psi);
  return Math.atan2(Y, X) / RAD;
}

/** Declination in degrees (East +) at lat/lon on `date` (default now), at sea level. */
export const declination = (latDeg, lonDeg, date = new Date()) => declinationAt(latDeg, lonDeg, decimalYear(date), 0);

/** Round half away from zero and clamp to the ±30° the app's variation steppers allow. */
export const toVariation = exact => {
  const r = exact < 0 ? -Math.round(-exact) : Math.round(exact);
  return Math.max(-30, Math.min(30, r === 0 ? 0 : r));
};

/**
 * One-shot device position → integer variation. Always resolves: on denial, timeout, error or missing
 * geolocation it resolves { variation: 0, source: 'fallback' }.
 * `geo` is injectable for tests; it defaults to navigator.geolocation.
 */
export function detectVariation({ timeout = 4000, geo = globalThis.navigator && globalThis.navigator.geolocation, date = new Date() } = {}) {
  return new Promise(resolve => {
    const fallback = () => resolve({ variation: 0, source: 'fallback' });
    if (!geo || typeof geo.getCurrentPosition !== 'function') return fallback();
    try {
      geo.getCurrentPosition(
        pos => {
          const { latitude, longitude } = pos.coords;
          const exact = declination(latitude, longitude, date);
          if (!Number.isFinite(exact)) return fallback();
          resolve({ variation: toVariation(exact), source: 'wmm', lat: latitude, lon: longitude, exact });
        },
        fallback,
        { enableHighAccuracy: false, maximumAge: 86400000, timeout }
      );
    } catch (e) { fallback(); }
  });
}
