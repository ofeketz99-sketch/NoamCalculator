const test = require('node:test');
const assert = require('node:assert/strict');
const { Calculator, evaluate } = require('../engine');

function run(sequence) {
  const calc = new Calculator();
  for (const key of sequence) calc.press(key);
  return calc;
}

test('expression precedence, parentheses and exponentiation', () => {
  assert.equal(evaluate('2+3×4'), 14);
  assert.equal(evaluate('2×(3+4)^2'), 98);
  assert.equal(evaluate('2^3^2'), 512);
  assert.equal(evaluate('-2^2'), -4);
});
test('standard keypad entry and continued calculations', () => {
  const calc = run(['1','2','+','7','=','×','2','=']);
  assert.equal(calc.value, '38');
  assert.equal(calc.history, '19×2 =');
});
test('decimal, correction and clear entry', () => {
  assert.equal(run(['1','.','2','.','3','BACK','4']).value, '1.24');
  assert.equal(run(['9','+','6','CE','2','=']).value, '11');
});
test('percent uses the base for addition', () => {
  assert.equal(run(['2','0','0','+','1','0','%','=']).value, '220');
});
test('scientific operations and angle units', () => {
  const calc = run(['3','0','sin']);
  assert.equal(calc.value, '0.5');
  calc.press('DEG'); calc.press('AC'); calc.press('π'); calc.press('÷'); calc.press('2'); calc.press('sin');
  assert.equal(calc.value, '1');
  assert.equal(run(['5','factorial']).value, '120');
});
test('invalid calculations surface errors and can be cleared', () => {
  const calc = run(['1','÷','0','=']);
  assert.equal(calc.value, 'ERROR');
  calc.press('AC');
  assert.equal(calc.value, '0');
  assert.equal(run(['9','negate','sqrt']).value, 'ERROR');
});
