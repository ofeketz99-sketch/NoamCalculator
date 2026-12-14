/* Formula catalog. "eq" entries are equations: leave one field empty (or pick it) and it is solved for.
   "compute" entries take inputs and return a list of labelled results. */
(function (root, factory) {
  const api = factory(root.Noam || (typeof require === 'function' ? require('./engine.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoamFormulas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Noam) {
  'use strict';
  const { stats, dist, finance, formatNumber } = Noam;

  const list = text => String(text).split(/[,;\s]+/).filter(Boolean).map(Number).map(v => {
    if (!Number.isFinite(v)) throw new Noam.CalcError('רשימה: מספרים מופרדים בפסיקים');
    return v;
  });
  const fmt = v => formatNumber(v);
  /* numbers written back into expressions keep full precision and use the ᴇ exponent mark */
  const s = x => x === Infinity ? '∞' : x === -Infinity ? '−∞' : String(x).replace('e+', 'ᴇ').replace('e-', 'ᴇ-');

  const CATEGORIES = [
    { id: 'math', name: 'מתמטיקה' },
    { id: 'calc', name: 'חדו״א' },
    { id: 'phys', name: 'פיזיקה' },
    { id: 'chem', name: 'כימיה' },
    { id: 'climate', name: 'אקלים' },
    { id: 'stat', name: 'סטטיסטיקה' },
    { id: 'econ', name: 'כלכלה' },
    { id: 'conv', name: 'המרות' },
    { id: 'const', name: 'קבועים' },
    { id: 'func', name: 'פונקציות' }
  ];

  const F = [];
  const eq = (cat, name, equation, vars, note) => F.push({ cat, name, type: 'eq', eq: equation, vars, note });
  const compute = (cat, name, inputs, run, note) => F.push({ cat, name, type: 'compute', inputs, run, note });

  /* ---- mathematics ---- */
  compute('math', 'משוואה ריבועית  ax² + bx + c = 0', [
    { name: 'a', label: 'a' }, { name: 'b', label: 'b' }, { name: 'c', label: 'c' }
  ], ({ a, b, c }) => {
    if (a === 0) {
      if (b === 0) throw new Noam.CalcError('אין משתנה לפתור');
      return [{ label: 'x', value: -c / b }];
    }
    const d = b * b - 4 * a * c;
    const out = [{ label: 'דיסקרימיננטה Δ', value: d }];
    if (d >= 0) {
      out.push({ label: 'x₁', value: (-b + Math.sqrt(d)) / (2 * a) }, { label: 'x₂', value: (-b - Math.sqrt(d)) / (2 * a) });
    } else {
      const re = -b / (2 * a), im = Math.sqrt(-d) / (2 * Math.abs(a));
      out.push({ label: 'x₁', text: `${fmt(re)} + ${fmt(im)}i` }, { label: 'x₂', text: `${fmt(re)} − ${fmt(im)}i` });
    }
    out.push({ label: 'קודקוד x', value: -b / (2 * a) }, { label: 'קודקוד y', value: c - b * b / (4 * a) });
    return out;
  });
  eq('math', 'משפט פיתגורס', 'c^2 = a^2 + b^2', { a: 'ניצב a', b: 'ניצב b', c: 'יתר c' });
  eq('math', 'שטח עיגול', 'S = π·r^2', { S: 'שטח', r: 'רדיוס' });
  eq('math', 'היקף מעגל', 'P = 2π·r', { P: 'היקף', r: 'רדיוס' });
  eq('math', 'שטח משולש', 'S = a·h/2', { S: 'שטח', a: 'צלע', h: 'גובה לצלע' });
  eq('math', 'נפח כדור', 'V = 4/3·π·r^3', { V: 'נפח', r: 'רדיוס' });
  eq('math', 'נפח גליל', 'V = π·r^2·h', { V: 'נפח', r: 'רדיוס', h: 'גובה' });
  eq('math', 'נפח חרוט', 'V = π·r^2·h/3', { V: 'נפח', r: 'רדיוס', h: 'גובה' });
  eq('math', 'מרחק בין שתי נקודות', 'd = √((x2-x1)^2 + (y2-y1)^2)', { d: 'מרחק', x1: 'x₁', y1: 'y₁', x2: 'x₂', y2: 'y₂' });
  eq('math', 'שיפוע ישר', 'm = (y2-y1)/(x2-x1)', { m: 'שיפוע', x1: 'x₁', y1: 'y₁', x2: 'x₂', y2: 'y₂' });
  eq('math', 'משפט הקוסינוסים', 'c^2 = a^2 + b^2 - 2·a·b·cos(γ)', { c: 'צלע מול γ', a: 'צלע a', b: 'צלע b', γ: 'זווית γ' }, 'הזווית לפי מצב DEG/RAD');
  eq('math', 'משפט הסינוסים', 'a/sin(α) = b/sin(β)', { a: 'צלע a', α: 'זווית מול a', b: 'צלע b', β: 'זווית מול b' }, 'הזוויות לפי מצב DEG/RAD');
  eq('math', 'סדרה חשבונית: איבר כללי', 'an = a1 + (n-1)·d', { an: 'aₙ', a1: 'a₁', n: 'n', d: 'הפרש d' });
  eq('math', 'סדרה חשבונית: סכום', 'Sn = n/2·(2·a1 + (n-1)·d)', { Sn: 'Sₙ', a1: 'a₁', n: 'n', d: 'הפרש d' });
  eq('math', 'סדרה הנדסית: איבר כללי', 'an = a1·q^(n-1)', { an: 'aₙ', a1: 'a₁', q: 'מנה q', n: 'n' });
  eq('math', 'סדרה הנדסית: סכום', 'Sn = a1·(q^n - 1)/(q - 1)', { Sn: 'Sₙ', a1: 'a₁', q: 'מנה q', n: 'n' });
  eq('math', 'לוגריתם בכל בסיס', 'y = ln(X)/ln(b)', { y: 'log_b(X)', X: 'X', b: 'בסיס b' });
  eq('math', 'אחוז מתוך', 'p = part/whole·100', { p: 'אחוז', part: 'חלק', whole: 'שלם' });

  /* ---- calculus ---- */
  const fx = (name = 'f', label = 'f(x)') => ({ name, label, type: 'expr', placeholder: 'למשל x^2·sin(x)' });
  compute('calc', 'נגזרת בנקודה', [fx(), { name: 'a', label: 'בנקודה x =' }], (v, e) => [
    { label: "f'(a)", value: e.evaluate(`d/dx(${v.f}, ${s(v.a)})`), expr: `d/dx(${v.f}, ${s(v.a)})` },
    { label: 'f(a)', value: e.evaluate(`${v.f}`, new Map([['x', v.a]])) }
  ]);
  compute('calc', 'נגזרת שנייה בנקודה', [fx(), { name: 'a', label: 'בנקודה x =' }], (v, e) => [
    { label: "f''(a)", value: e.evaluate(`d²/dx²(${v.f}, ${s(v.a)})`), expr: `d²/dx²(${v.f}, ${s(v.a)})` }
  ]);
  compute('calc', 'משיק לגרף בנקודה', [fx(), { name: 'a', label: 'בנקודה x =' }], (v, e) => {
    const m = e.evaluate(`d/dx(${v.f}, ${s(v.a)})`), y = e.evaluate(v.f, new Map([['x', v.a]]));
    const b = y - m * v.a;
    return [{ label: 'שיפוע m', value: m }, { label: 'חותך b', value: b },
      { label: 'משוואת המשיק', text: `y = ${fmt(m)}x ${b < 0 ? '−' : '+'} ${fmt(Math.abs(b))}` }];
  });
  compute('calc', 'אינטגרל מסוים', [fx(), { name: 'a', label: 'מ־ (אפשר −∞)' }, { name: 'b', label: 'עד (אפשר ∞)' }], (v, e) => [
    { label: '∫ f(x) dx', value: e.evaluate(`∫(${v.f}, ${s(v.a)}, ${s(v.b)})`), expr: `∫(${v.f}, ${s(v.a)}, ${s(v.b)})` }
  ]);
  compute('calc', 'שטח בין שני גרפים', [fx(), fx('g', 'g(x)'), { name: 'a', label: 'מ־' }, { name: 'b', label: 'עד' }], (v, e) => [
    { label: 'שטח', value: e.evaluate(`∫(abs((${v.f})-(${v.g})), ${s(v.a)}, ${s(v.b)})`), expr: `∫(abs((${v.f})-(${v.g})), ${s(v.a)}, ${s(v.b)})` }
  ]);
  compute('calc', 'ערך ממוצע של פונקציה', [fx(), { name: 'a', label: 'מ־' }, { name: 'b', label: 'עד' }], (v, e) => [
    { label: 'ממוצע', value: e.evaluate(`∫(${v.f}, ${s(v.a)}, ${s(v.b)})`) / (v.b - v.a) }
  ]);
  compute('calc', 'נפח גוף סיבוב סביב ציר x', [fx(), { name: 'a', label: 'מ־' }, { name: 'b', label: 'עד' }], (v, e) => [
    { label: 'נפח', value: e.evaluate(`π·∫((${v.f})^2, ${s(v.a)}, ${s(v.b)})`), expr: `π·∫((${v.f})^2, ${s(v.a)}, ${s(v.b)})` }
  ]);
  compute('calc', 'אורך קשת', [fx(), { name: 'a', label: 'מ־' }, { name: 'b', label: 'עד' }], (v, e) => [
    { label: 'אורך', value: e.evaluate(`∫(√(1+d/dx(${v.f}, x)^2), ${s(v.a)}, ${s(v.b)})`) }
  ]);
  compute('calc', 'גבול', [fx(), { name: 'a', label: 'כאשר x שואף ל־ (אפשר ∞)' }], (v, e) => [
    { label: 'גבול', value: e.evaluate(`lim(${v.f}, ${s(v.a)})`), expr: `lim(${v.f}, ${s(v.a)})` }
  ]);
  compute('calc', 'סכום טור  Σ', [fx('f', 'איבר כללי (במשתנה n)'), { name: 'a', label: 'מ־ n =' }, { name: 'b', label: 'עד (אפשר ∞)' }], (v, e) => [
    { label: 'סכום', value: e.evaluate(`Σ(${v.f}, n, ${s(v.a)}, ${s(v.b)})`), expr: `Σ(${v.f}, n, ${s(v.a)}, ${s(v.b)})` }
  ]);
  compute('calc', 'פתרון משוואה', [{ name: 'f', label: 'משוואה ב־x', type: 'expr', placeholder: 'למשל x^3 = 2x + 1' },
    { name: 'g', label: 'ניחוש התחלתי (לא חובה)', optional: true }], (v, e) => [
    { label: 'x', value: e.evaluate(v.g === undefined ? `solve(${v.f}, x)` : `solve(${v.f}, x, ${s(v.g)})`) }
  ]);
  compute('calc', 'נקודות קיצון (חיפוש סביב ניחוש)', [fx(), { name: 'g', label: 'ניחוש x' }], (v, e) => {
    const x = e.evaluate(`solve(d/dx(${v.f}, x), x, ${s(v.g)})`);
    const second = e.evaluate(`d²/dx²(${v.f}, ${s(x)})`);
    return [{ label: 'x', value: x }, { label: 'f(x)', value: e.evaluate(v.f, new Map([['x', x]])) },
      { label: 'סוג', text: second > 0 ? 'מינימום' : second < 0 ? 'מקסימום' : 'לא ודאי' }];
  });

  /* ---- physics ---- */
  eq('phys', 'מהירות ממוצעת', 'v = d/t', { v: 'מהירות [m/s]', d: 'דרך [m]', t: 'זמן [s]' });
  eq('phys', 'תאוצה ממוצעת', 'a = (v - v0)/t', { a: 'תאוצה [m/s²]', v: 'מהירות סופית', v0: 'מהירות התחלתית', t: 'זמן [s]' });
  eq('phys', 'מקום בתאוצה קבועה', 'x = x0 + v0·t + a·t^2/2', { x: 'מקום [m]', x0: 'מקום התחלתי', v0: 'מהירות התחלתית', a: 'תאוצה', t: 'זמן [s]' });
  eq('phys', 'מהירות בתאוצה קבועה', 'v = v0 + a·t', { v: 'מהירות [m/s]', v0: 'מהירות התחלתית', a: 'תאוצה', t: 'זמן [s]' });
  eq('phys', 'משוואה ללא זמן', 'v^2 = v0^2 + 2·a·Δx', { v: 'מהירות סופית', v0: 'מהירות התחלתית', a: 'תאוצה', Δx: 'העתק [m]' });
  eq('phys', 'נפילה חופשית', 'h = g₀·t^2/2', { h: 'גובה [m]', t: 'זמן [s]' });
  eq('phys', 'טווח זריקה משופעת', 'R = v0^2·sin(2θ)/g₀', { R: 'טווח [m]', v0: 'מהירות [m/s]', θ: 'זווית זריקה' }, 'הזווית לפי מצב DEG/RAD');
  eq('phys', 'החוק השני של ניוטון', 'F = m·a', { F: 'כוח [N]', m: 'מסה [kg]', a: 'תאוצה [m/s²]' });
  eq('phys', 'משקל', 'W = m·g₀', { W: 'משקל [N]', m: 'מסה [kg]' });
  eq('phys', 'כוח חיכוך', 'f = μ·N', { f: 'חיכוך [N]', μ: 'מקדם חיכוך', N: 'כוח נורמלי [N]' });
  eq('phys', 'חוק הוק', 'F = k·x', { F: 'כוח [N]', k: 'קבוע קפיץ [N/m]', x: 'התארכות [m]' });
  eq('phys', 'כבידה (ניוטון)', 'F = G·m1·m2/r^2', { F: 'כוח [N]', m1: 'מסה 1 [kg]', m2: 'מסה 2 [kg]', r: 'מרחק [m]' });
  eq('phys', 'אנרגיה קינטית', 'E = m·v^2/2', { E: 'אנרגיה [J]', m: 'מסה [kg]', v: 'מהירות [m/s]' });
  eq('phys', 'אנרגיה פוטנציאלית כובדית', 'E = m·g₀·h', { E: 'אנרגיה [J]', m: 'מסה [kg]', h: 'גובה [m]' });
  eq('phys', 'אנרגיה אלסטית', 'E = k·x^2/2', { E: 'אנרגיה [J]', k: 'קבוע קפיץ [N/m]', x: 'התארכות [m]' });
  eq('phys', 'עבודה', 'W = F·d·cos(θ)', { W: 'עבודה [J]', F: 'כוח [N]', d: 'דרך [m]', θ: 'זווית' }, 'הזווית לפי מצב DEG/RAD');
  eq('phys', 'הספק', 'P = W/t', { P: 'הספק [W]', W: 'עבודה [J]', t: 'זמן [s]' });
  eq('phys', 'תנע', 'p = m·v', { p: 'תנע [kg·m/s]', m: 'מסה [kg]', v: 'מהירות [m/s]' });
  eq('phys', 'מתקף', 'J = F·Δt', { J: 'מתקף [N·s]', F: 'כוח [N]', Δt: 'זמן [s]' });
  eq('phys', 'תאוצה צנטריפטלית', 'a = v^2/r', { a: 'תאוצה [m/s²]', v: 'מהירות [m/s]', r: 'רדיוס [m]' });
  eq('phys', 'מטוטלת מתמטית', 'T = 2π·√(L/g₀)', { T: 'זמן מחזור [s]', L: 'אורך [m]' });
  eq('phys', 'מהירות גל', 'v = λ·f', { v: 'מהירות [m/s]', λ: 'אורך גל [m]', f: 'תדירות [Hz]' });
  eq('phys', 'אנרגיית פוטון', 'E = ℎ·f', { E: 'אנרגיה [J]', f: 'תדירות [Hz]' });
  eq('phys', 'שקילות מסה־אנרגיה', 'E = m·c₀^2', { E: 'אנרגיה [J]', m: 'מסה [kg]' });
  eq('phys', 'לחץ', 'p = F/A', { p: 'לחץ [Pa]', F: 'כוח [N]', A: 'שטח [m²]' });
  eq('phys', 'צפיפות', 'ρ = m/V', { ρ: 'צפיפות [kg/m³]', m: 'מסה [kg]', V: 'נפח [m³]' });
  eq('phys', 'לחץ הידרוסטטי', 'p = ρ·g₀·h', { p: 'לחץ [Pa]', ρ: 'צפיפות [kg/m³]', h: 'עומק [m]' });
  eq('phys', 'חום', 'Q = m·c·ΔT', { Q: 'חום [J]', m: 'מסה [kg]', c: 'חום סגולי [J/(kg·K)]', ΔT: 'שינוי טמפרטורה' });
  eq('phys', 'חוק אוהם', 'V = I·R', { V: 'מתח [V]', I: 'זרם [A]', R: 'התנגדות [Ω]' });
  eq('phys', 'הספק חשמלי', 'P = V·I', { P: 'הספק [W]', V: 'מתח [V]', I: 'זרם [A]' });
  eq('phys', 'נגדים במקביל', '1/R = 1/R1 + 1/R2', { R: 'שקולה [Ω]', R1: 'R₁ [Ω]', R2: 'R₂ [Ω]' });
  eq('phys', 'חוק קולון', 'F = k_e·q1·q2/r^2', { F: 'כוח [N]', q1: 'מטען 1 [C]', q2: 'מטען 2 [C]', r: 'מרחק [m]' });

  /* ---- chemistry ---- */
  compute('chem', 'מסה מולרית מנוסחה', [{ name: 'formula', label: 'נוסחה כימית', type: 'text', placeholder: 'למשל H2SO4 או CuSO4·5H2O' }], v => {
    const counts = Noam.parseChemical(v.formula);
    const M = Noam.molarMass(v.formula);
    const out = [{ label: 'M [g/mol]', value: M, expr: `molar("${v.formula}")` }];
    for (const [el, n] of Object.entries(counts)) {
      const part = Noam.ATOMIC_MASS[el] * n;
      out.push({ label: `${el} × ${s(n)}`, text: `${fmt(part)} g/mol · ${fmt(part / M * 100)}%` });
    }
    return out;
  });
  eq('chem', 'מספר מולים', 'n = m/M', { n: 'מולים [mol]', m: 'מסה [g]', M: 'מסה מולרית [g/mol]' });
  eq('chem', 'ריכוז מולרי', 'C = n/V', { C: 'ריכוז [M]', n: 'מולים [mol]', V: 'נפח [L]' });
  eq('chem', 'מיהול', 'C1·V1 = C2·V2', { C1: 'ריכוז התחלתי', V1: 'נפח התחלתי', C2: 'ריכוז סופי', V2: 'נפח סופי' });
  eq('chem', 'גז אידיאלי', 'P·V = n·R_u·T', { P: 'לחץ [Pa]', V: 'נפח [m³]', n: 'מולים [mol]', T: 'טמפרטורה [K]' });
  eq('chem', 'חוק הגזים המשולב', 'P1·V1/T1 = P2·V2/T2', { P1: 'P₁', V1: 'V₁', T1: 'T₁ [K]', P2: 'P₂', V2: 'V₂', T2: 'T₂ [K]' });
  eq('chem', 'נפח גז בתנאים תקניים', 'V = n·V_m', { V: 'נפח [L]', n: 'מולים [mol]' });
  eq('chem', 'מספר חלקיקים', 'N = n·N_A', { N: 'חלקיקים', n: 'מולים [mol]' });
  eq('chem', 'pH', 'pH = -log(H)', { pH: 'pH', H: '[H⁺] [M]' });
  eq('chem', 'pOH', 'pOH = -log(OH)', { pOH: 'pOH', OH: '[OH⁻] [M]' });
  eq('chem', 'pH ו־pOH (25°C)', 'pH + pOH = 14', { pH: 'pH', pOH: 'pOH' });
  eq('chem', 'אחוז מסה', 'w = m1/m·100', { w: 'אחוז מסה', m1: 'מסת הרכיב', m: 'מסה כוללת' });
  eq('chem', 'נצילות תגובה', 'Y = actual/theory·100', { Y: 'נצילות [%]', actual: 'תוצר בפועל', theory: 'תוצר תאורטי' });

  /* ---- climate and weather ---- */
  // Magnus coefficients over water (Alduchov & Eskridge 1996): good from −40 to 50 °C.
  const MA = 17.625, MB = 243.04;
  const saturation = T => 6.1094 * Math.exp(MA * T / (T + MB));   // hPa
  eq('climate', 'לחץ אדים רווי (מגנוס)', 'es = 6.1094·exp(17.625·T/(T + 243.04))', { es: 'לחץ אדים רווי [hPa]', T: 'טמפרטורה [°C]' });
  compute('climate', 'נקודת טל ולחות מוחלטת', [{ name: 'T', label: 'טמפרטורה [°C]' }, { name: 'RH', label: 'לחות יחסית [%]' }], ({ T, RH }) => {
    if (RH <= 0 || RH > 100) throw new Noam.CalcError('לחות יחסית: בין 0 ל־100');
    const g = Math.log(RH / 100) + MA * T / (MB + T), es = saturation(T), e = es * RH / 100;
    return [
      { label: 'נקודת טל [°C]', value: MB * g / (MA - g) },
      { label: 'לחץ אדים [hPa]', value: e },
      { label: 'לחץ אדים רווי [hPa]', value: es },
      { label: 'לחות מוחלטת [g/m³]', value: 216.7 * e / (T + 273.15) }
    ];
  });
  eq('climate', 'לחות יחסית מנקודת טל', 'RH = 100·exp(17.625·Td/(243.04 + Td))/exp(17.625·T/(243.04 + T))',
    { RH: 'לחות יחסית [%]', T: 'טמפרטורה [°C]', Td: 'נקודת טל [°C]' });
  compute('climate', 'מדד חום (טמפרטורה מורגשת בחום)', [{ name: 'T', label: 'טמפרטורה [°C]' }, { name: 'RH', label: 'לחות יחסית [%]' }], ({ T, RH }) => {
    // NOAA: Steadman's simple form, Rothfusz's regression above 80 °F, with its two corrections.
    const F = T * 9 / 5 + 32;
    let hi = .5 * (F + 61 + (F - 68) * 1.2 + RH * .094);
    if ((hi + F) / 2 >= 80) {
      hi = -42.379 + 2.04901523 * F + 10.14333127 * RH - .22475541 * F * RH - .00683783 * F * F - .05481717 * RH * RH
        + .00122874 * F * F * RH + .00085282 * F * RH * RH - .00000199 * F * F * RH * RH;
      if (RH < 13 && F >= 80 && F <= 112) hi -= (13 - RH) / 4 * Math.sqrt((17 - Math.abs(F - 95)) / 17);
      if (RH > 85 && F >= 80 && F <= 87) hi += (RH - 85) / 10 * ((87 - F) / 5);
    }
    const c = (hi - 32) * 5 / 9;
    const level = c < 27 ? 'נוח' : c < 32 ? 'זהירות' : c < 41 ? 'זהירות מוגברת' : c < 54 ? 'סכנה' : 'סכנה חמורה';
    return [{ label: 'מדד חום [°C]', value: c }, { label: 'דרגת עומס', text: level }];
  }, 'לפי שירות מזג האוויר האמריקאי. מתאים בעיקר מעל 27°C.');
  eq('climate', 'צינת רוח', 'W = 13.12 + 0.6215·T - 11.37·V^0.16 + 0.3965·T·V^0.16',
    { W: 'טמפרטורה מורגשת [°C]', T: 'טמפרטורת אוויר [°C]', V: 'מהירות רוח [km/h]' }, 'תקף עד 10°C ובמהירות רוח מעל 4.8 קמ״ש.');
  compute('climate', 'מדד הומידקס', [{ name: 'T', label: 'טמפרטורה [°C]' }, { name: 'Td', label: 'נקודת טל [°C]' }], ({ T, Td }) => {
    const e = 6.11 * Math.exp(5417.753 * (1 / 273.16 - 1 / (273.15 + Td)));
    const h = T + .5555 * (e - 10);
    const level = h < 30 ? 'נוח' : h < 40 ? 'אי־נוחות מסוימת' : h < 46 ? 'אי־נוחות רבה' : 'סכנה';
    return [{ label: 'הומידקס', value: h }, { label: 'תחושה', text: level }];
  }, 'המדד הקנדי לתחושת החום.');
  eq('climate', 'טמפרטורה בגובה', 'T = T0 - Γ·h/1000', { T: 'טמפרטורה בגובה [°C]', T0: 'טמפרטורה בגובה הקרקע [°C]', Γ: 'קצב ירידה [°C/km]', h: 'הפרש גובה [m]' },
    'ממוצע באטמוספרה: 6.5°C לק״מ. אוויר יבש: 9.8°C לק״מ.');
  eq('climate', 'לחץ אטמוספרי בגובה', 'P = P0·(1 - 0.0000225577·h)^5.25588', { P: 'לחץ [hPa]', P0: 'לחץ בגובה פני הים [hPa]', h: 'גובה [m]' },
    'לחץ תקני בגובה פני הים: 1013.25 hPa.');
  eq('climate', 'טמפרטורה פוטנציאלית', 'θ = (T + 273.15)·(1000/P)^0.2857', { θ: 'טמפרטורה פוטנציאלית [K]', T: 'טמפרטורה [°C]', P: 'לחץ [hPa]' });
  eq('climate', 'קרינת גוף (סטפן־בולצמן)', 'j = ε·σ_SB·T^4', { j: 'שטף קרינה [W/m²]', ε: 'פליטות (0–1)', T: 'טמפרטורה [K]' });
  eq('climate', 'טמפרטורת שיווי משקל של כוכב לכת', 'T = (S·(1 - α/100)/(4·σ_SB))^0.25', { T: 'טמפרטורה [K]', S: 'קבוע השמש [W/m²]', α: 'אלבדו [%]' },
    'כדור הארץ: S ≈ 1361, אלבדו ≈ 30%, ומתקבלים כ־255K, בלי אפקט החממה.');
  eq('climate', 'חוק ההעתקה של וין', 'λ = 0.002897771955/T', { λ: 'אורך גל בשיא [m]', T: 'טמפרטורה [K]' });
  eq('climate', 'כוח קרינתי של CO₂', 'ΔF = 5.35·ln(C/C0)', { ΔF: 'כוח קרינתי [W/m²]', C: 'ריכוז CO₂ [ppm]', C0: 'ריכוז ייחוס [ppm]' },
    'ריכוז טרום־תעשייתי: 280 ppm.');
  eq('climate', 'התחממות בשיווי משקל', 'ΔT = S·ln(C/C0)/ln(2)', { ΔT: 'שינוי טמפרטורה [°C]', S: 'רגישות אקלימית [°C להכפלה]', C: 'ריכוז CO₂ [ppm]', C0: 'ריכוז ייחוס [ppm]' },
    'הערכת IPCC לרגישות: כ־3°C להכפלת הריכוז (טווח סביר 2.5–4).');
  compute('climate', 'CO₂ באטמוספרה: ppm ⇄ גיגהטון', [{ name: 'ppm', label: 'ריכוז [ppm]' }], ({ ppm }) => [
    { label: 'פחמן [GtC]', value: ppm * 2.124 },
    { label: 'פחמן דו־חמצני [GtCO₂]', value: ppm * 2.124 * 44.009 / 12.011 }
  ], '1 ppm של CO₂ באטמוספרה ≈ 2.124 גיגהטון פחמן.');
  eq('climate', 'פליטת CO₂ מבעירת דלק', 'M = L·k', { M: 'CO₂ [kg]', L: 'כמות דלק [ליטר]', k: 'מקדם פליטה [kg/L]' }, 'בנזין: 2.31, סולר: 2.68 ק״ג לליטר.');
  compute('climate', 'ימי מעלה לחימום ולקירור', [{ name: 'temps', label: 'טמפרטורות יומיות ממוצעות', type: 'text', placeholder: '12, 15, 21, 26, 19' },
    { name: 'base', label: 'טמפרטורת בסיס [°C]', default: '18' }], v => {
    const ts = list(v.temps), base = Number(v.base);
    if (!ts.length) throw new Noam.CalcError('הזינו טמפרטורות');
    return [
      { label: 'ימי מעלה לחימום (HDD)', value: ts.reduce((a, t) => a + Math.max(0, base - t), 0) },
      { label: 'ימי מעלה לקירור (CDD)', value: ts.reduce((a, t) => a + Math.max(0, t - base), 0) },
      { label: 'טמפרטורה ממוצעת', value: stats.mean(ts) }
    ];
  });
  compute('climate', 'אורך היום וגובה השמש', [{ name: 'lat', label: 'קו רוחב [°] (דרום שלילי)' }, { name: 'N', label: 'יום בשנה (1–365)' }], ({ lat, N }) => {
    const rad = Math.PI / 180;
    const decl = 23.44 * Math.sin(2 * Math.PI * (284 + N) / 365);
    const cosH = -Math.tan(lat * rad) * Math.tan(decl * rad);
    const hours = cosH <= -1 ? 24 : cosH >= 1 ? 0 : 2 * Math.acos(cosH) / rad / 15;
    const minutes = Math.min(59, Math.round((hours % 1) * 60));
    return [
      { label: 'נטיית השמש δ [°]', value: decl },
      { label: 'אורך היום [שעות]', value: hours },
      { label: 'אורך היום', text: Math.floor(hours) + ':' + String(minutes).padStart(2, '0') },
      { label: 'גובה השמש בצהריים [°]', value: 90 - Math.abs(lat - decl) }
    ];
  }, 'תל אביב: קו רוחב 32.1. היום הארוך בשנה: יום 172.');
  eq('climate', 'סולם בופור', 'v = 0.836·B^1.5', { v: 'מהירות רוח [m/s]', B: 'דרגת בופור' });
  eq('climate', 'עוצמת גשם', 'I = P/t', { I: 'עוצמה [mm/h]', P: 'כמות משקעים [mm]', t: 'משך [שעות]' });

  /* ---- statistics ---- */
  compute('stat', 'סטטיסטיקה תיאורית', [{ name: 'data', label: 'נתונים (מופרדים בפסיקים)', type: 'text', placeholder: '4, 8, 15, 16, 23, 42' }], v => {
    const xs = list(v.data);
    if (!xs.length) throw new Noam.CalcError('הזינו נתונים');
    const m = stats.modes(xs);
    const out = [
      { label: 'מספר נתונים n', value: xs.length },
      { label: 'סכום', value: xs.reduce((a, b) => a + b, 0) },
      { label: 'ממוצע', value: stats.mean(xs), expr: `mean(${xs.join(',')})` },
      { label: 'חציון', value: stats.median(xs) },
      { label: 'שכיח', text: m.length ? m.map(fmt).join(', ') : 'אין' },
      { label: 'מינימום', value: Math.min(...xs) },
      { label: 'מקסימום', value: Math.max(...xs) },
      { label: 'טווח', value: Math.max(...xs) - Math.min(...xs) },
      { label: 'רבעון ראשון Q1', value: stats.quantile(xs, 0.25) },
      { label: 'רבעון שלישי Q3', value: stats.quantile(xs, 0.75) },
      { label: 'סטיית תקן (אוכלוסייה) σ', value: Math.sqrt(stats.variance(xs, false)) },
      { label: 'שונות (אוכלוסייה)', value: stats.variance(xs, false) }
    ];
    if (xs.length > 1) out.push({ label: 'סטיית תקן (מדגם) s', value: Math.sqrt(stats.variance(xs, true)) }, { label: 'שונות (מדגם)', value: stats.variance(xs, true) });
    return out;
  });
  compute('stat', 'צירופים ותמורות', [{ name: 'n', label: 'n' }, { name: 'r', label: 'r' }], ({ n, r }) => [
    { label: 'צירופים C(n,r)', value: dist.combinations(n, r), expr: `nCr(${s(n)},${s(r)})` },
    { label: 'תמורות P(n,r)', value: dist.permutations(n, r), expr: `nPr(${s(n)},${s(r)})` },
    { label: 'עם חזרות nʳ', value: n ** r }
  ]);
  compute('stat', 'התפלגות בינומית', [{ name: 'n', label: 'מספר ניסויים n' }, { name: 'p', label: 'הסתברות הצלחה p' }, { name: 'k', label: 'מספר הצלחות k' }], ({ n, p, k }) => [
    { label: 'P(X = k)', value: dist.binompdf(n, p, k), expr: `binompdf(${s(n)},${s(p)},${s(k)})` },
    { label: 'P(X ≤ k)', value: dist.binomcdf(n, p, k) },
    { label: 'P(X ≥ k)', value: k <= 0 ? 1 : 1 - dist.binomcdf(n, p, k - 1) },
    { label: 'תוחלת', value: n * p },
    { label: 'סטיית תקן', value: Math.sqrt(n * p * (1 - p)) }
  ]);
  compute('stat', 'התפלגות נורמלית', [{ name: 'mu', label: 'ממוצע μ' }, { name: 'sigma', label: 'סטיית תקן σ' }, { name: 'x', label: 'ערך x' },
    { name: 'x2', label: 'ערך עליון (לטווח, לא חובה)', optional: true }], ({ mu, sigma, x, x2 }) => {
    const out = [
      { label: 'ציון תקן z', value: (x - mu) / sigma },
      { label: 'P(X ≤ x)', value: dist.normcdf(x, mu, sigma), expr: `normcdf(${s(x)},${s(mu)},${s(sigma)})` },
      { label: 'P(X ≥ x)', value: 1 - dist.normcdf(x, mu, sigma) }
    ];
    if (x2 !== undefined) out.push({ label: 'P(x ≤ X ≤ x2)', value: dist.normcdf(x2, mu, sigma) - dist.normcdf(x, mu, sigma) });
    return out;
  });
  compute('stat', 'אחוזון בהתפלגות נורמלית', [{ name: 'mu', label: 'ממוצע μ' }, { name: 'sigma', label: 'סטיית תקן σ' }, { name: 'p', label: 'הסתברות מצטברת (0–1)' }], ({ mu, sigma, p }) => [
    { label: 'x', value: dist.invnorm(p, mu, sigma), expr: `invnorm(${s(p)},${s(mu)},${s(sigma)})` },
    { label: 'z', value: dist.invnorm(p) }
  ]);
  eq('stat', 'ציון תקן', 'z = (x - μ)/σ', { z: 'z', x: 'ערך', μ: 'ממוצע', σ: 'סטיית תקן' });
  compute('stat', 'התפלגות פואסון', [{ name: 'l', label: 'קצב λ' }, { name: 'k', label: 'מספר אירועים k' }], ({ l, k }) => [
    { label: 'P(X = k)', value: dist.poissonpdf(l, k) },
    { label: 'P(X ≤ k)', value: dist.poissoncdf(l, k) },
    { label: 'P(X ≥ k)', value: k <= 0 ? 1 : 1 - dist.poissoncdf(l, k - 1) }
  ]);
  compute('stat', 'רגרסיה לינארית', [{ name: 'xs', label: 'ערכי x', type: 'text', placeholder: '1, 2, 3, 4' }, { name: 'ys', label: 'ערכי y', type: 'text', placeholder: '2.1, 3.9, 6.2, 7.8' }], v => {
    const r = stats.regression(list(v.xs), list(v.ys));
    return [{ label: 'שיפוע a', value: r.slope }, { label: 'חותך b', value: r.intercept },
      { label: 'מקדם מתאם r', value: r.r }, { label: 'r²', value: r.r * r.r },
      { label: 'קו הרגרסיה', text: `y = ${fmt(r.slope)}x ${r.intercept < 0 ? '−' : '+'} ${fmt(Math.abs(r.intercept))}` }];
  });
  compute('stat', 'רווח סמך לממוצע', [{ name: 'm', label: 'ממוצע מדגם' }, { name: 's', label: 'סטיית תקן' }, { name: 'n', label: 'גודל מדגם n' }, { name: 'c', label: 'רמת ביטחון [%]', default: '95' }], ({ m, s, n, c }) => {
    const z = dist.invnorm(1 - (1 - c / 100) / 2), e = z * s / Math.sqrt(n);
    return [{ label: 'z קריטי', value: z }, { label: 'טעות תקן', value: e }, { label: 'גבול תחתון', value: m - e }, { label: 'גבול עליון', value: m + e }];
  });
  compute('stat', 'ממוצע משוקלל', [{ name: 'xs', label: 'ערכים', type: 'text', placeholder: '90, 80, 70' }, { name: 'ws', label: 'משקלים', type: 'text', placeholder: '3, 2, 1' }], v => {
    const xs = list(v.xs), ws = list(v.ws);
    if (xs.length !== ws.length) throw new Noam.CalcError('יש להזין משקל לכל ערך');
    const total = ws.reduce((a, b) => a + b, 0);
    return [{ label: 'ממוצע משוקלל', value: xs.reduce((s, x, i) => s + x * ws[i], 0) / total }];
  });

  /* ---- economics ---- */
  eq('econ', 'ריבית דריבית', 'FV = PV·(1 + r/100/k)^(k·t)', { FV: 'ערך עתידי', PV: 'סכום התחלתי', r: 'ריבית שנתית [%]', k: 'צבירות בשנה', t: 'שנים' });
  eq('econ', 'ריבית פשוטה', 'I = P·r/100·t', { I: 'ריבית', P: 'קרן', r: 'ריבית שנתית [%]', t: 'שנים' });
  eq('econ', 'ערך נוכחי', 'PV = FV/(1 + r/100)^t', { PV: 'ערך נוכחי', FV: 'ערך עתידי', r: 'היוון שנתי [%]', t: 'שנים' });
  eq('econ', 'החזר חודשי (שפיצר)', 'M = P·(r/1200)/(1 - (1 + r/1200)^(-N))', { M: 'החזר חודשי', P: 'סכום ההלוואה', r: 'ריבית שנתית [%]', N: 'מספר חודשים' });
  eq('econ', 'חיסכון חודשי קבוע', 'FV = M·((1 + r/1200)^N - 1)/(r/1200)', { FV: 'סכום צבור', M: 'הפקדה חודשית', r: 'תשואה שנתית [%]', N: 'מספר חודשים' });
  eq('econ', 'שינוי באחוזים', 'p = (b - a)/a·100', { p: 'שינוי [%]', a: 'ערך ישן', b: 'ערך חדש' });
  eq('econ', 'מחיר כולל מע״מ', 'T = P·(1 + v/100)', { T: 'מחיר כולל', P: 'מחיר לפני מע״מ', v: 'מע״מ [%]' }, 'מע״מ בישראל: 18%');
  eq('econ', 'מחיר אחרי הנחה', 'T = P·(1 - d/100)', { T: 'מחיר סופי', P: 'מחיר מקורי', d: 'הנחה [%]' });
  eq('econ', 'צמיחה שנתית ממוצעת (CAGR)', 'g = ((E/S)^(1/t) - 1)·100', { g: 'צמיחה [%]', S: 'ערך התחלתי', E: 'ערך סופי', t: 'שנים' });
  eq('econ', 'ריבית ריאלית', 'R = ((1 + n/100)/(1 + i/100) - 1)·100', { R: 'ריאלית [%]', n: 'נומינלית [%]', i: 'אינפלציה [%]' });
  eq('econ', 'נקודת איזון', 'Q = FC/(P - VC)', { Q: 'כמות', FC: 'עלויות קבועות', P: 'מחיר ליחידה', VC: 'עלות משתנה ליחידה' });
  eq('econ', 'שיעור רווח', 'm = (P - C)/P·100', { m: 'רווח [%]', P: 'מחיר מכירה', C: 'עלות' });
  eq('econ', 'גמישות מחיר', 'E = ((Q2 - Q1)/Q1)/((P2 - P1)/P1)', { E: 'גמישות', Q1: 'כמות ישנה', Q2: 'כמות חדשה', P1: 'מחיר ישן', P2: 'מחיר חדש' });
  compute('econ', 'ערך נוכחי נקי (NPV)', [{ name: 'r', label: 'שיעור היוון [%]' }, { name: 'cf', label: 'תזרימים (הראשון היום)', type: 'text', placeholder: '-1000, 300, 400, 500' }], v => [
    { label: 'NPV', value: finance.npv(v.r / 100, list(v.cf)) }
  ]);
  compute('econ', 'שיעור תשואה פנימי (IRR)', [{ name: 'cf', label: 'תזרימים (הראשון היום)', type: 'text', placeholder: '-1000, 300, 400, 500' }], v => [
    { label: 'IRR [%]', value: finance.irr(list(v.cf)) * 100 }
  ]);

  /* ---- conversions ---- */
  eq('conv', 'צלזיוס ⇄ פרנהייט', 'F = C·9/5 + 32', { C: '°C', F: '°F' });
  eq('conv', 'צלזיוס ⇄ קלווין', 'K = C + 273.15', { C: '°C', K: 'K' });
  eq('conv', 'קמ״ש ⇄ מטר לשנייה', 'kmh = ms·3.6', { kmh: 'קמ״ש', ms: 'm/s' });
  eq('conv', 'מעלות ⇄ רדיאנים', 'rad = deg·π/180', { deg: 'מעלות', rad: 'רדיאנים' });
  eq('conv', 'אינץ׳ ⇄ סנטימטר', 'cm = inch·2.54', { inch: 'אינץ׳', cm: 'ס״מ' });
  eq('conv', 'רגל ⇄ מטר', 'm = ft·0.3048', { ft: 'רגל', m: 'מטר' });
  eq('conv', 'מייל ⇄ קילומטר', 'km = mi·1.609344', { mi: 'מייל', km: 'ק״מ' });
  eq('conv', 'פאונד ⇄ קילוגרם', 'kg = lb·0.45359237', { lb: 'פאונד', kg: 'ק״ג' });
  eq('conv', 'גלון ⇄ ליטר', 'L = gal·3.785411784', { gal: 'גלון (ארה״ב)', L: 'ליטר' });
  eq('conv', 'אטמוספירה ⇄ פסקל', 'Pa = at·101325', { at: 'אטמוספירות', Pa: 'פסקל' });
  eq('conv', 'קלוריה ⇄ ג׳ול', 'J = cal·4.184', { cal: 'קלוריות', J: 'ג׳ול' });
  eq('conv', 'קוט״ש ⇄ ג׳ול', 'J = kWh·3600000', { kWh: 'קוט״ש', J: 'ג׳ול' });

  /* ---- reference lists ---- */
  const CONSTANT_LIST = Object.entries(Noam.CONSTANTS).map(([symbol, c]) => ({ symbol, ...c }));
  const FUNCTION_LIST = [
    ['sin(', 'סינוס, cos(, tan( באותה צורה'], ['sin⁻¹(', 'ארקסינוס'], ['sinh(', 'סינוס היפרבולי'],
    ['log(', 'לוג בבסיס 10, או log(x, בסיס)'], ['ln(', 'לוג טבעי'], ['√(', 'שורש'], ['root(', 'שורש n: root(x, n)'],
    ['abs(', 'ערך מוחלט'], ['round(', 'עיגול: round(x, ספרות)'], ['floor(', 'עיגול כלפי מטה'], ['ceil(', 'עיגול כלפי מעלה'],
    ['mod(', 'שארית: mod(a, b)'], ['gcd(', 'מחלק משותף מרבי'], ['lcm(', 'כפולה משותפת מזערית'],
    ['nCr(', 'צירופים: nCr(n, r)'], ['nPr(', 'תמורות: nPr(n, r)'], ['!', 'עצרת'],
    ['d/dx(', 'נגזרת: d/dx(ביטוי, נקודה)'], ['d²/dx²(', 'נגזרת שנייה'], ['∫(', 'אינטגרל: ∫(ביטוי, מ־, עד)'],
    ['Σ(', 'סכום: Σ(ביטוי ב־n, מ־, עד)'], ['Π(', 'מכפלה: Π(ביטוי ב־n, מ־, עד)'], ['lim(', 'גבול: lim(ביטוי, נקודה)'],
    ['solve(', 'פתרון: solve(x^2 = 2)'], ['mean(', 'ממוצע של רשימה'], ['median(', 'חציון'], ['stdev(', 'סטיית תקן (מדגם)'],
    ['stdevp(', 'סטיית תקן (אוכלוסייה)'], ['normcdf(', 'נורמלית מצטברת: normcdf(x, μ, σ)'], ['invnorm(', 'אחוזון נורמלי: invnorm(p, μ, σ)'],
    ['binompdf(', 'בינומית: binompdf(n, p, k)'], ['molar("', 'מסה מולרית: molar("H2O")'],
    ['npv(', 'npv(שיעור, תזרים0, תזרים1, …)'], ['irr(', 'irr(תזרים0, תזרים1, …)'], ['pmt(', 'תשלום תקופתי: pmt(ריבית, תקופות, קרן)'],
    ['rand()', 'מספר אקראי בין 0 ל־1'], ['randint(', 'שלם אקראי: randint(a, b)']
  ].map(([insert, label]) => ({ insert, label }));

  return { CATEGORIES, FORMULAS: F, CONSTANT_LIST, FUNCTION_LIST, list };
});
