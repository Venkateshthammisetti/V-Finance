#!/usr/bin/env node
/**
 * Generates the PWA / iOS icons from the V-Finance mark without image dependencies:
 * shapes are rasterised with 4×4 supersampling and written as PNG via zlib.
 *   node scripts/generate-icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const NAVY = [0x13, 0x21, 0x3f];
const INK = [0xf2, 0xf5, 0xfb];
const EMERALD = [0x0f, 0x9d, 0x74];

// Mark geometry in a 64-unit box (same as favicon.svg).
const V = [[19, 18], [26.2, 18], [32, 37.6], [37.8, 18], [45, 18], [35.6, 46], [28.4, 46]];
const BAR = { x: 19, y: 50, w: 26, h: 3, r: 1.5 };

function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inRoundRect(x, y, rx, ry, w, h, r) {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r);
  const cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * @param size   output pixels
 * @param corner background corner radius in mark units (0 = square, for maskable)
 * @param scale  mark scale inside the canvas (maskable keeps it within the safe zone)
 */
function render(size, { corner, scale }) {
  const SS = 4;
  const px = new Uint8Array(size * size * 4);
  const unit = 64 / size;
  const offset = (64 - 64 * scale) / 2;
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (pxl + (sx + 0.5) / SS) * unit;
          const y = (py + (sy + 0.5) / SS) * unit;
          if (!inRoundRect(x, y, 0, 0, 64, 64, corner)) continue;
          // map canvas point into mark space
          const mx = (x - offset) / scale;
          const my = (y - offset) / scale;
          let c = NAVY;
          if (inPolygon(mx, my, V)) c = INK;
          else if (inRoundRect(mx, my, BAR.x, BAR.y, BAR.w, BAR.h, BAR.r)) c = EMERALD;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS;
      const i = (py * size + pxl) * 4;
      const coverage = a / n;
      // Average colour over the covered samples only (alpha carries the coverage).
      px[i] = a ? Math.round(r / (a / 255)) : 0;
      px[i + 1] = a ? Math.round(g / (a / 255)) : 0;
      px[i + 2] = a ? Math.round(b / (a / 255)) : 0;
      px[i + 3] = Math.round(coverage);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const icons = [
  { name: 'icon-192.png', size: 192, corner: 14, scale: 1 },
  { name: 'icon-512.png', size: 512, corner: 14, scale: 1 },
  // Maskable: full-bleed square, mark inside the 80% safe zone.
  { name: 'icon-maskable-512.png', size: 512, corner: 0, scale: 0.78 },
  // iOS applies its own rounding; give it a full-bleed square.
  { name: 'apple-touch-icon.png', size: 180, corner: 0, scale: 0.86 },
];
for (const icon of icons) {
  writeFileSync(join(OUT, icon.name), png(icon.size, render(icon.size, icon)));
  console.log('wrote', icon.name);
}
