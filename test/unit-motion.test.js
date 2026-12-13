const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const source = app.slice(app.indexOf('  // Slide in from the OUTSIDE edge'), app.indexOf('  // One native bounds change'));
// Exercise the renderer's production animation with a minimal Web Animations stub.
function setup(source) {
  let captured, x = 0;
  const motions = new Map(), calm = { matches: false };
  const getComputedStyle = () => ({ transform: 'matrix(1,0,0,1,' + x + ',0)' });
  class Matrix { constructor(s) { this.m41 = Number(s.split(',')[4]); } }
  const move = new Function('motions', 'calm', 'getComputedStyle', 'DOMMatrixReadOnly',
    source + 'return moveUnit;')(motions, calm, getComputedStyle, Matrix);
  const el = { offsetWidth: 400, animate(frames, options) {
    captured = { frames, options };
    return { cancel() {}, finished: new Promise(() => {}) };
  } };
  return { move, el, calm, current: v => { x = v; }, frames: () => captured.frames };
}

test('scientific module slides from left, makes contact and rebounds', () => {
  const s = setup(source); s.move(s.el, 'left', true);
  assert.deepEqual(s.frames().map(f => f.transform), ['translate3d(-448px,0,0)', 'translate3d(16px,0,0)', 'translate3d(-5px,0,0)', 'translate3d(0px,0,0)']);
});
test('notebook slides from right, makes contact and rebounds', () => {
  const s = setup(source); s.move(s.el, 'right', true);
  assert.deepEqual(s.frames().map(f => f.transform), ['translate3d(448px,0,0)', 'translate3d(-28px,0,0)', 'translate3d(5px,0,0)', 'translate3d(0px,0,0)']);
});
test('reversing an active slide continues from its current transform', () => {
  const s = setup(source); s.move(s.el, 'right', true); s.current(125); s.move(s.el, 'right', false);
  assert.equal(s.frames()[0].transform, 'matrix(1,0,0,1,125,0)');
  assert.equal(s.frames()[1].transform, 'translate3d(448px,0,0)');
});
test('reduced motion immediately enables the opened unit', () => {
  const s = setup(source); s.calm.matches = true; let done = false;
  s.move(s.el, 'right', true, () => { done = true; });
  assert.equal(done, true); assert.equal(s.el.inert, false);
});
