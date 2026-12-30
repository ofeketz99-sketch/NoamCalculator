/* Noam calculation core: expression parser, evaluator, numeric calculus and the keypad editor.
   No DOM access, so the same file runs in the app and in the Node tests. */
(function (root, factory) {
  const need = (have, file) => have || (typeof require === 'function' ? require(file) : null);
  const api = factory(need(root.NoamMath, './mathtext.js'), need(root.NoamUnits, './units.js'));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Noam = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M, U) {
  'use strict';

  class CalcError extends Error {}
  const fail = message => { throw new CalcError(message); };
  const MSG = {
    syntax: 'ביטוי לא תקין',
    incomplete: 'ביטוי לא שלם',
    paren: 'סוגר מיותר',
    div0: 'חלוקה באפס',
    domain: 'מחוץ לתחום ההגדרה',
    overflow: 'התוצאה גדולה מדי',
    unknown: name => `לא מוגדר: ${name}`,
    args: name => `מספר ערכים שגוי ב־${name}`,
    noRoot: 'לא נמצא פתרון',
    diverge: 'החישוב לא מתכנס',
    limit: 'הגבול אינו קיים',
    infinite: 'הגבול אינסופי',
    reserved: name => `${name} הוא שם שמור`,
    depth: 'רקורסיה עמוקה מדי',
    integer: 'נדרש מספר שלם',
    unit: 'יחידה לא מוכרת',
    mixed: (a, b) => `היחידות לא מתאימות: ${a} ו־${b}`,
    bare: name => `${name} מקבל מספר בלי יחידה`,
    degrees: 'אי אפשר לחבר שתי טמפרטורות. את ההפרש כותבים ב־K'
  };
  const unitName = (d, seen = []) => U.isNone(d) ? 'מספר בלי יחידה' : (seen.find(u => U.same(u.dims, d)) || U.si(d)).text;

  /* ---------- constants ---------- */
  const ALIASES = { c0: 'c₀', c_0: 'c₀', g0: 'g₀', g_0: 'g₀', kB: 'k_B', NA: 'N_A', hbar: 'ℏ', eps0: 'ε₀', 'ε0': 'ε₀', 'ε_0': 'ε₀', mu0: 'μ₀', 'μ0': 'μ₀', 'μ_0': 'μ₀', 'σSB': 'σ_SB' };
  const CONSTANTS = {
    'π': { value: Math.PI, label: 'פאי' },
    'e': { value: Math.E, label: 'בסיס הלוגריתם הטבעי' },
    '∞': { value: Infinity, label: 'אינסוף (לגבולות, אינטגרלים וטורים)' },
    'c₀': { value: 299792458, unit: 'm/s', label: 'מהירות האור בריק' },
    'g₀': { value: 9.80665, unit: 'm/s²', label: 'תאוצת הנפילה החופשית' },
    'G': { value: 6.6743e-11, unit: 'N·m²/kg²', label: 'קבוע הכבידה' },
    'ℎ': { value: 6.62607015e-34, unit: 'J·s', label: 'קבוע פלאנק' },
    'ℏ': { value: 1.054571817e-34, unit: 'J·s', label: 'קבוע פלאנק המצומצם' },
    'k_B': { value: 1.380649e-23, unit: 'J/K', label: 'קבוע בולצמן' },
    'N_A': { value: 6.02214076e23, unit: '1/mol', label: 'מספר אבוגדרו' },
    'R_u': { value: 8.314462618, unit: 'J/(mol·K)', label: 'קבוע הגזים' },
    'V_m': { value: 22.41396954, unit: 'L/mol', label: 'נפח מולרי בתנאים תקניים' },
    'q_e': { value: 1.602176634e-19, unit: 'C', label: 'מטען היסודי' },
    'm_e': { value: 9.1093837015e-31, unit: 'kg', label: 'מסת האלקטרון' },
    'm_p': { value: 1.67262192369e-27, unit: 'kg', label: 'מסת הפרוטון' },
    'm_n': { value: 1.67492749804e-27, unit: 'kg', label: 'מסת הנייטרון' },
    'm_u': { value: 1.6605390666e-27, unit: 'kg', label: 'יחידת מסה אטומית' },
    'ε₀': { value: 8.8541878128e-12, unit: 'F/m', label: 'מקדם הדיאלקטריות של הריק' },
    'μ₀': { value: 1.25663706212e-6, unit: 'N/A²', label: 'מקדם הפרמאביליות של הריק' },
    'k_e': { value: 8.9875517923e9, unit: 'N·m²/C²', label: 'קבוע קולון' },
    'Faraday': { value: 96485.33212, unit: 'C/mol', label: 'קבוע פאראדיי' },
    'σ_SB': { value: 5.670374419e-8, unit: 'W/(m²·K⁴)', label: 'קבוע סטפן־בולצמן' },
    'atm': { value: 101325, unit: 'Pa', label: 'אטמוספירה אחת' }
  };
  const RESERVED = new Set(['π', 'e', '∞', 'Ans']);

  /* ---------- special functions ---------- */
  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function gamma(x) {
    if (Number.isInteger(x) && x <= 0) fail(MSG.domain);
    if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
    if (Number.isInteger(x) && x <= 171) return factorial(x - 1);
    x -= 1;
    let a = LANCZOS[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
  }
  function factorial(n) {
    if (!Number.isInteger(n)) return gamma(n + 1);
    if (n < 0) fail(MSG.domain);
    if (n > 170) fail(MSG.overflow);
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  function erf(x) {
    if (x < 0) return -erf(-x);
    if (x < 3) {
      let sum = x, term = x, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(sum)) {
        n++;
        term *= -x * x / n;
        sum += term / (2 * n + 1);
        if (n > 200) break;
      }
      return 2 / Math.sqrt(Math.PI) * sum;
    }
    return 1 - erfc(x);
  }
  function erfc(x) {
    if (x < 3) return 1 - erf(x);
    // continued fraction (modified Lentz)
    const tiny = 1e-300;
    let f = x, C = x, D = 0;
    for (let n = 1; n < 300; n++) {
      const an = n / 2;
      D = x + an * D; D = D === 0 ? tiny : D; D = 1 / D;
      C = x + an / C; C = C === 0 ? tiny : C;
      const delta = C * D;
      f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }
  const normcdf = (x, mu = 0, sigma = 1) => {
    if (sigma <= 0) fail(MSG.domain);
    const z = (x - mu) / (sigma * Math.SQRT2);
    return z < 0 ? 0.5 * erfc(-z) : 1 - 0.5 * erfc(z);
  };
  const normpdf = (x, mu = 0, sigma = 1) => {
    if (sigma <= 0) fail(MSG.domain);
    return Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));
  };
  function invnorm(p, mu = 0, sigma = 1) {
    if (!(p > 0 && p < 1) || sigma <= 0) fail(MSG.domain);
    let lo = -40, hi = 40, z = 0;
    for (let i = 0; i < 200; i++) {
      const c = normcdf(z) - p;
      if (Math.abs(c) < 1e-16) break;
      if (c > 0) hi = z; else lo = z;
      const step = c / normpdf(z);
      let next = z - step;
      if (!(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - z) < 1e-15) { z = next; break; }
      z = next;
    }
    return mu + sigma * z;
  }
  function combinations(n, r) {
    if (!Number.isInteger(n) || !Number.isInteger(r)) fail(MSG.integer);
    if (r < 0 || n < 0 || r > n) return 0;
    r = Math.min(r, n - r);
    let c = 1;
    for (let i = 1; i <= r; i++) c = c * (n - r + i) / i;
    return Math.round(c);
  }
  function permutations(n, r) {
    if (!Number.isInteger(n) || !Number.isInteger(r)) fail(MSG.integer);
    if (r < 0 || n < 0 || r > n) return 0;
    let p = 1;
    for (let i = 0; i < r; i++) p *= n - i;
    return p;
  }
  const binompdf = (n, p, k) => combinations(n, k) * p ** k * (1 - p) ** (n - k);
  const binomcdf = (n, p, k) => { let s = 0; for (let i = 0; i <= Math.floor(k); i++) s += binompdf(n, p, i); return Math.min(1, s); };
  const poissonpdf = (l, k) => {
    if (!Number.isInteger(k) || k < 0) fail(MSG.integer);
    return Math.exp(-l + k * Math.log(l) - Math.log(factorial(k)));
  };
  const poissoncdf = (l, k) => { let s = 0; for (let i = 0; i <= Math.floor(k); i++) s += poissonpdf(l, i); return Math.min(1, s); };
  const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const needIntegers = list => { if (!list.every(Number.isInteger)) fail(MSG.integer); return list; };

  /* ---------- statistics ---------- */
  const sorted = xs => [...xs].sort((a, b) => a - b);
  const mean = xs => { if (!xs.length) fail(MSG.args('mean')); return xs.reduce((a, b) => a + b, 0) / xs.length; };
  function median(xs) {
    if (!xs.length) fail(MSG.args('median'));
    const s = sorted(xs), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function quantile(xs, q) {
    const s = sorted(xs);
    const pos = (s.length - 1) * q, lo = Math.floor(pos);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo);
  }
  function variance(xs, sample) {
    if (xs.length < (sample ? 2 : 1)) fail(MSG.args(sample ? 'var' : 'varp'));
    const m = mean(xs);
    return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - (sample ? 1 : 0));
  }
  function modes(xs) {
    const counts = new Map();
    xs.forEach(x => counts.set(x, (counts.get(x) || 0) + 1));
    const top = Math.max(...counts.values());
    return top === 1 ? [] : sorted([...counts].filter(([, c]) => c === top).map(([x]) => x));
  }
  function regression(xs, ys) {
    if (xs.length !== ys.length || xs.length < 2) fail('נדרשות שתי רשימות באורך זהה');
    const mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    if (!sxx) fail(MSG.div0);
    const slope = sxy / sxx;
    return { slope, intercept: my - slope * mx, r: syy ? sxy / Math.sqrt(sxx * syy) : 1 };
  }

  /* ---------- finance ---------- */
  function npv(rate, flows) { return flows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0); }
  function irr(flows) {
    if (!flows.some(f => f > 0) || !flows.some(f => f < 0)) fail(MSG.noRoot);
    return findRoot(r => npv(r, flows), 0.1, { min: -0.9999, max: 1e6 });
  }

  /* ---------- chemistry ---------- */
  const ATOMIC_MASS = {
    H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18,
    Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078,
    Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38,
    Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
    Nb: 92.906, Mo: 95.95, Tc: 98, Ru: 101.07, Rh: 102.91, Pd: 106.42, Ag: 107.87, Cd: 112.41, In: 114.82, Sn: 118.71,
    Sb: 121.76, Te: 127.6, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33, La: 138.91, Ce: 140.12, Pr: 140.91, Nd: 144.24,
    Pm: 145, Sm: 150.36, Eu: 151.96, Gd: 157.25, Tb: 158.93, Dy: 162.5, Ho: 164.93, Er: 167.26, Tm: 168.93, Yb: 173.05,
    Lu: 174.97, Hf: 178.49, Ta: 180.95, W: 183.84, Re: 186.21, Os: 190.23, Ir: 192.22, Pt: 195.08, Au: 196.97, Hg: 200.59,
    Tl: 204.38, Pb: 207.2, Bi: 208.98, Po: 209, At: 210, Rn: 222, Fr: 223, Ra: 226, Ac: 227, Th: 232.04, Pa: 231.04,
    U: 238.03, Np: 237, Pu: 244
  };
  /* Parses formulas such as H2SO4, Ca(OH)2, CuSO4·5H2O and returns element counts. */
  function parseChemical(formula) {
    const text = String(formula).replace(/\s/g, '');
    if (!text) fail('יש להזין נוסחה כימית');
    const total = {};
    text.split(/[·.*•]/).forEach(part => {
      const lead = /^(\d+)/.exec(part);
      const multiplier = lead ? Number(lead[1]) : 1;
      let i = lead ? lead[1].length : 0;
      const stack = [{}];
      while (i < part.length) {
        const ch = part[i];
        if (ch === '(' || ch === '[') { stack.push({}); i++; continue; }
        if (ch === ')' || ch === ']') {
          if (stack.length < 2) fail('סוגריים לא מאוזנים בנוסחה');
          i++;
          const num = /^\d+/.exec(part.slice(i));
          const n = num ? Number(num[0]) : 1;
          if (num) i += num[0].length;
          const group = stack.pop(), top = stack[stack.length - 1];
          for (const el in group) top[el] = (top[el] || 0) + group[el] * n;
          continue;
        }
        const m = /^([A-Z][a-z]?)(\d*)/.exec(part.slice(i));
        if (!m || !(m[1] in ATOMIC_MASS)) fail(`יסוד לא מוכר: ${part.slice(i, i + 2)}`);
        const top = stack[stack.length - 1];
        top[m[1]] = (top[m[1]] || 0) + (m[2] ? Number(m[2]) : 1);
        i += m[0].length;
      }
      if (stack.length !== 1) fail('סוגריים לא מאוזנים בנוסחה');
      for (const el in stack[0]) total[el] = (total[el] || 0) + stack[0][el] * multiplier;
    });
    return total;
  }
  const molarMass = formula => Object.entries(parseChemical(formula)).reduce((s, [el, n]) => s + ATOMIC_MASS[el] * n, 0);

  /* ---------- numeric methods ---------- */
  const isNum = Number.isFinite;
  const roundSig = (v, digits) => (v === 0 || !isNum(v)) ? v : Number(v.toPrecision(digits));

  /* Richardson extrapolation over a shrinking step (Ridders' scheme). */
  function extrapolate(estimate, h, ratio, growth) {
    const N = 12, table = Array.from({ length: N }, () => []);
    table[0][0] = estimate(h);
    let best = table[0][0], err = Infinity;
    for (let i = 1; i < N; i++) {
      h /= ratio;
      table[0][i] = estimate(h);
      let fac = growth;
      for (let j = 1; j <= i; j++) {
        table[j][i] = (table[j - 1][i] * fac - table[j - 1][i - 1]) / (fac - 1);
        fac *= growth;
        const e = Math.max(Math.abs(table[j][i] - table[j - 1][i]), Math.abs(table[j][i] - table[j - 1][i - 1]));
        if (e <= err) { err = e; best = table[j][i]; }
      }
      if (Math.abs(table[i][i] - table[i - 1][i - 1]) >= 2 * err) break;
    }
    return { value: best, error: err };
  }
  function safeStep(f, x, h) {
    const ok = t => { try { return isNum(f(t)); } catch { return false; } };
    while (h > 1e-9 * Math.max(1, Math.abs(x)) && !(ok(x + h) && ok(x - h))) h /= 10;
    if (!(ok(x + h) && ok(x - h))) fail(MSG.domain);
    return h;
  }
  function derivative(f, x) {
    const h = safeStep(f, x, 0.1 * Math.max(1, Math.abs(x)));
    return extrapolate(s => (f(x + s) - f(x - s)) / (2 * s), h, 1.4, 1.96).value;
  }
  function secondDerivative(f, x) {
    const h = safeStep(f, x, 0.2 * Math.max(1, Math.abs(x)));
    const fx = f(x);
    return extrapolate(s => (f(x + s) - 2 * fx + f(x - s)) / (s * s), h, 1.4, 1.96).value;
  }

  const XGK = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440,
    0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
  const WGK = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919,
    0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
  const WG = [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388];
  function kronrod(f, a, b) {
    const c = (a + b) / 2, h = (b - a) / 2, fc = f(c);
    let k = fc * WGK[7], g = fc * WG[3];
    for (let j = 0; j < 7; j++) {
      const s = f(c - h * XGK[j]) + f(c + h * XGK[j]);
      k += WGK[j] * s;
      if (j % 2 === 1) g += WG[(j - 1) / 2] * s;
    }
    return { value: k * h, error: Math.abs((k - g) * h) };
  }
  function integrate(f, a, b) {
    if (a === b) return 0;
    if (a > b) return -integrate(f, b, a);
    let g = f;
    if (a === -Infinity && b === Infinity) { g = t => { const d = 1 - t * t; return f(t / d) * (1 + t * t) / (d * d); }; a = -1; b = 1; }
    else if (b === Infinity) { const a0 = a; g = t => f(a0 + t / (1 - t)) / ((1 - t) * (1 - t)); a = 0; b = 1; }
    else if (a === -Infinity) { const b0 = b; g = t => f(b0 - (1 - t) / t) / (t * t); a = 0; b = 1; }
    let calls = 0;
    const checked = x => {
      if (++calls > 400000) fail(MSG.diverge);
      const v = g(x);
      if (!isNum(v)) fail(Number.isNaN(v) ? MSG.domain : MSG.diverge);
      return v;
    };
    const first = kronrod(checked, a, b);
    const tol = 1e-12 * Math.max(1, Math.abs(first.value));
    const parts = [{ a, b, ...first }];
    let total = first.value, error = first.error;
    while (error > tol && parts.length < 4000) {
      parts.sort((p, q) => q.error - p.error);
      const worst = parts.shift();
      const m = (worst.a + worst.b) / 2;
      const left = kronrod(checked, worst.a, m), right = kronrod(checked, m, worst.b);
      parts.push({ a: worst.a, b: m, ...left }, { a: m, b: worst.b, ...right });
      total = parts.reduce((s, p) => s + p.value, 0);
      error = parts.reduce((s, p) => s + p.error, 0);
      if (worst.b - worst.a < 1e-13 * Math.max(1, Math.abs(m))) break;
    }
    if (error > 1e-6 * Math.max(1, Math.abs(total))) fail(MSG.diverge);
    return total;
  }
  function series(f, from, to, multiply) {
    if (!Number.isInteger(from) || (to !== Infinity && !Number.isInteger(to))) fail(MSG.integer);
    if (to - from > 1e6 && to !== Infinity) fail(MSG.diverge);
    let acc = multiply ? 1 : 0;
    if (to !== Infinity) { for (let n = from; n <= to; n++) acc = multiply ? acc * f(n) : acc + f(n); return acc; }
    if (multiply) fail(MSG.diverge);
    const N = 2000, sums = [];
    let quiet = 0, n = from;
    for (; n < from + N; n++) {
      const t = f(n);
      acc += t;
      sums.push(acc);
      quiet = Math.abs(t) <= 1e-17 * Math.abs(acc) ? quiet + 1 : 0;
      if (quiet >= 8) return acc;
    }
    const terms = [f(n - 3), f(n - 2), f(n - 1)];
    if (terms[0] * terms[1] < 0 && terms[1] * terms[2] < 0) {
      // alternating: repeated averaging of the last partial sums
      let row = sums.slice(-30);
      while (row.length > 1) row = row.slice(1).map((s, i) => (s + row[i]) / 2);
      return row[0];
    }
    // monotone tail: Euler–Maclaurin estimate
    const tail = integrate(f, n, Infinity) + f(n) / 2 - derivative(f, n) / 12;
    if (!isNum(tail)) fail(MSG.diverge);
    return acc + tail;
  }
  function limit(f, a) {
    if (a === Infinity || a === -Infinity) {
      const s = a > 0 ? 1 : -1;
      return limitSided(u => f(s / u), 0, true);
    }
    return limitSided(f, a);
  }
  function limitSided(f, a, onlySide) {
    const side = dir => {
      try {
        const values = [];
        for (let k = 1; k <= 7; k++) values.push(f(a + dir * 10 ** -k));
        if (values.slice(-3).every(v => Math.abs(v) > 1e4) && values.slice(-3).every((v, i, arr) => i === 0 || Math.abs(v) > Math.abs(arr[i - 1]))) {
          return { infinite: Math.sign(values[values.length - 1]) };
        }
        const r = extrapolate(h => { const v = f(a + dir * h); if (!isNum(v)) throw 0; return v; }, 0.05, 2, 2);
        return { value: r.value, error: r.error };
      } catch { return null; }
    };
    const right = side(1), left = onlySide ? right : side(-1);
    const sides = [right, left].filter(Boolean);
    if (!sides.length) fail(MSG.limit);
    if (sides.some(s => s.infinite)) {
      if (sides.every(s => s.infinite === sides[0].infinite)) fail(MSG.infinite);
      fail(MSG.limit);
    }
    const [p, q] = [right || left, left || right];
    if (Math.abs(p.value - q.value) > 1e-6 * Math.max(1, Math.abs(p.value))) fail(MSG.limit);
    return roundSig((p.value + q.value) / 2, 10);
  }
  /* Root finding: scans for sign changes and refines with bisection, falling back to Newton's method. */
  function findRoot(g, guess = 1, range = {}) {
    const val = x => { try { const v = g(x); return isNum(v) ? v : NaN; } catch { return NaN; } };
    const lo = range.min ?? -Infinity, hi = range.max ?? Infinity;
    const inRange = x => x >= lo && x <= hi;
    const g0 = val(guess);
    if (g0 === 0) return guess;
    const pts = new Set([guess, 0]);
    for (let k = -40; k <= 48; k++) {
      const s = 10 ** (k / 4);
      [s, -s, guess + s, guess - s].forEach(x => pts.add(x));
    }
    const xs = [...pts].filter(inRange).sort((a, b) => a - b);
    const ys = xs.map(val);
    const roots = [];
    for (let i = 0; i < xs.length; i++) {
      if (ys[i] === 0) roots.push(xs[i]);
      if (i && isNum(ys[i]) && isNum(ys[i - 1]) && ys[i] * ys[i - 1] < 0) {
        let a = xs[i - 1], b = xs[i], fa = ys[i - 1];
        for (let it = 0; it < 200; it++) {
          const m = (a + b) / 2, fm = val(m);
          if (!isNum(fm)) break;
          if (fm === 0 || b - a <= 2e-16 * Math.max(1, Math.abs(m))) { a = b = m; break; }
          if (fa * fm < 0) b = m; else { a = m; fa = fm; }
        }
        const r = (a + b) / 2, scale = Math.max(Math.abs(ys[i - 1]), Math.abs(ys[i]));
        if (Math.abs(val(r)) <= 1e-7 * scale) roots.push(r);
      }
    }
    if (!roots.length) {
      // Newton from the guess and from the sample with the smallest |g|
      const starts = [guess, 1, 0.5];
      let best = 0;
      ys.forEach((y, i) => { if (isNum(y) && (!isNum(ys[best]) || Math.abs(y) < Math.abs(ys[best]))) best = i; });
      if (xs.length) starts.push(xs[best]);
      for (const start of starts) {
        let x = start;
        for (let it = 0; it < 100 && isNum(x); it++) {
          const fx = val(x);
          if (Math.abs(fx) < 1e-14) break;
          const h = 1e-7 * Math.max(1, Math.abs(x));
          const d = (val(x + h) - val(x - h)) / (2 * h);
          if (!isNum(d) || d === 0) { x = NaN; break; }
          x -= fx / d;
        }
        if (isNum(x) && inRange(x) && Math.abs(val(x)) < 1e-9) { roots.push(x); break; }
      }
    }
    if (!roots.length) fail(MSG.noRoot);
    const positive = roots.filter(r => r >= 0);
    const pool = range.preferGuess || !positive.length ? roots : positive;
    pool.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess));
    return roundSig(pool[0], 13);
  }

  /* ---------- tokenizer ---------- */
  const INVERSE_NAMES = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };
  const ID_BODY = /^[A-Za-zα-ωΑ-Ωϑϕℎℏ_][A-Za-z0-9α-ωΑ-Ωϑϕℎℏ_₀-₉]*/;
  function tokenize(src, isWord) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      const rest = src.slice(i);
      let m;
      if ((m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ[+\-−]?\d+|e[\-−]?\d+(?![A-Za-z(]))?/.exec(rest))) {
        tokens.push({ t: 'num', v: Number(m[0].replace('ᴇ', 'e').replace('−', '-')) });
        i += m[0].length;
        const u = U.after(src, i, isWord);
        if (u) { tokens.push({ t: 'unit', u: u.u }); i = u.e; }
        continue;
      }
      if (ch === '→') {
        const from = i + 1 + /^\s*/.exec(src.slice(i + 1))[0].length, u = U.read(src, from);
        if (!u) fail(MSG.unit);
        tokens.push({ t: 'to', u: u.u }); i = u.e; continue;
      }
      if ((m = /^d(²?)\/d([A-Za-z])\1(?=\s*\()/.exec(rest))) {
        tokens.push({ t: 'id', v: m[1] ? 'd²/d' : 'd/d', bound: m[2] }); i += m[0].length; continue;
      }
      if ((m = /^"([^"]*)"?/.exec(rest))) { tokens.push({ t: 'str', v: m[1] }); i += m[0].length; continue; }
      if (rest.startsWith('⁻¹')) { tokens.push({ t: 'post', v: '⁻¹' }); i += 2; continue; }
      if (rest.startsWith('ⁿ√')) { tokens.push({ t: 'id', v: 'ⁿ√' }); i += 2; continue; }
      if (ch === '∫' || ch === '∞') { tokens.push({ t: 'id', v: ch }); i++; continue; }
      if ((m = ID_BODY.exec(rest))) {
        let name = m[0];
        i += name.length;
        if (INVERSE_NAMES[name] && src.startsWith('⁻¹', i)) { name = INVERSE_NAMES[name]; i += 2; }
        if (name === 'pi') name = 'π';
        // "sinx" → sin x, "lnx" → ln x when the whole word is not a known name
        if (!isWord(name) && !/^[A-Z]/.test(name)) {
          const prefix = ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'log', 'ln', 'sqrt', 'exp', 'abs']
            .find(f => name.startsWith(f) && name.length > f.length);
          if (prefix) {
            tokens.push({ t: 'id', v: prefix });
            i -= name.length - prefix.length;
            continue;
          }
        }
        tokens.push({ t: 'id', v: name });
        continue;
      }
      if (rest.startsWith('**')) { tokens.push({ t: 'op', v: '^' }); i += 2; continue; }
      const OPS = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '×': '*', '·': '*', '/': '/', '÷': '/', '⁄': '/', '^': '^', '(': '(', ')': ')', ',': ',', ';': ',', '=': '=', '√': '√', '∛': '∛' };
      if (ch in OPS) { tokens.push({ t: 'op', v: OPS[ch] }); i++; continue; }
      if ('!²³%°'.includes(ch)) { tokens.push({ t: 'post', v: ch }); i++; continue; }
      fail(`${MSG.syntax}: ${ch}`);
    }
    return tokens;
  }

  /* ---------- parser ---------- */
  function parse(src, isWord = () => false) {
    const tokens = tokenize(src, isWord);
    if (!tokens.length) fail(MSG.incomplete);
    let p = 0, raised = false;       // raised: in an exponent, where 10^5 km leaves the unit to the whole power
    const peek = () => tokens[p];
    const isOp = v => peek() && peek().t === 'op' && peek().v === v;
    const startsOperand = tok => tok && (tok.t === 'num' || tok.t === 'id' || tok.t === 'str' ||
      (tok.t === 'op' && (tok.v === '(' || tok.v === '√' || tok.v === '∛')));
    const close = () => { if (isOp(')')) p++; else if (peek()) fail(MSG.syntax); };

    function equation() {
      const node = sides();
      if (!peek() || peek().t !== 'to') return node;
      const { u } = tokens[p++];
      return node.type === 'eq' ? { ...node, right: { type: 'to', arg: node.right, u } } : { type: 'to', arg: node, u };
    }
    function sides() {
      const left = expr();
      if (isOp('=')) { p++; return { type: 'eq', left, right: expr() }; }
      return left;
    }
    function expr() {
      let node = term();
      while (isOp('+') || isOp('-')) {
        const op = tokens[p++].v;
        const right = term();
        node = right.type === 'pct' ? { type: 'pctadd', op, left: node, pct: right.arg } : { type: 'bin', op, left: node, right };
      }
      return node;
    }
    function term() {
      let node = unary();
      for (;;) {
        if (isOp('*') || isOp('/')) { const op = tokens[p++].v; node = { type: 'bin', op, left: node, right: unary() }; }
        else if (startsOperand(peek())) node = { type: 'bin', op: '*', left: node, right: power(), implicit: true };
        else return node;
      }
    }
    function unary() {
      if (isOp('-')) {
        p++;
        const arg = unary();
        // −5 °C is five below zero, not the opposite of a warm day
        return arg.type === 'unit' && arg.u.o ? { ...arg, arg: { type: 'neg', arg: arg.arg } } : { type: 'neg', arg };
      }
      if (isOp('+')) { p++; return unary(); }
      return power();
    }
    function power() {
      const base = postfix();
      if (isOp('^')) {
        p++;
        const was = raised;
        raised = true;
        const right = unary();
        raised = was;
        const node = { type: 'bin', op: '^', left: base, right };
        return !raised && peek() && peek().t === 'unit' ? { type: 'unit', arg: node, u: tokens[p++].u } : node;
      }
      return base;
    }
    function postfix() {
      let node = primary();
      while (peek() && peek().t === 'post') {
        const v = tokens[p++].v;
        node = v === '%' ? { type: 'pct', arg: node } : { type: 'post', op: v, arg: node };
      }
      return node;
    }
    function primary() {
      const tok = peek();
      if (!tok) fail(MSG.incomplete);
      if (tok.t === 'num') {
        p++;
        const num = { type: 'num', v: tok.v }, unit = () => peek() && peek().t === 'unit' && !raised;
        if (!unit()) return num;
        let node = { type: 'unit', arg: num, u: tokens[p++].u };
        // 1 h 30 min is one length of time
        while (peek() && peek().t === 'num' && tokens[p + 1]?.t === 'unit' && !node.u?.o && U.same(tokens[p + 1].u.dims, (node.u || node.last).dims)) {
          const last = tokens[p + 1].u;
          node = { type: 'group', last, arg: { type: 'bin', op: '+', left: node, right: { type: 'unit', arg: { type: 'num', v: tokens[p].v }, u: last } } };
          p += 2;
        }
        return node;
      }
      if (tok.t === 'unit' || tok.t === 'to') fail(MSG.syntax);
      if (tok.t === 'str') { p++; return { type: 'str', v: tok.v }; }
      if (tok.t === 'op' && tok.v === '(') {
        p++;
        if (isOp(')')) fail(MSG.incomplete);
        const was = raised;
        raised = false;
        const inner = expr();
        raised = was;
        close();
        return { type: 'group', arg: inner };
      }
      if (tok.t === 'op' && (tok.v === '√' || tok.v === '∛')) {
        p++;
        const name = tok.v === '√' ? 'sqrt' : 'cbrt';
        return { type: 'call', name, args: [isOp('(') ? primary() : postfix()] };
      }
      if (tok.t === 'id') {
        p++;
        if (isOp('(')) {
          p++;
          const args = [];
          if (!isOp(')') && peek()) {
            args.push(equation());
            while (isOp(',')) { p++; args.push(equation()); }
          }
          close();
          return { type: 'call', name: tok.v, bound: tok.bound, args };
        }
        if (UNARY_PREFIX.has(tok.v) && startsOperand(peek())) return { type: 'call', name: tok.v, args: [postfix()] };
        return { type: 'var', name: tok.v };
      }
      if (tok.t === 'op' && tok.v === ')') fail(MSG.paren);
      fail(MSG.syntax);
    }
    const tree = equation();
    if (p < tokens.length) fail(isOp(')') ? MSG.paren : MSG.syntax);
    return tree;
  }
  const UNARY_PREFIX = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'ln', 'log', 'sqrt', 'exp', 'abs']);

  /* ---------- built-in functions ---------- */
  const DEG = Math.PI / 180;
    function builtins(engine) {
    const toRad = x => engine.angle === 'DEG' ? x * DEG : x;
    const fromRad = x => Number((engine.angle === 'DEG' ? x / DEG : x).toPrecision(15));
    const cleanTrig = (v, x) => (Math.abs(v) < 1e-14 && Math.abs(x) > 1e-6) ? 0 : Number(v.toPrecision(15));
    const quarter = x => { const r = ((x % 360) + 360) % 360; return r % 90 === 0 ? r / 90 : -1; };
    const sin = x => {
      if (engine.angle === 'DEG' && quarter(x) >= 0) return [0, 1, 0, -1][quarter(x)];
      return cleanTrig(Math.sin(toRad(x)), x);
    };
    const cos = x => {
      if (engine.angle === 'DEG' && quarter(x) >= 0) return [1, 0, -1, 0][quarter(x)];
      return cleanTrig(Math.cos(toRad(x)), x);
    };
    const tan = x => {
      const q = engine.angle === 'DEG' ? quarter(x) : -1;
      if (q === 0 || q === 2) return 0;
      if (q === 1 || q === 3) fail(MSG.domain);
      return cleanTrig(Math.tan(toRad(x)), x);
    };
    const recip = fn => x => { const v = fn(x); if (v === 0) fail(MSG.domain); return 1 / v; };
    const inRange = (fn, a, b) => x => { if (x < a || x > b) fail(MSG.domain); return fn(x); };
    const positive = fn => x => { if (x <= 0) fail(MSG.domain); return fn(x); };
    const list = fn => (...xs) => fn(xs);
    const root = (x, n) => {
      if (n === 0) fail(MSG.domain);
      if (x < 0) { if (Number.isInteger(n) && n % 2) return -Math.pow(-x, 1 / n); fail(MSG.domain); }
      // the whole root when there is one: ⁴√81 is 3, not 3.0000000000000004
      const r = Math.pow(x, 1 / n), near = Math.round(r);
      return Number.isInteger(n) && n > 0 && Math.pow(near, n) === x ? near : r;
    };
    return {
      sin: [sin, 1], cos: [cos, 1], tan: [tan, 1],
      asin: [inRange(x => fromRad(Math.asin(x)), -1, 1), 1], acos: [inRange(x => fromRad(Math.acos(x)), -1, 1), 1],
      atan: [x => fromRad(Math.atan(x)), 1], atan2: [(y, x) => fromRad(Math.atan2(y, x)), 2],
      sec: [recip(cos), 1], csc: [recip(sin), 1], cot: [recip(tan), 1],
      sinh: [Math.sinh, 1], cosh: [Math.cosh, 1], tanh: [Math.tanh, 1],
      asinh: [Math.asinh, 1], acosh: [inRange(Math.acosh, 1, Infinity), 1], atanh: [inRange(Math.atanh, -1, 1), 1],
      ln: [positive(Math.log), 1], log2: [positive(Math.log2), 1],
      log: [(x, b) => {
        if (x <= 0 || (b !== undefined && (b <= 0 || b === 1))) fail(MSG.domain);
        return b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b);
      }, 1, 2],
      exp: [Math.exp, 1],
      sqrt: [x => { if (x < 0) fail(MSG.domain); return Math.sqrt(x); }, 1],
      cbrt: [Math.cbrt, 1],
      root: [root, 2], 'ⁿ√': [(n, x) => root(x, n), 2],
      abs: [Math.abs, 1], sign: [Math.sign, 1], floor: [Math.floor, 1], ceil: [Math.ceil, 1],
      round: [(x, n = 0) => { const f = 10 ** n; return Math.round(x * f) / f; }, 1, 2],
      int: [Math.trunc, 1], frac: [x => x - Math.trunc(x), 1],
      mod: [(a, b) => { if (b === 0) fail(MSG.div0); return ((a % b) + b) % b; }, 2],
      gcd: [list(xs => needIntegers(xs).reduce(gcd2)), 1, Infinity],
      lcm: [list(xs => needIntegers(xs).reduce((a, b) => Math.abs(a * b) / gcd2(a, b))), 1, Infinity],
      fact: [factorial, 1], gamma: [gamma, 1],
      nCr: [combinations, 2], nPr: [permutations, 2],
      min: [list(xs => Math.min(...xs)), 1, Infinity], max: [list(xs => Math.max(...xs)), 1, Infinity],
      sum: [list(xs => xs.reduce((a, b) => a + b, 0)), 1, Infinity],
      mean: [list(mean), 1, Infinity], median: [list(median), 1, Infinity],
      var: [list(xs => variance(xs, true)), 2, Infinity], varp: [list(xs => variance(xs, false)), 1, Infinity],
      stdev: [list(xs => Math.sqrt(variance(xs, true))), 2, Infinity], stdevp: [list(xs => Math.sqrt(variance(xs, false))), 1, Infinity],
      hypot: [Math.hypot, 1, Infinity],
      normpdf: [normpdf, 1, 3], normcdf: [normcdf, 1, 3], invnorm: [invnorm, 1, 3],
      binompdf: [binompdf, 3], binomcdf: [binomcdf, 3],
      poissonpdf: [poissonpdf, 2], poissoncdf: [poissoncdf, 2],
      erf: [erf, 1],
      deg: [x => x / DEG, 1], rad: [x => x * DEG, 1],
      rand: [() => Math.random(), 0], randint: [(a, b) => a + Math.floor(Math.random() * (b - a + 1)), 2],
      npv: [(rate, ...flows) => npv(rate, flows), 2, Infinity],
      irr: [list(irr), 2, Infinity],
      pmt: [(rate, n, pv, fv = 0) => rate === 0 ? -(pv + fv) / n : -(rate * (pv * (1 + rate) ** n + fv)) / ((1 + rate) ** n - 1), 3, 4],
      fv: [(rate, n, pmt, pv = 0) => rate === 0 ? -(pv + pmt * n) : -(pv * (1 + rate) ** n + pmt * ((1 + rate) ** n - 1) / rate), 3, 4],
      pv: [(rate, n, pmt, fv = 0) => rate === 0 ? -(fv + pmt * n) : -(fv + pmt * ((1 + rate) ** n - 1) / rate) / (1 + rate) ** n, 3, 4]
    };
  }
  const LAZY = new Set(['d/d', 'd²/d', 'diff', '∫', 'integral', 'Σ', 'Π', 'lim', 'solve', 'molar']);
  const BOUND_PREFERENCE = ['x', 't', 'n', 'k', 'i', 'u', 'θ', 'y', 'z'];

  /* ---------- engine ---------- */
  class Engine {
    constructor() {
      this.vars = new Map();
      this.funcs = new Map();
      this.angle = 'DEG';
      this.ans = 0;
      this.ansUnit = null;       // the unit it was read in, as text
      this.units = new Map();    // name → { v, text }: the unit a variable is read in; its value is kept in SI
      this.si = false;           // a calculation with units is worked out in SI throughout
      this.fns = builtins(this);
      this.depth = 0;
    }
    isFunctionName(name) { return name in this.fns || LAZY.has(name) || this.funcs.has(name); }
    /* A constant by the name a keyboard can write: c0 for c₀. Letters the person gave values
       to come first: with k and B defined, kB is their product. */
    aliasOf(name) {
      const c = Object.hasOwn(ALIASES, name) ? ALIASES[name] : null;
      return c && !this.vars.has(name) && ![...name].every(ch => this.vars.has(ch)) ? c : null;
    }
    /* A variable's value (in SI when it has a unit) and the unit it is read in. */
    setVar(name, value, unit = null) {
      this.vars.set(name, value);
      if (unit) this.units.set(name, { v: value, text: unit }); else this.units.delete(name);
    }
    unitOf(name) {
      const u = this.units.get(name);
      return u && this.vars.has(name) && Object.is(this.vars.get(name), u.v) ? U.parse(u.text) : null;
    }
    // km where a number cannot stand right before it, as in ½ km, when it is nobody's letter
    unitWord(name, scope) {
      return U.ATTACHED.has(name) && !this.isKnownName(name, scope) && !this.splitName(name, scope) ? U.parse(name) : null;
    }
    isKnownName(name, scope) {
      return (scope && scope.has(name)) || name === 'Ans' || this.vars.has(name) || name in CONSTANTS || !!this.aliasOf(name);
    }
    splitName(name, scope) {
      // "xy" → x·y, "πr" → π·r: greedy split into known names, longest first
      const memo = new Map();
      const walk = start => {
        if (start === name.length) return [];
        if (memo.has(start)) return memo.get(start);
        let found = null;
        for (let end = name.length; end > start && !found; end--) {
          const part = name.slice(start, end);
          if (this.isKnownName(part, scope)) { const tail = walk(end); if (tail) found = [part, ...tail]; }
        }
        memo.set(start, found);
        return found;
      };
      return walk(0);
    }
    lookup(name, scope) {
      if (scope && scope.has(name)) return scope.get(name);
      if (name === 'Ans') return this.ans;
      if (this.vars.has(name)) return this.vars.get(name);
      const constant = name in CONSTANTS ? name : this.aliasOf(name);
      if (constant) return CONSTANTS[constant].value * (this.si && CONSTANTS[constant].unit ? U.parse(CONSTANTS[constant].unit).f : 1);
      const parts = name.length > 1 && this.splitName(name, scope);
      if (parts) return parts.reduce((acc, part) => acc * this.lookup(part, scope), 1);
      if (this.unitWord(name, scope)) return U.parse(name).f;
      fail(MSG.unknown(name));
    }
    parse(src) { return parse(src, name => this.isFunctionName(name) || this.isKnownName(name)); }
    evaluate(src, scope) { return this.quantity(src, scope).value; }
    /* { value, unit }: a calculation with units in it comes out in SI, with the unit it reads best in
       (unit is null where there is none). units gives the units of the letters in scope. */
    quantity(src, scope, units) {
      const node = typeof src === 'string' ? this.parse(src) : src;
      if (node.type === 'eq') fail('סימן = מתאים רק למשוואה או להגדרה');
      const c = this.context(scope, units);
      c.seen = this.unitsIn(node, c);
      if (!c.seen.length) return { value: this.check(this.ev(node, scope)), unit: null };
      const dims = this.dims(node, c);
      return { value: this.inSI(() => this.check(this.ev(node, scope))), unit: this.unitFor(node, dims, c) };
    }
    inSI(fn) {
      const was = this.si;
      this.si = true;
      try { return fn(); } finally { this.si = was; }
    }
    /* ---- units ----
       The numbers are worked out by ev() as always; beside it dims() follows the powers of the
       basic units through the same tree, and says when two things cannot be added. */
    context(scope, units) {
      const c = { units: new Map(), scope: scope || new Map(), open: null };
      for (const n of c.scope.keys()) c.units.set(n, units?.get(n) || null);
      return c;
    }
    // each name in a name: xy may be x·y
    partsOf(name, c) { return c.units.has(name) || this.isKnownName(name) ? [name] : this.splitName(name, c.scope) || [name]; }
    unitOfName(name, c) {
      if (c.units.has(name)) return c.units.get(name);
      if (name === 'Ans') return U.parse(this.ansUnit);
      if (this.vars.has(name)) return this.unitOf(name);
      return this.unitWord(name, c.scope);
    }
    // the units written in a calculation, in their order
    unitsIn(node, c, out = []) {
      if (!node || typeof node !== 'object') return out;
      if (node.type === 'to') out.push(node.u);
      if (node.type === 'var') for (const n of this.partsOf(node.name, c)) { const u = this.unitOfName(n, c); if (u) out.push(u); }
      if (node.type === 'call' && !(node.name in this.fns) && !this.funcs.has(node.name)) for (const n of this.partsOf(node.name, c)) { const u = this.unitOfName(n, c); if (u) out.push(u); }
      if (node.type === 'call' && this.funcs.has(node.name) && (c.depth || 0) < 8) {
        const f = this.funcs.get(node.name), inner = { ...c, depth: (c.depth || 0) + 1, units: new Map(c.units) };
        f.params.forEach(p => inner.units.set(p, null));
        this.unitsIn(f.body, inner, out);
      }
      for (const key of ['left', 'right', 'arg', 'pct']) this.unitsIn(node[key], c, out);
      if (node.type === 'unit') out.push(node.u);
      (node.args || []).forEach(a => this.unitsIn(a, c, out));
      return out;
    }
    hasUnits(node, c = this.context()) { return this.unitsIn(node, c).length > 0; }
    unitFor(node, dims, c) {
      while (node.type === 'group') node = node.arg;
      return node.type === 'to' ? node.u : U.choose(dims, this.unitsIn(node, c), this.isDegrees(node, c));
    }
    // a temperature, as against a difference of two
    isDegrees(node, c) {
      const is = n => this.isDegrees(n, c);
      switch (node.type) {
        case 'unit': case 'to': return !!node.u.o;
        case 'var': return !!this.unitOfName(node.name, c)?.o;
        case 'group': return is(node.arg);
        case 'bin': return node.op === '+' ? is(node.left) !== is(node.right) : node.op === '-' && is(node.left) && !is(node.right);
        case 'call': return ['min', 'max', 'mean', 'median'].includes(node.name) && node.args.every(is);
      }
      return false;
    }
    /* c.open is the letter an equation is solved for: { name, dims }, its dims null until they
       are found. While they are not, a side that holds it comes with how many times (n). */
    dims(node, c) { return this.dimsOf(node, c).d; }
    dimsOf(node, c) {
      const none = { d: U.NONE, n: 0 }, of = n => this.dimsOf(n, c);
      const plain = (n, name) => { this.match(of(n), none, c, () => MSG.bare(name)); return none; };
      const scaled = (x, k) => ({ d: U.times(x.d, k), n: x.n * k });
      const both = (a, b, k = 1) => ({ d: U.plus(a.d, b.d, k), n: a.n + k * b.n });
      const alike = list => list.reduce((a, b) => this.match(a, b, c), of(node.args[0]));
      switch (node.type) {
        case 'num': case 'str': return none;
        case 'unit': plain(node.arg, 'יחידה'); return { d: node.u.dims, n: 0 };
        case 'to': return this.match(of(node.arg), { d: node.u.dims, n: 0 }, c);
        case 'group': case 'neg': return of(node.arg);
        case 'pct': return of(node.arg);
        case 'pctadd': plain(node.pct, '%'); return of(node.left);
        case 'var': return this.partsOf(node.name, c).reduce((sum, n) => both(sum, this.dimsOfName(n, c)), none);
        case 'post': {
          const k = { '²': 2, '³': 3, '⁻¹': -1 }[node.op];
          return k ? scaled(of(node.arg), k) : plain(node.arg, node.op);
        }
        case 'eq': return this.match(of(node.left), of(node.right), c);
        case 'bin': {
          const a = of(node.left);
          if (node.op === '^') {
            plain(node.right, 'מעריך');
            if (U.isNone(a.d) && !a.n) return none;
            return scaled(a, this.inSI(() => this.ev(node.right, c.scope)));
          }
          const b = of(node.right);
          if (node.op === '*') return both(a, b);
          if (node.op === '/') return both(a, b, -1);
          if (node.op === '+' && this.isDegrees(node.left, c) && this.isDegrees(node.right, c)) fail(MSG.degrees);
          return this.match(a, b, c);
        }
        case 'call': {
          const { name, args } = node;
          if (this.funcs.has(name) && !c.units.has(name)) {
            const f = this.funcs.get(name);
            if (args.length !== f.params.length) fail(MSG.args(name));
            if ((c.deep || 0) > 50) fail(MSG.depth);
            const inner = { ...c, deep: (c.deep || 0) + 1, units: new Map(c.units), scope: new Map(c.scope), known: new Map(c.known || []) };
            f.params.forEach((p, i) => { inner.units.set(p, null); inner.known.set(p, of(args[i])); try { inner.scope.set(p, this.inSI(() => this.ev(args[i], c.scope))); } catch { inner.scope.set(p, 1); } });
            return this.dimsOf(f.body, inner);
          }
          if (LAZY.has(name)) return this.lazyDims(node, c);
          if (!(name in this.fns) || c.units.has(name) || this.vars.has(name)) {
            if (args.length !== 1) fail(MSG.unknown(name));
            return both(this.partsOf(name, c).reduce((sum, n) => both(sum, this.dimsOfName(n, c)), none), of(args[0]));
          }
          const power = n => this.inSI(() => this.ev(n, c.scope));
          switch (name) {
            case 'sqrt': return scaled(of(args[0]), 1 / 2);
            case 'cbrt': return scaled(of(args[0]), 1 / 3);
            case 'root': plain(args[1], name); return scaled(of(args[0]), 1 / power(args[1]));
            case 'ⁿ√': plain(args[0], name); return scaled(of(args[1]), 1 / power(args[0]));
            case 'abs': return of(args[0]);
            case 'min': case 'max': case 'sum': case 'mean': case 'median': case 'stdev': case 'stdevp': case 'hypot': case 'mod': return args.length ? alike(args.slice(1).map(of)) : none;
            case 'var': case 'varp': return scaled(alike(args.slice(1).map(of)), 2);
            case 'atan2': alike(args.slice(1).map(of)); return none;
            case 'sign': of(args[0]); return none;
          }
          args.forEach(a => plain(a, name));
          return none;
        }
      }
      return none;
    }
    dimsOfName(name, c) {
      if (c.open && c.open.name === name) return c.open.dims ? { d: c.open.dims, n: 0 } : { d: U.NONE, n: 1 };
      if (c.known?.has(name)) return c.known.get(name);
      if (c.units.has(name)) return { d: c.units.get(name)?.dims || U.NONE, n: 0 };
      const u = this.unitOfName(name, c);
      if (u) return { d: u.dims, n: 0 };
      const constant = this.vars.has(name) ? null : name in CONSTANTS ? name : this.aliasOf(name);
      return { d: constant && CONSTANTS[constant].unit ? U.parse(CONSTANTS[constant].unit).dims : U.NONE, n: 0 };
    }
    // Two things that are added or equal: the same dimensions, or what the open letter must have for them to be.
    match(a, b, c, message) {
      if (Math.abs(a.n - b.n) > 1e-9) { c.open.dims = U.times(U.plus(b.d, a.d, -1), 1 / (a.n - b.n)); return { d: U.plus(a.d, c.open.dims, a.n), n: 0 }; }
      if (!U.same(a.d, b.d)) fail(message ? message() : MSG.mixed(unitName(a.d, c.seen), unitName(b.d, c.seen)));
      return a;
    }
    lazyDims(node, c) {
      const { name, args } = node, none = { d: U.NONE, n: 0 };
      const bind = (v, x) => ({ ...c, units: new Map(c.units).set(v, null), scope: new Map(c.scope).set(v, 1), known: new Map(c.known || []).set(v, x) });
      const named = n => args.length === n && args[1].type === 'var';
      if (name === 'molar') return { d: U.parse('g/mol').dims, n: 0 };
      if (name === 'solve') {
        const v = args[1]?.type === 'var' && this.freeNames(args[0]).has(args[1].name) ? args[1].name : this.equationVariable(args[0], c.scope);
        return { d: this.openDims(args[0], v, c), n: 0 };
      }
      if (['d/d', 'd²/d', 'diff'].includes(name)) {
        const v = name === 'diff' ? args[1]?.name : node.bound, at = name === 'diff' ? args[2] : args[1];
        const x = at ? this.dimsOf(at, c) : this.dimsOfName(v, c), f = this.dimsOf(args[0], bind(v, x)), k = name === 'd²/d' ? 2 : 1;
        return { d: U.plus(f.d, x.d, -k), n: f.n - k * x.n };
      }
      if (args.length < 2) return none;
      if (name === 'lim') { const v = named(3) ? args[1].name : this.boundVariable(args[0], c.scope); return this.dimsOf(args[0], bind(v, this.dimsOf(args[args.length - 1], c))); }
      const v = named(4) ? args[1].name : this.boundVariable(args[0], c.scope, 'ΣΠ'.includes(name) ? 'n' : undefined);
      if ('ΣΠ'.includes(name)) { const f = this.dimsOf(args[0], bind(v, none)); if (name === 'Π' && !U.isNone(f.d)) fail(MSG.bare('Π')); return f; }
      const [a, b] = args.slice(-2), ends = [a, b].filter(x => !this.isInfinite(x)).map(x => this.dimsOf(x, c));
      const x = ends.length > 1 ? this.match(ends[0], ends[1], c) : ends[0] || none, f = this.dimsOf(args[0], bind(v, x));
      return { d: U.plus(f.d, x.d), n: f.n + x.n };
    }
    isInfinite(n) { while (n.type === 'neg' || n.type === 'group') n = n.arg; return n.type === 'var' && n.name === '∞'; }
    // The dimensions the letter v must have for the equation to stand.
    openDims(eq, v, c) {
      const open = { name: v, dims: null }, ctx = { ...c, units: new Map(c.units), scope: new Map(c.scope), open };
      ctx.units.delete(v);
      ctx.scope.set(v, 1);
      const whole = () => eq.type === 'eq' ? this.dimsOf(eq, ctx) : this.match(this.dimsOf(eq, ctx), { d: this.dimsOf(eq, ctx).d, n: 0 }, ctx);
      whole();
      if (open.dims) whole();      // and again, now that it is known, so that every part of it is checked
      return open.dims || U.NONE;
    }
    check(v) {
      if (Number.isNaN(v)) fail(MSG.domain);
      if (!isNum(v)) fail(MSG.overflow);
      return v;
    }
    ev(node, scope) {
      switch (node.type) {
        case 'num': return node.v;
        case 'str': fail('טקסט מתאים רק לנוסחה כימית: molar("H2O")');
        case 'group': case 'to': return this.ev(node.arg, scope);
        case 'unit': return U.toSI(this.ev(node.arg, scope), node.u);
        case 'var': return this.lookup(node.name, scope);
        case 'neg': return -this.ev(node.arg, scope);
        case 'pct': return this.ev(node.arg, scope) / 100;
        case 'pctadd': {
          const base = this.ev(node.left, scope), part = base * this.ev(node.pct, scope) / 100;
          return node.op === '+' ? base + part : base - part;
        }
        case 'post': {
          const x = this.ev(node.arg, scope);
          if (node.op === '!') return factorial(x);
          if (node.op === '²') return x * x;
          if (node.op === '³') return x * x * x;
          if (node.op === '⁻¹') { if (x === 0) fail(MSG.div0); return 1 / x; }
          if (node.op === '°') return this.angle === 'DEG' ? x : x * DEG;
          break;
        }
        case 'bin': {
          const a = this.ev(node.left, scope), b = this.ev(node.right, scope);
          let r;
          switch (node.op) {
            case '+': r = a + b; break;
            case '-': r = a - b; break;
            case '*': r = a * b; break;
            case '/': if (b === 0) fail(MSG.div0); r = a / b; break;
            case '^':
              if (a === 0 && b < 0) fail(MSG.div0);
              if (a < 0 && !Number.isInteger(b)) {
                const inv = 1 / b;
                if (Number.isInteger(Math.round(inv)) && Math.abs(inv - Math.round(inv)) < 1e-12 && Math.round(inv) % 2) { r = -Math.pow(-a, b); break; }
                fail(MSG.domain);
              }
              r = Math.pow(a, b); break;
          }
          if ((node.op === '+' || node.op === '-') && r !== 0 && Math.abs(r) < 1e-14 * Math.max(Math.abs(a), Math.abs(b))) r = 0;
          if (Number.isNaN(r)) fail(MSG.domain);
          return r;
        }
        case 'call': return this.call(node, scope);
        case 'eq': fail('סימן = מתאים רק למשוואה או להגדרה');
      }
      fail(MSG.syntax);
    }
    call(node, scope) {
      const { name, args } = node;
      if (LAZY.has(name)) return this.lazy(node, scope);
      const user = this.funcs.get(name);
      if (user && !(scope && scope.has(name))) {
        if (args.length !== user.params.length) fail(MSG.args(name));
        if (++this.depth > 200) { this.depth = 0; fail(MSG.depth); }
        try {
          const inner = new Map(scope || []);
          user.params.forEach((param, i) => inner.set(param, this.ev(args[i], scope)));
          return this.ev(user.body, inner);
        } finally { this.depth--; }
      }
      const builtin = this.fns[name];
      if (builtin && !(scope && scope.has(name)) && !this.vars.has(name)) {
        const [fn, min, max = min] = builtin;
        if (args.length < min || args.length > max) fail(MSG.args(name));
        return fn(...args.map(a => this.ev(a, scope)));
      }
      // a variable followed by parentheses multiplies: x(2+1)
      if (args.length === 1 && (this.isKnownName(name, scope) || this.splitName(name, scope))) {
        return this.lookup(name, scope) * this.ev(args[0], scope);
      }
      fail(MSG.unknown(name));
    }
    freeNames(node, out = new Set()) {
      if (!node || typeof node !== 'object') return out;
      if (node.type === 'var') {
        if (!(node.name in CONSTANTS) && node.name !== 'Ans') {
          out.add(node.name);
          if (node.name.length > 1) [...node.name].forEach(ch => out.add(ch));
        }
      }
      for (const key of ['left', 'right', 'arg', 'pct']) if (node[key]) this.freeNames(node[key], out);
      if (node.args) node.args.forEach(a => this.freeNames(a, out));
      return out;
    }
    /* The letters a calculation still needs a value for, in the order they stand: not the
       constants, not the letter an integral, a sum or a solve( runs over. */
    openNames(node) {
      const out = [], add = n => { if (!out.includes(n)) out.push(n); };
      const walk = (n, bound) => {
        if (!n || typeof n !== 'object') return;
        if (n.type === 'var') {
          if (bound.includes(n.name) || n.name === 'Ans' || (n.name in CONSTANTS && !this.vars.has(n.name)) || this.aliasOf(n.name) || this.unitWord(n.name)) return;
          if (n.name.length > 1 && !this.vars.has(n.name)) {
            if (this.splitName(n.name)) { [...new Set(n.name)].filter(c => this.vars.has(c) && !bound.includes(c)).forEach(add); return; }
            if (n.name.includes('π')) { n.name.split('π').filter(Boolean).forEach(add); return; }
          }
          add(n.name);
          return;
        }
        let inner = bound;
        if (n.type === 'call') {
          if (n.name === 'molar') return;
          if (LAZY.has(n.name)) {
            const explicit = n.args[1] && n.args[1].type === 'var' && n.args.length === { '∫': 4, integral: 4, 'Σ': 4, 'Π': 4, lim: 3, diff: 3 }[n.name];
            const by = n.bound || (explicit ? n.args[1].name
              : n.name === 'solve' ? (n.args[1]?.type === 'var' ? n.args[1].name : this.equationVariable(n.args[0]))
                : this.boundVariable(n.args[0], null, 'ΣΠ'.includes(n.name) ? 'n' : undefined));
            if (n.bound && n.args.length < 2) add(by);          // d/dx(f) is taken where x is now
            inner = [...bound, by];
            walk(n.args[0], inner);
            n.args.slice(1).forEach(a => walk(a, a.type === 'var' && a.name === by ? inner : bound));
            return;
          }
          if (!this.isFunctionName(n.name) && !bound.includes(n.name) && !(n.name in CONSTANTS)) add(n.name);   // x(2+1)
        }
        for (const key of ['left', 'right', 'arg', 'pct']) walk(n[key], inner);
        (n.args || []).forEach(a => walk(a, inner));
      };
      walk(node, []);
      return out;
    }
    boundVariable(node, scope, prefer) {
      const names = this.freeNames(node);
      if (prefer && names.has(prefer)) return prefer;
      const pick = BOUND_PREFERENCE.find(n => names.has(n));
      if (pick) return pick;
      const unknown = [...names].filter(n => !this.isKnownName(n, scope));
      if (unknown.length) return unknown[0];
      return names.size ? [...names][0] : 'x';
    }
    fnOf(body, variable, scope) {
      return t => {
        const inner = new Map(scope || []);
        inner.set(variable, t);
        return this.check(this.ev(body, inner));
      };
    }
    /* Calls whose first argument is an expression in a bound variable. */
    lazy(node, scope) {
      const { name, args } = node;
      const val = a => this.ev(a, scope);
      const explicitVar = (count) => args.length === count && args[1].type === 'var';
      switch (name) {
        case 'molar':
          if (args.length !== 1 || args[0].type !== 'str') fail('כתבו נוסחה במירכאות: molar("H2O")');
          return molarMass(args[0].v) * (this.si ? 1e-3 : 1);
        case 'd/d': case 'd²/d': case 'diff': {
          let body = args[0], v = node.bound, at;
          if (name === 'diff') {
            if (args.length !== 3 || args[1].type !== 'var') fail('diff(ביטוי, משתנה, נקודה)');
            v = args[1].name; at = args[2];
          } else {
            if (args.length < 1 || args.length > 2) fail(MSG.args(`${name}${v}`));
            at = args[1];
          }
          const x = at ? val(at) : this.lookup(v, scope);
          const f = this.fnOf(body, v, scope);
          return roundSig(name === 'd²/d' ? secondDerivative(f, x) : derivative(f, x), 10);
        }
        case '∫': case 'integral': {
          if (args.length !== 3 && !explicitVar(4)) fail('∫(ביטוי, מ־, עד)');
          const v = args.length === 4 ? args[1].name : this.boundVariable(args[0], scope);
          const [a, b] = args.length === 4 ? [val(args[2]), val(args[3])] : [val(args[1]), val(args[2])];
          return roundSig(integrate(this.fnOf(args[0], v, scope), a, b), 11);
        }
        case 'Σ': case 'Π': {
          if (args.length !== 3 && !explicitVar(4)) fail(`${name}(ביטוי, מ־, עד)`);
          const v = args.length === 4 ? args[1].name : this.boundVariable(args[0], scope, 'n');
          const [a, b] = args.length === 4 ? [val(args[2]), val(args[3])] : [val(args[1]), val(args[2])];
          return roundSig(series(this.fnOf(args[0], v, scope), a, b, name === 'Π'), 13);
        }
        case 'lim': {
          if (args.length !== 2 && !explicitVar(3)) fail('lim(ביטוי, נקודה)');
          const v = args.length === 3 ? args[1].name : this.boundVariable(args[0], scope);
          return limit(this.fnOf(args[0], v, scope), val(args[args.length - 1]));
        }
        case 'solve': {
          if (!args.length || args.length > 3) fail('solve(משוואה)');
          const eq = args[0];
          let v, guess;
          const rest = args.slice(1);
          if (rest[0] && rest[0].type === 'var' && this.freeNames(eq).has(rest[0].name)) { v = rest.shift().name; }
          v = v || this.equationVariable(eq, scope);
          if (rest[0]) guess = val(rest[0]);
          return this.solveFor(eq, v, scope, guess).value;
        }
      }
      fail(MSG.syntax);
    }
    equationVariable(eq, scope) {
      const names = this.freeNames(eq);
      const unknown = [...names].filter(n => !this.isKnownName(n, scope) && !(n.length > 1 && this.splitName(n, scope)));
      if (unknown.length === 1) return unknown[0];
      return this.boundVariable(eq, scope);
    }
    solveFor(eq, v, scope, guess, units) {
      const c = this.context(scope, units);
      c.units.set(v, null);
      if (this.si || !this.hasUnits(eq, c)) return { ...this.findFor(eq, v, scope, guess), unit: null };
      const target = eq.type === 'eq' && eq.right.type === 'to' ? eq.right.u : null;     // solved in the unit that is asked for, when it is the letter's own
      const seen = c.seen = this.unitsIn(eq, c), dims = this.openDims(eq, v, c);
      const own = this.unitOf(v), unit = target && U.same(target.dims, dims) ? target : own && U.same(own.dims, dims) ? own : U.choose(dims, seen, seen.some(u => u.o && U.same(u.dims, dims)));
      return { ...this.inSI(() => this.findFor(eq, v, scope, guess)), unit };
    }
    findFor(eq, v, scope, guess) {
      const residual = eq.type === 'eq'
        ? { type: 'bin', op: '-', left: eq.left, right: eq.right }
        : eq;
      const g = this.fnOf(residual, v, scope);
      let start = guess;
      if (start === undefined) start = (scope && scope.has(v)) ? scope.get(v) : this.vars.has(v) ? this.vars.get(v) : 1;
      if (!isNum(start)) start = 1;
      if (this.si) {          // in SI a value may be 1e-19: what is linear is solved outright
        try {
          const a = g(0), b = g(1), r = -a / (b - a);
          if (isNum(r) && Math.abs(g(2) - 2 * b + a) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b)) && Math.abs(g(r)) <= 1e-12 * Math.abs(a)) return { name: v, value: roundSig(r, 14) };
        } catch { /* not linear, or not defined there */ }
      }
      const value = findRoot(g, start, { preferGuess: guess !== undefined });
      return { name: v, value };
    }
    /* Runs a line from the calculator: value, assignment (A=5), definition (f(x)=x²) or equation (x²=2). */
    run(src) {
      const node = this.parse(src);
      if (node.type !== 'eq') return { kind: 'value', ...this.quantity(node) };
      const { left, right } = node;
      if (left.type === 'var' && !this.freeNames(right).has(left.name)) {
        if (RESERVED.has(left.name)) fail(MSG.reserved(left.name));
        if (left.name in this.fns || LAZY.has(left.name)) fail(MSG.reserved(left.name));
        const { value, unit } = this.quantity(right);
        this.setVar(left.name, value, unit?.text);
        return { kind: 'assign', name: left.name, value, unit };
      }
      if (left.type === 'call' && !(left.name in this.fns) && !LAZY.has(left.name) && left.args.length &&
          left.args.every(a => a.type === 'var')) {
        const params = left.args.map(a => a.name);
        const body = src.slice(src.indexOf('=') + 1).trim();
        this.funcs.set(left.name, { params, body: right, source: body });
        this.vars.delete(left.name);
        return { kind: 'define', name: left.name, params, source: body, value: null };
      }
      const v = this.equationVariable(node);
      const result = this.solveFor(node, v);
      this.setVar(result.name, result.value, result.unit?.text);
      return { kind: 'solve', name: result.name, value: result.value, unit: result.unit };
    }
    defineFunction(name, params, source) {
      return this.run(`${name}(${params.join(',')})=${source}`);
    }
  }

  /* ---------- number formatting ---------- */
  function formatNumber(v, decimals = 'F', notation = 'NORM') {
    if (Number.isNaN(v)) return 'Error';
    if (!isNum(v)) return v > 0 ? '∞' : '-∞';
    if (notation === 'SCI') return formatExponent(v, decimals);
    if (v === 0) return '0';
    const exp = Math.floor(Math.log10(Math.abs(v)));
    const fixed = decimals !== 'F';
    if (exp >= 15 || (!fixed && exp < -9)) {
      const digits = fixed ? Number(decimals) : 11;
      let [m, e] = v.toExponential(digits).split('e');
      if (!fixed) m = m.replace(/\.?0+$/, '');
      return `${m}ᴇ${Number(e)}`;
    }
    if (fixed) {
      const s = v.toFixed(Number(decimals));
      return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
    }
    const rounded = Number(v.toPrecision(12));
    const places = Math.min(20, Math.max(0, 11 - exp));
    let s = rounded.toFixed(places);
    if (s.includes('.')) s = s.replace(/\.?0+$/, '');
    return s === '-0' ? '0' : s;
  }

  /* A value kept in SI, written in its unit: 300 km. */
  const formatQuantity = (v, unit, decimals, notation) => unit ? `${formatNumber(U.fromSI(v, unit), decimals, notation)} ${unit.text}` : formatNumber(v, decimals, notation);

  /* Exponent notation: a mantissa and a power of ten, written mᴇn. With F the mantissa keeps
     the digits it needs (up to 10 places); otherwise exactly that many places. */
  function formatExponent(v, decimals) {
    const fixed = decimals !== 'F', places = fixed ? Number(decimals) : 10;
    if (v === 0) return (fixed && places ? '0.' + '0'.repeat(places) : '0') + 'ᴇ0';
    let e = Math.floor(Math.log10(Math.abs(v)));
    let m = v / 10 ** e;
    // rounding can carry the mantissa to the next power: 9.999 → 10.00
    let text = m.toFixed(places);
    if (Math.abs(Number(text)) >= 10) { e += 1; m = v / 10 ** e; text = m.toFixed(places); }
    if (!fixed && text.includes('.')) text = text.replace(/\.?0+$/, '');
    if (/^-0(\.0*)?$/.test(text)) text = text.slice(1);
    return `${text}ᴇ${e}`;
  }

  /* ---------- keypad editor ---------- */
  const LETTERS = 'A-Za-zα-ωΑ-Ωℎℏ_';
  const OPERATOR_CHARS = '+−×÷^';

  /* ---------- stacked fractions ----------
     A fraction is written (numerator)⁄(denominator) with the fraction slash U+2044,
     which only the fraction key types: a typed "/" stays a ÷ on one line. It is drawn
     stacked when both sides are bracketed and nothing binds tighter around it, so what
     is drawn is always what is computed. Each fraction is returned by the indices of its
     brackets: l0 ( numerator lc ) ⁄ r0 ( denominator rc ). */
  function fractions(text) {
    const match = new Map(), stack = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '(') stack.push(i);
      else if (text[i] === ')' && stack.length) { const o = stack.pop(); match.set(o, i); match.set(i, o); }
    }
    const out = [];
    for (let op = 1; op < text.length - 1; op++) {
      if (text[op] !== '⁄' || text[op - 1] !== ')' || text[op + 1] !== '(') continue;
      const lc = op - 1, r0 = op + 1;
      if (!match.has(lc) || !match.has(r0)) continue;
      const l0 = match.get(lc), rc = match.get(r0);
      const before = text[l0 - 1] || '', after = text[rc + 1] || '';
      if (before && !'+−×÷(,=-*/'.includes(before)) continue;   // a function call, a power or a chain
      if (after && '^²³!%⁻°⁄'.includes(after)) continue;          // something binds tighter to the denominator
      out.push({ l0, lc, op, r0, rc });
    }
    return out;
  }
  /* Powers: what follows a ^ is drawn raised. A bracketed exponent runs to its closing
     bracket (or to the end while it is still open); otherwise a signed number, or a name
     with its call. The ^ and the exponent's brackets are not drawn. */
  function powers(text) {
    const match = new Map(), stack = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '(') stack.push(i);
      else if (text[i] === ')' && stack.length) { const o = stack.pop(); match.set(o, i); }
    }
    const out = [];
    for (let k = 0; k < text.length; k++) {
      if (text[k] !== '^') continue;
      if (text[k + 1] === '(') {
        const m = match.get(k + 1);
        out.push({ k, e0: k + 2, e1: m ?? text.length, paren: true, closed: m !== undefined });
        continue;
      }
      const rest = text.slice(k + 1);
      let len = (/^[−-]?(?:(?:\d+\.?\d*|\.\d+)(?:ᴇ[−-]?\d*)?|[A-Za-zα-ωΑ-Ωπ][A-Za-z0-9_α-ωΑ-Ω₀-₉]*)?/.exec(rest) || [''])[0].length;
      if (len && rest[len] === '(' && /[A-Za-z]$/.test(rest.slice(0, len))) {   // a function call: sin(x)
        let depth = 0, j = len;
        for (; j < rest.length; j++) { if (rest[j] === '(') depth++; else if (rest[j] === ')' && --depth === 0) { j++; break; } }
        len = j;
      }
      out.push({ k, e0: k + 1, e1: k + 1 + len, paren: false });
    }
    return out;
  }
  /* moving the caret alone is not a step to undo */
  const sameState = (a, b) => a.text === b.text &&
    a.finished === b.finished && a.result === b.result && a.memory === b.memory && a.error === b.error;
  /* The variables a step changed: name → [before, after], undefined where there was none. */
  function varChanges(was, engine) {
    const out = {}, now = engine.vars, unit = n => engine.unitOf(n)?.text;
    for (const n of new Set([...was.vars.keys(), ...now.keys()])) if (!Object.is(was.vars.get(n), now.get(n)) || was.unit[n] !== unit(n)) out[n] = [was.vars.get(n), now.get(n), was.unit[n], unit(n)];
    return out;
  }
  const keepVars = engine => ({ vars: new Map(engine.vars), unit: Object.fromEntries([...engine.vars.keys()].map(n => [n, engine.unitOf(n)?.text])) });
  function unitPending(text) {
    const m = /(\d\.?|→) ?((?:[A-Za-zμΩ°²³·/]|\^[−-]?\d?)*)$/.exec(text);
    if (!m || (m[1] !== '→' && text[m.index + m[1].length] !== ' ') || U.parse(m[2])) return null;
    if (m[1] !== '→' && /[A-Za-zα-ωΑ-Ω_][\w₀-₉]*$/.test(text.slice(0, m.index + 1))) return null;       // the 2 of x2
    return m[2] && !U.begins(m[2]).length ? null : { typed: m[2], s: text.length - m[2].length, to: m[1] === '→' };
  }
  const NUMBER_TAIL = /(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ[−-]?\d*)?$/;
  class Editor {
    constructor(engine = new Engine()) {
      this.engine = engine;
      this.memory = 0; this.memoryUnit = null;
      this.history = [];
      this.decimals = 'F';
      this.notation = 'NORM';   // NORM or SCI
      this.undoStack = []; this.redoStack = []; this.actions = [];
      this.live = undefined;     // the value of a line with letters, as the display works it out
      this.liveUnit = null;
      this.clearAll();
    }
    /* ---- undo, redo and the log of actions ---- */
    snapshot() {
      return { text: this.text, selStart: this.selStart, selEnd: this.selEnd, finished: this.finished, result: this.result,
        seed: this.seed, soft: this.soft, past: this.past, error: this.error, message: this.message, shown: this.shown, memory: this.memory, memoryUnit: this.memoryUnit, ans: this.engine.ans, ansUnit: this.engine.ansUnit };
    }
    restore(s) {
      const { ans, ansUnit, ...rest } = s;
      Object.assign(this, rest);
      if (ans !== undefined) { this.engine.ans = ans; this.engine.ansUnit = ansUnit || null; }
    }
    logAction(label, state, merge) {
      const entry = { label, text: state.text, result: state.finished && state.result ? state.result.text : null, state, at: Date.now(), merge };
      this.actions.unshift(entry);
      if (this.actions.length > 150) this.actions.length = 150;
    }
    /* Runs fn as one step that undo can take back. Steps with the same merge key that follow
       each other within a second and a half (typing digits, deleting) are one step. */
    track(label, fn, merge = null) {
      const before = this.snapshot(), vars = keepVars(this.engine);
      const out = fn();
      const after = this.snapshot(), changed = varChanges(vars, this.engine);
      if (sameState(before, after) && !Object.keys(changed).length) return out;
      const last = this.actions[0];
      if (merge && last && last.merge === merge && Date.now() - last.at < 1500 && this.undoStack.length && this.undoStack[this.undoStack.length - 1].merge === merge) {
        Object.assign(last, { text: after.text, result: null, state: after, at: Date.now() });
        const step = this.undoStack[this.undoStack.length - 1];
        for (const [n, [a, b, ua, ub]] of Object.entries(changed)) step.vars[n] = [step.vars[n] ? step.vars[n][0] : a, b, step.vars[n] ? step.vars[n][2] : ua, ub];
      } else {
        this.undoStack.push({ state: before, label, merge, vars: changed });
        if (this.undoStack.length > 200) this.undoStack.shift();
        this.logAction(label, after, merge);
      }
      this.redoStack = [];
      return out;
    }
    // Only what the step itself changed goes back: a variable kept since then stays.
    turnVars(vars, side) {
      for (const [n, pair] of Object.entries(vars || {})) if (pair[side] === undefined) this.engine.vars.delete(n); else this.engine.setVar(n, pair[side], pair[side + 2]);
    }
    undo() {
      const step = this.undoStack.pop();
      if (!step) return false;
      this.redoStack.push({ state: this.snapshot(), label: step.label, vars: step.vars });
      this.restore(step.state);
      this.turnVars(step.vars, 0);
      this.logAction(`ביטול: ${step.label}`, this.snapshot());
      return true;
    }
    redo() {
      const step = this.redoStack.pop();
      if (!step) return false;
      this.undoStack.push({ state: this.snapshot(), label: step.label, vars: step.vars });
      this.restore(step.state);
      this.turnVars(step.vars, 1);
      this.logAction(`חזרה: ${step.label}`, this.snapshot());
      return true;
    }
    /* Jumps back to how things stood after an action in the log; this too can be undone. */
    goTo(index) {
      const a = this.actions[index];
      if (!a) return false;
      this.track(`חזרה למצב: ${a.label}`, () => this.restore(a.state));
      return true;
    }
    /* ---- fractions ---- */
    /* What stands before the caret goes over the bar: 2πr| becomes 2πr over an empty place. */
    fraction() {
      this.error = ''; this.message = ''; this.soft = false;
      if (this.finished) {
        this.finished = false; this.seed = null;
        const t = this.result ? this.result.text : '';
        this.text = t ? `(${t})⁄()` : '()⁄()';
        this.selStart = this.selEnd = t ? this.text.length - 1 : 1;
        return;
      }
      let [a, b] = M.wholeRange(this.text, this.selStart, this.selEnd);
      if (a === b) a = M.operandStart(this.text, b);
      const before = this.text.slice(0, a), over = M.unwrap(this.text.slice(a, b));
      const inPower = before.endsWith('^') ? ['(', ')'] : ['', ''];
      this.text = before + inPower[0] + `(${over})⁄()` + inPower[1] + this.text.slice(b);
      this.selStart = this.selEnd = a + inPower[0].length + (over ? over.length + 4 : 1);
    }
    /* The / of the keyboard: a fraction whose denominator ends at the next + − × ÷, so that
       6/3+1 is worth what it always was. ) → or a space leave it as well. */
    slash() {
      // after a unit it goes on with it: 60 km/h
      const last = this.unitBefore();
      if (last && !last.u.text.includes('/')) { this.error = ''; this.replaceSelection('/'); return; }
      const at = M.around(this.text, this.selEnd).pop();
      if (this.soft && at.item?.k === "frac" && at.index === 1 && at.slot.to === this.selEnd && at.slot.from < at.slot.to) this.selStart = this.selEnd = at.item.e;
      this.fraction();
      this.soft = this.text.slice(0, this.selEnd).endsWith('⁄(');
    }
    /* The unit that ends at the caret, when nothing is selected: { u, s, e }, else null. */
    unitBefore(text = this.text.slice(0, this.selEnd)) {
      if (this.finished || this.selStart !== this.selEnd) return null;
      const m = /(?:\d\.?|→) [^+−×÷()=,"→]*$/.exec(text);
      if (!m) return null;
      const s = m.index + m[0].indexOf(' '), arrow = m[0][0] === '→', r = arrow ? U.read(text, s + 1) : U.after(text, s);
      return r && r.e === text.length ? { u: r.u, s, e: r.e } : null;
    }
    /* What is being written after a number and a space, and is not a unit yet: { typed, s, to },
       to when it follows the arrow of a conversion. */
    unitPending() { return this.finished || this.selStart !== this.selEnd ? null : unitPending(this.text.slice(0, this.selEnd)); }
    /* The space bar: after a number it makes room for a unit; inside a fraction, a root or a
       power it steps out of it, unless units are already in use there. */
    space() {
      const before = this.text.slice(0, this.selEnd), deep = M.around(this.text, this.selEnd).length > 1 && !['paren', 'fn'].includes(M.around(this.text, this.selEnd).pop().item?.k);
      if (this.finished) return false;
      if (/ $/.test(before)) {
        this.text = before.slice(0, -1) + this.text.slice(this.selEnd);
        this.selStart = this.selEnd = before.length - 1;
        if (deep) this.stepOut();
        return true;
      }
      const raised = ['pow', 'exp'].includes(M.around(this.text, this.selEnd).pop().item?.k), used = U.split(this.text).some(p => p.u);
      const number = /(?:^|[^A-Za-zα-ωΑ-Ω_\d.₀-₉])(?:\d+\.?\d*|\.\d+)$/.test(before) || /ᴇ[−-]?\d+$/.test(before);
      if (number && !(raised && !/ᴇ[−-]?\d+$/.test(before)) && (!deep || used || raised)) { this.replaceSelection(' '); return true; }
      if (this.unitBefore() && !deep) { this.replaceSelection(' '); return true; }
      return this.stepOut();
    }
    /* A unit chosen from a list takes the place of what was typed of it. */
    putUnit(text) {
      const p = this.unitPending();
      this.selStart = p ? p.s : this.selEnd;
      this.replaceSelection((p || / $/.test(this.text.slice(0, this.selEnd)) ? '' : ' ') + text);
    }
    /* the innermost fraction around the caret, and which part of it the caret is in */
    fractionAt(pos = this.selEnd) {
      let best = null;
      for (const f of fractions(this.text)) {
        const part = pos > f.l0 && pos <= f.lc ? 'num' : pos > f.r0 && pos <= f.rc ? 'den' : null;
        if (part && (!best || f.l0 > best.f.l0)) best = { f, part };
      }
      return best;
    }
    /* Up and down move between numerator and denominator; false when not in a fraction. */
    moveVertical(dir) {
      const at = this.fractionAt();
      if (!at || (dir > 0 && at.part === 'den') || (dir < 0 && at.part === 'num')) return false;
      const { f } = at;
      const offset = this.selEnd - (at.part === 'num' ? f.l0 + 1 : f.r0 + 1);
      const pos = dir > 0 ? Math.min(f.r0 + 1 + offset, f.rc) : Math.min(f.l0 + 1 + offset, f.lc);
      this.finished = false;
      this.selStart = this.selEnd = pos;
      return true;
    }
    /* a caret placed by a click or by the system on a hidden bracket moves to the nearest visible place */
    snapCaret(pos, dir = 1) {
      const stops = M.stops(this.text), p = Math.max(0, Math.min(this.text.length, pos));
      if (stops.includes(p)) return p;
      return (dir > 0 ? stops.find(s => s > p) : stops.filter(s => s < p).pop()) ?? this.text.length;
    }
    clearAll() {
      this.text = ''; this.selStart = 0; this.selEnd = 0;
      this.finished = false; this.result = null; this.seed = null; this.soft = false; this.past = false;
      this.error = ''; this.message = ''; this.shown = 0; this.shownUnit = null;
    }
    get caret() { return this.selEnd; }
    setText(text, selStart = text.length, selEnd = selStart) {
      if (text !== this.text) { this.finished = false; this.error = ''; this.message = ''; }
      this.text = text; this.selStart = selStart; this.selEnd = selEnd; this.soft = false; this.past = false;
    }
    setCaret(start, end = start) {
      if (end !== this.selEnd) { this.soft = false; this.past = false; }
      this.selStart = start; this.selEnd = end;
    }
    replaceSelection(str, caret = str.length) {
      const [a, b] = M.wholeRange(this.text, this.selStart, this.selEnd);
      this.text = this.text.slice(0, a) + str + this.text.slice(b);
      this.selStart = this.selEnd = a + caret;
      this.past = false;
    }
    startFrom(str) { this.text = ''; this.selStart = this.selEnd = 0; this.replaceSelection(str); }
    /* The end of 10⁻⁸ is one place in the text and two on the display: raised, and back on the
       line after it. past says it is the second. */
    leaveRaised() {
      const at = M.around(this.text, this.selEnd).pop();
      if (this.finished || this.past || !['pow', 'exp'].includes(at.item?.k) || at.item.e !== this.selEnd || at.slot.from === at.slot.to) return false;
      this.past = true;
      return true;
    }
    /* The place the caret goes to when the one it is in is done: the next empty part of the
       same root, integral or fraction, or right after it. false when it is in none. */
    stepOut() {
      if (this.leaveRaised()) return true;
      const path = M.around(this.text, this.selEnd);
      if (this.past) path.pop();
      const at = path.pop();
      this.soft = false; this.past = false;
      if (!at.item) return false;
      const next = at.item.slots[at.index + 1];
      this.finished = false;
      const to = next ? next.from : at.item.e;
      if (to === this.selEnd) return false;
      this.selStart = this.selEnd = to;
      return true;
    }
    /* kind: digit | op | post | value | type (a letter typed on the keyboard) */
    insert(str, kind = 'value') {
      this.error = ''; this.message = '';
      if (kind === 'op' && !this.finished && this.selStart === this.selEnd && / $/.test(this.text.slice(0, this.selEnd))) { this.selStart = this.selEnd - 1; this.replaceSelection(''); }     // a space that no unit came after
      const over = !this.finished && this.selStart === this.selEnd && / [^ ]*\/$/.test(this.text.slice(0, this.selEnd)) && this.unitBefore(this.text.slice(0, this.selEnd - 1));
      if (over && !(kind === 'type' && U.begins(str).length)) {        // 100 km/2: a fraction after all
        this.selStart = this.selEnd - 1;
        this.replaceSelection('');
        this.fraction();
        this.soft = true;
      }
      if (str === '→') {
        if (this.finished && !this.result) return;
        if (this.finished) { const t = this.result.text; this.finished = false; this.seed = { text: t, value: this.result.value }; this.startFrom(t); }
        else if (!this.text) return;
        else this.selStart = this.selEnd = this.text.length;
        this.text = this.text.replace(/ *(?:→.*)?$/, '');
        this.selStart = this.selEnd = this.text.length;
        this.replaceSelection('→ ');
        return;
      }
      if (this.finished) {
        this.finished = false; this.soft = false;
        if ((kind === 'op' || kind === 'post') && this.result) {
          // the square of 5 km is not 5 km²
          const { text: was, unit } = this.result, text = unit && (kind === 'post' || str === '^') ? `(${was})` : was;
          this.seed = { text, value: this.result.value };
          this.startFrom(text + str);
          return;
        }
        this.text = ''; this.selStart = this.selEnd = 0; this.seed = null;
      }
      const bare = this.selStart === this.selEnd;
      if (this.past && bare && !['op', 'post'].includes(kind) && !'),'.includes(str)) str = '×' + str;     // on the line after 2³, a 5 is a factor
      // A comma or a closing bracket that is already there is stepped over, not doubled.
      if (bare && (str === ')' || str === ',')) {
        const path = M.around(this.text, this.selEnd);
        const at = [...path].reverse().find(p => p.item && this.text[p.slot.to] === str && (str === ')' || p.slot.to === this.selEnd));
        if (at) { this.selStart = this.selEnd = str === ')' ? at.item.e : at.slot.to + 1; if (at.item.k === "frac") this.soft = false; return; }
        if (str === ')') {                         // nothing is open: it brackets what there is
          if (this.selEnd) { const t = this.text.slice(0, this.selEnd); this.text = `(${t})` + this.text.slice(this.selEnd); this.selStart = this.selEnd = t.length + 2; }
          return;
        }
      }
      if (bare && (kind === 'op' || kind === 'post')) {
        const at = M.around(this.text, this.selEnd).pop();
        if (this.soft && kind === 'op' && str !== '^' && at.item?.k === 'frac' && at.index === 1 && at.slot.to === this.selEnd && at.slot.from < at.slot.to) {
          this.selStart = this.selEnd = at.item.e; this.soft = false;
        } else if (kind === 'post' || str === '^') {
          // raised to a power, a fraction is raised whole
          const frac = at.slot.items.find(it => it.k === 'frac' && it.e === this.selEnd);
          if (frac) { this.text = this.text.slice(0, frac.s) + `(${this.text.slice(frac.s, frac.e)})` + this.text.slice(frac.e); this.selStart = this.selEnd = frac.e + 2; }
        }
      }
      const before = this.text.slice(0, Math.min(this.selStart, this.selEnd));
      const prev = before.slice(-1);
      if (kind === 'digit') {
        if (str === '.') {
          const tail = /(?:\d+(?:\.\d*)?|\.\d+)$/.exec(before);
          if (tail && tail[0].includes('.')) return;
          if (!tail) str = '0.';
        }
        if (str === 'ᴇ' && !/\d$/.test(before)) str = '1ᴇ';
      }
      // A number dropped in right after another operand (from the book, the history, a variable)
      // is multiplied by it, in plain sight, rather than run on into its digits: 12+3 then 1 is 12+3×1.
      if (kind === 'value' && /^[−-]?[\d.]/.test(str) && /[\d.)A-Za-zπℯ²³!%⁻¹]$/.test(before) && !/ᴇ[−-]?$/.test(before)) {
        str = '×' + (/^[−-]/.test(str) ? `(${str})` : str);
      }
      // A letter from a key or the book is a letter of its own: x then y is x×y, not a name xy.
      if (kind === 'value' && new RegExp(`^[${LETTERS}]`).test(str) && new RegExp(`[${LETTERS}₀-₉]$`).test(before) && !/["/]$/.test(before)) str = '×' + str;
      if (kind === 'op') {
        if (!before && this.selStart === this.selEnd && str !== '−') {
          if (this.result) { this.seed = { text: this.result.text, value: this.result.value }; this.startFrom(this.result.text + str); return; }
          str = '0' + str;
        }
        const negativeStart = str === '−' && (prev === '' || '×÷^(,='.includes(prev));
        if (OPERATOR_CHARS.includes(prev) && !negativeStart && this.selStart === this.selEnd) {
          this.selStart = before.length - 1;
        }
      }
      if (/["(]$/.test(str) && (str.endsWith('(') || str.endsWith('("'))) { this.open(str); return; }
      this.replaceSelection(str);
      if (kind === 'type') {                      // 300km is 300 km
        if (/\d°[CF]$/.test(this.text.slice(0, this.selEnd))) { const at = this.selEnd - 2; this.text = this.text.slice(0, at) + ' ' + this.text.slice(at); this.selStart = this.selEnd = at + 3; }
        const text = this.text.slice(0, this.selEnd), m = /(?:^|[^A-Za-zα-ωΑ-Ω_\d.₀-₉])(?:\d+\.?\d*|\.\d+)((?:[A-Za-z]|μ)+)$/.exec(text);
        const known = n => this.engine.isKnownName(n) || !!this.engine.splitName(n);
        // and beside other units so is 2h, when h is not a letter with a value
        if (m && (U.after(text, text.length - m[1].length, known) || (U.parse(m[1]) && !known(m[1]) && U.split(this.text).some(p => p.u)))) {
          this.text = text.slice(0, -m[1].length) + ' ' + m[1] + this.text.slice(this.selEnd);
          this.selStart = this.selEnd = text.length + 1;
        }
      }
    }
    /* An opening comes with its close, and with a place for each of its parts; what was
       selected goes inside. */
    open(str) {
      const [a, b] = M.wholeRange(this.text, this.selStart, this.selEnd), held = this.text.slice(a, b);
      const head = this.text.slice(0, a) + str;
      const commas = /(?:∫|Σ|Π)\($/.test(head) ? ',,' : /(?:ⁿ√|(?:^|[^A-Za-z])(?:nCr|nPr|root|lim)|d²?\/d[A-Za-z]²?)\($/.test(head) ? ',' : '';
      const first = held && str === 'ⁿ√(' ? commas + held : held + commas;
      this.text = head + first + (str.endsWith('"') ? '")' : ')') + this.text.slice(b);
      const inside = head.length;
      this.selStart = this.selEnd = !held || str === 'ⁿ√(' ? inside : commas ? inside + held.length + 1 : inside + held.length + 1;
    }
    backspace() {
      this.error = ''; this.message = '';
      if (this.past) { this.past = false; return; }
      if (this.finished) {
        this.finished = false;
        if (this.result) this.startFrom(this.result.text);
        this.seed = this.result ? { text: this.result.text, value: this.result.value } : null;
      }
      if (this.selStart !== this.selEnd) { this.replaceSelection(''); return; }
      if (this.fractionBackspace()) return;
      const pos = this.selEnd, t = this.text;
      if (!pos) return;
      const { slot, item, index } = M.around(t, pos).pop();
      const cut = (from, to, keep = '') => { this.text = t.slice(0, from) + keep + t.slice(to); this.selStart = this.selEnd = from; };
      if (item && pos === slot.from) {              // at the start of a part of something
        if (index > 0) { this.selStart = this.selEnd = item.slots[index - 1].to; return; }
        if (item.slots.every(s => s.from === s.to)) { cut(item.s, item.e); return; }
        if (item.slots.length > 1) { this.selStart = item.s; this.selEnd = item.e; return; }   // shown selected; again, and it goes
        cut(item.s, item.e, t.slice(slot.from, slot.to));
        return;
      }
      const last = slot.items.find(it => it.e === pos);
      if (last?.slots && last.slots[last.slots.length - 1].to < pos) { this.selStart = this.selEnd = last.slots[last.slots.length - 1].to; return; }
      if (last?.k === 'raised' || last?.name === 'Ans') { cut(last.s, last.e); return; }
      cut(pos - 1, pos);
    }
    /* Backspace never breaks a fraction's brackets: at the start of the denominator it goes
       up to the numerator, right after a fraction it goes into the denominator, and at the
       start of the numerator it removes the fraction, keeping the numerator. */
    fractionBackspace() {
      const pos = this.selEnd, t = this.text;
      for (const p of powers(t)) {
        if (!p.paren) continue;
        if (pos === p.k + 1) { this.selStart = this.selEnd = p.k; return true; }
        if (pos === p.e0 && p.e1 === p.e0) { this.text = t.slice(0, p.k) + t.slice(p.closed ? p.e1 + 1 : p.e1); this.selStart = this.selEnd = p.k; return true; }
        if (pos === p.e0) { this.selStart = this.selEnd = p.k; return true; }
        if (p.closed && pos === p.e1 + 1) { this.selStart = this.selEnd = p.e1; return true; }
      }
      for (const f of fractions(t)) {
        if (pos === f.op || pos === f.r0) { this.selStart = this.selEnd = f.lc; return true; }
        if (pos === f.rc + 1) { this.selStart = this.selEnd = f.rc; return true; }
        if (pos === f.r0 + 1) {
          if (f.rc === f.r0 + 1 && f.lc === f.l0 + 1) { this.text = t.slice(0, f.l0) + t.slice(f.rc + 1); this.selStart = this.selEnd = f.l0; }
          else this.selStart = this.selEnd = f.lc;
          return true;
        }
        if (pos === f.l0 + 1) {
          const num = t.slice(f.l0 + 1, f.lc), den = t.slice(f.r0 + 1, f.rc);
          this.text = t.slice(0, f.l0) + num + (den ? `÷(${den})` : '') + t.slice(f.rc + 1);
          this.selStart = this.selEnd = f.l0;
          return true;
        }
      }
      return false;
    }
    clearEntry() {
      if (this.finished || !this.text || this.error) { this.clearAll(); return; }
      const before = this.text.slice(0, this.selEnd), after = this.text.slice(this.selEnd);
      const tail = NUMBER_TAIL.exec(before);
      if (tail && /^\)*$/.test(after) && tail[0].length < this.text.length) {
        this.text = before.slice(0, -tail[0].length) + after;
        this.selStart = this.selEnd = this.selEnd - tail[0].length;
      } else this.clearAll();
      this.message = '';
    }
    negate() {
      this.error = '';
      if (this.finished && this.result) { const { value, unit } = this.result; this.setResult(U.toSI(-U.fromSI(value, unit), unit), unit); return; }
      const end = this.selEnd;
      const before = this.text.slice(0, end), after = this.text.slice(end);
      const tail = NUMBER_TAIL.exec(before);
      if (!tail) {
        if (!this.text) return;
        this.text = /^−\(.*\)$/.test(this.text) ? this.text.slice(2, -1) : `−(${this.text})`;
        this.selStart = this.selEnd = this.text.length;
        return;
      }
      const num = tail[0], head = before.slice(0, -num.length);
      if (head.endsWith('(−') && after.startsWith(')')) {
        this.text = head.slice(0, -2) + num + after.slice(1);
        this.selStart = this.selEnd = head.length - 2 + num.length;
      } else if (head === '−') {
        this.text = num + after; this.selStart = this.selEnd = num.length;
      } else if (head === '') {
        this.text = '−' + num + after; this.selStart = this.selEnd = num.length + 1;
      } else {
        this.text = head + '(−' + num + ')' + after; this.selStart = this.selEnd = head.length + num.length + 3;
      }
    }
    moveCaret(delta) {
      if (delta > 0 && this.leaveRaised()) return;
      const stops = M.stops(this.text), pos = this.selEnd;
      if (delta < 0 && this.past) { this.past = false; return; }
      this.past = false;
      this.finished = false; this.soft = false;
      this.selStart = this.selEnd = (delta < 0 ? stops.filter(s => s < pos).pop() : stops.find(s => s > pos)) ?? pos;
    }
    /* A selection made by dragging or with Shift holds whole fractions, roots and brackets. */
    select(from, to) {
      const [a, b] = M.wholeRange(this.text, from, to);
      this.finished = false; this.soft = false;
      [this.selStart, this.selEnd] = from <= to ? [a, b] : [b, a];
    }
    source(text = this.text) {
      let src = text;
      if (this.seed && src.startsWith(this.seed.text) && this.seed.value === this.engine.ans) src = 'Ans' + src.slice(this.seed.text.length);
      src = src.replace(/(?:[+−×÷^,=ᴇ→/]| (?=[ )]*$))+(?=\)*$)/, '');
      for (let was = ''; was !== src;) { was = src; src = src.replace(/,\)/g, ')'); }   // parts left empty at the end
      const opens = (src.match(/\(/g) || []).length - (src.match(/\)/g) || []).length;
      return src + ')'.repeat(Math.max(0, opens));
    }
    setResult(value, unit = null) {
      this.result = { value, text: formatQuantity(value, unit), ...(unit && { unit }) };
      this.engine.ans = value;
      this.engine.ansUnit = unit ? unit.text : null;
      this.finished = true;
      this.shown = U.fromSI(value, unit);
      this.shownUnit = unit;
    }
    /* The same result in another unit. from is the unit of a number that came without one. */
    resultIn(unit, from = null) {
      const value = this.result.unit ? this.result.value : U.toSI(this.result.value, from);
      const h = this.history.find(h => h.result !== undefined), own = h && h.result === this.result.text;
      this.setResult(value, unit);
      if (own) this.history[this.history.indexOf(h)] = { ...h, value, result: this.result.text, unit: unit.text };
    }
    equals() {
      if (!this.text.trim()) return null;
      if (this.finished) return null;
      try {
        const expr = this.text;
        const run = this.engine.run(this.source());
        if (run.kind === 'define') {
          this.message = `${run.name}(${run.params.join(',')}) הוגדרה`;
          this.history.unshift({ expr, kind: run.kind, name: run.name });
          this.finished = true;
          this.result = null;
          return run;
        }
        const opens = (this.text.match(/\(/g) || []).length - (this.text.match(/\)/g) || []).length;
        if (opens > 0) { this.text += ')'.repeat(opens); this.selStart = this.selEnd = this.text.length; }
        this.setResult(run.value, run.unit);
        if (run.kind === 'assign' || run.kind === 'solve') this.message = `${run.name} = ${this.result.text}`;
        this.history.unshift({ expr, value: run.value, result: this.result.text, kind: run.kind, name: run.name, ...(run.unit && { unit: run.unit.text }) });
        if (this.history.length > 200) this.history.length = 200;
        this.seed = null;
        return run;
      } catch (e) {
        if (!(e instanceof CalcError)) throw e;
        this.error = e.message;
        return null;
      }
    }
    /* The value of a line whose letters were given values in the cells under it. */
    finishWith(value, entry, unit = null) {
      this.error = '';
      this.setResult(value, unit);
      this.message = '';
      this.seed = null;
      this.history.unshift({ value, result: this.result.text, ...(unit && { unit: unit.text }), ...entry });
      if (this.history.length > 200) this.history.length = 200;
    }
    preview() { return this.running().value; }
    /* { value, unit } of the line as it stands, value null where it has none yet. */
    running() {
      if (this.live !== undefined) return { value: this.live, unit: this.live === null ? null : this.liveUnit };
      if (!this.text.trim() || /[∫Σ]|solve|lim|=/.test(this.text)) return { value: null, unit: null };
      try { return this.engine.quantity(this.source()); }
      catch { return { value: null, unit: null }; }
    }
    amount() {
      const { result } = this;
      if (this.finished && result) return { value: result.value, unit: result.unit || null };
      const p = this.running();
      return p.value !== null ? p : result ? { value: result.value, unit: result.unit || null } : { value: 0, unit: null };
    }
    value() { return this.amount().value; }
    // the unit beside the number of the readout
    unit() {
      if (this.error) return null;
      if (this.finished && this.result) return this.result.unit || null;
      const p = this.text ? this.running() : { value: null };
      if (p.value !== null) this.shownUnit = p.unit;
      return this.text ? this.shownUnit || null : null;
    }
    /* What the large readout shows: the number being typed, else the running value. */
    readout() {
      if (this.error) return 'Error';
      if (this.finished && this.result) return formatNumber(U.fromSI(this.result.value, this.result.unit), this.decimals, this.notation);
      if (!this.text) return '0';
      const tail = /(?:^|[+−×÷(])(−?(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ−?\d*)?)$/.exec(this.text);
      if (tail && !/[A-Za-zπ√∛!²³⁻%]/.test(this.text) && this.selEnd === this.text.length) return tail[1].replace('−', '-');
      const p = this.running();
      if (p.value !== null) { this.shown = U.fromSI(p.value, p.unit); this.shownUnit = p.unit; }
      return formatNumber(this.shown, this.decimals, this.notation);
    }
    memoryAdd(sign) {
      if (!this.finished) this.equals();
      if (this.error) return;
      const { value, unit } = this.amount(), kept = U.parse(this.memoryUnit);
      if (this.memory !== 0 && !U.same(unit?.dims || U.NONE, kept?.dims || U.NONE)) { this.error = MSG.mixed(kept ? kept.text : unitName(), unit ? unit.text : unitName()); return; }
      if (this.memory === 0) this.memoryUnit = unit ? unit.text : null;
      this.memory += sign * value;
    }
    memoryRecall() { this.insert(formatQuantity(this.memory, U.parse(this.memoryUnit)), 'value'); }
    memoryClear() { this.memory = 0; this.memoryUnit = null; }
  }

  return {
    Engine, Editor, CalcError, CONSTANTS, MSG, fractions, powers,
    parse, formatNumber, formatQuantity, unitPending, molarMass, parseChemical, ATOMIC_MASS,
    stats: { mean, median, quantile, variance, modes, regression, sorted },
    dist: { normcdf, normpdf, invnorm, binompdf, binomcdf, poissonpdf, poissoncdf, combinations, permutations },
    finance: { npv, irr },
    numeric: { derivative, secondDerivative, integrate, findRoot, limit, series },
    gamma, factorial
  };
});
