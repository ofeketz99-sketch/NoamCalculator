(function () {
  'use strict';
  const { Engine, Editor, formatNumber, CONSTANTS, CalcError } = Noam;
  const { CATEGORIES, FORMULAS, CONSTANT_LIST, FUNCTION_LIST } = NoamFormulas;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const stage = $('stage'), machine = $('machine'), screen = $('screen'), panel = $('panel'), panelBody = $('panel-body');
  const exprInput = $('expr'), exprLine = $('expr-line'), hint = $('hint'), digits = $('digits'), notebookEl = $('notebook');

  const formulaBook = $('formula-book'), bookDetail = $('book-detail'), tapeButton = $('printed-tape');
  const engine = new Engine();
  const editor = new Editor(engine);
  const STORE = 'noam.state.v2';
  const SKINS = ['ivory', 'espresso', 'mocha', 'sage'];
  const ui = { sci: false, notes: false, book: false, skin: 'ivory', panel: null, formula: null, entry: null, desk: 'walnut', formulaCat: 'math', formulaQuery: '', forms: {}, flash: null, historyIndex: -1 };

  /* ---------- persistence ---------- */
  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { saved = null; }
    if (!saved) { ['x', 'y', 'A', 'B'].forEach(n => engine.vars.set(n, 0)); return; }
    engine.angle = saved.angle === 'RAD' ? 'RAD' : 'DEG';
    engine.ans = Number(saved.ans) || 0;
    editor.decimals = saved.decimals || 'F';
    editor.memory = Number(saved.memory) || 0;
    editor.history = Array.isArray(saved.history) ? saved.history : [];
    (saved.vars || []).forEach(([k, v]) => engine.vars.set(k, Number(v)));
    (saved.funcs || []).forEach(f => { try { engine.defineFunction(f.name, f.params, f.source); } catch { /* skip broken */ } });
    ui.sci = !!saved.sci;
    ui.notes = !!saved.notes;
    if (SKINS.includes(saved.skin)) ui.skin = saved.skin;
    if (typeof saved.desk === 'string') ui.desk = saved.desk;
    ui.book = !!saved.book;
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        angle: engine.angle, ans: engine.ans, decimals: editor.decimals, memory: editor.memory,
        history: editor.history.slice(0, 80), vars: [...engine.vars],
        funcs: [...engine.funcs].map(([name, f]) => ({ name, params: f.params, source: f.source })),
        sci: ui.sci, notes: ui.notes, book: ui.book, skin: ui.skin, desk: ui.desk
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
      (small.length ? `<span class="exp">${small.map(c => cellSVG(c.ch, c.mark)).join('')}</span>` : '');
    const units = main.length + small.length * 0.46 + (small.length ? 0.2 : 0);
    const width = digits.clientWidth || 480;
    const h = Math.max(26, Math.min(62, width / Math.max(units, 1) / 0.75));
    digits.style.setProperty('--h', h.toFixed(1) + 'px');
    digits.setAttribute('aria-label', text.replace('ᴇ', 'E'));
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
    let text = '', error = false, template = null;
    if (editor.error) { text = editor.error; error = true; }
    else if (ui.flash && ui.flash.until > Date.now()) text = ui.flash.text;
    else if (editor.message) text = editor.message;
    else if (!editor.finished) {
      text = equationHint(editor.text);
      if (!text) {
        const h = functionHint(openFunctionBefore(editor.text.slice(0, editor.selEnd)));
        if (h) [template, text] = h;
      }
    }
    hint.innerHTML = (template ? `<code dir="ltr">${esc(template)}</code>  ` : '') + esc(text);
    hint.classList.toggle('error', error);
  }
  function flash(text) {
    ui.flash = { text, until: Date.now() + 1800 };
    renderHint();
    setTimeout(renderHint, 1850);
  }

  /* ---------- main render ---------- */
  function render() {
    if (exprInput.value !== editor.text) exprInput.value = editor.text;
    if (document.activeElement === exprInput) {
      try { exprInput.setSelectionRange(editor.selStart, editor.selEnd); } catch { /* detached */ }
    }
    exprLine.classList.toggle('finished', editor.finished && !!editor.result);
    renderDigits(editor.readout());
    $('ann-mem').classList.toggle('on', editor.memory !== 0);
    $('ann-angle').textContent = engine.angle;
    $('ann-angle').classList.add('on');
    $('ann-fix').textContent = editor.decimals === 'F' ? 'FIX' : `FIX ${editor.decimals}`;
    $('ann-fix').classList.toggle('on', editor.decimals !== 'F');
    $('ann-sci').classList.toggle('on', ui.sci);
    renderSwitch($('angle-switch'), engine.angle);
    renderSwitch($('fix-switch'), editor.decimals);
    renderSwitch($('note-switch'), ui.notes ? 'on' : 'off');
    renderSwitch($('skin-switch'), ui.skin);
    renderHint();
    renderTape();
  }
  function renderTape() {
    const lines = editor.history.filter(h => h.result !== undefined).slice(0, 2).reverse().map(h => `${h.expr} = ${h.result}`);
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
    try { exprInput.setSelectionRange(editor.selStart, editor.selEnd); } catch { /* ignore */ }
  }
  function syncCaret() {
    if (document.activeElement === exprInput) editor.setCaret(exprInput.selectionStart, exprInput.selectionEnd);
  }

  /* ---------- keypad ---------- */
  function insideCall(text) { return openFunctionBefore(text) !== null; }
  function insert(ins, kind) {
    syncCaret();
    if (ins === ',' && !insideCall(editor.text.slice(0, editor.selEnd))) { ins = '.'; kind = 'digit'; }
    editor.insert(ins, kind);
  }
  function equals() {
    const run = editor.equals();
    if (run) {
      ui.historyIndex = -1;
      if (ui.panel === 'vars' || ui.panel === 'history') renderPanel();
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
      case 'print': printToNotebook(); break;
      case 'vars': togglePanel('vars'); break;
      case 'formulas': setBook(!ui.book); break;
    }
  }
  function fieldKey(field, ins, cmd) {
    const s = field.selectionStart, e = field.selectionEnd;
    if (field.readOnly) return;
    if (ins !== undefined) field.setRangeText(ins === '.' ? '.' : ins, s, e, 'end');
    else if (cmd === 'back') { if (s === e && s > 0) field.setRangeText('', s - 1, s, 'end'); else field.setRangeText('', s, e, 'end'); }
    else if (cmd === 'clear') field.value = '';
    else if (cmd === 'negate') field.setRangeText('−', s, e, 'end');
    else if (cmd === 'left' || cmd === 'right') { const p = Math.max(0, Math.min(field.value.length, s + (cmd === 'left' ? -1 : 1))); field.setSelectionRange(p, p); return; }
    else if (cmd === 'equals') { nextField(field); return; }
    else return;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function nextField(field) {
    const surface = field.closest('#formula-book') ? bookDetail : panelBody;
    const fields = [...surface.querySelectorAll('.screen-field:not([readonly])')];
    const next = fields[fields.indexOf(field) + 1];
    if (next) next.focus(); else { field.blur(); field.dispatchEvent(new Event('change', { bubbles: true })); focusExpr(); }
  }
  function pressFlash(btn) {
    if (!btn) return;
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 110);
  }
  document.querySelectorAll('.key').forEach(btn => {
    btn.addEventListener('mousedown', e => e.preventDefault());
    btn.addEventListener('click', () => {
      const { ins, kind = 'value', cmd } = btn.dataset;
      const field = activeField();
      if (field && cmd !== 'sci' && cmd !== 'print' && cmd !== 'vars' && cmd !== 'formulas') {
        fieldKey(field, ins, cmd);
        return;
      }
      if (ins !== undefined) insert(ins, kind);
      else command(cmd);
      save();
      render();
      focusExpr();
    });
  });

  /* ---------- keyboard ---------- */
  const keyButton = (ins, cmd) => document.querySelector(ins !== undefined ? `.key[data-ins="${CSS.escape(ins)}"]` : `.key[data-cmd="${cmd}"]`);
  function keyAction(e, target) {
    let ch = e.key;
    if (/[֐-׿]/.test(ch) && /^Key[A-Z]$/.test(e.code)) ch = e.code[3].toLowerCase();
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
    if (ch === '/' && /(^|[^A-Za-z])d²?$/.test(editor.text.slice(0, editor.selEnd)) && !editor.finished) return () => insert('/', 'value');
    const ops = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^' };
    if (ops[ch]) return run(() => insert(ops[ch], 'op'), keyButton(ops[ch]));
    if (ch === '=') {
      return /[A-Za-zα-ωΑ-Ω]/.test(editor.text) && !editor.finished ? () => insert('=', 'op') : run(equals, keyButton(undefined, 'equals'));
    }
    if (ch === '%' || ch === '!') return run(() => insert(ch, 'post'), keyButton(ch));
    if (ch === ' ') return () => {};
    return () => insert(ch, 'value');
  }
  function recallHistory(step) {
    const items = editor.history.filter(h => h.expr);
    if (!items.length) return;
    ui.historyIndex = Math.max(-1, Math.min(items.length - 1, ui.historyIndex + step));
    if (ui.historyIndex < 0) { editor.clearAll(); return; }
    editor.clearAll();
    editor.setText(items[ui.historyIndex].expr);
  }
  document.addEventListener('keydown', e => {
    if (notebook.handleKey(e)) return;
    const t = e.target;
    if (t.isContentEditable) return;
    if (e.key === 'Escape' && ui.book && (formulaBook.contains(t) || !ui.panel)) { e.preventDefault(); setBook(false); return; }
    if ((t === tapeButton || formulaBook.contains(t) || t.dataset?.cmd === 'formulas') && (t.tagName === 'BUTTON' || t.type === 'radio') && ['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (e.key === 'Escape' && ui.panel) { e.preventDefault(); closePanel(); return; }
    if (t.classList && t.classList.contains('screen-field')) {
      if (e.key === 'Enter') { e.preventDefault(); nextField(t); }
      return;
    }
    if ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t !== exprInput) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'c' && !(t === exprInput && exprInput.selectionStart !== exprInput.selectionEnd)) { e.preventDefault(); copyResult(); }
      return;
    }
    if (e.altKey) return;
    if (t === exprInput && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const action = keyAction(e, t);
    if (!action) return;
    e.preventDefault();
    syncCaret();
    action();
    save();
    render();
    focusExpr();
  });
  /* Pasted or IME text: use the calculator's own operator signs. */
  const normalize = s => s.replace(/\*/g, '×').replace(/\/(?!d[A-Za-z])/g, '÷').replace(/-/g, '−');
  exprInput.addEventListener('input', () => {
    const raw = exprInput.value, caret = exprInput.selectionStart;
    const value = normalize(raw);
    if (value !== raw) { exprInput.value = value; exprInput.setSelectionRange(caret, caret); }
    editor.setText(value, exprInput.selectionStart, exprInput.selectionEnd);
    render();
  });
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === exprInput) { editor.setCaret(exprInput.selectionStart, exprInput.selectionEnd); renderHint(); }
  });
  function copyResult() {
    if (editor.error) return;
    const text = formatNumber(editor.value(), editor.decimals);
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
      save();
      render();
      if (ui.panel) renderPanel();
      if (ui.book && ui.formula !== null) computeFormula(ui.formula);
    });
  }
  bindSwitch($('angle-switch'), () => engine.angle, v => { engine.angle = v; });
  bindSwitch($('fix-switch'), () => editor.decimals, v => { editor.decimals = v; });
  bindSwitch($('note-switch'), () => (ui.notes ? 'on' : 'off'), v => setNotes(v === 'on'));
  bindSwitch($('skin-switch'), () => ui.skin, v => setSkin(v));
  function setSkin(skin) {
    ui.skin = SKINS.includes(skin) ? skin : 'ivory';
    document.body.dataset.skin = ui.skin;
  }

  /* ---------- desk layout: the units, where they stand and how they dock ---------- */
  const sciModule = $('sci-module');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const PAD = { l: 40, r: 40, t: 22, b: 50 };   // desk margin around everything
  const PRINTER = 82;                            // the paper roll above the case: side units line up with the case top
  const PANEL_HEIGHT = 340;
  const UNITS = [
    { key: 'sci', el: sciModule, side: 'left' },
    { key: 'machine', el: machine },
    { key: 'notes', el: notebookEl, side: 'right' },
    { key: 'book', el: formulaBook, side: 'right' }
  ];
  // Space in front of a unit, box to box. The notebook's spiral reaches 10px into its gap.
  const GAP = { machine: 28, notes: 40, book: 28 };
  const unitOf = key => UNITS.find(u => u.key === key);
  const isOpen = key => key === 'machine' || (key === 'sci' ? ui.sci : key === 'notes' ? ui.notes : ui.book);
  const shown = u => !u.el.hidden;
  const desk = $('desk');
  let panelTarget = 0, panelMotion = null, preferredScale = 1, deskX = 0;

  function layout() {
    const machineH = machine.offsetHeight - (panel.hidden ? 0 : panel.offsetHeight) + panelTarget;
    const pos = {};
    let x = PAD.l, first = true, bottom = PAD.t + machineH;
    for (const u of UNITS) {
      if (!isOpen(u.key)) continue;
      if (!first) x += GAP[u.key] ?? 28;
      first = false;
      const y = u.key === 'machine' ? PAD.t : PAD.t + PRINTER;
      pos[u.key] = { x, y };
      x += u.el.offsetWidth;
      if (u.key !== 'machine') bottom = Math.max(bottom, y + u.el.offsetHeight);
    }
    return { pos, w: x + PAD.r, h: bottom + PAD.b };
  }
  // Side units stand exactly as tall as the case, so their tops and bottoms share its lines.
  function sizeSideUnits() {
    const h = machine.offsetHeight - (panel.hidden ? 0 : panel.offsetHeight) - PRINTER;
    if (h > 200) stage.style.setProperty('--side-h', h + 'px');
    // The solar window on the scientific unit is exactly as tall as the display.
    const d = machine.querySelector('.window').offsetHeight - (panel.hidden ? 0 : panel.offsetHeight);
    if (d > 60) stage.style.setProperty('--display-h', d + 'px');
  }
  function targetsFor(lay, cw, ch) {
    const s = Math.min(1, cw / lay.w, ch / lay.h);
    const tx = (cw - lay.w * s) / 2, ty = Math.max(0, (ch - lay.h * s) / 2);
    const out = {};
    for (const [key, p] of Object.entries(lay.pos)) out[key] = { x: tx + p.x * s, y: ty + p.y * s, s, a: 0 };
    return out;
  }

  /* Drawing: every unit is placed by one transform, written once per frame. */
  const poses = new Map();   // key → { x, y, s, a }: where the unit stands, before any shake
  const shakes = [];         // short damped wobbles after an impact
  function shakeOf(key, now) {
    let dx = 0, dy = 0, da = 0;
    for (const k of shakes) {
      if (k.key !== key) continue;
      const t = (now - k.t0) / 1000;
      if (t < 0) continue;
      const v = Math.exp(-t / k.decay) * Math.sin(t * Math.PI * 2 / k.period);
      dx += k.dir * k.amp * v; dy -= Math.abs(v) * k.lift; da += k.dir * k.rot * v;
    }
    return { dx, dy, da };
  }
  function paint(now = performance.now()) {
    for (let i = shakes.length - 1; i >= 0; i--) if (now - shakes[i].t0 > shakes[i].decay * 6000) shakes.splice(i, 1);
    for (const u of UNITS) {
      const p = poses.get(u.key);
      if (!p || !shown(u)) continue;
      const { dx, dy, da } = shakeOf(u.key, now), a = p.a + da;
      let t = `translate3d(${(p.x + dx).toFixed(2)}px,${(p.y + dy).toFixed(2)}px,0) scale(${p.s.toFixed(4)})`;
      // Tilt about the middle of the unit's foot, as a box sliding on a desk would.
      if (Math.abs(a) > .001) {
        const cx = u.el.offsetWidth / 2, cy = u.el.offsetHeight;
        t += ` translate(${cx}px,${cy}px) rotate(${a.toFixed(3)}deg) translate(${-cx}px,${-cy}px)`;
      }
      u.el.style.transform = t;
    }
    desk.style.transform = `translate3d(${(((deskX % 768) + 768) % 768 - 768).toFixed(1)}px,0,0)`;
    return shakes.length > 0;
  }
  // Without a motion running: stand where the current window size puts everything.
  function settle() {
    const target = targetsFor(layout(), window.innerWidth, window.innerHeight);
    for (const u of UNITS) if (target[u.key]) poses.set(u.key, target[u.key]);
    paint();
    renderDigits(editor.readout());
  }

  /* The native window. fit: one jump at start-up; plan + step: an animated change. */
  function fitNow() {
    sizeSideUnits();
    const lay = layout();
    if (window.desktop?.fitWindow) {
      const anchorX = (lay.pos.machine.x + machine.offsetWidth / 2);
      try { window.desktop.fitWindow({ width: lay.w, height: lay.h, anchorX, anchorY: lay.pos.machine.y, previousAnchorX: null, previousAnchorY: null, preferredScale }); }
      catch { /* the browser keeps its viewport */ }
    }
    if (!motion) settle();
  }
  function planNative(lay, keep) {
    const here = { width: window.innerWidth, height: window.innerHeight };
    let plan = null;
    if (window.desktop?.planWindow) {
      try { plan = window.desktop.planWindow({ width: lay.w, height: lay.h, keep, preferredScale }); } catch { plan = null; }
    }
    if (!plan || !plan.from || !plan.to) return { native: false, cw0: here.width, ch0: here.height, cw1: here.width, ch1: here.height, shift: 0 };
    return { native: true, cw0: here.width, ch0: here.height, cw1: plan.to.width, ch1: plan.to.height,
      // How far the left edge moves on screen: the desk under everything stays where it is.
      shift: Number.isFinite(plan.dx) ? -plan.dx : keep === 'right' ? plan.to.width - plan.from.width : 0 };
  }

  /* ---------- docking ----------
     A unit opening slides in from its own side while the window keeps its size,
     strikes whatever stands nearest (the calculator or the open notebook) and then
     shoves it aside. The window grows on the far side as it is pushed: everything
     makes room for itself. Closing, the unit is pulled out the way it came and the
     window shrinks after it. Each frame places the units by how far the window has
     actually grown, so what is drawn always matches the window it is drawn in.
     A change in mid-flight starts from wherever everything is: nothing jumps. */
  let motion = null, rafId = 0;
  const ease = {
    shove: k => k * (.35 + .65 * k),                 // gathers speed until it hits
    push: k => 1 - Math.pow(1 - k, 2.2),             // momentum spent against the desk
    pull: k => k * k * k,                            // pulled out, faster and faster
    swing: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpPose = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t), a: lerp(a.a || 0, b.a || 0, t) });
  const clamp01 = v => Math.min(1, Math.max(0, v));
  // The open unit a side unit leans against: towards the calculator.
  function innerNeighbour(key) {
    const order = UNITS.map(u => u.key), i = order.indexOf(key);
    const side = unitOf(key).side;
    for (let j = side === 'left' ? i + 1 : i - 1; j >= 0 && j < order.length; j += side === 'left' ? 1 : -1) {
      if (isOpen(order[j])) return order[j];
    }
    return 'machine';
  }

  function startMotion(change = {}) {
    const now = performance.now();
    sizeSideUnits();
    const lay = layout();
    const changing = change.key ? unitOf(change.key) : null;
    const keep = changing ? changing.side : 'left';
    const plan = planNative(lay, keep);
    const target = targetsFor(lay, plan.cw1, plan.ch1);
    const start = {};
    for (const u of UNITS) if (shown(u) && poses.has(u.key)) start[u.key] = { ...poses.get(u.key) };
    if (!start.machine) start.machine = target.machine;

    const m = { t0: now, plan, target, start, phase: 'push', enter: null, leaving: [], lastStep: -1, done: change.done,
      deskFrom: deskX, ending: 0 };

    // Opening: first the slide that ends against the neighbour, then the push.
    if (changing && change.opening) {
      const nb = innerNeighbour(changing.key), base = start[nb] || target[nb], s0 = base.s;
      const touch = { x: base.x + (lay.pos[changing.key].x - lay.pos[nb].x) * s0, y: base.y + (lay.pos[changing.key].y - lay.pos[nb].y) * s0, s: s0, a: 0 };
      const dir = changing.side === 'left' ? -1 : 1;
      let from = start[changing.key], fresh = false;
      if (!from) {
        fresh = true;
        // Just out of sight, beyond the window's edge on the unit's own side.
        const width = changing.el.offsetWidth * s0;
        from = { x: dir > 0 ? Math.max(plan.cw0 + 24, touch.x + 24) : Math.min(-width - 24, touch.x - 24), y: touch.y, s: s0, a: dir * 2.4 };
      }
      m.start[changing.key] = touch;
      if ((from.x - touch.x) * dir > 12) {
        m.enter = { key: changing.key, from, touch, dir, fresh, dist: Math.abs(from.x - touch.x) };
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
    const moved = Math.max(1, ...Object.keys(target).map(k => m.start[k] ? Math.abs(target[k].x - m.start[k].x) : 0),
      Math.abs(plan.cw1 - plan.cw0), Math.abs(plan.ch1 - plan.ch0));
    m.dur = change.duration || (m.leaving.length && !m.enter && !(changing && change.opening)
      ? Math.min(620, 340 + moved * .32) : Math.min(820, 440 + moved * .5));
    m.curve = change.curve || (m.leaving.length && !(changing && change.opening) ? ease.swing : ease.push);
    // The unit arrives faster than the push it hands on: two masses share its momentum.
    if (m.enter) {
      const pushSpeed = 2.2 * moved / m.dur;           // px per ms at the start of the push
      const arrival = Math.max(.9, pushSpeed * 1.7);
      // A unit coming from outside starts far enough out to be at full speed when it strikes,
      // even when only the last few pixels of its run are inside the window.
      if (m.enter.fresh) {
        const run = arrival * 110 / 1.65;
        if (m.enter.dist < run) { m.enter.from.x = m.enter.touch.x + m.enter.dir * run; m.enter.dist = run; }
      }
      m.enter.dur = Math.min(360, Math.max(70, 1.65 * m.enter.dist / arrival));
    }
    for (const l of m.leaving) {
      // Out past the edge of the window it ends in.
      const nbEnd = target[l.nb] || m.start[l.nb], nbStart = m.start[l.nb] || nbEnd;
      const endX = l.from.x + (nbEnd.x - nbStart.x), width = unitOf(l.key).el.offsetWidth * l.from.s;
      l.out = l.dir > 0 ? Math.max(0, plan.cw1 + 30 - endX) : Math.min(0, -width - 30 - endX);
    }
    if (calm.matches) {
      if (plan.native) window.desktop.stepWindow(1);
      motion = null;
      deskX = m.deskFrom + plan.shift;
      finishMotion(m);
      return;
    }
    if (m.phase === 'push') m.tPush = now;
    motion = m;
    wake();
  }

  function wake() { if (!rafId) rafId = requestAnimationFrame(tick); }
  function tick(now) {
    rafId = 0;
    let busy = false;
    if (motion) busy = stepMotion(motion, now);
    if (paint(now)) busy = true;
    if (busy) wake();
  }

  function stepMotion(m, now) {
    if (m.phase === 'slide') {
      const k = clamp01((now - m.t0) / m.enter.dur), e = ease.shove(k);
      poses.set(m.enter.key, { ...lerpPose(m.enter.from, m.enter.touch, e), a: m.enter.from.a * (1 - e) });
      for (const [key, p] of Object.entries(m.start)) if (key !== m.enter.key) poses.set(key, p);
      if (k < 1) return true;
      impact(m.enter.dir, m.enter.key, now);
      m.phase = 'push';
      // The push began the moment the unit touched, not at this frame: no standstill at the blow.
      m.tPush = m.t0 + m.enter.dur;
    }
    const k = clamp01((now - m.tPush) / m.dur), e = m.curve(k);
    // A native window takes a frame to answer, so it is asked one frame ahead.
    const ahead = m.plan.native ? m.curve(clamp01((now + 16 - m.tPush) / m.dur)) : e;
    if (m.plan.native && ahead !== m.lastStep) { m.lastStep = ahead; window.desktop.stepWindow(ahead); }
    // Progress as the window really is in this frame, so content and window stay together.
    let w = e;
    if (m.plan.native) {
      const dw = m.plan.cw1 - m.plan.cw0, dh = m.plan.ch1 - m.plan.ch0;
      if (Math.abs(dw) >= 2) w = clamp01((window.innerWidth - m.plan.cw0) / dw);
      else if (Math.abs(dh) >= 2) w = clamp01((window.innerHeight - m.plan.ch0) / dh);
    }
    for (const [key, to] of Object.entries(m.target)) poses.set(key, lerpPose(m.start[key] || to, to, w));
    for (const l of m.leaving) {
      const nbStart = m.start[l.nb], nbNow = poses.get(l.nb) || nbStart;
      const tug = Math.sin(Math.min(1, k / .22) * Math.PI) * 6 * (1 - k);
      poses.set(l.key, { x: l.from.x + (nbNow.x - nbStart.x) + l.out * ease.pull(k) - l.dir * tug, y: l.from.y + (nbNow.y - nbStart.y),
        s: l.from.s, a: l.dir * 2.4 * ease.pull(k) });
    }
    deskX = m.deskFrom + m.plan.shift * w;
    if (k < 1) return true;
    // The window may still be catching up with its last step.
    const arrived = !m.plan.native || (Math.abs(window.innerWidth - m.plan.cw1) <= 1 && Math.abs(window.innerHeight - m.plan.ch1) <= 1);
    if (!arrived && (m.ending ||= now) && now - m.ending < 300) return true;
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
      }
      u.el.inert = !isOpen(u.key);
    }
    settle();
    m.done?.();
    if (notebook.isOpen()) notebook.resize();
  }

  /* The blow: the units struck give way and wobble, every key rattles in its
     socket, the display flickers and the paper tape swings. */
  function impact(dir, source, now) {
    const push = -dir;
    for (const u of UNITS) {
      if (!shown(u) || !poses.has(u.key)) continue;
      if (u.key === source) shakes.push({ key: u.key, t0: now, dir: dir, amp: 2.5, lift: 0, rot: .25, decay: .07, period: .16 });
      else shakes.push({ key: u.key, t0: now, dir: push, amp: u.key === 'machine' ? 5 : 3, lift: 1.5, rot: u.key === 'machine' ? .45 : .3, decay: .1, period: .19 });
    }
    for (const key of document.querySelectorAll('.stage .key')) {
      if (unitOf(source).el.contains(key)) continue;
      const lift = 1 + Math.random() * 2.2;
      key.animate([
        { translate: '0 0' }, { translate: `${(push * .6).toFixed(1)}px ${-lift.toFixed(1)}px`, offset: .3 }, { translate: '0 .5px', offset: .6 }, { translate: '0 0' }
      ], { duration: 240 + Math.random() * 140, delay: Math.random() * 60, easing: 'ease-out', composite: 'add' });
    }
    screen.animate([
      { filter: 'none' }, { filter: 'brightness(1.6)', offset: .08 }, { filter: 'brightness(.55)', offset: .22 },
      { filter: 'brightness(1.2)', offset: .4 }, { filter: 'brightness(.88)', offset: .6 }, { filter: 'none' }
    ], { duration: 420 });
    tapeButton.animate([
      { rotate: '0deg' }, { rotate: `${push * 6}deg`, offset: .2 }, { rotate: `${-push * 3.5}deg`, offset: .45 },
      { rotate: `${push * 1.5}deg`, offset: .7 }, { rotate: '0deg' }
    ], { duration: 950, easing: 'ease-in-out', composite: 'add' });
  }

  window.addEventListener('resize', () => {
    if (motion) return;   // our own change: the running motion places everything
    settle();
    // Only a genuine user resize changes the preferred size.
    const p = poses.get('machine');
    if (p && window.desktop) preferredScale = p.s;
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

  function setNotes(on) {
    if (ui.notes === on) return;
    ui.notes = on;
    stage.classList.toggle('notes', on);
    save();
    renderSwitch($('note-switch'), on ? 'on' : 'off');
    if (on && !notebook.isOpen()) notebook.setOpen(true);
    startMotion({ key: 'notes', opening: on });
  }

  /* ---------- reference book ---------- */
  let bookLeafMotion = null;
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
      if (wasHidden) turnBookPage(true);
    } else if (formulaBook.contains(document.activeElement)) { document.activeElement.blur(); focusExpr(); }
    startMotion({ key: 'book', opening: on });
  }
  function turnBookPage(opening = false) {
    if (calm.matches) return;
    bookLeafMotion?.cancel();
    bookLeafMotion = bookDetail.animate([
      { transform: 'perspective(1100px) rotateY(' + (opening ? '-12' : '-7') + 'deg)', transformOrigin: 'right center', opacity: .7 },
      { transform: 'perspective(1100px) rotateY(0deg)', transformOrigin: 'right center', opacity: 1 }
    ], { duration: opening ? 420 : 260, delay: opening ? 260 : 0, easing: 'cubic-bezier(.2,.65,.3,1)', fill: 'backwards' });
  }
  $('book-close').addEventListener('click', () => setBook(false));

  /* ---------- notebook ---------- */
  const notebook = createNotebook({
    onToggle: open => setNotes(open),
    onOpen: item => {
      if (item.src) {
        editor.clearAll();
        editor.setText(item.src);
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
  function printToNotebook() {
    if (!editor.finished && editor.text.trim()) equals();
    if (editor.error) return;
    setNotes(true);
    if (editor.finished && editor.result) {
      notebook.addCalc({ expr: editor.text, src: editor.text, result: editor.result.text, value: editor.result.value });
      flash('הועתק למחברת');
    }
  }
  tapeButton.addEventListener('click', () => {
    const last = editor.history.find(h => h.result !== undefined);
    if (!last) return;
    noteFromPanel({ expr: last.expr, src: last.expr, result: last.result, value: last.value });
    tapeButton.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-3px)' }, { transform: 'translateY(0)' }], { duration: calm.matches ? 0 : 220 });
  });
  function noteFromPanel(entry) {
    setNotes(true);
    notebook.addCalc(entry);
    flash('הועתק למחברת');
  }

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
      const e = ease.push(i / 16), v = k => (from[k] + (to[k] - from[k]) * e);
      frames.push({ height: v('height') + 'px', paddingTop: v('padTop') + 'px', paddingBottom: v('padBottom') + 'px', opacity: v('opacity') });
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
  $('expand').addEventListener('click', e => { e.stopPropagation(); if (ui.panel) closePanel(); else openPanel('vars'); });
  $('readout').addEventListener('click', e => {
    if (ui.panel || e.target.closest('#expr-line')) return;
    openPanel('vars');
  });

  function renderPanel() {
    panel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.panel));
    if (ui.panel === 'vars') renderVars();
    else if (ui.panel === 'history') renderHistory();
  }
  function parseField(raw) {
    const t = String(raw).trim();
    if (/^[−-]?(∞|inf(inity)?)$/i.test(t)) return /^[−-]/.test(t) ? -Infinity : Infinity;
    return engine.evaluate(editor.source(t));
  }
  const fmt = v => formatNumber(v);

  /* variables */
  function renderVars() {
    const vars = [...engine.vars].map(([name, value]) => `
      <div class="var-row">
        <div class="name">${esc(name)}</div>
        <input class="screen-field" data-var="${esc(name)}" value="${esc(fmt(value))}" title="אפשר להזין מספר או ביטוי">
        <div class="actions">
          <button class="pbtn" data-act="use" data-name="${esc(name)}" title="הכנסת ${esc(name)} לשורת החישוב">הכנסה</button>
          <button class="pbtn" data-act="store" data-name="${esc(name)}" title="שמירת התוצאה האחרונה ב־${esc(name)}">= ${esc(fmt(engine.ans))}</button>
          <button class="pbtn" data-act="del" data-name="${esc(name)}" title="מחיקה">×</button>
        </div>
      </div>`).join('');
    const funcs = [...engine.funcs].map(([name, f]) => `
      <div class="var-row">
        <div class="name">${esc(name)}(${esc(f.params.join(','))})</div>
        <input class="screen-field" data-func="${esc(name)}" value="${esc(f.source)}">
        <div class="actions">
          <button class="pbtn" data-act="use" data-name="${esc(name)}(" title="הכנסה לשורת החישוב">הכנסה</button>
          <button class="pbtn" data-act="delf" data-name="${esc(name)}" title="מחיקה">×</button>
        </div>
      </div>`).join('');
    panelBody.innerHTML = `
      ${vars || '<div class="muted">אין משתנים.</div>'}
      ${funcs ? `<div class="section-title">פונקציות</div>${funcs}` : ''}
      <div class="section-title">משתנה או פונקציה חדשים: שם, ואז ערך או ביטוי</div>
      <div class="var-add">
        <input class="screen-field" id="new-name" placeholder="t  /  f(x)" title="שם המשתנה או הפונקציה">
        <input class="screen-field" id="new-value" placeholder="9.8  /  x^2+1" title="ערך, ביטוי או גוף הפונקציה">
        <button class="pbtn primary" data-act="add">הוספה</button>
      </div>
      <div class="muted" style="margin-top:8px">אפשר גם בשורת החישוב: <span class="ltr">A=5</span> או <span class="ltr">f(x)=x^2</span> ואז Enter.</div>`;
  }
  function addVariable() {
    const name = $('new-name').value.trim().replace(/\s/g, '');
    const value = $('new-value').value.trim();
    if (!name || !value) return;
    try {
      engine.run(`${name}=${editor.source(value)}`);
      save();
      renderVars();
      render();
    } catch (err) {
      $('new-value').classList.add('bad');
      flash(err.message);
    }
  }

  /* ---------- the reference book ---------- */
  function formState(i) {
    if (!ui.forms[i]) {
      const f = FORMULAS[i];
      const values = {};
      if (f.type === 'compute') f.inputs.forEach(inp => { if (inp.default) values[inp.name] = inp.default; });
      ui.forms[i] = { target: f.type === 'eq' ? Object.keys(f.vars)[0] : null, values };
    }
    return ui.forms[i];
  }
  const prettyEq = s => s.replace(/\^2(?![\d.])/g, '²').replace(/\^3(?![\d.])/g, '³').replace(/\*/g, '·').replace(/ - /g, ' − ');
  const catIndex = id => CATEGORIES.findIndex(c => c.id === id);
  const catName = id => CATEGORIES[catIndex(id)].name;
  const entriesOf = cat => cat === 'const' ? CONSTANT_LIST : cat === 'func' ? FUNCTION_LIST : FORMULAS.filter(f => f.cat === cat);
  // Printed page numbers: every chapter opens on a new spread, every formula has its own.
  const chapterPage = (() => {
    const start = {}; let p = 3;
    for (const c of CATEGORIES) { start[c.id] = p; p += 2 * (Math.ceil(entriesOf(c.id).length / (c.id === 'const' || c.id === 'func' ? 8 : 1)) + 1); }
    return id => start[id];
  })();
  const formulaPage = i => chapterPage(FORMULAS[i].cat) + 2 * (entriesOf(FORMULAS[i].cat).indexOf(FORMULAS[i]) + 1);
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  function renderFormulas() {
    $('f-query').value = ui.formulaQuery;
    $('book-tabs').innerHTML = CATEGORIES.map((c, i) => {
      const on = c.id === ui.formulaCat && !ui.formulaQuery;
      return `<button type="button" role="tab" style="--tab-i:${i}" data-cat="${c.id}" aria-selected="${on}" class="${on ? 'active' : ''}">${esc(c.name)}</button>`;
    }).join('');
    renderFormulaList();
    if (ui.formula !== null) renderFormulaForm(ui.formula);
    else if (ui.entry) renderEntry(ui.entry);
    else renderChapterOpening();
  }
  function setFolios(right, left) {
    $('folio-index').textContent = right;
    $('folio-detail').textContent = left;
  }
  function renderChapterOpening() {
    const c = CATEGORIES[catIndex(ui.formulaCat)];
    const n = entriesOf(c.id).length;
    $('book-chapter').textContent = `פרק ${catIndex(c.id) + 1}`;
    const kind = c.id === 'const' ? 'קבועים' : c.id === 'func' ? 'פונקציות' : 'נוסחאות';
    const how = c.id === 'const' || c.id === 'func'
      ? 'לחיצה על שורה באינדקס מכניסה אותה לשורת החישוב, או לשדה הנוסחה שבו נמצא הסמן.'
      : 'בחרו נוסחה מהאינדקס: מסמנים מה לחשב, ממלאים את השאר, והתוצאה מתעדכנת תוך כדי הקלדה.';
    bookDetail.innerHTML = `<div class="chapter-opening">
        <div class="chapter-numeral" dir="ltr">${ROMAN[catIndex(c.id)]}</div>
        <div class="chapter-rule" aria-hidden="true"></div>
        <h2>${esc(c.name)}</h2>
        <p class="chapter-count">${n} ${kind}</p>
        <p class="chapter-how">${esc(how)}</p>
      </div>`;
    const p = chapterPage(c.id);
    setFolios(p, p + 1);
  }

  function renderFormulaList() {
    const list = $('f-list');
    if (!list) return;
    const q = ui.formulaQuery.trim().toLowerCase();
    $('book-index-head').textContent = q ? 'חיפוש' : catName(ui.formulaCat);
    const constRow = c => `<li><button type="button" data-insert="${esc(c.symbol)}" data-entry="c:${esc(c.symbol)}" class="${ui.entry === 'c:' + c.symbol ? 'selected' : ''}" title="הכנסת ${esc(c.symbol)} לחישוב">
        <span class="toc-line"><span class="toc-name">${esc(c.label)}</span><i class="leader"></i><span class="toc-sym" dir="ltr">${esc(c.symbol)}</span></span>
        <span class="toc-eq" dir="ltr">${c.value === Infinity ? '∞' : esc(fmt(c.value))}${c.unit ? ' ' + esc(c.unit) : ''}</span></button></li>`;
    const funcRow = f => `<li><button type="button" data-insert="${esc(f.insert)}" data-entry="f:${esc(f.insert)}" class="${ui.entry === 'f:' + f.insert ? 'selected' : ''}" title="הכנסת ${esc(f.insert)} לחישוב">
        <span class="toc-line"><span class="toc-name">${esc(f.label)}</span><i class="leader"></i><span class="toc-sym" dir="ltr">${esc(f.insert)}</span></span></button></li>`;
    const formulaRow = ({ f, i }) => `<li><button type="button" data-formula="${i}" class="${ui.formula === i ? 'selected' : ''}" aria-pressed="${ui.formula === i}">
        <span class="toc-line"><span class="toc-name">${esc(f.name)}</span><i class="leader"></i><span class="toc-page">${formulaPage(i)}</span></span>
        ${f.eq ? `<span class="toc-eq" dir="ltr">${esc(prettyEq(f.eq))}</span>` : ''}</button></li>`;
    let html = '';
    if (!q && ui.formulaCat === 'const') html = CONSTANT_LIST.map(constRow).join('');
    else if (!q && ui.formulaCat === 'func') html = FUNCTION_LIST.map(funcRow).join('');
    else {
      const matches = FORMULAS.map((f, i) => ({ f, i })).filter(({ f }) => q
        ? (f.name + ' ' + (f.eq || '') + ' ' + catName(f.cat)).toLowerCase().includes(q)
        : f.cat === ui.formulaCat);
      html = matches.map(formulaRow).join('');
      if (q) {
        html += CONSTANT_LIST.filter(c => (c.label + ' ' + c.symbol).toLowerCase().includes(q)).map(constRow).join('');
        html += FUNCTION_LIST.filter(f => (f.label + ' ' + f.insert).toLowerCase().includes(q)).map(funcRow).join('');
      }
      if (!html) html = '<li class="toc-empty">לא נמצא דבר בשם הזה.</li>';
    }
    list.innerHTML = html;
  }

  /* A constant or a function: its own card on the facing page. */
  function entryOf(id) {
    const [kind, key] = [id.slice(0, 1), id.slice(2)];
    if (kind === 'c') { const c = CONSTANT_LIST.find(c => c.symbol === key); return c && { kind, insert: c.symbol, title: c.label, c }; }
    const f = FUNCTION_LIST.find(f => f.insert === key);
    return f && { kind, insert: f.insert, title: f.label, f };
  }
  function renderEntry(id, note = '') {
    const en = entryOf(id);
    if (!en) { ui.entry = null; renderChapterOpening(); return; }
    $('book-chapter').textContent = catName(en.kind === 'c' ? 'const' : 'func');
    let body;
    if (en.kind === 'c') {
      const v = en.c.value === Infinity ? '∞' : fmt(en.c.value);
      body = `<div class="entry-sym" dir="ltr">${esc(en.c.symbol)}</div>
        <h3 class="entry-title">${esc(en.title)}</h3>
        <div class="entry-value" dir="ltr">${esc(en.c.symbol)} = ${esc(v)}${en.c.unit ? ` <span class="entry-unit">${esc(en.c.unit)}</span>` : ''}</div>`;
    } else {
      const name = openFunctionBefore(en.insert + ')') || en.insert.replace(/\W+$/, '');
      const h = functionHint(name);
      body = `<div class="entry-sym" dir="ltr">${esc(en.insert.replace(/\($/, '( )').replace(/\("$/, '(" ")'))}</div>
        <h3 class="entry-title">${esc(en.title)}</h3>
        ${h ? `<div class="entry-value" dir="ltr">${esc(h[0])}</div>` : ''}`;
    }
    bookDetail.innerHTML = `<div class="entry-card">${body}
        <div class="entry-actions"><button type="button" class="book-btn primary" data-insert="${esc(en.insert)}" data-entry="${esc(id)}">הכנסה לחישוב</button></div>
        <p class="entry-note" id="entry-note" role="status">${esc(note)}</p>
      </div>`;
    const p = chapterPage(en.kind === 'c' ? 'const' : 'func');
    setFolios(p, p + 1);
  }
  // The formula field the caret was last in. Clicking a tab or the search box takes the focus
  // away, so it is remembered by name and found again on the open formula page.
  let lastField = null;
  function rememberedField() {
    if (!lastField || ui.formula !== lastField.formula || document.activeElement === exprInput) return null;
    const el = bookDetail.querySelector(`[data-fvar="${CSS.escape(lastField.name)}"]`);
    if (!el || el.readOnly) return null;
    if (el.selectionStart == null || lastField.start == null) el.setSelectionRange(el.value.length, el.value.length);
    else el.setSelectionRange(Math.min(lastField.start, el.value.length), Math.min(lastField.end, el.value.length));
    return el;
  }
  // Into the field the caret is in (a formula field or a variable), else into the calculation.
  function insertReference(text) {
    const field = activeField() || rememberedField();
    if (field && !field.readOnly) {
      field.focus({ preventScroll: true });
      field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return 'שדה';
    }
    syncCaret();
    editor.insert(text, 'value');
    save();
    render();
    focusExpr();
    return 'חישוב';
  }

  function renderFormulaForm(i) {
    const f = FORMULAS[i], st = formState(i);
    const angleNote = (f.cat === 'calc' && engine.angle === 'DEG') ? 'מצב הזוויות הוא DEG. לחדו״א עם sin ו־cos עדיף RAD (מתג DEG/RAD).' : '';
    let rows;
    if (f.type === 'eq') {
      rows = Object.entries(f.vars).map(([v, label]) => {
        const isTarget = st.target === v;
        return `<label class="f-row ${isTarget ? 'target' : ''}">
          <input type="radio" name="f-target" value="${esc(v)}" ${isTarget ? 'checked' : ''} title="לחשב את ${esc(label)}">
          <span class="f-sym" dir="ltr">${esc(v)}</span>
          <span class="f-label">${esc(label)}</span>
          <input class="screen-field" data-fvar="${esc(v)}" value="${isTarget ? '' : esc(st.values[v] ?? '')}" ${isTarget ? 'readonly placeholder="?"' : ''} spellcheck="false" autocomplete="off">
        </label>`;
      }).join('');
    } else {
      rows = f.inputs.map(inp => `<label class="f-row">
          <span></span>
          <span class="f-sym" dir="ltr">${inp.type === 'expr' || inp.type === 'text' ? '' : esc(inp.name.length < 4 ? inp.name : '')}</span>
          <span class="f-label">${esc(inp.label)}</span>
          <input class="screen-field ${inp.type === 'expr' || inp.type === 'text' ? 'wide' : ''}" data-fvar="${esc(inp.name)}" value="${esc(st.values[inp.name] ?? '')}" placeholder="${esc(inp.placeholder || (inp.optional ? 'לא חובה' : ''))}" spellcheck="false" autocomplete="off">
        </label>`).join('');
    }
    $('book-chapter').textContent = `פרק ${catIndex(f.cat) + 1} · ${catName(f.cat)}`;
    bookDetail.innerHTML = `
      <h3 class="f-title">${esc(f.name)}</h3>
      ${f.eq ? `<div class="f-eq" dir="ltr">${esc(prettyEq(f.eq))}</div>` : '<div class="f-eq-rule" aria-hidden="true"></div>'}
      ${f.type === 'eq' ? '<p class="f-how">מסמנים בעיגול מה לחשב וממלאים את השאר. אפשר להקליד גם ביטויים, משתנים וקבועים.</p>' : ''}
      ${f.note ? `<p class="f-how">${esc(f.note)}</p>` : ''}
      ${angleNote ? `<p class="f-how">${esc(angleNote)}</p>` : ''}
      <div class="f-rows">${rows}</div>
      <div class="f-results" id="f-results" aria-live="polite"></div>`;
    setFolios(formulaPage(i) - 1, formulaPage(i));
    computeFormula(i);
  }
  function computeFormula(i) {
    const f = FORMULAS[i], st = formState(i), out = $('f-results');
    if (!out) return;
    ui.lastResults = null;
    const oldTarget = bookDetail.querySelector('.f-row.target .screen-field');
    if (oldTarget) oldTarget.value = '';
    const waiting = '<p class="f-waiting">ממתין לערכים…</p>';
    const results = [];
    try {
      if (f.type === 'eq') {
        f.node = f.node || engine.parse(f.eq);
        const scope = new Map(Object.entries(CONSTANTS).map(([k, c]) => [k, c.value]));
        for (const v of Object.keys(f.vars)) {
          if (v === st.target) continue;
          const raw = (st.values[v] ?? '').trim();
          if (!raw) { out.innerHTML = waiting; return; }
          scope.set(v, parseField(raw));
        }
        const value = f.node.left.type === 'var' && f.node.left.name === st.target
          ? engine.evaluate(f.node.right, scope)
          : engine.solveFor(f.node, st.target, scope).value;
        results.push({ label: f.vars[st.target], name: st.target, value });
        const targetField = bookDetail.querySelector(`[data-fvar="${CSS.escape(st.target)}"]`);
        if (targetField) targetField.value = fmt(value);
      } else {
        const vals = {};
        for (const inp of f.inputs) {
          const raw = (st.values[inp.name] ?? '').trim();
          if (!raw) {
            if (inp.optional) continue;
            out.innerHTML = waiting;
            return;
          }
          vals[inp.name] = inp.type === 'expr' || inp.type === 'text' ? raw : parseField(raw);
        }
        results.push(...f.run(vals, engine));
      }
    } catch (err) {
      out.innerHTML = `<p class="f-error">${esc(err instanceof CalcError ? err.message : 'ביטוי לא תקין')}</p>`;
      return;
    }
    out.innerHTML = results.map((r, k) => `<div class="f-result">
        <span class="f-result-label">${esc(r.label)}</span>
        <span class="val" dir="ltr">${esc(r.text ?? fmt(r.value))}</span>
        <span class="acts">
          ${r.value !== undefined ? `<button type="button" class="book-btn" data-act="r-use" data-k="${k}" title="הכנסת התוצאה לשורת החישוב">לחישוב</button>` : ''}
          ${r.name ? `<button type="button" class="book-btn" data-act="r-store" data-k="${k}" title="שמירה כמשתנה ${esc(r.name)}">שמירה כ־<span dir="ltr">${esc(r.name)}</span></button>` : ''}
          <button type="button" class="book-btn" data-act="r-note" data-k="${k}" title="העתקה למחברת">למחברת</button>
        </span>
      </div>`).join('');
    ui.lastResults = { i, results };
  }
  function formulaNote(k) {
    const { i, results } = ui.lastResults;
    const f = FORMULAS[i], st = formState(i), r = results[k];
    const inputs = f.type === 'eq'
      ? Object.keys(f.vars).filter(v => v !== st.target).map(v => `${v} = ${st.values[v]}`).join(',  ')
      : f.inputs.filter(inp => st.values[inp.name]).map(inp => `${inp.name} = ${st.values[inp.name]}`).join(',  ');
    noteFromPanel({ title: f.name, expr: inputs, result: `${r.name || r.label} = ${r.text ?? fmt(r.value)}`, value: r.value, src: r.expr || null });
  }

  /* history */
  function renderHistory() {
    const rows = editor.history.map((h, k) => `<div class="hist-row">
        <button class="load" data-hist="${k}" title="פתיחה בשורת החישוב">
          <div class="expr-txt">${esc(h.expr)}</div>
          ${h.result !== undefined ? `<div class="res">= ${esc(h.result)}</div>` : ''}
        </button>
        ${h.result !== undefined ? `<button class="pbtn" data-act="h-note" data-k="${k}">מחברת</button>` : '<span></span>'}
      </div>`).join('');
    panelBody.innerHTML = rows
      ? `<div style="display:flex;justify-content:flex-start;margin-bottom:6px"><button class="pbtn" data-act="h-clear">ניקוי היסטוריה</button></div>${rows}`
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
    if (b.dataset.cat) {
      // An open formula stays on the facing page while you look up a constant or function for it.
      const lookup = b.dataset.cat === 'const' || b.dataset.cat === 'func';
      ui.formulaCat = b.dataset.cat; ui.formulaQuery = ''; ui.entry = null;
      const keep = lookup && ui.formula !== null;
      if (!keep) ui.formula = null;
      renderFormulas(); $('f-list').scrollTop = 0;
      if (!keep) turnBookPage();
      return;
    }
    if (b.dataset.formula !== undefined) { ui.formula = Number(b.dataset.formula); ui.entry = null; renderFormulaList(); renderFormulaForm(ui.formula); bookDetail.scrollTop = 0; turnBookPage(); return; }
    if (b.dataset.insert !== undefined) {
      const where = insertReference(b.dataset.insert);
      flash(`נוסף: ${b.dataset.insert}`);
      if (b.dataset.entry && formulaBook.contains(b) && where !== 'שדה') {
        const changed = ui.entry !== b.dataset.entry || ui.formula !== null;
        ui.entry = b.dataset.entry; ui.formula = null;
        renderFormulaList();
        renderEntry(ui.entry, where === 'שדה' ? 'נוסף לשדה שבו נמצא הסמן.' : 'נוסף לשורת החישוב.');
        if (changed) turnBookPage();
        const row = $('f-list').querySelector(`[data-entry="${CSS.escape(b.dataset.entry)}"]`);
        if (row && !calm.matches) row.animate([{ backgroundColor: 'rgba(196, 140, 60, .45)' }, { backgroundColor: 'rgba(196, 140, 60, 0)' }], { duration: 700, easing: 'ease-out' });
      }
      return;
    }
    if (b.dataset.hist !== undefined) {
      const h = editor.history[Number(b.dataset.hist)];
      editor.clearAll(); editor.setText(h.expr);
      closePanel(); render(); return;
    }
    switch (act) {
      case 'back': ui.formula = null; renderFormulas(); break;
      case 'use': editor.insert(b.dataset.name, 'value'); render(); flash(`נוסף: ${b.dataset.name}`); break;
      case 'store': engine.vars.set(b.dataset.name, engine.ans); save(); renderVars(); flash(`${b.dataset.name} = ${fmt(engine.ans)}`); break;
      case 'del': engine.vars.delete(b.dataset.name); save(); renderVars(); break;
      case 'delf': engine.funcs.delete(b.dataset.name); save(); renderVars(); break;
      case 'add': addVariable(); break;
      case 'r-use': { const r = ui.lastResults.results[Number(b.dataset.k)]; if (activeField()) activeField().blur(); syncCaret(); editor.insert(formatNumber(r.value), 'value'); save(); render(); flash('נוסף לשורת החישוב'); focusExpr(); break; }
      case 'r-store': { const r = ui.lastResults.results[Number(b.dataset.k)]; engine.vars.set(r.name, r.value); save(); flash(`${r.name} = ${fmt(r.value)}`); break; }
      case 'r-note': formulaNote(Number(b.dataset.k)); break;
      case 'h-note': { const h = editor.history[Number(b.dataset.k)]; noteFromPanel({ expr: h.expr, src: h.expr, result: h.result, value: h.value }); break; }
      case 'h-clear': editor.history = []; save(); renderHistory(); render(); break;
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
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('input', e => {
    const t = e.target;
    t.classList.remove('bad');
    if (t.id === 'f-query') { ui.formulaQuery = t.value; formulaBook.querySelectorAll('#book-tabs button').forEach(c => c.classList.toggle('active', !t.value && c.dataset.cat === ui.formulaCat)); renderFormulaList(); return; }
    if (t.dataset.fvar !== undefined && ui.formula !== null) {
      formState(ui.formula).values[t.dataset.fvar] = t.value;
      computeFormula(ui.formula);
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
      try { engine.vars.set(t.dataset.var, parseField(t.value)); save(); t.value = fmt(engine.vars.get(t.dataset.var)); render(); }
      catch (err) { t.classList.add('bad'); flash(err.message); }
    }
    if (t.dataset.func !== undefined) {
      const f = engine.funcs.get(t.dataset.func);
      try { engine.defineFunction(t.dataset.func, f.params, t.value); save(); }
      catch (err) { t.classList.add('bad'); flash(err.message); }
    }
  });
  panelBody.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target.id === 'new-name' || e.target.id === 'new-value')) { e.preventDefault(); e.stopPropagation(); addVariable(); }
  });

  /* ---------- desk surface ---------- */
  const DESKS = ['walnut', 'oak', 'leather', 'laminate'];
  const deskPicker = $('desk-picker');
  // The window's background shows for a moment wherever the window grows faster than it is painted.
  const DESK_TONE = { walnut: '#4b3020', oak: '#b48b5d', leather: '#203a2b', laminate: '#cfc5b4' };
  function setDesk(name) {
    ui.desk = DESKS.includes(name) ? name : 'walnut';
    document.body.dataset.desk = ui.desk;
    deskPicker.querySelectorAll('[data-desk]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.desk === ui.desk)));
    window.desktop?.setBackground?.(DESK_TONE[ui.desk]);
  }
  deskPicker.addEventListener('mousedown', e => e.preventDefault());
  deskPicker.addEventListener('click', e => {
    const b = e.target.closest('[data-desk]');
    if (!b) return;
    setDesk(b.dataset.desk);
    save();
    focusExpr();
  });

  /* ---------- tooltips: slips of paper tape instead of the system's ---------- */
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
    const r = el.getBoundingClientRect();
    tip.style.setProperty('--tilt', ((r.left * 7 + r.top * 3) % 13 / 10 - .6).toFixed(2) + 'deg');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 10;
    if (y < 6) y = r.bottom + 10;
    x = Math.max(6, Math.min(window.innerWidth - w - 6, x));
    y = Math.max(6, Math.min(window.innerHeight - h - 6, y));
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip.classList.remove('on');
  }
  document.addEventListener('mouseover', e => {
    const el = e.target.closest?.('[title], [data-tip]');
    if (el === tipFor) return;
    hideTip();
    if (!el || !adoptTitle(el)) return;
    tipFor = el;
    tipTimer = setTimeout(() => {
      if (tipFor !== el || !el.isConnected) return;
      tip.textContent = el.dataset.tip;
      placeTip(el);
      tip.classList.add('on');
    }, 520);
  });
  document.addEventListener('mouseout', e => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
  for (const type of ['mousedown', 'keydown', 'wheel']) document.addEventListener(type, hideTip, true);
  window.addEventListener('blur', hideTip);

  /* ---------- start ---------- */
  const versionLabel = $('app-version');
  if (typeof window.desktop?.version === 'string' && window.desktop.version) {
    versionLabel.textContent = 'v' + window.desktop.version;
    versionLabel.hidden = false;
  }
  load();
  setSkin(ui.skin);
  setDesk(ui.desk);
  if (ui.book) { formulaBook.hidden = false; renderFormulas(); document.querySelectorAll('[data-cmd="formulas"]').forEach(b => b.setAttribute('aria-pressed', 'true')); }
  stage.classList.toggle('sci', ui.sci);
  stage.classList.toggle('notes', ui.notes);
  notebook.setOpen(ui.notes);
  stage.classList.toggle('book', ui.book);
  render();
  for (const u of UNITS) if (u.key !== 'machine') { u.el.hidden = !isOpen(u.key); u.el.inert = !isOpen(u.key); }
  fitNow();
  focusExpr();
  window.desktop?.ready?.();
  window.addEventListener('load', fitNow);
  if (document.fonts) document.fonts.ready.then(fitNow);
  // The first time a closed unit is drawn costs its fonts, textures and layout. Pay that once,
  // unseen, while the desk is idle, so the first docking does not stutter.
  function warmUp() {
    const cold = UNITS.filter(u => u.key !== 'machine' && u.el.hidden && !isOpen(u.key));
    if (!cold.length || motion) return;
    if (cold.some(u => u.el === formulaBook)) renderFormulas();
    // and the blow's effects, which are set up the first time they play
    if (!calm.matches) {
      screen.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.999)' }], { duration: 48 });
      for (const key of document.querySelectorAll('.stage .key')) key.animate([{ translate: '0 0' }, { translate: '0 0' }], { duration: 48, composite: 'add' });
    }
    // Drawn for three frames at 1% opacity inside the window: hidden or off-screen layers are never painted.
    const s0 = poses.get('machine')?.s || 1;
    for (const u of cold) { u.el.style.opacity = '.01'; u.el.style.transform = `translate3d(0,0,0) scale(${s0})`; u.el.hidden = false; }
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const u of cold) {
        u.el.style.opacity = '';
        if (!isOpen(u.key) && !poses.has(u.key)) u.el.hidden = true;
      }
    })));
  }
  (window.requestIdleCallback || (f => setTimeout(f, 600)))(warmUp, { timeout: 1500 });
})();
