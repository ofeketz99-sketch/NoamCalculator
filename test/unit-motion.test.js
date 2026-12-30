const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NoamLayout = require('../window-layout');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const from = app.indexOf('  /* ---------- desk layout');
const to = app.indexOf("  window.addEventListener('resize'");
assert.ok(from > 0 && to > from, 'the desk layout block is where the test expects it');
const source = app.slice(from, to);

/* The docking code from app.js, run with fake elements on a sheet of a given size
   and a clock stepped by hand, one 60 Hz frame at a time. */
function setup({ calm = false, sheet = { w: 3000, h: 1400 }, at = null } = {}) {
  let now = 1000, frame = null;
  const el = (w, h, hidden = true) => ({
    add: { w: 0, h: 0 }, hidden, inert: false,
    get offsetWidth() { return w + this.add.w; }, get offsetHeight() { return h + this.add.h; },
    get style() { const add = this.add; return this.css ||= { setProperty(k, v) { if (k === '--add-w') add.w = parseFloat(v); if (k === '--add-h') add.h = parseFloat(v); } }; },
    contains: () => false, querySelector: () => ({ offsetHeight: 180 }), animate: () => ({ cancel() {} })
  });
  const machine = el(612, 600, false), sci = el(376, 500), notebookEl = el(500, 500), formulaBook = el(760, 500);
  const deskEl = el(0, 0, false), deskTex = el(0, 0, false);
  const byId = { 'sci-module': sci, desk: deskEl, 'desk-tex': deskTex };
  const ui = { sci: false, notes: false, book: false, sound: false, deskAt: at, texAt: null };
  const win = { innerWidth: sheet.w, innerHeight: sheet.h, matchMedia: () => ({ matches: calm }), NoamLayout };
  const notebook = { setOpen(on) { notebookEl.hidden = !on; }, isOpen: () => !notebookEl.hidden, isEditing: () => false, resize() {} };
  const names = ['$', 'window', 'machine', 'panel', 'notebookEl', 'formulaBook', 'stage', 'ui', 'editor', 'renderDigits',
    'screen', 'tapeButton', 'notebook', 'document', 'performance', 'requestAnimationFrame'];
  const api = new Function(...names, source + `
    return { startMotion, settle, placeDesk, layout, poses, shakes, unitOf,
      get motion() { return motion; }, get frame() { return frame; }, get tex() { return tex; }, get texTile() { return texTile; } };`)(
    id => byId[id], win, machine, { hidden: true, offsetHeight: 0 }, notebookEl, formulaBook,
    { style: { setProperty() {} } }, ui, { readout: () => '' }, () => {},
    { animate() {} }, { animate() {} }, notebook,
    { querySelectorAll: () => [] }, { now: () => now }, cb => { frame = cb; return 1; });
  api.placeDesk();

  const screenX = key => api.frame.x + api.poses.get(key).x;
  // Inherits from api, so its getters read the live values.
  return Object.assign(Object.create(api), {
    win, ui, el: { machine, sci, notes: notebookEl, book: formulaBook, desk: deskEl, tex: deskTex }, screenX,
    // Runs frames until the motion is over; returns what every frame showed.
    run(max = 400) {
      const frames = [];
      for (let i = 0; i < max && frame; i++) {
        now += 16;
        const cb = frame; frame = null; cb(now);
        const f = api.frame;
        const shot = { at: now, phase: api.motion?.phase ?? 'done', x: f.x, w: f.w, right: f.x + f.w };
        for (const k of ['sci', 'machine', 'notes', 'book']) if (api.poses.has(k)) { shot[k] = screenX(k); shot[k + 'O'] = api.poses.get(k).o ?? 1; }
        frames.push(shot);
        if (!api.motion && !frame) break;
      }
      return frames;
    },
    frames(n) {
      for (let i = 0; i < n && frame; i++) { now += 16; const cb = frame; frame = null; cb(now); }
    },
    open(key) { ui[key] = true; api.unitOf(key).el.hidden = false; api.startMotion({ key, opening: true }); },
    close(key) { ui[key] = false; api.startMotion({ key, opening: false }); }
  });
}

const steps = (frames, key) => frames.slice(1).map((f, i) => f[key] - frames[i][key]).filter(d => Number.isFinite(d));

