'use strict';
// Writes the material textures in textures/: aged ABS plastic, brushed aluminium,
// walnut veneer, leatherette, paper, and the desk surfaces (walnut, oak, leather
// blotter, speckled laminate). All tiles are seamless and deterministic: the same
// files on every run. Overlays are grey + alpha (light where the surface catches
// the light, dark in its pores), so one tile works on every skin colour.
// Run with: npm run build:textures
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- random, noise ---------- */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const fract = v => v - Math.floor(v);
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;

// Gradient noise on a lattice that repeats every (px, py) cells: tiles seamlessly.
function perlin(seed, px, py) {
  const r = rng(seed), grads = [];
  for (let i = 0; i < px * py; i++) { const a = r() * Math.PI * 2; grads.push([Math.cos(a), Math.sin(a)]); }
  const g = (ix, iy) => grads[mod(iy, py) * px + mod(ix, px)];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const dot = (ix, iy) => { const [gx, gy] = g(ix, iy); return gx * (x - ix) + gy * (y - iy); };
    const u = fade(fx), v = fade(fy);
    return mix(mix(dot(x0, y0), dot(x0 + 1, y0), u), mix(dot(x0, y0 + 1), dot(x0 + 1, y0 + 1), u), v) * 1.42;
  };
}
// Fractal sum; (x, y) are in pixels, (cx, cy) the number of cells across the tile.
function fbm(seed, size, cx, cy, octaves = 4, gain = .5, sizeY = size) {
  const layers = [];
  for (let o = 0; o < octaves; o++) layers.push(perlin(seed + o * 101, cx << o, cy << o));
  return (x, y) => {
    let v = 0, a = 1, n = 0;
    for (let o = 0; o < octaves; o++) { v += a * layers[o](x / size * (cx << o), y / sizeY * (cy << o)); n += a; a *= gain; }
    return v / n;
  };
}
// Cellular noise (distance to the nearest and second nearest feature point), tileable.
function worley(seed, size, cells) {
  const r = rng(seed), pts = [];
  for (let i = 0; i < cells * cells; i++) pts.push([r(), r()]);
  const cs = size / cells;
  return (x, y) => {
    const cx = Math.floor(x / cs), cy = Math.floor(y / cs);
    let f1 = 9, f2 = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const ix = cx + dx, iy = cy + dy, p = pts[mod(iy, cells) * cells + mod(ix, cells)];
      const ddx = (ix + p[0]) * cs - x, ddy = (iy + p[1]) * cs - y, d = Math.hypot(ddx, ddy) / cs;
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return [f1, f2];
  };
}

/* ---------- PNG ---------- */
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
// channels: 2 = grey+alpha, 3 = RGB, 4 = RGBA. Each row gets the filter that compresses best.
function png(width, height, channels, pixels) {
  const type = { 2: 4, 3: 2, 4: 6 }[channels], stride = width * channels;
  const out = Buffer.alloc((stride + 1) * height);
  const prev = Buffer.alloc(stride), cur = Buffer.alloc(stride), cand = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    pixels.copy(cur, 0, y * stride, y * stride + stride);
    let best = null, bestSum = Infinity, bestType = 0;
    for (let f = 0; f <= 4; f++) {
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
        let p;
        if (f === 0) p = 0; else if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
        else { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const v = (cur[i] - p) & 255; cand[i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; bestType = f; best = Buffer.from(cand); }
    }
    out[y * (stride + 1)] = bestType;
    best.copy(out, y * (stride + 1) + 1);
    cur.copy(prev);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = type;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const dir = path.join(__dirname, '..', 'textures');
fs.mkdirSync(dir, { recursive: true });
function write(name, w, h, channels, fn) {
  const px = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = fn(x, y), o = (y * w + x) * channels;
    for (let c = 0; c < channels; c++) px[o + c] = Math.round(clamp(v[c], 0, 255));
  }
  const file = png(w, h, channels, px);
  fs.writeFileSync(path.join(dir, name), file);
  console.log('Wrote textures/' + name, w + 'x' + h, Math.round(file.length / 1024) + ' KB');
}
// A signed shade (-1 dark … +1 light) as a grey+alpha overlay pixel.
const shade = (s, strength) => s >= 0 ? [255, s * strength * 255] : [0, -s * strength * 255];
// Bump map → light from the upper left.
function lit(height, x, y, k) {
  const dx = height(x + 1, y) - height(x - 1, y), dy = height(x, y + 1) - height(x, y - 1);
  return clamp((-dx * .7 - dy * .7) * k, -1, 1);
}
const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const ramp = (stops, t) => {
  t = clamp(t);
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [t0, c0] = stops[i - 1], [t1, c1] = stops[i], k = (t - t0) / (t1 - t0 || 1);
    return [0, 1, 2].map(j => mix(c0[j], c1[j], k));
  }
  return stops[stops.length - 1][1];
};

