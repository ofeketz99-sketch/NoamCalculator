/* Graph-paper notebook: calculation slips, handwritten notes and arrows, saved in localStorage. */
(function (root) {
  'use strict';
  const GRID = 20;
  const STORE = 'noam.notebook.v1';
  const uid = () => Math.random().toString(36).slice(2, 10);
  const blankPage = grid => ({ id: uid(), items: [], arrows: [], grid: grid || 'grid' });
  /* Each choice names a face for Latin and one for Hebrew, so a mixed line looks like one hand. */
  const FONTS = {
    clean: ['נקי', "'Segoe UI', Arial, sans-serif"],
    hand: ['כתב יד', "'Gveret Levin', 'Segoe Print', 'Cambria Math', cursive"],
    math: ['מתמטי', "'Cambria Math', Cambria, 'Segoe UI', serif"],
    david: ['דוד', "Cambria, 'Nb David', David, 'Times New Roman', serif"],
    frank: ['פרנק ריהל', "Georgia, 'Nb Frank', FrankRuehl, 'Times New Roman', serif"],
    gisha: ['גישה', "Gisha, 'Segoe UI', sans-serif"],
    arial: ['אריאל', 'Arial, sans-serif'],
    mono: ['מכונת כתיבה', "Consolas, 'Nb Rod', Rod, monospace"]
  };
  const SIZES = [11, 12, 14, 16, 18, 20, 24, 28, 34, 42];
  const INKS = { blue: ['כחול', '#1d3f91'], black: ['שחור', '#26282c'], red: ['אדום', '#b3261e'], green: ['ירוק', '#1f6b3a'] };
  const ALIGNS = { start: 'M2 3h12M6 6.5h8M2 10h12M8 13.5h6', center: 'M2 3h12M4 6.5h8M2 10h12M5 13.5h6', end: 'M2 3h12M2 6.5h8M2 10h12M2 13.5h6' };
  const PARTS = { title: 'שם', letters: 'נוסחה', given: 'נתונים', expr: 'הצבה' };
  const isHebrew = t => /^[^A-Za-zא-ת]*[א-ת]/.test(t);

  function createNotebook({ onOpen, onToggle }) {
    const $ = id => document.getElementById(id);
    const rootEl = $('notebook'), page = $('nb-page'), svg = $('nb-arrows'), scroller = $('nb-scroll');
    let state = load();
    let tool = 'select';
    let selected = null;          // { kind: 'item' | 'arrow', id }
    let activeCalc = null;
    let fresh = null;             // the calculation just written, for its pen stroke
    let editing = null;           // id of the text item being edited
    let resume = null;            // a note whose font is being picked: writing goes on after it
    let engaged = false;          // last pointer interaction happened inside the notebook

    function load() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORE));
        if (saved && Array.isArray(saved.pages) && saved.pages.length) return saved;
      } catch { /* start fresh */ }
      return { pages: [blankPage()], current: 0 };
    }
    // what was last chosen is what the next note starts with
    state.style = { text: { font: 'clean', fs: 16, ink: 'blue' }, calc: { font: 'math', fs: 20, ink: 'blue', hide: [] }, ...state.style };
    const past = [];
    let last = { pages: JSON.stringify(state.pages), current: state.current };
    function save() {
      const pages = JSON.stringify(state.pages);
      if (pages !== last.pages) { past.push(last); if (past.length > 80) past.shift(); }
      last = { pages, current: state.current };
      localStorage.setItem(STORE, JSON.stringify(state));
    }
    function undo() {
      const back = past.pop();
      if (!back) return;
      last = back;
      state.pages = JSON.parse(back.pages); state.current = back.current;
      selected = null; activeCalc = null;
      localStorage.setItem(STORE, JSON.stringify(state));
      render();
    }
    const current = () => state.pages[state.current];
    const snap = v => Math.max(0, Math.round(v / GRID) * GRID);
    const find = id => current().items.find(i => i.id === id);
    const elOf = id => page.querySelector(`.nb-item[data-id="${id}"]`);
    const calcs = () => current().items.filter(i => i.type === 'calc').sort((a, b) => a.y - b.y || a.x - b.x);

    /* ---------- rendering ---------- */
    function render() {
      page.querySelectorAll('.nb-item, .nb-empty').forEach(n => n.remove());
      const items = current().items;
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'nb-empty';
        empty.textContent = 'לחיצה על הנייר שבמדפסת מעתיקה לכאן את החישוב. לחיצה כפולה על הדף פותחת טקסט';
        page.appendChild(empty);
      }
      page.dataset.grid = current().grid || 'grid';
      items.forEach(item => { const n = renderItem(item); page.appendChild(n); fit(item, n); });
      sizePage();
      renderArrows();
      renderBar();
    }
    const look = item => ({ ...(item.type === 'calc' ? { font: 'math', fs: 20 } : { font: 'clean', fs: 16 }), ink: 'blue', ...item });
    function dress(item, n) {
      const s = look(item), fs = s.fs;
      n.style.fontFamily = (FONTS[s.font] || FONTS.clean)[1];
      n.style.fontSize = fs + 'px';
      n.style.color = (INKS[s.ink] || INKS.blue)[1];
      n.classList.toggle('marked', !!item.mark);
      if (item.type === 'calc') return;
      n.style.lineHeight = Math.ceil(fs * 1.25 / 10) * 10 + 'px';       // rows stay on the squares
      n.style.fontWeight = item.bold ? 700 : 400;
      n.style.textAlign = item.align || 'start';
      n.style.width = item.w ? item.w + 'px' : '';
      n.style.maxWidth = (isHebrew(n.textContent) ? page.clientWidth : page.clientWidth - item.x) - 6 + 'px';
    }
    // A long calculation is written smaller rather than run off the paper.
    function fit(item, n) {
      // a wider font never pushes a note off the paper
      if (item.type === 'text') { const over = item.x + n.offsetWidth + 6 - page.clientWidth; if (over > 0) n.style.left = Math.max(0, item.x - over) + 'px'; }
      const room = page.clientWidth - item.x - 14;
      if (item.type !== 'calc' || room < 80 || n.offsetWidth <= room) return;
      n.style.fontSize = Math.max(9, look(item).fs * (room - 20) / (n.offsetWidth - 20)).toFixed(1) + 'px';
    }
    function renderItem(item) {
      const div = document.createElement('div');
      div.className = `nb-item nb-${item.type}`;
      div.dataset.id = item.id;
      div.style.left = item.x + 'px';
      div.style.top = item.y + 'px';
      if (item.type === 'calc') {
        /* As it would be written in an exercise book: the formula, what is given, the numbers
           in their places, and the result. */
        const M = root.NoamMath, math = t => M.html(t);
        const line = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; div.appendChild(d); };
        const plain = t => { const d = document.createElement('i'); d.textContent = t; return d.innerHTML; };
        const written = t => { const s = M.stack(String(t)); return s.length ? math(s) : plain(t); };
        const isName = /^[A-Za-zα-ωΑ-Ω][\wα-ωΑ-Ω₀-₉]{0,7}$/.test(item.name || '');
        const lead = isName ? math(item.name) + '&nbsp;=' : item.name ? plain(item.name) + ' =' : '=';
        const shows = part => item[part] && !(item.hide || []).includes(part);
        if (shows('title')) line('t', plain(item.title));
        if (shows('letters')) line('e', written(item.letters));
        if (shows('given') && item.given.length) line('given', item.given.map(([n, v]) => `<span>${n.length > 7 ? '' : math(n) + '&nbsp;=&nbsp;'}${written(v)}</span>`).join(''));
        if (shows('expr')) line('e', written(item.expr));
        line('r', `<span class="lead">${lead}</span><span class="end">${written(item.result)}</span>`);
        if (item.id === fresh) div.classList.add('fresh');
        if (item.id === activeCalc) div.classList.add('active');
      } else {
        div.textContent = item.text;
        div.dir = 'auto';
      }
      dress(item, div);
      if (selected && selected.kind === 'item' && selected.id === item.id) div.classList.add('selected');
      return div;
    }
    function sizePage() {
      let bottom = 0;
      page.querySelectorAll('.nb-item').forEach(n => { bottom = Math.max(bottom, n.offsetTop + n.offsetHeight); });
      current().arrows.forEach(a => [a.from, a.to].forEach(end => { if (end.y !== undefined) bottom = Math.max(bottom, end.y); }));
      page.style.height = Math.max(scroller.clientHeight, bottom + 240) + 'px';
    }
    function rectOf(id) {
      const n = elOf(id);
      return n ? { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight } : null;
    }
    function edgePoint(rect, toward) {
      const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      const dx = toward.x - cx, dy = toward.y - cy, pad = 6;
      const tx = dx ? ((dx > 0 ? rect.x + rect.w + pad : rect.x - pad) - cx) / dx : Infinity;
      const ty = dy ? ((dy > 0 ? rect.y + rect.h + pad : rect.y - pad) - cy) / dy : Infinity;
      const t = Math.min(tx, ty, 1);
      return { x: cx + dx * t, y: cy + dy * t };
    }
    function endpoints(arrow) {
      const center = end => {
        if (end.item) { const r = rectOf(end.item); return r && { x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r }; }
        return { x: end.x, y: end.y };
      };
      const a = center(arrow.from), b = center(arrow.to);
      if (!a || !b) return null;
      const p1 = a.rect ? edgePoint(a.rect, b) : a;
      const p2 = b.rect ? edgePoint(b.rect, a) : b;
      return [p1, p2];
    }
    function arrowPath([p1, p2]) {
      // a slight bow, like a pen stroke
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
      const bow = Math.min(18, len * 0.08);
      const cx = mx - dy / len * bow, cy = my + dx / len * bow;
      return `M${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    function renderArrows(preview) {
      svg.querySelectorAll('g').forEach(g => g.remove());
      const add = (d, id, ink_) => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        if (id) g.dataset.arrow = id;
        const ink = INKS[ink_];
        if (ink) g.style.color = ink[1];
        if (selected && selected.kind === 'arrow' && selected.id === id) g.classList.add('selected');
        g.innerHTML = `<path class="hit" d="${d}"/><path class="line" d="${d}"/>`;
        svg.appendChild(g);
      };
      current().arrows.forEach(a => { const pts = endpoints(a); if (pts) add(arrowPath(pts), a.id, a.ink); });
      if (preview) add(arrowPath(preview), null, state.style.text.ink);
      placeGrip();
    }
    /* The handle of the selected note: a text is made wider or narrower by it, a calculation larger or smaller. */
    const grip = document.createElement('i');
    grip.className = 'nb-grip';
    page.appendChild(grip);
    const chosen = () => selected && selected.kind === 'item' ? find(selected.id) : null;
    function placeGrip() {
      const item = chosen(), r = item && rectOf(item.id);
      grip.hidden = !r || !!editing;
      if (!r) return;
      const left = item.type === 'text' && isHebrew(item.text);
      grip.style.left = (left ? r.x - 4 : r.x + r.w + 4) + 'px';
      grip.style.top = (item.type === 'text' ? r.y + r.h / 2 : r.y + r.h + 4) + 'px';
      grip.classList.toggle('wide', item.type === 'text');
    }
    grip.addEventListener('pointerdown', e => {
      const item = chosen();
      if (!item || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const n = elOf(item.id), from = pagePoint(e), r = rectOf(item.id), left = isHebrew(item.text || ''), fs = parseFloat(n.style.fontSize);
      grip.setPointerCapture(e.pointerId);
      const move = ev => {
        const p = pagePoint(ev), dx = p.x - from.x;
        if (item.type === 'text') {
          const w = Math.max(40, Math.min(left ? r.x + r.w : page.clientWidth - r.x - 4, r.w + (left ? -dx : dx)));
          item.w = Math.round(w);
          if (left) { item.x = r.x + r.w - item.w; n.style.left = item.x + 'px'; }
          dress(item, n);
        } else {
          item.fs = Math.max(11, Math.min(42, Math.round(fs * Math.max(.2, (r.w + dx) / r.w))));
          dress(item, n); fit(item, n);
        }
        renderArrows(); renderFormat();
      };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('lostpointercapture', up); save(); render(); };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('lostpointercapture', up);
    });

    /* ---------- how a note looks ----------
       One row under the header, always in the same place. It shows and changes the selected
       note; with none selected, what the next note will look like, and the page itself. */
    const bar = $('nb-format'), fontSelect = $('nb-font'), gridSelect = $('nb-grid');
    fontSelect.innerHTML = Object.entries(FONTS).map(([k, [name, face]]) => `<option value="${k}" style="font-family: ${face.replace(/"/g, '')}">${name}</option>`).join('');
    $('nb-inks').innerHTML = Object.entries(INKS).map(([k, [name, c]]) => `<button type="button" data-ink="${k}" aria-label="${name}" style="--c: ${c}"></button>`).join('');
    $('nb-parts').innerHTML = Object.entries(PARTS).map(([k, name]) => `<button type="button" data-part="${k}">${name}</button>`).join('');
    function renderFormat() {
      const item = chosen(), arrow = selected && selected.kind === 'arrow' && current().arrows.find(a => a.id === selected.id);
      const s = item ? look(item) : arrow ? { ink: 'blue', ...arrow } : state.style.text;
      bar.dataset.for = item ? item.type : arrow ? 'arrow' : 'page';
      fontSelect.value = s.font || 'clean';
      gridSelect.value = current().grid || 'grid';
      $('nb-size-label').textContent = s.fs || '';
      $('nb-bold').classList.toggle('active', !!s.bold);
      $('nb-mark').classList.toggle('active', !!s.mark);
      $('nb-mark').disabled = !item;
      $('nb-align').querySelector('path').setAttribute('d', ALIGNS[s.align || 'start']);
      bar.querySelectorAll('[data-ink]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ink === s.ink)));
      if (item && item.type === 'calc') bar.querySelectorAll('[data-part]').forEach(b => {
        const has = b.dataset.part === 'title' || (b.dataset.part === 'given' ? !!(item.given || []).length : !!item[b.dataset.part]);
        b.disabled = !has;
        b.setAttribute('aria-pressed', String(!!item[b.dataset.part] && has && !(item.hide || []).includes(b.dataset.part)));
      });
      $('nb-undo').disabled = !past.length;
    }
    function restyle(patch, keep = true) {
      const item = chosen();
      if (!item) {
        const arrow = selected && current().arrows.find(a => a.id === selected.id);
        if (arrow) { if (patch.ink) arrow.ink = patch.ink; } else if (keep) Object.assign(state.style.text, patch);
        save(); renderArrows(); renderFormat();
        return;
      }
      if (keep) Object.assign(state.style[item.type], patch);
      const n = elOf(item.id), right = n.offsetLeft + n.offsetWidth;
      Object.assign(item, patch);
      dress(item, n); fit(item, n);
      if (item.type === 'text' && isHebrew(n.textContent)) { item.x = Math.max(0, right - n.offsetWidth); n.style.left = item.x + 'px'; }
      if (editing) { renderArrows(); renderFormat(); return; }
      save();
      render();
    }
    function sizeBy(step) {
      const item = chosen(), fs = item ? look(item).fs : state.style.text.fs;
      const next = step > 0 ? SIZES.find(s => s > fs) : SIZES.findLast(s => s < fs);
      if (next) restyle({ fs: next });
    }
    bar.addEventListener('mousedown', e => { if (e.target.tagName !== 'SELECT') e.preventDefault(); });      // the caret stays in the note
    bar.addEventListener('keydown', e => { if (e.target.tagName === 'SELECT') e.stopPropagation(); });
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const item = chosen();
      if (b.dataset.ink) restyle({ ink: b.dataset.ink });
      else if (b.dataset.part) {
        const part = b.dataset.part, hide = item.hide || [];
        if (part === 'title' && !item.title) { startTitle(item.id); return; }
        restyle({ hide: hide.includes(part) ? hide.filter(p => p !== part) : [...hide, part] });
      } else if (b.id === 'nb-smaller') sizeBy(-1);
      else if (b.id === 'nb-larger') sizeBy(1);
      else if (b.id === 'nb-bold') restyle({ bold: !(item || state.style.text).bold });
      else if (b.id === 'nb-mark') restyle({ mark: !item.mark }, false);
      else if (b.id === 'nb-align') { const all = Object.keys(ALIGNS); restyle({ align: all[(all.indexOf(item?.align || 'start') + 1) % 3] }, false); }
      else if (b.id === 'nb-undo') undo();
      else if (b.id === 'nb-page-del') {
        if (state.pages.length > 1) state.pages.splice(state.current, 1); else state.pages = [blankPage(current().grid)];
        goPage(state.current);
      }
    });
    fontSelect.addEventListener('change', () => { restyle({ font: fontSelect.value }); fontSelect.blur(); });
    gridSelect.addEventListener('change', () => { current().grid = gridSelect.value; save(); render(); gridSelect.blur(); });
    fontSelect.addEventListener('blur', () => { const id = resume; resume = null; if (id && elOf(id)) startEditing(id); });

    function renderBar() {
      const list = calcs(), idx = list.findIndex(c => c.id === activeCalc);
      $('nb-calc-label').textContent = !list.length ? 'אין חישובים' : idx < 0 ? list.length === 1 ? 'חישוב אחד' : `${list.length} חישובים` : `חישוב ${idx + 1}/${list.length}`;
      $('nb-calc-prev').disabled = !list.length;
      $('nb-calc-next').disabled = !list.length;
      $('nb-page-label').textContent = `דף ${state.current + 1}/${state.pages.length}`;
      $('nb-page-prev').disabled = state.current === 0;
      $('nb-page-next').disabled = state.current === state.pages.length - 1;
      $('nb-delete').disabled = !selected;
      renderFormat();
      rootEl.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
      page.classList.toggle('tool-text', tool === 'text');
      page.classList.toggle('tool-arrow', tool === 'arrow');
    }

    /* ---------- actions ---------- */
    function nextFreeY() {
      let bottom = GRID;
      page.querySelectorAll('.nb-item').forEach(n => { bottom = Math.max(bottom, n.offsetTop + n.offsetHeight); });
      return snap(bottom + GRID * 1.5);
    }
    function addCalc(entry) {
      const item = { id: uid(), type: 'calc', x: GRID * 2, y: nextFreeY(), ...state.style.calc, ...entry };
      current().items.push(item);
      activeCalc = item.id;
      select({ kind: 'item', id: item.id });
      save();
      fresh = item.id;
      render();
      fresh = null;
      const n = elOf(item.id);
      if (n) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function openCalc(item) {
      activeCalc = item.id;
      render();
      const n = elOf(item.id);
      if (n) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      engaged = false;                 // from here the keyboard is the calculator's
      onOpen(item);
    }
    function stepCalc(delta) {
      const list = calcs();
      if (!list.length) return;
      const idx = list.findIndex(c => c.id === activeCalc);
      const next = idx < 0 ? (delta > 0 ? 0 : list.length - 1) : (idx + delta + list.length) % list.length;
      openCalc(list[next]);
    }
    function select(sel) {
      selected = sel;
      page.querySelectorAll('.nb-item.selected').forEach(n => n.classList.remove('selected'));
      if (sel && sel.kind === 'item') { const n = elOf(sel.id); if (n) n.classList.add('selected'); }
      renderArrows();
      $('nb-delete').disabled = !selected;
      renderFormat();
    }
    function deleteSelected() {
      if (!selected) return;
      const p = current();
      if (selected.kind === 'item') {
        p.items = p.items.filter(i => i.id !== selected.id);
        p.arrows = p.arrows.filter(a => a.from.item !== selected.id && a.to.item !== selected.id);
        if (activeCalc === selected.id) activeCalc = null;
      } else p.arrows = p.arrows.filter(a => a.id !== selected.id);
      selected = null;
      save();
      render();
    }
    function setTool(t) { tool = t; select(null); renderBar(); }
    function caretAtEnd(n) {
      n.contentEditable = 'plaintext-only';
      n.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(n);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    function startEditing(id) {
      const n = elOf(id), item = find(id);
      if (!n) return;
      select({ kind: 'item', id });
      editing = id;
      placeGrip();
      caretAtEnd(n);
      // Hebrew is written leftwards: its right edge is the one that stays
      const right = item.text ? item.x + n.offsetWidth : item.x;
      const grow = () => {
        dress(item, n);
        if (item.w) return;
        const rtl = isHebrew(n.textContent), edge = item.text || !rtl ? right : right + 6;
        item.x = Math.max(0, rtl ? edge - n.offsetWidth : item.text ? item.x : right);
        n.style.left = item.x + 'px';
      };
      n.addEventListener('input', grow);
      n.addEventListener('blur', e => {
        if (e.relatedTarget === fontSelect) resume = id;
        finishEditing(id, n);
      }, { once: true });
      n.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); n.blur(); }
        if (e.ctrlKey && e.code === 'KeyB') { e.preventDefault(); restyle({ bold: !item.bold }); }
        e.stopPropagation();
      });
    }
    function finishEditing(id, n) {
      editing = null;
      const item = find(id);
      if (!item) return;
      const text = n.innerText.replace(/\n+$/, '');
      if (!text.trim() && resume !== id) { current().items = current().items.filter(i => i.id !== id); selected = null; }
      else item.text = text;
      save();
      render();
    }
    // The name of a calculation is the user's to write.
    function startTitle(id) {
      const n = elOf(id), item = find(id);
      item.hide = (item.hide || []).filter(p => p !== 'title');
      let t = n.querySelector('.t');
      if (!t) { t = document.createElement('div'); t.className = 't'; n.prepend(t); }
      editing = id;
      placeGrip();
      caretAtEnd(t);
      t.addEventListener('blur', () => { editing = null; item.title = t.textContent.trim(); save(); render(); }, { once: true });
      t.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); t.blur(); } e.stopPropagation(); });
    }
    function goPage(index) {
      state.current = Math.max(0, Math.min(state.pages.length - 1, index));
      selected = null; activeCalc = null;
      save();
      scroller.scrollTop = 0;
      render();
    }

    /* ---------- pointer handling ---------- */
    const pagePoint = e => {
      const r = page.getBoundingClientRect();
      // Coordinates are stored in unscaled graph-paper pixels.
      return {
        x: (e.clientX - r.left) * (page.offsetWidth / (r.width || 1)),
        y: (e.clientY - r.top) * (page.offsetHeight / (r.height || 1))
      };
    };
    const itemAt = e => { const n = document.elementFromPoint(e.clientX, e.clientY); return n && n.closest ? n.closest('.nb-item') : null; };

    function writeAt(pt) {
      const item = { id: uid(), type: 'text', x: Math.max(0, pt.x - 4), y: snap(pt.y - 10), ...state.style.text, text: '' };
      current().items.push(item);
      tool = 'select';
      render();
      startEditing(item.id);
    }
    page.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const target = e.target.closest('.nb-item');
      if (editing && target && target.dataset.id === editing) return;
      const pt = pagePoint(e);

      if (tool === 'text' && !(target && target.classList.contains('nb-calc'))) {
        e.preventDefault();
        if (target) { tool = 'select'; startEditing(target.dataset.id); renderBar(); } else writeAt(pt);
        return;
      }
      if (tool === 'arrow') {
        e.preventDefault();
        const fromEl = target;
        const from = fromEl ? { item: fromEl.dataset.id } : { x: snap(pt.x), y: snap(pt.y) };
        const startCenter = fromEl ? { x: fromEl.offsetLeft + fromEl.offsetWidth / 2, y: fromEl.offsetTop + fromEl.offsetHeight / 2 } : from;
        page.setPointerCapture(e.pointerId);
        const move = ev => {
          const p = pagePoint(ev);
          const a = fromEl ? edgePoint(rectOf(from.item), p) : startCenter;
          renderArrows([a, p]);
        };
        const up = ev => {
          page.removeEventListener('pointermove', move);
          page.removeEventListener('pointerup', up);
          const p = pagePoint(ev);
          const toEl = itemAt(ev);
          const to = toEl ? { item: toEl.dataset.id } : { x: snap(p.x), y: snap(p.y) };
          const same = toEl && fromEl && toEl === fromEl;
          const tooShort = !toEl && !fromEl && Math.hypot(p.x - startCenter.x, p.y - startCenter.y) < 16;
          if (!same && !tooShort) {
            const arrow = { id: uid(), from, to, ink: state.style.text.ink };
            current().arrows.push(arrow);
            selected = { kind: 'arrow', id: arrow.id };
            save();
          }
          tool = 'select';
          render();
        };
        page.addEventListener('pointermove', move);
        page.addEventListener('pointerup', up);
        return;
      }

      const hit = e.target.closest('g[data-arrow]');
      if (hit) { select({ kind: 'arrow', id: hit.dataset.arrow }); return; }
      if (!target) { select(null); return; }

      // select + drag
      e.preventDefault();
      const id = target.dataset.id, item = find(id);
      const wasSelected = selected && selected.kind === 'item' && selected.id === id;
      select({ kind: 'item', id });
      const start = pagePoint(e), origin = { x: item.x, y: item.y };
      let moved = false;
      target.setPointerCapture(e.pointerId);
      const move = ev => {
        const p = pagePoint(ev);
        const dx = p.x - start.x, dy = p.y - start.y;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        target.classList.add('dragging');
        const maxX = page.clientWidth - target.offsetWidth - 4;
        item.x = Math.max(0, Math.min(maxX, origin.x + dx));
        item.y = Math.max(0, origin.y + dy);
        target.style.left = item.x + 'px';
        target.style.top = item.y + 'px';
        renderArrows();
      };
      const up = () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
        target.classList.remove('dragging');
        if (moved) {
          item.x = snap(item.x); item.y = snap(item.y);
          save();
          render();
          return;
        }
        // one click only picks a note, so its looks can be changed; a calculation is opened by two
        if (item.type === 'text' && wasSelected) startEditing(id);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
    });
    page.addEventListener('dblclick', e => {
      const at = document.elementFromPoint(e.clientX, e.clientY), target = at?.closest('.nb-item');
      if (editing || !at || !page.contains(at)) return;
      if (!target) { if (!at.closest('g[data-arrow], .nb-grip')) writeAt(pagePoint(e)); return; }
      const item = find(target.dataset.id);
      if (item.type === 'text') startEditing(item.id);
      else if (at.closest('.t')) startTitle(item.id);
      else openCalc(item);
    });
    document.addEventListener('pointerdown', e => { engaged = rootEl.contains(e.target); }, true);

    rootEl.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $('nb-delete').addEventListener('click', deleteSelected);
    $('nb-calc-prev').addEventListener('click', () => stepCalc(-1));
    $('nb-calc-next').addEventListener('click', () => stepCalc(1));
    $('nb-page-prev').addEventListener('click', () => goPage(state.current - 1));
    $('nb-page-next').addEventListener('click', () => goPage(state.current + 1));
    $('nb-page-add').addEventListener('click', () => { state.pages.push(blankPage(current().grid)); goPage(state.pages.length - 1); });
    $('nb-close').addEventListener('click', () => onToggle(false));
    window.addEventListener('resize', () => { if (!rootEl.hidden) sizePage(); });
    // the handwriting comes from a file: widths are measured with it, not with its stand-in
    document.fonts?.load("16px 'Gveret Levin'", 'אa').then(() => { if (!rootEl.hidden && !editing) render(); }, () => {});

    return {
      render,
      resize: sizePage,
      addCalc,
      isOpen: () => !rootEl.hidden,
      isEditing: () => !!editing || !!resume,
      setOpen(open) {
        rootEl.hidden = !open;
        if (open) render();
      },
      /* Delete/Backspace remove the selected note item while the notebook has the user's attention. */
      handleKey(e) {
        if (editing || rootEl.hidden || !engaged) return false;
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyZ' && past.length) { e.preventDefault(); undo(); return true; }
        if (!e.ctrlKey && !e.altKey && e.key.length === 1) engaged = false;       // typing goes to the calculator
        if (!selected) return false;
        if (e.key === 'Enter' && chosen()?.type === 'text') { e.preventDefault(); startEditing(selected.id); return true; }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return true; }
        if (e.key === 'Escape') { select(null); return true; }
        return false;
      }
    };
  }

  root.createNotebook = createNotebook;
})(typeof globalThis !== 'undefined' ? globalThis : this);
