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
    offsetWidth: w, offsetHeight: h, hidden, inert: false, style: {},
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
        for (const k of ['sci', 'machine', 'notes', 'book']) if (api.poses.has(k)) { shot[k] = screenX(k); shot[k + 'Y'] = api.poses.get(k).y; shot[k + 'O'] = api.poses.get(k).o ?? 1; }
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

test('an opening unit comes in at the edge of the desk and pushes the desk wider', () => {
  for (const key of ['book', 'sci', 'notes']) {
    const s = setup(), w0 = s.frame.w, x0 = s.frame.x;
    const width = s.unitOf(key).el.offsetWidth;
    s.open(key);
    const frames = s.run();
    // Where it would strike its neighbour it is still almost all past the edge, so it strikes at once.
    const f0 = frames[0], inView = key === 'sci' ? f0[key] + width - f0.x : f0.right - f0[key];
    assert.ok(inView < width * .35, `${key}: ${inView.toFixed(0)}px in view at the start`);
    assert.ok(s.frame.w > w0, `${key}: the desk grew`);
    assert.ok(Math.abs(s.frame.x - x0) > 1 || key === 'sci', `${key}: and was pushed`);
    assert.equal(Math.round(s.frame.w), s.layout().w, `${key}: to exactly what everything needs`);
  }
});

test('a unit is solid all the way: the edge of the desk hides it, not a fade', () => {
  for (const key of ['book', 'sci', 'notes']) {
    const s = setup(); s.open(key);
    const frames = s.run();
    assert.ok(frames.every(f => f[key + 'O'] === 1), `${key}: never faded`);
    assert.equal(s.unitOf(key).el.style.opacity, '');
    s.close(key);
    assert.ok(s.run().every(f => f[key + 'O'] === undefined || f[key + 'O'] === 1), `${key}: not faded on the way out either`);
  }
});

test('the struck calculator is shoved away, runs on a little past its place and springs back', () => {
  const s = setup(); s.open('book');
  const frames = s.run(), push = frames.filter(f => f.phase !== 'slide');
  const xs = push.map(f => f.machine), end = xs.at(-1), start = xs[0];
  const far = Math.min(...xs);
  assert.ok(start - end > 500, 'pushed left a long way');
  const overshoot = (end - far) / (start - end);
  assert.ok(overshoot > .01 && overshoot < .09, `runs on ${(overshoot * 100).toFixed(1)}% past its place`);
  // first only away, then only back (to a tenth of a pixel: the spring's last ripple is smaller)
  const turn = xs.indexOf(far);
  assert.ok(xs.slice(0, turn).every((x, i) => i === 0 || x <= xs[i - 1] + .1));
  assert.ok(xs.slice(turn).every((x, i, a) => i === 0 || x >= a[i - 1] - .1));
});

test('nothing jumps, and nothing speeds up after the blow', () => {
  for (const key of ['book', 'notes', 'sci']) {
    const s = setup(); s.open(key);
    const frames = s.run();
    for (const k of ['machine', key, 'x', 'w']) {
      const d = steps(frames, k).map(Math.abs);
      assert.ok(Math.max(...d) < 70, `${key}/${k}: largest step ${Math.max(...d).toFixed(1)}px`);
    }
    // The blow is the fastest moment: from then on the unit only slows down (give or take the spring).
    const v = steps(frames, key).map(Math.abs), peak = v.indexOf(Math.max(...v));
    assert.ok(peak <= 3, `${key}: fastest at frame ${peak}`);
    assert.ok(v[0] > .5, `${key}: moving from the first frame`);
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

test('closing slides the unit off past the edge of the desk, and only then the desk draws in', () => {
  const s = setup(); s.open('book'); s.run();
  const w1 = s.frame.w;
  s.close('book');
  const frames = s.run();
  assert.ok(frames.every(f => f.phase !== 'slide'));
  const drawn = frames.filter(f => f.w < w1 - 5 && f.book !== undefined);
  assert.ok(drawn.length > 3, 'the desk draws in while the unit is still being taken off');
  assert.ok(drawn.every(f => f.book >= f.right - .5), 'by then the unit is past the edge');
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

test('a unit going between two others rises in from the front of the desk, and drops out the same way', () => {
  const s = setup(); s.open('book'); s.run();
  const h0 = s.frame.h;
  s.open('notes');
  const frames = s.run(), ys = frames.map(f => f.notesY);
  assert.ok(ys[0] >= h0, 'starts below the front edge of the desk');
  assert.ok(ys.slice(1).some((y, i) => y < ys[i]), 'and comes up');
  assert.ok(frames.every(f => Math.abs(f.notes - f.machine - (frames[0].notes - frames[0].machine)) < .5), 'in its own column, beside the calculator');
  assert.ok(Math.abs(ys.at(-1) - s.layout().pos.notes.y * s.frame.s) < 1, 'and ends in its place');
  const h = s.frame.h;
  s.close('notes');
  const out = s.run().filter(f => f.notesY !== undefined);
  assert.ok(out.at(-1).notesY > h, 'it drops out past the front edge');
  assert.equal(s.el.notes.hidden, true);
});

test('at the edge of the display, where nothing can be pushed, the unit glides in through the opening edge', () => {
  const s = setup({ sheet: { w: 1600, h: 900 }, at: { x: 0, y: 40 } });
  const right0 = s.frame.x + s.frame.w;
  s.open('notes');
  const frames = s.run();
  assert.ok(frames[0].notes >= right0, 'starts past the edge of the desk');
  assert.ok(frames.at(-1).notes < right0, 'and comes onto it');
  assert.ok(Math.max(...steps(frames, 'notes').map(Math.abs)) < 70);
});
