const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine, Editor, formatNumber, molarMass } = require('../engine');
const { FORMULAS } = require('../formulas');

const close = (actual, expected, digits = 9) => assert.ok(Math.abs(actual - expected) <= 10 ** -digits * Math.max(1, Math.abs(expected)), `${actual} ≉ ${expected}`);
const ev = (src, setup) => { const e = new Engine(); if (setup) setup(e); return e.evaluate(src); };

function keys(sequence, editor = new Editor(new Engine())) {
  for (const k of sequence) {
    if (k === '=') editor.equals();
    else if (/^[\d.]$/.test(k)) editor.insert(k, 'digit');
    else if ('+−×÷^'.includes(k)) editor.insert(k, 'op');
    else if (k === '%') editor.insert(k, 'post');
    else if (k === 'CE') editor.clearEntry();
    else if (k === 'BACK') editor.backspace();
    else if (k === '±') editor.negate();
    else editor.insert(k, 'value');
  }
  return editor;
}

test('precedence, implicit multiplication and powers', () => {
  assert.equal(ev('2+3×4'), 14);
  assert.equal(ev('2(3+4)^2'), 98);
  assert.equal(ev('2^3^2'), 512);
  assert.equal(ev('-2^2'), -4);
  assert.equal(ev('3²+4²'), 25);
  assert.equal(ev('√16'), 4);
  assert.equal(ev('5!'), 120);
  assert.equal(ev('(2+3'), 5, 'missing closing parentheses are completed');
  assert.equal(ev('(-8)^(1/3)'), -2);
});
test('percent follows desk-calculator rules', () => {
  assert.equal(ev('200+10%'), 220);
  assert.equal(ev('200−10%'), 180);
  assert.equal(ev('50×10%'), 5);
});
test('trigonometry respects the angle mode', () => {
  assert.equal(ev('sin(30)'), 0.5);
  assert.equal(ev('cos(90)'), 0);
  assert.equal(ev('tan(45)'), 1);
  assert.equal(ev('sin⁻¹(0.5)'), 30);
  assert.equal(ev('sin(π)', e => { e.angle = 'RAD'; }), 0);
  assert.throws(() => ev('tan(90)'));
});
test('logarithms, roots and combinatorics', () => {
  assert.equal(ev('log(1000)'), 3);
  assert.equal(ev('log(8, 2)'), 3);
  assert.equal(ev('ln(e)'), 1);
  assert.equal(ev('root(27, 3)'), 3);
  assert.equal(ev('nCr(10, 3)'), 120);
  assert.equal(ev('nPr(5, 2)'), 20);
  close(ev('0.5!'), Math.sqrt(Math.PI) / 2);
});
test('calculus: derivatives, integrals, series, limits', () => {
  assert.equal(ev('d/dx(x^3, 2)'), 12);
  assert.equal(ev('d²/dx²(x^3, 2)'), 12);
  assert.equal(ev('∫(x^2, 0, 3)'), 9);
  close(ev('∫(e^(−x^2), −∞, ∞)'), Math.sqrt(Math.PI));
  assert.equal(ev('∫(sin(x), 0, π)', e => { e.angle = 'RAD'; }), 2);
  assert.equal(ev('Σ(n^2, 1, 10)'), 385);
  close(ev('Σ(1/n^2, 1, ∞)'), Math.PI ** 2 / 6);
  assert.equal(ev('Π(n, 1, 5)'), 120);
  assert.equal(ev('lim(sin(x)/x, 0)', e => { e.angle = 'RAD'; }), 1);
  close(ev('lim((1+1/x)^x, ∞)'), Math.E, 8);
  assert.throws(() => ev('lim(1/x, 0)'));
});
test('equations are solved numerically', () => {
  close(ev('solve(x^2 = 2)'), Math.SQRT2);
  close(ev('solve(x^3 − x − 1)'), 1.324717957244746);
  const e = new Engine();
  const run = e.run('2t+1=7');
  assert.equal(run.kind, 'solve');
  assert.equal(run.name, 't');
  assert.equal(run.value, 3);
  assert.equal(e.vars.get('t'), 3);
});
test('variables and user functions', () => {
  const e = new Engine();
  assert.equal(e.run('A=5').kind, 'assign');
  e.run('f(x)=x^2+A');
  assert.equal(e.evaluate('f(3)'), 14);
  e.run('g(a,b)=a·b');
  assert.equal(e.evaluate('g(2, 3)+2A'), 16);
  e.vars.set('x', 2); e.vars.set('y', 5);
  assert.equal(e.evaluate('xy'), 10, 'adjacent single-letter variables multiply');
  assert.throws(() => e.evaluate('q+1'), /q/);
  assert.throws(() => e.run('π=3'));
});
test('statistics, distributions, finance, chemistry', () => {
  assert.equal(ev('mean(1, 2, 3, 4)'), 2.5);
  assert.equal(ev('median(5, 1, 3)'), 3);
  close(ev('stdev(2, 4, 4, 4, 5, 5, 7, 9)'), 2.138089935299395);
  close(ev('normcdf(1.96)'), 0.9750021048517795);
  close(ev('invnorm(0.975)'), 1.959963984540054);
  close(ev('binompdf(10, 0.5, 5)'), 0.24609375);
  close(ev('irr(−100, 60, 60)'), 0.130662386291808);
  close(molarMass('H2SO4'), 98.072, 6);
  close(molarMass('Ca(OH)2'), 74.092, 6);
  close(molarMass('CuSO4·5H2O'), 249.677, 6);
});
test('errors are reported in Hebrew and never crash', () => {
  assert.throws(() => ev('1/0'), /חלוקה באפס/);
  assert.throws(() => ev('sqrt(−1)'), /תחום/);
  assert.throws(() => ev('2+3)'), /סוגר/);
});
test('number formatting', () => {
  assert.equal(formatNumber(1 / 3), '0.333333333333');
  assert.equal(formatNumber(2 ** 100), '1.26765060023ᴇ30');
  assert.equal(formatNumber(1.5e-12), '1.5ᴇ-12');
  assert.equal(formatNumber(2.5, '2'), '2.50');
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
});
test('keypad editor: continuing, correcting and clearing', () => {
  const ed = keys(['1', '2', '+', '7', '=', '×', '2', '=']);
  assert.equal(ed.readout(), '38');
  assert.equal(ed.history[0].expr, '19×2');
  assert.equal(keys(['1', '÷', '3', '=', '×', '3', '=']).readout(), '1', 'the exact previous result is reused');
  assert.equal(keys(['1', '.', '2', '.', '3', 'BACK', '4', '=']).readout(), '1.24');
  assert.equal(keys(['9', '+', '6', 'CE', '2', '=']).readout(), '11');
  assert.equal(keys(['5', '±']).readout(), '-5');
  assert.equal(keys(['5', '+', '−']).text, '5−', 'a new operator replaces the previous one');
  const err = keys(['1', '÷', '0', '=']);
  assert.equal(err.readout(), 'Error');
  err.clearEntry();
  assert.equal(err.readout(), '0');
});
test('keypad editor: memory keys', () => {
  const ed = keys(['4', '0']);
  ed.memoryAdd(1);
  keys(['2'], ed);
  ed.memoryAdd(1);
  assert.equal(ed.memory, 42);
  ed.clearAll();
  ed.memoryRecall();
  ed.equals();
  assert.equal(ed.readout(), '42');
});
test('every catalog formula solves a sample case', () => {
  const engine = new Engine();
  const eqs = FORMULAS.filter(f => f.type === 'eq');
  assert.ok(eqs.length > 60);
  for (const f of eqs) {
    const node = engine.parse(f.eq);
    const names = Object.keys(f.vars);
    const scope = new Map();
    names.slice(1).forEach((n, i) => scope.set(n, 2 + i * 0.5));
    // solve for the second variable after computing the first
    const first = node.left.type === 'var' && node.left.name === names[0]
      ? engine.evaluate(node.right, scope)
      : engine.solveFor(node, names[0], scope).value;
    assert.ok(Number.isFinite(first), f.name);
    const back = new Map(scope);
    back.set(names[0], first);
    back.delete(names[1]);
    const again = engine.solveFor(node, names[1], back, scope.get(names[1])).value;
    close(again, scope.get(names[1]), 6);
  }
});
test('computed catalog entries', () => {
  const engine = new Engine();
  const byName = name => FORMULAS.find(f => f.name.startsWith(name));
  const quad = byName('משוואה ריבועית').run({ a: 1, b: -3, c: 2 }, engine);
  assert.deepEqual(quad.filter(r => r.label.startsWith('x')).map(r => r.value), [2, 1]);
  const stats = byName('סטטיסטיקה תיאורית').run({ data: '4, 8, 15, 16, 23, 42' }, engine);
  assert.equal(stats.find(r => r.label === 'ממוצע').value, 18);
  const integral = byName('אינטגרל מסוים').run({ f: 'x^2', a: 0, b: 3 }, engine);
  assert.equal(integral[0].value, 9);
});
test('keypad editor: a value dropped after a number is multiplied, never run on into it', () => {
  const ed = keys(['1', '2', '+', '3']);
  ed.insert('1', 'value');
  assert.equal(ed.text, '12+3×1');
  assert.equal(ed.equals().value ?? ed.result.value, 15);
  const neg = keys(['4']);
  neg.insert('-5', 'value');
  assert.equal(neg.text, '4×(-5)');
  const after = keys(['7', '+']);
  after.insert('2.5', 'value');
  assert.equal(after.text, '7+2.5', 'after an operator it goes in as it is');
  const fresh = new Editor(new Engine());
  fresh.insert('42', 'value');
  assert.equal(fresh.text, '42');
});

