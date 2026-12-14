'use strict';
// Writes textures/noise.png: the fine grain laid over the housings and paper.
// It replaces an SVG feTurbulence background, which Chromium re-renders on every
// raster pass. That stalled the first frames of each slide-in by 100–180 ms.
// A plain bitmap tile costs nothing to repaint. Deterministic: same file every run.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 180;
let seed = 0x9e3779b9;
const rand = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };

// Three octaves of tileable value noise, like fractalNoise with numOctaves=3.
function layer(cells) {
  const g = Array.from({ length: cells * cells }, rand);
  const at = (x, y) => g[((y + cells) % cells) * cells + ((x + cells) % cells)];
  const smooth = t => t * t * (3 - 2 * t);
  return (px, py) => {
    const fx = px / SIZE * cells, fy = py / SIZE * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
const octaves = [layer(45), layer(90), layer(180)];
const weights = [.5, .3, .2];

// Same tint and strength as the old filter: rgb(.5,.45,.4) with alpha up to .09.
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    let v = 0;
    octaves.forEach((f, i) => { v += f(x, y) * weights[i]; });
    const contrast = Math.min(1, Math.max(0, (v - .5) * 2.4 + .5));
    const o = row + 1 + x * 4;
    raw[o] = 128; raw[o + 1] = 115; raw[o + 2] = 102;
    raw[o + 3] = Math.round(contrast * .09 * 2 * 255 * .5);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);
const out = path.join(__dirname, '..', 'textures', 'noise.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log('Wrote', path.relative(process.cwd(), out), png.length, 'bytes');