/* ---------- aged ABS plastic: spark-eroded stipple, mottling, dust and fine scuffs ---------- */
{
  const S = 256, stipple = fbm(11, S, 64, 64, 2, .6), mottle = fbm(12, S, 3, 3, 3), r = rng(13);
  const h = (x, y) => stipple(mod(x, S), mod(y, S));
  const scuff = new Float32Array(S * S);
  for (let n = 0; n < 26; n++) {
    let x = r() * S, y = r() * S; const a = (r() - .5) * .9 + (r() < .5 ? 0 : Math.PI / 2), len = 10 + r() * 46, s = .25 + r() * .5;
    for (let t = 0; t < len; t += .5) { x += Math.cos(a) * .5; y += Math.sin(a) * .5; scuff[mod(Math.round(y), S) * S + mod(Math.round(x), S)] = s; }
  }
  const specks = new Float32Array(S * S);
  for (let n = 0; n < 70; n++) specks[Math.floor(r() * S * S)] = -(.4 + r() * .6);
  write('plastic.png', S, S, 2, (x, y) => {
    let s = lit(h, x, y, 9) * .55 + mottle(x, y) * .5 + scuff[y * S + x] + specks[y * S + x];
    return shade(clamp(s, -1, 1), .16);
  });
}

/* ---------- brushed aluminium: long streaks, every row its own ---------- */
{
  const W = 512, H = 128, streak = fbm(21, W, 6, 1, 4, .55, H), fine = fbm(22, W, 64, 128, 2, .5, H), r = rng(23);
  const rows = Array.from({ length: H }, () => (r() - .5) * .5);
  write('brushed.png', W, H, 2, (x, y) => shade(clamp(streak(x, y * 37) * .9 + fine(x, y) * .35 + rows[y], -1, 1), .22));
}

/* ---------- paper: fibres and a soft cloudy formation ---------- */
{
  const S = 256, cloud = fbm(31, S, 4, 4, 4), grain = fbm(32, S, 96, 96, 2), r = rng(33);
  const fib = new Float32Array(S * S);
  for (let n = 0; n < 160; n++) {
    let x = r() * S, y = r() * S, a = r() * Math.PI * 2; const len = 6 + r() * 22, s = (r() < .5 ? -1 : 1) * (.25 + r() * .35);
    for (let t = 0; t < len; t += .6) { a += (r() - .5) * .25; x += Math.cos(a) * .6; y += Math.sin(a) * .6; fib[mod(Math.round(y), S) * S + mod(Math.round(x), S)] = s; }
  }
  write('paper.png', S, S, 2, (x, y) => shade(clamp(cloud(x, y) * .7 + grain(x, y) * .4 + fib[y * S + x], -1, 1), .12));
}

/* ---------- leather grain (overlay): cells with creases between them ---------- */
function leatherHeight(seed, S, cells) {
  const w = worley(seed, S, cells), w2 = worley(seed + 1, S, cells * 3), f = fbm(seed + 2, S, 8, 8, 3);
  return (x, y) => {
    x = mod(x, S); y = mod(y, S);
    const [a, b] = w(x, y), [c, d] = w2(x, y);
    return smooth(0, .22, b - a) * .75 + smooth(0, .3, d - c) * .25 + f(x, y) * .35;
  };
}
{
  const S = 256, h = leatherHeight(41, S, 22);
  write('leather.png', S, S, 2, (x, y) => shade(lit(h, x, y, 6), .5));
}

/* ---------- desks ---------- */
function plankFloor(name, S, seed, palette, opts) {
  const planks = opts.planks, ph = S / planks, r = rng(seed);
  const rows = Array.from({ length: planks }, (_, i) => {
    const j1 = r() * S, len = S * (.38 + r() * .26);
    // Each board: where the heart of the log lies (the centre of its growth rings), how tight they are.
    const board = () => ({ cx: r(), cy: -.6 + r() * 2.2, stretch: .09 + r() * .08, spacing: 7 + r() * 6, seed: Math.floor(r() * 1e6) });
    return { j1, len, tone: [(r() - .5) * opts.toneVar, (r() - .5) * opts.toneVar], boards: [board(), board()] };
  });
  const cache = new Map();
  const noiseOf = s => {
    if (!cache.has(s)) cache.set(s, { warp: fbm(s, S, 4, 1, 4, .5, ph), wave: fbm(s + 1, S, 9, 2, 3, .5, ph),
      figure: fbm(s + 2, S, 3, 1, 3, .5, ph), pores: fbm(s + 3, S, 2, 48, 2, .5, ph), fleck: fbm(s + 4, S, 40, 6, 2, .5, ph) });
    return cache.get(s);
  };
  write(name, S, S, 3, (x, y) => {
    const i = Math.floor(y / ph), row = rows[i], ly = y - i * ph;
    const u = mod(x - row.j1, S), seg = u < row.len ? 0 : 1;
    const b = row.boards[seg], g = noiseOf(b.seed), segLen = seg ? S - row.len : row.len, su = seg ? u - row.len : u;
    // Flat-sawn grain: long elliptical growth rings around the heart, bent by slow warps.
    const dx = (su - b.cx * segLen) * b.stretch, dy = ly - b.cy * ph;
    const dist = Math.sqrt(dx * dx + dy * dy) + g.warp(x, ly) * opts.warp * 9 + g.wave(x, ly) * 1.1;
    const ringPos = dist / b.spacing + g.figure(x, ly * .5) * .6;
    const ring = Math.pow(.5 + .5 * Math.cos(ringPos * Math.PI * 2), opts.ringSharp);
    const late = smooth(.55, 1, fract(ringPos)) * .5;
    const pores = g.pores(x, ly) + g.fleck(x, ly) * .5;
    let t = .55 + row.tone[seg] + g.figure(x, ly) * opts.figure - ring * opts.ringDepth - late * opts.ringDepth * .6 + pores * opts.pore;
    const j1 = row.j1, j2 = row.j1 + row.len;
    // Seams: the long edges of the planks and their end joints, slightly bevelled.
    const edge = Math.min(ly, ph - ly);
    const jd = Math.min(...[j1, j2].map(j => Math.min(Math.abs(x - mod(j, S)), S - Math.abs(x - mod(j, S)))));
    if (edge < 1.2) t -= .38; else if (edge < 2.4) t += ly < ph / 2 ? .06 : -.08;
    if (jd < 1) t -= .3; else if (jd < 2) t -= .06;
    return ramp(palette, t);
  });
}
plankFloor('desk-walnut.png', 768, 51, [[0, hex('#24150d')], [.3, hex('#3f2617')], [.5, hex('#5c3a24')], [.7, hex('#7a5034')], [1, hex('#9a6a45')]],
  { planks: 4, toneVar: .16, warp: 1.2, figure: .16, ringSharp: 4, ringDepth: .15, pore: .17 });
