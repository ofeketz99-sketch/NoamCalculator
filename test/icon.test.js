const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name));
test('vector master and 512px lossless PNG are independent assets', () => {
  const svg = read('icon.svg').toString();
  assert.match(svg, /<path /);
  assert.doesNotMatch(svg, /<image /);
  const png = read('icon.png');
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
});
test('Windows ICO contains valid PNG entries for all standard sizes', () => {
  const ico = read('icon.ico');
  assert.equal(ico.readUInt16LE(2), 1);
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  assert.equal(ico.readUInt16LE(4), sizes.length);
  sizes.forEach((size, i) => {
    const p = 6 + 16*i;
    const bytes = ico.readUInt32LE(p+8), offset = ico.readUInt32LE(p+12);
    assert.equal(ico[p] || 256, size);
    assert.ok(offset + bytes <= ico.length);
    assert.equal(ico.readUInt32BE(offset+16), size);
    assert.equal(ico.readUInt32BE(offset+20), size);
  });
});
