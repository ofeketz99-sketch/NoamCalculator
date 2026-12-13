/* Builds fonts/noam-dots.ttf: a 5x7 dot-matrix font (Latin, digits, math signs, Greek letters
   used by the calculator, and Hebrew) drawn the way old VFD and LCD calculator displays drew text.
   Run with: node scripts/build-font.js */
'use strict';
const fs = require('fs');
const path = require('path');

const P = 100;            // dot pitch in font units
const DOT = 80;           // lit dot size
const CUT = 18;           // corner chamfer of a dot
const ADVANCE = 6 * P;    // five dots and one space

/* Rows are listed top to bottom. Row 0 is the top of a capital, row 6 sits on the baseline,
   rows 7 and 8 hang below it. A glyph given as { start, rows } begins at another row. */
const G = {
  ' ': '',
  '0': '.###. #...# #..## #.#.# ##..# #...# .###.',
  '1': '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  '2': '.###. #...# ....# ...#. ..#.. .#... #####',
  '3': '##### ...#. ..#.. ...#. ....# #...# .###.',
  '4': '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
  '5': '##### #.... ####. ....# ....# #...# .###.',
  '6': '..##. .#... #.... ####. #...# #...# .###.',
  '7': '##### ....# ...#. ..#.. .#... .#... .#...',
  '8': '.###. #...# #...# .###. #...# #...# .###.',
  '9': '.###. #...# #...# .#### ....# ...#. .##..',
  A: '.###. #...# #...# #...# ##### #...# #...#',
  B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '###.. #..#. #...# #...# #...# #..#. ###..',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .####',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#...# #...# ##..# #.#.# #..## #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#',
  R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.',
  V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# #...# .#.#. ..#.. ..#.. ..#..',
  Z: '##### ....# ...#. ..#.. .#... #.... #####',
  a: '..... ..... .###. ....# .#### #...# .####',
  b: '#.... #.... #.##. ##..# #...# #...# ####.',
  c: '..... ..... .###. #.... #.... #...# .###.',
  d: '....# ....# .##.# #..## #...# #...# .####',
  e: '..... ..... .###. #...# ##### #.... .###.',
  f: '..##. .#..# .#... ###.. .#... .#... .#...',
  g: '..... ..... .#### #...# #...# #...# .#### ....# .###.',
  h: '#.... #.... #.##. ##..# #...# #...# #...#',
  i: '..#.. ..... .##.. ..#.. ..#.. ..#.. .###.',
  j: '...#. ..... ..##. ...#. ...#. ...#. ...#. #..#. .##..',
  k: '#.... #.... #..#. #.#.. ##... #.#.. #..#.',
  l: '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  m: '..... ..... ##.#. #.#.# #.#.# #...# #...#',
  n: '..... ..... #.##. ##..# #...# #...# #...#',
  o: '..... ..... .###. #...# #...# #...# .###.',
  p: '..... ..... ####. #...# #...# #...# ####. #.... #....',
  q: '..... ..... .#### #...# #...# #...# .#### ....# ....#',
  r: '..... ..... #.##. ##..# #.... #.... #....',
  s: '..... ..... .#### #.... .###. ....# ####.',
  t: '.#... .#... ###.. .#... .#... .#..# ..##.',
  u: '..... ..... #...# #...# #...# #..## .##.#',
  v: '..... ..... #...# #...# #...# .#.#. ..#..',
  w: '..... ..... #...# #...# #.#.# #.#.# .#.#.',
  x: '..... ..... #...# .#.#. ..#.. .#.#. #...#',
  y: '..... ..... #...# #...# #...# #...# .#### ....# .###.',
  z: '..... ..... ##### ...#. ..#.. .#... #####',

  '!': '..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..',
  '"': '.#.#. .#.#. .#.#.',
  '#': '.#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.',
  '$': '..#.. .#### #.#.. .###. ..#.# ####. ..#..',
  '%': '##... ##..# ...#. ..#.. .#... #..## ...##',
  '&': '.##.. #..#. #.#.. .#... #.#.# #..#. .##.#',
  "'": '..#.. ..#.. .#...',
  '(': '...#. ..#.. .#... .#... .#... ..#.. ...#.',
  ')': '.#... ..#.. ...#. ...#. ...#. ..#.. .#...',
  '*': '..... ..#.. #.#.# .###. #.#.# ..#.. .....',
  '+': '..... ..#.. ..#.. ##### ..#.. ..#.. .....',
  ',': '..... ..... ..... ..... ..... .##.. ..#.. .#...',
  '-': '..... ..... ..... ##### ..... ..... .....',
  '.': '..... ..... ..... ..... ..... .##.. .##..',
  '/': '..... ....# ...#. ..#.. .#... #.... .....',
  ':': '..... .##.. .##.. ..... .##.. .##.. .....',
  ';': '..... .##.. .##.. ..... .##.. ..#.. .#...',
  '<': '...#. ..#.. .#... #.... .#... ..#.. ...#.',
  '=': '..... ..... ##### ..... ##### ..... .....',
  '>': '.#... ..#.. ...#. ....# ...#. ..#.. .#...',
  '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
  '@': '.###. #...# ....# .##.# #.#.# #.#.# .###.',
  '[': '.###. .#... .#... .#... .#... .#... .###.',
  '\\': '..... #.... .#... ..#.. ...#. ....# .....',
  ']': '.###. ...#. ...#. ...#. ...#. ...#. .###.',
  '^': '..#.. .#.#. #...#',
  _: '..... ..... ..... ..... ..... ..... #####',
  '`': '.#... ..#.. ...#.',
  '{': '...#. ..#.. ..#.. .#... ..#.. ..#.. ...#.',
  '|': '..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  '}': '.#... ..#.. ..#.. ...#. ..#.. ..#.. .#...',
  '~': '..... ..... .#... #.#.# ...#. ..... .....',

  '×': '..... #...# .#.#. ..#.. .#.#. #...# .....',
  '÷': '..... ..#.. ..... ##### ..... ..#.. .....',
  '±': '..#.. ..#.. ##### ..#.. ..#.. ..... #####',
  '·': '..... ..... ..... ..#.. ..... ..... .....',
  '•': '..... ..... .###. .###. .###. ..... .....',
  '…': '..... ..... ..... ..... ..... ..... #.#.#',
  '°': '.##.. #..#. #..#. .##..',
  '²': '.##.. ...#. ..#.. .###.',
  '³': '.##.. ..##. ...#. .##..',
  '¹': '..#.. .##.. ..#.. .###.',
  '⁴': '.#.#. .###. ...#. ...#.',
  '⁺': '..... ..#.. .###. ..#..',
  '⁻': '..... ..... .###. .....',
  'ʳ': '..... .#.#. .##.. .#...',
  'ᴇ': '..... ..... .###. .#... .###. .#... .###.',
  '₀': { start: 5, rows: '.###. .#.#. .#.#. .###.' },
  '₁': { start: 5, rows: '..#.. .##.. ..#.. .###.' },
  '₂': { start: 5, rows: '.##.. ...#. ..#.. .###.' },
  '₉': { start: 4, rows: '.###. .#.#. .###. ...#. .###.' },
  'ₙ': { start: 5, rows: '.##.. .#.#. .#.#. .#.#.' },
  '√': '..### ..#.. ..#.. #.#.. #.#.. .##.. ..#..',
  '∛': '#.### ..#.. ..#.. #.#.. #.#.. .##.. ..#..',
  'π': '..... ..... ##### .#.#. .#.#. .#.#. .#..#',
  '∫': '...## ..#.. ..#.. ..#.. ..#.. ..#.. ##...',
  'Σ': '##### #.... .#... ..#.. .#... #.... #####',
  'Π': '##### .#.#. .#.#. .#.#. .#.#. .#.#. .#.#.',
  'Δ': '..#.. ..#.. .#.#. .#.#. #...# #...# #####',
  'Ω': '.###. #...# #...# #...# .#.#. .#.#. ##.##',
  'α': '..... ..... .##.# #..#. #..#. #..#. .##.#',
  'β': '.##.. #..#. #..#. ###.. #..#. #..#. ###.. #.... #....',
  'γ': '..... ..... #...# #...# .#.#. .#.#. ..#.. ..#.. ..#..',
  'ε': '..... ..... .#### #.... .###. #.... .####',
  'θ': '.###. #...# #...# ##### #...# #...# .###.',
  'λ': '#.... .#... .#... ..#.. .#.#. #...# #...#',
  'μ': '..... ..... #...# #...# #...# ##..# #.##. #.... #....',
  'ρ': '..... ..... .###. #...# #...# ####. #.... #....',
  'σ': '..... ..... .#### #..#. #...# #...# .###.',
  'ω': '..... ..... .#.#. #...# #.#.# #.#.# .#.#.',
  'φ': '..#.. ..#.. .###. #.#.# #.#.# .###. ..#.. ..#..',
  'ℏ': '#.... ###.. #.... #.##. ##..# #...# #...#',
  '→': '..... ..#.. ...#. ##### ...#. ..#.. .....',
  '←': '..... ..#.. .#... ##### .#... ..#.. .....',
  '⇄': '...#. ##### ...#. .#... ##### .#... .....',
  '∞': '..... ..... .#.#. #.#.# #.#.# .#.#. .....',
  '≤': '...#. ..#.. .#... ..#.. ...#. ..... #####',
  '≥': '.#... ..#.. ...#. ..#.. .#... ..... #####',
  '≈': '..... .#... #.#.# ...#. .#... #.#.# ...#.',
  '≠': '..... ....# ##### ..#.. ##### #.... .....',
  '‹': '..... ...#. ..#.. .#... ..#.. ...#. .....',
  '›': '..... .#... ..#.. ...#. ..#.. .#... .....',
  '◂': '..... ...#. ..##. .###. ..##. ...#. .....',
  '▸': '..... .#... .##.. .###. .##.. .#... .....',
  '׳': '...#. ..#..',
  '״': '.#..# #..#.',

  /* Hebrew */
  'א': '#...# .#..# ..##. .##.. .#.#. #...# #...#',
  'ב': '####. ...#. ...#. ...#. ...#. ...#. #####',
  'ג': '.##.. ...#. ...#. ...#. ..##. .#.#. #..#.',
  'ד': '##### ...#. ...#. ...#. ...#. ...#. ...#.',
  'ה': '##### ....# ....# #...# #...# #...# #...#',
  'ו': '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  'ז': '####. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  'ח': '##### #...# #...# #...# #...# #...# #...#',
  'ט': '#..## #.#.# #...# #...# #...# #...# .###.',
  'י': '..##. ...#. ..#..',
  'ך': '##### ....# ....# ....# ....# ....# ....# ....# ....#',
  'כ': '####. ....# ....# ....# ....# ....# ####.',
  'ל': { start: -1, rows: '#.... #.... ##### ....# ....# ...#. ..#.. .#...' },
  'ם': '##### #...# #...# #...# #...# #...# #####',
  'מ': '#.##. ##..# #...# #...# #...# #...# #.###',
  'ן': '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  'נ': '..##. ...#. ...#. ...#. ...#. ...#. ####.',
  'ס': '##### #...# #...# #...# #...# #...# .###.',
  'ע': '#...# #...# .#..# ..#.# ...## ...#. ####.',
  'ף': '##### #...# ##..# ....# ....# ....# ....# ....# ....#',
  'פ': '##### #...# ##..# ....# ....# ....# #####',
  'ץ': '#...# .#..# ..##. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  'צ': '#...# .#..# ..##. ...#. ....# ....# #####',
  'ק': '##### ....# ....# #...# #..#. #.#.. #.... #.... #....',
  'ר': '####. ....# ....# ....# ....# ....# ....#',
  'ש': '#.#.# #.#.# #.#.# #.#.# #.#.# #...# .###.',
  'ת': '##### .#..# .#..# .#..# .#..# .#..# ##..#',
  '־': '..... #####'
};
/* Characters drawn the same as another one. */
const SAME = { '−': '-', '–': '-', '—': '-', 'ϑ': 'θ', 'ϕ': 'φ', 'Α': 'A', 'ℎ': 'h', '∙': '·', 'ⁿ': 'ₙ' };