test('an opening unit slides in onto a desk that keeps its size, then pushes the desk wider', () => {
  for (const key of ['book', 'sci', 'notes']) {
    const s = setup(), w0 = s.frame.w, x0 = s.frame.x, machine0 = s.screenX('machine');
    s.open(key);
    const frames = s.run();
    const slide = frames.filter(f => f.phase === 'slide');
    assert.ok(slide.length >= 6, `${key}: a slide of ${slide.length} frames before the push`);
    for (const f of slide) {
      assert.equal(f.w, w0, `${key}: the desk keeps its size while the unit slides in`);
      assert.equal(f.x, x0);
      assert.equal(f.machine, machine0, `${key}: nothing else moves before the blow`);
    }
    assert.ok(s.frame.w > w0, `${key}: the desk grew`);
    assert.equal(Math.round(s.frame.w), s.layout().w, `${key}: to exactly what everything needs`);
  }
});

test('the unit comes in from off the desk, out of nothing, and is solid by the time it strikes', () => {
  const s = setup(); const right0 = s.frame.x + s.frame.w;
  s.open('book');
  const frames = s.run();
  assert.ok(frames[0].book > right0, 'starts beyond the right edge of the desk');
  assert.ok(frames[0].bookO < .5, 'faded in, not popped in');
  const slide = frames.filter(f => f.phase === 'slide');
  assert.equal(slide.at(-1).bookO, 1);
  assert.equal(s.el.book.style.opacity, '');
});

test('the struck calculator is shoved away, runs on a little past its place and springs back', () => {
  const s = setup(); s.open('book');
  const frames = s.run(), push = frames.filter(f => f.phase !== 'slide');
  const xs = push.map(f => f.machine), end = xs.at(-1), start = xs[0];
  const far = Math.min(...xs);
  assert.ok(start - end > 500, 'pushed left a long way');
  const overshoot = (end - far) / (start - end);
  assert.ok(overshoot > .01 && overshoot < .09, `runs on ${(overshoot * 100).toFixed(1)}% past its place`);
  // first only away, then only back
  const turn = xs.indexOf(far);
  assert.ok(xs.slice(0, turn).every((x, i) => i === 0 || x <= xs[i - 1] + .01));
  assert.ok(xs.slice(turn).every((x, i, a) => i === 0 || x >= a[i - 1] - .01));
});

test('nothing jumps, and the unit does not speed up after the blow', () => {
  for (const key of ['book', 'notes', 'sci']) {
    const s = setup(); s.open(key);
    const frames = s.run();
    for (const k of ['machine', key, 'x', 'w']) {
      const d = steps(frames, k).map(Math.abs);
      assert.ok(Math.max(...d) < 70, `${key}/${k}: largest step ${Math.max(...d).toFixed(1)}px`);
    }
    const v = steps(frames, key).map(Math.abs), contact = frames.findIndex(f => f.phase !== 'slide');
    const into = v[contact - 2], after = Math.max(...v.slice(contact));
    assert.ok(into >= after, `${key}: arrives at ${into.toFixed(1)}px/frame, pushes at up to ${after.toFixed(1)}`);
    assert.ok(v[contact] > .5, `${key}: still moving right after the blow`);
  }
});

test('a unit docking on the right keeps the right edge of the desk; the scientific unit keeps the left', () => {
  const r = setup(); const right0 = r.frame.x + r.frame.w;
  r.open('book'); r.run();
  assert.ok(Math.abs(r.frame.x + r.frame.w - right0) < .01);
  const l = setup(); const left0 = l.frame.x;
  l.open('sci'); l.run();
  assert.ok(Math.abs(l.frame.x - left0) < .01);
});

