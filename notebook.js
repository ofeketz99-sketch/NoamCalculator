/* Graph-paper notebook: calculation slips, handwritten notes and arrows, saved in localStorage. */
(function (root) {
  'use strict';
  const GRID = 20;
  const STORE = 'noam.notebook.v1';
  const uid = () => Math.random().toString(36).slice(2, 10);
  const blankPage = () => ({ id: uid(), items: [], arrows: [] });

  function createNotebook({ onOpen, onToggle }) {
    const $ = id => document.getElementById(id);
    const rootEl = $('notebook'), page = $('nb-page'), svg = $('nb-arrows'), scroller = $('nb-scroll');
    let state = load();
    let tool = 'select';
    let selected = null;          // { kind: 'item' | 'arrow', id }
    let activeCalc = null;
    let fresh = null;             // the calculation just written, for its pen stroke
    let editing = null;           // id of the text item being edited
    let engaged = false;          // last pointer interaction happened inside the notebook

    function load() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORE));
        if (saved && Array.isArray(saved.pages) && saved.pages.length) return saved;
      } catch { /* start fresh */ }
      return { pages: [blankPage()], current: 0 };
    }
    const save = () => localStorage.setItem(STORE, JSON.stringify(state));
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
        empty.textContent = 'לחץ על הנייר להעתקת החישוב';
        page.appendChild(empty);
      }
      items.forEach(item => page.appendChild(renderItem(item)));
      sizePage();
      renderArrows();
      renderBar();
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
        if (item.title) line('t', plain(item.title));
        if (item.letters) line('e', written(item.letters));
        if (item.given && item.given.length) line('given', item.given.map(([n, v]) => `<span>${n.length > 7 ? '' : math(n) + '&nbsp;=&nbsp;'}${written(v)}</span>`).join(''));
        if (item.expr) line('e', written(item.expr));
        line('r', `<span class="lead">${lead}</span><span class="end">${written(item.result)}</span>`);
        if (item.id === fresh) div.classList.add('fresh');
        if (item.id === activeCalc) div.classList.add('active');
        div.title = 'לחץ לפתיחת החישוב במחשבון';
      } else {
        div.textContent = item.text;
        div.dir = 'auto';
      }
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
      const add = (d, id) => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        if (id) g.dataset.arrow = id;
        if (selected && selected.kind === 'arrow' && selected.id === id) g.classList.add('selected');
        g.innerHTML = `<path class="hit" d="${d}"/><path class="line" d="${d}"/>`;
        svg.appendChild(g);
      };
      current().arrows.forEach(a => { const pts = endpoints(a); if (pts) add(arrowPath(pts), a.id); });
      if (preview) add(arrowPath(preview));
    }
    function renderBar() {
      const list = calcs(), idx = list.findIndex(c => c.id === activeCalc);
      $('nb-calc-label').textContent = !list.length ? 'אין חישובים' : idx < 0 ? `${list.length} חישובים` : `חישוב ${idx + 1}/${list.length}`;
      $('nb-calc-prev').disabled = !list.length;
      $('nb-calc-next').disabled = !list.length;
      $('nb-page-label').textContent = `דף ${state.current + 1}/${state.pages.length}`;
      $('nb-page-prev').disabled = state.current === 0;
      $('nb-page-next').disabled = state.current === state.pages.length - 1;
      $('nb-delete').disabled = !selected;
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
      const item = { id: uid(), type: 'calc', x: GRID * 2, y: nextFreeY(), ...entry };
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
    function startEditing(id) {
      const n = elOf(id);
      if (!n) return;
      editing = id;
      n.contentEditable = 'true';
      n.focus();
      const range = document.createRange();
      range.selectNodeContents(n);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      n.addEventListener('blur', () => finishEditing(id, n), { once: true });
      n.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); n.blur(); } e.stopPropagation(); });
    }
    function finishEditing(id, n) {
      editing = null;
      const item = find(id);
      if (!item) return;
      const text = n.innerText.replace(/\n+$/, '');
      if (!text.trim()) current().items = current().items.filter(i => i.id !== id);
      else item.text = text;
      save();
      render();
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

    page.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const target = e.target.closest('.nb-item');
      if (editing && target && target.dataset.id === editing) return;
      const pt = pagePoint(e);

      if (tool === 'text' && !target) {
        e.preventDefault();
        const item = { id: uid(), type: 'text', x: snap(pt.x - 4), y: snap(pt.y - 14), text: '' };
        current().items.push(item);
        tool = 'select';
        render();
        startEditing(item.id);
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
            const arrow = { id: uid(), from, to };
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
        if (item.type === 'calc') openCalc(item);
        else if (wasSelected) startEditing(id);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
    });
    page.addEventListener('dblclick', e => {
      const target = e.target.closest('.nb-text');
      if (target && editing !== target.dataset.id) startEditing(target.dataset.id);
    });
    document.addEventListener('pointerdown', e => { engaged = rootEl.contains(e.target); }, true);

    rootEl.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $('nb-delete').addEventListener('click', deleteSelected);
    $('nb-calc-prev').addEventListener('click', () => stepCalc(-1));
    $('nb-calc-next').addEventListener('click', () => stepCalc(1));
    $('nb-page-prev').addEventListener('click', () => goPage(state.current - 1));
    $('nb-page-next').addEventListener('click', () => goPage(state.current + 1));
    $('nb-page-add').addEventListener('click', () => { state.pages.push(blankPage()); goPage(state.pages.length - 1); });
    $('nb-close').addEventListener('click', () => onToggle(false));
    window.addEventListener('resize', () => { if (!rootEl.hidden) sizePage(); });

    return {
      render,
      resize: sizePage,
      addCalc,
      isOpen: () => !rootEl.hidden,
      isEditing: () => !!editing,
      setOpen(open) {
        rootEl.hidden = !open;
        if (open) render();
      },
      /* Delete/Backspace remove the selected note item while the notebook has the user's attention. */
      handleKey(e) {
        if (editing || rootEl.hidden || !engaged || !selected) return false;
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return true; }
        if (e.key === 'Escape') { select(null); return true; }
        return false;
      }
    };
  }

  root.createNotebook = createNotebook;
})(typeof globalThis !== 'undefined' ? globalThis : this);
