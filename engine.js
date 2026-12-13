/* Pure calculator logic, shared by the app and its tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RetroCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const operators = '+−×÷^';
  const asPlain = value => {
    if (!Number.isFinite(value)) throw new Error('Math error');
    if (Math.abs(value) < 1e-12) value = 0;
    return String(Number(value.toPrecision(12)));
  };
  function evaluate(input) {
    const source = input.replace(/\s/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'p');
    let i = 0;
    const peek = () => source[i];
    function number() {
      if (peek() === 'p') { i++; return Math.PI; }
      if (peek() === 'e') { i++; return Math.E; }
      if (peek() === '(') {
        i++;
        const value = sum();
        if (peek() !== ')') throw new Error('Missing parenthesis');
        i++;
        return value;
      }
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(i));
      if (!match) throw new Error('Invalid expression');
      i += match[0].length;
      return Number(match[0]);
    }
    function power() {
      let value = number();
      if (peek() === '^') { i++; value = Math.pow(value, unary()); }
      return value;
    }
    function unary() {
      if (peek() === '-') { i++; return -unary(); }
      if (peek() === '+') { i++; return unary(); }
      return power();
    }
    function product() {
      let value = unary();
      while (peek() === '*' || peek() === '/') {
        const op = source[i++], rhs = unary();
        value = op === '*' ? value * rhs : value / rhs;
      }
      return value;
    }
    function sum() {
      let value = product();
      while (peek() === '+' || peek() === '-') {
        const op = source[i++], rhs = product();
        value = op === '+' ? value + rhs : value - rhs;
      }
      return value;
    }
    const result = sum();
    if (i !== source.length) throw new Error('Invalid expression');
    if (!Number.isFinite(result)) throw new Error('Math error');
    return result;
  }
  function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('Factorial requires 0–170');
    let result = 1;
    for (let j = 2; j <= n; j++) result *= j;
    return result;
  }
  class Calculator {
    constructor() { this.clear(); this.angle = 'DEG'; }
    clear() { this.expression = '0'; this.history = ''; this.error = ''; this.finished = false; }
    get value() {
      if (this.error) return 'ERROR';
      try { return asPlain(evaluate(this.expression)); }
      catch {
        const partial = this.expression.replace(/[+−×÷^.(]+$/, '');
        try { return asPlain(evaluate(partial)); }
        catch { return '0'; }
      }
    }
    current() {
      const match = /(?:^|[+−×÷^(])(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|π|e)$/i.exec(this.expression);
      return match ? match[1] : this.expression;
    }
    digit(d) {
      if (this.error) this.clear();
      if (this.finished) { this.expression = '0'; this.finished = false; this.history = ''; }
      const last = this.expression.at(-1);
      if (last === ')' || last === 'π' || last === 'e') this.expression += '×';
      const current = this.current();
      if (d === '.') {
        if (/^\d*\.?\d+$/.test(current) && current.includes('.')) return;
        if (operators.includes(this.expression.at(-1)) || this.expression.at(-1) === '(') this.expression += '0';
        this.expression += '.';
      } else if (this.expression === '0') this.expression = d;
      else if (current === '0' && /[+−×÷^(]0$/.test(this.expression)) this.expression = this.expression.slice(0, -1) + d;
      else this.expression += d;
    }
    operator(op) {
      if (this.error) return;
      this.finished = false;
      const last = this.expression.at(-1);
      if (operators.includes(last)) this.expression = this.expression.slice(0, -1) + op;
      else if (last !== '(' && last !== '.') this.expression += op;
    }
    paren(mark) {
      if (this.error) this.clear();
      if (this.finished && mark === '(') { this.expression = '0'; this.finished = false; }
      const last = this.expression.at(-1);
      if (mark === '(') {
        if (this.expression === '0') this.expression = '(';
        else this.expression += /[\dπe)]/.test(last) ? '×(' : '(';
      } else {
        const opens = (this.expression.match(/\(/g) || []).length;
        const closes = (this.expression.match(/\)/g) || []).length;
        if (opens > closes && !operators.includes(last) && last !== '(') this.expression += ')';
      }
    }
    constant(name) {
      if (this.error) this.clear();
      if (this.finished || this.expression === '0') { this.expression = name; this.finished = false; }
      else this.expression += /[\dπe)]/.test(this.expression.at(-1)) ? '×' + name : name;
    }
    backspace() {
      if (this.error || this.finished) { this.clear(); return; }
      this.expression = this.expression.slice(0, -1) || '0';
    }
    clearEntry() {
      if (this.error) { this.clear(); return; }
      const match = /(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|π|e)$/i.exec(this.expression);
      if (match) this.expression = this.expression.slice(0, -match[0].length) + '0';
      else this.expression = '0';
      this.finished = false;
    }
    percent() {
      try {
        const match = /(-?(?:\d+(?:\.\d*)?|\.\d+))$/.exec(this.expression);
        if (!match) return;
        const before = this.expression.slice(0, -match[0].length);
        const preceding = before.at(-1);
        let amount = Number(match[0]) / 100;
        if (preceding === '+' || preceding === '−') amount *= evaluate(before.slice(0, -1));
        this.expression = before + '(' + asPlain(amount) + ')';
      } catch (e) { this.error = e.message; }
    }
    negate() {
      if (this.error) return;
      const match = /(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/.exec(this.expression);
      if (!match) { this.apply('negate'); return; }
      const n = match[0];
      this.expression = this.expression.slice(0, -n.length) + (n.startsWith('-') ? n.slice(1) : '(-' + n + ')');
    }
    apply(fn) {
      try {
        const n = evaluate(this.expression);
        const rad = this.angle === 'DEG' ? n * Math.PI / 180 : n;
        const ops = {
          sin: () => Math.sin(rad), cos: () => Math.cos(rad), tan: () => Math.tan(rad),
          asin: () => (this.angle === 'DEG' ? 180 / Math.PI : 1) * Math.asin(n),
          acos: () => (this.angle === 'DEG' ? 180 / Math.PI : 1) * Math.acos(n),
          atan: () => (this.angle === 'DEG' ? 180 / Math.PI : 1) * Math.atan(n),
          sqrt: () => Math.sqrt(n), square: () => n * n, inverse: () => 1 / n,
          log: () => Math.log10(n), ln: () => Math.log(n), abs: () => Math.abs(n),
          factorial: () => factorial(n), negate: () => -n
        };
        if (!ops[fn]) return;
        const next = asPlain(ops[fn]());
        this.history = `${fn}(${this.expression})`;
        this.expression = next;
        this.finished = true;
        this.error = '';
      } catch (e) { this.error = e.message; }
    }
    equals() {
      try {
        const result = asPlain(evaluate(this.expression));
        this.history = this.expression + ' =';
        this.expression = result;
        this.finished = true;
        this.error = '';
      } catch (e) { this.error = e.message; }
    }
    press(key) {
      if (/^[0-9.]$/.test(key)) this.digit(key);
      else if (operators.includes(key)) this.operator(key);
      else if (key === '=') this.equals();
      else if (key === 'AC') this.clear();
      else if (key === 'CE') this.clearEntry();
      else if (key === 'BACK') this.backspace();
      else if (key === '%') this.percent();
      else if (key === '±') this.negate();
      else if (key === '(' || key === ')') this.paren(key);
      else if (key === 'π' || key === 'e') this.constant(key);
      else if (key === 'DEG') this.angle = this.angle === 'DEG' ? 'RAD' : 'DEG';
      else this.apply(key);
    }
  }
  return { Calculator, evaluate, factorial };
});
