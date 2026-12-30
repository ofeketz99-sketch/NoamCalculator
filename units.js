/* Units of measure: what stands after a number and a space, as in 300 km or 9.8 m/s².
   The space is what tells a unit from a letter: 5 m is five metres, 5m is 5×m. Names that
   nobody uses for a product of letters (km, kg, min) are read as units without it too.

   A unit is { text, f, o, dims, atoms }: a value v written in it is v×f+o in SI, dims are its
   powers of m, kg, s, A, K and mol. No DOM access. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoamUnits = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const BASE = ['m', 'kg', 's', 'A', 'K', 'mol'], NONE = [0, 0, 0, 0, 0, 0];
  const L = [1, 0, 0, 0, 0, 0], M = [0, 1, 0, 0, 0, 0], T = [0, 0, 1, 0, 0, 0], I = [0, 0, 0, 1, 0, 0], K = [0, 0, 0, 0, 1, 0], N = [0, 0, 0, 0, 0, 1];
  const AREA = [2, 0, 0, 0, 0, 0], VOL = [3, 0, 0, 0, 0, 0], SPEED = [1, 0, -1, 0, 0, 0], FORCE = [1, 1, -2, 0, 0, 0], ENERGY = [2, 1, -2, 0, 0, 0], POWER = [2, 1, -3, 0, 0, 0],
    PRESSURE = [-1, 1, -2, 0, 0, 0], CHARGE = [0, 0, 1, 1, 0, 0], VOLT = [2, 1, -3, -1, 0, 0], OHM = [2, 1, -3, -2, 0, 0], FARAD = [-2, -1, 4, 2, 0, 0], TESLA = [0, 1, -2, -1, 0, 0], RATE = [0, 0, -1, 0, 0, 0], CONC = [-3, 0, 0, 0, 0, 1];
  // In each family the order is the one the units are offered in.
  const FAMILIES = [
    [L, { km: 1e3, m: 1, cm: .01, mm: 1e-3, mi: 1609.344, ft: .3048, in: .0254, yd: .9144, 'μm': 1e-6, nm: 1e-9, AU: 149597870700, ly: 9460730472580800 }],
    [M, { kg: 1, g: 1e-3, mg: 1e-6, ton: 1e3, lb: .45359237, oz: .028349523125, 'μg': 1e-9 }],
    [T, { s: 1, min: 60, h: 3600, day: 86400, week: 604800, year: 31557600, ms: 1e-3, 'μs': 1e-6, ns: 1e-9 }],
    [SPEED, { 'km/h': 1 / 3.6, 'm/s': 1, mph: .44704, knot: 1852 / 3600 }],
    [AREA, { 'm²': 1, 'cm²': 1e-4, 'km²': 1e6, dunam: 1e3, ha: 1e4, acre: 4046.8564224 }],
    [VOL, { L: 1e-3, mL: 1e-6, 'm³': 1, 'cm³': 1e-6, gal: 3.785411784e-3 }],
    [FORCE, { N: 1, kN: 1e3 }],
    [ENERGY, { J: 1, kJ: 1e3, MJ: 1e6, cal: 4.184, kcal: 4184, Wh: 3600, kWh: 3.6e6, eV: 1.602176634e-19, keV: 1.602176634e-16, MeV: 1.602176634e-13, BTU: 1055.05585262 }],
    [POWER, { W: 1, kW: 1e3, MW: 1e6, GW: 1e9, mW: 1e-3, hp: 745.69987158227 }],
    [PRESSURE, { Pa: 1, hPa: 100, kPa: 1e3, MPa: 1e6, bar: 1e5, mbar: 100, atm: 101325, psi: 6894.757293168, mmHg: 133.322387415 }],
    [K, { '°C': [1, 273.15], K: 1, '°F': [5 / 9, 459.67 * 5 / 9] }],
    [N, { mol: 1, mmol: 1e-3 }],
    [CONC, { M: 1e3, mM: 1 }],
    [I, { A: 1, mA: 1e-3, 'μA': 1e-6 }],
    [CHARGE, { C: 1, mC: 1e-3, 'μC': 1e-6, nC: 1e-9, Ah: 3600, mAh: 3.6 }],
    [VOLT, { V: 1, mV: 1e-3, kV: 1e3 }],
    [OHM, { 'Ω': 1, 'kΩ': 1e3, 'MΩ': 1e6 }],
    [FARAD, { F: 1, mF: 1e-3, 'μF': 1e-6, nF: 1e-9, pF: 1e-12 }],
    [TESLA, { T: 1, mT: 1e-3 }],
    [RATE, { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9 }]
  ];
  // other ways a keyboard has of writing them
  const ALIAS = { um: 'μm', 'µm': 'μm', ug: 'μg', 'µg': 'μg', us: 'μs', 'µs': 'μs', uA: 'μA', 'µA': 'μA', uC: 'μC', 'µC': 'μC', uF: 'μF', 'µF': 'μF', ohm: 'Ω', kohm: 'kΩ', Mohm: 'MΩ', 'Ω': 'Ω',
    degC: '°C', degF: '°F', hr: 'h', hour: 'h', hours: 'h', sec: 's', days: 'day', weeks: 'week', yr: 'year', years: 'year', kph: 'km/h', kmh: 'km/h', l: 'L', ml: 'mL', kt: 'knot', inch: 'in', miles: 'mi', mile: 'mi', KM: 'km', Km: 'km', KG: 'kg', Kg: 'kg', Nm: 'N·m', Ns: 'N·s' };
  const ATTACHED = new Set(['km', 'cm', 'mm', 'μm', 'kg', 'min', 'mol', 'mL', 'gal', 'mph', 'kmh', 'kph', 'lb', 'kJ', 'MJ', 'kW', 'kWh', 'cal', 'kcal', 'hPa', 'kPa', 'MPa', 'mbar', 'Hz', 'kHz', 'MHz', 'GHz', 'keV', 'MeV', 'mmHg', '°C', '°F']);
  const ATOMS = new Map();
  for (const [dims, list] of FAMILIES) for (const [name, v] of Object.entries(list)) if (/^[°A-Za-zμΩ]+$/.test(name)) ATOMS.set(name, { name, dims, f: Array.isArray(v) ? v[0] : v, o: Array.isArray(v) ? v[1] : 0 });
  const NAMES = [...ATOMS.keys(), ...Object.keys(ALIAS)];

  const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
  const plus = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
  const times = (a, k) => a.map(x => x * k);
  const isNone = d => !d || same(d, NONE);
  const SUP = { 1: '', 2: '²', 3: '³', 4: '⁴' };

  /* ---------- reading ---------- */
  const NAME = /°[CF](?![A-Za-z])|[A-Za-zμµΩ]+/y, POWER_OF = /\^\(?([−-]?\d)\)?|(⁻[¹²³⁴])|([²³⁴])|([2-4])(?![\d.])/y;
  const UPPER = { '²': 2, '³': 3, '⁴': 4, '⁻¹': -1, '⁻²': -2, '⁻³': -3, '⁻⁴': -4 };
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
  function atomAt(s, i) {
    const m = at(NAME, s, i);
    if (!m) return null;
    const name = Object.hasOwn(ALIAS, m[0]) ? ALIAS[m[0]] : m[0];
    let parts = ATOMS.has(name) ? [[name, 1]] : name === 'km/h' ? [['km', 1], ['h', -1]] : name === 'N·m' ? [['N', 1], ['m', 1]] : name === 'N·s' ? [['N', 1], ['s', 1]] : null;
    if (!parts) return null;
    let e = i + m[0].length;
    const p = at(POWER_OF, s, e);
    if (p) { const n = p[1] ? Number(p[1].replace('−', '-')) : p[2] ? UPPER[p[2]] : p[3] ? UPPER[p[3]] : Number(p[4]); if (!n) return null; e += p[0].length; parts = parts.map(([a, k]) => [a, k * n]); }
    if (/[A-Za-zα-ωΑ-Ω0-9_₀-₉(]/.test(s[e] || ' ')) return null;
    return { parts, e };
  }
  function build(parts) {
    let f = 1, dims = NONE;
    for (const [n, p] of parts) { const a = ATOMS.get(n); f *= a.f ** p; dims = plus(dims, a.dims, p); }
    const alone = parts.length === 1 && parts[0][1] === 1;
    const one = ([n, p]) => n + (SUP[Math.abs(p)] ?? '^' + Math.abs(p));
    const up = parts.filter(x => x[1] > 0).map(one), down = parts.filter(x => x[1] < 0).map(one);
    const text = (up.join('·') || '1') + (down.length ? '/' + (down.length > 1 ? `(${down.join('·')})` : down[0]) : '');
    return { text, f, o: alone ? ATOMS.get(parts[0][0]).o : 0, dims, atoms: parts.map(([n]) => n) };
  }
  /* The unit that begins at i: { u, e }, or null. A letter that something is multiplied by right
     after it is not a unit: 2 m v is 2×m×v. */
  function read(s, i, open = false) {
    const parts = [];
    let e, first = at(/1\//y, s, i) ? null : atomAt(s, i), j = i;
    if (!first && s.startsWith('1/', i)) j = i + 1;
    else if (!first) return null;
    if (first) { parts.push(...first.parts); j = first.e; }
    e = j;
    for (;;) {
      let m, next;
      if ((m = at(/ *[·*] */y, s, j)) && (next = atomAt(s, j + m[0].length))) { parts.push(...next.parts); e = j = next.e; continue; }
      if (!open && (m = at(/ +/y, s, j)) && !at(/ +(?:to|in) +\S/y, s, j) && (next = atomAt(s, j + m[0].length))) { parts.push(...next.parts); e = j = next.e; continue; }
      if (s[j] === '/') {
        if (s[j + 1] === '(') {
          let k = j + 2, inner = [];
          for (;;) { const a = atomAt(s, k); if (!a) { inner = null; break; } inner.push(...a.parts); k = a.e; if (/[·*]/.test(s[k] || '')) { k++; continue; } break; }
          if (inner && s[k] === ')') { parts.push(...inner.map(([n, p]) => [n, -p])); e = j = k + 1; continue; }
        } else if ((next = atomAt(s, j + 1))) { parts.push(...next.parts.map(([n, p]) => [n, -p])); e = j = next.e; continue; }
      }
      break;
    }
    if (!parts.length) return null;
    return { u: build(parts), e };
  }
  const cache = new Map();
  /* A whole text that is a unit: parse('km/h'); null when it is not one. */
  function parse(text) {
    const t = String(text || '').trim();
    if (!cache.has(t)) { const r = t ? read(t, 0) : null; cache.set(t, r && r.e === t.length ? r.u : null); }
    return cache.get(t);
  }
  /* The unit after a number that ends at i: { u, s, e }. taken(name) says that a name is
     already a letter with a value, and then it is a unit only after a space. */
  function after(s, i, taken = () => false) {
    const gap = at(/ +/y, s, i), from = i + (gap ? gap[0].length : 0);
    if (!gap && s[from] !== '°') {
      const m = at(NAME, s, from);
      if (!m || !ATTACHED.has(m[0]) || taken(m[0])) return null;
    }
    const r = read(s, from);
    if (!r) return null;
    // followed at once by another letter or a bracket, these are letters multiplied
    const rest = s.slice(r.e);
    if (/^ *[A-Za-zα-ωΑ-Ωℎℏπ(√]/.test(rest) && !/^ +(?:to|in) +\S/.test(rest)) return null;
    return { u: r.u, s: i, e: r.e };
  }
  const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ[−-]?\d+|e[−-]?\d+(?![A-Za-z(]))?/y;
  /* A line in its parts: the units with their numbers apart, [{ text, u }] and the rest [{ text }]. */
  function split(s, taken) {
    const out = [];
    let i = 0, from = 0, quoted = false;
    while (i < s.length) {
      if (s[i] === '"') quoted = !quoted;
      if (quoted) { i++; continue; }
      if (s[i] === '→') {
        const j = i + 1 + /^ */.exec(s.slice(i + 1))[0].length, r = read(s, j);
        if (r) { if (i > from) out.push({ text: s.slice(from, i) }); out.push({ text: '→' }, { text: ' ' + r.u.text, u: r.u, to: true }); i = from = r.e; continue; }
      }
      if (/[A-Za-zα-ωΑ-Ωℎℏ_]/.test(s[i])) { i++; while (i < s.length && /[A-Za-z0-9α-ωΑ-Ωℎℏ_₀-₉]/.test(s[i])) i++; continue; }
      const m = at(NUMBER, s, i);
      if (!m) { i++; continue; }
      i += m[0].length;
      const r = after(s, i, taken);
      if (r) { out.push({ text: s.slice(from, i) }, { text: ' ' + r.u.text, u: r.u }); i = from = r.e; }
    }
    if (from < s.length) out.push({ text: s.slice(from) });
    return out;
  }
  /* A line as it is kept: 5 mi to km, 60km/h and 9.8 m/s^2 become 5 mi→ km, 60 km/h and 9.8 m/s².
     rest(text) sees only what is not a unit. */
  function tidy(s, rest = t => t, taken) {
    let t = String(s).replace(/ *(?:[-−]>|→|⟶) */g, '→');
    t = t.replace(/^(.*\S) +(?:to|in) +(\S.*)$/, (all, a, b) => parse(b) && /\d/.test(a) ? `${a}→${b}` : all);
    return split(t, taken).map(p => p.u || p.text === '→' ? p.text : rest(p.text)).join('');
  }
  /* "300 km" → { num: '300', u }; null when it is not a single number with a unit. */
  function quantity(s) {
    const t = String(s).trim(), sign = /^[−-]/.exec(t) ? 1 : 0, m = at(NUMBER, t, sign);
    if (!m) return null;
    const r = after(t, sign + m[0].length);
    return r && r.e === t.length ? { num: t.slice(0, sign + m[0].length), u: r.u } : null;
  }

  /* ---------- writing ---------- */
  const NAMED = ['N', 'J', 'W', 'Pa', 'V', 'Ω', 'C', 'F', 'T'].map(n => ATOMS.get(n));
  const named = dims => { const a = NAMED.find(a => same(a.dims, dims)); return a ? build([[a.name, 1]]) : null; };
  function si(dims) {
    const n = named(dims);
    if (n) return n;
    const parts = BASE.map((b, i) => [b, dims[i]]).filter(([, p]) => Math.abs(p) > 1e-9);
    if (parts.every(([, p]) => Number.isInteger(Math.round(p * 1e6) / 1e6))) return build(parts.map(([b, p]) => [b, Math.round(p)]).sort((a, b) => b[1] - a[1] ? Math.sign(b[1]) - Math.sign(a[1]) : 0));
    const text = parts.map(([b, p]) => `${b}^(${Number(p.toFixed(4))})`).join('·');
    return { text, f: 1, o: 0, dims, atoms: [] };
  }
  /* The unit a result is best read in, from the units that were written (in their order). A
     difference of temperatures is not a temperature, so degrees are kept only when told. */
  function choose(dims, seen, degrees = false) {
    if (isNone(dims)) return null;
    const whole = seen.find(u => same(u.dims, dims) && (!u.o || degrees));
    if (whole) return whole;
    const atoms = [];
    for (const u of seen) for (const n of u.atoms) if (!atoms.includes(n)) atoms.push(n);
    const usable = atoms.map(n => ATOMS.get(n)).filter(a => !a.o), like = a => usable.find(b => same(a.dims, b.dims)) === a;
    const one = usable.find(a => same(a.dims, dims));
    if (one) return build([[one.name, 1]]);
    const n = named(dims);
    if (n) return n;
    // of the units written, the first of each kind: km and h make km/h
    for (const p of [1, 2, 3]) for (const a of usable) if (like(a) && same(times(a.dims, p), dims)) return build([[a.name, p]]);
    if (same(dims, [1, 0, -2, 0, 0, 0])) return si(dims);
    for (const a of usable) for (const b of usable) if (a !== b && like(a) && like(b)) for (const p of [1, 2, 3]) if (same(plus(times(a.dims, p), b.dims, -1), dims)) return build([[a.name, p], [b.name, -1]]);
    return si(dims);
  }
  // The other units the same thing is measured in.
  function family(dims) {
    const f = FAMILIES.find(([d]) => same(d, dims));
    if (f) return Object.keys(f[1]).map(parse);
    if (same(dims, plus(M, VOL, -1))) return ['kg/m³', 'g/cm³', 'kg/L', 'g/L'].map(parse);
    if (same(dims, plus(M, N, -1))) return ['g/mol', 'kg/mol'].map(parse);
    if (same(dims, [1, 0, -2, 0, 0, 0])) return ['m/s²', 'km/h²', 'cm/s²'].map(parse);
    if (same(dims, plus(VOL, T, -1))) return ['L/min', 'L/s', 'm³/s', 'm³/h'].map(parse);
    return [];
  }
  /* What can still become a unit: the letters typed so far, and the units they may begin. */
  function begins(typed) {
    const last = /[^·*/ ]*$/.exec(typed)[0], head = typed.slice(0, typed.length - last.length);
    if (last && !NAMES.some(n => n.startsWith(last))) return [];
    const order = [...(head.endsWith('/') ? ['h', 's', 'min', 'm', 'kg', 'L'] : []), 'km', 'm', 'cm', 'kg', 'g', 'h', 'min', 's', '°C', 'mi', 'L', 'N', 'J', 'W', 'Pa', ...ATOMS.keys()];
    const names = [...new Set([...order.filter(n => n.startsWith(last)), ...Object.keys(ALIAS).filter(n => n.startsWith(last)).map(n => ALIAS[n])])];
    return names.map(n => head + n).filter(t => parse(t));
  }

  const toSI = (v, u) => u ? v * u.f + u.o : v;
  /* Out of SI, without the dust that a factor leaves: 0.3 km and not 0.30000000000000004. */
  const fromSI = (v, u) => { if (!u) return v; const n = (v - u.o) / u.f; return Number.isFinite(n) ? Number(n.toPrecision(14)) : n; };

  /* ---------- the units in the labels of the formulas ---------- */
  const WORDS = { 'קמ״ש': 'km/h', 'מייל': 'mi', 'ק״מ': 'km', 'רגל': 'ft', 'מטר': 'm', 'אינץ׳': 'in', 'ס״מ': 'cm', 'פאונד': 'lb', 'ק״ג': 'kg', 'גלון (ארה״ב)': 'gal', 'ליטר': 'L',
    'אטמוספירות': 'atm', 'פסקל': 'Pa', 'קלוריות': 'cal', 'ג׳ול': 'J', 'קוט״ש': 'kWh', 'שעות': 'h' };
  const isRise = label => /הפרש|שינוי|Δ|עליי|ירידה/.test(String(label || '').replace(/\[.*/, ''));
  // What a label without units names, as far as its words say: a radius is a length.
  const KINDS = [[L, /אורך|רדיוס|צלע|גובה|מרחק|ניצב|יתר|היקף|מקום|עומק|אינץ/], [M, /מסה|מסת/], [T, /^זמן/], [SPEED, /מהירות/], [AREA, /שטח/], [VOL, /נפח/], [[1, 0, -2, 0, 0, 0], /תאוצה/], [K, /טמפרטור/], [PRESSURE, /לחץ/], [FORCE, /כוח/], [CONC, /ריכוז/]];
  const sounds = (label, dims) => KINDS.some(([d, re]) => same(d, dims) && re.test(label));
  /* A value (in SI, with its unit) as a number for a letter with this label; null when its kind is another. */
  function forLabel(value, unit, label) {
    const to = ofLabel(label);
    if (!to || !same(to.dims, unit.dims)) return null;
    return fromSI(unit.o && isRise(label) ? value - unit.o : value, to);
  }
  function ofLabel(label) {
    const text = String(label || '').trim(), m = /\[([^\]]+)\]/.exec(text), t = m ? m[1].trim() : text;
    const u = parse(Object.hasOwn(WORDS, t) ? WORDS[t] : t);
    // a rise of 5 °C is not a temperature of 5 °C
    return u && u.o && isRise(text) ? { ...u, o: 0 } : u;
  }

  return { BASE, NONE, ATTACHED, NAMES, same, plus, times, isNone, parse, read, after, split, tidy, quantity, si, choose, family, begins, toSI, fromSI, ofLabel, forLabel, isRise, sounds };
});
