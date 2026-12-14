const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const from = app.indexOf('  /* ---------- desk layout');
const to = app.indexOf("  window.addEventListener('resize'");
assert.ok(from > 0 && to > from, 'the desk layout block is where the test expects it');
const source = app.slice(from, to);

/* The docking code from app.js, run against a fake window that resizes one frame
   after it is asked to (as a native window does) and a clock stepped by hand. */
function setup({ calm = false, native = true } = {}) {
  let now = 1000, frame = null;
  const el = (w, h, hidden = true) => ({
    offsetWidth: w, offsetHeight: h, hidden, inert: false, style: {},
    contains: () => false, querySelector: () => ({ offsetHeight: 180 }), animate: () => ({ cancel() {} })
  });
  const machine = el(612, 600, false), sci = el(376, 500), notebookEl = el(500, 500), formulaBook = el(760, 500), deskEl = el(0, 0, false);
  const byId = { 'sci-module': sci, desk: deskEl };
  const ui = { sci: false, notes: false, book: false };
  const win = {
    innerWidth: 0, innerHeight: 0, left: 600, pending: null, from: null, to: null, keep: 'left',
    steps: [], plans: [],
    matchMedia: () => ({ matches: calm })
  };
  if (native) win.desktop = {
    planWindow(l) {
      win.plans.push(l);
      win.from = { width: win.innerWidth, height: win.innerHeight };
      win.to = { width: Math.round(l.width), height: Math.round(l.height) };
      win.keep = l.keep;
      return { from: win.from, to: win.to, dx: l.keep === 'right' ? win.from.width - win.to.width : 0 };
    },
    stepWindow(e) {
      win.steps.push({ e, at: now });
      win.pending = { width: Math.round(win.from.width + (win.to.width - win.from.width) * e), height: Math.round(win.from.height + (win.to.height - win.from.height) * e) };
    },
    fitWindow() {}
  };
  const resize = size => {
    // keep: 'right' grows to the left, so the window's left edge moves on screen.
    if (win.keep === 'right') win.left -= size.width - win.innerWidth;
    win.innerWidth = size.width; win.innerHeight = size.height;
  };
  const notebook = { setOpen(on) { notebookEl.hidden = !on; }, isOpen: () => !notebookEl.hidden, isEditing: () => false, resize() {} };
  const names = ['$', 'window', 'machine', 'panel', 'notebookEl', 'formulaBook', 'stage', 'ui', 'editor', 'renderDigits',
    'screen', 'tapeButton', 'notebook', 'document', 'performance', 'requestAnimationFrame'];
  const api = new Function(...names, source + `
    return { startMotion, settle, layout, poses, shakes, unitOf, get motion() { return motion; }, get deskX() { return deskX; } };`)(
    id => byId[id], win, machine, { hidden: true, offsetHeight: 0 }, notebookEl, formulaBook,
    { style: { setProperty() {} } }, ui, { readout: () => '' }, () => {},
    { animate() {} }, { animate() {} }, notebook,
    { querySelectorAll: () => [] }, { now: () => now }, cb => { frame = cb; return 1; });

  // Start-up: the window fits the calculator alone.
  const lay = api.layout();
  win.innerWidth = lay.w; win.innerHeight = lay.h;
  api.settle();

  const screenX = key => win.left + api.poses.get(key).x;
  // Inherits from api, so its getters (motion, deskX) read the live values.
  return Object.assign(Object.create(api), {
    win, ui, el: { machine, sci, notes: notebookEl, book: formulaBook }, screenX,
    // Runs frames until the motion is over; returns what every frame showed.
    run(max = 400) {
      const frames = [];
      for (let i = 0; i < max && frame; i++) {
        now += 16;
        if (win.pending) { resize(win.pending); win.pending = null; }
        const cb = frame; frame = null; cb(now);
        const shot = { at: now, phase: api.motion?.phase ?? 'done', width: win.innerWidth, left: win.left };
        for (const k of ['sci', 'machine', 'notes', 'book']) if (api.poses.has(k)) shot[k] = screenX(k);
        frames.push(shot);
        if (!api.motion && !frame) break;
      }
      return frames;
    },
    frames(n) {
      const frames = [];
      for (let i = 0; i < n && frame; i++) {
        now += 16;
        if (win.pending) { resize(win.pending); win.pending = null; }
        const cb = frame; frame = null; cb(now);
        frames.push({ phase: api.motion?.phase ?? 'done' });
      }
      return frames;
    },
    open(key) { ui[key] = true; api.unitOf(key).el.hidden = false; api.startMotion({ key, opening: true }); },
    close(key) { ui[key] = false; api.startMotion({ key, opening: false }); }
  });
}

const steps = (frames, key) => frames.slice(1).map((f, i) => (f[key] ?? 0) - (frames[i][key] ?? 0)).filter((_, i) => frames[i][key] !== undefined && frames[i + 1][key] !== undefined);

