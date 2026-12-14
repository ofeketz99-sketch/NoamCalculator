/* Builds fonts/noam-retro.ttf: the squared, extended lettering printed on the keys of
   early-1980s desk calculators. Every glyph is a few strokes of one width along a centre
   line whose corners are rounded the way a moulded key legend is: a rounded square O,
   a flat-topped A, straight terminals. Latin capitals and small letters, digits and the
   signs found on calculator keys; anything else falls back to the next font in the stack.
   Run with: node scripts/build-retro-font.js */
'use strict';
const fs = require('fs');
const path = require('path');

const S = 112;                 // stroke width, font units (1000 to the em)
const h = S / 2;
const SB = 62;                 // side bearing
const R = 150;                 // corner radius of the centre line
const CAP = 700, XH = 500, DESC = -190;
const T = CAP - h, B = h, M = CAP / 2, X = XH - h, XM = XH / 2, D = DESC + h;
const AXIS = 300;              // the middle of + − × ÷ =

/* ---------- strokes to outlines ---------- */
// A centre line: points [x, y, r?]; r rounds that corner (default R, 0 = sharp).
function smooth(pts, closed) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] ?? R;
    const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
    if (!r || !hasPrev || !hasNext) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i - 1 + n) % n], c = pts[(i + 1) % n];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const d = Math.min(r, la / 2, lc / 2);
    const p0 = [p[0] + (a[0] - p[0]) * d / la, p[1] + (a[1] - p[1]) * d / la];
    const p2 = [p[0] + (c[0] - p[0]) * d / lc, p[1] + (c[1] - p[1]) * d / lc];
    const steps = 8;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      out.push([u * u * p0[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p[1] + t * t * p2[1]]);
    }
  }
  // drop repeated points
  return out.filter((q, i) => { const o = out[(i - 1 + out.length) % out.length]; return i === 0 && !closed ? true : Math.hypot(q[0] - o[0], q[1] - o[1]) > .5; });
}
const norm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
// Offset a smoothed line by w to its left (w < 0: right), mitred, the outer side bevelled when very sharp.
function offset(line, closed, w) {
  const n = line.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = line[i];
    const prev = closed ? line[(i - 1 + n) % n] : line[i - 1], next = closed ? line[(i + 1) % n] : line[i + 1];
    if (!prev) { const nn = norm(p, next); out.push([p[0] + nn[0] * w, p[1] + nn[1] * w]); continue; }
    if (!next) { const nn = norm(prev, p); out.push([p[0] + nn[0] * w, p[1] + nn[1] * w]); continue; }
    const n1 = norm(prev, p), n2 = norm(p, next);
    let mx = n1[0] + n2[0], my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my);
    const cos = ml / 2;                                    // cos of half the turn
    const turn = (p[0] - prev[0]) * (next[1] - p[1]) - (p[1] - prev[1]) * (next[0] - p[0]);
    const outer = (turn < 0) === (w > 0);
    if (ml < 1e-6 || (outer && 1 / cos > 2.2)) {
      out.push([p[0] + n1[0] * w, p[1] + n1[1] * w], [p[0] + n2[0] * w, p[1] + n2[1] * w]);
    } else {
      const k = w / Math.max(cos, .3);
      out.push([p[0] + mx / ml * k, p[1] + my / ml * k]);
    }
  }
  return out;
}
function stroke(s) {
  const line = smooth(s.pts, s.closed);
  const left = offset(line, s.closed, h), right = offset(line, s.closed, -h);
  if (s.closed) return [left, right.reverse()];
  return [left.concat(right.reverse())];
}
// Signed area (y up): clockwise is negative.
const area = c => c.reduce((a, p, i) => { const q = c[(i + 1) % c.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
function strokesToContours(strokes) {
  const contours = [];
  for (const s of strokes) {
    const cs = stroke(s);
    if (s.closed) {
      // outer clockwise, hole anticlockwise
      const [a, b] = cs, outer = Math.abs(area(a)) > Math.abs(area(b)) ? a : b, hole = outer === a ? b : a;
      contours.push(area(outer) > 0 ? outer.reverse() : outer, area(hole) < 0 ? hole.reverse() : hole);
    } else {
      const c = cs[0];
      contours.push(area(c) > 0 ? c.reverse() : c);
    }
  }
  return contours.map(c => c.map(([x, y]) => [Math.round(x), Math.round(y)]));
}

/* ---------- the letters ---------- */
const open = (...pts) => ({ pts });
const loop = (...pts) => ({ pts, closed: true });
const box = (l, b, r, t, rad = R) => loop([l, b, rad], [l, t, rad], [r, t, rad], [r, b, rad]);
const dot = (x, y) => open([x, y - h], [x, y + h]);
// width is the outside of the strokes; the centre lines run from h to width − h.
function glyph(width, make) { const L = h, Rt = width - h, C = width / 2; return { width, strokes: make(L, Rt, C) }; }

const G = {
  ' ': { width: 220, strokes: [] },
  A: glyph(600, (L, r) => [open([L, B], [L, T], [r, T], [r, B]), open([L, M - 30], [r, M - 30])]),
  B: glyph(600, (L, r) => [loop([L, B, 0], [L, T, 0], [r - 40, T], [r - 40, M + 10, 90], [L, M + 10, 0]), loop([L, B, 0], [L, M + 10, 0], [r, M + 10], [r, B])]),
  C: glyph(590, (L, r) => [open([r, T], [L, T], [L, B], [r, B])]),
  D: glyph(600, (L, r) => [loop([L, B, 0], [L, T, 0], [r, T], [r, B])]),
  E: glyph(540, (L, r) => [open([r, T], [L, T, 50], [L, B, 50], [r, B]), open([L, M], [r - 40, M])]),
  F: glyph(520, (L, r) => [open([r, T], [L, T, 50], [L, B]), open([L, M - 10], [r - 40, M - 10])]),
  G: glyph(600, (L, r) => [open([r, T], [L, T], [L, B], [r, B], [r, M - 20, 0], [r - 190, M - 20])]),
  H: glyph(600, (L, r) => [open([L, T], [L, B]), open([r, T], [r, B]), open([L, M], [r, M])]),
  I: glyph(S, (L, r, c) => [open([c, T], [c, B])]),
  J: glyph(520, (L, r) => [open([r, T], [r, B], [L, B], [L, B + 170, 0])]),
  K: glyph(580, (L, r) => [open([L, T], [L, B]), open([r, T], [L + 30, M, 0], [r, B])]),
  L: glyph(500, (L, r) => [open([L, T], [L, B, 50], [r, B])]),
  M: glyph(720, (L, r, c) => [open([L, B], [L, T, 40], [c, M - 60, 0], [r, T, 40], [r, B])]),
  N: glyph(610, (L, r) => [open([L, B], [L, T, 30], [r, B, 30], [r, T])]),
  O: glyph(620, (L, r) => [box(L, B, r, T)]),
  P: glyph(580, (L, r) => [open([L, B], [L, T, 0], [r, T], [r, M - 10], [L, M - 10, 0])]),
  Q: glyph(620, (L, r, c) => [box(L, B, r, T), open([c + 60, B + 150, 0], [r + 40, B - 70, 0])]),
  R: glyph(590, (L, r) => [open([L, B], [L, T, 0], [r, T], [r, M - 10], [L, M - 10, 0]), open([r - 130, M - 10, 0], [r, B, 0])]),
  S: glyph(580, (L, r) => [open([r, T], [L, T], [L, M], [r, M], [r, B], [L, B])]),
  T: glyph(560, (L, r, c) => [open([L, T], [r, T]), open([c, T], [c, B])]),
  U: glyph(600, (L, r) => [open([L, T], [L, B], [r, B], [r, T])]),
  V: glyph(600, (L, r, c) => [open([L, T], [c, B, 0], [r, T])]),
  W: glyph(800, (L, r, c) => [open([L, T], [L + 150, B, 0], [c, M + 40, 0], [r - 150, B, 0], [r, T])]),
  X: glyph(600, (L, r) => [open([L, T], [r, B]), open([r, T], [L, B])]),
  Y: glyph(600, (L, r, c) => [open([L, T], [c, M, 0], [r, T]), open([c, M], [c, B])]),
  Z: glyph(560, (L, r) => [open([L, T], [r, T, 0], [L, B, 0], [r, B])]),

  a: glyph(520, (L, r) => [open([L, X], [r, X], [r, B, 0], [L, B], [L, XM], [r, XM])]),
  b: glyph(530, (L, r) => [open([L, T], [L, B, 0], [r, B], [r, X], [L, X, 0])]),
  c: glyph(500, (L, r) => [open([r, X], [L, X], [L, B], [r, B])]),
  d: glyph(530, (L, r) => [open([r, T], [r, B, 0], [L, B], [L, X], [r, X, 0])]),
  e: glyph(520, (L, r) => [open([L, XM], [r, XM, 0], [r, X], [L, X], [L, B], [r, B])]),
  f: glyph(340, (L, r) => [open([r, T], [L, T], [L, B]), open([L, X], [r, X])]),
  g: glyph(530, (L, r) => [open([r, B], [L, B], [L, X], [r, X, 0], [r, D], [L, D])]),
  h: glyph(530, (L, r) => [open([L, T], [L, B]), open([L, X, 0], [r, X], [r, B])]),
  i: glyph(S, (L, r, c) => [open([c, X], [c, B]), dot(c, XH + 100)]),
  j: glyph(260, (L, r) => [open([r, X], [r, D], [L - 90, D]), dot(r, XH + 100)]),
  k: glyph(500, (L, r) => [open([L, T], [L, B]), open([r, X], [L + 30, XM, 0], [r, B])]),
  l: glyph(S, (L, r, c) => [open([c, T], [c, B])]),
  m: glyph(760, (L, r, c) => [open([L, B], [L, X, 0], [r, X], [r, B]), open([c, X], [c, B])]),
  n: glyph(530, (L, r) => [open([L, B], [L, X, 0], [r, X], [r, B])]),
  o: glyph(530, (L, r) => [box(L, B, r, X, 130)]),
  p: glyph(530, (L, r) => [open([L, D], [L, X, 0], [r, X], [r, B], [L, B, 0])]),
  q: glyph(530, (L, r) => [open([r, D], [r, X, 0], [L, X], [L, B], [r, B, 0])]),
  r: glyph(380, (L, r) => [open([L, B], [L, X, 0], [r, X])]),
  s: glyph(500, (L, r) => [open([r, X], [L, X], [L, XM], [r, XM], [r, B], [L, B])]),
  t: glyph(360, (L, r) => [open([L, T - 60], [L, B], [r, B]), open([L, X], [r, X])]),
  u: glyph(530, (L, r) => [open([L, X], [L, B], [r, B, 0]), open([r, X], [r, B])]),
  v: glyph(520, (L, r, c) => [open([L, X], [c, B, 0], [r, X])]),
  w: glyph(720, (L, r, c) => [open([L, X], [L + 130, B, 0], [c, XM + 60, 0], [r - 130, B, 0], [r, X])]),
  x: glyph(520, (L, r) => [open([L, X], [r, B]), open([r, X], [L, B])]),
  y: glyph(530, (L, r) => [open([L, X], [L, B], [r, B, 0]), open([r, X], [r, D], [L, D])]),
  z: glyph(500, (L, r) => [open([L, X], [r, X, 0], [L, B, 0], [r, B])]),

  0: glyph(540, (L, r) => [box(L, B, r, T)]),
  1: glyph(540, (L, r, c) => [open([c - 150, T - 70, 0], [c + 30, T, 0], [c + 30, B])]),
  2: glyph(540, (L, r) => [open([L, T], [r, T], [r, M], [L, M], [L, B, 0], [r, B])]),
  3: glyph(540, (L, r) => [open([L, T], [r, T], [r, B], [L, B]), open([L + 110, M], [r, M])]),
  4: glyph(540, (L, r) => [open([L, T], [L, M - 40, 0], [r, M - 40]), open([r - 70, T - 150, 0], [r - 70, B])]),
  5: glyph(540, (L, r) => [open([r, T], [L, T, 0], [L, M], [r, M], [r, B], [L, B])]),
  6: glyph(540, (L, r) => [open([r, T], [L, T], [L, B], [r, B], [r, M], [L, M])]),
  7: glyph(540, (L, r, c) => [open([L, T], [r, T, 0], [r, T - 90, 0], [c - 20, B, 0])]),
  8: glyph(540, (L, r) => [box(L + 25, M, r - 25, T, 120), box(L, B, r, M, 130)]),
  9: glyph(540, (L, r) => [open([r, M], [L, M], [L, T], [r, T], [r, B], [L, B])]),

  '+': glyph(520, (L, r, c) => [open([L, AXIS], [r, AXIS]), open([c, AXIS - c + h], [c, AXIS + c - h])]),
  '-': glyph(460, (L, r) => [open([L, AXIS], [r, AXIS])]),
  '=': glyph(520, (L, r) => [open([L, AXIS + 95], [r, AXIS + 95]), open([L, AXIS - 95], [r, AXIS - 95])]),
  '×': glyph(480, (L, r) => [open([L, AXIS + (r - L) / 2], [r, AXIS - (r - L) / 2]), open([L, AXIS - (r - L) / 2], [r, AXIS + (r - L) / 2])]),
  '÷': glyph(520, (L, r, c) => [open([L, AXIS], [r, AXIS]), dot(c, AXIS + 160), dot(c, AXIS - 160)]),
  '±': glyph(520, (L, r, c) => [open([L, AXIS + 70], [r, AXIS + 70]), open([c, AXIS + 70 - 180], [c, AXIS + 70 + 180]), open([L, B], [r, B])]),
  '%': glyph(700, (L, r) => [box(L, T - 200, L + 200, T, 70), box(r - 200, B, r, B + 200, 70), open([r - 40, T, 0], [L + 40, B, 0])]),
  '.': glyph(S, (L, r, c) => [dot(c, h)]),
  '•': glyph(260, (L, r, c) => [open([c - 30, AXIS - 30], [c - 30, AXIS + 30, 0], [c + 30, AXIS + 30, 0], [c + 30, AXIS - 30, 0]), dot(c, AXIS)]),
  ',': glyph(S + 40, (L, r, c) => [open([c, B + h], [c, B - 40, 0], [c - 60, B - 150, 0])]),
  '(': glyph(300, (L, r) => [open([r, 770], [L, 640, 160], [L, 60, 160], [r, -70])]),
  ')': glyph(300, (L, r) => [open([L, 770], [r, 640, 160], [r, 60, 160], [L, -70])]),
  '/': glyph(440, (L, r) => [open([r, CAP + 40], [L, -40])]),
  '|': glyph(S, (L, r, c) => [open([c, 770], [c, -90])]),
  '!': glyph(S, (L, r, c) => [open([c, T], [c, B + 200]), dot(c, h)]),
  ':': glyph(S, (L, r, c) => [dot(c, h), dot(c, XH - h)]),
  "'": glyph(S, (L, r, c) => [open([c, T], [c, T - 180])]),
  '[': glyph(300, (L, r) => [open([r, 770], [L, 770, 0], [L, -70, 0], [r, -70])]),
  ']': glyph(300, (L, r) => [open([L, 770], [r, 770, 0], [r, -70, 0], [L, -70])]),
  '<': glyph(480, (L, r) => [open([r, AXIS + 200], [L, AXIS, 0], [r, AXIS - 200])]),
  '>': glyph(480, (L, r) => [open([L, AXIS + 200], [r, AXIS, 0], [L, AXIS - 200])]),
  '^': glyph(480, (L, r, c) => [open([L, T - 220], [c, T, 0], [r, T - 220])]),
  '_': glyph(500, (L, r) => [open([L, -100], [r, -100])]),
  '#': glyph(620, (L, r) => [open([L + 150, T], [L + 110, B]), open([r - 110, T], [r - 150, B]), open([L, M + 110], [r, M + 110]), open([L, M - 110], [r, M - 110])])
};
const SAME = { '−': '-', '–': '-', '·': '•', 'ˣ': 'x' };

/* ---------- TrueType writer ---------- */
class Buf {
  constructor() { this.bytes = []; }
  u8(v) { this.bytes.push(v & 255); return this; }
  u16(v) { return this.u8(v >> 8).u8(v); }
  i16(v) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v) { v = v >>> 0; return this.u16(Math.floor(v / 65536) & 65535).u16(v & 65535); }
  i64(v) { return this.u32(Math.floor(v / 4294967296)).u32(v >>> 0); }
  tag(s) { [...s].forEach(c => this.u8(c.charCodeAt(0))); return this; }
  raw(arr) { arr.forEach(b => this.u8(b)); return this; }
  pad4() { while (this.bytes.length % 4) this.u8(0); return this; }
}
function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + (((bytes[i] << 24) >>> 0) + ((bytes[i + 1] || 0) << 16) + ((bytes[i + 2] || 0) << 8) + (bytes[i + 3] || 0))) >>> 0;
  return sum;
}
function glyfEntry(contours) {
  if (!contours.length) return { bytes: [], bbox: null, points: 0 };
  const b = new Buf(), pts = contours.flat();
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  b.i16(contours.length).i16(bbox[0]).i16(bbox[1]).i16(bbox[2]).i16(bbox[3]);
  let end = -1;
  contours.forEach(c => { end += c.length; b.u16(end); });
  b.u16(0);
  pts.forEach(() => b.u8(1));
  let x = 0, y = 0;
  pts.forEach(p => { b.i16(p[0] - x); x = p[0]; });
  pts.forEach(p => { b.i16(p[1] - y); y = p[1]; });
  b.pad4();
  return { bytes: b.bytes, bbox, points: pts.length };
}
function cmapTable(cmap) {
  const codes = [...cmap.keys()].sort((a, b) => a - b), segs = [];
  for (const c of codes) {
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && cmap.get(c) === cmap.get(last.end) + 1) last.end = c;
    else segs.push({ start: c, end: c });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segs.length, searchRange = 2 * 2 ** Math.floor(Math.log2(n)), sub = new Buf();
  sub.u16(4).u16(16 + n * 8).u16(0).u16(n * 2).u16(searchRange).u16(Math.log2(searchRange / 2)).u16(n * 2 - searchRange);
  segs.forEach(s => sub.u16(s.end)); sub.u16(0);
  segs.forEach(s => sub.u16(s.start));
  segs.forEach(s => sub.u16(s.delta !== undefined ? s.delta : (cmap.get(s.start) - s.start + 65536) % 65536));
  segs.forEach(() => sub.u16(0));
  const t = new Buf();
  t.u16(0).u16(2).u16(0).u16(3).u32(20).u16(3).u16(1).u32(20).raw(sub.bytes);
  return t.bytes;
}
function nameTable() {
  const names = [[1, 'Noam Retro'], [2, 'Regular'], [3, 'Noam Retro Regular 1.0'], [4, 'Noam Retro'], [5, 'Version 1.0'], [6, 'NoamRetro-Regular']];
  const strings = names.map(([, s]) => { const b = new Buf(); [...s].forEach(c => b.u16(c.charCodeAt(0))); return b.bytes; });
  const t = new Buf();
  t.u16(0).u16(names.length).u16(6 + names.length * 12);
  let off = 0;
  names.forEach(([id], i) => { t.u16(3).u16(1).u16(0x409).u16(id).u16(strings[i].length).u16(off); off += strings[i].length; });
  strings.forEach(s => t.raw(s));
  return t.bytes;
}

