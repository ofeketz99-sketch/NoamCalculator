(function () {
  'use strict';
  const { Engine, Editor, formatNumber, CONSTANTS, CalcError, fractions, powers, structured } = Noam;
  const { CATEGORIES, FORMULAS, CONSTANT_LIST, FUNCTION_LIST } = NoamFormulas;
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
  const ui = { sci: false, notes: false, book: false, skin: 'ivory', panel: null, formula: null, entry: null, desk: 'walnut', paper: 'white', sound: true, deskAt: null, texAt: null, scale: 1, displayW: 0, formulaCat: 'math', formulaQuery: '', forms: {}, flash: null, historyIndex: -1, favs: [], recent: [] };

  /* ---------- persistence ---------- */
  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { saved = null; }
    if (!saved) { ['x', 'y', 'A', 'B'].forEach(n => engine.vars.set(n, 0)); return; }
    engine.angle = saved.angle === 'RAD' ? 'RAD' : 'DEG';
    engine.ans = Number(saved.ans) || 0;
    editor.decimals = ['0', '1', '2', '3', '4', 'F'].includes(String(saved.decimals)) ? String(saved.decimals) : 'F';
    if (['NORM', 'SCI'].includes(saved.notation)) editor.notation = saved.notation;
    editor.memory = Number(saved.memory) || 0;
    editor.history = Array.isArray(saved.history) ? saved.history : [];
    (saved.vars || []).forEach(([k, v]) => engine.vars.set(k, Number(v)));
    (saved.funcs || []).forEach(f => { try { engine.defineFunction(f.name, f.params, f.source); } catch { /* skip broken */ } });
    ui.sci = !!saved.sci;
    ui.notes = !!saved.notes;
    if (SKINS.includes(saved.skin)) ui.skin = saved.skin;
    if (typeof saved.desk === 'string') ui.desk = saved.desk;
    if (PAPERS.includes(saved.paper)) ui.paper = saved.paper;
    if (saved.sound === false) ui.sound = false;
    const point = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
    ui.deskAt = point(saved.deskAt); ui.texAt = point(saved.texAt);
    if (Number.isFinite(saved.scale)) ui.scale = Math.max(.45, Math.min(1, saved.scale));
    if (Number.isFinite(saved.displayW)) ui.displayW = Math.max(0, Math.min(720, saved.displayW));
    ui.book = !!saved.book;
    const names = v => Array.isArray(v) ? v.filter(n => typeof n === 'string' && FORMULAS.some(f => f.name === n)) : [];
    ui.favs = names(saved.favs); ui.recent = names(saved.recent).slice(0, 12);
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        angle: engine.angle, ans: engine.ans, decimals: editor.decimals, notation: editor.notation, memory: editor.memory,
        history: editor.history.slice(0, 80), vars: [...engine.vars],
        funcs: [...engine.funcs].map(([name, f]) => ({ name, params: f.params, source: f.source })),
        sci: ui.sci, notes: ui.notes, book: ui.book, skin: ui.skin, desk: ui.desk, paper: ui.paper,
        sound: ui.sound, deskAt: ui.deskAt, texAt: ui.texAt, scale: ui.scale, displayW: ui.displayW,
        favs: ui.favs, recent: ui.recent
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
    fitDigits();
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
    $('ann-not').classList.toggle('on', editor.notation !== 'NORM');
    renderSwitch($('angle-switch'), engine.angle);
    renderSwitch($('fix-switch'), editor.decimals);
    renderSwitch($('notation-switch'), editor.notation);
    renderSwitch($('note-switch'), ui.notes ? 'on' : 'off');
    renderHint();
    renderTape();
    renderNatural();
    if (ui.panel === 'actions') renderActions();
  }

  /* ---------- natural display: fractions drawn stacked ----------
     The text field stays underneath for the keyboard; on top, the same text is drawn with
     every (a)⁄(b) as a numerator over a bar over a denominator. Each character carries its
     index, so the caret and clicks map straight back to the text. */
  function renderNatural() {
    const text = editor.text, on = structured(text);
    exprLine.classList.toggle('stacked', on);
    if (!on) { natural.innerHTML = ''; return; }
    const byStart = new Map(fractions(text).map(f => [f.l0, f]));
    const byCaret = new Map(powers(text).map(p => [p.k, p]));
    const a = Math.min(editor.selStart, editor.selEnd), b = Math.max(editor.selStart, editor.selEnd);
    const anc = i => `<i class="anc" data-i="${i}"></i>`;
    const range = (from, to) => {
      let html = '';
      for (let i = from; i < to;) {
        const f = byStart.get(i);
        if (f && f.rc < to) {
          html += `<span class="frac">${anc(f.l0)}<span class="num">${anc(f.l0 + 1)}${range(f.l0 + 1, f.lc)}${anc(f.lc)}</span><span class="bar"></span><span class="den">${anc(f.r0 + 1)}${range(f.r0 + 1, f.rc)}${anc(f.rc)}</span></span>`;
          i = f.rc + 1;
        } else if (byCaret.has(i) && byCaret.get(i).e1 <= to) {
          const p = byCaret.get(i);
          html += `${anc(p.k)}<sup class="pow">${anc(p.e0)}${range(p.e0, p.e1)}${anc(p.e1)}</sup>`;
          i = p.paren && p.closed ? p.e1 + 1 : p.e1;
        } else {
          html += `<span class="ch${i >= a && i < b ? ' sel' : ''}" data-i="${i}">${esc(text[i])}</span>`;
          i++;
        }
      }
      return html;
    };
    natural.innerHTML = `<span class="nat-row">${range(0, text.length)}${anc(text.length)}</span><i class="nat-caret" id="nat-caret"></i>`;
    placeCaret();
  }
  function placeCaret() {
    const caret = $('nat-caret');
    if (!caret) return;
    const p = editor.selEnd;
    const el = natural.querySelector(`.anc[data-i="${p}"]`) || natural.querySelector(`.ch[data-i="${p}"]`);
    caret.hidden = !el || document.activeElement !== exprInput || editor.selStart !== editor.selEnd;
    if (!el) return;
    const box = natural.getBoundingClientRect(), r = el.getBoundingClientRect();
    const part = el.closest('.num, .den, .pow');
    const ref = part ? part.getBoundingClientRect() : natural.querySelector('.nat-row').getBoundingClientRect();
    const x = r.left - box.left + natural.scrollLeft;
    caret.style.left = x + 'px';
    caret.style.top = (ref.top - box.top) + 'px';
    caret.style.height = Math.max(14, ref.height) + 'px';
    // keep the caret in sight when the line is wider than the display
    if (x - natural.scrollLeft < 8) natural.scrollLeft = Math.max(0, x - 8);
    else if (x - natural.scrollLeft > natural.clientWidth - 8) natural.scrollLeft = x - natural.clientWidth + 8;
  }
  natural.addEventListener('mousedown', e => {
    e.preventDefault();
    let pos = editor.text.length;
    const ch = e.target.closest('.ch'), part = e.target.closest('.num, .den, .pow');
    if (ch) {
      const r = ch.getBoundingClientRect(), i = Number(ch.dataset.i);
      pos = e.clientX > r.left + r.width / 2 ? i + 1 : i;
    } else if (part) {
      const ancs = part.querySelectorAll(':scope > .anc');
      const r = part.getBoundingClientRect();
      pos = Number((e.clientX > r.left + r.width / 2 ? ancs[ancs.length - 1] : ancs[0]).dataset.i);
    } else {
      const r = natural.querySelector('.nat-row').getBoundingClientRect();
      pos = e.clientX < r.left ? 0 : editor.text.length;
    }
    editor.finished = false;
    pos = editor.snapCaret(pos);
    editor.setCaret(pos);
    exprInput.focus({ preventScroll: true });
    render();
  });
  exprInput.addEventListener('blur', () => { const c = $('nat-caret'); if (c) c.hidden = true; });
  exprInput.addEventListener('focus', () => requestAnimationFrame(placeCaret));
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
  function undo() { if (!editor.undo()) flash('אין מה לבטל'); }
  function redo() { if (!editor.redo()) flash('אין מה להחזיר'); }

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
      case 'vars': togglePanel('vars'); break;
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
    sound.key();
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 110);
  }
  document.querySelectorAll('.key').forEach(btn => {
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
    if (ui.historyIndex < 0) { editor.clearAll(); return; }
    editor.clearAll();
    editor.setText(items[ui.historyIndex].expr);
  }
  /* Esc takes back one thing, always the nearest: first what is being typed where the caret
     is (the book's search, the calculation), and only when there is nothing left to clear
     there, the thing that is open around it. Returns false when the calculation is to be
     cleared (by the clear key, as before). */
  function escapeFrom(t) {
    if (t.id === 'f-query') {
      if (t.value) {
        t.value = ''; ui.formulaQuery = '';
        formulaBook.querySelectorAll('#book-tabs button').forEach(c => c.classList.toggle('active', c.dataset.cat === ui.formulaCat));
        renderFormulaList();
        return true;
      }
      setBook(false); focusExpr(); return true;
    }
    if (ui.book && formulaBook.contains(t)) { setBook(false); focusExpr(); return true; }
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
      if (e.key.toLowerCase() === 'c' && !(t === exprInput && exprInput.selectionStart !== exprInput.selectionEnd)) { e.preventDefault(); copyResult(); }
      return;
    }
    if (e.altKey) return;
    // Inside fractions the arrows step over the hidden brackets, and up and down move between
    // numerator and denominator; elsewhere the field moves the caret itself.
    if (t === exprInput && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && structured(editor.text)) {
      e.preventDefault(); syncCaret();
      editor.moveCaret(e.key === 'ArrowLeft' ? -1 : 1);
      render(); return;
    }
    if (t === exprInput && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) {
      syncCaret();
      if (editor.moveVertical(e.key === 'ArrowDown' ? 1 : -1)) { e.preventDefault(); render(); focusExpr(); return; }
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
  const normalize = s => s.replace(/\*/g, '×').replace(/\/(?!d[A-Za-z])/g, '÷').replace(/-/g, '−');
  exprInput.addEventListener('input', () => {
    const raw = exprInput.value, caret = exprInput.selectionStart;
    const value = normalize(raw);
    if (value !== raw) { exprInput.value = value; exprInput.setSelectionRange(caret, caret); }
    editor.track('הקלדה', () => editor.setText(value, exprInput.selectionStart, exprInput.selectionEnd), 'type');
    render();
  });
  document.addEventListener('selectionchange', () => {
    if (document.activeElement !== exprInput) return;
    let { selectionStart: a, selectionEnd: b } = exprInput;
    if (a === b && structured(editor.text)) {
      const p = editor.snapCaret(a, a < editor.selEnd ? -1 : 1);
      if (p !== a) { a = b = p; exprInput.setSelectionRange(p, p); }
    }
    editor.setCaret(a, b);
    renderHint();
    if (exprLine.classList.contains('stacked')) renderNatural();
  });
  function copyResult() {
    if (editor.error) return;
    const text = formatNumber(editor.value(), editor.decimals, editor.notation).replace('ᴇ', 'E');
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
  // Space in front of a unit, box to box. The notebook's spiral reaches 10px into its gap.
  const GAP = { machine: 28, notes: 40, book: 28 };
  const unitOf = key => UNITS.find(u => u.key === key);
  const isOpen = key => key === 'machine' || (key === 'sci' ? ui.sci : key === 'notes' ? ui.notes : ui.book);
  const shown = u => !u.el.hidden;
  const deskEl = $('desk'), deskTex = $('desk-tex');
  const L = window.NoamLayout;
  let panelTarget = 0, panelMotion = null, preferredScale = 1;
  /* How much wider than its own the display is: as wide as the numbers on it need, never
     narrower than the person stretched it. extraNow is where it is going, extraShown what
     is drawn this frame while it gets there. */
  let extraNow = 0, extraShown = 0;
  function showExtra(px) {
    extraShown = px;
    machine.style.setProperty?.('--extra', Math.max(0, px).toFixed(1) + 'px');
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
  const area = () => ({ w: window.innerWidth, h: window.innerHeight });
  const mod = (a, n) => ((a % n) + n) % n;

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
    const lay = layout();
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
    const side = unitOf(key).side;
    for (let j = side === 'left' ? i + 1 : i - 1; j >= 0 && j < order.length; j += side === 'left' ? 1 : -1) {
      if (isOpen(order[j])) return order[j];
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
    const to = planFor(lay, changing ? changing.side : 'left', pin);
    const target = targetsFor(lay, to.s);
    if (!start.machine) start.machine = target.machine;

    const m = { t0: now, from: { ...frame }, to, target, start, phase: 'push', enter: null, leaving: [], done: change.done };
    if (exFrom !== extraNow) { m.extra = { from: exFrom, to: extraNow }; showExtra(exFrom); }

    // Opening: first the slide that ends against the neighbour, then the push.
    if (opening) {
      const nb = innerNeighbour(changing.key), base = start[nb] || target[nb], s0 = base.s;
      const touch = { x: base.x + (lay.pos[changing.key].x - lay.pos[nb].x) * s0, y: base.y + (lay.pos[changing.key].y - lay.pos[nb].y) * s0, s: s0, a: 0, o: 1 };
      const dir = changing.side === 'left' ? -1 : 1;
      let from = start[changing.key], fresh = false;
      if (!from) {
        // Off the desk on its own side, coming in out of nowhere.
        fresh = true;
        const width = changing.el.offsetWidth * s0;
        const edge = dir > 0 ? Math.max(frame.w, touch.x) : Math.min(0, touch.x + width) - width;
        from = { x: edge + dir * (60 + width * .22), y: touch.y - 6 * s0, s: s0, a: dir * 3, o: 0 };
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
        m.enter.from.x = m.enter.touch.x + m.enter.dir * run; m.enter.dist = run;
      }
    }
    for (const l of m.leaving) {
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
      impact(m.enter.dir, m.enter.key, now);
      m.phase = 'push';
      // The push began the moment the unit touched, not at this frame: no standstill at the blow.
      m.tPush = m.t0 + m.enter.dur;
    }
    const k = clamp01((now - m.tPush) / m.dur), e = m.curve(k);
    frame = lerpRect(m.from, m.to, e);
    if (m.extra) {
      showExtra(lerp(m.extra.from, m.extra.to, e));
      if (typeof fitDigits === 'function') fitDigits();
    }
    for (const [key, to] of Object.entries(m.target)) poses.set(key, lerpPose(m.start[key] || to, to, e));
    for (const l of m.leaving) {
      const nbStart = m.start[l.nb], nbNow = poses.get(l.nb) || nbStart;
      const tug = Math.sin(Math.min(1, k / .2) * Math.PI) * 7 * (1 - k);
      const out = ease.pull(Math.min(1, k * 1.25));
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
    deskDrag = { id: e.pointerId, kind: 'move', x0: e.clientX, y0: e.clientY, sx: e.screenX, sy: e.screenY, f0: { ...frame }, t0: { ...tex } };
    deskEl.classList.add('dragging');
  });
  $('desk-grip').addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    $('desk-grip').setPointerCapture(e.pointerId);
    homeY = frame.y;
    deskDrag = { id: e.pointerId, kind: 'scale', x0: e.clientX, y0: e.clientY, f0: { ...frame }, s0: preferredScale, lay: layout() };
  });
  function dragMove(e) {
    if (!deskDrag || e.pointerId !== deskDrag.id || motion) return;
    const dx = e.clientX - deskDrag.x0, dy = e.clientY - deskDrag.y0;
    if (deskDrag.kind === 'move') {
      frame = L.containFrame({ ...deskDrag.f0, x: deskDrag.f0.x + dx, y: deskDrag.f0.y + dy }, area());
      // the grain travels with the desk
      tex = { x: deskDrag.t0.x + (frame.x - deskDrag.f0.x), y: deskDrag.t0.y + (frame.y - deskDrag.f0.y) };
      paint();
    } else {
      // Drag the corner: the desk keeps its top left and everything on it scales.
      const lay = deskDrag.lay, w = Math.max(lay.w * .45, deskDrag.f0.w + dx);
      preferredScale = Math.max(.45, Math.min(1, deskDrag.s0 * w / deskDrag.f0.w));
      settle();
    }
  }
  function dragEnd(e) {
    if (!deskDrag || e.pointerId !== deskDrag.id) return;
    const d = deskDrag;
    deskDrag = null;
    deskEl.classList.remove('dragging');
    if (d.kind === 'move' && desktop?.sheetBounds) {
      const sheet = desktop.sheetBounds();
      const inside = sheet && e.screenX >= sheet.x && e.screenX < sheet.x + sheet.width && e.screenY >= sheet.y && e.screenY < sheet.y + sheet.height;
      if (sheet && !inside) hopDisplay(e, d); else rememberWhere();
    }
    if (d.kind === 'move') homeY = frame.y;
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
  function rememberWhere() {
    const sheet = desktop?.sheetBounds?.();
    if (sheet && frame) desktop.rememberDisplay({ x: sheet.x + frame.x + frame.w / 2, y: sheet.y + frame.y + frame.h / 2 });
  }
  // Dropped beyond the edge of this display: the sheet moves to the next one, and the
  // desk lands under the pointer there. Faded out for the moment the window moves.
  function hopDisplay(e, d) {
    const viewport = $('viewport');
    viewport.style.opacity = '0';
    const grabX = d.x0 - d.f0.x, grabY = d.y0 - d.f0.y;
    const next = desktop.moveToDisplay({ x: e.screenX, y: e.screenY });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (next) {
        frame = L.containFrame({ ...frame, x: e.screenX - next.x - grabX, y: e.screenY - next.y - grabY }, area());
        ui.deskAt = { x: Math.round(frame.x), y: Math.round(frame.y) };
        homeY = frame.y;
        save();
        settle();
      }
      viewport.style.transition = 'opacity .18s ease';
      viewport.style.opacity = '';
      setTimeout(() => { viewport.style.transition = ''; }, 220);
    }));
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
  const measureText = document.createElement('canvas').getContext('2d');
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
    const cs = getComputedStyle(exprInput);
    measureText.font = `${cs.fontSize} ${cs.fontFamily}`;
    const text = exprInput.value;
    const exprW = measureText.measureText(text).width + text.length * (parseFloat(cs.letterSpacing) || 0)
      + (exprLine.classList.contains('finished') ? 40 : 0) + 8;
    const need = Math.max(exprW, digitUnits * DIGIT_COMFORT * .75);
    const auto = need > own ? Math.ceil((need - own) / EXTRA_STEP) * EXTRA_STEP : 0;
    setExtra(Math.min(Math.max(auto, ui.displayW), EXTRA_MAX, roomForExtra()));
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
    ui.displayW = extraNow < 8 ? 0 : extraNow;
    save();
    fitDisplay();
  };
  stretchEl.addEventListener('pointerup', stretchEnd);
  stretchEl.addEventListener('pointercancel', stretchEnd);
  stretchEl.addEventListener('dblclick', () => { ui.displayW = 0; save(); fitDisplay(); });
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
      { transform: 'translateX(-10px)', opacity: .35 },
      { transform: 'none', opacity: 1 }
    ], { duration: opening ? 320 : 200, delay: opening ? 260 : 0, easing: 'cubic-bezier(.2,.65,.3,1)', fill: 'backwards' });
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
  $('expand').addEventListener('click', e => { e.stopPropagation(); if (ui.panel) closePanel(); else openPanel('vars'); });
  // A click on the display is a click to type: it puts the caret in the line. The expanded
  // display opens only from its own button.
  $('readout').addEventListener('click', e => {
    if (e.target.closest('#expr-line')) return;
    focusExpr();
  });

  function renderPanel() {
    panel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.panel));
    if (ui.panel === 'vars') renderVars();
    else if (ui.panel === 'history') renderHistory();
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
      ${rows || '<div class="muted">עוד לא נעשו פעולות. כל הקלדה, חישוב ומחיקה נרשמים כאן, ו־Ctrl+Z מבטל אותם.</div>'}`;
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
          <button class="pbtn" data-act="store" data-name="${esc(name)}" title="שמירת התוצאה האחרונה (${esc(fmt(engine.ans))}) ב־${esc(name)}"><span dir="ltr">← Ans</span></button>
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
  /* Set an equation the way a textbook prints it: letters in italic with their indices
     lowered (y2 → y₂, k_e → kₑ), function names upright, powers raised. Letters that are the
     formula's own variables carry data-v, so a click on one picks it as the unknown. */
  const UPRIGHT = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', 'sqrt', 'abs', 'min', 'max']);
  const TOKEN = /\^(\((?:[^()]|\([^()]*\))*\)|-?[\w.]+)|([A-Za-zα-ωΑ-Ωℎ][\wα-ωΑ-Ω₀-₉]*)|( - )|(\*)|([\s\S])/g;
  function typeset(src, vars = null) {
    let out = '';
    for (const m of String(src).matchAll(TOKEN)) {
      const [, sup, word, minus, times, ch] = m;
      if (sup !== undefined) out += `<sup>${typeset(sup.startsWith('(') ? sup.slice(1, -1) : sup, vars)}</sup>`;
      else if (word !== undefined) {
        if (UPRIGHT.has(word)) { out += `<span class="fn">${word}</span>`; continue; }
        const [, base, sub] = word.match(/^(.+?)_(.+)$/) || word.match(/^(.*[^\d])(\d+)$/) || [, word, ''];
        const body = `${esc(base)}${sub ? `<sub>${esc(sub)}</sub>` : ''}`;
        out += vars && vars.has(word) ? `<i class="v" data-v="${esc(word)}">${body}</i>` : `<i>${body}</i>`;
      }
      else if (minus) out += ' − ';
      else if (times) out += '·';
      else out += esc(ch);
    }
    return out;
  }
  const catIndex = id => CATEGORIES.findIndex(c => c.id === id);
  // Every formula has a number, chapter.position, as in a printed book: 3.12 is the twelfth formula of chapter 3.
  const FORMULA_NO = (() => { const seen = {}; return FORMULAS.map(f => `${catIndex(f.cat) + 1}.${seen[f.cat] = (seen[f.cat] || 0) + 1}`); })();
  function mark(text, q) {
    if (!q) return esc(text);
    const at = text.toLowerCase().indexOf(q);
    return at < 0 ? esc(text) : esc(text.slice(0, at)) + `<mark>${esc(text.slice(at, at + q.length))}</mark>` + esc(text.slice(at + q.length));
  }
  const catName = id => CATEGORIES[catIndex(id)].name;
  const entriesOf = cat => cat === 'const' ? CONSTANT_LIST : cat === 'func' ? FUNCTION_LIST : FORMULAS.filter(f => f.cat === cat);
  function renderFormulas() {
    $('f-query').value = ui.formulaQuery;
    $('book-tabs').innerHTML = CATEGORIES.map(c => {
      const on = c.id === ui.formulaCat && !ui.formulaQuery;
      return `<button type="button" role="tab" data-cat="${c.id}" aria-selected="${on}" class="${on ? 'active' : ''}"><span class="tab-n">${catIndex(c.id) + 1}</span>${esc(c.name)}</button>`;
    }).join('');
    renderFormulaList();
    renderQuick();
    if (ui.formula !== null) renderFormulaForm(ui.formula);
    else if (ui.entry) renderEntry(ui.entry);
    else renderChapterOpening();
  }
  /* The facing page keeps favourites and recently opened formulas at hand: names only, one click away. */
  function renderQuick() {
    const el = $('book-quick');
    if (!el) return;
    const chip = name => {
      const i = FORMULAS.findIndex(f => f.name === name);
      return i < 0 ? '' : `<button type="button" class="q-chip${ui.formula === i ? ' on' : ''}" data-formula="${i}" title="${FORMULA_NO[i]}  ${esc(name)}">${esc(name)}</button>`;
    };
    const favs = ui.favs.map(chip).join('');
    const recent = ui.recent.filter(n => !ui.favs.includes(n)).map(chip).join('');
    el.innerHTML = `<div class="q-row"><span class="q-label">סימניות</span><div class="q-chips">${favs || '<span class="q-empty">☆ ליד שם נוסחה מסמן אותה כאן</span>'}</div></div>
      <div class="q-row"><span class="q-label">אחרונות</span><div class="q-chips">${recent || '<span class="q-empty">נוסחאות שתפתחו יופיעו כאן</span>'}</div></div>`;
  }
  function pushRecent(name) {
    ui.recent = [name, ...ui.recent.filter(n => n !== name)].slice(0, 12);
    save();
  }
  function toggleFav(name) {
    ui.favs = ui.favs.includes(name) ? ui.favs.filter(n => n !== name) : [...ui.favs, name];
    save();
    renderQuick();
    const star = bookDetail.querySelector('.f-fav');
    if (star) { const on = ui.favs.includes(name); star.textContent = on ? '★' : '☆'; star.setAttribute('aria-pressed', String(on)); star.title = on ? 'הסרה מהמועדפים' : 'הוספה למועדפים'; }
  }
  function setChapter(cat, text = `פרק ${catIndex(cat) + 1} · ${catName(cat)}`) {
    const head = $('book-chapter');
    head.textContent = text;
    head.dataset.cat = cat;
  }
  function renderChapterOpening() {
    const c = CATEGORIES[catIndex(ui.formulaCat)];
    const n = entriesOf(c.id).length;
    setChapter(c.id);
    const kind = c.id === 'const' ? 'קבועים' : c.id === 'func' ? 'פונקציות' : 'נוסחאות';
    const ORD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'שמיני', 'תשיעי', 'עשירי'];
    const hint = c.id === 'const' || c.id === 'func'
      ? 'שורה במפתח נכנסת לשורת החישוב, או לשדה הנוסחה שבו עומד הסמן.'
      : 'פותחים נוסחה מהמפתח. לחיצה על אות בנוסחה קובעת מה לחשב.';
    bookDetail.innerHTML = `<div class="chapter-opening" data-cat="${c.id}">
        <div class="chapter-no">פרק ${ORD[catIndex(c.id)] || catIndex(c.id) + 1}</div>
        <h2>${esc(c.name)}</h2>
        <div class="chapter-rule" aria-hidden="true"></div>
        <p class="chapter-count">${n} ${kind}</p>
        <p class="chapter-hint">${esc(hint)}</p>
      </div>`;
  }

  function renderFormulaList() {
    const list = $('f-list');
    if (!list) return;
    const q = ui.formulaQuery.trim().toLowerCase();
    $('book-index-head').textContent = q ? 'חיפוש' : catName(ui.formulaCat);
    const tag = cat => q ? `<span class="toc-tag">${esc(catName(cat))}</span>` : '';
    const constRow = c => `<li><button type="button" data-insert="${esc(c.symbol)}" data-entry="c:${esc(c.symbol)}" class="${ui.entry === 'c:' + c.symbol ? 'selected' : ''}" title="הכנסת ${esc(c.symbol)} לחישוב">
        <span class="toc-line"><span class="toc-name">${mark(c.label, q)}</span>${tag('const')}<span class="toc-sym" dir="ltr">${typeset(c.symbol)}</span></span>
        <span class="toc-eq" dir="ltr">${c.value === Infinity ? '∞' : esc(fmt(c.value))}${c.unit ? ' ' + esc(c.unit) : ''}</span></button></li>`;
    const funcRow = f => `<li><button type="button" data-insert="${esc(f.insert)}" data-entry="f:${esc(f.insert)}" class="${ui.entry === 'f:' + f.insert ? 'selected' : ''}" title="הכנסת ${esc(f.insert)} לחישוב">
        <span class="toc-line"><span class="toc-name">${mark(f.label, q)}</span>${tag('func')}<span class="toc-sym fn" dir="ltr">${esc(f.insert.replace(/\($/, '( )'))}</span></span></button></li>`;
    const formulaRow = ({ f, i }) => `<li><button type="button" data-formula="${i}" class="${ui.formula === i ? 'selected' : ''}" aria-pressed="${ui.formula === i}">
        <span class="toc-line"><span class="toc-no">${FORMULA_NO[i]}</span><span class="toc-name">${mark(f.name, q)}</span>${tag(f.cat)}</span>
        ${f.eq ? `<span class="toc-eq" dir="ltr">${typeset(f.eq)}</span>` : ''}</button></li>`;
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
    setChapter(en.kind === 'c' ? 'const' : 'func');
    let body;
    if (en.kind === 'c') {
      const v = en.c.value === Infinity ? '∞' : fmt(en.c.value);
      body = `<div class="entry-sym" dir="ltr">${typeset(en.c.symbol)}</div>
        <h3 class="entry-title">${esc(en.title)}</h3>
        <div class="entry-value" dir="ltr">${typeset(en.c.symbol)} = ${esc(v)}${en.c.unit ? ` <span class="entry-unit">${esc(en.c.unit)}</span>` : ''}</div>`;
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
    editor.track(`הוספה: ${text}`, () => editor.insert(text, 'value'));
    save();
    render();
    focusExpr();
    return 'חישוב';
  }

  function renderFormulaForm(i) {
    const f = FORMULAS[i], st = formState(i);
    const angleNote = (f.cat === 'calc' && engine.angle === 'DEG') ? 'מצב הזוויות הוא DEG. לחדו״א עם sin ו־cos עדיף RAD (מתג DEG/RAD).' : '';
    const field = (name, value, extra = '') => `<input class="screen-field${extra}" data-fvar="${esc(name)}" value="${esc(value ?? '')}" spellcheck="false" autocomplete="off"`;
    let pick = '', rows;
    if (f.type === 'eq') {
      // "where:" as a textbook prints it, one line per letter. The line of the unknown has no
      // field to fill: the answer is written into it. A click on any other line makes it the unknown.
      pick = '<p class="f-where">כאשר: <span>(לוחצים על משתנה כדי לחשב אותו)</span></p>';
      rows = `<div role="radiogroup" aria-label="מה לחשב?" class="f-vars">${Object.entries(f.vars).map(([v, label]) => {
        const on = st.target === v;
        return `<div class="f-row${on ? ' target' : ''}">
          <button type="button" class="f-var" role="radio" data-target="${esc(v)}" aria-checked="${on}" title="${on ? 'זה מה שמחושב' : 'לחשב את ' + esc(label)}">
            <span class="f-sym" dir="ltr">${typeset(v)}</span><span class="f-label">${esc(label)}</span></button>
          ${on ? field(v, '', ' answer') + ' readonly tabindex="-1" placeholder="?">' : field(v, st.values[v]) + '>'}
        </div>`;
      }).join('')}</div>`;
    } else {
      rows = f.inputs.map(inp => {
        const wide = inp.type === 'expr' || inp.type === 'text';
        return `<label class="f-row${wide ? ' wide' : ''}">
          <span class="f-label">${esc(inp.label)}</span><span class="f-sym" dir="ltr">${wide || inp.name.length >= 4 ? '' : typeset(inp.name)}</span>
          ${field(inp.name, st.values[inp.name], wide ? ' wide' : '')} placeholder="${esc(inp.placeholder || (inp.optional ? 'לא חובה' : ''))}">
        </label>`;
      }).join('');
    }
    setChapter(f.cat);
    const notes = [f.note, angleNote].filter(Boolean);
    const vset = f.type === 'eq' ? new Set(Object.keys(f.vars)) : null;
    bookDetail.innerHTML = `
      <h3 class="f-title"><span class="f-no">${FORMULA_NO[i]}</span><span>${esc(f.name)}</span><button type="button" class="f-fav" data-act="fav" aria-pressed="${ui.favs.includes(f.name)}" title="${ui.favs.includes(f.name) ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}">${ui.favs.includes(f.name) ? '★' : '☆'}</button></h3>
      ${f.eq ? `<div class="f-eq"><span class="f-eq-body" dir="ltr">${typeset(f.eq, vset)}</span><span class="f-eqno">(${FORMULA_NO[i]})</span></div>` : ''}
      ${pick}
      <div class="f-rows">${rows}</div>
      <div class="f-results" id="f-results" aria-live="polite"></div>
      ${notes.map(n => `<p class="f-how">${esc(n)}</p>`).join('')}`;
    if (st.target) bookDetail.querySelectorAll(`.f-eq [data-v="${CSS.escape(st.target)}"]`).forEach(el => el.classList.add('on'));
    computeFormula(i);
  }
  function computeFormula(i) {
    const f = FORMULAS[i], st = formState(i), out = $('f-results');
    if (!out) return;
    ui.lastResults = null;
    const oldTarget = bookDetail.querySelector('.f-row.target .screen-field');
    if (oldTarget) oldTarget.value = '';
    const waiting = '<p class="f-waiting">ממלאים את השורות, והתשובה נכתבת כאן.</p>';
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
        <span class="val" dir="ltr">${r.name && r.text === undefined ? `${typeset(r.name)} = ` : ''}${esc(r.text ?? fmt(r.value))}</span>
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
    if (b.dataset.target !== undefined && ui.formula !== null) {
      formState(ui.formula).target = b.dataset.target;
      renderFormulaForm(ui.formula);
      const open = [...bookDetail.querySelectorAll('[data-fvar]:not([readonly])')];
      (open.find(el => !el.value) || open[0])?.focus({ preventScroll: true });
      return;
    }
    if (b.dataset.formula !== undefined) {
      ui.formula = Number(b.dataset.formula); ui.entry = null;
      pushRecent(FORMULAS[ui.formula].name);
      // from the quick strip the index turns to the formula's own chapter
      if (b.classList.contains('q-chip')) { ui.formulaCat = FORMULAS[ui.formula].cat; ui.formulaQuery = ''; renderFormulas(); }
      else { renderFormulaList(); renderQuick(); renderFormulaForm(ui.formula); }
      bookDetail.scrollTop = 0; turnBookPage(); return;
    }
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
      editor.track('שליפה מההיסטוריה', () => { editor.clearAll(); editor.setText(h.expr); });
      closePanel(); render(); return;
    }
    switch (act) {
      case 'back': ui.formula = null; renderFormulas(); break;
      case 'use': editor.track(`הוספה: ${b.dataset.name}`, () => editor.insert(b.dataset.name, 'value')); render(); flash(`נוסף: ${b.dataset.name}`); break;
      case 'store': engine.vars.set(b.dataset.name, engine.ans); save(); renderVars(); flash(`${b.dataset.name} = ${fmt(engine.ans)}`); break;
      case 'del': engine.vars.delete(b.dataset.name); save(); renderVars(); break;
      case 'delf': engine.funcs.delete(b.dataset.name); save(); renderVars(); break;
      case 'add': addVariable(); break;
      case 'r-use': { const r = ui.lastResults.results[Number(b.dataset.k)]; if (activeField()) activeField().blur(); syncCaret(); editor.track('הוספת תוצאה מהספר', () => editor.insert(formatNumber(r.value), 'value')); save(); render(); flash('נוסף לשורת החישוב'); focusExpr(); break; }
      case 'r-store': { const r = ui.lastResults.results[Number(b.dataset.k)]; engine.vars.set(r.name, r.value); save(); flash(`${r.name} = ${fmt(r.value)}`); break; }
      case 'r-note': formulaNote(Number(b.dataset.k)); break;
      case 'h-note': { const h = editor.history[Number(b.dataset.k)]; noteFromPanel({ expr: h.expr, src: h.expr, result: h.result, value: h.value }); break; }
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
  /* The index by keyboard: from the search box ↓ goes into the list, ↑ and ↓ walk it, Enter
     opens (the button's own click); in the search box Enter opens the first match. */
  formulaBook.addEventListener('keydown', e => {
    const t = e.target, list = $('f-list');
    const rows = () => [...list.querySelectorAll('button')];
    if (t.id === 'f-query') {
      if (e.key === 'ArrowDown') { e.preventDefault(); rows()[0]?.focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); rows()[0]?.click(); }
      return;
    }
    if (!list.contains(t) || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const all = rows(), k = all.indexOf(t);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : k + (e.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) $('f-query').focus();
    else all[Math.min(next, all.length - 1)]?.focus();
  });
  // A letter of the printed equation picks the unknown, like its line under "where:".
  bookDetail.addEventListener('click', e => {
    const v = e.target.closest('.f-eq [data-v]');
    if (v) bookDetail.querySelector(`.f-var[data-target="${CSS.escape(v.dataset.v)}"]`)?.click();
  });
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
        for (let k = r; k > 2; k -= 2.4) { g.strokeStyle = `rgba(255,255,255,${.022 + rnd() * .02})`; g.lineWidth = 1.1; g.beginPath(); g.ellipse(0, 0, k, k * .85, 0, 0, Math.PI * 2); g.stroke(); }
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
  document.addEventListener('pointerdown', e => { if (!looks.hidden && !e.target.closest('#looks, #looks-btn')) showLooks(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !looks.hidden) { e.stopPropagation(); showLooks(false); } }, true);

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
  setExtra(ui.displayW);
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
