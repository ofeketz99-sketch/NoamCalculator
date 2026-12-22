const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planFrame, containFrame, pastEdge } = require('../window-layout');

const area = { w: 1920, h: 1040 };
const layout = { width: 700, height: 680 };

test('at start-up the desk stands a little above the middle of the display', () => {
  const f = planFrame({ frame: null, area, layout });
  assert.equal(f.x, 610);
  assert.equal(f.y, Math.round((1040 - 680) * .42));
  assert.deepEqual([f.w, f.h, f.s], [700, 680, 1]);
});
test('a unit docking on the right keeps the right edge and grows to the left', () => {
  const frame = { x: 900, y: 100, w: 700, h: 680 };
  const f = planFrame({ frame, area, layout: { width: 1500, height: 680 }, keep: 'right' });
  assert.equal(f.x + f.w, 1600);
  assert.equal(f.y, 100);
});
test('the scientific unit keeps the left edge and grows to the right', () => {
  const frame = { x: 300, y: 100, w: 700, h: 680 };
  const f = planFrame({ frame, area, layout: { width: 1100, height: 680 }, keep: 'left' });
  assert.equal(f.x, 300);
  assert.equal(f.w, 1100);
});
test('a kept edge gives way at the edge of the display', () => {
  const frame = { x: 100, y: 100, w: 700, h: 680 };
  const f = planFrame({ frame, area, layout: { width: 1500, height: 680 }, keep: 'right' });
  assert.equal(f.x, 0);
  const low = planFrame({ frame: { x: 0, y: 600, w: 700, h: 400 }, area, layout: { width: 700, height: 680 }, keep: 'left' });
  assert.equal(low.y + low.h, 1040, 'growing down past the bottom moves the desk up');
});
test('too big for the display: everything is scaled down to fit', () => {
  const f = planFrame({ frame: null, area: { w: 1280, h: 700 }, layout: { width: 2400, height: 700 } });
  assert.equal(f.w, 1280);
  assert.ok(Math.abs(f.s - 1280 / 2400) < 1e-9);
  assert.ok(f.h <= 700);
});
test('a smaller size chosen by the user is kept', () => {
  const f = planFrame({ frame: null, area, layout, preferredScale: .75 });
  assert.equal(f.s, .75);
  assert.equal(f.w, 525);
});
test('a desk moved past the edge is kept on the display', () => {
  assert.deepEqual(containFrame({ x: -50, y: 900, w: 700, h: 680 }, area), { x: 0, y: 360, w: 700, h: 680 });
});
test('a desk pushed up by something growing goes back down to where it was left', () => {
  const home = { y: 300 };
  const grown = planFrame({ frame: { x: 100, y: 300, w: 700, h: 500 }, area, layout: { width: 700, height: 900 }, keep: 'left', home });
  assert.equal(grown.y + grown.h, area.h, 'growing past the bottom pushes it up');
  const back = planFrame({ frame: grown, area, layout: { width: 700, height: 500 }, keep: 'left', home });
  assert.equal(back.y, 300, 'with room again, it returns to its place');
});
test('the desk goes to the next display only once the pointer is past the edge', () => {
  const sheet = { x: 1920, y: -708, width: 1080, height: 1872 };
  assert.equal(pastEdge({ x: 1920, y: 0 }, sheet), false);
  assert.equal(pastEdge({ x: 1919, y: 0 }, sheet), true);
  assert.equal(pastEdge({ x: 1900, y: 0 }, sheet, 24), false, 'resting on the edge does not count');
  assert.equal(pastEdge({ x: 1890, y: 0 }, sheet, 24), true);
  assert.equal(pastEdge({ x: 3000, y: 0 }, sheet), true);
  assert.equal(pastEdge({ x: 0, y: 0 }, null), false);
});
