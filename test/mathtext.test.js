const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../mathtext');
const { Engine, Editor } = require('../engine');
const { FORMULAS, showLine, calcLine } = require('../formulas');

// Presses keys one by one: a string is a key's own text, → a step out, ← a caret key.
function type(...keys) {
  const ed = new Editor(new Engine());
  for (const k of keys) {
    if (k === '→') ed.stepOut();
    else if (k === '←') ed.moveCaret(-1);
    else if (k === 'BACK') ed.backspace();
    else if (k === '/') ed.slash();
    else if (k === 'FRAC') ed.fraction();
    else if (k === '=') ed.equals();
    else if (/^[\d.]+$/.test(k)) [...k].forEach(c => ed.insert(c, 'digit'));
    else if (k === 'ᴇ') ed.insert(k, 'digit');
    else if ('+−×÷^'.includes(k)) ed.insert(k, 'op');
    else if ('²!%'.includes(k)) ed.insert(k, 'post');
    else ed.insert(k, 'value');
  }
  return ed;
}

test('the fourth root from the photograph, typed as it is written', () => {
  const ed = type('ⁿ√(', '4', '→', 'FRAC', '1370', '×', '0.7', '→', '4', '×', '5.67', 'ᴇ', '−', '8', '×', '0.61');
  assert.equal(ed.text, 'ⁿ√(4,(1370×0.7)⁄(4×5.67ᴇ−8×0.61))');
  ed.equals();
  assert.equal(ed.error, '');
  assert.ok(Math.abs(ed.result.value - (1370 * .7 / (4 * 5.67e-8 * .61)) ** .25) < 1e-9);
  const html = M.html(ed.text);
  assert.ok(html.includes('class="roof"') && html.includes('class="frac') && html.includes('exp10'));
  assert.ok(!html.includes('⁄') && !html.includes('ᴇ'), 'no sign of the line of text is left in what is drawn');
});

test('after a raised part → first comes back to the line, inside the same denominator', () => {
  const ed = type('1', 'FRAC', '4', '×', '5', 'ᴇ', '−', '8');
  ed.moveCaret(1);
  ed.insert('2', 'digit');
  assert.equal(ed.text, '(1)⁄(4×5ᴇ−8×2)');
  assert.equal(type('x', '^', '2', '→', 'y').text, 'x^2×y');
});

test('brackets always come in pairs, and closing one steps over it', () => {
  assert.equal(type('sin(', '30').text, 'sin(30)');
  assert.equal(type('sin(', '30', ')', '+', '1').text, 'sin(30)+1');
  assert.equal(type('(', '2', '+', '3', ')', '×', '4', '=').result.value, 20);
  assert.equal(type('2', '+', '3', ')').text, '(2+3)', 'a close with nothing open brackets what is there');
  assert.equal(type('∫(', 'x', '²', ',', '0', ',', '3', '=').result.value, 9);
  assert.equal(type('nCr(', '5', ',', '2', '=').result.value, 10);
  assert.equal(type('d/dx(', 'x', '²', '→', '3', '=').result.value, 6);
  assert.equal(type('log(', '8', ',', '2', '=').result.value, 3);
});

test('/ draws a fraction and keeps the order of operations', () => {
  const value = (...k) => type(...k, '=').result.value;
  assert.equal(value('6', '/', '3', '+', '1'), 3);
  assert.equal(value('6', '/', '3', '×', '2'), 4);
  assert.equal(value('6', '/', '(', '3', '+', '1', ')', '+', '1'), 2.5);
  assert.equal(value('2', '^', '4', '/', '2'), 8);
  assert.equal(value('1', '/', '2', '/', '4'), .125, 'a fraction over 4');
  assert.equal(type('2', '+', '6', '/', '3').text, '2+(6)⁄(3)');
  assert.equal(value('6', 'FRAC', '3', '+', '1'), 1.5, 'the fraction key stays in the denominator');
  assert.equal(value('1', 'FRAC', '2', '→', '^', '2'), .25, 'a power takes the whole fraction');
});

