/* Formula catalog. "eq" entries are equations: leave one field empty (or pick it) and it is solved for.
   "compute" entries take inputs and return a list of labelled results. */
(function (root, factory) {
  const api = factory(root.Noam || (typeof require === 'function' ? require('./engine.js') : null),
    root.NoamMath || (typeof require === 'function' ? require('./mathtext.js') : null),
    root.NoamUnits || (typeof require === 'function' ? require('./units.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoamFormulas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Noam, M, U) {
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
    { name: 'a', label: 'המקדם של x²' }, { name: 'b', label: 'המקדם של x' }, { name: 'c', label: 'המקדם החופשי' }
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
  eq('math', 'מרחק בין שתי נקודות', 'd = √((x2-x1)^2 + (y2-y1)^2)', { d: 'מרחק', x1: 'x של נקודה 1', y1: 'y של נקודה 1', x2: 'x של נקודה 2', y2: 'y של נקודה 2' });
  eq('math', 'שיפוע ישר', 'm = (y2-y1)/(x2-x1)', { m: 'שיפוע', x1: 'x של נקודה 1', y1: 'y של נקודה 1', x2: 'x של נקודה 2', y2: 'y של נקודה 2' });
  eq('math', 'משפט הקוסינוסים', 'c^2 = a^2 + b^2 - 2·a·b·cos(γ)', { c: 'צלע מול γ', a: 'צלע a', b: 'צלע b', γ: 'זווית γ' }, 'הזווית לפי מצב DEG/RAD');
  eq('math', 'משפט הסינוסים', 'a/sin(α) = b/sin(β)', { a: 'צלע a', α: 'זווית מול a', b: 'צלע b', β: 'זווית מול b' }, 'הזוויות לפי מצב DEG/RAD');
  eq('math', 'סדרה חשבונית: איבר כללי', 'an = a1 + (n-1)·d', { an: 'האיבר במקום n', a1: 'האיבר הראשון', n: 'מקום האיבר', d: 'הפרש הסדרה' });
  eq('math', 'סדרה חשבונית: סכום', 'Sn = n/2·(2·a1 + (n-1)·d)', { Sn: 'סכום n איברים', a1: 'האיבר הראשון', n: 'מספר האיברים', d: 'הפרש הסדרה' });
  eq('math', 'סדרה הנדסית: איבר כללי', 'an = a1·q^(n-1)', { an: 'האיבר במקום n', a1: 'האיבר הראשון', q: 'מנת הסדרה', n: 'מקום האיבר' });
  eq('math', 'סדרה הנדסית: סכום', 'Sn = a1·(q^n - 1)/(q - 1)', { Sn: 'סכום n איברים', a1: 'האיבר הראשון', q: 'מנת הסדרה', n: 'מספר האיברים' });
  eq('math', 'לוגריתם בכל בסיס', 'y = ln(X)/ln(b)', { y: 'הלוגריתם', X: 'המספר', b: 'בסיס' });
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
  eq('chem', 'חוק הגזים המשולב', 'P1·V1/T1 = P2·V2/T2', { P1: 'לחץ התחלתי', V1: 'נפח התחלתי', T1: 'טמפרטורה התחלתית [K]', P2: 'לחץ סופי', V2: 'נפח סופי', T2: 'טמפרטורה סופית [K]' });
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

  /* ---- climate: the course formula sheet (מבוא לאקלים, 2027) ---- */
  const DR = Math.PI / 180;
  const OMEGA = 7.27e-5;   // Earth's angular speed [rad/s], as on the sheet
  // planet and orbit
  eq('climate', 'כדוריות (Flattening)', 'f = (Req - Rp)/Req', { f: 'כדוריות', Req: 'רדיוס בקו המשווה', Rp: 'רדיוס קוטבי' });
  eq('climate', 'אזור זמן: מעלות ⇄ שעות', 'h = deg/15', { h: 'הפרש שעות', deg: 'הפרש קו אורך [°]' }, 'שעה אחת = 15°.');
  eq('climate', 'מעגליות מסלול (Eccentricity)', 'e_c = (Ap - Pe)/(Ap + Pe)', { e_c: 'מעגליות', Ap: 'אפהליון (נקודה רחוקה)', Pe: 'פריהליון (נקודה קרובה)' });
  eq('climate', 'מהירות קווית בקו המשווה', 'V = 2π·R/T', { V: 'מהירות', R: 'רדיוס', T: 'זמן סיבוב' }, 'כדור הארץ: R = 6371 km, T = 24 h → כ־1668 קמ״ש.');
  eq('climate', 'מהירות זוויתית', 'ω = 360/T', { ω: 'מהירות זוויתית [°/יחידת זמן]', T: 'זמן סיבוב' }, 'כדור הארץ: 15° לשעה. ברדיאנים: Ω = 2π/T = 7.27·10⁻⁵ rad/s.');
  eq('climate', 'מהירות קווית בקו רוחב', 'V = Veq·cos(θ°)', { V: 'מהירות בקו הרוחב', Veq: 'מהירות בקו המשווה', θ: 'קו רוחב [°]' });
  eq('climate', 'היקף בקו רוחב', 'P = 2π·R·cos(θ°)', { P: 'היקף', R: 'רדיוס', θ: 'קו רוחב [°]' });
  // atmosphere: density, pressure, gases
  eq('climate', 'צפיפות האוויר בגובה', 'ρ = ρ0·exp(-α·z/T)', { ρ: 'צפיפות [kg/m³]', ρ0: 'צפיפות בפני הים [kg/m³]', α: 'α [K/m]', z: 'גובה [m]', T: 'טמפרטורה [K]' },
    'לפי דף הנוסחאות: α = 0.04 K/m, ρ0 = 1.225.');
  eq('climate', 'לחץ האוויר בגובה (אקספוננציאלי)', 'P = P0·exp(-α·z/T)', { P: 'לחץ [Pa]', P0: 'לחץ בפני הים [Pa]', α: 'α [K/m]', z: 'גובה [m]', T: 'טמפרטורה [K]' },
    'לפי דף הנוסחאות: α = 0.0342 K/m (g/R), P0 = 101325 Pa.');
  eq('climate', 'לחץ האוויר בפני הים (משקל עמוד)', 'P0 = m·g/(4π·r^2)', { P0: 'לחץ [Pa]', m: 'מסת האטמוספרה [kg]', g: 'כבידה [m/s²]', r: 'רדיוס [m]' }, 'P = F/A.');
  eq('climate', 'צפיפות', 'ρ = m/V', { ρ: 'צפיפות [kg/m³]', m: 'מסה [kg]', V: 'נפח [m³]' });
  eq('climate', 'חוק הגזים (צפיפות האוויר)', 'P = ρ·R·T', { P: 'לחץ [Pa]', ρ: 'צפיפות [kg/m³]', R: 'קבוע הגז [J/(kg·K)]', T: 'טמפרטורה [K]' },
    'אוויר יבש: R = 287. אדי מים: R = 461.5.');
  eq('climate', 'לחץ הידרוסטטי', 'P = ρ·g·h', { P: 'לחץ [Pa]', ρ: 'צפיפות [kg/m³]', g: 'כבידה [m/s²]', h: 'עומק [m]' }, 'מים: ρ = 1000, g = 9.8.');
  eq('climate', 'לחץ הידרוסטטי כולל', 'P = ρ·g·h + Patm', { P: 'לחץ כולל [Pa]', ρ: 'צפיפות [kg/m³]', g: 'כבידה [m/s²]', h: 'עומק [m]', Patm: 'לחץ אטמוספרי [Pa]' });
  compute('climate', 'חוק דלטון: לחצים חלקיים', [{ name: 'ps', label: 'לחצים חלקיים', type: 'text', placeholder: '78, 21, 0.93, 0.04' }], v => {
    const ps = list(v.ps), total = ps.reduce((a, b) => a + b, 0);
    return [{ label: 'לחץ כולל', value: total }, ...ps.map((p, i) => ({ label: `חלק ${i + 1} [%]`, value: p / total * 100 }))];
  });
  // temperature profile
  const LAYERS = [[0, 12, -6.5], [12, 22, 1], [22, 48, 2.8], [48, 85, -2.8], [85, 112, 12]];   // km, km, K/km (sheet values)
  compute('climate', 'טמפרטורה לפי גובה (שכבות האטמוספרה)', [{ name: 'z', label: 'גובה [km] (0–112)' }, { name: 'T0', label: 'טמפרטורה בפני הים [°C]', default: '15' }], ({ z, T0 }) => {
    if (z < 0 || z > 112) throw new Noam.CalcError('גובה: בין 0 ל־112 ק״מ');
    let T = T0, layer = 0;
    for (const [a, b, rate] of LAYERS) {
      T += rate * (Math.min(z, b) - a);
      if (z <= b) break;
      layer++;
    }
    const names = ['טרופוספרה (6.5°− לק״מ)', 'סטרטוספרה תחתונה (1°+ לק״מ)', 'סטרטוספרה עליונה (2.8°+ לק״מ)', 'מזוספרה (2.8°− לק״מ)', 'תרמוספרה (12°+ לק״מ)'];
    return [{ label: 'טמפרטורה [°C]', value: T }, { label: 'טמפרטורה [K]', value: T + 273.15 }, { label: 'שכבה', text: names[Math.min(layer, 4)] }];
  }, 'T(z) = Tb + קצב·(z − בסיס השכבה), כמו בדף הנוסחאות. Tb היא הטמפרטורה בבסיס השכבה.');
  eq('climate', 'טמפרטורה בשכבה (Tb + קצב·Δz)', 'T = Tb + Γ·(z - zb)', { T: 'טמפרטורה', Tb: 'טמפרטורה בבסיס השכבה', Γ: 'קצב [K/m]', z: 'גובה [m]', zb: 'בסיס השכבה [m]' },
    '0–12 ק״מ: −0.0065, 12–22: +0.001, 22–48: +0.0028, 48–85: −0.0028, 85–112: +0.012 K/m.');
  // humidity
  eq('climate', 'לחץ אדים באוויר', 'e_v = ρ·R·T', { e_v: 'לחץ אדים [Pa]', ρ: 'צפיפות האדים [kg/m³]', R: 'קבוע הגז [J/(kg·K)]', T: 'טמפרטורה [K]' }, 'אדי מים: R = 461.5.');
  eq('climate', 'לחץ אדים ברוויה (קלאוזיוס־קלפיירון)', 'es = e0·exp(5423·(1/T0 - 1/T))', { es: 'לחץ אדים רווי [kPa]', e0: 'e0 [kPa]', T0: 'T0 [K]', T: 'טמפרטורה [K]' },
    'e0 = 0.6113 kPa, T0 = 273.15 K.');
  eq('climate', 'לחות יחסית', 'RH = AH/PH·100', { RH: 'לחות יחסית [%]', AH: 'לחות מוחלטת (לחץ אדים)', PH: 'לחות פוטנציאלית (רוויה)' });
  eq('climate', 'נקודת הטל (קירוב)', 'Td = T - (100 - RH)/5', { Td: 'נקודת טל [°C]', T: 'טמפרטורה [°C]', RH: 'לחות יחסית [%]' });
  // heat
  eq('climate', 'הולכת חום', 'Q = -K·A·ΔT/Δx', { Q: 'שטף חום [W]', K: 'מוליכות החומר', A: 'שטח [m²]', ΔT: 'הפרש טמפרטורה', Δx: 'עובי [m]' });
  eq('climate', 'הסעת חום', 'Q = h·A·(Ts - Tf)', { Q: 'שטף חום [W]', h: 'מקדם החומר', A: 'שטח [m²]', Ts: 'טמפרטורת הקרקע', Tf: 'טמפרטורת הנוזל' });
  eq('climate', 'חום מוחשי', 'Q = m·c·ΔT', { Q: 'חום [J]', m: 'מסה [kg]', c: 'חום סגולי [J/(kg·K)]', ΔT: 'שינוי טמפרטורה' }, 'אוויר: 1004, מים: 4186.');
  eq('climate', 'חום כמוס', 'Q = m·L', { Q: 'חום [J]', m: 'מסה [kg]', L: 'חום כמוס [J/kg]' }, 'התאדות: L = 2.5·10⁶ J/kg.');
  // radiation
  eq('climate', 'אורך גל ממחזור', 'λ = c·t', { λ: 'אורך גל [m]', c: 'מהירות האור [m/s]', t: 'מחזור [s]' }, 'c = 3·10⁸ m/s.');
  eq('climate', 'תדירות', 'f = c/λ', { f: 'תדירות [Hz]', c: 'מהירות האור [m/s]', λ: 'אורך גל [m]' }, 'c = 3·10⁸ m/s.');
  eq('climate', 'אנרגיית פוטון (פלאנק)', 'E = ℎ·c₀/λ', { E: 'אנרגיה [J]', λ: 'אורך גל [m]' });
  eq('climate', 'אנרגיית פוטון לפי תדירות', 'E = ℎ·f', { E: 'אנרגיה [J]', f: 'תדירות [Hz]' });
  eq('climate', 'חוק וין (ננומטר)', 'λ = 2898000/T', { λ: 'אורך גל בשיא [nm]', T: 'טמפרטורה [K]' });
  eq('climate', 'חוק סטפן־בולצמן (גוף שחור)', 'E = σ_SB·T^4', { E: 'שטף קרינה [W/m²]', T: 'טמפרטורה [K]' });
  eq('climate', 'עוצמת קרינה כתלות במרחק', 'I2 = I1·(r1/r2)^2', { I2: 'עוצמה במרחק r₂', I1: 'עוצמה במרחק r₁', r1: 'מרחק 1', r2: 'מרחק 2' }, 'חוק ריבוע המרחק ההפוך.');
  eq('climate', 'בהירות כוכב (Luminosity)', 'L = σ_SB·T^4·4π·R^2', { L: 'בהירות [W]', T: 'טמפרטורת פני השטח [K]', R: 'רדיוס [m]' }, 'השמש: L ≈ 3.9·10²⁶ W.');
  eq('climate', 'קבוע השמש במרחק r', 'S = L/(4π·r^2)', { S: 'קבוע השמש [W/m²]', L: 'בהירות [W]', r: 'מרחק מהשמש [m]' }, 'כדור הארץ: r = 1.5·10¹¹ m → כ־1370 W/m².');
  eq('climate', 'טמפרטורה ממוצעת עם אלבדו וגזי חממה', 'T = (S·(1 - α)/(4·σ_SB·(1 - GHG)))^0.25', { T: 'טמפרטורה [K]', S: 'קבוע השמש [W/m²]', α: 'אלבדו (0–1)', GHG: 'גזי חממה (0–1)' },
    'לפי הדף: S = 1370, α = 0.3, GHG = 0.39 → כ־288K.');
  // sun angle and insolation
  eq('climate', 'קרינה נכנסת לפי זווית פגיעה', 'I = I0·sin(β°)', { I: 'קרינה נכנסת', I0: 'קרינה בניצב', β: 'זווית השמש [°]' }, 'I0 = 1 נותן את החלק היחסי. בדף: I0 = 960 W/m².');
  eq('climate', 'קרינה נכנסת לפי קו רוחב', 'I = I0·sin((90 - θ)°)', { I: 'קרינה נכנסת', I0: 'קרינה בניצב', θ: 'קו רוחב [°]' });
  eq('climate', 'קרינה לפי קו רוחב ונטיית השמש', 'I = I0·sin((90 - θ + δ)°)', { I: 'קרינה נכנסת', I0: 'קרינה בניצב', θ: 'קו רוחב [°]', δ: 'נטיית השמש [°]' },
    'שקול ל־sin(90 − |θ − δ|) בחצי הכדור הצפוני.');
  compute('climate', 'נטיית השמש וזווית השמש בצהריים', [{ name: 'n', label: 'מספר היום בשנה (1–365)' }, { name: 'lat', label: 'קו רוחב [°] (לא חובה)', optional: true }], ({ n, lat }) => {
    const d = 23.45 * Math.sin(360 / 365 * (284 + n) * DR);
    const out = [{ label: 'נטיית השמש δ [°]', value: d }];
    if (Number.isFinite(lat)) {
      const b = 90 - Math.abs(lat - d);
      out.push({ label: 'זווית השמש בצהריים β [°]', value: b }, { label: 'קרינה יחסית sin(β)', value: Math.sin(b * DR) });
    }
    return out;
  }, 'δ = 23.45°·sin(360/365·(284 + n)). β = 90° − |θ − δ|. 21.6: ‎+23.45°, 21.12: ‎−23.45°.');
  eq('climate', 'זווית השמש בצהריים', 'β = 90 - abs(θ - δ)', { β: 'זווית השמש [°]', θ: 'קו רוחב [°]', δ: 'נטיית השמש [°]' });
  // wind and forces
  compute('climate', 'רוח: רכיבים u, v ⇄ מהירות וכיוון', [{ name: 'u', label: 'u: רכיב מזרח־מערב' }, { name: 'v', label: 'v: רכיב צפון־דרום' }], ({ u, v }) => {
    const dir = ((Math.atan2(u, v) / DR) + 180 + 360) % 360;
    return [{ label: 'מהירות V', value: Math.hypot(u, v) }, { label: 'כיוון (ממנו נושבת) [°]', value: dir },
      { label: 'כיוון התנועה [°]', value: (dir + 180) % 360 }];
  }, 'V = √(u² + v²). כיוון מטאורולוגי: 0° = מצפון, 90° = ממזרח.');
  compute('climate', 'רוח: מהירות וזווית ⇄ רכיבים', [{ name: 'V', label: 'מהירות V' }, { name: 'th', label: 'זווית θ [°]' }], ({ V, th }) => [
    { label: 'u = V·sin(θ)', value: V * Math.sin(th * DR) }, { label: 'v = V·cos(θ)', value: V * Math.cos(th * DR) }
  ]);
  eq('climate', 'כוח גרדיאנט הלחץ', 'a = -1/ρ·ΔP/Δx', { a: 'תאוצה [m/s²]', ρ: 'צפיפות [kg/m³]', ΔP: 'הפרש לחץ [Pa]', Δx: 'מרחק [m]' });
  compute('climate', 'כוח קוריוליס', [{ name: 'lat', label: 'קו רוחב θ [°]' }, { name: 'm', label: 'מסה [kg] (לא חובה)', optional: true }, { name: 'v', label: 'מהירות [m/s] (לא חובה)', optional: true }], ({ lat, m, v }) => {
    const f = 2 * OMEGA * Math.sin(lat * DR);
    const out = [{ label: 'פרמטר קוריוליס f [1/s]', value: f }];
    if (Number.isFinite(v)) out.push({ label: 'תאוצה f·v [m/s²]', value: f * v });
    if (Number.isFinite(v) && Number.isFinite(m)) out.push({ label: 'כוח f·m·v [N]', value: f * m * v });
    return out;
  }, 'f = 2Ω·sin(θ), Ω = 7.27·10⁻⁵ rad/s.');
  compute('climate', 'רוח גאוסטרופית', [{ name: 'dP', label: 'הפרש לחץ ΔP [Pa]' }, { name: 'dn', label: 'מרחק בין האיזוברים Δn [m]' },
    { name: 'lat', label: 'קו רוחב [°]' }, { name: 'rho', label: 'צפיפות ρ [kg/m³]', default: '1.225' }], ({ dP, dn, lat, rho }) => {
    const f = 2 * OMEGA * Math.sin(lat * DR);
    if (f === 0) throw new Noam.CalcError('בקו המשווה אין רוח גאוסטרופית');
    const vg = Math.abs(dP / dn) / (rho * f);
    return [{ label: 'מהירות Vg [m/s]', value: vg }, { label: 'מהירות [km/h]', value: vg * 3.6 }, { label: 'פרמטר קוריוליס f', value: f }];
  }, 'Vg = 1/(ρ·f)·ΔP/Δn.');
  compute('climate', 'הספקטרום האלקטרומגנטי', [{ name: 'l', label: 'אורך גל [nm]' }], ({ l }) => {
    const bands = [[0.01, 'קרני גמא'], [10, 'קרני רנטגן'], [380, 'אולטרה סגול'], [450, 'סגול'], [495, 'כחול'], [570, 'ירוק'],
      [590, 'צהוב'], [620, 'כתום'], [750, 'אדום'], [1e6, 'תת אדום'], [1e9, 'מיקרוגל'], [Infinity, 'רדיו']];
    if (!(l > 0)) throw new Noam.CalcError('אורך גל חיובי');
    return [{ label: 'סוג הגל', text: bands.find(([max]) => l < max)[1] },
      { label: 'תדירות [Hz]', value: 3e8 / (l * 1e-9) }, { label: 'אנרגיית פוטון [J]', value: 6.62607015e-34 * 3e8 / (l * 1e-9) }];
  });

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
  compute('stat', 'צירופים ותמורות', [{ name: 'n', label: 'מספר הפריטים' }, { name: 'r', label: 'כמה בוחרים' }], ({ n, r }) => [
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
  eq('stat', 'ציון תקן', 'z = (x - μ)/σ', { z: 'ציון התקן', x: 'ערך', μ: 'ממוצע', σ: 'סטיית תקן' });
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

  /* ---- a formula as a line of the calculator ----
     An equation is written out with the calculator's own signs. The "compute" entries are
     worked out by code, so each of their results has its line here, by the result's label.
     [ ] holds a part that is left out while its optional value is empty; xy stands for the
     products of the two lists, pair by pair. Degrees are marked °, so DEG and RAD agree. */
  const DISC = 'b^2-4·a·c';
  const VAPOUR = '6.1094·exp(17.625·T/(T+243.04))';
  const MAGNUS = '(ln(RH/100)+17.625·T/(243.04+T))';
  const DAY_TILT = '23.44·sin((360·(284+N)/365)°)';
  const TILT = '23.45·sin((360/365·(284+n))°)';
  const CORIOLIS = '2·0.0000727·sin(lat°)';
  const LAYERED = 'T0-6.5·min(z,12)+max(0,min(z,22)-12)+2.8·max(0,min(z,48)-22)-2.8·max(0,min(z,85)-48)+12·max(0,z-85)';
  const SLOPE = '(mean(xy)-mean(xs)·mean(ys))/varp(xs)';
  const Z95 = 'invnorm(1-(1-c/100)/2)';
  const LINES = {
    'משוואה ריבועית  ax² + bx + c = 0': { 'x₁': `(-b+√(${DISC}))/(2·a)`, 'x₂': `(-b-√(${DISC}))/(2·a)`, 'דיסקרימיננטה Δ': DISC,
      'קודקוד x': '-b/(2·a)', 'קודקוד y': 'c-b^2/(4·a)' },
    'נגזרת בנקודה': { "f'(a)": 'd/dx(f,a)' },
    'נגזרת שנייה בנקודה': { "f''(a)": 'd²/dx²(f,a)' },
    'משיק לגרף בנקודה': { 'שיפוע m': 'd/dx(f,a)', 'חותך b': 'lim(f,x,a)-a·d/dx(f,a)' },
    'אינטגרל מסוים': { '∫ f(x) dx': '∫(f,x,a,b)' },
    'שטח בין שני גרפים': { 'שטח': '∫(abs((f)-(g)),x,a,b)' },
    'ערך ממוצע של פונקציה': { 'ממוצע': '∫(f,x,a,b)/(b-a)' },
    'נפח גוף סיבוב סביב ציר x': { 'נפח': 'π·∫((f)^2,x,a,b)' },
    'אורך קשת': { 'אורך': '∫(√(1+d/dx(f,x)^2),x,a,b)' },
    'גבול': { 'גבול': 'lim(f,x,a)' },
    'סכום טור  Σ': { 'סכום': 'Σ(f,n,a,b)' },
    'פתרון משוואה': { 'x': 'solve(f,x[,g])' },
    'נקודות קיצון (חיפוש סביב ניחוש)': { 'x': 'solve(d/dx(f,x),x,g)' },
    'מסה מולרית מנוסחה': { 'M [g/mol]': 'molar("formula")' },
    'נקודת טל ולחות מוחלטת': { 'נקודת טל [°C]': `243.04·${MAGNUS}/(17.625-${MAGNUS})`, 'לחץ אדים [hPa]': `${VAPOUR}·RH/100`,
      'לחץ אדים רווי [hPa]': VAPOUR, 'לחות מוחלטת [g/m³]': `216.7·${VAPOUR}·RH/100/(T+273.15)` },
    // The same regression (Rothfusz), with its coefficients for °C.
    'מדד חום (טמפרטורה מורגשת בחום)': { 'מדד חום מעל 27°C': '-8.784695+1.61139411·T+2.338549·RH-0.14611605·T·RH-0.012308094·T^2-0.016424828·RH^2+0.002211732·T^2·RH+0.00072546·T·RH^2-0.000003582·T^2·RH^2' },
    'מדד הומידקס': { 'הומידקס': 'T+0.5555·(6.11·exp(5417.753·(1/273.16-1/(273.15+Td)))-10)' },
    'CO₂ באטמוספרה: ppm ⇄ גיגהטון': { 'פחמן [GtC]': 'ppm·2.124', 'פחמן דו־חמצני [GtCO₂]': 'ppm·2.124·44.009/12.011' },
    'ימי מעלה לחימום ולקירור': { 'טמפרטורה ממוצעת': 'mean(temps)' },
    'אורך היום וגובה השמש': { 'אורך היום [שעות]': `24·acos(-tan(lat°)·tan((${DAY_TILT})°))/acos(-1)`, 'נטיית השמש δ [°]': DAY_TILT,
      'גובה השמש בצהריים [°]': `90-abs(lat-${DAY_TILT})` },
    'חוק דלטון: לחצים חלקיים': { 'לחץ כולל': 'sum(ps)' },
    'טמפרטורה לפי גובה (שכבות האטמוספרה)': { 'טמפרטורה [°C]': LAYERED, 'טמפרטורה [K]': LAYERED + '+273.15' },
    'נטיית השמש וזווית השמש בצהריים': { 'נטיית השמש δ [°]': TILT, 'זווית השמש בצהריים β [°]': `90-abs(lat-${TILT})`,
      'קרינה יחסית sin(β)': `sin((90-abs(lat-${TILT}))°)` },
    'רוח: רכיבים u, v ⇄ מהירות וכיוון': { 'מהירות V': '√(u^2+v^2)', 'כיוון (ממנו נושבת) [°]': 'mod(atan2(u,v)·180/acos(-1)+180,360)',
      'כיוון התנועה [°]': 'mod(atan2(u,v)·180/acos(-1),360)' },
    'רוח: מהירות וזווית ⇄ רכיבים': { 'u = V·sin(θ)': 'V·sin(th°)', 'v = V·cos(θ)': 'V·cos(th°)' },
    'כוח קוריוליס': { 'פרמטר קוריוליס f [1/s]': CORIOLIS, 'תאוצה f·v [m/s²]': CORIOLIS + '·v', 'כוח f·m·v [N]': CORIOLIS + '·m·v' },
    'רוח גאוסטרופית': { 'מהירות Vg [m/s]': `abs(dP/dn)/(rho·${CORIOLIS})`, 'מהירות [km/h]': `abs(dP/dn)/(rho·${CORIOLIS})·3.6`, 'פרמטר קוריוליס f': CORIOLIS },
    'הספקטרום האלקטרומגנטי': { 'תדירות [Hz]': '3·10^8/(l·10^-9)', 'אנרגיית פוטון [J]': '6.62607015·10^-34·3·10^8/(l·10^-9)' },
    'סטטיסטיקה תיאורית': { 'ממוצע': 'mean(data)', 'סכום': 'sum(data)', 'חציון': 'median(data)', 'מינימום': 'min(data)', 'מקסימום': 'max(data)',
      'טווח': 'max(data)-min(data)', 'סטיית תקן (אוכלוסייה) σ': 'stdevp(data)', 'שונות (אוכלוסייה)': 'varp(data)',
      'סטיית תקן (מדגם) s': 'stdev(data)', 'שונות (מדגם)': 'var(data)' },
    'צירופים ותמורות': { 'צירופים C(n,r)': 'nCr(n,r)', 'תמורות P(n,r)': 'nPr(n,r)', 'עם חזרות nʳ': 'n^r' },
    'התפלגות בינומית': { 'P(X = k)': 'binompdf(n,p,k)', 'P(X ≤ k)': 'binomcdf(n,p,k)', 'P(X ≥ k)': '1-binomcdf(n,p,k-1)', 'תוחלת': 'n·p', 'סטיית תקן': '√(n·p·(1-p))' },
    'התפלגות נורמלית': { 'P(X ≤ x)': 'normcdf(x,mu,sigma)', 'P(X ≥ x)': '1-normcdf(x,mu,sigma)', 'ציון תקן z': '(x-mu)/sigma',
      'P(x ≤ X ≤ x2)': 'normcdf(x2,mu,sigma)-normcdf(x,mu,sigma)' },
    'אחוזון בהתפלגות נורמלית': { 'x': 'invnorm(p,mu,sigma)', 'z': 'invnorm(p)' },
    'התפלגות פואסון': { 'P(X = k)': 'poissonpdf(l,k)', 'P(X ≤ k)': 'poissoncdf(l,k)', 'P(X ≥ k)': '1-poissoncdf(l,k-1)' },
    'רגרסיה לינארית': { 'שיפוע a': SLOPE, 'חותך b': `mean(ys)-${SLOPE}·mean(xs)`, 'מקדם מתאם r': '(mean(xy)-mean(xs)·mean(ys))/√(varp(xs)·varp(ys))' },
    'רווח סמך לממוצע': { 'גבול תחתון': `m-${Z95}·s/√(n)`, 'גבול עליון': `m+${Z95}·s/√(n)`, 'טעות תקן': `${Z95}·s/√(n)`, 'z קריטי': Z95 },
    'ממוצע משוקלל': { 'ממוצע משוקלל': 'sum(xy)/sum(ws)' },
    'ערך נוכחי נקי (NPV)': { 'NPV': 'npv(r/100,cf)' },
    'שיעור תשואה פנימי (IRR)': { 'IRR [%]': 'irr(cf)·100' }
  };
  for (const f of F) if (f.type === 'compute') f.lines = Object.entries(LINES[f.name]).map(([label, src]) => ({ label, src }));

  // A line in its parts: a quoted text, d/dx, a number, a name, or any one sign.
  const PARTS = /"[^"]*"?|d²?\/d[A-Za-z]²?(?=\()|(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ[−-]?\d+)?|[A-Za-zα-ωΑ-Ωℎℏ_][A-Za-z0-9α-ωΑ-Ωℎℏ_₀-₉]*|\s+|[^]/g;
  const SIGNS = { '·': '×', '*': '×', '/': '÷', '-': '−' };
  const isName = (part, next) => /^[A-Za-zα-ωΑ-Ωℎℏ_]/.test(part) && !/^d²?\/d/.test(part) && next !== '(';
  // Where each of the names stands in a line, in order: [{ name, at }].
  function namesIn(line, names) {
    const parts = line.match(PARTS) || [], out = [];
    let at = 0;
    parts.forEach((part, k) => {
      if (part[0] === '"') { const inner = part.replace(/"/g, ''); if (names.includes(inner)) out.push({ name: inner, at: at + 1 }); }
      else if (names.includes(part) && isName(part, parts[k + 1])) out.push({ name: part, at });
      at += part.length;
    });
    return out;
  }
  /* The line with values in place of names. A value is bracketed unless it is a plain number
     or stands alone between brackets and commas; a name still open is kept, with its × in
     plain sight (2θ is 2×θ), so that a number typed over it does not run on into the 2. */
  function fillLine(line, values, names = Object.keys(values)) {
    // a unit is kept aside as one sign, so that nothing in it is taken for a letter
    const held = [], hold = t => U.split(U.tidy(t)).map(p => p.u ? String.fromCharCode(0xE000 + held.push(p.text) - 1) : p.text).join('');
    line = hold(line);
    const parts = (line.match(PARTS) || []).filter(p => p.trim());
    let out = '';
    parts.forEach((part, k) => {
      const next = parts[k + 1] || '';
      if (part[0] === '"') { const v = values[part.replace(/"/g, '')]; out += v ? `"${v.trim()}"` : part; return; }
      if (!names.includes(part) || !isName(part, next)) { out += SIGNS[part] || part; return; }
      if (/[\dA-Za-zα-ωΑ-Ω₀-₉)°²³\uE000-\uF8FF]$/.test(out)) out += '×';
      let v = String(values[part] ?? '').trim();
      if (!v) { out += part; return; }
      v = hold(v).replace(/^([\d.]+)e([−-]?\d+)$/i, '$1ᴇ$2').replace(/\s+/g, '').replace(/[·*]/g, '×').replace(/\/(?!d[A-Za-z]²?\()/g, '÷').replace(/-/g, '−');
      v += ')'.repeat(Math.max(0, v.split('(').length - v.split(')').length));
      const plain = (/^(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ−?\d+)?$/.test(v) || (/^[\d.]+(?:ᴇ−?\d+)?[\uE000-\uF8FF]$/.test(v) && !/^[\^²³]/.test(next))), alone = /(^|[(,=])$/.test(out) && /^[),=]?$/.test(next);
      out += plain || alone ? v : `(${v})`;
    });
    return out.replace(/[\uE000-\uF8FF]/g, c => held[c.charCodeAt(0) - 0xE000]);
  }
  /* A formula ready for the calculator: { text, names, target }. names gives each letter's
     meaning. An equation comes out as target = …, or, when its unknown does not stand alone
     on the left, as solve(equation, unknown), so the right letter is always the one found. */
  function calcLine(f, { values = {}, target = null, line = 0 } = {}) {
    if (f.type === 'eq') {
      const { [target]: _, ...known } = values;
      const text = fillLine(f.eq, known, Object.keys(f.vars));
      const [left, right] = f.eq.split('=').map(t => t.trim());
      // a name the calculator keeps for itself (rad) cannot be stored into, only solved for
      const direct = left === target && !namesIn(right, [target]).length && !new Noam.Engine().isFunctionName(target);
      return { text: direct ? text : `solve(${text},${target})`, names: { ...f.vars }, target };
    }
    const names = Object.fromEntries(f.inputs.map(i => [i.name, i.label])), vals = {};
    for (const i of f.inputs) {
      const v = String(values[i.name] ?? '').trim();
      vals[i.name] = i.type === 'text' && /^[\d\s.,;eE−-]+$/.test(v) ? v.split(/[,;\s]+/).filter(Boolean).join(',') : v;
    }
    let src = f.lines[line].src.replace(/\[([^\]]*)\]/g, (_, part) => namesIn(part, Object.keys(names)).every(n => vals[n.name]) ? part : '');
    if (namesIn(src, ['xy']).length) {
      const [p, q] = f.inputs.map(i => vals[i.name] ? vals[i.name].split(',') : []);
      names.xy = 'מכפלות של זוגות הערכים';
      if (p.length && p.length === q.length) vals.xy = p.map((x, k) => `${x}*${q[k]}`).join(',');
    }
    return { text: fillLine(src, vals, Object.keys(names)), names, target: null };
  }

  /* A formula as it is written by hand, letters and all: what the display shows while its
     values are given in the cells below it. line picks one of a "compute" entry's results. */
  function showLine(f, line = 0) {
    if (f.type === 'eq') return M.stack(fillLine(f.eq, {}, Object.keys(f.vars)));
    return M.stack(fillLine(f.lines[line].src.replace(/\[([^\]]*)\]/g, ''), {}, f.inputs.map(i => i.name)));
  }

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

  /* Whether two labels name the same quantity: the same words, or one inside the other when
     both are in units of one kind, which are converted on the way (m/s and km/h). "אלבדו [%]"
     and "אלבדו (0–1)" are not: a value of one is wrong in the other. */
  function sameKind(a, b) {
    const x = U.ofLabel(a), y = U.ofLabel(b);
    return !!x && !!y && U.same(x.dims, y.dims);
  }
  function sameQuantity(a, b) {
    const cut = s => {
      const m = /^(.*?)\s*[[(]([^\])]*)[\])]\s*$/.exec(s.trim());
      return m ? { text: m[1].trim(), unit: m[2].trim() } : { text: s.trim(), unit: '' };
    };
    const x = cut(a), y = cut(b);
    const alike = x.unit === y.unit || sameKind(a, b);
    if (x.unit && y.unit && !alike) return false;
    if (x.text === y.text) return true;
    return !!x.unit && !!y.unit && alike && (x.text.includes(y.text) || y.text.includes(x.text));
  }

  /* Whether a result can go into a letter of another formula: the same quantity, or the same
     one named more closely where a label gives no units ("מהירות [m/s]", "מהירות התחלתית"). */
  function takes(result, label) {
    if (sameQuantity(result, label)) return true;
    const cut = s => /^(.*?)\s*(?:[[(].*)?$/.exec(s.trim())[1], unit = s => /\[/.test(s);
    return !(unit(result) && unit(label)) && cut(result).length > 1 && cut(label).startsWith(cut(result) + ' ');
  }

  /* ---- search ----
     A formula is found by its name, by the quantities in it (in Hebrew or English), by its
     number, or by the way it is written: mv^2, F=ma, E=1/2mv². */
  const fold = s => String(s).toLowerCase().replace(/[\u0591-\u05c7״׳'"`]/g, '').replace(/יי/g, 'י')
    .replace(/[םןץףך]/g, c => ({ ם: 'מ', ן: 'נ', ץ: 'צ', ף: 'פ', ך: 'כ' })[c]);
  const wordsOf = s => fold(s).split(/[^a-zα-ωא-ת0-9]+/).filter(Boolean);
  // other words for the same thing: what is typed on the left also finds what stands on the right
  const ALSO = Object.fromEntries(Object.entries({
    force: 'כוח', friction: 'חיכוך', spring: 'הוק קפיץ', hooke: 'הוק', newton: 'ניוטון', gravity: 'כבידה כובדית', gravitational: 'כבידה כובדית', weight: 'משקל', mass: 'מסה',
    acceleration: 'תאוצה', velocity: 'מהירות', speed: 'מהירות', distance: 'מרחק דרך', displacement: 'העתק', position: 'מקום', time: 'זמן', height: 'גובה', depth: 'עומק', length: 'אורך',
    energy: 'אנרגיה', kinetic: 'קינטית', potential: 'פוטנציאלית', elastic: 'אלסטית', work: 'עבודה', power: 'הספק', momentum: 'תנע', impulse: 'מתקף', centripetal: 'צנטריפטלית', pendulum: 'מטוטלת',
    projectile: 'זריקה', fall: 'נפילה', free: 'חופשית', wave: 'גל', wavelength: 'גל', frequency: 'תדירות', photon: 'פוטון', planck: 'פלאנק', light: 'אור', pressure: 'לחץ', density: 'צפיפות', hydrostatic: 'הידרוסטטי',
    heat: 'חום', temperature: 'טמפרטורה', ohm: 'אוהם', voltage: 'מתח', current: 'זרם', resistance: 'התנגדות', resistor: 'נגדים', resistors: 'נגדים', parallel: 'במקביל', electric: 'חשמלי', electricity: 'חשמלי אוהם קולון', coulomb: 'קולון', charge: 'מטען',
    area: 'שטח', volume: 'נפח', circle: 'עיגול מעגל', circumference: 'היקף', perimeter: 'היקף', radius: 'רדיוס', sphere: 'כדור', cylinder: 'גליל', cone: 'חרוט', triangle: 'משולש', pythagoras: 'פיתגורס', pythagorean: 'פיתגורס', slope: 'שיפוע',
    sine: 'סינוס', sines: 'סינוסים', cosine: 'קוסינוסים', cosines: 'קוסינוסים', quadratic: 'ריבועית', arithmetic: 'חשבונית', geometric: 'הנדסית', sequence: 'סדרה', series: 'סדרה טור', sum: 'סכום', logarithm: 'לוגריתם לוג', percent: 'אחוז אחוזים', percentage: 'אחוז אחוזים',
    derivative: 'נגזרת', integral: 'אינטגרל', limit: 'גבול', tangent: 'משיק', extremum: 'קיצון', root: 'שורש', equation: 'משוואה', solve: 'פתרון', solver: 'פתרון', factorial: 'עצרת',
    mole: 'מולים', moles: 'מולים', molar: 'מולרית מולרי', molarity: 'מולרי', concentration: 'ריכוז', dilution: 'מיהול', gas: 'גז הגזים', ideal: 'אידיאלי', yield: 'נצילות', avogadro: 'אבוגדרו', boltzmann: 'בולצמן', stefan: 'סטפן', constant: 'קבוע',
    dew: 'טל', humidity: 'לחות', vapor: 'אדים', vapour: 'אדים', wind: 'רוח', chill: 'צינת', coriolis: 'קוריוליס', geostrophic: 'גאוסטרופית', rain: 'גשם', radiation: 'קרינה', wien: 'וין', albedo: 'אלבדו', greenhouse: 'חממה', solar: 'השמש', sun: 'השמש', latitude: 'רוחב', luminosity: 'בהירות', atmosphere: 'אטמוספרה', declination: 'נטיית',
    mean: 'ממוצע', average: 'ממוצע ממוצעת', median: 'חציון', variance: 'שונות', deviation: 'תקן', standard: 'תקן', normal: 'נורמלית', binomial: 'בינומית', poisson: 'פואסון', regression: 'רגרסיה', confidence: 'סמך', combinations: 'צירופים', permutations: 'תמורות', probability: 'הסתברות התפלגות', statistics: 'סטטיסטיקה', weighted: 'משוקלל',
    interest: 'ריבית', compound: 'דריבית', simple: 'פשוטה', loan: 'הלוואה שפיצר', mortgage: 'שפיצר', משכנתא: 'שפיצר', saving: 'חיסכון', savings: 'חיסכון', vat: 'מעמ', tax: 'מעמ', מס: 'מעמ', discount: 'הנחה', growth: 'צמיחה', profit: 'רווח', price: 'מחיר', elasticity: 'גמישות', present: 'נוכחי', future: 'עתידי', inflation: 'אינפלציה',
    convert: 'המרות', conversion: 'המרות', המר: 'המרות', להמיר: 'המרות', mile: 'מייל', miles: 'מייל', kilometer: 'קילומטר', km: 'קילומטר', קמ: 'קילומטר', kmh: 'קמש', kph: 'קמש', inch: 'אינץ', inches: 'אינץ', foot: 'רגל', feet: 'רגל', pound: 'פאונד', pounds: 'פאונד', lb: 'פאונד', kg: 'קילוגרם', קילו: 'קילוגרם', קג: 'קילוגרם', gallon: 'גלון', liter: 'ליטר', litre: 'ליטר', celsius: 'צלזיוס', fahrenheit: 'פרנהייט', kelvin: 'קלווין', degrees: 'מעלות', radians: 'רדיאנים', calorie: 'קלוריה', calories: 'קלוריה', joule: 'גול', kwh: 'קוטש', pascal: 'פסקל', סמ: 'סנטימטר', cm: 'סנטימטר',
    גרביטציה: 'כבידה כובדית', משיכה: 'כבידה', כובד: 'כבידה כובדית משקל', תנופה: 'תנע', חשמל: 'חשמלי אוהם קולון', קפיץ: 'הוק', יתר: 'פיתגורס', מעגל: 'עיגול', עיגול: 'מעגל', טרינום: 'ריבועית', שורשים: 'ריבועית', גרדיאנט: 'שיפוע', הסתברות: 'התפלגות', הלוואה: 'שפיצר', קינמטיקה: 'תאוצה', תזוזה: 'העתק מקום', מרחק: 'דרך', דרך: 'מרחק', איינשטיין: 'שקילות', einstein: 'שקילות', relativity: 'שקילות', יחסות: 'שקילות'
  }).map(([k, v]) => [fold(k), v.split(' ').map(fold)]));
  const SKIP = new Set('של את עם על או איך מה לחשב חישוב חשב נוסחה נוסחת נוסחא חוק משפט the of a an to in from formula law theorem equation for and'.split(' ').map(fold));

  // the forms a typed word is looked up in: [form, how far it is from what was typed]
  function formsOf(word) {
    const out = [[word, 0]], add = (w, d) => { if (w.length > 1) out.push([w, d]); };
    const bare = /^[הבלמשוכ]/.test(word) && word.length > 3 ? word.slice(1) : null;
    for (const [w, d] of bare ? [[word, 0], [bare, 4]] : [[word, 0]]) {
      if (d) add(w, d);
      for (const also of ALSO[w] || []) add(also, d + 2);
      if (/[א-ת]/.test(w)) {
        if (w.length > 4 && /(ות|ימ)$/.test(w)) add(w.slice(0, -2), d + 4);
        if (w.length > 3 && /[הת]$/.test(w)) add(w.slice(0, -1), d + 3);
      }
    }
    return out;
  }
  const near = (a, b) => {   // one letter wrong, missing, extra, or two swapped
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
    return x.length <= 1 && y.length <= 1 || (x.length === 2 && x[0] === y[1] && x[1] === y[0]);
  };
  // how well one form fits one word: 1 the word itself, less for its beginning or a part of it
  const fit = (form, word) => word === form ? 1 : word.startsWith(form) ? .85 : /^[הבלמשוכ]/.test(word) && word.slice(1).startsWith(form) ? .75 : form.length > 3 && word.includes(form) ? .5 : 0;
  function wordScore(forms, fields, loose) {
    let best = 0, by = null;
    for (const field of fields) for (const word of field.words) {
      let s = 0;
      for (const [form, d] of forms) {
        const f = fit(form, word) || (loose && form.length > 3 && near(form, word) ? .4 : 0);
        if (f) s = Math.max(s, field.w * f - d);
      }
      if (s > best) { best = s; by = field; }
    }
    return { best, by };
  }

  // An equation as a hand types it: no signs of multiplication, brackets or powers.
  const GREEK = { delta: 'Δ', lambda: 'λ', rho: 'ρ', theta: 'θ', sigma: 'σ', alpha: 'α', beta: 'β', gamma: 'γ', omega: 'ω', mu: 'μ', pi: 'π', sqrt: '√' };
  const flat = s => String(s).replace(/c[₀0]/g, 'c').replace(/g[₀0]/g, 'g').replace(/ℎ/g, 'h').replace(/k_e/g, 'k').replace(/R_u/g, 'R').replace(/σ_SB/g, 'σ')
    .replace(/[²³]/g, c => c === '²' ? '2' : '3').replace(/[₀-₉]/g, c => String(c.charCodeAt(0) - 0x2080)).replace(/−/g, '-').replace(/÷/g, '/').replace(/½/g, '1/2')
    .replace(/[\s·*×()^_°]/g, '');
  const typed = s => flat(s.replace(new RegExp(Object.keys(GREEK).join('|'), 'gi'), m => GREEK[m.toLowerCase()])).replace(/(^|=)(?:1\/2|0?\.5)([^=]+)/, '$1$2/2');
  // the letters of a formula that make up what was typed, or null when something else is in it
  function lettersIn(text, names) {
    const used = new Set(), sorted = [...names].sort((a, b) => b.length - a.length);
    let rest = text.replace(/sin|cos|tan|ln|log|exp|abs/g, '|');
    while (rest) {
      const n = sorted.find(n => rest.startsWith(n));
      if (n) { used.add(n); rest = rest.slice(n.length); }
      else if (/^[\d=+\-/|.,√]/.test(rest)) rest = rest.slice(1);
      else return null;
    }
    return used;
  }
  function writtenScore(q, item) {
    if (!q || !item.flat) return 0;
    const signs = /[=+\-/]/.test(q), low = s => s.toLowerCase();
    const turned = q.split('=').length === 2 ? q.split('=').reverse().join('=') : q;
    for (const [is, cost] of [[s => s, 0], [low, 12]]) {
      const t = is(item.flat), names = item.names.map(is), [left, right] = t.split('=');
      const used = lettersIn(is(q), names);
      if (!used || !used.size) continue;
      if (q.length === 1) return left === is(q) ? 70 - cost : 42 - cost - names.length;
      for (const x of [is(q), is(turned)]) {
        if (x === t) return 100 - cost;
        if (x === right || x === left) return 90 - cost;
        if (t.includes(x)) return 76 - cost - Math.min(12, (t.length - x.length) / 2);
      }
      // the same letters in another order: d = vt finds v = d/t
      if (used.size > 1 && (signs || q.length < 4)) return 58 - cost - 7 * (names.length - used.size);
    }
    return 0;
  }

  let index = null;
  function buildIndex() {
    const seen = {};
    index = F.map((f, i) => {
      const c = CATEGORIES.findIndex(c => c.id === f.cat), left = f.type === 'eq' ? f.eq.split('=')[0].trim() : '';
      const labels = f.type === 'eq' ? Object.entries(f.vars) : f.inputs.map(i => [i.name, i.label]);
      const consts = f.type === 'eq' ? Object.keys(Noam.CONSTANTS).filter(k => f.eq.includes(k) && !(k in f.vars) && namesIn(f.eq, [k]).length) : [];
      return { kind: 'formula', i, f, no: `${c + 1}.${seen[f.cat] = (seen[f.cat] || 0) + 1}`,
        flat: f.type === 'eq' ? flat(f.eq) : '', names: f.type === 'eq' ? [...Object.keys(f.vars), ...consts].map(flat) : [], title: flat(f.name),
        fields: [{ w: 50, words: wordsOf(f.name) }, { w: 10, words: wordsOf(CATEGORIES[c].name) },
          ...labels.map(([name, label]) => ({ w: name === left ? 52 : 24, words: wordsOf(label), why: { name, label } })),
          ...(f.lines || []).map(l => ({ w: 30, words: wordsOf(l.label), why: { label: l.label } }))] };
    });
    for (const c of CONSTANT_LIST) index.push({ kind: 'const', c, sym: [flat(c.symbol), c.symbol.replace(/_/g, '')], fields: [{ w: 46, words: wordsOf(c.label) }, { w: 10, words: ['קבועימ'] }] });
    for (const f of FUNCTION_LIST) index.push({ kind: 'func', f, fn: f.insert.replace(/\W+$/, '').toLowerCase(), fields: [{ w: 36, words: wordsOf(f.label) }, { w: 10, words: ['פונקציות'] }] });
  }
  // The same formula in two chapters is one answer.
  const sameFormula = (a, b) => !!a.flat && a.flat.toLowerCase() === b.flat.toLowerCase() &&
    (([x, y]) => x.every(l => y.some(m => sameQuantity(l, m))))([Object.values(a.f.vars), Object.values(b.f.vars)].sort((x, y) => x.length - y.length));

  /* What fits a query, best first: { items: [{ kind, i | c | f, why }], near }. near says that
     nothing fits as typed, and these are the closest. */
  function search(query) {
    if (!index) buildIndex();
    const text = query.trim();
    if (!text) return { items: [], near: false };
    const q = typed(text), signs = /[=+*/^·×²³]/.test(text), all = wordsOf(text);
    let words = all.filter(w => !SKIP.has(w) && !/^\d+$/.test(w));
    if (!words.length) words = all.filter(w => !/^\d+$/.test(w));
    const byWords = (!signs || /[א-ת]/.test(text)) && words.some(w => w.length > 1 || /[א-ת]/.test(w)), forms = words.map(formsOf);
    const run = loose => {
      const out = [];
      index.forEach((it, k) => {
        let score = 0, why = null, whole = true;
        if (it.no && /^\d+\.\d*$/.test(text)) score = it.no === text ? 200 : it.no.startsWith(text) ? 90 : 0;
        else if (!/[א-ת]/.test(text)) {
          score = it.kind === 'formula' ? writtenScore(q, it) : 0;
          if (!score && signs && it.title && it.title.includes(q)) score = 80;
          if (it.sym) score = it.sym.includes(q) ? 95 : it.sym.some(s => s.toLowerCase() === q.toLowerCase()) ? (q.length > 1 ? 80 : 55) : 0;
          if (it.fn) score = it.fn === text.toLowerCase() ? 85 : text.length > 1 && it.fn.startsWith(text.toLowerCase()) ? 62 : 0;
        }
        if (byWords) {
          let sum = 0, hits = 0, reason = null;
          for (const f of forms) {
            const { best, by } = wordScore(f, it.fields, loose);
            if (best > 0) { sum += best; hits++; reason = by.why || reason; }
          }
          const every = hits === forms.length, s = every || (loose && hits * 2 >= forms.length) ? sum / forms.length : 0;
          whole = every || score > 0;
          // the quantity is named beside the formula only when its name does not already say it
          if (s > score) { score = s; why = forms.every(f => wordScore(f, it.fields.slice(0, 1), loose).best > 0) ? null : reason; }
          if (s && it.f?.name && fold(it.f.name) === fold(text)) score += 8;
        }
        if (score > 0) out.push({ it, score, k, why, whole });
      });
      out.sort((a, b) => b.score - a.score || a.k - b.k);
      // beside a formula written just so, those that only share its letters are noise; so is half a match beside a whole one
      const exact = q.length > 1 && !/[א-ת]/.test(text) && out[0]?.score > 63, full = out.some(r => r.whole);
      return out.filter((r, n) => !(exact && !r.why && r.it.flat && r.score < 59 && !byWords) && (r.whole || !full) && (r.it.kind !== 'formula' || !out.slice(0, n).some(o => o.it.kind === 'formula' && sameFormula(o.it, r.it))));
    };
    let found = run(false), loose = false;
    if (!found.length && byWords) { found = run(true).slice(0, 12); loose = found.length > 0; }
    return { near: loose, items: found.map(({ it, why }) => it.kind === 'formula' ? { kind: 'formula', i: it.i, why } : it.kind === 'const' ? { kind: 'const', c: it.c } : { kind: 'func', f: it.f }) };
  }

  return { search, takes, sameQuantity, sameKind, CATEGORIES, FORMULAS: F, CONSTANT_LIST, FUNCTION_LIST, list, calcLine, showLine, fillLine, namesIn };
});
