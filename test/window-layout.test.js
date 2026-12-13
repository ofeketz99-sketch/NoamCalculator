const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planWindow } = require('../window-layout');

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const minSize = [420, 480];
const before = { x: 600, y: 100, width: 716, height: 740 };
const content = { x: 608, y: 131, width: 700, height: 700 };
const plan = (layout, overrides = {}) => planWindow({ before, content, area, minSize, layout, ...overrides });
const base = { width: 700, height: 700, anchorX: 350, previousAnchorX: 350, preferredScale: 1 };

test('right-hand notebook grows the window without moving the calculator', () => {
  assert.deepEqual(plan({ ...base, width: 1200 }), { x: 600, y: 100, width: 1216, height: 740 });
});
test('left-hand panel grows left while keeping the calculator anchored', () => {
  assert.deepEqual(plan({ ...base, width: 1100, anchorX: 750 }), { x: 200, y: 100, width: 1116, height: 740 });
});
test('a smaller user-selected scale persists across a mode change', () => {
  const actual = plan({ ...base, width: 1200, preferredScale: 0.75 });
  assert.equal(actual.width, 916);
  assert.equal(actual.height, 565);
});
test('large content fits a secondary monitor with negative coordinates', () => {
  const small = { x: -1280, y: 40, width: 1280, height: 700 };
  const actual = plan({ ...base, width: 1700, height: 1000 }, { area: small });
  assert.ok(actual.x >= small.x && actual.x + actual.width <= small.x + small.width);
  assert.ok(actual.y >= small.y && actual.y + actual.height <= small.y + small.height);
  assert.ok(Math.abs((actual.width - 16) / 1700 - (actual.height - 40) / 1000) < 0.002);
});
test('closing a panel returns to the compact rectangle', () => {
  const expanded = { x: 200, y: 100, width: 1116, height: 740 };
  const actual = plan({ ...base, previousAnchorX: 750 }, { before: expanded, content: { ...content, width: 1100 } });
  assert.deepEqual(actual, before);
});
test('startup centers on the original window and stays inside the work area', () => {
  const actual = plan({ ...base, previousAnchorX: null, width: 1200 });
  assert.equal(actual.x, 350);
  assert.equal(actual.y, 100);
});


test('vertical expansion preserves the content anchor unless it reaches the work-area edge', () => {
  const actual = plan({ ...base, height: 900, anchorY: 18, previousAnchorY: 18 });
  assert.equal(actual.y, 100);
  assert.equal(actual.height, 940);
  const limited = plan({ ...base, height: 1000, anchorY: 18, previousAnchorY: 18 });
  assert.equal(limited.y, 0);
  assert.equal(limited.height, 1040);
});