test('backspace takes things apart without leaving a bracket behind', () => {
  const bal = t => t.split('(').length === t.split(')').length;
  assert.equal(type('√(', '5', '←', 'BACK').text, '5');
  assert.equal(type('√(', 'BACK').text, '');
  assert.equal(type('∫(', 'BACK').text, '');
  assert.equal(type('x', 'y').text, 'x×y');
  const line = 'ⁿ√(4,(1370×0.7)⁄(4×(5.67ᴇ−8)×0.61))+∫(x^2,0,3)×√(abs(−3))−d/dx(x^3,2)+2^(1+1)';
  for (const start of M.stops(line)) {
    const ed = new Editor(new Engine());
    ed.setText(line); ed.setCaret(start);
    for (let n = 0; n < 200 && ed.selEnd + ed.selStart > 0; n++) {
      ed.backspace();
      assert.ok(bal(ed.text), `${start}: ${ed.text}`);
    }
    assert.equal(ed.selEnd, 0, `backspace gets to the start from ${start}`);
  }
});

test('the arrows visit every place once, and a selection never cuts a structure', () => {
  const line = '√((1)⁄(x^2))+sin⁻¹(2.5ᴇ−3)', ed = new Editor(new Engine());
  ed.setText(line);
  const back = [ed.selEnd];
  for (let p = -1; p !== ed.selEnd;) { p = ed.selEnd; ed.moveCaret(-1); if (p !== ed.selEnd) back.push(ed.selEnd); }
  assert.deepEqual(back.reverse(), M.stops(line));
  for (let a = 0; a <= line.length; a++) for (let b = a + 1; b <= line.length; b++) {
    const [x, y] = M.wholeRange(line, a, b), t = line.slice(0, x) + line.slice(y);
    assert.equal(t.split('(').length, t.split(')').length, `${a}–${b}: ${t}`);
  }
});

test('every formula is worth the same written by hand as on one line', () => {
  for (const f of FORMULAS) {
    const names = f.type === 'eq' ? Object.keys(f.vars) : f.inputs.map(i => i.name);
    const count = f.type === 'eq' ? 1 : f.lines.length;
    for (let line = 0; line < count; line++) {
      const shown = showLine(f, line);
      assert.ok(!shown.includes('÷'), `${f.name}: ${shown}`);
      assert.ok(!shown.includes('solve(') || f.name === 'פתרון משוואה' || f.name.startsWith('נקודות'), shown);
      M.html(shown, { edit: true, names });
      if (f.type !== 'eq') continue;
      const e = new Engine(), scope = new Map(names.map((n, i) => [n, 1.3 + i * .4]));
      const a = e.parse(f.eq), b = e.parse(shown);
      for (const side of ['left', 'right']) {
        let x, y; try { x = e.evaluate(a[side], scope); } catch { x = 'error'; }
        try { y = e.evaluate(b[side], scope); } catch { y = 'error'; }
        assert.ok(x === y || Math.abs(x - y) <= 1e-9 * Math.abs(x), `${f.name}: ${shown} ${x} ${y}`);
      }
    }
  }
});

test('letters that need a value are found, and only those', () => {
  const open = src => { const e = new Engine(); return e.openNames(e.parse(src)); };
  assert.deepEqual(open('S×(1−α)⁄(4×σ_SB×ε)'), ['S', 'α', 'ε']);
  assert.deepEqual(open('∫(a×x^2,0,b)'), ['a', 'b']);
  assert.deepEqual(open('Σ(1/n^2,1,k)'), ['k']);
  assert.deepEqual(open('2πr'), ['r']);
  assert.deepEqual(open('V=I×R'), ['V', 'I', 'R']);
  assert.deepEqual(open('d/dx(x^3,2)+sin(θ)'), ['θ']);
});

test('decimals as they would be written', () => {
  assert.equal(M.exact(7 / 12), '(7)⁄(12)');
  assert.equal(M.exact(-.5), '−(1)⁄(2)');
  assert.equal(M.exact(Math.PI / 3), '(π)⁄(3)');
  assert.equal(M.exact(Math.SQRT2), '√(2)');
  assert.equal(M.exact(Math.sqrt(3) / 2), '(√(3))⁄(2)');
  assert.equal(M.exact(288.53882642), null);
  assert.equal(M.exact(4), null);
  assert.equal(M.plain('ⁿ√(4,(1370)⁄(5.67ᴇ−8))'), '⁴√(1370/(5.67×10⁻⁸))');
});

test('a root pasted with spare brackets is drawn without them', () => {
  assert.equal(M.stack('√(((2+1)÷(4×2)))'), '√((2+1)⁄(4×2))');
  assert.equal(M.stack('√((1+2)×(3))'), '√((1+2)×(3))');
});