test('the grain of the desk stays still on screen while its edges move', () => {
  const s = setup();
  const grain = () => {
    const x = Number(s.el.tex.style.transform.match(/translate3d\((-?[\d.]+)px/)[1]);
    return ((s.frame.x + x) % s.texTile + s.texTile) % s.texTile;
  };
  const g0 = grain();
  s.open('book');
  for (let i = 0; i < 40; i++) {
    s.frames(1);
    const d = Math.abs(grain() - g0);
    assert.ok(d < .02 || Math.abs(d - s.texTile) < .02, 'grain moved by ' + d);
  }
});

test('the desk never leaves the sheet: a desk at the edge grows the other way', () => {
  const s = setup({ sheet: { w: 1600, h: 900 }, at: { x: 0, y: 40 } });
  s.open('book');
  const frames = s.run();
  assert.equal(s.frame.x, 0);
  assert.ok(s.frame.x + s.frame.w <= 1600);
  assert.ok(frames.every(f => f.x > -60), 'at most a small spring past the edge');
});

test('closing pulls the unit off and the desk draws in after it, without a slide', () => {
  const s = setup(); s.open('book'); s.run();
  const w1 = s.frame.w;
  s.close('book');
  const frames = s.run();
  assert.ok(frames.every(f => f.phase !== 'slide'));
  assert.ok(frames.at(-2).bookO < .2, 'it fades as it leaves the desk');
  assert.ok(s.frame.w < w1);
  assert.equal(s.el.book.hidden, true);
  assert.equal(s.el.book.inert, true);
  assert.equal(s.poses.has('book'), false);
});

test('a reversal in mid-slide starts from where the unit is', () => {
  const s = setup(); s.open('book');
  s.frames(5);
  const mid = s.poses.get('book').x;
  s.close('book');
  s.frames(1);
  assert.ok(Math.abs(s.poses.get('book').x - mid) < 40, 'no jump back to the edge');
  s.run();
  assert.equal(s.el.book.hidden, true);
});

test('reduced motion: the desk takes its new size at once and nothing animates', () => {
  const s = setup({ calm: true }); s.open('notes');
  assert.equal(s.motion, null);
  assert.equal(Math.round(s.frame.w), s.layout().w);
  assert.equal(s.el.notes.inert, false);
});

test('closing: what stays on the desk stays where it is on screen', () => {
  for (const key of ['book', 'notes', 'sci']) {
    const s = setup(); s.open(key); s.run();
    const machineAt = s.screenX('machine');
    s.close(key);
    const frames = s.run();
    assert.ok(frames.every(f => Math.abs(f.machine - machineAt) < 1), `${key}: the calculator does not move`);
  }
  const s = setup(); s.open('notes'); s.run(); s.open('book'); s.run();
  const notesAt = s.screenX('notes');
  s.close('book'); s.run();
  assert.ok(Math.abs(s.screenX('notes') - notesAt) < 1, 'the notebook beside it stays too');
});

test('upright: the scientific unit slides in from below, stands under the calculator, and leaves downwards', () => {
  const s = setup(); s.ui.tall = true; s.settle();
  const w0 = s.frame.w, h0 = s.frame.h;
  s.open('sci');
  s.frames(1);
  assert.ok(s.poses.get('sci').y > h0, 'comes in from beyond the bottom edge');
  s.run();
  assert.equal(s.poses.get('sci').x, s.poses.get('machine').x);
  assert.ok(s.poses.get('sci').y >= s.poses.get('machine').y + s.el.machine.offsetHeight * s.frame.s);
  assert.equal(s.frame.w, w0, 'the desk grows down, not sideways');
  assert.ok(s.frame.h > h0);
  s.open('book'); s.run();
  assert.ok(s.poses.get('book').x > s.poses.get('machine').x + s.el.machine.offsetWidth);
  s.close('book'); s.run();
  const at = s.screenX('machine');
  s.close('sci'); s.run();
  assert.equal(s.el.sci.hidden, true);
  assert.equal(Math.round(s.frame.h), Math.round(h0));
  assert.ok(Math.abs(s.screenX('machine') - at) < 1);
});

test('square: two units beside the calculator make two rows whose outer edges are in line', () => {
  const box = (s, key) => { const p = s.poses.get(key), e = s.el[key]; return { l: p.x, t: p.y, r: p.x + e.offsetWidth * p.s, b: p.y + e.offsetHeight * p.s }; };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1.5, `${what}: ${a} / ${b}`);
  for (const open of [['sci', 'notes', 'book'], ['sci', 'notes'], ['sci', 'book'], ['notes', 'book'], ['book', 'notes', 'sci']]) {
    const s = setup({ sheet: { w: 3000, h: 2000 } }); s.ui.square = true; s.settle();
    for (const key of open) { s.open(key); s.run(); }
    const all = ['machine', ...open].map(k => [k, box(s, k)]), what = open.join('+');
    for (const [k, b] of all) for (const [k2, b2] of all) if (k < k2) assert.ok(b.r <= b2.l || b2.r <= b.l || b.b <= b2.t || b2.b <= b.t, `${what}: ${k} and ${k2} apart`);
    const right = Math.max(...all.map(([, b]) => b.r));
    near(right, s.frame.w - 40, what + ' right edge');
    assert.ok(s.frame.w / s.frame.h < 1.3 && s.frame.w / s.frame.h > .75, `${what}: ${(s.frame.w / s.frame.h).toFixed(2)} is about square`);
    if (open.includes('notes')) assert.equal(s.el.notes.offsetWidth, 500, 'the page keeps its width');
    for (const key of [...open]) { s.close(key); s.run(); assert.equal(s.el[key].hidden, true); }
    assert.equal(Math.round(s.frame.w), 692);
  }
});

test('square, then flat again: every unit is back to its own size', () => {
  const s = setup(); s.ui.square = true; for (const k of ['sci', 'notes', 'book']) { s.open(k); s.run(); }
  s.ui.square = false; s.startMotion(); s.run();
  for (const k of ['sci', 'notes', 'book']) assert.deepEqual(s.el[k].add, { w: 0, h: 0 });
});