test('climate sheet formulas solve, also at photon-energy scales', () => {
  const e = new Engine();
  const solve = (name, target, values, guess) => {
    const f = FORMULAS.find(x => x.name === name);
    assert.ok(f, name);
    const { CONSTANTS } = require('../engine');
    const scope = new Map(Object.entries(CONSTANTS).map(([k, c]) => [k, c.value]));
    for (const [k, v] of Object.entries(values)) scope.set(k, v);
    return e.solveFor(e.parse(f.eq), target, scope, guess).value;
  };
  close(solve('אנרגיית פוטון (פלאנק)', 'λ', { E: 6.62607015e-34 * 299792458 / 500e-9 }), 500e-9, 6);
  close(solve('לחץ אדים ברוויה (קלאוזיוס־קלפיירון)', 'T', { es: 2.368675549825, e0: 0.6113, T0: 273.15 }, 280), 293.15, 6);
  close(solve('טמפרטורה ממוצעת עם אלבדו וגזי חממה', 'T', { S: 1370, α: 0.3, GHG: 0.39 }), 288.5388264239, 6);
  close(solve('כדוריות (Flattening)', 'Rp', { f: 1 / 298.257, Req: 6378.137 }), 6356.752, 3);
  const layers = FORMULAS.find(x => x.name.startsWith('טמפרטורה לפי גובה'));
  close(layers.run({ z: 12, T0: 15 }, e)[0].value, -63);
  close(layers.run({ z: 48, T0: 15 }, e)[0].value, 19.8);
});

