(function () {
  'use strict';
  const { Engine, Editor, formatNumber, formatQuantity, unitPending, CONSTANTS, CalcError } = Noam;
  const M = NoamMath, U = NoamUnits;
  const { CATEGORIES, FORMULAS, CONSTANT_LIST, FUNCTION_LIST, calcLine, showLine, fillLine, namesIn, sameQuantity, takes, search } = NoamFormulas;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const stage = $('stage'), machine = $('machine'), screen = $('screen'), panel = $('panel'), panelBody = $('panel-body');
  const exprInput = $('expr'), exprLine = $('expr-line'), natural = $('natural'), hint = $('hint'), digits = $('digits'), notebookEl = $('notebook');

  const formulaBook = $('formula-book'), bookDetail = $('book-detail'), tapeButton = $('printed-tape');
  const engine = new Engine();
  const editor = new Editor(engine);
  const STORE = 'noam.state.v2';
  const SKINS = ['ivory', 'espresso', 'mocha', 'sage'];
  const PAPERS = ['white', 'yellow', 'beige'];
  const ui = { sci: false, notes: false, book: false, tall: false, square: false, skin: 'ivory', panel: null, formula: null, entry: null, desk: 'walnut', paper: 'white', sound: true, tips: true, tipsSeen: {}, deskAt: null, texAt: null, scale: 1, displayW: 0, tallW: 0, onLine: null, unknown: null, sto: false, units: false, formulaCat: 'math', formulaQuery: '', forms: {}, meanings: {}, local: {}, born: new Set(), done: null, flash: null, historyIndex: -1, favs: [], recent: [] };

  /* ---------- persistence ---------- */
  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { saved = null; }
    if (!saved) return;
    engine.angle = saved.angle === 'RAD' ? 'RAD' : 'DEG';
    const unit = t => typeof t === 'string' && U.parse(t) ? t : null;
    engine.ans = Number(saved.ans) || 0; engine.ansUnit = unit(saved.ansUnit);
    editor.decimals = ['0', '1', '2', '3', '4', 'F'].includes(String(saved.decimals)) ? String(saved.decimals) : 'F';
    if (['NORM', 'SCI'].includes(saved.notation)) editor.notation = saved.notation;
    editor.memory = Number(saved.memory) || 0; editor.memoryUnit = unit(saved.memoryUnit);
    editor.history = Array.isArray(saved.history) ? saved.history : [];
    (saved.vars || []).forEach(([k, v, u]) => engine.setVar(k, Number(v), unit(u)));
    // x, y, A and B used to start out as 0, which made x+1 quietly worth 1: a letter has a value once it is given one
    if (!saved.lettersOpen) ['x', 'y', 'A', 'B'].forEach(n => { if (engine.vars.get(n) === 0) engine.vars.delete(n); });
    (saved.funcs || []).forEach(f => { try { engine.defineFunction(f.name, f.params, f.source); } catch { /* skip broken */ } });
    ui.sci = !!saved.sci;
    ui.notes = !!saved.notes;
    if (SKINS.includes(saved.skin)) ui.skin = saved.skin;
    if (typeof saved.desk === 'string') ui.desk = saved.desk;
    if (PAPERS.includes(saved.paper)) ui.paper = saved.paper;
    if (saved.sound === false) ui.sound = false;
    if (saved.tips === false) ui.tips = false;
    if (saved.tipsSeen && typeof saved.tipsSeen === 'object') Object.assign(ui.tipsSeen, saved.tipsSeen);
    const point = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
    ui.deskAt = point(saved.deskAt); ui.texAt = point(saved.texAt);
    if (Number.isFinite(saved.scale)) ui.scale = Math.max(.45, Math.min(1, saved.scale));
    if (Number.isFinite(saved.displayW)) ui.displayW = Math.max(0, Math.min(720, saved.displayW));
    if (Number.isFinite(saved.tallW)) ui.tallW = Math.max(0, Math.min(720, saved.tallW));
    ui.book = !!saved.book;
    ui.tall = !!saved.tall;
    ui.square = !!saved.square && !ui.tall;
    // the values last given to each formula
    (Array.isArray(saved.forms) ? saved.forms : []).forEach(([name, st]) => {
      const i = FORMULAS.findIndex(f => f.name === name), f = FORMULAS[i];
      if (!f || !st || typeof st.values !== 'object') return;
      ui.forms[i] = { target: f.type === 'eq' ? (st.target in f.vars ? st.target : Object.keys(f.vars)[0]) : null, values: { ...st.values }, on: { ...st.on }, off: { ...st.off } };
    });
    if (saved.meanings && typeof saved.meanings === 'object') for (const [k, m] of Object.entries(saved.meanings)) if (typeof m?.label === 'string') ui.meanings[k] = { label: m.label, value: Number(m.value) };
    const names = v => Array.isArray(v) ? v.filter(n => typeof n === 'string' && FORMULAS.some(f => f.name === n)) : [];
    ui.favs = names(saved.favs); ui.recent = names(saved.recent).slice(0, 12);
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        angle: engine.angle, ans: engine.ans, ansUnit: engine.ansUnit, memoryUnit: editor.memoryUnit, decimals: editor.decimals, notation: editor.notation, memory: editor.memory,
        history: editor.history.slice(0, 80), vars: [...engine.vars].map(([k, v]) => engine.unitOf(k) ? [k, v, engine.unitOf(k).text] : [k, v]),
        funcs: [...engine.funcs].map(([name, f]) => ({ name, params: f.params, source: f.source })),
        sci: ui.sci, notes: ui.notes, book: ui.book, skin: ui.skin, desk: ui.desk, paper: ui.paper,
        sound: ui.sound, tips: ui.tips, tipsSeen: ui.tipsSeen, deskAt: ui.deskAt, texAt: ui.texAt, scale: ui.scale, displayW: ui.displayW, tall: ui.tall, square: ui.square, tallW: ui.tallW,
        favs: ui.favs, recent: ui.recent, lettersOpen: true,
        meanings: Object.fromEntries(Object.entries(ui.meanings).filter(([k]) => meaningOf(k))),
        forms: Object.entries(ui.forms).filter(([, st]) => Object.values(st.values).some(v => String(v ?? '').trim())).map(([i, st]) => [FORMULAS[i].name, st])
      }));
    } catch { /* storage full or unavailable */ }
  }

  /* ---------- seven-segment readout ---------- */
  const T = 3.3;
  const H = (y, x1, x2) => `${x1},${y} ${x1 + T},${y - T} ${x2 - T},${y - T} ${x2},${y} ${x2 - T},${y + T} ${x1 + T},${y + T}`;
  const V = (x, y1, y2) => `${x},${y1} ${x + T},${y1 + T} ${x + T},${y2 - T} ${x},${y2} ${x - T},${y2 - T} ${x - T},${y1 + T}`;
  const SEGMENTS = [H(5, 7, 37), V(39, 7, 37), V(39, 39, 69), H(71, 7, 37), V(5, 39, 69), V(5, 7, 37), H(38, 7, 37)];
  const GLYPHS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
    '-': 'g', E: 'adefg', r: 'eg', o: 'cdeg', ' ': '' };
  function cellSVG(ch, mark) {
    const lit = GLYPHS[ch] ?? '';
    const segs = SEGMENTS.map((pts, i) => `<polygon class="seg ${lit.includes('abcdefg'[i]) ? 'on' : 'off'}" points="${pts}"/>`).join('');
    let dot = `<circle class="seg ${mark ? 'on' : 'off'}" cx="49" cy="71" r="3.6"/>`;
    if (mark === ',') dot += '<path class="seg on" d="M47.6 73.5 L51.2 73.5 L47 80 L45 80 Z"/>';
    return `<svg class="cell" viewBox="0 0 56 76" aria-hidden="true"><g transform="translate(9.5 0) skewX(-7)">${segs}</g>${dot}</svg>`;
  }
  function groupThousands(s) {
    const neg = s.startsWith('-');
    const [int, frac] = s.replace('-', '').split('.');
    return (neg ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac !== undefined ? '.' + frac : '');
  }
  function toCells(text) {
    const cells = [];
    for (const ch of text) {
      if (ch === '.' || ch === ',') {
        if (!cells.length || cells[cells.length - 1].mark) cells.push({ ch: ' ' });
        cells[cells.length - 1].mark = ch;
      } else cells.push({ ch: ch === '−' ? '-' : ch });
    }
    return cells;
  }
  function renderDigits(text) {
    let [mant, exp] = text.split('ᴇ');
    if (/^-?\d+(\.\d*)?$/.test(mant)) mant = groupThousands(mant);
    const main = toCells(mant), small = exp ? toCells(exp) : [];
    digits.innerHTML = main.map(c => cellSVG(c.ch, c.mark)).join('') +
      (small.length ? `<span class="x10">×10</span><span class="exp">${small.map(c => cellSVG(c.ch, c.mark)).join('')}</span>` : '');
    digitUnits = main.length + small.length * 0.46 + (small.length ? 0.9 : 0);
    fitDigits(); fitMath();
    digits.setAttribute('aria-label', text.replace('ᴇ', 'E'));
    if (typeof scheduleFit === 'function') scheduleFit();
  }
  // The digits are as tall as the display's width lets them be.
  let digitUnits = 1;
  function fitDigits() {
    const width = digits.clientWidth || 480;
    const h = Math.max(26, Math.min(62, width / Math.max(digitUnits, 1) / 0.75));
    digits.style.setProperty('--h', h.toFixed(1) + 'px');
  }

  /* ---------- hints shown under the expression ---------- */
  const HINTS = {
    sin: ['sin(θ)', 'סינוס'], cos: ['cos(θ)', 'קוסינוס'], tan: ['tan(θ)', 'טנגנס'],
    asin: ['sin⁻¹(x)', 'מחזיר זווית'], acos: ['cos⁻¹(x)', 'מחזיר זווית'], atan: ['tan⁻¹(x)', 'מחזיר זווית'],
    log: ['log(x)  log(x, b)', 'לוג בבסיס 10 או בבסיס b'], ln: ['ln(x)', 'לוג טבעי'], root: ['root(x, n)', 'שורש מסדר n'],
    abs: ['abs(x)', 'ערך מוחלט'], round: ['round(x, n)', 'עיגול ל־n ספרות'],
    'd/d': ['d/dx(f, a)', 'נגזרת של f לפי x בנקודה a'], 'd²/d': ['d²/dx²(f, a)', 'נגזרת שנייה בנקודה a'],
    '∫': ['∫(f, a, b)', 'אינטגרל לפי x מ־a עד b, אפשר ∞'], 'Σ': ['Σ(f, a, b)', 'סכום לפי n מ־a עד b, אפשר ∞'],
    'Π': ['Π(f, a, b)', 'מכפלה לפי n מ־a עד b'], lim: ['lim(f, a)', 'גבול כש־x שואף ל־a, אפשר ∞'],
    solve: ['solve(x^3 = 2x + 1)', 'פתרון משוואה'], molar: ['molar("H2SO4")', 'מסה מולרית'],
    nCr: ['nCr(n, r)', 'צירופים'], nPr: ['nPr(n, r)', 'תמורות'], mod: ['mod(a, b)', 'שארית'],
    mean: ['mean(a, b, …)', 'ממוצע'], median: ['median(a, b, …)', 'חציון'], stdev: ['stdev(a, b, …)', 'סטיית תקן מדגמית'],
    stdevp: ['stdevp(a, b, …)', 'סטיית תקן באוכלוסייה'], normcdf: ['normcdf(x, μ, σ)', 'הסתברות מצטברת'],
    normpdf: ['normpdf(x, μ, σ)', 'צפיפות'], invnorm: ['invnorm(p, μ, σ)', 'אחוזון'], binompdf: ['binompdf(n, p, k)', 'בינומית'],
    binomcdf: ['binomcdf(n, p, k)', 'בינומית מצטברת'], poissonpdf: ['poissonpdf(λ, k)', 'פואסון'],
    npv: ['npv(r, c0, c1, …)', 'ערך נוכחי נקי'], irr: ['irr(c0, c1, …)', 'תשואה פנימית'], pmt: ['pmt(r, n, P)', 'תשלום תקופתי'],
    gcd: ['gcd(a, b, …)', 'מחלק משותף מרבי'], lcm: ['lcm(a, b, …)', 'כפולה משותפת מזערית'], randint: ['randint(a, b)', 'שלם אקראי'],
    atan2: ['atan2(y, x)', 'זווית של וקטור']
  };
  function openFunctionBefore(text) {
    let depth = 0;
    for (let i = text.length - 1; i >= 0; i--) {
      if (text[i] === ')') depth++;
      else if (text[i] === '(') {
        if (depth === 0) {
          const head = text.slice(0, i);
          const m = /(d²?\/d[A-Za-z]²?|(?:sin|cos|tan)⁻¹|[A-Za-zα-ωΑ-Ω∫_][A-Za-z0-9α-ωΑ-Ω_₀-₉]*)$/.exec(head);
          return m ? m[1] : null;
        }
        depth--;
      }
    }
    return null;
  }
  function functionHint(name) {
    if (!name) return null;
    const key = /^d²\//.test(name) ? 'd²/d' : /^d\//.test(name) ? 'd/d' : name.replace(/^(sin|cos|tan)⁻¹$/, 'a$1');
    if (engine.funcs.has(name)) return [`${name}(${engine.funcs.get(name).params.join(', ')})`, 'פונקציה שהגדרת'];
    return HINTS[key] || null;
  }
  function equationHint(text) {
    if (!text.includes('=') || editor.finished) return '';
    try {
      const node = engine.parse(editor.source(text));
      if (node.type !== 'eq') return '';
      if (node.left.type === 'var' && !engine.freeNames(node.right).has(node.left.name)) return `Enter ישמור את ${node.left.name}`;
      if (node.left.type === 'call' && node.left.args.every(a => a.type === 'var') && !engine.fns[node.left.name]) return `Enter יגדיר את הפונקציה ${node.left.name}`;
      return `Enter יפתור עבור ${engine.equationVariable(node)}`;
    } catch { return ''; }
  }
  function renderHint() {
    if (unitHint()) return;
    let text = '', error = false, template = null;
    if (editor.error) { text = editor.error; error = true; }
    else if (ui.flash && ui.flash.until > Date.now()) text = ui.flash.text;
    else if (editor.message) text = editor.message;
    else if (!editor.finished) {
      if (!sheet) text = equationHint(editor.text);
      if (!text) {
        const h = functionHint(openFunctionBefore(editor.text.slice(0, editor.selEnd)));
        if (h) [template, text] = h;
        if (template && /^(∫|Σ|Π|ⁿ√|root|d\/dx|d²|lim)/.test(template)) template = null;      // drawn on the display already
      }
    }
    let more = '';
    if (!text && !editor.text && !engine.vars.size && !editor.history.length) { text = 'שומר משתנה לשימוש חוזר'; template = 'm=2.5'; }
    if (sheet) {
      if (!text) text = sheetHint();
      // the constant that a letter with no value usually stands for, one press away
      if (!worked.error && !sheet.form) more = missing().filter(l => USUAL[l.name]).slice(0, 2).map(l => {
        const c = constantOf(USUAL[l.name]);
        return `<button type="button" class="chip" dir="rtl" data-usual="${esc(l.name)}" title="${esc(c.symbol)} = ${esc(constValue(c))}">${mathHTML(l.name)} = ${esc(c.label)}</button>`; }).join('');
    }
    const named = /^([^=]+)=/.exec(editor.text)?.[1];       // m=2.5 is kept already
    const isKept = named && Object.is(engine.vars.get(named), editor.result?.value);
    if (editor.finished && editor.result && !error && ui.units && shownUnit()) {
      const now = shownUnit();
      more = U.family(now.dims).filter(u => u.text !== now.text).slice(0, 9).map(u => `<button type="button" class="chip unit" dir="ltr" data-unit="${esc(u.text)}">${M.unitHTML(u.text)}</button>`).join('');
      text = 'התוצאה ב־';
    } else if (editor.finished && editor.result && !error && ui.go) {
      const { label } = lastResult();
      more = `<button type="button" class="chip" id="go-calc" title="חישוב חדש שמתחיל בתוצאה">בחישוב חדש</button><button type="button" class="chip" id="go-form" title="הנוסחאות שהתוצאה נכנסת אליהן">בנוסחה עם ${esc(bareLabel(label))}</button>`;
      text = '';
    } else if (editor.finished && editor.result && !error) {
      const same = editor.result.unit ? null : M.exact(editor.result.value);
      more = (same && same !== editor.text ? `<span class="same" dir="ltr" title="אותה תוצאה בכתיב מדויק">= ${M.html(same)}</span>` : '')
        + (ui.sto ? '<input class="screen-field sto-in" id="sto-in" maxlength="12" placeholder="שם" title="שם המשתנה, ואז Enter" dir="ltr" autocomplete="off" spellcheck="false">'
          : isKept ? '' : '<button type="button" class="chip" id="sto" title="שמירת התוצאה במשתנה, לשימוש בחישובים הבאים">שמירה כמשתנה</button>')
        + (ui.sto || !Number.isFinite(editor.result.value) ? '' : '<button type="button" class="chip" id="go" title="התוצאה עוברת לחישוב הבא">המשך עם התוצאה</button>');
    }
    const was = $('sto-in');
    if (ui.sto && !was && sheet?.target) more = more.replace('id="sto-in"', `id="sto-in" value="${esc(sheet.target)}"`);     // the letter that was worked out
    if (was && ui.sto && more.includes('sto-in')) { hint.classList.toggle('error', error); return; }
    hint.innerHTML = more + (template ? `<code dir="ltr">${esc(template)}</code>  ` : '') + esc(text);
    hint.classList.toggle('error', error);
  }
  /* While a unit is being written, the ones it may become, each a press away: in a cell the
     units of what it measures, after the arrow those that the value can be turned into. */
  function unitHint() {
    const cell = document.activeElement?.dataset?.cell !== undefined ? document.activeElement : null;
    if (cell && (!sheet || cell.readOnly)) return false;
    const p = cell ? unitPending(cell.value.slice(0, cell.selectionStart)) : editor.unitPending();
    if (!p || (!cell && editor.error)) return false;
    let list = U.begins(p.typed);
    const kin = dims => { const all = U.family(dims).map(u => u.text); if (all.length) list = all.filter(t => t.startsWith(p.typed)); };
    if (cell && sheet.form) { const u = U.ofLabel(sheet.letters.find(l => l.name === cell.dataset.cell)?.label); if (u) kin(u.dims); }
    if (p.to) try { const { unit } = engine.quantity(editor.source(editor.text.slice(0, editor.text.indexOf('→')))); if (unit) kin(unit.dims); } catch { /* half a line */ }
    if (!list.length) return false;
    hint.classList.remove('error');
    hint.innerHTML = list.slice(0, 9).map(t => `<button type="button" class="chip unit" dir="ltr" data-unit-put="${esc(t)}">${M.unitHTML(t)}</button>`).join('') + (p.to ? 'המרה ל־' : 'יחידה');
    return true;
  }
  function putUnit(text) {
    const cell = activeField();
    if (cell?.dataset.cell !== undefined) {
      const p = unitPending(cell.value.slice(0, cell.selectionStart));
      if (p) { cell.setRangeText(text, p.s, cell.selectionStart, 'end'); cell.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    syncCaret();
    editor.track(`יחידה: ${text}`, () => editor.putUnit(text));
    save(); render(); focusExpr();
  }
  /* The unit beside the number: its own, or, when a formula was given plain numbers, the one
     that its label says. */
  function shownUnit() {
    if (editor.error) return null;
    if (sheet && !editor.finished) return worked.value === undefined ? null : worked.unit || worked.label || null;
    const u = editor.unit();
    if (u || !editor.finished || !editor.result) return u;
    const last = lastResult();
    return last && !last.unit && Object.is(last.value, editor.result.value) ? U.ofLabel(last.label) : null;
  }
  function flash(text) {
    ui.flash = { text, until: Date.now() + 1800 };
    renderHint();
    setTimeout(renderHint, 1850);
  }

  /* ---------- the letters of the calculation ----------
     A calculation with letters in it keeps them: the display shows it as it is written, and
     under it every letter has a cell with its name, its meaning and its value. The result is
     worked out as the values are typed. In an equation one letter is the unknown (the ? by
     each cell picks another). A formula from the book keeps its own values; the letters of a
     calculation typed by hand are the calculator's variables, so a value given once is there
     wherever that letter is used again. */
  const sheetEl = $('sheet');
  let sheet = null;       // { form, i, line, letters: [{ name, label, wide, optional }], target, node }
  /* ---------- kept variables in the formulas ----------
     A letter of a formula that has no value of its own takes the variable kept under the same
     name, and follows it when it changes. A variable kept from a formula remembers what it
     measures: where the letter stands for something else it is only offered, never placed. */
  function meaningOf(name) {
    const m = ui.meanings[name];
    return m && engine.vars.has(name) && Object.is(engine.vars.get(name), m.value) ? m.label : '';   // set anew by hand, it is just a number
  }
  function keepVar(name, value, label = '', unit = null) {
    engine.setVar(name, value, unit?.text);
    if (label) ui.meanings[name] = { label, value }; else delete ui.meanings[name];
  }
  /* A calculation typed by hand reads its letters from the variables. A value changed in its
     cell belongs to this calculation alone (ui.local); the variable stays as it was kept. A
     letter that had no value anywhere becomes a variable with the first one it is given. */
  const quantityText = q => formatQuantity(q.value, q.unit);
  // shorter, for where there is little room
  const shortText = (q, digits) => { const n = formatNumber(Number(U.fromSI(q.value, q.unit).toPrecision(digits))); return q.unit ? `${n} ${q.unit.text}` : n; };
  const varOf = name => ({ value: engine.vars.get(name), unit: engine.unitOf(name) });
  const varText = name => quantityText(varOf(name));
  function giveLetter(name, raw) {
    if (engine.vars.has(name) && !ui.born.has(name)) {
      if (raw && quantityText(parseQuantity(raw)) === varText(name)) delete ui.local[name]; else ui.local[name] = raw;
      return;
    }
    const q = raw ? parseQuantity(raw) : null;
    delete ui.local[name];
    ui.born.add(name);
    editor.track(`משתנה: ${name}`, () => { if (raw) engine.setVar(name, q.value, q.unit?.text); else engine.vars.delete(name); }, 'cell:' + name);
  }
  // Another calculation has begun: it reads the variables afresh.
  function freshLetters() {
    if (editor.finished) { ui.done = editor.text; return; }
    const other = ui.done !== null && editor.text !== ui.done && !(ui.done.length > 3 && Math.abs(editor.text.length - ui.done.length) <= 1);
    if (!editor.text || other) { ui.local = {}; ui.born.clear(); }
    if (editor.text !== ui.done) ui.done = null;
  }
  // [scope, units] of the letters whose values are this calculation's own
  function lettersScope() {
    const own = sheet.letters.filter(l => l.name !== sheet.target && ui.local[l.name]).map(l => [l.name, parseQuantity(ui.local[l.name])]);
    return [new Map(own.map(([n, q]) => [n, q.value])), new Map(own.map(([n, q]) => [n, q.unit]))];
  }
  // A letter that has no value and is the usual sign of a constant.
  const USUAL = { c: 'c₀', g: 'g₀', h: 'ℎ', k: 'k_B', R: 'R_u' };
  const constantOf = symbol => CONSTANT_LIST.find(c => c.symbol === symbol);
  // A letter of a formula that is a constant by its very meaning.
  const FIXED = { 'מהירות האור': 'c₀' };
  const fixedIn = (f, name) => constantOf(FIXED[(labelIn(f, name) || '').replace(/\s*\[.*$/, '')]);
  // The value in the cell becomes the variable's own.
  function updateVar(name) {
    const q = parseQuantity(valueOf(name)), i = sheet.form ? sheet.i : -1;
    editor.track(`עדכון המשתנה ${name}`, () => keepVar(name, q.value, i >= 0 ? labelIn(FORMULAS[i], name) : meaningOf(name), q.unit));
    delete ui.local[name];
    if (i >= 0) placeVar(i, name); else { save(); refreshBook(); render(); }
    flash(`${name} = ${varText(name)}`);
  }
  // { linked, offer, … } for a letter of the calculation on the display
  function cellLink(name) {
    if (sheet.form) return linkOf(sheet.i, name);
    return name in ui.local && engine.vars.has(name) ? { text: varText(name), linked: false, offer: true, meaning: meaningOf(name) } : null;
  }
  const labelIn = (f, name) => f.type === 'eq' ? f.vars[name] : f.inputs.find(inp => inp.name === name)?.label;
  // { text, linked, offer, meaning } for a letter of formula i that has a variable, else null
  function linkOf(i, name) {
    const f = FORMULAS[i], st = formState(i);
    const fixed = st.target === name ? null : fixedIn(f, name);
    if (fixed) {
      const typed = String(st.values[name] ?? '').trim(), linked = !typed && !st.off?.[name];
      return { text: fixed.symbol, linked, offer: !linked && typed !== fixed.symbol, meaning: fixed.label, constant: fixed };
    }
    if (st.target === name || (f.type !== 'eq' && f.inputs.find(inp => inp.name === name)?.type)) return null;       // an expression or a text
    const own = String(st.values[name] ?? '').trim(), last = own ? null : lastResult();
    const result = last && last.name !== f.name && takes(last.label, labelIn(f, name) || '') ? { text: textFor(last, last.label, labelIn(f, name)), linked: false, offer: true, meaning: bareLabel(last.label), result: true } : null;
    if (!engine.vars.has(name) || !Number.isFinite(engine.vars.get(name))) return result;
    const label = labelIn(f, name) || '', meaning = meaningOf(name), unit = engine.unitOf(name), own1 = U.ofLabel(label);
    if (unit && own1 && !U.same(own1.dims, unit.dims)) return result;      // kilograms do not go into metres
    const text = textFor(varOf(name), meaning, label);
    // a value with a unit goes by itself only where that is what the letter measures
    const fits = (!meaning || sameQuantity(meaning, label)) && (!unit || !!own1 || U.sounds(label, unit.dims));
    const linked = !own && (st.on?.[name] === meaning || (fits && !st.off?.[name]));
    let equal = false;
    if (own && !linked) try { equal = quantityText(parseQuantity(own)) === text; } catch { /* half a number */ }
    if (result && !linked && !fits) return result;
    return { text, linked, offer: !linked && !equal && (fits || !own), meaning };
  }
  // A value on its way to another letter: it takes its unit along where the letter is in another one.
  function textFor(q, from, to) {
    if (q.unit) return quantityText(q);
    const a = U.ofLabel(from), b = U.ofLabel(to);
    return formatNumber(q.value) + (a && b && a.text !== b.text ? ' ' + a.text : '');
  }
  const valueIn = (i, name) => {
    const own = String(formState(i).values[name] ?? '').trim();
    if (own) return own;
    const l = linkOf(i, name);
    return l?.linked ? l.text : '';
  };
  const lettersOf = f => f.type === 'eq' ? Object.keys(f.vars) : f.inputs.map(inp => inp.name);
  const valuesOf = i => ({ ...formState(i).values, ...Object.fromEntries(lettersOf(FORMULAS[i]).map(n => [n, valueIn(i, n)]).filter(([, v]) => v)) });
  function typeValue(i, name, raw) {
    const st = formState(i);
    st.values[name] = raw;
    if (st.on) delete st.on[name];
    (st.off ||= {})[name] = true;          // emptied by hand, it stays empty
  }
  function placeVar(i, name) {
    const st = formState(i), from = linkOf(i, name);
    if (from?.result) typeValue(i, name, from.text);
    else {
    delete st.values[name];
    if (st.off) delete st.off[name];
    (st.on ||= {})[name] = meaningOf(name);     // agreed to for what it is now, not for what may be kept there later
    }
    editor.finished = false; editor.message = '';
    save();
    if (ui.book && ui.formula === i && term.view === 'form') computeFormula(i);
    render();
  }
  const linkTitle = (name, l) => l.result ? `הצבת התוצאה הקודמת: ${l.meaning} = ${l.text}` : l.constant ? `${l.linked ? 'הקבוע' : 'הצבת הקבוע'} ${l.text} = ${constValue(l.constant)} (${l.meaning})${l.linked ? '. הקלדה מחליפה אותו' : ''}` : l.linked ? `הערך מגיע מהמשתנה השמור ${name}${l.meaning ? ` (${l.meaning})` : ''}. הקלדה מחליפה אותו`
    : `הצבת המשתנה השמור: ${name} = ${l.text}${l.meaning ? ` (${l.meaning})` : ''}`;
  // The formula's page in the book, after a variable was changed elsewhere.
  function refreshBook() { if (ui.book && ui.formula !== null && term.view === 'form') computeFormula(ui.formula); }

  function readSheet() {
    freshLetters();
    if (!ui.onLine && editor.unitPending()?.typed) return null;      // 300 k is on its way to km
    const form = ui.onLine;
    if (form && editor.text === form.text) {
      const f = FORMULAS[form.i], st = formState(form.i);
      if (f.type === 'eq') return { ...form, form: true, target: st.target, letters: Object.entries(f.vars).map(([name, label]) => ({ name, label })) };
      const src = f.lines[form.line].src;
      const used = f.inputs.filter(inp => namesIn(src, [inp.name]).length || (/\bxy\b/.test(src) && inp.type === 'text'));
      return { ...form, form: true, target: null, result: f.lines[form.line].label, letters: used.map(inp => ({ name: inp.name, label: inp.label, wide: !!inp.type, optional: inp.optional, placeholder: inp.placeholder })) };
    }
    if (form && !editor.finished) { ui.leftLine = form; ui.onLine = null; }
    if (editor.finished && !(sheet && !sheet.form && sheet.text === editor.text)) return null;
    if (!/[A-Za-zα-ωΑ-Ω]/.test(editor.text)) return null;
    let node;
    try { node = engine.parse(editor.source()); } catch { return sheet && !sheet.form && !editor.finished && editor.text ? { ...sheet, text: editor.text, node: null } : null; }
    const l = node.left;
    if (node.type === 'eq' && l.type === 'call' && l.args.every(a => a.type === 'var') && !engine.fns[l.name] && l.name.length < 4) return null;   // f(x)=…
    const names = engine.openNames(node);
    let target = null;
    const given = n => engine.vars.has(n) || !!ui.local[n];
    if (node.type === 'eq') {
      if (l.type === 'var' && names.length === 1 && names[0] === l.name) return null;       // A=5
      target = names.includes(ui.unknown) ? ui.unknown
        : names.filter(n => !given(n)).length === 1 ? names.find(n => !given(n))
        : l.type === 'var' && names.includes(l.name) && !engine.openNames(node.right).includes(l.name) ? l.name
        : names.find(n => !given(n)) || (names.length ? engine.equationVariable(node) : null);
    }
    return names.length ? { form: false, text: editor.text, letters: names.map(name => ({ name, label: '' })), target, node } : null;
  }
  const valueOf = name => sheet.form ? valueIn(sheet.i, name) : name in ui.local ? ui.local[name] : engine.vars.has(name) ? varText(name) : '';
  /* The values of formula i when units were written in any of them, else null. A formula works
     in the units of its labels, so each value is turned into the unit of its letter:
     { vals, numbers: true }. One whose letters say no unit (the area of a circle) is worked
     out with the units themselves: { value, unit }. */
  function withUnits(i, target, label) {
    const f = FORMULAS[i], given = [];
    for (const name of lettersOf(f)) {
      if (name === target || (f.type !== 'eq' && f.inputs.find(inp => inp.name === name)?.type)) continue;
      const raw = valueIn(i, name);
      if (raw) given.push({ name, raw, label: labelIn(f, name), ...parseQuantity(raw) });
    }
    const measured = given.filter(g => g.unit);
    if (!measured.length) return null;
    const vals = { ...valuesOf(i) };
    let all = true;
    for (const g of measured) {
      const n = U.forLabel(g.value, g.unit, g.label), own = U.ofLabel(g.label);
      if (n === null && (own || /\[/.test(g.label))) throw new CalcError(`${bareLabel(g.label)}: ${own ? 'נדרשת יחידה כמו ' + own.text : 'מספר בלי יחידה'}, ולא ${g.unit.text}`);
      if (n === null) all = false; else vals[g.name] = String(n).replace('e+', 'ᴇ').replace('e', 'ᴇ');
    }
    const numbers = { vals, numbers: true };
    if (f.type !== 'eq') { if (!all) throw new CalcError(`${bareLabel(measured.find(g => !U.ofLabel(g.label)).label)}: מספר בלי יחידה`); return numbers; }
    if (all && (U.ofLabel(label) || /[[(]/.test(label))) return numbers;
    try {
      const scope = new Map(), units = new Map();
      for (const g of given) {
        const own = g.unit ? null : U.ofLabel(g.label), rise = g.unit?.o && U.isRise(g.label);
        scope.set(g.name, rise ? g.value - g.unit.o : own ? U.toSI(g.value, own) : g.value);
        units.set(g.name, rise ? U.parse('K') : g.unit || own);
      }
      f.node = f.node || engine.parse(f.eq);
      const q = f.node.left.type === 'var' && f.node.left.name === target ? engine.quantity(f.node.right, scope, units) : engine.solveFor(f.node, target, scope, undefined, units);
      return { value: q.value, unit: q.unit };
    } catch (err) { if (all && err instanceof CalcError) return numbers; throw err; }
  }
  // A number that came out of a formula, in the unit of its label when the formula was given units.
  const measuredAs = (n, label) => { const u = U.ofLabel(label); return { value: U.toSI(n, u), unit: u }; };
  const missing = () => sheet.letters.filter(l => l.name !== sheet.target && !l.optional && !valueOf(l.name));
  /* { value } when every letter has one, { error } when they cannot be worked out, else {} */
  function workOut() {
    if (missing().length) return {};
    try {
      if (!sheet.form) {
        if (!sheet.node) return {};
        const [scope, units] = lettersScope();
        const { value, unit } = sheet.target ? engine.solveFor(sheet.node, sheet.target, scope, undefined, units) : engine.quantity(sheet.node, scope, units);
        return { value, unit };
      }
      const f = FORMULAS[sheet.i], label = sheet.target ? f.vars[sheet.target] : sheet.result, given = withUnits(sheet.i, sheet.target, label);
      if (given && !given.numbers) return given;
      const { text } = calcLine(f, { values: given ? given.vals : valuesOf(sheet.i), target: sheet.target, line: sheet.line });
      const right = sheet.target && !text.startsWith('solve(') ? text.slice(text.indexOf('=') + 1) : text;
      const value = engine.evaluate(editor.source(right));
      return given ? measuredAs(value, label) : { value, label: U.ofLabel(label) };
    } catch (err) { return { error: err instanceof CalcError ? err.message : 'ביטוי לא תקין' }; }
  }
  let worked = {};
  function sheetHint() {
    if (worked.error) return worked.error;
    const left = missing();
    if (!left.length) return '';
    const l = left[0];
    return left.length === 1 ? `חסר ערך: ${l.label || l.name}` : `חסרים ${left.length} ערכים`;
  }
  // The calculation with its values in place of the letters.
  function filledText() {
    if (sheet.form && FORMULAS[sheet.i].type !== 'eq') return M.stack(calcLine(FORMULAS[sheet.i], { values: valuesOf(sheet.i), line: sheet.line }).text);
    const vals = Object.fromEntries(sheet.letters.filter(l => l.name !== sheet.target).map(l => [l.name, valueOf(l.name)]));
    return fillLine(editor.text, vals);
  }
  function putFormula(i, line = 0) {
    const f = FORMULAS[i], text = showLine(f, line);
    formState(i);
    activeField()?.blur();
    ui.onLine = { i, line, text }; ui.sto = false;
    editor.track(`נוסחה: ${f.name}`, () => { editor.clearAll(); editor.setText(text); });
    ui.historyIndex = -1;
    save(); render();
    focusCell(missing()[0]?.name ?? sheet.letters.find(l => l.name !== sheet.target)?.name);
  }
  const cellInput = name => sheetEl.querySelector(`[data-cell="${CSS.escape(name)}"]`);
  function focusCell(name) {
    const el = name === undefined ? null : cellInput(name);
    if (!el) { focusExpr(); return; }
    el.focus({ preventScroll: true }); el.select();
    el.scrollIntoView?.({ block: 'nearest' });
  }
  function setValue(name, raw) {
    raw = raw.trim();
    if (sheet.form) {
      typeValue(sheet.i, name, raw);
      if (ui.book && ui.formula === sheet.i) {          // the page of the formula in the book shows the same values
        const twin = bookDetail.querySelector(`[data-fvar="${CSS.escape(name)}"]`);
        if (twin && !twin.readOnly && twin !== document.activeElement) twin.value = raw;
        computeFormula(sheet.i);
      }
    } else giveLetter(name, raw);
    if (!sheet.form) refreshBook();
    editor.finished = false; editor.error = ''; editor.message = '';
  }
  /* The kept variables, in a line over the calculation, the latest first: a press writes one
     where the caret is. What does not fit is behind the last mark, which opens their page. */
  const strip = $('var-strip');
  let stripKey = '';
  function renderStrip() {
    const vars = [...engine.vars].filter(([, v]) => typeof v === 'number').reverse(), used = new Set(sheet ? sheet.letters.map(l => l.name) : []);
    const key = JSON.stringify([vars.map(([n, v]) => [n, String(v), engine.unitOf(n)?.text, ui.meanings[n]?.label]), [...used], strip.clientWidth]);
    if (key === stripKey) return;
    strip.hidden = !vars.length;
    strip.innerHTML = vars.map(([n, v]) => `<button type="button" class="vs-var${used.has(n) ? ' used' : ''}" tabindex="-1" data-put="${esc(n)}" title="${esc(n)} = ${esc(varText(n))}${meaningOf(n) ? ` (${esc(meaningOf(n))})` : ''}. לחיצה כותבת אותו במקום הסמן">${mathHTML(n)}<span class="vs-eq">=</span><span>${M.unitHTML(shortText(varOf(n), 5))}</span></button>`).join('')
      + '<button type="button" class="vs-more" tabindex="-1" id="vs-more" title="כל המשתנים: עריכה ומחיקה"></button>';
    const more = $('vs-more'), chips = [...strip.querySelectorAll('.vs-var')];
    let hidden = 0;
    more.textContent = '···';
    const spills = () => more.offsetLeft + more.offsetWidth > strip.clientWidth;
    while (hidden < chips.length - 1 && spills()) { chips[chips.length - ++hidden].hidden = true; more.textContent = `+${hidden}`; }
    stripKey = strip.clientWidth ? JSON.stringify([...JSON.parse(key).slice(0, 2), strip.clientWidth]) : '';
  }
  new ResizeObserver(() => renderStrip()).observe(strip);
  strip.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
  strip.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target.closest('#vs-more')) { if (!ui.book) { setBook(true); varsTurnedOn = true; } openVars(); return; }
    const name = e.target.closest('[data-put]')?.dataset.put;
    if (!name) return;
    if (activeField()?.id === 'sto-in') { ui.sto = false; activeField().blur(); }
    const field = activeField();
    // over a whole value it takes its place; right after another value it is multiplied by it
    const before = field ? field.value.slice(0, field.selectionStart) : '';
    insertReference(field && /[\p{L}\d)₀-₉]$/u.test(before) ? '×' + name : name);
  });
  let sheetKey = '';
  function renderSheet() {
    const key = !sheet ? '' : JSON.stringify([sheet.form, sheet.i, sheet.line, sheet.target, sheet.letters.map(l => l.name)]);
    if (key !== sheetKey) {
      sheetKey = key;
      const focused = document.activeElement?.dataset?.cell;
      sheetEl.innerHTML = !sheet ? '' : (sheet.form ? `<button type="button" class="sh-name" title="פתיחת הנוסחה בספר">${esc(FORMULAS[sheet.i].name)}</button>` : '')
        + `<div class="sh-cells">${sheet.letters.map(l => {
          const on = l.name === sheet.target;
          return `<div class="cellv${on ? ' target' : ''}${l.wide ? ' wide' : ''}">
            <span class="cv-name" data-scrub="${esc(l.name)}" title="${esc(l.label || l.name)}${on ? '' : '. גרירה לצדדים משנה את הערך'}"><b dir="ltr">${l.wide && l.name.length > 1 ? '' : mathHTML(l.name)}</b><span class="cv-label">${esc(l.label)}</span></span>
            <span class="cv-val"><input class="screen-field" data-cell="${esc(l.name)}" dir="ltr" spellcheck="false" autocomplete="off" aria-label="${esc(l.label || l.name)}" placeholder="${on ? '?' : esc(l.placeholder || (l.optional ? 'אופציונלי' : ''))}"${on ? ' readonly tabindex="-1"' : ''}><span class="cv-show" dir="ltr" aria-hidden="true"></span><button type="button" class="cv-var" tabindex="-1" data-var-of="${esc(l.name)}" hidden></button><button type="button" class="cv-var cv-keep" tabindex="-1" data-keep-of="${esc(l.name)}" title="עדכון המשתנה השמור ${esc(l.name)} לערך הזה" hidden>עדכון</button></span>
            ${sheet.target ? `<button type="button" class="cv-pick" tabindex="-1" data-pick="${esc(l.name)}" aria-pressed="${on}" title="${on ? 'זה הערך שמחושב' : 'לחשב את ' + esc(l.label || l.name)}">?</button>` : ''}
          </div>`; }).join('')}</div>`;
      sheetEl.hidden = !sheet;
      sheetEl.classList.toggle('picks', !!sheet?.target);
      if (sheet && focused) { const el = cellInput(focused); if (el && !el.readOnly) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); } }
    }
    if (!sheet) return;
    for (const l of sheet.letters) {
      const el = cellInput(l.name), on = l.name === sheet.target;
      const v = on ? (worked.value === undefined ? '' : shortText(editor.finished && editor.result?.unit ? editor.result : worked, 9)) : valueOf(l.name);
      if (el !== document.activeElement) el.value = v;
      el.classList.remove('bad');
      el.nextElementSibling.innerHTML = !v ? '' : /^[\d.,\s−-]+$/.test(v) || l.name === 'formula' ? esc(v) : M.html(M.stack(fillLine(v, {})));
      el.closest('.cellv').classList.toggle('open', !v && !l.optional);
      const link = on ? null : cellLink(l.name), tag = el.parentElement.querySelector('.cv-var');
      tag.hidden = !(link?.linked || link?.offer);
      tag.classList.toggle('linked', !!link?.linked);
      tag.textContent = link?.constant ? 'קבוע' : link?.result ? 'תוצאה' : 'VAR';
      if (!tag.hidden) tag.title = linkTitle(l.name, link);
      tag.nextElementSibling.hidden = !(link?.offer && v && !link.constant);
      // room for the mark: the number is shown shorter, and is whole in the field and in the calculation
      if (link?.linked && !link.constant && v.length > 10) el.nextElementSibling.innerHTML = M.html(M.stack(shortText(varOf(l.name), engine.unitOf(l.name) ? 5 : 8)));
    }
  }
  sheetEl.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
  sheetEl.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target.closest('.sh-name')) { if (!ui.book) setBook(true); openFormula(sheet.i); return; }
    const update = e.target.closest('.cv-keep')?.dataset.keepOf;
    if (update) { try { activeField()?.blur(); updateVar(update); } catch (err) { flash(err.message); } return; }
    const kept = e.target.closest('.cv-var:not(.linked)')?.dataset.varOf;
    if (kept) {
      activeField()?.blur();
      if (sheet.form) placeVar(sheet.i, kept); else { delete ui.local[kept]; editor.finished = false; editor.message = ''; render(); }
      return;
    }
    const pick = e.target.closest('[data-pick]')?.dataset.pick;
    if (pick) { pickUnknown(pick); return; }
    const name = e.target.closest('.cellv')?.querySelector('[data-cell]')?.dataset.cell;
    if (name && e.target.tagName !== 'INPUT') focusCell(name === sheet.target ? undefined : name);
  });
  function pickUnknown(name) {
    const old = sheet.target;
    if (!old || name === old) return;
    // what was worked out becomes a value like the others, so nothing is lost by the change
    const was = worked.value === undefined ? undefined : quantityText(worked);
    if (sheet.form) {
      const st = formState(sheet.i);
      if (was !== undefined) st.values[old] = was;
      st.target = name;
      if (ui.book && ui.formula === sheet.i) renderFormulaForm(sheet.i);
    } else { if (was !== undefined) giveLetter(old, was); ui.unknown = name; }
    editor.finished = false; editor.message = '';
    save(); render();
    focusCell(missing()[0]?.name);
  }
  sheetEl.addEventListener('focusin', e => { if (e.target.dataset.cell !== undefined) { ui.sto = ui.go = ui.units = false; render(); } });
  sheetEl.addEventListener('focusout', () => setTimeout(() => { if (sheet) render(); }, 0));
  sheetEl.addEventListener('input', e => {
    const name = e.target.dataset.cell;
    if (name === undefined) return;
    try { setValue(name, e.target.value); render(); }
    catch { render(); e.target.classList.add('bad'); }     // half a number, or not one: the last good value stays
    save();
  });
  sheetEl.addEventListener('keydown', e => {
    const all = [...sheetEl.querySelectorAll('[data-cell]:not([readonly])')], k = all.indexOf(e.target);
    if (k < 0) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); e.stopPropagation(); const to = all[k + step]; if (to) focusCell(to.dataset.cell); else if (step < 0) { e.target.blur(); focusExpr(); } }
  });
  /* Dragging a letter sideways runs its value up and down, and the result follows. */
  sheetEl.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-scrub]'), name = el?.dataset.scrub;
    if (!name || e.button !== 0 || name === sheet.target || sheet.letters.find(l => l.name === name)?.wide) return;
    let v0, unit = '';
    try { const q = valueOf(name) ? parseQuantity(valueOf(name)) : { value: 0 }; v0 = U.fromSI(q.value, q.unit); if (q.unit) unit = ' ' + q.unit.text; } catch { return; }
    const x0 = e.clientX, size = v0 === 0 ? 1 : 10 ** Math.floor(Math.log10(Math.abs(v0)));
    let moved = false;
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - x0) < 4) return;
      if (!sheet) return;
      if (!moved) { moved = true; activeField()?.blur(); try { el.setPointerCapture(ev.pointerId); } catch { /* ignore */ } }
      const step = size * (ev.shiftKey ? .001 : .01);
      setValue(name, formatNumber(Number((Math.round(v0 / step + (ev.clientX - x0) / 2) * step).toPrecision(9))) + unit);
      render();
    };
    const up = () => { el.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); if (moved) save(); };
    el.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  // The result kept under a name.
  hint.addEventListener('mousedown', e => { if (e.target.id !== 'sto-in') e.preventDefault(); });
  hint.addEventListener('click', e => {
    e.stopPropagation();
    const usual = e.target.closest('[data-usual]')?.dataset.usual;
    if (usual) { activeField()?.blur(); ui.local[usual] = USUAL[usual]; render(); focusExpr(); return; }
    const unit = e.target.closest('[data-unit]')?.dataset.unit, put = e.target.closest('[data-unit-put]')?.dataset.unitPut;
    if (put) { putUnit(put); return; }
    if (unit) { showIn(unit); return; }
    if (e.target.id === 'go') { if (lastResult() && usesOf(lastResult()).length) { ui.go = true; renderHint(); } else continueWith(); return; }
    if (e.target.id === 'go-calc') { continueWith(); return; }
    if (e.target.id === 'go-form') { ui.go = false; ui.carry = lastResult(); if (!ui.book) setBook(true); openList('uses'); renderHint(); return; }
    if (e.target.id === 'sto') { ui.sto = true; renderHint(); $('sto-in')?.focus(); $('sto-in')?.select(); }
  });
  // The result in another unit: the unit beside the number opens the others it can be read in.
  function showIn(unit) {
    const from = shownUnit();
    editor.track(`המרה ל־${unit}`, () => editor.resultIn(U.parse(unit), from));
    ui.units = false;
    save(); render(); focusExpr();
    if (ui.panel === 'history') renderPanel();
    if (ui.book) refreshBook();
  }
  $('digits-unit').addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
  $('digits-unit').addEventListener('click', e => {
    e.stopPropagation();
    if (!editor.finished) { activeField()?.blur(); editor.track('חישוב', equals); save(); render(); focusExpr(); if (!editor.finished || !shownUnit()) return; ui.units = false; }
    ui.sto = ui.go = false;
    ui.units = !ui.units;
    renderHint();
  });
  /* ---------- on with the result ----------
     The last result, when it came from a formula, is known by what it measures: { value, label,
     name }. It is offered to every empty letter of the same quantity in the other formulas. */
  const bareLabel = label => label.replace(/\s*[[(].*$/, '');
  function lastResult() {
    const h = editor.history.find(h => h.result !== undefined), form = h?.form, f = form && FORMULAS.find(f => f.name === form.name);
    const label = !f ? '' : f.type === 'eq' ? f.vars[form.target] : f.lines[form.line]?.label;
    return label && Number.isFinite(h.value) ? { value: h.value, unit: U.parse(h.unit), label, name: form.name } : null;
  }
  const lettersFor = (f, r) => (f.type === 'eq' ? Object.entries(f.vars) : f.inputs.filter(inp => !inp.type).map(inp => [inp.name, inp.label]))
    .filter(([n, label]) => takes(r.label, label) && !fixedIn(f, n)).map(([n]) => n);
  const usesOf = r => FORMULAS.map((f, i) => i).filter(i => FORMULAS[i].name !== r.name && lettersFor(FORMULAS[i], r).length);
  function continueWith() {
    ui.go = false;
    ui.units = false;
    const { text, value } = editor.result;
    editor.track('המשך עם התוצאה', () => { editor.clearAll(); editor.seed = { text, value }; editor.startFrom(text); });
    save(); render(); focusExpr();
  }
  // A formula opened to go on with a result: the result goes into its letter, when only one fits.
  function carryInto(i) {
    const f = FORMULAS[i], fits = lettersFor(f, ui.carry), st = formState(i);
    const exact = fits.filter(n => sameQuantity(ui.carry.label, labelIn(f, n))), to = exact.length === 1 ? exact[0] : fits.length === 1 ? fits[0] : null;
    if (!to) return;
    if (st.target === to) st.target = Object.keys(f.vars).find(n => n !== to && !fixedIn(f, n)) || st.target;
    typeValue(i, to, textFor(ui.carry, ui.carry.label, labelIn(f, to)));
    save();
  }
  function storeResult(field) {
    const name = field.value.trim().replace(/\s/g, '');
    if (!name) { ui.sto = false; field.blur(); render(); focusExpr(); return; }
    try {
      const node = engine.parse(name);
      if (node.type !== 'var' || name in CONSTANTS || engine.isFunctionName(name)) throw new CalcError(`${name} הוא שם שמור או לא תקין`);
      // what it measures, when it is the result of a formula
      const last = editor.history.find(h => h.result !== undefined), form = last?.form && Object.is(last.value, editor.result.value) ? last.form : null;
      const f = form && FORMULAS.find(f => f.name === form.name);
      editor.track(`שמירה: ${name}`, () => keepVar(name, editor.result.value, !f ? '' : f.type === 'eq' ? f.vars[form.target] : f.lines[form.line]?.label, editor.result.unit));
      ui.sto = false; field.blur(); refreshBook();
      save(); render(); if (ui.book && term.view === 'vars') renderVars();
      flash(`${name} = ${editor.result.text}`); focusExpr();
    } catch (err) { field.classList.add('bad'); field.title = err.message; }
  }

  /* ---------- main render ---------- */
  function render() {
    if (exprInput.value !== editor.text) exprInput.value = editor.text;
    if (document.activeElement === exprInput) {
      try { exprInput.setSelectionRange(Math.min(editor.selStart, editor.selEnd), Math.max(editor.selStart, editor.selEnd)); } catch { /* detached */ }
    }
    if (!editor.finished) ui.sto = ui.go = ui.units = false;
    sheet = readSheet();
    worked = sheet && !(editor.finished && editor.error) ? workOut() : {};
    editor.live = sheet && !editor.finished ? (worked.value ?? null) : undefined;
    editor.liveUnit = worked.unit || null;
    const height = sheetEl.offsetHeight + exprLine.offsetHeight;
    exprLine.classList.toggle('finished', editor.finished && !!editor.result && !editor.text.includes('='));
    renderNatural();
    renderSheet();
    renderStrip();
    editor.readout();                         // the number first: its unit goes by it
    const unit = shownUnit(), unitEl = $('digits-unit');
    unitEl.hidden = !unit;
    unitEl.innerHTML = unit ? M.unitHTML(unit.text) : '';
    unitEl.disabled = !unit || U.family(unit.dims).length < 2;
    renderDigits(sheet && !editor.finished && worked.value === undefined ? '0' : editor.readout());
    const of = sheet?.target || sheet?.result;
    digits.classList.toggle('waiting', !!sheet && !editor.finished && worked.value === undefined);
    $('digits-of').innerHTML = of ? `${sheet.target ? mathHTML(of) : esc(of)} <span>=</span>` : '';
    $('ann-mem').classList.toggle('on', editor.memory !== 0);
    $('ann-angle').textContent = engine.angle;
    $('ann-angle').classList.add('on');
    $('ann-fix').textContent = editor.decimals === 'F' ? 'FIX' : `FIX ${editor.decimals}`;
    $('ann-fix').classList.toggle('on', editor.decimals !== 'F');
    $('ann-sci').classList.toggle('on', ui.sci);
    $('ann-not').classList.toggle('on', editor.notation !== 'NORM');
    renderSwitch($('angle-switch'), engine.angle);
    renderSwitch($('fix-switch'), editor.decimals);
    renderSwitch($('notation-switch'), editor.notation);
    renderSwitch($('note-switch'), ui.notes ? 'on' : 'off');
    renderHint();
    renderTape();
    if (frame && sheetEl.offsetHeight + exprLine.offsetHeight !== height) startMotion({ curve: ease.settle, duration: 260 });
    if (ui.panel === 'actions') renderActions();
  }

  /* ---------- the calculation as it is written by hand ----------
     The text field stays underneath for the keyboard; mathtext.js draws the same text, and
     leaves a mark at every place the caret can stand, so clicks and arrows map straight back. */
  function renderNatural() {
    const text = editor.text, live = sheet && !editor.finished;
    natural.innerHTML = M.html(text, { edit: true, sel: [Math.min(editor.selStart, editor.selEnd), Math.max(editor.selStart, editor.selEnd)],
      names: sheet ? sheet.letters.map(l => l.name) : null, on: document.activeElement?.dataset?.cell ?? (live ? sheet.target : null) })
      + '<i class="nat-caret" id="nat-caret"></i>';
    fitMath();
  }
  // As large as fits: the calculator widens first, then the writing gets smaller, then it scrolls.
  const MATH_SIZE = 30, MATH_LEAST = 17, MATH_TALLEST = 170;
  function fitMath() {
    const row = natural.querySelector('.mth');
    if (!row) return;
    natural.style.setProperty('--fs', MATH_SIZE + 'px');
    const room = natural.clientWidth - 6, w = row.offsetWidth, h = row.offsetHeight;
    mathWidth = w;
    if (room > 0) natural.style.setProperty('--fs', Math.max(MATH_LEAST, Math.min(MATH_SIZE, MATH_SIZE * room / w, MATH_SIZE * MATH_TALLEST / h)).toFixed(1) + 'px');
    placeCaret();
  }
  let mathWidth = 0;
  // Every place the caret can stand, and where it is on the display.
  function places() {
    const out = new Map();
    for (const el of natural.querySelectorAll('.anc, .ch')) {
      const i = Number(el.dataset.i), r = el.getBoundingClientRect(), slot = (el.closest('.slot') || natural.querySelector('.mth')).getBoundingClientRect();
      if (!out.has(i)) out.set(i, { i, x: r.left, top: slot.top, bottom: slot.bottom, deep: el.closest('.slot') });
    }
    return [...out.values()];
  }
  function placeCaret() {
    const caret = $('nat-caret');
    if (!caret) return;
    const p = places().find(p => p.i === editor.selEnd);
    if (p && editor.past) {                       // back on the line, after the raised part
      const r = p.deep.closest('.powb, .exp10').getBoundingClientRect(), line = (p.deep.parentElement.closest('.slot') || natural.querySelector('.mth')).getBoundingClientRect();
      Object.assign(p, { x: r.right, top: line.top, bottom: line.bottom });
    }
    caret.hidden = !p || editor.finished || document.activeElement !== exprInput || editor.selStart !== editor.selEnd;
    if (!p) return;
    // the unit is drawn scaled on the desk: measures come back in its own pixels
    const box = natural.getBoundingClientRect(), k = natural.offsetWidth / (box.width || 1);
    const x = (p.x - box.left) * k + natural.scrollLeft;
    caret.style.left = x + 'px';
    caret.style.top = (p.top - box.top) * k + 'px';
    caret.style.height = Math.max(14, (p.bottom - p.top) * k) + 'px';
    if (x - natural.scrollLeft < 8) natural.scrollLeft = Math.max(0, x - 8);
    else if (x - natural.scrollLeft > natural.clientWidth - 8) natural.scrollLeft = x - natural.clientWidth + 8;
  }
  function placeAt(x, y) {
    let best = null, least = Infinity;
    for (const p of places()) {
      const dy = y < p.top ? p.top - y : y > p.bottom ? y - p.bottom : 0;
      const d = dy * 4 + Math.abs(p.x - x) + (p.bottom - p.top) * .02;     // of two at the same spot, the inner one
      if (d < least) { least = d; best = p; }
    }
    return best ? best.i : editor.text.length;
  }
  /* ↑ and ↓ go to the nearest place above or below: between the parts of a fraction, to a
     limit, into a power. false when there is none. */
  function moveByLine(dir) {
    const all = places(), here = all.find(p => p.i === editor.selEnd);
    if (!here) return false;
    const mid = p => (p.top + p.bottom) / 2, high = here.bottom - here.top;
    let far = all.filter(p => (mid(p) - mid(here)) * dir > Math.min(high, p.bottom - p.top) * .4);
    // the other part of the same fraction comes before the line around it, and a power only when the caret is right by it
    const near = far.filter(p => !(here.deep && p.deep !== here.deep && (!p.deep || p.deep.contains(here.deep))) && (!p.deep?.closest('sup') || p.deep.closest('sup').contains(here.deep) || Math.abs(p.x - here.x) < high * .3));
    if (near.length) far = near;
    if (!far.length) return false;
    const cost = p => Math.abs(mid(p) - mid(here)) + Math.abs(p.x - here.x) * 1.5;
    const to = far.reduce((a, b) => cost(b) < cost(a) ? b : a);
    if (Math.abs(to.x - here.x) > high * 4) return false;
    editor.finished = false;
    editor.setCaret(to.i);
    return true;
  }
  natural.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v && sheet && !e.shiftKey) {                       // a letter leads to its cell
      if (v === sheet.target) { activeField()?.blur(); focusExpr(); render(); } else focusCell(v);
      return;
    }
    activeField()?.blur();
    const from = e.shiftKey ? editor.selStart : placeAt(e.clientX, e.clientY);
    editor.finished = false;
    if (e.shiftKey) editor.select(from, placeAt(e.clientX, e.clientY)); else editor.setCaret(from);
    exprInput.focus({ preventScroll: true });
    render();
    const move = ev => { const to = placeAt(ev.clientX, ev.clientY); if (to === from) editor.setCaret(from); else editor.select(from, to); render(); };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  exprInput.addEventListener('blur', () => { const c = $('nat-caret'); if (c) c.hidden = true; });
  exprInput.addEventListener('focus', () => requestAnimationFrame(placeCaret));
  function renderTape() {
    const lines = editor.history.filter(h => h.result !== undefined).slice(0, 2).reverse().map(h => `${M.plain(h.expr)} = ${M.plain(h.result)}`);
    $('tape-text').innerHTML = lines.map(esc).join('<br>');
    tapeButton.disabled = lines.length === 0;
  }
  const activeField = () => {
    const a = document.activeElement;
    return a && a.classList && a.classList.contains('screen-field') ? a : null;
  };
  function focusExpr() {
    if (activeField() || notebook.isEditing()) return;
    if (document.activeElement !== exprInput) exprInput.focus({ preventScroll: true });
    try { exprInput.setSelectionRange(Math.min(editor.selStart, editor.selEnd), Math.max(editor.selStart, editor.selEnd)); } catch { /* ignore */ }
  }
  function syncCaret() {
    const { selectionStart: a, selectionEnd: b } = exprInput;
    // a selection made leftwards keeps its direction
    if (document.activeElement === exprInput && !(a === Math.min(editor.selStart, editor.selEnd) && b === Math.max(editor.selStart, editor.selEnd))) editor.setCaret(a, b);
  }

  /* ---------- undo: what each key is called in the log ---------- */
  const CMD_LABEL = { equals: 'חישוב', clear: 'ניקוי (CE/C)', back: 'מחיקת תו', negate: 'החלפת סימן', mplus: 'הוספה לזיכרון (M+)',
    mminus: 'הפחתה מהזיכרון (M−)', mr: 'שליפת הזיכרון', mc: 'ניקוי הזיכרון', frac: 'שבר' };
  /* [label, merge key]: digits typed one after another, or deletions, are one step */
  function stepOf(ins, kind, cmd) {
    if (ins !== undefined) {
      if (kind === 'digit') return ['הקלדת מספר', 'digit'];
      if (kind === 'op') return [`פעולה ${ins}`, null];
      return [`הוספה: ${ins}`, null];
    }
    return [CMD_LABEL[cmd] || cmd, cmd === 'back' ? 'back' : null];
  }
  const afterVars = () => { ui.flash = null; save(); refreshBook(); if (ui.book && term.view === 'vars') renderVars(); };
  // a formula that comes back to the line comes with its cells
  function undo() {
    if (!editor.undo()) { flash('אין מה לבטל'); return; }
    if (!ui.onLine && ui.leftLine?.text === editor.text) ui.onLine = ui.leftLine;
    afterVars();
  }
  function redo() { if (!editor.redo()) flash('אין מה להחזיר'); else afterVars(); }

  /* ---------- keypad ---------- */
  function insideCall(text) { return openFunctionBefore(text) !== null; }
  function insert(ins, kind) {
    syncCaret();
    if (ins === ',' && !insideCall(editor.text.slice(0, editor.selEnd))) { ins = '.'; kind = 'digit'; }
    editor.insert(ins, kind);
  }
  function equals() {
    const half = editor.unitPending();
    if (half?.typed && !half.to) {                // it was a letter after all
      editor.setText(editor.text.slice(0, half.s).replace(/ $/, '') + editor.text.slice(half.s));
      sheet = readSheet(); worked = sheet ? workOut() : {}; renderSheet();
    }
    if (sheet) {
      const open = missing()[0];
      if (open || editor.finished) { focusCell(open ? open.name : sheet.letters.find(l => l.name !== sheet.target)?.name); return; }
      if (worked.value === undefined) { editor.error = worked.error || (sheet.node ? '' : 'ביטוי לא שלם'); if (editor.error) return; }
      const { form, i, line, target } = sheet, title = form ? FORMULAS[i].name : '';
      const given = sheet.letters.filter(l => l.name !== target && valueOf(l.name)).map(l => [l.name, valueOf(l.name), l.label]);
      const entry = { expr: filledText(), letters: editor.text, given, name: target || sheet.result || '', title, kind: 'sheet' };
      if (form) entry.form = { name: title, line, target, values: valuesOf(i) };
      activeField()?.blur();
      editor.finishWith(worked.value, entry, worked.unit || null);
      // E=… keeps E; a letter solved for keeps its variable, if it had one
      if (!form && target && (sheet.node.left.name === target || !engine.vars.has(target))) { engine.setVar(target, worked.value, worked.unit?.text); editor.message = `${target} נשמר`; }
      ui.historyIndex = -1;
      if (ui.panel === 'history') renderPanel();
      if (ui.book && term.view === 'vars') renderVars();
      return;
    }
    const run = editor.equals();
    if (run) {
      refreshBook();
      ui.historyIndex = -1;
      if (ui.panel === 'history') renderPanel();
      if (ui.book && term.view === 'vars') renderVars();
    }
  }
  function command(cmd) {
    syncCaret();
    switch (cmd) {
      case 'equals': equals(); break;
      case 'clear': editor.clearEntry(); break;
      case 'back': editor.backspace(); break;
      case 'negate': editor.negate(); break;
      case 'mplus': editor.memoryAdd(1); break;
      case 'mminus': editor.memoryAdd(-1); break;
      case 'mr': editor.memoryRecall(); break;
      case 'mc': editor.memoryClear(); break;
      case 'left': editor.moveCaret(-1); break;
      case 'right': editor.moveCaret(1); break;
      case 'sci': setSci(!ui.sci); break;
      case 'vars': toggleVars(); break;
      case 'formulas': setBook(!ui.book); break;
      case 'frac': editor.fraction(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'actions': togglePanel('actions'); break;
    }
  }
  function fieldKey(field, ins, cmd) {
    const s = field.selectionStart, e = field.selectionEnd;
    if (field.readOnly) return;
    if (ins !== undefined) field.setRangeText(ins === '.' ? '.' : ins, s, e, 'end');
    else if (cmd === 'back') { if (s === e && s > 0) field.setRangeText('', s - 1, s, 'end'); else field.setRangeText('', s, e, 'end'); }
    else if (cmd === 'clear') field.value = '';
    else if (cmd === 'negate') field.value = /^[−-]/.test(field.value) ? field.value.replace(/^[−-]\(?(.*?)\)?$/, '$1') : /[+×÷−-]/.test(field.value) ? `−(${field.value})` : '−' + field.value;
    else if (cmd === 'left' || cmd === 'right') { const p = Math.max(0, Math.min(field.value.length, s + (cmd === 'left' ? -1 : 1))); field.setSelectionRange(p, p); return; }
    else if (cmd === 'equals') { nextField(field); return; }
    else return;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function nextField(field) {
    if (field.id === 'sto-in') { storeResult(field); return; }
    if (sheetEl.contains(field)) {                    // the next letter with no value; once there is none, the result
      const all = sheet.letters.filter(l => l.name !== sheet.target), at = all.findIndex(l => l.name === field.dataset.cell);
      const next = [...all.slice(at + 1), ...all.slice(0, at)].find(l => !l.optional && !valueOf(l.name));
      if (next) { focusCell(next.name); return; }
      if (!valueOf(field.dataset.cell) && !all[at].optional) return;
      field.blur();
      editor.track('חישוב', equals);
      save(); render(); focusExpr();
      return;
    }
    const surface = field.closest('#formula-book') ? bookDetail : panelBody;
    const fields = [...surface.querySelectorAll('.screen-field:not([readonly])')];
    const next = fields[fields.indexOf(field) + 1];
    if (next) next.focus(); else { field.blur(); field.dispatchEvent(new Event('change', { bubbles: true })); focusExpr(); }
  }
  function pressFlash(btn) {
    if (!btn) return;
    sound.key();
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 110);
  }
  document.querySelectorAll('.key:not([data-tk])').forEach(btn => {
    btn.addEventListener('mousedown', e => { e.preventDefault(); if (e.button === 0) sound.key(); });
    btn.addEventListener('click', () => {
      const { ins, kind = 'value', cmd } = btn.dataset;
      const field = activeField();
      if (field && cmd !== 'sci' && cmd !== 'vars' && cmd !== 'formulas') {
        fieldKey(field, ins, cmd);
        return;
      }
      if (cmd === 'undo' || cmd === 'redo' || cmd === 'actions') command(cmd);
      else {
        const [label, merge] = stepOf(ins, kind, cmd);
        editor.track(label, () => { if (ins !== undefined) insert(ins, kind); else command(cmd); }, merge);
      }
      save();
      render();
      focusExpr();
    });
  });

  /* ---------- keyboard ---------- */
  const keyButton = (ins, cmd) => document.querySelector(ins !== undefined ? `.key[data-ins="${CSS.escape(ins)}"]` : `.key[data-cmd="${cmd}"]`);
  function keyAction(e, target) {
    let ch = usKey(e);
    const run = (fn, btn) => () => { fn(); pressFlash(btn); };
    switch (ch) {
      case 'Enter': return run(equals, keyButton(undefined, 'equals'));
      case 'Escape': return run(() => editor.clearAll(), keyButton(undefined, 'clear'));
      case 'Backspace': return run(() => editor.backspace(), keyButton(undefined, 'back'));
      case 'Delete': if (target === exprInput) return null; return run(() => editor.clearEntry(), keyButton(undefined, 'clear'));
      case 'ArrowUp': case 'ArrowDown': return () => recallHistory(ch === 'ArrowUp' ? 1 : -1);
    }
    if (ch.length !== 1) return null;
    if (/\d/.test(ch)) return run(() => insert(ch, 'digit'), keyButton(ch));
    if (ch === '.') return run(() => insert('.', 'digit'), keyButton('.'));
    if (ch === ',') return () => insert(',', 'value');
    if (ch === '/' && /(^|[^A-Za-z])d²?$/.test(editor.text.slice(0, editor.selEnd)) && !editor.finished) return () => insert('/', 'type');
    // the / by the letters writes a fraction; the one on the number pad is the ÷ key
    if (ch === '/' && e.code !== 'NumpadDivide') return run(() => editor.slash(), keyButton(undefined, 'frac'));
    const ops = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^' };
    if (ops[ch]) return run(() => insert(ops[ch], 'op'), keyButton(ops[ch]));
    if (ch === '=') {
      return /[A-Za-zα-ωΑ-Ω]/.test(editor.text) && !editor.finished ? () => insert('=', 'op') : run(equals, keyButton(undefined, 'equals'));
    }
    if (ch === '%' || ch === '!') return run(() => insert(ch, 'post'), keyButton(ch));
    if (ch === ' ') return () => editor.space();
    if (ch === '>') return () => insert('→', 'op');
    return () => insert(ch, /[A-Za-zα-ωΑ-Ω]/.test(ch) ? 'type' : 'value');
  }
  /* The calculator reads the keyboard as a US English one, whatever layout Windows has on:
     on the Hebrew layout the bracket keys are mirrored and letters come out in Hebrew, which
     broke brackets and names. The physical key (e.code) decides; the number pad keeps its own. */
  const US_KEYS = {
    Digit1: '1!', Digit2: '2@', Digit3: '3#', Digit4: '4$', Digit5: '5%', Digit6: '6^', Digit7: '7&', Digit8: '8*', Digit9: '9(', Digit0: '0)',
    Minus: '-_', Equal: '=+', BracketLeft: '[{', BracketRight: ']}', Backslash: '\\|', Semicolon: ';:', Quote: '\'"',
    Comma: ',<', Period: '.>', Slash: '/?', Backquote: '`~', IntlBackslash: '\\|'
  };
  function usKey(e) {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return e.key;
    if (e.code === 'NumpadDecimal') return '.';
    if (/^Key[A-Z]$/.test(e.code)) {
      const upper = e.shiftKey !== (e.getModifierState && e.getModifierState('CapsLock'));
      return upper ? e.code[3] : e.code[3].toLowerCase();
    }
    const pair = US_KEYS[e.code];
    return pair ? pair[e.shiftKey ? 1 : 0] : e.key;
  }
  function keyStep(key) {
    if (/^\d$|^\.$/.test(key)) return ['הקלדת מספר', 'digit'];
    if (key === 'Enter' || key === '=') return ['חישוב', null];
    if (key === 'Backspace') return ['מחיקת תו', 'back'];
    if (key === 'Escape') return ['איפוס', null];
    if (key === 'Delete') return ['ניקוי (CE/C)', null];
    if (key === 'ArrowUp' || key === 'ArrowDown') return ['שליפה מההיסטוריה', 'recall'];
    return [`הקלדה: ${key}`, 'type'];
  }
  function recallHistory(step) {
    const items = editor.history.filter(h => h.expr);
    if (!items.length) return;
    ui.historyIndex = Math.max(-1, Math.min(items.length - 1, ui.historyIndex + step));
    ui.onLine = null;
    if (ui.historyIndex < 0) { editor.clearAll(); return; }
    recall(items[ui.historyIndex]);
  }
  /* A calculation brought back, from the history or the notebook: a formula comes back with
     its letters and the values it had, ready to be changed. */
  function recall(h) {
    const i = h.form ? FORMULAS.findIndex(f => f.name === h.form.name) : -1;
    editor.clearAll(); ui.onLine = null;
    ui.local = {}; ui.born.clear(); ui.done = null;
    if (i >= 0) {
      ui.forms[i] = { target: h.form.target, values: { ...h.form.values },
        off: Object.fromEntries(lettersOf(FORMULAS[i]).map(n => [n, true])) };     // exactly the values it had
      const text = showLine(FORMULAS[i], h.form.line);
      ui.onLine = { i, line: h.form.line, text };
      editor.setText(text);
    } else if (h.letters) {
      for (const [name, v] of h.given || []) try { ui.born.delete(name); giveLetter(name, v); } catch { /* keep what there is */ }
      ui.unknown = h.name || null;
      editor.setText(h.letters);
    } else editor.setText(M.balance(h.expr ?? h.src));
  }
  /* Esc takes back one thing, always the nearest: first what is being typed where the caret
     is (the book's search, the calculation), and only when there is nothing left to clear
     there, the thing that is open around it. Returns false when the calculation is to be
     cleared (by the clear key, as before). */
  function escapeFrom(t) {
    if (t.id === 'f-query' && t.value) {
      t.value = ''; ui.formulaQuery = ''; term.sel = 0;
      renderFormulas();
      return true;
    }
    if (ui.book && formulaBook.contains(t)) { termBack(); return true; }
    if (t.id === 'sto-in') { ui.sto = false; t.blur(); render(); focusExpr(); return true; }
    if (sheetEl.contains(t)) {
      // Esc takes back what was typed, never the variable that is kept
      const name = t.dataset.cell;
      if (sheet && !sheet.form && engine.vars.has(name) && !ui.born.has(name)) {
        const typed = name in ui.local;
        delete ui.local[name];
        if (typed) { t.value = varText(name); t.select(); render(); return true; }
      }
      const same = sheet && (sheet.form ? linkOf(sheet.i, name)?.linked : engine.vars.has(name) && !ui.born.has(name));
      if (t.value && !same) { t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); } else { t.blur(); focusExpr(); }
      return true;
    }
    if (ui.panel && panel.contains(t)) { closePanel(); return true; }
    if (editor.text || editor.error) return false;
    if (ui.panel) { closePanel(); return true; }
    if (ui.book) { setBook(false); return true; }
    return false;
  }
  document.addEventListener('keydown', e => {
    if (notebook.handleKey(e)) return;
    const t = e.target;
    if (t.isContentEditable) return;
    if (e.key === 'Escape' && escapeFrom(t)) { e.preventDefault(); return; }
    if ((t === tapeButton || formulaBook.contains(t) || t.dataset?.cmd === 'formulas') && (t.tagName === 'BUTTON' || t.type === 'radio') && ['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (t.classList && t.classList.contains('screen-field')) {
      if (e.key === 'Enter') { e.preventDefault(); nextField(t); return; }
      // the fields take English too: an expression or a name, never Hebrew
      const ch = usKey(e);
      if (ch.length === 1 && ch !== e.key && !t.readOnly) {
        e.preventDefault();
        t.setRangeText(ch, t.selectionStart, t.selectionEnd, 'end');
        t.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t !== exprInput) return;
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if ((k === 'z' || e.code === 'KeyZ') && !e.altKey) { e.preventDefault(); syncCaret(); if (e.shiftKey) redo(); else undo(); render(); focusExpr(); return; }
      if ((k === 'y' || e.code === 'KeyY') && !e.altKey) { e.preventDefault(); syncCaret(); redo(); render(); focusExpr(); return; }
      if (e.key === '/' || e.code === 'Slash') { e.preventDefault(); syncCaret(); editor.track('שבר', () => editor.fraction()); render(); focusExpr(); return; }
      if ((k === 'c' || e.code === 'KeyC') && !e.altKey && !(t === exprInput && exprInput.selectionStart !== exprInput.selectionEnd)) { e.preventDefault(); copyResult(); }
      return;
    }
    if (e.altKey) return;
    // Inside fractions the arrows step over the hidden brackets, and up and down move between
    // numerator and denominator; elsewhere the field moves the caret itself.
    if (t === exprInput && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault(); syncCaret();
      const from = editor.selStart;
      if (e.key === 'Home') editor.setCaret(0); else if (e.key === 'End') editor.setCaret(editor.text.length);
      else editor.moveCaret(e.key === 'ArrowLeft' ? -1 : 1);
      if (e.shiftKey) editor.select(from, editor.selEnd);
      editor.finished = false;
      render(); focusExpr(); return;
    }
    if (e.key === 'Tab' && t === exprInput) {        // to the next part of what is being written, then to the letters
      if (!e.shiftKey && editor.stepOut()) { e.preventDefault(); render(); focusExpr(); return; }
      const first = sheet && sheetEl.querySelector('[data-cell]:not([readonly])');
      if (first) { e.preventDefault(); focusCell(first.dataset.cell); }
      return;
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) {
      syncCaret();
      if (editor.text && !editor.finished && moveByLine(e.key === 'ArrowDown' ? 1 : -1)) { e.preventDefault(); render(); focusExpr(); return; }
      if (e.key === 'ArrowDown' && sheet && ui.historyIndex < 0) { e.preventDefault(); focusCell(sheet.letters.find(l => l.name !== sheet.target)?.name); return; }
    }
    const action = keyAction(e, t);
    if (!action) return;
    e.preventDefault();
    syncCaret();
    const step = keyStep(usKey(e));
    editor.track(step[0], action, step[1]);
    save();
    render();
    focusExpr();
  });
  /* Pasted or IME text: use the calculator's own operator signs. */
  const normalize = s => U.tidy(s, t => t.replace(/\*/g, '×').replace(/\/(?!d[A-Za-z])/g, '÷').replace(/-/g, '−').replace(/ *([+−×÷=^(),]) */g, '$1'), n => engine.isKnownName(n) || !!engine.splitName(n));
  exprInput.addEventListener('input', e => {
    const raw = exprInput.value, caret = exprInput.selectionStart;
    const value = normalize(raw);
    if (value !== raw) { exprInput.value = value; exprInput.setSelectionRange(caret, caret); }
    editor.track('הקלדה', () => {
      // Text put in after a result begins a new calculation, or goes on from the result, as typing does.
      if (editor.finished && raw.length > editor.text.length && raw.startsWith(editor.text) && caret === raw.length) {
        const added = normalize(raw.slice(editor.text.length)), on = /^[+−×÷^]/.test(added) && editor.result ? editor.result.text : '';
        editor.clearAll();
        editor.setText(M.stack(M.balance(on + added)));
        return;
      }
      editor.setText(M.balance(value), exprInput.selectionStart, exprInput.selectionEnd);
      editor.setCaret(editor.snapCaret(editor.selEnd));
      // what is pasted flat is drawn like the rest: its divisions become fractions, its brackets go where they say nothing
      if (e.inputType === 'insertFromPaste') { editor.setText(M.stack(M.balance(value))); editor.setCaret(editor.text.length); }
    }, 'type');
    render();
  });
  document.addEventListener('selectionchange', () => {
    if (document.activeElement !== exprInput) return;
    const { selectionStart: a, selectionEnd: b } = exprInput;
    if (exprInput.value !== editor.text || (a === Math.min(editor.selStart, editor.selEnd) && b === Math.max(editor.selStart, editor.selEnd))) return;
    if (a === b) editor.setCaret(editor.snapCaret(a, a < editor.selEnd ? -1 : 1)); else editor.setCaret(a, b);
    renderHint();
    renderNatural();
  });
  function copyResult() {
    if (editor.error) return;
    const { value, unit } = editor.amount(), text = formatQuantity(value, unit, editor.decimals, editor.notation).replace('ᴇ', 'E');
    if (window.desktop) window.desktop.copyResult(text);
    else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    flash(`הועתק: ${text}`);
  }

  /* ---------- switches ---------- */
  function renderSwitch(el, value) {
    const values = el.dataset.values.split(',');
    const idx = Math.max(0, values.indexOf(String(value)));
    el.querySelector('.switch-knob').style.left = `calc(${idx / (values.length - 1)} * (100% - 15px))`;
    el.querySelectorAll('.switch-labels span').forEach((s, i) => s.classList.toggle('on', i === idx));
  }
  function bindSwitch(el, get, set) {
    const values = el.dataset.values.split(',');
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => {
      const slot = el.querySelector('.switch-slot').getBoundingClientRect();
      const cur = values.indexOf(String(get()));
      let idx = Math.round((e.clientX - slot.left) / slot.width * (values.length - 1));
      idx = Math.max(0, Math.min(values.length - 1, idx));
      if (idx === cur) idx = (cur + 1) % values.length;
      set(values[idx]);
      switched();
    });
  }
  function switched() {
    save();
    render();
    if (ui.panel) renderPanel();
    if (ui.book && ui.formula !== null) computeFormula(ui.formula);
  }
  const setAngle = v => { engine.angle = v; };
  bindSwitch($('angle-switch'), () => engine.angle, setAngle);
  bindSwitch($('fix-switch'), () => editor.decimals, v => { editor.decimals = v; });
  bindSwitch($('notation-switch'), () => editor.notation, v => { editor.notation = v; });
  bindSwitch($('note-switch'), () => (ui.notes ? 'on' : 'off'), v => setNotes(v === 'on'));
  function setSkin(skin) {
    ui.skin = SKINS.includes(skin) ? skin : 'ivory';
    document.body.dataset.skin = ui.skin;
  }

  /* ---------- desk layout: the units, where they stand and how they dock ----------
     The window is a clear sheet over the display. The desk is a rectangle drawn on it
     (frame), the units stand on the desk, and everything moves by transforms written
     once per frame: nothing native changes size while anything moves. */
  const sciModule = $('sci-module');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const PAD = { l: 40, r: 40, t: 30, b: 50 };   // desk margin around everything
  const PRINTER = 82;                            // the paper roll above the case: side units line up with the case top
  const PANEL_HEIGHT = 340;
  const UNITS = [
    { key: 'sci', el: sciModule, side: 'left' },
    { key: 'machine', el: machine },
    { key: 'notes', el: notebookEl, side: 'right' },
    { key: 'book', el: formulaBook, side: 'right' }
  ];
  // Space in front of a unit, box to box: one gutter everywhere.
  const GAP = { machine: 28, notes: 28, book: 28 };
  const unitOf = key => UNITS.find(u => u.key === key);
  const isOpen = key => key === 'machine' || (key === 'sci' ? ui.sci : key === 'notes' ? ui.notes : ui.book);
  const shown = u => !u.el.hidden;
  const deskEl = $('desk'), deskTex = $('desk-tex');
  const L = window.NoamLayout;
  /* Upright, the calculator is narrow with its keys in four columns, and the scientific unit
     stands below it, as wide as it is, rather than on its left.
     Square, once two units are open beside the calculator they stand in two rows: the
     scientific unit below the calculator, the notebook on its right, and the formula book
     in the corner that is left. What remains is filled, so the four edges are straight:
     the scientific unit and the book widen, the notebook and the book grow taller. The
     notebook keeps its width, so nothing written on it has to move. */
  const inRows = () => !!ui.square && !ui.tall && [ui.sci, ui.notes, ui.book].filter(Boolean).length > 1;
  const isBelow = key => ui.tall ? key === 'sci' : inRows() && (key === 'sci' || (key === 'book' && ui.notes));
  let lower = new Set();       // the units standing below, kept for one that is on its way out
  const markLower = () => { lower = new Set(UNITS.map(u => u.key).filter(k => isOpen(k) ? isBelow(k) : lower.has(k))); };
  /* What a unit is given beyond its own size, in px of the layout: { w, h }. */
  const NONE = { w: 0, h: 0 }, added = {};
  function showAdded(key, a) {
    const was = added[key] || NONE;
    if (Math.abs(was.w - a.w) < .05 && Math.abs(was.h - a.h) < .05) return false;
    added[key] = { w: a.w, h: a.h };
    unitOf(key).el.style.setProperty?.('--add-w', a.w.toFixed(1) + 'px');
    unitOf(key).el.style.setProperty?.('--add-h', a.h.toFixed(1) + 'px');
    return true;
  }
  let panelTarget = 0, panelMotion = null, preferredScale = 1;
  /* How much wider than its own the display is: as wide as the numbers on it need, never
     narrower than the person stretched it. extraNow is where it is going, extraShown what
     is drawn this frame while it gets there. */
  let extraNow = 0, extraShown = 0;
  function showExtra(px) {
    extraShown = px;
    for (const el of [machine, sciModule]) el.style.setProperty?.('--extra', Math.max(0, px).toFixed(1) + 'px');
  }
  function setExtra(px, now = false) {
    px = Math.max(0, Math.round(px));
    if (px === extraNow && px === extraShown) return;
    extraNow = px;
    if (!frame || now) { showExtra(px); if (frame) settle(); return; }
    if (px !== extraShown) startMotion({ curve: ease.settle, duration: 420 });
  }
  let frame = null;            // the desk on the sheet: { x, y, w, h, s }
  let homeY = null;            // the height the person left the desk at; pushed off it, it comes back
  let tex = { x: 0, y: 0 };    // where the grain of the desk is anchored on the sheet
  let texTile = 768;
  let sheetSize = null;         // just moved to another display: its size, until the page has caught up
  const area = () => sheetSize || { w: window.innerWidth, h: window.innerHeight };
  const mod = (a, n) => ((a % n) + n) % n;

  function layout() {
    const machineH = machine.offsetHeight - (panel.hidden ? 0 : panel.offsetHeight) + panelTarget;
    const pos = {}, add = {};
    for (const u of UNITS) if (u.key !== 'machine' && isOpen(u.key)) add[u.key] = { ...NONE };
    if (inRows()) return rows(machineH, pos, add);
    const width = u => u.el.offsetWidth - (added[u.key]?.w || 0), height = u => u.el.offsetHeight - (added[u.key]?.h || 0);
    let x = PAD.l, first = true, bottom = PAD.t + machineH;
    for (const u of UNITS) {
      if (!isOpen(u.key) || isBelow(u.key)) continue;
      if (!first) x += GAP[u.key] ?? 28;
      first = false;
      const y = u.key === 'machine' ? PAD.t : PAD.t + PRINTER;
      pos[u.key] = { x, y };
      x += width(u);
      if (u.key !== 'machine') bottom = Math.max(bottom, y + height(u));
    }
    if (ui.sci && isBelow('sci')) {
      pos.sci = { x: pos.machine.x, y: PAD.t + machineH + GAP.machine };
      bottom = Math.max(bottom, pos.sci.y + sciModule.offsetHeight);
    }
    return { pos, add, w: x + PAD.r, h: bottom + PAD.b };
  }
  // The square desk: two rows, their outer edges in line.
  function rows(machineH, pos, add) {
    const own = key => unitOf(key).el.offsetWidth - (added[key]?.w || 0);
    const gap = GAP.machine, w1 = machine.offsetWidth, side = machineH - panelTarget - PRINTER;
    const right = PAD.l + w1 + gap, low = PAD.t + machineH + gap;
    const tallSide = panelTarget + gap + side;    // from the top of the case to the foot of the lower row
    pos.machine = { x: PAD.l, y: PAD.t };
    let w = w1;
    if (ui.notes) {
      pos.notes = { x: right, y: PAD.t + PRINTER };
      add.notes.h = ui.book ? panelTarget : tallSide;
      w = w1 + gap + own('notes');
    } else {
      pos.book = { x: right, y: PAD.t + PRINTER };
      add.book.h = tallSide;
      w = w1 + gap + own('book');
    }
    if (ui.sci) pos.sci = { x: PAD.l, y: low };
    if (ui.notes && ui.book) {
      const before = ui.sci ? own('sci') + gap : 0;
      pos.book = { x: PAD.l + before, y: low };
      add.book.w = Math.max(0, w - before - own('book'));
      w = Math.max(w, before + own('book'));
    } else add.sci.w = Math.max(0, w1 - own('sci'));
    return { pos, add, w: PAD.l + w + PAD.r, h: low + side + PAD.b };
  }
  // Side units stand exactly as tall as the case, so their tops and bottoms share its lines.
  function sizeSideUnits() {
    const h = machine.offsetHeight - (panel.hidden ? 0 : panel.offsetHeight) - PRINTER;
    if (h > 200) stage.style.setProperty('--side-h', h + 'px');
    // The solar window on the scientific unit is exactly as tall as the display.
    const d = machine.querySelector('.window').offsetHeight - (panel.hidden ? 0 : panel.offsetHeight);
    if (d > 60) stage.style.setProperty('--display-h', d + 'px');
  }
  // Where each unit stands on a desk planned for this layout, measured from the desk's corner.
  function targetsFor(lay, s) {
    const out = {};
    for (const [key, p] of Object.entries(lay.pos)) out[key] = { x: p.x * s, y: p.y * s, s, a: 0, o: 1 };
    return out;
  }
  const planFor = (lay, keep, pin = null) => L.planFrame({ frame, area: area(), layout: { width: lay.w, height: lay.h }, keep, preferredScale, home: homeY == null ? null : { y: homeY }, pin });

  /* Drawing: every unit is placed by one transform, written once per frame. */
  const poses = new Map();   // key → { x, y, s, a, o }: where the unit stands on the desk, before any shake
  const shakes = [];         // short damped wobbles after an impact
  function shakeOf(key, now) {
    let dx = 0, dy = 0, da = 0, sq = 0;
    for (const k of shakes) {
      if (k.key !== key) continue;
      const t = (now - k.t0) / 1000;
      if (t < 0) continue;
      const v = Math.exp(-t / k.decay) * Math.sin(t * Math.PI * 2 / k.period);
      dx += k.dir * k.amp * v; dy -= Math.abs(v) * k.lift; da += k.dir * k.rot * v;
      // squash: the body gives along the line of the blow, then springs back
      sq += (k.squash || 0) * Math.exp(-t / (k.decay * .6)) * Math.cos(t * Math.PI * 2 / (k.period * .7));
    }
    return { dx, dy, da, sq };
  }
  function paint(now = performance.now()) {
    for (let i = shakes.length - 1; i >= 0; i--) if (now - shakes[i].t0 > shakes[i].decay * 6000) shakes.splice(i, 1);
    if (!frame) return shakes.length > 0;
    deskEl.style.transform = `translate3d(${frame.x.toFixed(2)}px,${frame.y.toFixed(2)}px,0)`;
    deskEl.style.width = frame.w.toFixed(2) + 'px';
    deskEl.style.height = frame.h.toFixed(2) + 'px';
    deskTex.style.transform = `translate3d(${(mod(tex.x - frame.x, texTile) - texTile).toFixed(2)}px,${(mod(tex.y - frame.y, texTile) - texTile).toFixed(2)}px,0)`;
    for (const u of UNITS) {
      const p = poses.get(u.key);
      if (!p || !shown(u)) continue;
      const { dx, dy, da, sq } = shakeOf(u.key, now), a = p.a + da;
      let t = `translate3d(${(frame.x + p.x + dx).toFixed(2)}px,${(frame.y + p.y + dy).toFixed(2)}px,0) scale(${p.s.toFixed(4)})`;
      // Tilt about the middle of the unit's foot, as a box sliding on a desk would.
      if (Math.abs(a) > .001 || Math.abs(sq) > .0005) {
        const cx = u.el.offsetWidth / 2, cy = u.el.offsetHeight;
        t += ` translate(${cx}px,${cy}px) rotate(${a.toFixed(3)}deg) scale(${(1 - sq).toFixed(4)},${(1 + sq * .6).toFixed(4)}) translate(${-cx}px,${-cy}px)`;
      }
      u.el.style.transform = t;
      const o = p.o ?? 1;
      u.el.style.opacity = o >= .999 ? '' : Math.max(0, o).toFixed(3);
    }
    return shakes.length > 0;
  }
  // Without a motion running: stand where the desk's size puts everything.
  function settle() {
    if (!frame) return;
    markLower();
    const lay = layout();
    let grew = false;
    for (const key of Object.keys(lay.add)) if (showAdded(key, lay.add[key])) grew = true;
    if (grew && notebook.isOpen()) notebook.resize();
    frame = planFor(lay, 'left');
    const target = targetsFor(lay, frame.s);
    for (const u of UNITS) if (target[u.key]) poses.set(u.key, target[u.key]);
    paint();
    renderDigits(editor.readout());
  }
  // Start-up: the desk where it was left, or a little above the middle of the display.
  function placeDesk() {
    sizeSideUnits();
    const lay = layout(), at = ui.deskAt;
    frame = L.planFrame({ frame: at ? { x: at.x, y: at.y, w: 0, h: 0 } : null, area: area(),
      layout: { width: lay.w, height: lay.h }, keep: 'left', preferredScale });
    tex = ui.texAt || { x: frame.x, y: frame.y };
    homeY = at ? at.y : frame.y;
    if (!motion) settle();
  }

  /* ---------- docking ----------
     A unit opening slides in from its own side, onto a desk that keeps its size,
     strikes whatever stands nearest (the calculator or the open notebook) and then
     shoves it aside: the desk grows on the far side as it is pushed, everything
     makes room for itself, and the struck units run on a little past their place
     and spring back. Closing, the unit is pulled off the way it came and the desk
     shrinks after it. A change in mid-flight starts from wherever everything is. */
  let motion = null, rafId = 0;
  // A damped spring set off with velocity v0, as a curve over [0, 1] that ends exactly at 1.
  function spring(zeta, omega, v0) {
    const wd = omega * Math.sqrt(1 - zeta * zeta), A = (zeta * omega - v0) / wd;
    const x = t => 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + A * Math.sin(wd * t));
    const end = x(1);
    return k => k <= 0 ? 0 : k >= 1 ? 1 : x(k) + (1 - end) * k * k * k;
  }
  const ease = {
    shove: k => k * (.35 + .65 * k),                 // gathers speed until it hits
    push: spring(.7, 7.5, 4.5),                      // struck hard: fastest at the blow, runs on 6% and springs back
    settle: spring(.74, 9.5, 0),                     // the desk drawing in after a unit is taken off
    pull: k => k * k * k,                            // pulled off, faster and faster
    swing: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
  };
  const PUSH_V0 = 4.5;
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpPose = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t), a: lerp(a.a || 0, b.a || 0, t), o: lerp(a.o ?? 1, b.o ?? 1, t) });
  const lerpRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t), s: lerp(a.s, b.s, t) });
  const clamp01 = v => Math.min(1, Math.max(0, v));
  // The open unit a side unit leans against: towards the calculator.
  function innerNeighbour(key) {
    const order = UNITS.map(u => u.key), i = order.indexOf(key);
    if (lower.has(key)) return 'machine';
    const side = unitOf(key).side;
    for (let j = side === 'left' ? i + 1 : i - 1; j >= 0 && j < order.length; j += side === 'left' ? 1 : -1) {
      if (isOpen(order[j]) && !isBelow(order[j])) return order[j];
    }
    return 'machine';
  }

  function startMotion(change = {}) {
    const now = performance.now();
    if (!frame) placeDesk();
    // Everything is measured at the display's new width; it is drawn growing towards it.
    const exFrom = extraShown;
    if (exFrom !== extraNow) showExtra(extraNow);
    sizeSideUnits();
    markLower();
    const lay = layout();
    const changing = change.key ? unitOf(change.key) : null;
    const opening = !!(changing && change.opening);
    const start = {};
    for (const u of UNITS) if (shown(u) && poses.has(u.key)) start[u.key] = { ...poses.get(u.key) };
    // Closing, the calculator (and so everything still beside it) keeps its place on the
    // screen and the desk draws in around it: nothing runs off from under the pointer.
    let pin = null;
    if (changing && !opening && frame && start.machine) {
      const half = machine.offsetWidth / 2;
      pin = { lx: lay.pos.machine.x + half, sx: frame.x + start.machine.x + half * start.machine.s };
    } else if (!changing && exFrom !== extraNow && frame && start.machine) {
      // The display grows (or draws in) on both sides of the calculator's middle, which stays put.
      const half = machine.offsetWidth / 2, halfFrom = half - (extraNow - exFrom) / 2;
      pin = { lx: lay.pos.machine.x + half, sx: frame.x + start.machine.x + halfFrom * start.machine.s };
    }
    const to = planFor(lay, changing && !isBelow(changing.key) ? changing.side : 'left', pin);
    const target = targetsFor(lay, to.s);
    if (!start.machine) start.machine = target.machine;

    const m = { t0: now, from: { ...frame }, to, target, start, phase: 'push', enter: null, leaving: [], done: change.done };
    if (exFrom !== extraNow) { m.extra = { from: exFrom, to: extraNow }; showExtra(exFrom); }
    // A unit already standing there grows or draws in with the motion; one coming in has its size.
    m.adds = [];
    for (const [key, a] of Object.entries(lay.add)) {
      if (start[key]) m.adds.push({ key, from: added[key] || NONE, to: a }); else showAdded(key, a);
    }

    // Opening: first the slide that ends against the neighbour, then the push.
    if (opening) {
      const nb = innerNeighbour(changing.key), base = start[nb] || target[nb], s0 = base.s;
      const touch = { x: base.x + (lay.pos[changing.key].x - lay.pos[nb].x) * s0, y: base.y + (lay.pos[changing.key].y - lay.pos[nb].y) * s0, s: s0, a: 0, o: 1 };
      const below = isBelow(changing.key), axis = below ? 'y' : 'x';
      const dir = !below && changing.side === 'left' ? -1 : 1;
      let from = start[changing.key], fresh = false;
      if (!from) {
        // Off the desk on its own side, coming in out of nowhere.
        fresh = true;
        const width = changing.el.offsetWidth * s0;
        const edge = dir > 0 ? Math.max(frame.w, touch.x) : Math.min(0, touch.x + width) - width;
        from = below ? { x: touch.x, y: Math.max(frame.h, touch.y) + 60, s: s0, a: 0, o: 0 }
          : { x: edge + dir * (60 + width * .22), y: touch.y - 6 * s0, s: s0, a: dir * 3, o: 0 };
      }
      m.start[changing.key] = touch;
      if ((from[axis] - touch[axis]) * dir > 12) {
        m.enter = { key: changing.key, from, touch, dir, axis, fresh, dist: Math.abs(from[axis] - touch[axis]) };
        m.phase = 'slide';
      }
      changing.el.inert = true;
    }
    // Everything shown but no longer open leaves, riding along with its neighbour.
    for (const u of UNITS) {
      if (u.key === 'machine' || !shown(u) || isOpen(u.key) || !m.start[u.key]) continue;
      const dir = u.side === 'left' ? -1 : 1, nb = innerNeighbour(u.key);
      u.el.inert = true;
      m.leaving.push({ key: u.key, dir, nb, from: m.start[u.key] });
    }
    // How long the push (or the pull) lasts: by how far things have to move.
    const moved = Math.max(1, ...Object.keys(target).map(k => m.start[k] ? Math.max(Math.abs(target[k].x - m.start[k].x), Math.abs(target[k].y - m.start[k].y)) : 0),
      Math.abs(to.w - frame.w), Math.abs(to.h - frame.h), Math.abs(to.x - frame.x));
    const closing = m.leaving.length && !opening;
    // The push is fastest at the blow (about 50px a frame at most) and spends the rest of its time settling.
    m.dur = change.duration || (closing ? Math.min(760, 440 + moved * .34) : Math.min(1200, Math.max(620, moved * 1.44)));
    m.curve = change.curve || (closing ? ease.settle : ease.push);
    // The unit arrives faster than the push it hands on: two masses share its momentum.
    if (m.enter) {
      const pushSpeed = PUSH_V0 * moved / m.dur;       // px per ms at the start of the push
      const arrival = Math.max(.9, pushSpeed * 1.2);
      m.enter.dur = Math.min(320, Math.max(150, 1.65 * m.enter.dist / arrival));
      // A run long enough to be at that speed when it strikes.
      if (m.enter.fresh && 1.65 * m.enter.dist / m.enter.dur < arrival) {
        const run = arrival * m.enter.dur / 1.65;
        m.enter.from[m.enter.axis] = m.enter.touch[m.enter.axis] + m.enter.dir * run; m.enter.dist = run;
      }
    }
    for (const l of m.leaving) {
      if (lower.has(l.key)) { l.out = Math.max(0, to.h + 60 - l.from.y); l.below = true; continue; }
      // Off past the edge of the desk it ends on.
      const nbEnd = target[l.nb] || m.start[l.nb], nbStart = m.start[l.nb] || nbEnd;
      const endX = l.from.x + (nbEnd.x - nbStart.x), width = unitOf(l.key).el.offsetWidth * l.from.s;
      l.out = l.dir > 0 ? Math.max(0, to.w + 60 + width * .2 - endX) : Math.min(0, -width - 60 - width * .2 - endX);
    }
    if (calm.matches) {
      motion = null;
      if (m.extra) showExtra(m.extra.to);
      frame = { ...to };
      finishMotion(m);
      return;
    }
    if (m.phase === 'push') m.tPush = now;
    motion = m;
    lastTick = performance.now();
    wake();
  }

  function wake() { if (!rafId) rafId = requestAnimationFrame(tick); }
  // A late frame (a unit drawn for the first time, a busy machine) does not make the motion
  // jump ahead: its clock waits for it, so every frame moves only as far as one frame should.
  let lastTick = 0;
  function tick(now) {
    rafId = 0;
    if (motion && lastTick && now - lastTick > 34) {
      const lag = now - lastTick - 16.7;
      motion.t0 += lag;
      if (motion.tPush != null) motion.tPush += lag;
    }
    lastTick = now;
    let busy = false;
    if (motion) busy = stepMotion(motion, now);
    if (paint(now)) busy = true;
    if (busy) wake();
  }

  function stepMotion(m, now) {
    if (m.phase === 'slide') {
      const k = clamp01((now - m.t0) / m.enter.dur), e = ease.shove(k);
      const p = lerpPose(m.enter.from, m.enter.touch, e);
      p.a = m.enter.from.a * (1 - e);
      p.o = m.enter.fresh ? Math.min(1, k * 3.2) : m.enter.from.o ?? 1;
      poses.set(m.enter.key, p);
      for (const [key, q] of Object.entries(m.start)) if (key !== m.enter.key) poses.set(key, q);
      if (k < 1) return true;
      impact(m.enter.axis === 'y' ? 0 : m.enter.dir, m.enter.key, now);
      m.phase = 'push';
      // The push began the moment the unit touched, not at this frame: no standstill at the blow.
      m.tPush = m.t0 + m.enter.dur;
    }
    const k = clamp01((now - m.tPush) / m.dur), e = m.curve(k);
    frame = lerpRect(m.from, m.to, e);
    if (m.extra) {
      showExtra(lerp(m.extra.from, m.extra.to, e));
      if (typeof fitDigits === 'function') { fitDigits(); fitMath(); }
    }
    for (const a of m.adds) showAdded(a.key, { w: Math.max(0, lerp(a.from.w, a.to.w, e)), h: Math.max(0, lerp(a.from.h, a.to.h, e)) });
    for (const [key, to] of Object.entries(m.target)) poses.set(key, lerpPose(m.start[key] || to, to, e));
    for (const l of m.leaving) {
      const nbStart = m.start[l.nb], nbNow = poses.get(l.nb) || nbStart;
      const tug = Math.sin(Math.min(1, k / .2) * Math.PI) * 7 * (1 - k);
      const out = ease.pull(Math.min(1, k * 1.25));
      if (l.below) {
        poses.set(l.key, { x: l.from.x + (nbNow.x - nbStart.x), y: l.from.y + (nbNow.y - nbStart.y) + l.out * out - tug, s: l.from.s, a: 0, o: 1 - clamp01((out - .35) / .65) });
        continue;
      }
      poses.set(l.key, { x: l.from.x + (nbNow.x - nbStart.x) + l.out * out - l.dir * tug, y: l.from.y + (nbNow.y - nbStart.y) - 5 * out,
        s: l.from.s, a: l.dir * 3 * out, o: 1 - clamp01((out - .35) / .65) });
    }
    if (k < 1) return true;
    motion = null;
    finishMotion(m);
    return shakes.length > 0;
  }

  function finishMotion(m) {
    for (const u of UNITS) {
      if (u.key === 'machine') continue;
      if (!isOpen(u.key) && shown(u)) {
        if (u.key === 'notes') notebook.setOpen(false); else u.el.hidden = true;
        poses.delete(u.key);
        u.el.style.opacity = '';
      }
      u.el.inert = !isOpen(u.key);
    }
    settle();
    m.done?.();
    if (notebook.isOpen()) notebook.resize();
  }

  /* The blow: the units struck give way and wobble, every key rattles in its
     socket, the display flickers, the paper tape swings, and it is heard. */
  function impact(dir, source, now) {
    const push = -dir;
    for (const u of UNITS) {
      if (!shown(u) || !poses.has(u.key)) continue;
      if (u.key === source) shakes.push({ key: u.key, t0: now, dir: dir, amp: 3, lift: 0, rot: .35, decay: .07, period: .16, squash: .018 });
      else shakes.push({ key: u.key, t0: now, dir: push, amp: u.key === 'machine' ? 6 : 4, lift: 2, rot: u.key === 'machine' ? .6 : .4, decay: .1, period: .19, squash: .012 });
    }
    for (const key of document.querySelectorAll('.stage .key')) {
      if (unitOf(source).el.contains(key)) continue;
      const lift = 1.2 + Math.random() * 2.6;
      key.animate([
        { translate: '0 0' }, { translate: `${(push * .8).toFixed(1)}px ${-lift.toFixed(1)}px`, offset: .3 }, { translate: '0 .6px', offset: .6 }, { translate: '0 0' }
      ], { duration: 240 + Math.random() * 160, delay: Math.random() * 60, easing: 'ease-out', composite: 'add' });
    }
    screen.animate([
      { filter: 'none' }, { filter: 'brightness(1.6)', offset: .08 }, { filter: 'brightness(.55)', offset: .22 },
      { filter: 'brightness(1.2)', offset: .4 }, { filter: 'brightness(.88)', offset: .6 }, { filter: 'none' }
    ], { duration: 420 });
    tapeButton.animate([
      { rotate: '0deg' }, { rotate: `${push * 7}deg`, offset: .2 }, { rotate: `${-push * 4}deg`, offset: .45 },
      { rotate: `${push * 1.8}deg`, offset: .7 }, { rotate: '0deg' }
    ], { duration: 1000, easing: 'ease-in-out', composite: 'add' });
  }

  /* ---------- sound: the keys, and nothing else ---------- */
  const sound = (() => {
    let ctx = null, out = null, noiseBuf = null;
    function ac() {
      if (!ui.sound || typeof AudioContext !== 'function') return null;
      if (!ctx) {
        try { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = .55; out.connect(ctx.destination); } catch { ctx = null; return null; }
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    function noise(c) {
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return noiseBuf;
    }
    function burst(c, t, { dur, freq, q = 1, gain, type = 'bandpass', attack = .002 }) {
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = noise(c); f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(out);
      src.start(t, Math.random() * .5); src.stop(t + dur + .03);
    }
    return {
      // Opens the audio device ahead of time, so the first sound costs no frame.
      warm() { ac(); },
      // a keycap bottoming out: a short bright tick and its body
      key() {
        const c = ac(); if (!c) return;
        const t = c.currentTime, v = .85 + Math.random() * .3;
        burst(c, t, { dur: .028, freq: 3300 * v, q: 2.5, gain: .16 });
        burst(c, t + .004, { dur: .06, freq: 1100 * v, q: 3, gain: .07 });
      }
    };
  })();

  window.addEventListener('resize', () => {
    sheetSize = null;
    if (!frame) return;
    // The sheet changed (another display, another scale): keep the desk on it.
    frame = L.containFrame(frame, area());
    if (!motion) settle();
    if (notebook.isOpen()) notebook.resize();
  });

  function setSci(on) {
    if (ui.sci === on) return;
    ui.sci = on;
    save();
    stage.classList.toggle('sci', on);
    if (on) sciModule.hidden = false;
    startMotion({ key: 'sci', opening: on });
  }

  /* Flat, square or upright. The width the person stretched the display to is kept for upright apart. */
  const widthKey = () => ui.tall ? 'tallW' : 'displayW';
  const SHAPES = ['flat', 'square', 'tall'];
  const shapeNow = () => ui.tall ? 'tall' : ui.square ? 'square' : 'flat';
  function showShape() {
    stage.classList.toggle('tall', ui.tall);
    for (const b of $('shapes').children) b.setAttribute('aria-pressed', String(b.dataset.shape === shapeNow()));
  }
  function setShape(shape) {
    if (shapeNow() === shape || motion) return;
    const key = widthKey();
    ui.tall = shape === 'tall';
    ui.square = shape === 'square';
    showShape();
    if (widthKey() !== key) { extraNow = ui[widthKey()]; showExtra(extraNow); }
    save();
    startMotion({ curve: ease.settle, duration: 420 });
    render();
  }

  function setNotes(on) {
    if (ui.notes === on) return;
    ui.notes = on;
    stage.classList.toggle('notes', on);
    save();
    renderSwitch($('note-switch'), on ? 'on' : 'off');
    if (on && !notebook.isOpen()) notebook.setOpen(true);
    startMotion({ key: 'notes', opening: on });
  }

  /* ---------- the desk itself: picked up and moved, made bigger or smaller ---------- */
  const desktop = window.desktop;
  let passing = false;
  // Over the clear sheet, clicks fall through to what is behind it.
  function setPassing(through) {
    if (!desktop?.passThrough || through === passing) return;
    passing = through;
    desktop.passThrough(through);
  }
  const onSheet = t => !t || t === document.documentElement || t === document.body || t.id === 'viewport' || t.id === 'stage';
  document.addEventListener('pointermove', e => { if (!deskDrag && e.buttons === 0) setPassing(onSheet(e.target)); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { if (!deskDrag) setPassing(false); });

  let deskDrag = null;
  deskEl.addEventListener('pointerdown', e => {
    if (e.button !== 0 || motion || e.target.closest('button, input, .desk-tools, .looks')) return;
    e.preventDefault();
    deskEl.setPointerCapture(e.pointerId);
    deskDrag = { id: e.pointerId, kind: 'move', sx: e.screenX, sy: e.screenY, f0: { ...frame }, t0: { ...tex },
      // where on the desk it is held, as a part of its size, and the sheet it is on
      gx: (e.clientX - frame.x) / frame.w, gy: (e.clientY - frame.y) / frame.h, sheet: desktop?.sheetBounds?.() || null, hopping: false };
    deskEl.classList.add('dragging');
  });
  $('desk-grip').addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    $('desk-grip').setPointerCapture(e.pointerId);
    homeY = frame.y;
    deskDrag = { id: e.pointerId, kind: 'scale', x0: e.clientX, y0: e.clientY, f0: { ...frame }, s0: preferredScale, lay: layout() };
  });
  // Follows the pointer; on screen coordinates, which hold when the sheet itself moves.
  function carryDesk(d) {
    frame = L.containFrame({ ...frame, x: d.f0.x + d.at.x - d.sx, y: d.f0.y + d.at.y - d.sy }, area());
    // the grain travels with the desk
    tex = { x: d.t0.x + (frame.x - d.f0.x), y: d.t0.y + (frame.y - d.f0.y) };
    paint();
  }
  function dragMove(e) {
    if (!deskDrag || e.pointerId !== deskDrag.id || motion) return;
    const d = deskDrag;
    if (d.kind === 'move') {
      d.at = { x: e.screenX, y: e.screenY };
      if (d.hopping) return;
      // A little past the edge, so that a pointer resting on it does not send the desk to and fro.
      if (L.pastEdge(d.at, d.sheet, 24) && hopDisplay(d)) return;
      carryDesk(d);
    } else {
      // Drag the corner: the desk keeps its top left and everything on it scales.
      const lay = d.lay, w = Math.max(lay.w * .45, d.f0.w + e.clientX - d.x0);
      preferredScale = Math.max(.45, Math.min(1, d.s0 * w / d.f0.w));
      settle();
    }
  }
  function dragEnd(e) {
    if (!deskDrag || e.pointerId !== deskDrag.id) return;
    const d = deskDrag;
    deskDrag = null;
    deskEl.classList.remove('dragging');
    if (d.kind === 'move') {
      if (e.type === 'pointerup') d.at = { x: e.screenX, y: e.screenY };
      // Let go while the sheet is on its way: it is put down once it lands.
      if (d.hopping || (d.at && L.pastEdge(d.at, d.sheet, 0) && hopDisplay(d))) return;
    }
    putDown(d);
  }
  function putDown(d) {
    if (d.kind === 'move') { homeY = frame.y; rememberWhere(); }
    ui.deskAt = { x: Math.round(frame.x), y: Math.round(homeY ?? frame.y) };
    ui.texAt = { x: Math.round(tex.x), y: Math.round(tex.y) };
    ui.scale = preferredScale;
    save();
  }
  for (const el of [deskEl, $('desk-grip')]) {
    el.addEventListener('pointermove', dragMove);
    el.addEventListener('pointerup', dragEnd);
    el.addEventListener('pointercancel', dragEnd);
  }
  // The button came up where the page could not hear it: put the desk down all the same.
  document.addEventListener('pointermove', e => { if (deskDrag && e.buttons === 0) dragEnd(e); }, { passive: true });
  function rememberWhere() {
    const sheet = desktop?.sheetBounds?.();
    if (sheet && frame) desktop.rememberDisplay({ x: sheet.x + frame.x + frame.w / 2, y: sheet.y + frame.y + frame.h / 2 });
  }
  // Carried beyond the edge of this display: the sheet moves to the next one, and the desk
  // comes up there under the pointer, still held. Faded out while the window moves.
  // False when there is no other display that way.
  const twoFrames = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
  function hopDisplay(d) {
    const there = desktop?.displayAt?.(d.at);
    if (!there || (there.x === d.sheet.x && there.y === d.sheet.y)) return false;
    d.hopping = true;
    const viewport = $('viewport');
    viewport.style.transition = '';
    viewport.style.opacity = '0';
    twoFrames(() => {
      const next = desktop.moveToDisplay(d.at);
      if (next) { d.sheet = next; sheetSize = { w: next.width, h: next.height }; }
      twoFrames(() => {
        if (next) {
          homeY = null;
          settle();   // the size it has room for here
          d.sx = d.at.x; d.sy = d.at.y;
          d.f0 = { ...frame, x: d.at.x - next.x - d.gx * frame.w, y: d.at.y - next.y - d.gy * frame.h };
          d.t0 = { ...tex };
          carryDesk(d);
          homeY = frame.y;
        }
        d.hopping = false;
        if (deskDrag !== d) putDown(d);
        viewport.style.transition = 'opacity .14s ease';
        viewport.style.opacity = '';
      });
    });
    return true;
  }
  $('desk-min').addEventListener('click', () => desktop?.minimize?.());
  $('desk-close').addEventListener('click', () => (desktop?.close ? desktop.close() : window.close()));
  for (const id of ['desk-min', 'desk-close']) $(id).addEventListener('mousedown', e => e.preventDefault());

  /* ---------- the display grows with its numbers ----------
     A long number or calculation widens the calculator, a step at a time, until it fits
     at a comfortable size; when it is short again the calculator draws back in. The person
     can stretch the display wider by its right edge: it never draws in narrower than that.
     A double click on the edge hands the width back to the numbers. */
  const EXTRA_STEP = 40, EXTRA_MAX = 720, DIGIT_COMFORT = 56;
  let fitTimer = 0;
  function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(fitDisplay, 60); }
  function roomForExtra() {
    // As wide as the sheet allows at the desk's scale, without shrinking anything to fit.
    return Math.max(0, extraShown + (area().w - 24) / (frame ? frame.s : 1) - layout().w);
  }
  function fitDisplay() {
    if (!frame || stretchDrag) return;
    const own = digits.clientWidth - extraShown;
    if (own <= 0) return;
    const exprW = mathWidth + (exprLine.classList.contains('finished') ? 40 : 0) + 12;
    // Upright it stays narrow: the line scrolls, and only a number too long for small digits widens it.
    const need = ui.tall ? digitUnits * 28 * .75 : Math.max(exprW, digitUnits * DIGIT_COMFORT * .75);
    const auto = need > own ? Math.ceil((need - own) / EXTRA_STEP) * EXTRA_STEP : 0;
    setExtra(Math.min(Math.max(auto, ui[widthKey()]), EXTRA_MAX, roomForExtra()));
  }
  const stretchEl = $('case-stretch');
  let stretchDrag = null;
  stretchEl.addEventListener('pointerdown', e => {
    if (e.button !== 0 || motion) return;
    e.preventDefault(); e.stopPropagation();
    stretchEl.setPointerCapture(e.pointerId);
    stretchDrag = { id: e.pointerId, x0: e.clientX, e0: extraNow, max: Math.min(EXTRA_MAX, roomForExtra()) };
    deskEl.classList.add('stretching');
  });
  stretchEl.addEventListener('pointermove', e => {
    if (!stretchDrag || e.pointerId !== stretchDrag.id) return;
    const want = Math.max(0, Math.min(stretchDrag.max, stretchDrag.e0 + (e.clientX - stretchDrag.x0) / frame.s));
    setExtra(want, true);
  });
  const stretchEnd = e => {
    if (!stretchDrag || e.pointerId !== stretchDrag.id) return;
    stretchDrag = null;
    deskEl.classList.remove('stretching');
    ui[widthKey()] = extraNow < 8 ? 0 : extraNow;
    save();
    fitDisplay();
  };
  stretchEl.addEventListener('pointerup', stretchEnd);
  stretchEl.addEventListener('pointercancel', stretchEnd);
  stretchEl.addEventListener('dblclick', () => { ui[widthKey()] = 0; save(); fitDisplay(); });
  // Ctrl with + − 0: the same as dragging the corner.
  window.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || motion) return;
    const step = e.key === '=' || e.key === '+' ? 1.08 : e.key === '-' ? 1 / 1.08 : e.key === '0' ? 0 : null;
    if (step === null) return;
    e.preventDefault(); e.stopPropagation();
    preferredScale = step === 0 ? 1 : Math.max(.45, Math.min(1, preferredScale * step));
    ui.scale = preferredScale;
    settle();
    save();
  }, true);

  /* ---------- the formula computer: on and off ---------- */
  function setBook(on) {
    if (ui.book === on) return;
    ui.book = on;
    save();
    stage.classList.toggle('book', on);
    document.querySelectorAll('[data-cmd="formulas"]').forEach(b => b.setAttribute('aria-pressed', String(on)));
    if (on) {
      const wasHidden = formulaBook.hidden;
      formulaBook.hidden = false;
      renderFormulas();
      if (wasHidden && !calm.matches) {
        // the tube warms up: a line across the middle opens into the picture
        termScreen.animate([
          { clipPath: 'inset(49.5% 0 49.5% 0)', filter: 'brightness(2.2)' },
          { clipPath: 'inset(0 0 0 0)', filter: 'brightness(1.3)', offset: .55 },
          { clipPath: 'inset(0 0 0 0)', filter: 'brightness(1)' }
        ], { duration: 420, delay: 240, easing: 'ease-out', fill: 'backwards' });
      }
    } else { varsTurnedOn = false; if (formulaBook.contains(document.activeElement)) { document.activeElement.blur(); focusExpr(); } }
    startMotion({ key: 'book', opening: on });
  }
  $('book-close').addEventListener('click', () => setBook(false));

  /* ---------- notebook ---------- */
  const notebook = createNotebook({
    onToggle: open => setNotes(open),
    onOpen: item => {
      if (item.src || item.form || item.letters) {
        recall(item);
        render();
        equals();
        if (editor.error) { editor.clearAll(); editor.insert(formatNumber(item.value), 'value'); }
      } else if (Number.isFinite(item.value)) {
        editor.clearAll();
        editor.insert(formatNumber(item.value), 'value');
      }
      save();
      render();
      focusExpr();
    }
  });
  tapeButton.addEventListener('click', () => {
    const last = editor.history.find(h => h.result !== undefined);
    if (!last) return;
    noteFromPanel(noteOf(last));
    tapeButton.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-3px)' }, { transform: 'translateY(0)' }], { duration: calm.matches ? 0 : 220 });
  });
  const noteOf = h => ({ expr: h.expr, src: h.expr, result: h.result, value: h.value, title: h.title, unit: h.unit, letters: h.letters, given: h.given, name: h.name, form: h.form });
  function noteFromPanel(entry) {
    setNotes(true);
    notebook.addCalc(entry);
    flash('הועתק למחברת');
  }

  /* ---------- the units by keyboard ----------
     Ctrl+S, Ctrl+F and Ctrl+N open and close the scientific unit, the formula book and the
     notebook; Ctrl+D turns DEG to RAD and back. They work wherever the caret is, a formula
     field and a note included, so they are caught on the way down; and they go by the
     physical key, so the Hebrew layout makes no difference. */
  function focusBook() {
    formulaBook.inert = false;   // a unit sliding in takes no focus; the keys are not to wait for it
    if (term.view === 'menu' || (term.view === 'list' && term.items.length)) { markSel(true); return; }
    const fields = [...bookDetail.querySelectorAll('.screen-field:not([readonly])')];
    const to = term.view === 'list' ? $('f-query') : term.view === 'entry' ? bookDetail.querySelector('[data-insert]') : fields.find(el => !el.value) || fields[0];
    to?.focus({ preventScroll: true });
    if (formulaBook.contains(document.activeElement)) return;
    // an empty list: the computer itself holds the focus, only until it moves on
    formulaBook.tabIndex = -1; formulaBook.style.outline = 'none';
    formulaBook.focus({ preventScroll: true });
    formulaBook.addEventListener('blur', () => formulaBook.removeAttribute('tabindex'), { once: true });
  }
  const UNIT_KEYS = {
    KeyS: () => setSci(!ui.sci),
    KeyF: () => { setBook(!ui.book); if (ui.book) focusBook(); else focusExpr(); },
    KeyN: () => {
      // a note being written is finished and kept before its page goes
      if (ui.notes && $('notebook').contains(document.activeElement)) document.activeElement.blur();
      setNotes(!ui.notes);
      if (!ui.notes) focusExpr();
    },
    KeyL: () => setShape(SHAPES[(SHAPES.indexOf(shapeNow()) + 1) % 3]),
    KeyD: () => { syncCaret(); setAngle(engine.angle === 'DEG' ? 'RAD' : 'DEG'); switched(); flash(`יחידות זווית: ${engine.angle}`); }
  };
  window.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !Object.hasOwn(UNIT_KEYS, e.code)) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) UNIT_KEYS[e.code]();
  }, true);

  /* ---------- expanded display ---------- */
  function togglePanel(tab) { if (ui.panel === tab) closePanel(); else openPanel(tab); }
  function animatePanel(opening) {
    const closed = { height: 0, padTop: 0, padBottom: 0, opacity: 0 };
    const expanded = { height: PANEL_HEIGHT, padTop: 10, padBottom: 8, opacity: 1 };
    let from = opening ? closed : expanded;
    if (panelMotion) {
      const c = getComputedStyle(panel);
      from = { height: parseFloat(c.height) || 0, padTop: parseFloat(c.paddingTop) || 0, padBottom: parseFloat(c.paddingBottom) || 0, opacity: Number(c.opacity) };
      panelMotion.cancel();
      panelMotion = null;
    }
    const to = opening ? expanded : closed;
    if (opening) {
      panel.hidden = false;
      panel.inert = false;
      screen.classList.add('expanded');
    } else panel.inert = true;
    const finish = () => {
      if (!opening) {
        panel.hidden = true;
        screen.classList.remove('expanded');
      }
      if (notebook.isOpen()) notebook.resize();
    };
    const duration = opening ? 340 : 280;
    panelTarget = opening ? PANEL_HEIGHT : 0;
    if (calm.matches) { finish(); startMotion(); return; }
    // Sampled from the same curve the window follows, so the display and the
    // window's bottom edge grow together.
    const frames = [];
    for (let i = 0; i <= 16; i++) {
      // The spring runs on past its end; a closing display cannot run on below nothing.
      const e = ease.push(i / 16), v = k => Math.max(0, from[k] + (to[k] - from[k]) * e);
      frames.push({ height: v('height') + 'px', paddingTop: v('padTop') + 'px', paddingBottom: v('padBottom') + 'px', opacity: Math.min(1, v('opacity')) });
    }
    const anim = panel.animate(frames, { duration, easing: 'linear', fill: 'both' });
    panelMotion = anim;
    startMotion({ duration, curve: ease.push });
    anim.finished.then(() => {
      if (panelMotion !== anim) return;
      panelMotion = null;
      finish();
      anim.cancel();
      if (!motion) settle();
    }, () => {});
  }
  function openPanel(tab) {
    const needsOpening = panel.hidden || !ui.panel;
    ui.panel = tab;
    renderPanel();
    if (needsOpening) animatePanel(true);
    else if (!calm.matches) {
      panelBody.getAnimations().forEach(m => m.cancel());
      panelBody.animate([{ opacity: .45, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 160, easing: 'ease-out' });
    }
  }
  function closePanel() {
    if (!ui.panel) return;
    ui.panel = null;
    animatePanel(false);
    focusExpr();
  }
  $('panel-close').addEventListener('click', closePanel);
  panel.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => openPanel(b.dataset.tab)));
  $('expand').addEventListener('click', e => { e.stopPropagation(); if (ui.panel) closePanel(); else openPanel('history'); });
  // A click on the display is a click to type: it puts the caret in the line. The expanded
  // display opens only from its own button.
  $('readout').addEventListener('click', e => {
    if (e.target.closest('#expr-line')) return;
    focusExpr();
  });

  function renderPanel() {
    panel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.panel));
    if (ui.panel === 'history') renderHistory();
    else if (ui.panel === 'actions') renderActions();
  }
  /* the log of actions: newest first, each one a place to go back to */
  function renderActions() {
    const rows = editor.actions.map((a, k) => `
      <div class="act-row">
        <div class="act-label">${esc(a.label)}</div>
        <div class="ltr act-text">${esc(a.text || '0')}${a.result ? ` = ${esc(a.result)}` : ''}</div>
        <button class="pbtn" data-act="a-go" data-k="${k}" title="חזרה למצב הזה (אפשר לבטל)">חזרה לכאן</button>
      </div>`).join('');
    panelBody.innerHTML = `
      <div class="act-tools">
        <button class="pbtn" data-act="a-undo" title="ביטול (Ctrl+Z)" ${editor.undoStack.length ? '' : 'disabled'}>↶ ביטול</button>
        <button class="pbtn" data-act="a-redo" title="חזרה (Ctrl+Y)" ${editor.redoStack.length ? '' : 'disabled'}>↷ חזרה</button>
        ${editor.actions.length ? '<button class="pbtn" data-act="a-clear">ניקוי היומן</button>' : ''}
      </div>
      ${rows || '<div class="muted">לא נעשו פעולות</div>'}`;
  }
  function parseField(raw) { return parseQuantity(raw).value; }
  // { value, unit }: 300 km is 300000, with the unit it was written in
  function parseQuantity(raw) {
    const t = U.tidy(String(raw).trim());
    if (/^[−-]?(∞|inf(inity)?)$/i.test(t)) return { value: /^[−-]/.test(t) ? -Infinity : Infinity, unit: null };
    return engine.quantity(editor.source(t));
  }
  const fmt = v => formatNumber(v);
  const ansText = () => formatQuantity(engine.ans, U.parse(engine.ansUnit));

  /* variables: a page of the formula computer, as the pocket computers kept them */
  function renderVars() {
    if (!ui.book || term.view !== 'vars') return;
    setBar('ספר נוסחאות <b>›</b> משתנים', `${engine.vars.size + engine.funcs.size}`);
    const vars = [...engine.vars.keys()].map(name => `
      <div class="var-row">
        <div class="name">${mathHTML(name)}</div>
        <input class="screen-field" data-var="${esc(name)}" value="${esc(varText(name))}" title="מספר, מספר עם יחידה (300 km) או ביטוי">
        <div class="actions">
          <button class="t-act" data-act="use" data-name="${esc(name)}" title="הכנסת ${esc(name)} לשורת החישוב">[הכנסה]</button>
          <button class="t-act" data-act="store" data-name="${esc(name)}" title="שמירת התוצאה האחרונה (${esc(ansText())}) ב־${esc(name)}">[<span dir="ltr">←Ans</span>]</button>
          <button class="t-act" data-act="del" data-name="${esc(name)}" title="מחיקה">[×]</button>
        </div>
      </div>`).join('');
    const funcs = [...engine.funcs].map(([name, f]) => `
      <div class="var-row">
        <div class="name">${esc(name)}(${esc(f.params.join(','))})</div>
        <input class="screen-field" data-func="${esc(name)}" value="${esc(f.source)}">
        <div class="actions">
          <button class="t-act" data-act="use" data-name="${esc(name)}(" title="הכנסה לשורת החישוב">[הכנסה]</button>
          <button class="t-act" data-act="delf" data-name="${esc(name)}" title="מחיקה">[×]</button>
        </div>
      </div>`).join('');
    bookDetail.innerHTML = `<div class="t-vars-page">
      <div class="t-section">חדש: שם, ואז ערך או ביטוי</div>
      <div class="var-add">
        <input class="screen-field" id="new-name" placeholder="t  /  f(x)" title="שם המשתנה או הפונקציה">
        <input class="screen-field" id="new-value" placeholder="9.8  /  x^2+1" title="ערך, ביטוי או גוף הפונקציה">
        <button class="t-act" data-act="add">[הוספה]</button>
      </div>
      ${vars || '<p class="t-lead">אין משתנים.</p>'}
      ${funcs ? `<div class="t-section">פונקציות</div>${funcs}` : ''}
      <p class="t-note">ניתן גם: <span class="ltr">A=5</span> או <span class="ltr">f(x)=x^2</span> ואז =.</p></div>`;
    renderSoft();
  }
  // VAR: the formula computer comes on at its variables; pressed again, it goes back to where it was.
  let varsTurnedOn = false;
  function openVars() {
    ui.formula = null; ui.entry = null;
    term.view = 'vars';
    renderFormulas(); redraw();
    bookDetail.scrollTop = 0;
  }
  function toggleVars() {
    if (ui.book && term.view === 'vars') {
      if (varsTurnedOn) { varsTurnedOn = false; setBook(false); focusExpr(); } else goMenu();
      return;
    }
    varsTurnedOn = !ui.book;
    if (!ui.book) setBook(true);
    openVars();
  }
  function addVariable() {
    const name = $('new-name').value.trim().replace(/\s/g, '');
    const value = $('new-value').value.trim();
    if (!name || !value) return;
    try {
      engine.run(`${name}=${editor.source(U.tidy(value))}`);
      save();
      renderVars();
      render();
    } catch (err) {
      $('new-value').classList.add('bad');
      flash(err.message);
    }
  }

  /* ---------- the formula computer ----------
     A small computer moulded in the calculators' plastic: a screen of the same tube, a title
     bar, a menu of chapters, lists of formulas and a page for each one. The five keys under
     the screen do what the line just above them says; ▲ ▼ walk a list and ENTER opens.
     Formulas are drawn the way the pocket computers drew them: fractions stacked, roots under
     a bar, powers raised and indices lowered, all in the tube's own dots. */
  function formState(i) {
    if (!ui.forms[i]) {
      const f = FORMULAS[i];
      const values = {};
      if (f.type === 'compute') f.inputs.forEach(inp => { if (inp.default) values[inp.name] = inp.default; });
      ui.forms[i] = { target: f.type === 'eq' ? Object.keys(f.vars)[0] : null, values };
    }
    return ui.forms[i];
  }

  /* ---- formulas set in dots ---- */
  function parseMath(src) {
    const toks = [], re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-zα-ωΑ-Ωℎ][\wα-ωΑ-Ω₀-₉]*)|(\S))/g;
    for (const m of String(src).matchAll(re)) {
      if (m[1]) toks.push({ k: 'num', v: m[1] }); else if (m[2]) toks.push({ k: 'id', v: m[2] }); else if (m[3]) toks.push({ k: 'op', v: m[3] });
    }
    let p = 0;
    const is = v => toks[p] && toks[p].k === 'op' && toks[p].v === v;
    const fail = () => { throw new Error('math'); };
    const eqn = () => { const parts = [sum()]; while (is('=')) { p++; parts.push(sum()); } return parts.length > 1 ? { t: 'eq', parts } : parts[0]; };
    const sum = () => {
      const items = [{ op: '+', e: term() }];
      while (is('+') || is('-') || is('−')) { const op = toks[p++].v === '+' ? '+' : '−'; items.push({ op, e: term() }); }
      return items.length > 1 ? { t: 'sum', items } : items[0].e;
    };
    const term = () => {
      const items = [{ op: '·', e: unary() }];
      for (;;) {
        if (is('·') || is('*') || is('/')) { const op = toks[p++].v === '/' ? '/' : '·'; items.push({ op, e: unary() }); }
        else if (toks[p] && (toks[p].k !== 'op' || is('(') || is('√'))) items.push({ op: '', e: unary() });
        else break;
      }
      return items.length > 1 ? { t: 'term', items } : items[0].e;
    };
    const unary = () => { if (is('-') || is('−')) { p++; return { t: 'neg', e: unary() }; } return power(); };
    const power = () => { const b = postfix(); if (is('^')) { p++; return { t: 'pow', b, e: unary() }; } return b; };
    const postfix = () => { let e = atom(); while (is('°')) { p++; e = { t: 'deg', e }; } return e; };
    const atom = () => {
      const tk = toks[p++];
      if (!tk) fail();
      if (tk.k === 'num') return { t: 'num', v: tk.v };
      if (tk.k === 'id') {
        if (!is('(')) return { t: 'var', name: tk.v };
        p++;
        const args = [eqn()];
        while (is(',')) { p++; args.push(eqn()); }
        if (!is(')')) fail();
        p++;
        return { t: 'fn', name: tk.v, args };
      }
      if (tk.v === '(') { const e = eqn(); if (!is(')')) fail(); p++; return { t: 'par', e }; }
      if (tk.v === '√') return { t: 'sqrt', e: postfix() };
      return fail();
    };
    const tree = eqn();
    if (p < toks.length) fail();
    return tree;
  }
  const unwrap = e => e.t === 'par' ? e.e : e;
  /* HTML for a formula. Letters in `vars` carry data-v, so a click on one picks it as the
     unknown; `target` is the one being worked out. */
  function mathHTML(src, vars = null, target = null) {
    let tree;
    try { tree = parseMath(src); } catch { return esc(src); }
    const op = s => `<span class="mo">${s}</span>`;
    const name = n => {
      const [base, sub] = M.splitName(n);
      const body = `${esc(base)}${sub ? `<sub>${esc(sub)}</sub>` : ''}`;
      return vars && vars.has(n) ? `<span class="mv${n === target ? ' on' : ''}" data-v="${esc(n)}">${body}</span>` : `<span class="mi">${body}</span>`;
    };
    const paren = (inner, l = '(', r = ')') => {
      const tall = inner.includes('mfrac') ? ' tall' : '';
      return `<span class="mp${tall}">${l}</span>${inner}<span class="mp${tall}">${r}</span>`;
    };
    const group = html => `<span class="m">${html}</span>`;
    const base = b => ['var', 'num', 'par', 'fn'].includes(b.t) ? draw(b) : paren(draw(b));
    // A chain of · and /: each run of factors up to the next · after a divisor is one fraction.
    const product = (fs, strip) => fs.map((f, k) => {
      const html = draw(strip && fs.length === 1 ? unwrap(f.e) : f.e);
      if (!k) return html;
      const jux = f.op === '' || (fs[k - 1].e.t === 'num' && f.e.t !== 'num' && f.e.t !== 'neg');
      return (jux ? '<span class="mj"></span>' : op('·')) + html;
    }).join('');
    const termHTML = e => {
      const groups = [];
      let g = null;
      for (const it of e.items) {
        if (it.op === '/' && g) { g.den.push({ e: it.e, op: '·' }); continue; }
        if (!g || g.den.length) { g = { num: [], den: [], op: it.op }; groups.push(g); }
        g.num.push({ e: it.e, op: g.num.length ? it.op : '·' });
      }
      return groups.map((gr, k) => {
        const body = gr.den.length
          ? `<span class="mfrac"><span class="mnum">${group(product(gr.num, true))}</span><span class="mden">${group(product(gr.den, true))}</span></span>`
          : product(gr.num, false);
        return k ? (gr.op === '' ? '<span class="mj"></span>' : op('·')) + body : body;
      }).join('');
    };
    const fn = e => {
      const args = e.args.map(a => draw(a)).join('<span class="mo comma">,</span>');
      if (e.name === 'exp') return `<span class="mi">e</span><sup>${group(draw(unwrap(e.args[0])))}</sup>`;
      if (e.name === 'abs') return paren(args, '|', '|');
      if (e.name === 'sqrt') return draw({ t: 'sqrt', e: e.args[0] });
      return `<span class="mfn">${esc(e.name)}</span>${paren(args)}`;
    };
    function draw(e) {
      switch (e.t) {
        case 'num': return `<span class="mn">${esc(e.v)}</span>`;
        case 'var': return name(e.name);
        case 'eq': return e.parts.map(draw).join(op('='));
        case 'sum': return e.items.map((it, k) => (k ? op(it.op) : '') + draw(it.e)).join('');
        case 'neg': return `<span class="mneg">−</span>${draw(e.e)}`;
        case 'par': return paren(draw(e.e));
        case 'pow': return group(`${base(e.b)}<sup>${group(draw(unwrap(e.e)))}</sup>`);
        case 'deg': return `${draw(e.e)}<span class="mdeg">°</span>`;
        case 'sqrt': return `<span class="msqrt"><svg class="mrad" viewBox="0 0 10 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="0.5,14 3,12.5 6,23 9.6,0.6"/></svg><span class="mrb">${group(draw(unwrap(e.e)))}</span></span>`;
        case 'fn': return fn(e);
        case 'term': return termHTML(e);
      }
      return '';
    }
    return group(draw(tree));
  }

  const catIndex = id => CATEGORIES.findIndex(c => c.id === id);
  // Every formula has a number, chapter.position: 3.12 is the twelfth formula of chapter 3.
  const FORMULA_NO = (() => { const seen = {}; return FORMULAS.map(f => `${catIndex(f.cat) + 1}.${seen[f.cat] = (seen[f.cat] || 0) + 1}`); })();
  // the words that were searched for, lit in the text
  function mark(text, q) {
    const words = (q || '').split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return esc(text);
    return text.split(new RegExp(`(${words.join('|')})`, 'i')).map((s, k) => k % 2 ? `<mark>${esc(s)}</mark>` : esc(s)).join('');
  }
  const catName = id => CATEGORIES[catIndex(id)].name;
  const entriesOf = cat => cat === 'const' ? CONSTANT_LIST : cat === 'func' ? FUNCTION_LIST : FORMULAS.filter(f => f.cat === cat);
  const SOURCES = { search: 'חיפוש', favs: 'סימניות', recent: 'אחרונות', uses: 'המשך עם התוצאה' };

  // What the screen shows: the chapter menu, a list, a formula's page, or a constant's or function's.
  const term = { view: 'menu', src: 'cat', sel: 0, items: [], lastFormula: null, wipe: null };
  const termScreen = $('term-screen');
  function setBar(path, pos = '') {
    $('t-path').innerHTML = path;
    $('t-pos').textContent = pos;
    $('t-foot').hidden = true; $('t-foot').innerHTML = '';
  }
  function renderFormulas() {
    if (ui.formula !== null) term.view = 'form';
    else if (ui.entry) term.view = 'entry';
    else if (term.view === 'form' || term.view === 'entry') term.view = 'list';
    $('t-search').hidden = !(term.view === 'list' && term.src === 'search');
    if (term.view === 'vars') { renderVars(); return; }
    if (term.view === 'menu') renderMenu();
    else if (term.view === 'list') renderList();
    else if (term.view === 'form') renderFormulaForm(ui.formula);
    else renderEntry(ui.entry);
    renderSoft();
  }
  // a fresh screen is drawn top to bottom, as a slow tube redraws it
  function redraw() {
    if (calm.matches) return;
    term.wipe?.cancel();
    term.wipe = bookDetail.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 150, easing: 'steps(6, end)' });
  }
  function renderMenu() {
    setBar('ספר נוסחאות', `${FORMULAS.length} נוסחאות`);
    term.items = CATEGORIES.map(c => ({ kind: 'cat', key: c.id }));
    term.sel = Math.max(0, Math.min(term.sel, term.items.length - 1));
    bookDetail.innerHTML = `<p class="t-lead">ניווט בעזרת ▲ ▼ ו־ENTER, או מספר</p>
      <div class="t-list t-menu" role="listbox" aria-label="פרקים">${CATEGORIES.map((c, k) => `<button type="button" class="t-row" role="option" data-row="${k}">
        <span class="t-no">${(k + 1) % 10}</span><span class="t-name">${esc(c.name)}</span><span class="t-dots"></span><span class="t-count">${entriesOf(c.id).length}</span></button>`).join('')}</div>`;
    markSel();
  }
  function listItems() {
    const byName = n => FORMULAS.findIndex(f => f.name === n);
    term.near = false;
    if (term.src === 'search') {
      const found = search(ui.formulaQuery);
      term.near = found.near;
      return found.items;
    }
    if (term.src === 'uses') return ui.carry ? usesOf(ui.carry).map(i => ({ kind: 'formula', i })) : [];
    if (term.src === 'favs') return ui.favs.map(byName).filter(i => i >= 0).map(i => ({ kind: 'formula', i }));
    if (term.src === 'recent') return ui.recent.map(byName).filter(i => i >= 0).map(i => ({ kind: 'formula', i }));
    if (ui.formulaCat === 'const') return CONSTANT_LIST.map(c => ({ kind: 'const', c }));
    if (ui.formulaCat === 'func') return FUNCTION_LIST.map(f => ({ kind: 'func', f }));
    return FORMULAS.map((f, i) => ({ kind: 'formula', i })).filter(({ i }) => FORMULAS[i].cat === ui.formulaCat);
  }
  const constValue = c => (c.value === Infinity ? '∞' : fmt(c.value)) + (c.unit ? ' ' + c.unit : '');
  function rowHTML(it, k, q) {
    const open = `<button type="button" class="t-row" role="option" data-row="${k}">`;
    if (it.kind === 'formula') {
      const f = FORMULAS[it.i];
      return `${open}<span class="t-no">${FORMULA_NO[it.i]}</span><span class="t-name">${mark(f.name, q)}</span>${it.why ? `<span class="t-why">${mark(it.why.label, q)}</span>` : ''}${f.eq ? `<span class="t-eq" dir="ltr">${M.html(showLine(f))}</span>` : ''}</button>`;
    }
    if (it.kind === 'const') return `${open}<span class="t-no t-sym" dir="ltr">${mathHTML(it.c.symbol)}</span><span class="t-name">${mark(it.c.label, q)}</span><span class="t-val" dir="ltr">${esc(constValue(it.c))}</span></button>`;
    return `${open}<span class="t-no t-sym" dir="ltr">ƒ</span><span class="t-name">${mark(it.f.label, q)}</span><span class="t-val" dir="ltr">${esc(it.f.insert.replace(/\($/, '( )'))}</span></button>`;
  }
  // before anything is typed: what can be, each with an example to press
  const SEARCH_HELP = `<div class="t-help">${[['שם נוסחה, קבוע או פונקציה', 'חוק אוהם', 'planck'], ['גודל שצריך לחשב', 'כוח', 'density'], ['הנוסחה עצמה', 'mv^2', 'PV=nRT'], ['המרת יחידות', 'מייל', 'קמ״ש'], ['מספר בספר', '3.12']]
    .map(([label, ...q]) => `<div><span>${label}</span><span>${q.map(t => `<button type="button" class="t-act" data-find="${esc(t)}"><bdi>${esc(t)}</bdi></button>`).join('')}</span></div>`).join('')}</div>`;
  function renderList() {
    const q = ui.formulaQuery.trim().toLowerCase();
    term.items = listItems();
    term.sel = Math.max(0, Math.min(term.sel, term.items.length - 1));
    const title = term.src === 'cat' ? `${catIndex(ui.formulaCat) + 1} · ${esc(catName(ui.formulaCat))}` : SOURCES[term.src];
    setBar(`ספר נוסחאות <b>›</b> ${title}`, term.items.length ? `${term.sel + 1}/${term.items.length}` : '');
    const empty = { search: 'לא נמצא דבר בשם הזה.', favs: 'לא קיימות סימניות, הוסף בעזרת F2 בדף נוסחא', recent: 'עוד לא נפתחו נוסחאות.' }[term.src] || 'הפרק ריק.';
    if (term.src === 'search' && !q) { bookDetail.innerHTML = SEARCH_HELP; return; }
    bookDetail.innerHTML = term.items.length
      ? `${term.near ? '<p class="t-lead">לא נמצא בדיוק. הקרוב ביותר:</p>' : term.src === 'uses' ? `<p class="t-lead">${esc(bareLabel(ui.carry.label))} = <bdi>${M.unitHTML(quantityText(ui.carry))}</bdi> תיכנס לנוסחה שתיבחר</p>` : ''}<div class="t-list" role="listbox" aria-label="${esc(title)}">${term.items.map((it, k) => rowHTML(it, k, q)).join('')}</div>`
      : `<p class="t-empty">${esc(empty)}</p>`;
    markSel();
  }
  function markSel(focus = false) {
    const rows = bookDetail.querySelectorAll('.t-row');
    rows.forEach((r, k) => { r.classList.toggle('sel', k === term.sel); r.setAttribute('aria-selected', String(k === term.sel)); });
    const row = rows[term.sel];
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    if (focus) row.focus({ preventScroll: true });
    if (term.view === 'list') $('t-pos').textContent = `${term.sel + 1}/${term.items.length}`;
  }
  function moveSel(to) {
    if (term.view === 'form' || term.view === 'vars') {
      const fields = [...bookDetail.querySelectorAll(term.view === 'vars' ? '.screen-field' : '.t-in:not([readonly])')];
      if (!fields.length) return;
      const k = fields.indexOf(document.activeElement);
      const next = to === 'first' ? 0 : to === 'last' ? fields.length - 1 : k < 0 ? 0 : Math.max(0, Math.min(fields.length - 1, k + to));
      fields[next].focus();
      return;
    }
    if (!term.items.length) return;
    term.sel = to === 'first' ? 0 : to === 'last' ? term.items.length - 1 : Math.max(0, Math.min(term.items.length - 1, term.sel + to));
    markSel(true);
  }
  function activateRow(k) {
    const it = term.items[k];
    if (!it) return;
    term.sel = k;
    if (it.kind === 'cat') openList('cat', it.key);
    else if (it.kind === 'formula') openFormula(it.i);
    else openEntry(it.kind === 'const' ? 'c:' + it.c.symbol : 'f:' + it.f.insert);
  }
  function openList(src, cat) {
    term.src = src;
    if (cat) ui.formulaCat = cat;
    if (src !== 'search') ui.formulaQuery = '';
    ui.formula = null; ui.entry = null; term.view = 'list'; term.sel = 0;
    renderFormulas(); redraw();
    if (src === 'search') { const q = $('f-query'); q.value = ui.formulaQuery; q.focus(); }
    else markSel(true);
  }
  function openFormula(i) {
    if (term.view === 'list' && term.src === 'uses' && ui.carry && ui.formula === null) carryInto(i);
    ui.formula = i; ui.entry = null; term.lastFormula = i;
    pushRecent(FORMULAS[i].name);
    renderFormulas(); redraw();
    bookDetail.scrollTop = 0;
    const open = [...bookDetail.querySelectorAll('.t-in:not([readonly])')];
    (open.find(el => !el.value) || open[0])?.focus({ preventScroll: true });
  }
  function openEntry(id) {
    ui.entry = id; ui.formula = null;
    renderFormulas(); redraw();
    bookDetail.querySelector('[data-insert]')?.focus({ preventScroll: true });
  }
  // One step back: a page to its list, a list to the menu, the menu switches the computer off.
  function termBack() {
    if (term.view === 'vars') { varsTurnedOn = false; goMenu(); return; }
    if (term.view === 'form' || term.view === 'entry') {
      ui.formula = null; ui.entry = null; term.view = 'list';
      renderFormulas(); redraw(); markSel(true);
    } else if (term.view === 'list') {
      term.view = 'menu'; ui.formulaQuery = '';
      term.sel = term.src === 'cat' ? Math.max(0, catIndex(ui.formulaCat)) : 0;
      term.src = 'cat';
      renderFormulas(); redraw(); markSel(true);
    } else { setBook(false); focusExpr(); }
  }
  function pushRecent(name) {
    ui.recent = [name, ...ui.recent.filter(n => n !== name)].slice(0, 12);
    save();
  }
  function toggleFav(name) {
    ui.favs = ui.favs.includes(name) ? ui.favs.filter(n => n !== name) : [...ui.favs, name];
    save();
    if (term.view === 'form') {
      const star = termScreen.querySelector('.t-star');
      if (star) star.textContent = ui.favs.includes(name) ? '★' : '';
      renderSoft();
    }
  }

  /* ---- the soft keys: what each does is written on the screen right above it ---- */
  /* F1 is always the search and F2 the bookmarks, so a hand learns them; F3 and F4 act on
     what is on the screen; F5 goes home to the chapter menu (or, on a formula, wipes its
     fields). Going back one step has its own key, BACK, beside the arrows. */
  function softLabels() {
    if (term.view === 'form') {
      const f = FORMULAS[ui.formula], r = ui.lastResults?.i === ui.formula ? ui.lastResults.results : [];
      const filled = lettersOf(f).some(n => valueIn(ui.formula, n));
      return ['חיפוש', ui.favs.includes(f.name) ? '★ מסומן' : '☆ סימנייה', 'למחשבון', r.length ? 'למחברת' : '', filled ? 'ניקוי' : 'תפריט'];
    }
    if (term.view === 'entry') return ['חיפוש', 'סימניות', pendingField() ? 'לנוסחה' : 'לחישוב', 'משתנים', 'תפריט'];
    if (term.view === 'vars') return ['חיפוש', 'סימניות', 'חדש', 'שמירת Ans', 'תפריט'];
    if (term.view === 'list') return ['חיפוש', 'סימניות', 'אחרונות', 'משתנים', 'תפריט'];
    return ['חיפוש', 'סימניות', 'אחרונות', 'משתנים', ''];
  }
  function goMenu() {
    ui.formula = null; ui.entry = null; ui.formulaQuery = '';
    term.sel = term.src === 'cat' ? Math.max(0, catIndex(ui.formulaCat)) : 0;
    term.view = 'menu'; term.src = 'cat';
    renderFormulas(); redraw(); markSel(true);
  }
  function clearForm(i) {
    const target = formState(i).target;
    delete ui.forms[i];
    const st = formState(i);
    st.target = target;
    st.off = Object.fromEntries(lettersOf(FORMULAS[i]).map(n => [n, true]));   // emptied: the kept variables are offered again
    ui.lastResults = null;
    save();
    openFormula(i);
  }
  function renderSoft() {
    softLabels().forEach((label, k) => {
      $(`t-soft-${k + 1}`).textContent = label;
      formulaBook.querySelector(`[data-tk="f${k + 1}"]`).title = label ? `F${k + 1}: ${label}` : '';
    });
  }
  function softKey(n) {
    const label = softLabels()[n - 1];
    if (!label) return;
    if (n === 1) { openList('search'); return; }
    if (n === 5) { if (label === 'ניקוי') clearForm(ui.formula); else goMenu(); return; }
    if (term.view === 'form') {
      if (n === 2) toggleFav(FORMULAS[ui.formula].name);
      const k = ui.lastResults?.results.findIndex(r => r.value !== undefined) ?? -1;
      if (n === 3) putFormula(ui.formula);
      if (n === 4) formulaNote(Math.max(0, k));
      return;
    }
    if (term.view === 'entry' && n === 3) { bookDetail.querySelector('[data-insert]')?.click(); return; }
    if (term.view === 'vars') {
      if (n === 2) openList('favs');
      if (n === 3) $('new-name')?.focus();
      // the last result, kept under the first free letter
      if (n === 4) {
        const name = 'ABCDEFGHJKLMNPQRSTUVWZ'.split('').find(c => !engine.vars.has(c)) || 'R';
        engine.setVar(name, engine.ans, engine.ansUnit); save(); renderVars(); render(); flash(`${name} = ${varText(name)}`);
      }
      return;
    }
    if (n === 4) { varsTurnedOn = false; openVars(); return; }
    if (n === 2) openList('favs');
    if (n === 3) openList('recent');
  }
  function pressTermKey(k) {
    if (/^f[1-5]$/.test(k)) softKey(Number(k[1]));
    // BACK never switches the computer off: that is the OFF key's job.
    else if (k === 'back') { if (term.view !== 'menu') termBack(); }
    else if (k === 'up' || k === 'down') moveSel(k === 'up' ? -1 : 1);
    else if (k === 'enter') {
      if (term.view === 'form' || term.view === 'vars') {
        const field = activeField();
        if (field && (field.id === 'new-name' || field.id === 'new-value')) addVariable();
        else if (field && bookDetail.contains(field)) nextField(field); else moveSel('first');
      } else if (term.view === 'entry') bookDetail.querySelector('[data-insert]')?.click();
      else activateRow(term.sel);
    }
  }

  /* A constant or a function: its own page. */
  function entryOf(id) {
    const [kind, key] = [id.slice(0, 1), id.slice(2)];
    if (kind === 'c') { const c = CONSTANT_LIST.find(c => c.symbol === key); return c && { kind, insert: c.symbol, title: c.label, c }; }
    const f = FUNCTION_LIST.find(f => f.insert === key);
    return f && { kind, insert: f.insert, title: f.label, f };
  }
  function renderEntry(id, note = '') {
    const en = entryOf(id);
    if (!en) { ui.entry = null; term.view = 'list'; renderList(); return; }
    setBar(`ספר נוסחאות <b>›</b> ${en.kind === 'c' ? 'קבועים' : 'פונקציות'}`);
    let body;
    if (en.kind === 'c') {
      body = `<div class="t-big" dir="ltr">${mathHTML(en.c.symbol)}</div>
        <h3 class="t-title">${esc(en.title)}</h3>
        <div class="t-value" dir="ltr">${mathHTML(en.c.symbol)}<span class="mo">=</span>${esc(constValue(en.c))}</div>`;
    } else {
      const name = openFunctionBefore(en.insert + ')') || en.insert.replace(/\W+$/, '');
      const h = functionHint(name);
      body = `<div class="t-big" dir="ltr">${esc(en.insert.replace(/\($/, '( )').replace(/\("$/, '(" ")'))}</div>
        <h3 class="t-title">${esc(en.title)}</h3>
        ${h ? `<div class="t-value" dir="ltr">${esc(h[0])}</div>` : ''}`;
    }
    const to = pendingField();
    bookDetail.innerHTML = `<div class="t-entry">${body}
        <button type="button" class="t-act" data-insert="${esc(en.insert)}" data-entry="${esc(id)}">[ ${to ? `הכנסה לנוסחה ${FORMULA_NO[to.formula]}` : 'הכנסה לשורת החישוב'} ]</button>
        <p class="t-note" role="status">${esc(note)}</p>
      </div>`;
  }
  /* The formula field the caret was last in. A constant looked up for it goes into it, at the
     caret, and the formula's page comes back with it filled in. */
  let lastField = null;
  const pendingField = () => lastField && lastField.formula === term.lastFormula && FORMULAS[lastField.formula] ? lastField : null;
  function insertReference(text) {
    const field = activeField();
    if (field && !field.readOnly) {
      field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return 'שדה';
    }
    const to = pendingField();
    if (to && formulaBook.contains(document.activeElement)) {
      const st = formState(to.formula), cur = valueIn(to.formula, to.name);
      const a = Math.min(to.start ?? cur.length, cur.length), b = Math.min(to.end ?? cur.length, cur.length);
      typeValue(to.formula, to.name, cur.slice(0, a) + text + cur.slice(b));
      const at = a + text.length;
      openFormula(to.formula);
      const el = bookDetail.querySelector(`[data-fvar="${CSS.escape(to.name)}"]`);
      if (el && !el.readOnly) { el.focus({ preventScroll: true }); el.setSelectionRange(at, at); }
      return 'נוסחה';
    }
    syncCaret();
    editor.track(`הוספה: ${text}`, () => editor.insert(text, 'value'));
    save();
    render();
    focusExpr();
    return 'חישוב';
  }

  function renderFormulaForm(i) {
    const f = FORMULAS[i], st = formState(i);
    const angleNote = (f.cat === 'calc' && engine.angle === 'DEG') ? 'מצב הזוויות הוא DEG. לחדו״א עם sin ו־cos עדיף RAD (מתג DEG/RAD).' : '';
    const field = (name, value, extra = '') => `<input class="screen-field t-in${extra}" data-fvar="${esc(name)}" value="${esc(value ?? '')}" spellcheck="false" autocomplete="off" dir="ltr"`;
    const offerLine = name => `<button type="button" class="t-kept" data-kept="${esc(name)}" hidden></button>`;
    let rows;
    const vset = f.type === 'eq' ? new Set(Object.keys(f.vars)) : null;
    if (f.type === 'eq') {
      // one line per letter; the line of the unknown takes no input, the answer is written there
      rows = `<div role="radiogroup" aria-label="הערך אותו יש לחשב" class="t-vars${vset.size > 3 ? ' two' : ''}">${Object.entries(f.vars).map(([v, label]) => {
        const on = st.target === v;
        return `<div class="t-var${on ? ' target' : ''}">
          <button type="button" class="f-var" role="radio" data-target="${esc(v)}" aria-checked="${on}" title="${on ? 'הערך המחושב' : 'חשב ' + esc(label)}">
            <span class="t-mark" aria-hidden="true">${on ? '▸' : ''}</span><span class="t-sym" dir="ltr">${mathHTML(v)}</span><span class="t-label" title="${esc(label)}">${esc(label)}</span></button>
          ${on ? field(v, '', ' answer') + ' readonly tabindex="-1" placeholder="?">' : field(v, valueIn(i, v)) + '>'}
          ${offerLine(v)}
        </div>`;
      }).join('')}</div>`;
    } else {
      rows = `<div class="t-vars">${f.inputs.map(inp => {
        const wide = inp.type === 'expr' || inp.type === 'text';
        return `<label class="t-var${wide ? ' wide' : ''}">
          <span class="f-var"><span class="t-mark"></span><span class="t-sym" dir="ltr">${wide || inp.name.length >= 4 ? '' : mathHTML(inp.name)}</span><span class="t-label">${esc(inp.label)}</span></span>
          ${field(inp.name, valueIn(i, inp.name))} placeholder="${esc(inp.placeholder || (inp.optional ? 'אופציונלי' : ''))}">
          ${offerLine(inp.name)}
        </label>`;
      }).join('')}</div>`;
    }
    // the name is the head of the page, so the page itself begins with the formula
    setBar(`<span class="t-fno">${FORMULA_NO[i]}</span> ${esc(f.name)} <span class="t-star">${ui.favs.includes(f.name) ? '★' : ''}</span>`, catName(f.cat));
    const notes = [f.note, angleNote].filter(Boolean);
    // one answer stands at the foot of the screen, in view whatever the length of the page
    const foot = f.type === 'eq' || f.lines.length === 1;
    $('t-foot').hidden = !foot;
    $('t-foot').innerHTML = foot ? `<div class="t-results${f.type === 'eq' ? ' one' : ''}" id="f-results"></div>` : '';
    bookDetail.innerHTML = `<div class="t-form">
      ${f.eq ? `<div class="t-formula" dir="ltr">${M.html(showLine(f), { names: [...vset], on: st.target })}<button type="button" class="t-act t-put" dir="rtl" data-act="f-put" data-k="0" title="הנוסחה עוברת לשורת החישוב, עם הערכים שכבר מולאו (F3)">[ למחשבון ]</button></div>` : ''}
      ${rows}
      ${foot ? '' : '<div class="t-results" id="f-results" aria-live="polite"></div>'}
      ${f.type === 'compute' ? `<div class="t-section">העברת הנוסחה למחשבון</div>${f.lines.map((l, k) => `<button type="button" class="t-act t-line" data-act="f-put" data-k="${k}" title="העברה לשורת החישוב, עם הערכים שכבר מולאו">
        <span>${esc(l.label)}</span><span class="t-src" dir="ltr">${M.html(showLine(f, k))}</span><span>[למחשבון]</span></button>`).join('')}` : ''}
      ${notes.map(n => `<p class="t-note">${esc(n)}</p>`).join('')}
    </div>`;
    fitFormula();
    computeFormula(i);
  }
  // a long formula leaves the middle, and then is written smaller, so that all of it is seen beside its button
  function fitFormula() {
    const box = bookDetail.querySelector('.t-formula'), line = box?.querySelector('.mth');
    if (!line || !line.offsetWidth) return;
    const wide = line.offsetWidth, room = box.clientWidth - 130;
    if (wide > box.clientWidth - 236) box.style.paddingRight = '6px';
    if (wide > room) box.style.fontSize = `${Math.max(14, Math.floor(25 * room / wide))}px`;
  }
  // Which fields hold a kept variable, and which could.
  function renderLinks(i) {
    for (const b of bookDetail.querySelectorAll('[data-kept]')) {
      const name = b.dataset.kept, l = linkOf(i, name), el = bookDetail.querySelector(`[data-fvar="${CSS.escape(name)}"]`);
      if (!el || el.readOnly) { b.hidden = true; continue; }
      if (el !== document.activeElement) el.value = String(formState(i).values[name] ?? '') || (l?.linked ? l.text : '');
      b.hidden = !(l?.linked || l?.offer);
      b.classList.toggle('linked', !!l?.linked);
      if (b.hidden) continue;
      b.title = linkTitle(name, l);
      // a variable kept with another meaning says which, on a line of its own
      const other = !l.linked && !l.constant && !l.result && l.meaning && !sameQuantity(l.meaning, labelIn(FORMULAS[i], name) || '');
      b.classList.toggle('far', !!other);
      if (!other) {
        b.innerHTML = l.result ? `[ התוצאה: <span dir="ltr">${M.unitHTML(shortText(lastResult(), 6))}</span> ]` : l.linked ? (l.constant ? 'קבוע' : 'משתנה') : `[ <span dir="ltr">${mathHTML(l.constant ? l.text : name)}${l.constant ? '' : ` = ${M.unitHTML(l.text)}`}</span> ]`;
        continue;
      }
      b.innerHTML = `[ הצבת המשתנה השמור <span dir="ltr">${mathHTML(name)} = ${M.unitHTML(l.text)}</span> ] ${esc(l.meaning)}`;
    }
  }
  function computeFormula(i) {
    const f = FORMULAS[i], st = formState(i), out = $('f-results');
    if (!out) return;
    renderLinks(i);
    ui.lastResults = null;
    const oldTarget = bookDetail.querySelector('.t-var.target .screen-field');
    if (oldTarget) oldTarget.value = '';
    const done = html => { out.innerHTML = html; renderSoft(); };
    const need = f.type === 'eq' ? Object.keys(f.vars).filter(v => v !== st.target) : f.inputs.filter(p => !p.optional).map(p => p.name);
    const open = need.filter(v => !valueIn(i, v));
    const waiting = `<p class="t-wait">${f.type === 'eq' && open.length < need.length ? `חסר ערך: <span dir="ltr">${open.map(v => mathHTML(v)).join(', ')}</span>` : f.type === 'eq' ? 'הערך אותו יש לחשב; לחיצה על אות בנוסחה או שורה' : 'תוצאת חישוב לאחר מילוי ערכים בשדות'}</p>`;
    const results = [];
    try {
      const given = open.length ? null : withUnits(i, st.target, f.type === 'eq' ? f.vars[st.target] : ''), rawOf = name => given?.numbers ? given.vals[name] ?? '' : valueIn(i, name);
      if (f.type === 'eq') {
        if (open.length) { done(waiting); return; }
        f.node = f.node || engine.parse(f.eq);
        const scope = new Map(Object.entries(CONSTANTS).map(([k, c]) => [k, c.value]));
        for (const v of Object.keys(f.vars)) {
          if (v === st.target) continue;
          scope.set(v, parseField(rawOf(v)));
        }
        const value = given && !given.numbers ? given.value : f.node.left.type === 'var' && f.node.left.name === st.target
          ? engine.evaluate(f.node.right, scope)
          : engine.solveFor(f.node, st.target, scope).value;
        const label = f.vars[st.target], q = !given ? { value } : given.numbers ? measuredAs(value, label) : given;
        results.push({ label, name: st.target, value: q.value, unit: q.unit || null });
        const targetField = bookDetail.querySelector(`[data-fvar="${CSS.escape(st.target)}"]`);
        if (targetField) targetField.value = quantityText(q);
      } else {
        const vals = {};
        for (const inp of f.inputs) {
          const raw = rawOf(inp.name);
          if (!raw) {
            if (inp.optional) continue;
            done(waiting);
            return;
          }
          vals[inp.name] = inp.type === 'expr' || inp.type === 'text' ? raw : parseField(raw);
        }
        results.push(...f.run(vals, engine).map(r => given && r.value !== undefined && r.text === undefined ? { ...r, ...measuredAs(r.value, r.label) } : r));
      }
    } catch (err) {
      done(`<p class="t-error">${esc(err instanceof CalcError ? err.message : 'ביטוי לא תקין')}</p>`);
      return;
    }
    ui.lastResults = { i, results };
    done(results.map((r, k) => `<div class="t-res">
        <span class="t-res-label">${esc(r.label)}</span>
        <span class="t-res-val" dir="ltr">${r.name && r.text === undefined ? `${mathHTML(r.name)}<span class="mo">=</span>` : ''}${r.text !== undefined ? esc(r.text) : `<span>${M.unitHTML(quantityText(r))}</span>`}</span>
        <span class="t-acts">
          ${r.value !== undefined ? `<button type="button" class="t-act" data-act="r-use" data-k="${k}" title="הכנס תוצאה לשורת חישוב">[לחישוב]</button>` : ''}
          ${r.name ? `<button type="button" class="t-act" data-act="r-store" data-k="${k}" title="שמירה כמשתנה ${esc(r.name)}">[שמירה כ־<span dir="ltr">${esc(r.name)}</span>]</button>` : ''}
          <button type="button" class="t-act" data-act="r-note" data-k="${k}" title="העתקה למחברת">[למחברת]</button>
        </span>
      </div>`).join(''));
  }
  function useResult(k) {
    const r = ui.lastResults.results[k];
    if (activeField()) activeField().blur();
    syncCaret();
    editor.track('הוסף תוצאה מהספר', () => editor.insert(quantityText(r), 'value'));
    save(); render(); flash('נוסף לשורת החישוב'); focusExpr();
  }
  function formulaNote(k) {
    if (!ui.lastResults) return;
    const { i, results } = ui.lastResults;
    const f = FORMULAS[i], st = formState(i), r = results[k];
    const names = f.type === 'eq' ? Object.entries(f.vars) : f.inputs.map(inp => [inp.name, inp.label]);
    const vals = valuesOf(i);
    const given = names.filter(([n]) => n !== st.target && String(vals[n] ?? '').trim()).map(([n, label]) => [n, vals[n], label]);
    const line = f.type === 'eq' ? 0 : f.lines.findIndex(l => l.label === r.label);
    noteFromPanel({ title: f.name, given, letters: line >= 0 ? showLine(f, line) : null, name: r.name || r.label, result: r.text ?? quantityText(r), value: r.value, unit: r.unit?.text,
      expr: null, src: r.expr || null, form: line >= 0 ? { name: f.name, line, target: st.target, values: vals } : null });
  }

  /* history */
  function renderHistory() {
    const rows = editor.history.map((h, k) => `<div class="hist-row">
        <button class="load" data-hist="${k}" title="פתח בשורת החישוב">
          ${h.title ? `<div class="hist-title" dir="rtl">${esc(h.title)}</div>` : ''}
          <div class="expr-txt">${M.html(M.balance(h.expr))}</div>
          ${h.result !== undefined ? `<div class="res">${h.name && h.kind !== 'value' ? M.html(h.name) + ' ' : ''}= ${M.html(h.result)}</div>` : ''}
        </button>
        ${h.result !== undefined ? `<button class="pbtn" data-act="h-note" data-k="${k}">מחברת</button>` : '<span></span>'}
      </div>`).join('');
    panelBody.innerHTML = rows
      ? `<div style="display:flex;justify-content:flex-start;margin-bottom:6px"><button class="pbtn" data-act="h-clear">נקה היסטוריה</button></div>${rows}`
      : '<div class="muted">אין עדיין חישובים.</div>';
  }

  /* panel events */
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('mousedown', e => {
    if (e.target.closest('button') && !e.target.closest('[data-formula],[data-cat],[data-act="back"]')) e.preventDefault();
  });
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act;
    if (b.dataset.kept !== undefined && ui.formula !== null) {
      e.preventDefault();
      if (!b.classList.contains('linked')) { activeField()?.blur(); placeVar(ui.formula, b.dataset.kept); }
      return;
    }
    if (b.dataset.find !== undefined) {
      const field = $('f-query');
      field.value = ui.formulaQuery = b.dataset.find; term.sel = 0;
      renderList(); field.focus();
      return;
    }
    if (b.dataset.row !== undefined && formulaBook.contains(b)) { activateRow(Number(b.dataset.row)); return; }
    if (b.dataset.target !== undefined && ui.formula !== null) {
      formState(ui.formula).target = b.dataset.target;
      renderFormulaForm(ui.formula);
      if (sheet?.form && sheet.i === ui.formula) { editor.finished = false; editor.message = ''; render(); }
      const open = [...bookDetail.querySelectorAll('[data-fvar]:not([readonly])')];
      (open.find(el => !el.value) || open[0])?.focus({ preventScroll: true });
      return;
    }
    if (b.dataset.insert !== undefined) {
      const text = b.dataset.insert, where = insertReference(text);
      flash(`נוסף: ${text}`);
      if (where === 'חישוב' && b.dataset.entry && formulaBook.contains(b)) {
        renderEntry(b.dataset.entry, 'נוסף לשורת החישוב.');
        renderSoft();
      }
      return;
    }
    if (b.dataset.hist !== undefined) {
      const h = editor.history[Number(b.dataset.hist)];
      editor.track('שליפה מההיסטוריה', () => recall(h));
      closePanel(); render(); return;
    }
    switch (act) {
      case 'use': editor.track(`הוספה: ${b.dataset.name}`, () => editor.insert(b.dataset.name, 'value')); render(); flash(`נוסף: ${b.dataset.name}`); break;
      case 'store': engine.setVar(b.dataset.name, engine.ans, engine.ansUnit); save(); renderVars(); flash(`${b.dataset.name} = ${ansText()}`); break;
      case 'del': editor.track(`מחיקת ${b.dataset.name}`, () => engine.vars.delete(b.dataset.name)); save(); renderVars(); render(); flash(`${b.dataset.name} נמחק. Ctrl+Z מחזיר`); break;
      case 'delf': engine.funcs.delete(b.dataset.name); save(); renderVars(); break;
      case 'add': addVariable(); break;
      case 'f-put': putFormula(ui.formula, Number(b.dataset.k)); break;
      case 'r-use': useResult(Number(b.dataset.k)); break;
      case 'r-store': { const r = ui.lastResults.results[Number(b.dataset.k)]; editor.track(`שמירה: ${r.name}`, () => keepVar(r.name, r.value, r.label, r.unit)); save(); render(); flash(`${r.name} = ${quantityText(r)}`); break; }
      case 'r-note': formulaNote(Number(b.dataset.k)); break;
      case 'h-note': { const h = editor.history[Number(b.dataset.k)]; noteFromPanel(noteOf(h)); break; }
      case 'h-clear': editor.history = []; save(); renderHistory(); render(); break;
      case 'a-go': editor.goTo(Number(b.dataset.k)); save(); render(); break;
      case 'a-undo': undo(); save(); render(); break;
      case 'a-redo': redo(); save(); render(); break;
      case 'a-clear': editor.actions = []; render(); break;
      case 'fav': toggleFav(FORMULAS[ui.formula].name); break;
    }
  });
  // Remember where the caret was in a formula field, for constants picked from the index.
  const noteCaret = e => {
    const t = e.target;
    if (t.classList?.contains('screen-field') && t.dataset.fvar !== undefined && ui.formula !== null && bookDetail.contains(t))
      lastField = { formula: ui.formula, name: t.dataset.fvar, start: t.selectionStart, end: t.selectionEnd };
  };
  for (const type of ['focusin', 'focusout', 'keyup', 'mouseup', 'input']) bookDetail.addEventListener(type, noteCaret);
  exprInput.addEventListener('focus', () => { lastField = null; });
  /* The computer by keyboard: F1 to F5 are the soft keys; ↑ ↓ Home End walk a list (or the
     fields of a formula), Enter opens, Backspace goes back; in the menu a digit opens its
     chapter, and in a list any letter starts a search with it. */
  formulaBook.addEventListener('keydown', e => {
    const t = e.target;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (/^F[1-5]$/.test(e.key)) {
      stop(); pressTermKey('f' + e.key[1]);
      // the row that had the focus went with its screen: the next key is still for the computer
      if (ui.book && document.activeElement === document.body) focusBook();
      return;
    }
    const walk = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8, Home: 'first', End: 'last' }[e.key];
    if (t.id === 'f-query') {
      if (e.key === 'ArrowDown') { stop(); term.sel = 0; markSel(true); }
      else if (e.key === 'Enter') { stop(); activateRow(term.sel); }
      return;
    }
    if (t.classList.contains('screen-field')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { stop(); moveSel(walk); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (walk !== undefined) {
      stop();
      if (term.view === 'list' && term.src === 'search' && walk === -1 && term.sel === 0) { $('f-query').focus(); return; }
      moveSel(walk);
      return;
    }
    if (e.key === 'Enter' && term.view !== 'form' && t.classList.contains('t-row')) { stop(); activateRow(Number(t.dataset.row)); return; }
    if (e.key === 'Backspace' && term.view !== 'menu') { stop(); termBack(); return; }
    if (term.view === 'menu' && /^[0-9]$/.test(e.key)) { stop(); activateRow((Number(e.key) + 9) % 10); return; }
    if ((term.view === 'menu' || term.view === 'list') && e.key.length === 1 && /\S/.test(e.key) && !/^[0-9]$/.test(e.key)) {
      stop();
      ui.formulaQuery = e.key;
      openList('search');
      const q = $('f-query'); q.value = e.key; q.setSelectionRange(1, 1);
    }
  });
  // A letter of the formula picks the unknown, like its own line.
  bookDetail.addEventListener('click', e => {
    const v = e.target.closest('.t-formula [data-v]');
    if (v) bookDetail.querySelector(`.f-var[data-target="${CSS.escape(v.dataset.v)}"]`)?.click();
  });
  // the computer's own keys: the same keycaps, the same sound
  formulaBook.querySelectorAll('[data-tk]').forEach(btn => {
    btn.addEventListener('mousedown', e => { e.preventDefault(); if (e.button === 0) sound.key(); });
    btn.addEventListener('click', () => pressTermKey(btn.dataset.tk));
  });
  termScreen.addEventListener('mousedown', e => { if (e.target === termScreen || e.target === bookDetail) e.preventDefault(); });
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('input', e => {
    const t = e.target;
    t.classList.remove('bad');
    if (t.id === 'f-query') { ui.formulaQuery = t.value; term.sel = 0; renderList(); return; }
    if (t.dataset.fvar !== undefined && ui.formula !== null) {
      typeValue(ui.formula, t.dataset.fvar, t.value);
      computeFormula(ui.formula);
      if (sheet?.form && sheet.i === ui.formula) { editor.finished = false; editor.message = ''; render(); }
      save();
    }
  });
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'f-target' && ui.formula !== null) {
      const st = formState(ui.formula);
      st.target = t.value;
      renderFormulaForm(ui.formula);
      return;
    }
    if (t.dataset.var !== undefined) {
      try { const q = parseQuantity(t.value); engine.setVar(t.dataset.var, q.value, q.unit?.text); save(); t.value = varText(t.dataset.var); render(); }
      catch (err) { t.classList.add('bad'); flash(err.message); }
    }
    if (t.dataset.func !== undefined) {
      const f = engine.funcs.get(t.dataset.func);
      try { engine.defineFunction(t.dataset.func, f.params, t.value); save(); }
      catch (err) { t.classList.add('bad'); flash(err.message); }
    }
  });
  formulaBook.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target.id === 'new-name' || e.target.id === 'new-value')) { e.preventDefault(); e.stopPropagation(); addVariable(); }
  }, true);

  /* ---------- use and age: what a photograph of a real one shows and a drawing leaves out ----------
     No two keys of a used machine are alike: each sits a hair off square in its socket and was
     moulded a shade lighter or darker, and the keys pressed most are rubbed smooth and glossy in
     the middle. The glass carries smudges and dust, and the plastic is never one even tone. A seeded
     random keeps all of it in the same place from one start to the next. */
  function weather() {
    let seed = 20261214;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const busy = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '+', '−', '×']);
    for (const key of document.querySelectorAll('.stage .key')) {
      key.style.setProperty('--k-rot', ((rnd() - .5) * .5).toFixed(2) + 'deg');
      key.style.setProperty('--k-tone', ((rnd() - .45) * .07).toFixed(3));
      const worn = busy.has(key.dataset.ins) || ['equals', 'clear', 'back'].includes(key.dataset.cmd);
      key.style.setProperty('--k-wear', worn ? (.05 + rnd() * .05).toFixed(3) : (rnd() * .02).toFixed(3));
    }
    const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return `url(${c.toDataURL()})`; };
    // fingerprints, a wiped arc and dust on the glass
    const smudge = canvas(640, 300, (g, w, h) => {
      for (let i = 0; i < 7; i++) {
        const x = rnd() * w, y = rnd() * h, r = 14 + rnd() * 26;
        g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI); g.scale(1, .72 + rnd() * .2);
        for (let k = r; k > 2; k -= 2.4) { g.strokeStyle = `rgba(255,255,255,${.013 + rnd() * .012})`; g.lineWidth = 1.1; g.beginPath(); g.ellipse(0, 0, k, k * .85, 0, 0, Math.PI * 2); g.stroke(); }
        g.restore();
      }
      for (let i = 0; i < 3; i++) {
        const x = rnd() * w, y = rnd() * h, r = 90 + rnd() * 160, a0 = rnd() * Math.PI * 2;
        g.strokeStyle = 'rgba(255,255,255,.011)'; g.lineWidth = 10 + rnd() * 14; g.lineCap = 'round';
        g.beginPath(); g.arc(x, y, r, a0, a0 + .5 + rnd() * .7); g.stroke();
      }
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${.05 + rnd() * .16})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, .35 + rnd() * rnd() * 1.3, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = .6; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rnd() * 8, y + rnd() * 8, x + (rnd() - .5) * 14, y + rnd() * 10); g.stroke(); }
    });
    // slow, uneven tone across a moulding
    const mottle = canvas(320, 320, (g, w, h) => {
      const n = 9, cell = document.createElement('canvas'); cell.width = cell.height = n;
      const cg = cell.getContext('2d');
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rnd(); cg.fillStyle = v > .5 ? `rgba(255,255,255,${(v - .5) * .09})` : `rgba(0,0,0,${(.5 - v) * .1})`; cg.fillRect(x, y, 1, 1); }
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.filter = 'blur(14px)';
      g.drawImage(cell, -20, -20, w + 40, h + 40);
    });
    document.body.style.setProperty('--smudge', smudge);
    document.body.style.setProperty('--mottle', mottle);
  }
  weather();

  /* ---------- looks: the calculator's colour, the desk's surface, the notebook's paper, the sound ---------- */
  function setPaper(name) {
    ui.paper = PAPERS.includes(name) ? name : 'white';
    document.body.dataset.paper = ui.paper;
  }
  const DESKS = ['walnut', 'oak', 'cherry', 'teak', 'leather', 'leather-brown', 'concrete', 'linen', 'wool'];
  const looks = $('looks'), looksBtn = $('looks-btn');
  function setDesk(name) {
    ui.desk = DESKS.includes(name) ? name : 'walnut';
    document.body.dataset.desk = ui.desk;
    looks.querySelectorAll('[data-desk]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.desk === ui.desk)));
    texTile = parseFloat(getComputedStyle(document.body).getPropertyValue('--desk-size')) || 768;
    paint();
  }
  function renderLooks() {
    looks.querySelectorAll('[data-skin]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.skin === ui.skin)));
    looks.querySelectorAll('[data-desk]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.desk === ui.desk)));
    looks.querySelectorAll('[data-paper]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.paper === ui.paper)));
    $('looks-sound').checked = ui.sound;
    $('looks-tips').checked = ui.tips;
  }
  function showLooks(on) {
    looks.hidden = !on;
    looksBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      // The card lies above everything on the desk, its corner by the button that opened it.
      const b = looksBtn.getBoundingClientRect();
      looks.style.left = Math.round(Math.max(8, Math.min(b.left, window.innerWidth - looks.offsetWidth - 8))) + 'px';
      looks.style.bottom = Math.round(Math.max(8, window.innerHeight - b.top + 8)) + 'px';
      renderLooks();
      if (!calm.matches) looks.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 170, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  }
  $('shapes').addEventListener('mousedown', e => e.preventDefault());
  $('shapes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setShape(b.dataset.shape); });
  looksBtn.addEventListener('click', () => showLooks(looks.hidden));
  looks.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
  looks.addEventListener('click', e => {
    const skin = e.target.closest('button[data-skin]'), desk = e.target.closest('button[data-desk]');
    const paper = e.target.closest('button[data-paper]');
    if (skin) setSkin(skin.dataset.skin);
    else if (desk) setDesk(desk.dataset.desk);
    else if (paper) setPaper(paper.dataset.paper);
    else return;
    renderLooks();
    save();
  });
  $('looks-sound').addEventListener('change', e => { ui.sound = e.target.checked; save(); sound.key(); });
  $('looks-tips').addEventListener('change', e => { ui.tips = e.target.checked; hideTip(); save(); });
  document.addEventListener('pointerdown', e => { if (!looks.hidden && !e.target.closest('#looks, #looks-btn')) showLooks(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !looks.hidden) { e.stopPropagation(); showLooks(false); } }, true);

  /* ---------- tooltips: slips of paper tape instead of the system's ----------
     A slip is there for whoever stops to ask, and never in the way of work:
     - it opens only once the mouse has rested on the control, and later for one already read a few times;
     - not while a button is held, a note is being written or a key was just pressed, nor on
       a control that was just clicked, until the mouse leaves it and comes back;
     - it lies beside the control and never over a display, the open note or the field in use;
       with no such place it does not open;
     - it goes away by itself, and "הסברים מרחפים" in the looks turns them all off. */
  const TIP_REST = 750, TIP_KNOWN = 1800, TIP_READS = 3, TIP_QUIET = 2500;
  let tipSpent = null, lastKey = -TIP_QUIET, tipAt = null;
  const tip = $('tip');
  let tipFor = null, tipTimer = 0;
  // The title stays the element's accessible description; only the system bubble is replaced.
  function adoptTitle(el) {
    if (el.hasAttribute('title')) {
      const t = el.getAttribute('title');
      el.removeAttribute('title');
      if (t) { el.dataset.tip = t; if (!el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', t); }
    }
    return el.dataset.tip;
  }
  function placeTip(el) {
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, gap = 10;
    tip.style.setProperty('--tilt', ((r.left * 7 + r.top * 3) % 13 / 10 - .6).toFixed(2) + 'deg');
    const keep = [...document.querySelectorAll('#screen, #term-screen, .nb-item.selected, #nb-format, input:focus')]
      .filter(k => k.offsetWidth).map(k => k.getBoundingClientRect());
    const cx = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)), cy = r.top + r.height / 2 - h / 2;
    const spot = [[cx, r.top - h - gap], [cx, r.bottom + gap], [r.right + gap, cy], [r.left - w - gap, cy]].find(([x, y]) =>
      x >= 6 && y >= 6 && x + w <= window.innerWidth - 6 && y + h <= window.innerHeight - 6
      && !keep.some(k => x < k.right && x + w > k.left && y < k.bottom && y + h > k.top));
    if (!spot) return false;
    tip.style.left = Math.round(spot[0]) + 'px';
    tip.style.top = Math.round(spot[1]) + 'px';
    return true;
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.classList.remove('on');
  }
  function waitForTip(el) {
    clearTimeout(tipTimer);
    const text = el.dataset.tip, seen = ui.tipsSeen[text] || 0;
    tipTimer = setTimeout(() => {
      if (tipFor !== el || !el.isConnected || !ui.tips || notebook.isEditing() || performance.now() - lastKey < TIP_QUIET) return;
      tip.textContent = text;
      if (!placeTip(el)) return;
      tip.classList.add('on');
      ui.tipsSeen[text] = seen + 1;
      if (seen < TIP_READS) save();
      tipTimer = setTimeout(hideTip, 2500 + text.length * 60);
    }, seen >= TIP_READS ? TIP_KNOWN : TIP_REST);
  }
  document.addEventListener('mouseover', e => {
    const el = e.target.closest?.('[title], [data-tip]');
    if (el !== tipSpent) tipSpent = null;
    if (el === tipFor) return;
    hideTip();
    if (!el || !adoptTitle(el) || el === tipSpent || e.buttons) return;
    tipFor = el;
    waitForTip(el);
  });
  // the wait starts over as long as the mouse is on its way somewhere
  document.addEventListener('mousemove', e => {
    const moved = !tipAt || Math.hypot(e.screenX - tipAt[0], e.screenY - tipAt[1]) > 3;
    if (moved) tipAt = [e.screenX, e.screenY];
    if (moved && tipFor && !tip.classList.contains('on')) waitForTip(tipFor);
  }, { passive: true });
  document.addEventListener('mouseout', e => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('mousedown', e => { hideTip(); tipSpent = e.target.closest?.('[title], [data-tip]') || null; }, true);
  document.addEventListener('keydown', () => { lastKey = performance.now(); hideTip(); }, true);
  document.addEventListener('wheel', hideTip, { capture: true, passive: true });
  window.addEventListener('blur', hideTip);

  /* ---------- start ---------- */
  const versionLabel = $('app-version');
  if (typeof window.desktop?.version === 'string' && window.desktop.version) {
    versionLabel.textContent = 'v' + window.desktop.version;
    versionLabel.hidden = false;
    versionLabel.nextElementSibling.hidden = false;
  }
  load();
  preferredScale = ui.scale;
  setSkin(ui.skin);
  setDesk(ui.desk);
  setPaper(ui.paper);
  if (ui.book) { formulaBook.hidden = false; renderFormulas(); document.querySelectorAll('[data-cmd="formulas"]').forEach(b => b.setAttribute('aria-pressed', 'true')); }
  stage.classList.toggle('sci', ui.sci);
  stage.classList.toggle('notes', ui.notes);
  notebook.setOpen(ui.notes);
  stage.classList.toggle('book', ui.book);
  showShape();
  setExtra(ui[widthKey()]);
  render();
  for (const u of UNITS) if (u.key !== 'machine') { u.el.hidden = !isOpen(u.key); u.el.inert = !isOpen(u.key); }
  placeDesk();
  focusExpr();
  window.desktop?.ready?.();
  const relayout = () => { if (!motion) { sizeSideUnits(); settle(); } };
  window.addEventListener('load', relayout);
  if (document.fonts) document.fonts.ready.then(relayout);
  // The first time a closed unit is drawn costs its fonts, textures and layout. Pay that once,
  // unseen, while the desk is idle, so the first docking does not stutter.
  function warmUp() {
    const cold = UNITS.filter(u => u.key !== 'machine' && u.el.hidden && !isOpen(u.key));
    if (!cold.length || motion) return;
    if (cold.some(u => u.el === formulaBook)) renderFormulas();
    sound.warm();
    // and the blow's effects, which are set up the first time they play
    if (!calm.matches) {
      screen.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.999)' }], { duration: 48 });
      for (const key of document.querySelectorAll('.stage .key')) key.animate([{ translate: '0 0' }, { translate: '0 0' }], { duration: 48, composite: 'add' });
    }
    // Drawn for three frames at 1% opacity inside the window: hidden or off-screen layers are never painted.
    const s0 = poses.get('machine')?.s || 1;
    for (const u of cold) { u.el.style.opacity = '.01'; u.el.style.transform = `translate3d(0,0,0) scale(${s0}) rotate(.02deg)`; u.el.hidden = false; }
    // The units on the desk are tilted and squashed by a hair too: the first blow tilts them, and
    // a layer's first tilt makes the browser draw it all again (without subpixel text), which
    // would otherwise cost the frame of the blow.
    const warm = UNITS.filter(u => !cold.includes(u) && shown(u));
    for (const u of warm) u.el.style.transform += ' rotate(.02deg) scale(1.0005, .9995)';
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const u of cold) {
        u.el.style.opacity = '';
        if (!isOpen(u.key) && !poses.has(u.key)) u.el.hidden = true;
      }
      paint(performance.now());
    })));
  }
  (window.requestIdleCallback || (f => setTimeout(f, 600)))(warmUp, { timeout: 1500 });
})();