plankFloor('desk-oak.png', 768, 61, [[0, hex('#7a5532')], [.35, hex('#a37a4e')], [.55, hex('#c09866')], [.75, hex('#d4b183')], [1, hex('#e6c99d')]],
  { planks: 5, toneVar: .12, warp: 1, figure: .12, ringSharp: 5, ringDepth: .17, pore: .22 });
{
  // Green leather blotter: tanned hide with a deep grain and a soft sheen.
  const S = 512, h = leatherHeight(71, S, 40), tone = fbm(72, S, 3, 3, 4), spot = fbm(73, S, 12, 12, 3);
  const pal = [[0, hex('#12241b')], [.4, hex('#1f3a2b')], [.65, hex('#2c4d3a')], [1, hex('#4a6c55')]];
  write('desk-leather.png', S, S, 3, (x, y) => ramp(pal, .48 + tone(x, y) * .3 + spot(x, y) * .1 + lit(h, x, y, 6) * .2));
}
{
  // Speckled laminate (an old office desk top): warm grey with flecks of three colours.
  const S = 384, r = rng(81), m = fbm(82, S, 4, 4, 4), fine = fbm(83, S, 64, 64, 2);
  const flecks = new Map();
  const cols = [hex('#6f665b'), hex('#f3ede2'), hex('#a3876a')];
  for (let n = 0; n < 2600; n++) {
    const x = Math.floor(r() * S), y = Math.floor(r() * S), c = cols[Math.floor(r() * 3)], s = r() < .2 ? 2 : 1, a = .35 + r() * .5;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) flecks.set(mod(y + dy, S) * S + mod(x + dx, S), [c, a]);
  }
  const base = hex('#cfc5b4');
  write('desk-laminate.png', S, S, 3, (x, y) => {
    const t = m(x, y) * 12 + fine(x, y) * 5;
    let c = base.map(v => v + t);
    const f = flecks.get(y * S + x);
    if (f) c = c.map((v, j) => mix(v, f[0][j], f[1]));
    return c;
  });
}

/* ---------- veneer: one long quarter-sawn board, for faceplates and book boards ---------- */
function veneer(name, W, H, seed, palette, lines) {
  const warp = fbm(seed, W, 3, 2, 4, .5, H), wave = fbm(seed + 1, W, 8, 3, 3, .5, H), figure = fbm(seed + 2, W, 2, 2, 3, .5, H);
  const pores = fbm(seed + 3, W, 2, 64, 2, .5, H), fleck = fbm(seed + 4, W, 48, 8, 2, .5, H);
  write(name, W, H, 3, (x, y) => {
    // Straight grain that still repeats vertically: a whole number of lines per tile.
    const ringPos = y / H * lines + warp(x, y) * 1.6 + wave(x, y) * .3;
    const ring = Math.pow(.5 + .5 * Math.cos(ringPos * Math.PI * 2), 4);
    const t = .55 + figure(x, y) * .16 - ring * .17 - smooth(.6, 1, fract(ringPos)) * .07 + (pores(x, y) + fleck(x, y) * .5) * .2;
    return ramp(palette, t);
  });
}
veneer('veneer-walnut.png', 512, 256, 91, [[0, hex('#2a170c')], [.3, hex('#43281a')], [.5, hex('#5e3b25')], [.72, hex('#7a5034')], [1, hex('#946545')]], 18);
