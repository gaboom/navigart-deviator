/* Dev tool (run by hand, outputs are committed): render the Deviator curve-and-dot glyph into every app icon.
   Zero dependencies: tiny rasteriser + PNG/ICO encoders on top of node:zlib.
   Usage: node scripts/make-icons.mjs */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'public');
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });

const BG = [0x00, 0x50, 0xc8];   // --acc, the START tile blue
const FG = [0xf3, 0xf1, 0xec];   // --tile
const SS = 3;                    // supersampling per axis

/* Glyph geometry in the units of the wordmark SVG (viewBox 0 13 120 54, centred on (60,40)). */
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return [0, 1].map(i => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]);
};
const CURVE = [];
for (let i = 0; i <= 400; i++) CURVE.push(bez([4, 40], [24, 6], [44, 6], [60, 40], i / 400));
for (let i = 1; i <= 400; i++) CURVE.push(bez([60, 40], [76, 74], [96, 74], [116, 40], i / 400));

function render(size, glyphFrac) {
  const W = size * SS, k = (glyphFrac * W) / 112;            // glyph units → buffer pixels (glyph spans x 4..116)
  const ox = W / 2 - 60 * k, oy = W / 2 - 40 * k;
  const stroke = 7.5, dot = 16, base = 3;                      // heavier than the wordmark so it survives at 16 px
  const ink = new Uint8Array(W * W), baseline = new Uint8Array(W * W);
  const stamp = (buf, x, y, r) => {
    const cx = ox + x * k, cy = oy + y * k, rp = r * k, r2 = rp * rp;
    for (let py = Math.max(0, Math.floor(cy - rp)); py <= Math.min(W - 1, Math.ceil(cy + rp)); py++)
      for (let px = Math.max(0, Math.floor(cx - rp)); px <= Math.min(W - 1, Math.ceil(cx + rp)); px++)
        if ((px + 0.5 - cx) ** 2 + (py + 0.5 - cy) ** 2 <= r2) buf[py * W + px] = 1;
  };
  for (let x = 4; x <= 116; x += 0.25) stamp(baseline, x, 40, base / 2);
  for (const [x, y] of CURVE) stamp(ink, x, y, stroke / 2);
  stamp(ink, 60, 40, dot / 2);

  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a1 = 0, a2 = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) { const i = (y * SS + sy) * W + x * SS + sx; a1 += ink[i]; a2 += baseline[i]; }
    a1 /= SS * SS; a2 = (a2 / (SS * SS)) * 0.5;
    const o = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) {
      let v = BG[c];
      v = v + (FG[c] - v) * a2;
      v = v + (FG[c] - v) * a1;
      px[o + c] = Math.round(v);
    }
    px[o + 3] = 255;
  }
  return px;
}

const crcTable = zlib.crc32 ? null : Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => zlib.crc32 ? zlib.crc32(buf) : (() => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; })();
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function ico(images) {
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const dir = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8); e.writeUInt32LE(offset, 12); offset += data.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...images.map(i => i.data)]);
}

const write = (rel, data) => { fs.writeFileSync(path.join(out, rel), data); console.log(rel, data.length, 'bytes'); };
/* "any" icons use most of the canvas; the maskable icon keeps the glyph inside the central safe zone (~60 %). */
write('icons/icon-192.png', png(192, render(192, 0.72)));
write('icons/icon-512.png', png(512, render(512, 0.72)));
write('icons/icon-maskable-512.png', png(512, render(512, 0.56)));
write('icons/apple-touch-icon.png', png(180, render(180, 0.72)));
write('favicon.ico', ico([16, 32, 48].map(size => ({ size, data: png(size, render(size, 0.86)) }))));
write('favicon.svg', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect width="120" height="120" rx="22" fill="#0050c8"/>
  <g transform="translate(60 60) scale(.86) translate(-60 -40)" fill="none" stroke="#f3f1ec" stroke-linecap="round">
    <line x1="4" y1="40" x2="116" y2="40" stroke-width="3" opacity=".5"/>
    <path d="M4 40 C 24 6, 44 6, 60 40 S 96 74, 116 40" stroke-width="7.5"/>
    <circle cx="60" cy="40" r="8" fill="#f3f1ec" stroke="none"/>
  </g>
</svg>
`));
