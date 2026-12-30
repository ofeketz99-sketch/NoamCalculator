const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine, Editor, unitPending } = require('../engine');
const { FORMULAS, fillLine, takes, sameQuantity } = require('../formulas');
const U = require('../units');
const M = require('../mathtext');

const calc = (text, before = []) => {
  const ed = new Editor(new Engine());
  for (const line of before) { ed.setText(line); ed.equals(); assert.equal(ed.error, '', line); ed.clearAll(); }
  ed.setText(text); ed.equals();
  return ed.error ? 'error: ' + ed.error : ed.result.text;
};
const type = keys => {
  const ed = new Editor(new Engine());
  for (const c of keys) {
    if (c === ' ') ed.space(); else if (c === '/') ed.slash(); else if (c === '<') ed.backspace(); else if (c === '=') ed.equals();
    else ed.insert(c, /[\d.]/.test(c) ? 'digit' : '+−×÷^→'.includes(c) ? 'op' : 'type');
  }
  return ed;
};

test('units: adding, multiplying and converting', () => {
  const cases = { '5 km+300 m': '5.3 km', '100 km÷2 h': '50 km/h', '60 km/h×30 min': '30 km', '5 kg×9.8 m/s²': '49 N', '72 km/h÷4 s': '5 m/s²', '5 cm×3 cm': '15 cm²',
    '√(16 m²)': '4 m', '10 J÷2 s': '5 W', '1 h 30 min→ min': '90 min', '5 mi→ km': '8.04672 km', '(5 km)^2': '25 km²', '5 km^2': '5 km²', '3×10^5 km': '300000 km',
    '300 km÷5 m': '60000', '5 km+10%': '5.5 km', '(1)⁄(2)km': '0.5 km', '5 kg×g₀': '49.03325 N', '10 L÷2 min': '5 L/min', '1 mol×V_m→ L': '22.41396954 L', '∫(x,0 m,3 m)': '4.5 m²',
    '2 kg×x=10 N': '5 m/s²', 'x²=9 m²': '3 m' };
  for (const [text, result] of Object.entries(cases)) assert.equal(calc(text), result, text);
});
test('units: temperatures', () => {
  assert.equal(calc('25 °C→ °F'), '77 °F');
  assert.equal(calc('−5 °C→ K'), '268.15 K');
  assert.equal(calc('20 °C−15 °C'), '5 K');
  assert.equal(calc('20 °C+5 K'), '25 °C');
  assert.match(calc('20 °C+5 °C'), /^error/);
});
test('units: what cannot be added says so, and nothing changes without units', () => {
  for (const text of ['5 km+3', '5 km+3 kg', 'sin(5 m)', '100 km/h→ kg', '2^(3 km)', '5 km!']) assert.match(calc(text), /^error/, text);
  assert.equal(calc('5×g₀'), '49.03325');
  assert.equal(calc('g₀+1'), '10.80665');
  assert.equal(calc('5m', ['m=2']), '10');
  assert.equal(calc('5km', ['k=2', 'm=3']), '5 km');
  for (const f of FORMULAS) for (const src of [f.eq, ...(f.lines || []).map(l => l.src)].filter(Boolean)) assert.ok(!U.split(src).some(p => p.u), src);
});
test('units: a variable keeps its unit, through undo as well', () => {
  assert.equal(calc('d÷t', ['d=300 km', 't=4 h']), '75 km/h');
  const ed = new Editor(new Engine()), set = text => ed.track(text, () => { ed.clearAll(); ed.setText(text); ed.equals(); });
  set('d=300 km'); set('d=5');
  assert.equal(ed.engine.unitOf('d'), null);
  ed.undo();
  assert.equal(ed.engine.unitOf('d').text, 'km');
  ed.redo();
  assert.equal(ed.engine.unitOf('d'), null);
});
test('units: typing them', () => {
  const texts = { '300 km': '300 km', '300km': '300 km', '60 km/h': '60 km/h', '100 km/2 h': '(100 km)⁄(2 h)', '100 km/2h': '(100 km)⁄(2 h)', '1/2 x': '(1)⁄(2)x', '5 +3': '5+3', '5 km→mi': '5 km→ mi', '300 km<<': '300 ', '5min': '5 min' };
  for (const [keys, text] of Object.entries(texts)) assert.equal(type(keys).text, text, keys);
  assert.equal(type('100 km/2 h').readout(), '50');
  assert.equal(type('5 km=^2').text, '(5 km)^2');
  assert.deepEqual(unitPending('300 k'), { typed: 'k', s: 4, to: false });
  assert.equal(unitPending('300 km'), null);
  assert.ok(U.begins('k').includes('km'));
  const ed = type('5 k'); ed.putUnit('km');
  assert.equal(ed.text, '5 km');
});
test('units: a result read in another unit is the same result', () => {
  const ed = type('100 km/2 h=');
  ed.resultIn(U.parse('m/s'));
  assert.equal(ed.result.text, '13.8888888889 m/s');
  assert.equal(ed.history[0].result, ed.result.text);
  ed.insert('×', 'op'); ed.insert('2', 'digit'); ed.equals();
  assert.equal(ed.result.text, '27.7777777778 m/s');
});
test('units: the memory adds lengths to lengths only', () => {
  const ed = type('5 km='); ed.memoryAdd(1);
  ed.clearAll(); ed.setText('300 m'); ed.memoryAdd(1);
  ed.clearAll(); ed.memoryRecall();
  assert.equal(ed.text, '5.3 km');
  ed.clearAll(); ed.setText('2 kg'); ed.memoryAdd(1);
  assert.notEqual(ed.error, '');
});
test('units: lines, labels and drawing', () => {
  assert.equal(U.tidy('5 mi to km'), '5 mi→ km');
  assert.equal(U.tidy('9.8 m/s^2'), '9.8 m/s²');
  assert.equal(U.parse(U.tidy('2 J/(kg*K)').slice(2)).text, 'J/(kg·K)');
  assert.equal(fillLine('v×t', { v: '60 km/h', t: '2 h' }), '60 km/h×2 h');
  assert.equal(fillLine('m×v^2', { v: '3 m/s', m: '5 kg' }), '5 kg×(3 m/s)^2');
  assert.equal(fillLine('F=m×9.8 m/s²', { m: '2' }), 'F=2×9.8 m/s²');
  assert.equal(M.stack('100 km÷2 h'), '(100 km)⁄(2 h)');
  assert.match(M.html('5 m²'), /class="un"/);
  assert.equal(U.forLabel(300000, U.parse('km'), 'דרך [m]'), 300000);
  assert.equal(U.forLabel(298.15, U.parse('°C'), 'טמפרטורה [K]'), 298.15);
  assert.equal(U.forLabel(278.15, U.parse('°C'), 'שינוי טמפרטורה [°C]'), 5);
  assert.equal(U.forLabel(5, U.parse('kg'), 'דרך [m]'), null);
  assert.ok(takes('מהירות [m/s]', 'מהירות [km/h]'));
  assert.ok(!sameQuantity('אלבדו [%]', 'אלבדו (0–1)'));
});
test('units: everything a page loads is in the Windows package', () => {
  const fs = require('fs'), path = require('path'), read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const packed = read('scripts/build-windows.ps1');
  for (const [, src] of read('index.html').matchAll(/<script src="([^"]+)"/g)) assert.ok(packed.includes(`'${src}'`), src);
});