function rowsOf(def) {
  const d = typeof def === 'string' ? { start: 0, rows: def } : def;
  return { start: d.start, rows: d.rows ? d.rows.split(' ') : [] };
}

function dotContour(col, row) {
  const l = col * P + (P - DOT) / 2, r = l + DOT;
  const t = (7 - row) * P - (P - DOT) / 2, b = t - DOT;
  /* clockwise with y pointing up */
  return [[l + CUT, t], [r - CUT, t], [r, t - CUT], [r, b + CUT], [r - CUT, b], [l + CUT, b], [l, b + CUT], [l, t - CUT]];
}

function buildGlyphs() {
  const chars = Object.keys(G).concat(Object.keys(SAME));
  const glyphs = [{ name: '.notdef', contours: [[[50, 0], [50, 700], [550, 700], [550, 0]], [[100, 50], [500, 50], [500, 650], [100, 650]]] }];
  const cmap = new Map();
  for (const ch of chars) {
    const def = G[ch] !== undefined ? G[ch] : G[SAME[ch]];
    const { start, rows } = rowsOf(def);
    const contours = [];
    rows.forEach((line, i) => {
      if (line.length !== 5) throw new Error(`glyph ${ch}: row "${line}" is not 5 dots wide`);
      [...line].forEach((c, col) => { if (c === '#') contours.push(dotContour(col, start + i)); });
    });
    cmap.set(ch.codePointAt(0), glyphs.length);
    glyphs.push({ name: ch, contours });
  }
  return { glyphs, cmap };
}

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
  get length() { return this.bytes.length; }
}
function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    sum = (sum + (((bytes[i] << 24) >>> 0) + ((bytes[i + 1] || 0) << 16) + ((bytes[i + 2] || 0) << 8) + (bytes[i + 3] || 0))) >>> 0;
  }
  return sum;
}