function build() {
  const glyphs = [{ name: '.notdef', advance: 600, contours: [[[50, 0], [50, 700], [550, 700], [550, 0]], [[100, 50], [500, 50], [500, 650], [100, 650]]] }];
  const cmap = new Map();
  for (const ch of Object.keys(G).concat(Object.keys(SAME))) {
    const g = G[ch] || G[SAME[ch]];
    const contours = strokesToContours(g.strokes).map(c => c.map(([x, y]) => [x + SB, y]));
    cmap.set(ch.codePointAt(0), glyphs.length);
    glyphs.push({ name: ch, advance: g.width + 2 * SB, contours });
  }
  const entries = glyphs.map(g => glyfEntry(g.contours));
  const glyf = [], loca = new Buf();
  entries.forEach(e => { loca.u32(glyf.length); glyf.push(...e.bytes); });
  loca.u32(glyf.length);
  const boxes = entries.filter(e => e.bbox).map(e => e.bbox);
  const fontBox = [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
  const maxAdvance = Math.max(...glyphs.map(g => g.advance));
  const ASC = 860, DSC = 240;
  const head = new Buf();
  head.u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0x0009).u16(1000).i64(3880000000).i64(3880000000)
    .i16(fontBox[0]).i16(fontBox[1]).i16(fontBox[2]).i16(fontBox[3]).u16(0).u16(8).i16(2).i16(1).i16(0);
  const hhea = new Buf();
  hhea.u32(0x00010000).i16(ASC).i16(-DSC).i16(0).u16(maxAdvance).i16(0).i16(0).i16(fontBox[2]).i16(1).i16(0).i16(0)
    .i16(0).i16(0).i16(0).i16(0).i16(0).u16(glyphs.length);
  const maxPoints = Math.max(...entries.map(e => e.points)), maxContours = Math.max(...glyphs.map(g => g.contours.length));
  const maxp = new Buf();
  maxp.u32(0x00010000).u16(glyphs.length).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);
  const codes = [...cmap.keys()];
  const os2 = new Buf();
  os2.u16(4).i16(560).u16(400).u16(7).u16(0)
    .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(50).i16(300).i16(0)
    .raw([2, 11, 6, 6, 3, 5, 0, 2, 0, 4])
    .u32((1 << 0) | (1 << 1)).u32(0).u32(0).u32(0)
    .tag('NOAM').u16(0x40).u16(Math.min(...codes)).u16(Math.min(0xffff, Math.max(...codes)))
    .i16(ASC).i16(-DSC).i16(0).u16(ASC).u16(DSC).u32(1).u32(0)
    .i16(XH).i16(CAP).u16(0).u16(32).u16(1);
  const hmtx = new Buf();
  glyphs.forEach((g, i) => hmtx.u16(g.advance).i16(entries[i].bbox ? entries[i].bbox[0] : 0));
  const post = new Buf();
  post.u32(0x00030000).u32(0).i16(-100).i16(50).u32(0).u32(0).u32(0).u32(0).u32(0);
  const tables = { 'OS/2': os2.bytes, cmap: cmapTable(cmap), glyf, head: head.bytes, hhea: hhea.bytes, hmtx: hmtx.bytes, loca: loca.bytes, maxp: maxp.bytes, name: nameTable(), post: post.bytes };
  const tags = Object.keys(tables).sort(), n = tags.length, searchRange = 16 * 2 ** Math.floor(Math.log2(n));
  const out = new Buf();
  out.u32(0x00010000).u16(n).u16(searchRange).u16(Math.log2(searchRange / 16)).u16(n * 16 - searchRange);
  let off = 12 + n * 16;
  const records = tags.map(tag => { const data = tables[tag], r = { tag, data, offset: off, sum: checksum(data) }; off += Math.ceil(data.length / 4) * 4; return r; });
  records.forEach(r => out.tag(r.tag).u32(r.sum).u32(r.offset).u32(r.data.length));
  records.forEach(r => { out.raw(r.data); out.pad4(); });
  const bytes = Buffer.from(out.bytes);
  const headOffset = records.find(r => r.tag === 'head').offset;
  bytes.writeUInt32BE((0xb1b0afba - checksum([...bytes]) + 4294967296) % 4294967296, headOffset + 8);
  return { bytes, count: glyphs.length };
}

const { bytes, count } = build();
const file = path.join(__dirname, '..', 'fonts', 'noam-retro.ttf');
fs.writeFileSync(file, bytes);
console.log(`wrote ${path.relative(process.cwd(), file)}: ${count} glyphs, ${bytes.length} bytes`);