test('an opening unit slides in with the window still, then pushes the window wider', () => {
  for (const key of ['book', 'sci']) {
    const s = setup(), w0 = s.win.innerWidth, machine0 = s.screenX('machine');
    s.open(key);
    const frames = s.run();
    const slide = frames.filter(f => f.phase === 'slide');
    assert.ok(slide.length >= 2, `${key}: there is a slide before the push`);
    for (const f of slide) {
      assert.equal(f.width, w0, `${key}: the window keeps its size while the unit slides in`);
      assert.equal(f.machine, machine0, `${key}: nothing else moves before the blow`);
    }
    const firstStep = s.win.steps[0].at;
    assert.ok(firstStep > slide.at(-1).at - 16, `${key}: the window is only stepped after the impact`);
    assert.ok(s.shakes.length > 0 || frames.some(f => f.phase === 'push'), `${key}: the impact happened`);
    assert.ok(s.win.innerWidth > w0, `${key}: the window grew`);
    assert.equal(s.win.steps.at(-1).e, 1, `${key}: the last step is the planned size`);
    assert.deepEqual(s.win.plans[0].keep, key === 'book' ? 'right' : 'left');
  }
});

test('the push moves the calculator away from the unit, never back', () => {
  const right = setup(); right.open('book');
  const r = steps(right.run(), 'machine');
  assert.ok(r.every(d => d <= 0.01), 'pushed left by a unit coming from the right');
  assert.ok(r.some(d => d < -1));
  const left = setup(); left.open('sci');
  const l = steps(left.run(), 'machine');
  assert.ok(l.every(d => d >= -0.01), 'pushed right by a unit coming from the left');
  assert.ok(l.some(d => d > 1));
});

test('nothing jumps: every unit moves less than its own speed allows between frames', () => {
  for (const key of ['book', 'notes', 'sci']) {
    const s = setup(); s.open(key);
    const frames = s.run();
    for (const k of ['machine', key]) {
      const d = steps(frames, k).map(Math.abs);
      assert.ok(Math.max(...d) < 90, `${key}/${k}: largest step ${Math.max(...d).toFixed(1)}px`);
    }
    // The unit arrives at least as fast as the push it starts, so it does not speed up after contact.
    const v = steps(frames, key).map(Math.abs), contact = frames.findIndex(f => f.phase !== 'slide');
    const into = v[contact - 2], after = Math.max(...v.slice(contact));
    assert.ok(into >= after, `${key}: arrives at ${into.toFixed(1)}px/frame, pushes at up to ${after.toFixed(1)}`);
    // No standstill at the blow: the frame after contact already moves.
    assert.ok(v[contact] > 0.5 || v[contact + 1] > 0.5, `${key}: moving on right after the blow`);
  }
});

test('the opened unit ends against the window edge it came from, with the desk margin', () => {
  const s = setup(); const right0 = s.win.left + s.win.innerWidth;
  s.open('book');
  s.run();
  assert.equal(s.win.left + s.win.innerWidth, right0, 'the right edge of the window stays where it was');
  const book = s.poses.get('book');
  assert.equal(Math.round(book.x + s.el.book.offsetWidth * book.s), s.win.innerWidth - 40);
});

test('the desk stays still on screen while the window grows to the left', () => {
  const s = setup(); const deskScreen0 = s.win.left + s.deskX;
  s.open('book');
  s.run();
  assert.ok(Math.abs(s.win.left + s.deskX - deskScreen0) <= 1);
});

test('closing pulls the unit out and the window shrinks after it, without a slide', () => {
  const s = setup(); s.open('book'); s.run();
  const w1 = s.win.innerWidth;
  s.close('book');
  const frames = s.run();
  assert.ok(frames.every(f => f.phase !== 'slide'));
  assert.ok(s.win.innerWidth < w1);
  assert.equal(s.el.book.hidden, true);
  assert.equal(s.el.book.inert, true);
  assert.equal(s.poses.has('book'), false);
});

test('a reversal in mid-slide starts from where the unit is', () => {
  const s = setup(); s.open('book');
  s.frames(3);
  const mid = s.poses.get('book').x;
  s.close('book');
  s.frames(1);
  assert.ok(Math.abs(s.poses.get('book').x - mid) < 40, 'no jump back to the edge');
  s.run();
  assert.equal(s.el.book.hidden, true);
});

test('reduced motion: the window takes its new size at once and nothing animates', () => {
  const s = setup({ calm: true }); s.open('notes');
  assert.equal(s.motion, null);
  assert.deepEqual(s.win.steps.map(x => x.e), [1]);
  assert.equal(s.el.notes.inert, false);
});

test('without a native window (a browser) the units still dock inside the page', () => {
  const s = setup({ native: false }); s.open('book');
  const frames = s.run();
  assert.ok(frames.some(f => f.phase === 'slide'));
  assert.equal(s.motion, null);
  assert.ok(s.poses.has('book'));
});