function glyfEntry(glyph) {
  const b = new Buf();
  if (!glyph.contours.length) return { bytes: [], bbox: null, points: 0 };
  const pts = glyph.contours.flat();
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  b.i16(glyph.contours.length).i16(bbox[0]).i16(bbox[1]).i16(bbox[2]).i16(bbox[3]);
  let end = -1;
  glyph.contours.forEach(c => { end += c.length; b.u16(end); });
  b.u16(0);                               // no instructions
  pts.forEach(() => b.u8(1));             // all points on the curve, coordinates as int16 deltas
  let x = 0, y = 0;
  pts.forEach(p => { b.i16(p[0] - x); x = p[0]; });
  pts.forEach(p => { b.i16(p[1] - y); y = p[1]; });
  b.pad4();
  return { bytes: b.bytes, bbox, points: pts.length };
}

function cmapTable(cmap) {
  const codes = [...cmap.keys()].sort((a, b) => a - b);
  const segs = [];
  for (const c of codes) {
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && cmap.get(c) === cmap.get(last.end) + 1) last.end = c;
    else segs.push({ start: c, end: c });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segs.length;
  const searchRange = 2 * 2 ** Math.floor(Math.log2(n));
  const sub = new Buf();
  sub.u16(4).u16(16 + n * 8).u16(0).u16(n * 2).u16(searchRange).u16(Math.log2(searchRange / 2)).u16(n * 2 - searchRange);
  segs.forEach(s => sub.u16(s.end));
  sub.u16(0);
  segs.forEach(s => sub.u16(s.start));
  segs.forEach(s => sub.u16(s.delta !== undefined ? s.delta : (cmap.get(s.start) - s.start + 65536) % 65536));
  segs.forEach(() => sub.u16(0));
  const t = new Buf();
  t.u16(0).u16(2);
  t.u16(0).u16(3).u32(20);
  t.u16(3).u16(1).u32(20);
  t.raw(sub.bytes);
  return t.bytes;
}

