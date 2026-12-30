const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine, Editor } = require('../engine');
const { FORMULAS, calcLine, fillLine, namesIn, sameQuantity } = require('../formulas');

const near = (a, b, what, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-30, Math.abs(b)) || Math.abs(a - b) < 1e-9 * (Math.abs(b) > 1e-6), `${what}: ${a} ≉ ${b}`);
const run = (text, angle = 'DEG') => {
  const ed = new Editor(new Engine()); ed.engine.angle = angle;
  ed.setText(text); ed.equals();
  assert.equal(ed.error, '', `${text}: ${ed.error}`);
  return ed.result.value;
};

test('every equation, filled in, gives its unknown on the calculator line', () => {
  for (const f of FORMULAS.filter(f => f.type === 'eq')) {
    const engine = new Engine(), names = Object.keys(f.vars), node = engine.parse(f.eq);
    const known = new Map(names.slice(1).map((n, i) => [n, 2 + i * .5]));
    const first = node.left.type === 'var' && node.left.name === names[0] ? engine.evaluate(node.right, known) : engine.solveFor(node, names[0], known).value;
    if (Math.abs(first) > 1e60) continue;   // sample values with no physical sense
    const all = { ...Object.fromEntries(known), [names[0]]: first };
    for (const target of names) {
      const values = Object.fromEntries(Object.entries(all).filter(([n]) => n !== target).map(([n, v]) => [n, String(v).replace('e+', 'ᴇ')]));
      const { text } = calcLine(f, { values, target });
      assert.deepEqual([...new Set(namesIn(text, names).map(n => n.name))], [target], `${f.name}: ${text}`);
      // an unknown inside a square, a sine or an absolute value may have another root: put it back and check
      const got = run(text), scope = new Map(Object.entries({ ...all, [target]: got }));
      const l = engine.evaluate(node.left, scope), r = engine.evaluate(node.right, scope);
      assert.ok(Math.abs(l - r) <= 1e-6 * Math.max(Math.abs(l), Math.abs(r), 1e-12), `${f.name} for ${target}: ${text} → ${got}`);
    }
  }
});

test('every worked-out formula has a line, and it agrees with the book', () => {
  const samples = { a: '1', b: '-5', c: '6', f: 'x^2+1', g: 'x', formula: 'CuSO4·5H2O', T: '31', RH: '60', Td: '20', ppm: '420', temps: '12, 15, 21', base: '18',
    lat: '32.1', N: '172', ps: '78, 21, 0.9', z: '50', T0: '15', n: '10', u: '-3', v: '4', V: '5', th: '30', m: '2', dP: '400', dn: '200000', rho: '1.225', l: '500',
    data: '4, 8, 15, 16, 23, 42', r: '3', p: '0.4', k: '3', mu: '10', sigma: '2', x: '11', x2: '13', xs: '1, 2, 3, 4', ys: '2.1, 3.9, 6.2, 7.8', s: '2', ws: '3, 2, 1, 1', cf: '-1000, 300, 400, 500' };
  const own = { 'סכום טור  Σ': { f: 'n^2', a: '1', b: '4' }, 'פתרון משוואה': { f: 'x^3 = 2x + 1', g: '' }, 'נקודות קיצון (חיפוש סביב ניחוש)': { f: 'x^2-4x', g: '1' },
    'התפלגות פואסון': { l: '2.5' }, 'נגזרת בנקודה': { a: '3' }, 'רווח סמך לממוצע': { c: '95' } };
  for (const f of FORMULAS.filter(f => f.type === 'compute')) {
    assert.ok(f.lines.length, f.name);
    const values = Object.fromEntries(f.inputs.map(i => [i.name, own[f.name]?.[i.name] ?? samples[i.name]]));
    if (/אינטגרל|שטח בין|ממוצע של פונ|נפח גוף|אורך קשת/.test(f.name)) Object.assign(values, { a: '0', b: '2' });
    for (const angle of ['DEG', 'RAD']) {
      const e = new Engine(); e.angle = angle;
      const parsed = {};
      for (const i of f.inputs) if (values[i.name]) parsed[i.name] = i.type ? values[i.name] : e.evaluate(values[i.name]);
      const results = f.run(parsed, e);
      f.lines.forEach((l, k) => {
        const { text } = calcLine(f, { values, line: k }), got = run(text, angle);
        const said = results.find(r => r.label === l.label);
        if (/27°C/.test(l.label)) { near(got, results[0].value, f.name, .005); return; }
        assert.ok(said && said.value !== undefined, `${f.name}: no result called ${l.label}`);
        near(got, said.value, `${f.name} / ${l.label} (${angle}): ${text}`);
      });
    }
  }
});

test('letters with no value stay on the line, and values keep their meaning', () => {
  const ohm = FORMULAS.find(f => f.name === 'חוק אוהם');
  assert.equal(calcLine(ohm, { target: 'V' }).text, 'V=I×R');
  assert.equal(calcLine(ohm, { target: 'V', values: { I: '2' } }).text, 'V=2×R');
  assert.equal(calcLine(ohm, { target: 'R', values: { V: '10', I: '2', R: '99' } }).text, 'solve(10=2×R,R)');
  assert.equal(fillLine('sin(2θ)', { θ: '30' }), 'sin(2×30)');
  assert.equal(fillLine('a^2+a', { a: '-3' }), '(−3)^2+(−3)');
  assert.equal(fillLine('m/M', { M: '1+2' }), 'm÷(1+2)');
  assert.equal(fillLine('d/dx(f,a)', { f: 'x/2', a: '' }), 'd/dx(x÷2,a)');
  assert.deepEqual(namesIn('S=π×r^2', ['S', 'r']), [{ name: 'S', at: 0 }, { name: 'r', at: 4 }]);
  const quad = FORMULAS.find(f => f.name.startsWith('משוואה ריבועית'));
  assert.equal(calcLine(quad).text, '(−b+√(b^2−4×a×c))÷(2×a)');
});