test('scientific and engineering notation, with places after the point', () => {
  assert.equal(formatNumber(5446939040, '2', 'SCI'), '5.45ᴇ9');
  assert.equal(formatNumber(5446939040, 'F', 'SCI'), '5.44693904ᴇ9');
  assert.equal(formatNumber(0.000123, '4', 'SCI'), '1.2300ᴇ-4');
  assert.equal(formatNumber(9.999, '2', 'SCI'), '1.00ᴇ1');
  assert.equal(formatNumber(-0.00042, 'F', 'ENG'), '-420ᴇ-6');
  assert.equal(formatNumber(999999, '1', 'ENG'), '1.0ᴇ6');
  assert.equal(formatNumber(12, 'F', 'NORM'), '12');
  const ed = new Editor(new Engine());
  ed.notation = 'SCI'; ed.decimals = '2';
  for (const k of '5446939040') ed.insert(k, 'digit');
  ed.equals();
  assert.equal(ed.readout(), '5.45ᴇ9');
});

test('powers are laid out raised, and backspace keeps their brackets whole', () => {
  const { powers } = require('../engine');
  assert.deepEqual(powers('2^10+1').map(p => [p.e0, p.e1]), [[2, 4]]);
  assert.deepEqual(powers('e^(x+1)').map(p => [p.e0, p.e1, p.closed]), [[3, 6, true]]);
  assert.deepEqual(powers('2^sin(x)').map(p => [p.e0, p.e1]), [[2, 8]]);
  const ed = new Editor(new Engine());
  ed.setText('e^()', 3); ed.backspace();
  assert.equal(ed.text, 'e');
  ed.setText('e^(5)', 5); ed.backspace();
  assert.equal(ed.selEnd, 4);
});
