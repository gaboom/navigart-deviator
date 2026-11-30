/* Timestamps: stored as the shortest ISO-8601 UTC string (YYYY-MM-DDTHH:MM:SSZ), displayed local (+HH:MM) or UTC (Z). */

const pad2 = x => String(x).padStart(2, '0');

/** Shortest ISO-8601 UTC, e.g. 2026-11-17T21:15:08Z. */
export const nowUtc = (d = new Date()) => d.toISOString().slice(0, 19) + 'Z';

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
export const isIsoUtc = s => typeof s === 'string' && ISO_RE.test(s) && !Number.isNaN(Date.parse(s));

/**
 * `2026-11-17 21:15:08Z` (utc) or `2026-11-17 22:15:08+01:00` (local).
 * `offsetMin` overrides the local offset in minutes east of UTC (for tests); by default the device's offset at that instant.
 */
export function fmtTime(iso, { utc = false, sec = false, offsetMin } = {}) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  if (utc) {
    const hm = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
    return (sec ? `${hm}:${pad2(d.getUTCSeconds())}` : hm) + 'Z';
  }
  const off = offsetMin ?? -d.getTimezoneOffset();
  const shifted = new Date(d.getTime() + off * 60000); // read the shifted instant's UTC fields as local wall time
  const abs = Math.abs(off);
  const tz = `${off >= 0 ? '+' : '-'}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
  const hm = `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())} ${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  return (sec ? `${hm}:${pad2(shifted.getUTCSeconds())}` : hm) + tz;
}
