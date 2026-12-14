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
  const ui = { sci: false, notes: false, book: false, skin: 'ivory', panel: null, formula: null, formulaCat: 'math', formulaQuery: '', forms: {}, flash: null, historyIndex: -1 };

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
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        angle: engine.angle, ans: engine.ans, decimals: editor.decimals, memory: editor.memory,
        history: editor.history.slice(0, 80), vars: [...engine.vars],
        funcs: [...engine.funcs].map(([name, f]) => ({ name, params: f.params, source: f.source })),
        sci: ui.sci, notes: ui.notes, skin: ui.skin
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

  /* ---------- side units and window layout ---------- */
  const sciModule = $('sci-module');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motions = new Map();

  // Every attachment travels from its own side, touches its nearest neighbor,
  // compresses slightly, and settles. The neighbor receives the same impact.
  const impacts = new Map();
  function dockingPose(x, angle = 0) {
    return 'translate3d(' + x.toFixed(3) + 'px,0,0) rotate(' + angle.toFixed(3) + 'deg)';
  }
  function dockingProfile(side, travel, x, angle, gap, opening, kind = side === 'right' ? 'paper' : 'science') {
    const dir = side === 'left' ? -1 : 1;
    const tilt = kind === 'paper' ? 1.1 : kind === 'book' ? .55 : .42;
    const push = kind === 'paper' ? 5 : kind === 'book' ? 7 : 8;
    const contact = Math.max(0, gap) + push;
    const frame = (x, angle, offset, easing) => ({ transform: dockingPose(x, angle), offset, easing });
    const distance = Math.min(1, Math.abs(x) / travel);
    if (!opening) {
      const duration = Math.round(180 + 210 * Math.min(1, Math.abs(dir * travel - x) / travel));
      return { duration, hit: null, frames: [
        frame(x, angle, 0, 'cubic-bezier(.23,.1,.55,.95)'),
        frame(dir * travel, dir * tilt, 1, 'linear')
      ] };
    }
    // An interruption close to the docking point should settle without
    // replaying the collision or suddenly jumping away from the housing.
    if (x * dir <= 10) return { duration: 220, hit: null, frames: [
      frame(x, angle, 0, 'cubic-bezier(.18,.72,.23,1)'),
      frame(0, 0, 1, 'linear')
    ] };
    const duration = Math.round(250 + 270 * distance);
    const hit = .76;
    return { duration, hit, push, dir, frames: [
      frame(x, angle, 0, 'cubic-bezier(.22,.1,.42,.9)'),
      frame(dir * Math.min(Math.abs(x) * .16, 70), dir * tilt * .25, .60, 'cubic-bezier(.2,.45,.4,1)'),
      frame(-dir * Math.max(0, gap), 0, hit, 'cubic-bezier(.15,.6,.32,1)'),
      frame(-dir * contact, -dir * tilt * .12, .82, 'cubic-bezier(.2,.65,.35,1)'),
      frame(dir * 4, dir * tilt * .12, .92, 'cubic-bezier(.2,.7,.35,1)'),
      frame(0, 0, 1, 'linear')
    ] };
  }

  function moveUnit(el, side, opening, done = () => {}, neighbor = machine, kind = side === 'right' ? 'paper' : 'science') {
    const active = motions.get(el);
    const dir = side === 'left' ? -1 : 1;
    const scale = view?.scale || 1;
    const viewportWidth = pendingFit?.width || window.innerWidth;
    // Use the final viewport, not the previous native window's dimensions.
    // This also places the unit genuinely outside an oversized/maximized window.
    const stageLeft = Math.max(0, (viewportWidth - stage.offsetWidth * scale) / 2);
    const travel = Math.ceil(Math.max(el.offsetWidth + 48, side === 'right'
      ? (viewportWidth - stageLeft) / scale - el.offsetLeft + 28
      : stageLeft / scale + el.offsetLeft + el.offsetWidth + 28));
    const current = active ? getComputedStyle(el).transform : null;
    const matrix = current && current !== 'none' ? new DOMMatrixReadOnly(current) : null;
    const x = active ? (matrix?.m41 || 0) : (opening ? dir * travel : 0);
    const angle = active ? (matrix ? Math.atan2(matrix.m12, matrix.m11) * 180 / Math.PI : 0)
      : opening ? dir * (kind === 'paper' ? 1.1 : kind === 'book' ? .55 : .42) : 0;
    if (active) active.cancel();
    motions.delete(el);

    // If a reversal happens before impact, cancel the pending housing kick.
    // A collision that has already happened is allowed to dissipate naturally.
    const previousHit = impacts.get(el);
    if (previousHit && (previousHit.motion.currentTime ?? 0) < previousHit.delay) {
      previousHit.motion.cancel();
      impacts.delete(el);
    }
    el.inert = true;
    if (calm.matches) {
      el.inert = !opening;
      done();
      return;
    }

    // The paper rings protrude 10px past the left edge of the notebook.
    const gap = side === 'right' ? el.offsetLeft - neighbor.offsetLeft - neighbor.offsetWidth - (kind === 'paper' ? 10 : 0)
      : neighbor.offsetLeft - el.offsetLeft - el.offsetWidth;
    const profile = dockingProfile(side, travel, x, angle, gap, opening, kind);
    const animation = el.animate(profile.frames, { duration: profile.duration, fill: 'both' });
    motions.set(el, animation);
    if (profile.hit !== null) {
      const delay = profile.duration * profile.hit;
      const p = -profile.dir * profile.push;
      // Additive transforms let two simultaneous attachments transfer momentum
      // independently without replacing the other one's running animation.
      const hit = neighbor.animate([
        { transform: dockingPose(0), offset: 0, easing: 'cubic-bezier(.13,.62,.35,1)' },
        { transform: dockingPose(p * .65, p * .009), offset: .25, easing: 'cubic-bezier(.2,.55,.4,1)' },
        { transform: dockingPose(-p * .12), offset: .70, easing: 'ease-out' },
        { transform: dockingPose(0), offset: 1 }
      ], { delay, duration: Math.round(profile.duration * .30), composite: 'add', fill: 'none' });
      const record = { motion: hit, delay };
      impacts.set(el, record);
      hit.finished.then(() => { if (impacts.get(el) === record) impacts.delete(el); }, () => {});
    }
    animation.finished.then(() => {
      if (motions.get(el) !== animation) return;
      motions.delete(el);
      el.inert = !opening;
      done();
      animation.cancel();
    }, () => {});
  }

  // One native bounds change per logical transition, never one IPC per animation frame.
  // Keep the target geometry stable while an internal panel is animating.
  let view = null, preferredScale = 1, pendingFit = null, layoutFrame = 0, resizeFrame = 0;
  let layoutSize = null, fitGeneration = 0, panelMotion = null, layoutMotion = null, bookShift = null;
  const PANEL_HEIGHT = 340;

  function measureLayout() {
    const currentPanelHeight = panel.hidden ? 0 : panel.offsetHeight;
    const targetPanelHeight = panel.hidden ? 0 : PANEL_HEIGHT;
    const machineHeight = machine.offsetHeight + targetPanelHeight - currentPanelHeight;
    const noteHeight = Math.max(420, machineHeight - 30);
    notebookEl.style.height = noteHeight + 'px';
    const sciHeight = sciModule.offsetHeight;
    const stageStyle = getComputedStyle(stage);
    const pad = parseFloat(stageStyle.paddingTop) + parseFloat(stageStyle.paddingBottom);
    return {
      width: stage.offsetWidth,
      height: Math.ceil(Math.max(machineHeight, sciHeight, notebookEl.hidden ? 0 : noteHeight + 30, formulaBook.hidden ? 0 : formulaBook.offsetHeight + 20) + pad),
      anchorX: machine.offsetLeft + machine.offsetWidth / 2,
      anchorY: machine.offsetTop
    };
  }

  function fit(width = window.innerWidth, height = window.innerHeight) {
    const { width: w, height: h, anchorX, anchorY } = layoutSize || measureLayout();
    if (!w || !h || width <= 0 || height <= 0) return;
    const scale = Math.min(1, width / w, height / h);
    const left = Math.max(0, (width - w * scale) / 2);
    const top = Math.max(0, (height - h * scale) / 2);
    stage.style.transform = `translate3d(${left}px,${top}px,0) scale(${scale})`;
    view = { scale, anchorX: left + anchorX * scale, anchorY: top + anchorY * scale };
  }

  function captureLayoutAnchor() {
    const rect = machine.getBoundingClientRect();
    const transform = getComputedStyle(stage).transform;
    const scale = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).a : (view?.scale || 1);
    return { x: window.screenX + rect.left, y: window.screenY + rect.top, scale };
  }

  function animateLayout(anchor, duration = 440) {
    if (!anchor || calm.matches) return;
    const target = stage.style.transform;
    const left = anchor.x - window.screenX - machine.offsetLeft * anchor.scale;
    const top = anchor.y - window.screenY - machine.offsetTop * anchor.scale;
    const from = `translate3d(${left}px,${top}px,0) scale(${anchor.scale})`;
    layoutMotion?.cancel();
    const targetMatrix = new DOMMatrixReadOnly(target);
    if (Math.abs(left - targetMatrix.m41) < .5 &&
        Math.abs(top - targetMatrix.m42) < .5 &&
        Math.abs(anchor.scale - (view?.scale || 1)) < .002) return;
    const motion = stage.animate([{ transform: from }, { transform: target }],
      { duration, easing: 'cubic-bezier(.35,.05,.28,1)', fill: 'both' });
    layoutMotion = motion;
    motion.finished.then(() => {
      if (layoutMotion !== motion) return;
      layoutMotion = null;
      motion.cancel();
      fit();
    }, () => {});
  }

  function bookPosition() {
    if (formulaBook.hidden) return null;
    const scale = new DOMMatrixReadOnly(getComputedStyle(stage).transform).a || 1;
    return (formulaBook.getBoundingClientRect().left - machine.getBoundingClientRect().left) / scale;
  }

  function settleBookPosition(before) {
    if (before === null || formulaBook.hidden || calm.matches) return;
    bookShift?.cancel();
    const distance = before - bookPosition();
    if (Math.abs(distance) < .5) return;
    const motion = formulaBook.animate([{ translate: `${distance}px 0px` }, { translate: '0px 0px' }],
      { duration: 440, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    bookShift = motion;
    motion.finished.then(() => {
      if (bookShift !== motion) return;
      bookShift = null;
      motion.cancel();
    }, () => {});
  }

  function applyLayout() {
    if (layoutFrame) { cancelAnimationFrame(layoutFrame); layoutFrame = 0; }
    const previousAnchorX = view?.anchorX ?? null, previousAnchorY = view?.anchorY ?? null;
    layoutSize = measureLayout();
    const generation = ++fitGeneration;
    let size = null;
    if (window.desktop?.fitWindow) {
      try {
        size = window.desktop.fitWindow({
          ...layoutSize, previousAnchorX, previousAnchorY, preferredScale
        });
      } catch { /* Browser fallback uses the current viewport. */ }
    }
    if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
      pendingFit = { width: size.width, height: size.height, generation };
      fit(size.width, size.height);
      // Native resize events may arrive in several batches on Windows. They
      // are never interpreted as a manual change in user scale during this fit.
      setTimeout(() => {
        if (pendingFit?.generation !== generation) return;
        pendingFit = null;
        fit();
      }, 320);
    } else {
      pendingFit = null;
      fit();
    }
    renderDigits(editor.readout());
    if (notebook.isOpen()) notebook.resize();
  }

  function requestLayout() {
    if (!layoutFrame) layoutFrame = requestAnimationFrame(() => { layoutFrame = 0; applyLayout(); });
  }

  window.addEventListener('resize', () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (pendingFit) {
        if (Math.abs(window.innerWidth - pendingFit.width) <= 1 &&
            Math.abs(window.innerHeight - pendingFit.height) <= 1) fit();
        return;
      }
      fit();
      // Only a genuine user/OS resize changes the preference; constrained
      // automatic fits on small screens do not permanently shrink the app.
      if (view && window.desktop) preferredScale = view.scale;
    });
  });

  function setSci(on) {
    if (ui.sci === on) return;
    ui.sci = on;
    save();
    if (on) {
      const wasVisible = stage.classList.contains('sci') || sciModule.classList.contains('leaving');
      const anchor = wasVisible ? null : captureLayoutAnchor();
      stage.classList.add('sci');
      sciModule.classList.remove('leaving');
      if (!wasVisible) { applyLayout(); animateLayout(anchor); }
      moveUnit(sciModule, 'left', true);
    } else {
      sciModule.classList.add('leaving');
      stage.classList.remove('sci');
      moveUnit(sciModule, 'left', false, () => {
        const anchor = captureLayoutAnchor();
        sciModule.classList.remove('leaving');
        applyLayout();
        animateLayout(anchor, 320);
      });
    }
  }

  function setNotes(on) {
    if (ui.notes === on) return;
    ui.notes = on;
    stage.classList.toggle('notes', on);
    save();
    renderSwitch($('note-switch'), on ? 'on' : 'off');
    if (on) {
      if (!notebook.isOpen()) {
        const anchor = captureLayoutAnchor();
        const bookBefore = bookPosition();
        notebook.setOpen(true);
        applyLayout();
        settleBookPosition(bookBefore);
        animateLayout(anchor);
      }
      moveUnit(notebookEl, 'right', true);
    } else if (notebook.isOpen()) {
      moveUnit(notebookEl, 'right', false, () => {
        const anchor = captureLayoutAnchor();
        const bookBefore = bookPosition();
        notebook.setOpen(false);
        applyLayout();
        settleBookPosition(bookBefore);
        animateLayout(anchor, 320);
      });
    }
  }

  /* ---------- reference book ---------- */
  let bookLeafMotion = null;
  function setBook(on) {
    if (ui.book === on) return;
    ui.book = on;
    stage.classList.toggle('book', on);
    document.querySelectorAll('[data-cmd="formulas"]').forEach(b => b.setAttribute('aria-pressed', String(on)));
    if (on) {
      if (formulaBook.hidden) {
        const anchor = captureLayoutAnchor();
        formulaBook.hidden = false;
        applyLayout();
        animateLayout(anchor);
      }
      renderFormulas();
      moveUnit(formulaBook, 'right', true, () => {}, ui.notes && notebook.isOpen() ? notebookEl : machine, 'book');
    } else {
      formulaBook.inert = true;
      if (formulaBook.contains(document.activeElement)) { document.activeElement.blur(); focusExpr(); }
      moveUnit(formulaBook, 'right', false, () => {
        const anchor = captureLayoutAnchor();
        formulaBook.hidden = true;
        applyLayout();
        animateLayout(anchor, 320);
      }, ui.notes && notebook.isOpen() ? notebookEl : machine, 'book');
    }
  }
  function turnBookPage(opening = false) {
    if (calm.matches) return;
    bookLeafMotion?.cancel();
    bookLeafMotion = bookDetail.animate([
      { transform: 'perspective(900px) rotateY(' + (opening ? '-14' : '-8') + 'deg)', opacity: .65 },
      { transform: 'perspective(900px) rotateY(0deg)', opacity: 1 }
    ], { duration: opening ? 380 : 230, delay: opening ? 190 : 0, easing: 'cubic-bezier(.2,.65,.3,1)', fill: 'backwards' });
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
    const closed = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'translateY(-12px)' };
    const expanded = { height: PANEL_HEIGHT + 'px', paddingTop: '10px', paddingBottom: '8px', opacity: 1, transform: 'translateY(0)' };
    let from = opening ? closed : expanded;
    if (panelMotion) {
      const current = getComputedStyle(panel);
      from = { height: current.height, paddingTop: current.paddingTop, paddingBottom: current.paddingBottom,
        opacity: current.opacity, transform: current.transform };
      panelMotion.cancel();
      panelMotion = null;
    }
    if (opening) {
      const wasHidden = panel.hidden;
      const anchor = wasHidden ? captureLayoutAnchor() : null;
      panel.hidden = false;
      panel.inert = false;
      screen.classList.add('expanded');
      if (wasHidden) { applyLayout(); animateLayout(anchor, 300); }
    } else panel.inert = true;
    const finish = () => {
      if (!opening) {
        const anchor = captureLayoutAnchor();
        panel.hidden = true;
        screen.classList.remove('expanded');
        applyLayout();
        animateLayout(anchor, 300);
      }
      if (opening && notebook.isOpen()) notebook.resize();
    };
    if (calm.matches) { finish(); return; }
    const motion = panel.animate([from, opening ? expanded : closed], {
      duration: opening ? 300 : 240, easing: 'cubic-bezier(.22,.75,.22,1)', fill: 'both'
    });
    panelMotion = motion;
    motion.finished.then(() => {
      if (panelMotion !== motion) return;
      panelMotion = null;
      // Keep the closed frame until its DOM slot has been removed.
      finish();
      motion.cancel();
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

  /* formulas */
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
  function renderFormulas() {
    $('f-query').value = ui.formulaQuery;
    $('book-tabs').innerHTML = CATEGORIES.map((c, i) => `<button type="button" style="--tab-index:${i}" data-cat="${c.id}" class="${c.id === ui.formulaCat && !ui.formulaQuery ? 'active' : ''}">${esc(c.name)}</button>`).join('');
    renderFormulaList();
    if (ui.formula !== null) renderFormulaForm(ui.formula);
    else {
      $('book-chapter').textContent = CATEGORIES.find(c => c.id === ui.formulaCat).name;
      bookDetail.innerHTML = '<div class="book-intro"><div class="book-monogram" dir="ltr">ƒ(x)</div><h2>ספר הנוסחאות</h2><p>בחר נוסחה מהאינדקס כדי לפתוח את עמוד החישוב שלה.</p><p>אפשר גם לבחור קבוע או פונקציה ולהכניס אותם ישירות למחשבון.</p></div>';
    }
  }
  function renderFormulaList() {
    const list = $('f-list');
    if (!list) return;
    const q = ui.formulaQuery.trim().toLowerCase();
    let html = '';
    if (!q && ui.formulaCat === 'const') {
      html = CONSTANT_LIST.map(c => `<li><button data-insert="${esc(c.symbol)}"><span>${esc(c.label)}</span><span class="ltr">${esc(c.symbol)} = ${esc(fmt(c.value))} ${esc(c.unit || '')}</span></button></li>`).join('');
    } else if (!q && ui.formulaCat === 'func') {
      html = FUNCTION_LIST.map(f => `<li><button data-insert="${esc(f.insert)}"><span>${esc(f.label)}</span><span class="ltr">${esc(f.insert)}</span></button></li>`).join('');
    } else {
      const matches = FORMULAS.map((f, i) => ({ f, i })).filter(({ f }) => q
        ? (f.name + ' ' + (f.eq || '') + ' ' + CATEGORIES.find(c => c.id === f.cat).name).toLowerCase().includes(q)
        : f.cat === ui.formulaCat);
      html = matches.map(({ f, i }) => `<li><button data-formula="${i}" class="${ui.formula === i ? 'selected' : ''}" aria-pressed="${ui.formula === i}"><span>${esc(f.name)}</span><span class="ltr">${esc(f.eq ? prettyEq(f.eq) : '')}</span></button></li>`).join('');
      if (q) {
        html += CONSTANT_LIST.filter(c => (c.label + c.symbol).toLowerCase().includes(q))
          .map(c => `<li><button data-insert="${esc(c.symbol)}"><span>${esc(c.label)}</span><span class="ltr">${esc(c.symbol)}</span></button></li>`).join('');
        html += FUNCTION_LIST.filter(f => (f.label + ' ' + f.insert).toLowerCase().includes(q)).map(f => `<li><button data-insert="${esc(f.insert)}"><span>${esc(f.label)}</span><span class="ltr">${esc(f.insert)}</span></button></li>`).join('');
      }
      if (!html) html = '<li class="muted">לא נמצאו נוסחאות.</li>';
    }
    list.innerHTML = html;
  }
  function renderFormulaForm(i) {
    const f = FORMULAS[i], st = formState(i);
    const angleNote = (f.cat === 'calc' && engine.angle === 'DEG') ? 'מצב הזוויות הוא DEG. לחדו״א עם sin ו־cos עדיף RAD (מתג DEG/RAD).' : '';
    let rows;
    if (f.type === 'eq') {
      rows = Object.entries(f.vars).map(([v, label]) => {
        const isTarget = st.target === v;
        return `<div class="f-row ${isTarget ? 'target' : ''}">
          <input type="radio" name="f-target" value="${esc(v)}" ${isTarget ? 'checked' : ''} title="לחשב את ${esc(label)}">
          <label>${esc(label)}</label>
          <input class="screen-field" data-fvar="${esc(v)}" value="${isTarget ? '' : esc(st.values[v] ?? '')}" ${isTarget ? 'readonly placeholder="?"' : ''}>
        </div>`;
      }).join('');
    } else {
      rows = f.inputs.map(inp => `<div class="f-row">
          <span></span><label>${esc(inp.label)}</label>
          <input class="screen-field" data-fvar="${esc(inp.name)}" value="${esc(st.values[inp.name] ?? '')}" placeholder="${esc(inp.placeholder || (inp.optional ? 'לא חובה' : ''))}">
        </div>`).join('');
    }
    $('book-chapter').textContent = CATEGORIES.find(c => c.id === f.cat).name;
    bookDetail.innerHTML = `
      <div class="f-head"><h3>${esc(f.name)}</h3></div>
      ${f.eq ? `<div class="f-eq">${esc(prettyEq(f.eq))}</div>` : ''}
      ${f.type === 'eq' ? '<div class="muted">מסמנים מה לחשב וממלאים את השאר. אפשר להזין ביטויים ומשתנים.</div>' : ''}
      ${f.note ? `<div class="muted">${esc(f.note)}</div>` : ''}
      ${angleNote ? `<div class="muted">${esc(angleNote)}</div>` : ''}
      <div style="margin-top:8px">${rows}</div>
      <div class="f-results" id="f-results"></div>`;
    computeFormula(i);
  }
  function computeFormula(i) {
    const f = FORMULAS[i], st = formState(i), out = $('f-results');
    if (!out) return;
    ui.lastResults = null;
    const oldTarget = bookDetail.querySelector('.f-row.target .screen-field');
    if (oldTarget) oldTarget.value = '';
    const results = [];
    try {
      if (f.type === 'eq') {
        f.node = f.node || engine.parse(f.eq);
        const scope = new Map(Object.entries(CONSTANTS).map(([k, c]) => [k, c.value]));
        for (const v of Object.keys(f.vars)) {
          if (v === st.target) continue;
          const raw = (st.values[v] ?? '').trim();
          if (!raw) { out.innerHTML = '<div class="muted">ממתין לערכים…</div>'; return; }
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
            out.innerHTML = '<div class="muted">ממתין לערכים…</div>';
            return;
          }
          vals[inp.name] = inp.type === 'expr' || inp.type === 'text' ? raw : parseField(raw);
        }
        results.push(...f.run(vals, engine));
      }
    } catch (err) {
      out.innerHTML = `<div class="f-error">${esc(err instanceof CalcError ? err.message : 'ביטוי לא תקין')}</div>`;
      return;
    }
    out.innerHTML = results.map((r, k) => `<div class="f-result">
        <span>${esc(r.label)}</span>
        <span class="val">${esc(r.text ?? fmt(r.value))}</span>
        <span class="acts">
          ${r.value !== undefined ? `<button class="pbtn" data-act="r-use" data-k="${k}" title="הכנסה לשורת החישוב">הכנסה</button>` : ''}
          ${r.name ? `<button class="pbtn" data-act="r-store" data-k="${k}" title="שמירה כמשתנה ${esc(r.name)}">→ ${esc(r.name)}</button>` : ''}
          <button class="pbtn" data-act="r-note" data-k="${k}" title="העתקה למחברת">מחברת</button>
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
    if (b.dataset.cat) { ui.formulaCat = b.dataset.cat; ui.formulaQuery = ''; ui.formula = null; renderFormulas(); $('f-list').scrollTop = 0; turnBookPage(); return; }
    if (b.dataset.formula !== undefined) { ui.formula = Number(b.dataset.formula); renderFormulaList(); renderFormulaForm(ui.formula); bookDetail.scrollTop = 0; turnBookPage(); return; }
    if (b.dataset.insert !== undefined) { editor.insert(b.dataset.insert, 'value'); render(); flash(`נוסף: ${b.dataset.insert}`); focusExpr(); return; }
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
      case 'r-use': { const r = ui.lastResults.results[Number(b.dataset.k)]; editor.insert(formatNumber(r.value), 'value'); render(); flash('נוסף לשורת החישוב'); if (activeField()) activeField().blur(); focusExpr(); break; }
      case 'r-store': { const r = ui.lastResults.results[Number(b.dataset.k)]; engine.vars.set(r.name, r.value); save(); flash(`${r.name} = ${fmt(r.value)}`); break; }
      case 'r-note': formulaNote(Number(b.dataset.k)); break;
      case 'h-note': { const h = editor.history[Number(b.dataset.k)]; noteFromPanel({ expr: h.expr, src: h.expr, result: h.result, value: h.value }); break; }
      case 'h-clear': editor.history = []; save(); renderHistory(); render(); break;
    }
  });
  for (const surface of [panelBody, formulaBook]) surface.addEventListener('input', e => {
    const t = e.target;
    t.classList.remove('bad');
    if (t.id === 'f-query') { ui.formulaQuery = t.value; formulaBook.querySelectorAll('.chips button').forEach(c => c.classList.toggle('active', !t.value && c.dataset.cat === ui.formulaCat)); renderFormulaList(); return; }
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

  /* ---------- start ---------- */
  const versionLabel = $('app-version');
  if (typeof window.desktop?.version === 'string' && window.desktop.version) {
    versionLabel.textContent = 'v' + window.desktop.version;
    versionLabel.hidden = false;
  }
  load();
  setSkin(ui.skin);
  stage.classList.toggle('sci', ui.sci);
  stage.classList.toggle('notes', ui.notes);
  notebook.setOpen(ui.notes);
  render();
  applyLayout();
  focusExpr();
  window.desktop?.ready?.();
  window.addEventListener('load', requestLayout);
  if (document.fonts) document.fonts.ready.then(requestLayout);
})();