function nameTable() {
  const names = [[1, 'Noam Dots'], [2, 'Regular'], [3, 'Noam Dots Regular 1.0'], [4, 'Noam Dots'], [5, 'Version 1.0'], [6, 'NoamDots-Regular']];
  const strings = names.map(([, s]) => { const b = new Buf(); [...s].forEach(c => b.u16(c.charCodeAt(0))); return b.bytes; });
  const t = new Buf();
  t.u16(0).u16(names.length).u16(6 + names.length * 12);
  let off = 0;
  names.forEach(([id], i) => { t.u16(3).u16(1).u16(0x409).u16(id).u16(strings[i].length).u16(off); off += strings[i].length; });
  strings.forEach(s => t.raw(s));
  return t.bytes;
}

function build() {
  const { glyphs, cmap } = buildGlyphs();
  const entries = glyphs.map(glyfEntry);
  const glyf = [], loca = new Buf();
  entries.forEach(e => { loca.u32(glyf.length); glyf.push(...e.bytes); });
  loca.u32(glyf.length);
  const boxes = entries.filter(e => e.bbox).map(e => e.bbox);
  const fontBox = [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
  const maxPoints = Math.max(...entries.map(e => e.points));
  const maxContours = Math.max(...glyphs.map(g => g.contours.length));
  const ASC = 800, DESC = 250;

  const head = new Buf();
  head.u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0x0009).u16(1000)
    .i64(3880000000).i64(3880000000)
    .i16(fontBox[0]).i16(fontBox[1]).i16(fontBox[2]).i16(fontBox[3])
    .u16(0).u16(8).i16(2).i16(1).i16(0);

  const hhea = new Buf();
  hhea.u32(0x00010000).i16(ASC).i16(-DESC).i16(0).u16(ADVANCE).i16(0).i16(0).i16(fontBox[2]).i16(1).i16(0).i16(0)
    .i16(0).i16(0).i16(0).i16(0).i16(0).u16(glyphs.length);

  const maxp = new Buf();
  maxp.u32(0x00010000).u16(glyphs.length).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2)
    .u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  const codes = [...cmap.keys()];
  const os2 = new Buf();
  os2.u16(4).i16(ADVANCE).u16(400).u16(5).u16(0)
    .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(50).i16(300).i16(0)
    .raw([2, 0, 5, 9, 0, 0, 0, 0, 0, 0])
    .u32((1 << 0) | (1 << 1) | (1 << 7) | (1 << 11) | (1 << 31)).u32((1 << (38 - 32)) | (1 << (37 - 32))).u32(0).u32(0)
    .tag('NOAM').u16(0x40 | 0x80).u16(Math.min(...codes)).u16(Math.min(0xffff, Math.max(...codes)))
    .i16(ASC).i16(-DESC).i16(0).u16(ASC).u16(DESC)
    .u32((1 << 0) | (1 << 5)).u32(0)
    .i16(500).i16(700).u16(0).u16(32).u16(1);

  const hmtx = new Buf();
  entries.forEach(e => hmtx.u16(ADVANCE).i16(e.bbox ? e.bbox[0] : 0));

  const post = new Buf();
  post.u32(0x00030000).u32(0).i16(-100).i16(50).u32(1).u32(0).u32(0).u32(0).u32(0);

  const tables = {
    'OS/2': os2.bytes, cmap: cmapTable(cmap), glyf, head: head.bytes, hhea: hhea.bytes,
    hmtx: hmtx.bytes, loca: loca.bytes, maxp: maxp.bytes, name: nameTable(), post: post.bytes
  };
  const tags = Object.keys(tables).sort();
  const n = tags.length;
  const searchRange = 16 * 2 ** Math.floor(Math.log2(n));
  const out = new Buf();
  out.u32(0x00010000).u16(n).u16(searchRange).u16(Math.log2(searchRange / 16)).u16(n * 16 - searchRange);
  let offset = 12 + n * 16;
  const records = [];
  tags.forEach(tag => {
    const data = tables[tag];
    records.push({ tag, data, offset, sum: checksum(data) });
    offset += Math.ceil(data.length / 4) * 4;
  });
  records.forEach(r => out.tag(r.tag).u32(r.sum).u32(r.offset).u32(r.data.length));
  records.forEach(r => { out.raw(r.data); out.pad4(); });
  const bytes = Buffer.from(out.bytes);
  const headOffset = records.find(r => r.tag === 'head').offset;
  bytes.writeUInt32BE((0xb1b0afba - checksum([...bytes]) + 4294967296) % 4294967296, headOffset + 8);
  return { bytes, count: glyphs.length };
}

const { bytes, count } = build();
const file = path.join(__dirname, '..', 'fonts', 'noam-dots.ttf');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, bytes);
console.log(`wrote ${path.relative(process.cwd(), file)}: ${count} glyphs, ${bytes.length} bytes`);