test('a kept variable fits a letter only when both measure the same thing in the same units', () => {
  assert.ok(sameQuantity('קבוע השמש [W/m²]', 'קבוע השמש [W/m²]'));
  assert.ok(sameQuantity('טמפרטורה [K]', 'טמפרטורה'));
  assert.ok(sameQuantity('טמפרטורה ממוצעת [K]', 'טמפרטורה [K]'));
  assert.ok(!sameQuantity('אלבדו [%]', 'אלבדו (0–1)'), 'a value in percent is wrong as a fraction');
  assert.ok(!sameQuantity('קבוע השמש [W/m²]', 'שטח'));
  assert.ok(!sameQuantity('שטח', 'ערך התחלתי'));
});

test('constants answer to names a keyboard can write, and give way to the letters of the person', () => {
  const engine = new Engine();
  assert.equal(engine.evaluate('c0'), 299792458);
  assert.equal(engine.evaluate('2·g0'), 2 * 9.80665);
  assert.deepEqual(engine.openNames(engine.parse('E=m·c0^2')), ['E', 'm']);
  engine.run('k=3'); engine.run('B=2');
  assert.equal(engine.evaluate('kB'), 6);
  engine.run('c0=5');
  assert.equal(engine.evaluate('c0'), 5);
});

test('undo gives back a variable that a step deleted or changed, and leaves the others', () => {
  const ed = new Editor(new Engine()), vars = ed.engine.vars;
  ed.track('a', () => { ed.setText('m=7'); ed.equals(); });
  ed.track('b', () => vars.delete('m'));
  vars.set('v', 12);
  ed.undo();
  assert.equal(vars.get('m'), 7); assert.equal(vars.get('v'), 12);
  ed.redo();
  assert.equal(vars.has('m'), false);
  ed.undo(); ed.undo();
  assert.equal(vars.has('m'), false); assert.equal(vars.get('v'), 12);
});

test('digits typed one after another into a cell are one step back', () => {
  const ed = new Editor(new Engine()), vars = ed.engine.vars;
  vars.set('m', 5);
  ed.track('m', () => vars.set('m', 1), 'cell:m'); ed.track('m', () => vars.set('m', 12), 'cell:m');
  ed.undo();
  assert.equal(vars.get('m'), 5);
});

test('the search finds a formula as it is written, by its quantities, in English, by number and with a slip', () => {
  const { search, FORMULAS } = require('../formulas.js');
  const names = q => search(q).items.map(r => r.kind === 'formula' ? FORMULAS[r.i].name : r.c ? r.c.symbol : r.f.insert);
  const first = { 'mv^2': 'אנרגיה קינטית', 'E=1/2mv²': 'אנרגיה קינטית', 'E=mc': 'שקילות מסה־אנרגיה', 'f=ma': 'החוק השני של ניוטון', 'd=vt': 'מהירות ממוצעת', 'PV=nRT': 'גז אידיאלי',
    'c': 'c₀', 'sin': 'sin(', 'כוח': 'החוק השני של ניוטון', 'kinetic energy': 'אנרגיה קינטית', 'המרת מיל': 'מייל ⇄ קילומטר', 'קמ"ש': 'קמ״ש ⇄ מטר לשנייה', '3.12': 'כבידה (ניוטון)', 'חוק פיתגורס': 'משפט פיתגורס' };
  for (const [q, name] of Object.entries(first)) assert.equal(names(q)[0], name, q);
  assert.deepEqual(search('פתגורס').near, true);
  assert.equal(names('פתגורס')[0], 'משפט פיתגורס');
  assert.deepEqual(names('xyzzy'), []);
  // a formula kept in two chapters is one answer
  assert.equal(names('צפיפות').filter(n => n === 'צפיפות').length, 1);
  // every formula is found by its own name and by its own equation
  FORMULAS.forEach((f, i) => {
    assert.ok(names(f.name).includes(f.name), f.name);
    if (f.eq) assert.ok(search(f.eq).items.slice(0, 3).some(r => r.kind === 'formula' && (r.i === i || FORMULAS[r.i].eq.toLowerCase().replace(/[₀\s·]/g, '') === f.eq.toLowerCase().replace(/[₀\s·]/g, ''))), f.eq);
  });
});

test('a result goes on into the letters that measure the same thing', () => {
  const { takes } = require('../formulas.js');
  assert.ok(takes('מהירות [m/s]', 'מהירות [m/s]'));
  assert.ok(takes('מהירות [m/s]', 'מהירות התחלתית'));
  assert.ok(takes('מהירות [m/s]', 'מהירות רוח [km/h]'), 'units of one kind are converted on the way');
  assert.ok(!takes('מסה מולרית [g/mol]', 'מסה כוללת'));
  assert.ok(!takes('כוח [N]', 'מסה [kg]'));
});
