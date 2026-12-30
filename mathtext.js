/* A calculation as it is written by hand.
   The calculator keeps every calculation as one line of text: √((1370×0.7)⁄(4×5.67ᴇ−8)).
   This file reads that line into what is drawn (fractions over a bar, roots under a roof,
   raised powers, limits above and below) and knows where the caret can stand in it. The
   display, the history and the notebook all draw through it, so they always look alike.

   Brackets that only hold a part together (of a fraction, a root, a power) are not drawn. */
(function (root, factory) {
  const api = factory(root.NoamUnits || (typeof require === 'function' ? require('./units.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoamMath = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';
  const LETTER = 'A-Za-zα-ωΑ-Ωϑϕℎℏ_';
  const NAME = new RegExp(`[${LETTER}][${LETTER}0-9₀-₉]*`, 'y');
  const DERIV = /d(²?)\/d([A-Za-z])²?\(/y;
  const EXPONENT = new RegExp(`[−-]?(?:(?:\\d+\\.?\\d*|\\.\\d+)(?:ᴇ[−-]?\\d*)?|[${LETTER}][${LETTER}0-9₀-₉]*)?`, 'y');
  const at = (re, text, i) => { re.lastIndex = i; return re.exec(text); };

  /* Where each bracket closes. One that is still open closes at the end of the text. */
  function brackets(text) {
    const match = new Map(), stack = [];
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '"') quoted = !quoted;
      else if (quoted) continue;
      else if (text[i] === '(') stack.push(i);
      else if (text[i] === ')' && stack.length) { const o = stack.pop(); match.set(o, i); match.set(i, o); }
    }
    stack.forEach(o => match.set(o, text.length));
    return match;
  }
  const balance = text => {
    let open = 0;
    for (const ch of text) { if (ch === '(') open++; else if (ch === ')' && open) open--; }
    return text + ')'.repeat(open);
  };

  /* ---------- reading ----------
     A slot is a stretch of the text the caret can walk in: { from, to, items }.
     An item is { k, s, e } (kind, start, end) and, for a structure, its slots. */
  function read(text) {
    const match = brackets(text), end = text.length;
    const after = o => Math.min(end, match.get(o) + 1);
    const slot = (from, to) => ({ from, to, items: items(from, to) });
    // the arguments between a bracket and its close, split at the commas that belong to it
    function args(open) {
      const to = match.get(open), out = [];
      let from = open + 1;
      for (let i = from; i < to; i++) {
        if (text[i] === '"') { const q = text.indexOf('"', i + 1); i = q < 0 || q > to ? to : q; }
        else if (text[i] === '(') i = match.get(i);
        else if (text[i] === ',') { out.push([from, i]); from = i + 1; }
      }
      out.push([from, to]);
      return out;
    }
    function call(kind, s, open, extra = {}) {
      return { k: kind, s, e: after(open), slots: args(open).map(([a, b]) => slot(a, b)), ...extra };
    }
    const whole = (kind, s, open, extra = {}) => ({ k: kind, s, e: after(open), slots: [slot(open + 1, match.get(open))], ...extra });
    function items(from, to) {
      const out = [];
      let i = from;
      const push = item => { out.push(item); i = Math.max(i + 1, item.e); };
      while (i < to) {
        const ch = text[i];
        let m;
        // a unit after its number, or after the arrow of a conversion, is one thing
        if (ch === ' ' && out.length) {
          const prev = out[out.length - 1], after = prev.k === 'exp' || prev.k === 'pow' || (prev.k === 'ch' && /[\d.]/.test(text[prev.s])) ? U.after(text, i)
            : text[prev.s] === '→' ? U.read(text, i + 1) : null;
          if (after && after.e <= to) { push({ k: 'unit', s: i, e: after.e, text: after.u.text }); continue; }
        }
        if (ch === '"') { const q = text.indexOf('"', i + 1); const e = q < 0 || q >= to ? to : q + 1; for (; i < e; i++) out.push({ k: 'ch', s: i, e: i + 1, quote: true }); continue; }
        if (ch === '(') {
          const c = match.get(i);
          if (text[c + 1] === '⁄' && text[c + 2] === '(') {
            const e = after(c + 2);
            // a power or a % after it would belong to the denominator alone: then it is not drawn as one fraction
            if (!'^²³!%⁻°⁄'.includes(text[e] || ' ')) { push({ k: 'frac', s: i, e, slots: [slot(i + 1, c), slot(c + 3, match.get(c + 2))] }); continue; }
          }
          push(whole('paren', i, i)); continue;
        }
        if ((ch === '√' || ch === '∛') && text[i + 1] === '(') { push(whole('root', i, i + 1, { index: ch === '∛' ? '3' : '' })); continue; }
        if (text.startsWith('ⁿ√(', i)) { push(call('nroot', i, i + 2)); continue; }
        if ('∫ΣΠ'.includes(ch) && text[i + 1] === '(') { push(call('big', i, i + 1, { sign: ch })); continue; }
        if ((m = at(DERIV, text, i))) { push(call('deriv', i, i + m[0].length - 1, { second: !!m[1], by: m[2] })); continue; }
        if ((m = at(NAME, text, i))) {
          const name = m[0].slice(0, to - i), e = i + name.length;
          if (text.startsWith('⁻¹(', e)) { push(whole('fn', i, e + 2, { name, inverse: true })); continue; }
          if (text[e] === '(' && e < to) {
            if (name === 'sqrt') push(whole('root', i, e, { index: '' }));
            else if (name === 'cbrt') push(whole('root', i, e, { index: '3' }));
            else if (name === 'abs') push(whole('abs', i, e));
            else if (name === 'lim') push(call('lim', i, e));
            else if (name === 'root' && args(e).length === 2) push(call('nroot', i, e, { swapped: true }));
            else if (name === 'log' && args(e).length === 2) push(call('logb', i, e));
            else push(whole('fn', i, e, { name }));
            continue;
          }
          push({ k: 'name', s: i, e, name }); continue;
        }
        if (ch === '^') {
          if (text[i + 1] === '(') push(whole('pow', i, i + 1, { hidden: true }));
          else {
            const len = Math.min(at(EXPONENT, text, i + 1)[0].length, to - i - 1);
            let e = i + 1 + len;
            if (len && text[e] === '(' && /[A-Za-z]$/.test(text.slice(i + 1, e))) e = after(e);   // 2^sin(x)
            push({ k: 'pow', s: i, e, slots: [slot(i + 1, e)] });
          }
          continue;
        }
        if (ch === 'ᴇ') {
          const len = Math.min(/^[−-]?\d*/.exec(text.slice(i + 1))[0].length, to - i - 1);
          push({ k: 'exp', s: i, e: i + 1 + len, slots: [slot(i + 1, i + 1 + len)] }); continue;
        }
        if (text.startsWith('⁻¹', i)) { push({ k: 'raised', s: i, e: i + 2, text: '−1' }); continue; }
        if (ch === '²' || ch === '³') { push({ k: 'raised', s: i, e: i + 1, text: ch === '²' ? '2' : '3' }); continue; }
        push({ k: 'ch', s: i, e: i + 1 });
      }
      return out;
    }
    return slot(0, end);
  }

  /* ---------- the caret ---------- */
  function stops(text) {
    const set = new Set();
    (function walk(slot) {
      set.add(slot.from); set.add(slot.to);
      for (const it of slot.items) { set.add(it.s); set.add(it.e); (it.slots || []).forEach(walk); }
    })(read(text));
    return [...set].sort((a, b) => a - b);
  }
  /* The slots around a place in the text, from the whole line inwards: [{ slot, item, index }]. */
  function around(text, a, b = a) {
    const path = [{ slot: read(text), item: null, index: 0 }];
    for (;;) {
      let next = null;
      for (const item of path[path.length - 1].slot.items) {
        const index = (item.slots || []).findIndex(s => a >= s.from && b <= s.to);
        if (index >= 0) { next = { slot: item.slots[index], item, index }; break; }
      }
      if (!next) return path;
      path.push(next);
    }
  }
  /* A stretch widened until it holds only whole items, so taking it out never breaks a bracket. */
  function wholeRange(text, a, b) {
    if (a > b) [a, b] = [b, a];
    if (a === b) return [a, b];
    const { slot } = around(text, a, b).pop();
    for (const it of slot.items) { if (a > it.s && a < it.e) a = it.s; if (b > it.s && b < it.e) b = it.e; }
    return [a, b];
  }
  /* Where the operand that ends at the caret begins: 2πr| → before the 2, 5+(a+b)| → before the bracket. */
  function operandStart(text, pos) {
    const path = around(text, pos);
    // after 2^4 the operand is the whole power, not the 4
    while (path.length > 1 && ['pow', 'exp'].includes(path[path.length - 1].item.k) && path[path.length - 1].item.e === pos && path[path.length - 1].slot.from < pos) path.pop();
    const { slot } = path.pop();
    let start = pos;
    for (let n = slot.items.length - 1; n >= 0; n--) {
      const it = slot.items[n];
      if (it.e > start) continue;
      if (it.e < start || (it.k === 'ch' && !it.quote && '+−-×÷·*/=,⁄'.includes(text[it.s]))) break;
      start = it.s;
    }
    return start;
  }
  const unwrap = t => t[0] === '(' && brackets(t).get(0) === t.length - 1 && t.length > 1 ? t.slice(1, -1) : t;

  /* ---------- from a printed line to a written one ----------
     a×b÷c becomes a×b over c, and a power of 1/4 or 0.25 becomes a fourth root. The value
     is the same; only the way it is written changes. */
  function stack(text) {
    text = balance(text);
    const match = brackets(text);
    let i = 0;
    const POST = /[²³!%°]|⁻¹/y;
    function list(to) {
      let out = '';
      while (i < to) {
        if ('+−-=,;'.includes(text[i]) || /\s/.test(text[i])) { out += text[i++]; continue; }
        const from = i;
        if (text[i] === '→') { const r = U.read(text, i + 1 + /^ */.exec(text.slice(i + 1))[0].length); if (r) { out += '→ ' + r.u.text; i = r.e; continue; } }
        out += product(to);
        if (i === from) out += text[i++];
      }
      return out;
    }
    function product(to) {
      let left = factor(to), any = left !== '';
      while (any && i < to) {
        if (text[i] === '÷') {
          i++;
          const sign = '−-'.includes(text[i] || ' ') ? text[i++] : '', right = sign + factor(to);
          if (!right) return left + '÷';
          left = `(${unwrap(left)})⁄(${unwrap(right)})`;
        } else if ('×·*'.includes(text[i])) {
          const sign = text[i++], minus = '−-'.includes(text[i] || ' ') ? text[i++] : '';
          left += sign + minus + factor(to);
        } else {
          const right = factor(to);
          if (!right) break;
          left += right;
        }
      }
      return left;
    }
    function inside(open) { i = open + 1; const c = match.get(open), t = list(c); i = c + 1; return t; }
    function factor(to) {
      if (i >= to) return '';
      let out = '', m;
      if (text[i] === '"') { const q = text.indexOf('"', i + 1), e = q < 0 ? to : q + 1; out = text.slice(i, e); i = e; return out; }
      if (text[i] === '(') {
        out = `(${inside(i)})`;
        if (text[i] === '⁄' && text[i + 1] === '(') { i++; out += `⁄(${inside(i)})`; return out; }
      } else if ((m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:ᴇ[−-]?\d+)?/.exec(text.slice(i, to)))) { out = m[0]; i += out.length; const r = U.after(text, i); if (r && r.e <= to) { out += ' ' + r.u.text; i = r.e; } }
      else if ((m = at(DERIV, text, i))) { i += m[0].length - 1; out = m[0] + inside(i) + ')'; }
      else if (text.startsWith('ⁿ√(', i)) { i += 2; out = `ⁿ√(${inside(i)})`; }
      else if ('√∛∫ΣΠ'.includes(text[i])) { out = text[i++]; if (text[i] === '(') { const t = inside(i); out += `(${'√∛'.includes(out) ? unwrap(t) : t})`; } else out += factor(to); }
      else if ((m = at(NAME, text, i))) {
        out = m[0]; i += out.length;
        if (text.startsWith('⁻¹(', i)) { out += '⁻¹'; i += 2; }
        if (text[i] === '(') out += `(${inside(i)})`;
      } else if ('π∞'.includes(text[i])) out = text[i++];
      else return '';
      for (;;) {
        if ((m = at(POST, text, i)) && i < to) { out += m[0]; i += m[0].length; continue; }
        if (text[i] === '^' && i < to) {
          i++;
          const minus = '−-'.includes(text[i] || ' ') ? text[i++] : '', power = minus + factor(to);
          const nth = /^\(\(1\)⁄\((\d+)\)\)$/.exec(power), n = nth ? Number(nth[1]) : /^0?\.\d+$/.test(power) ? 1 / Number(power) : 0;
          if (n >= 2 && Number.isInteger(n)) out = n === 2 ? `√(${unwrap(out)})` : `ⁿ√(${n},${unwrap(out)})`;
          else out += '^' + power;
          continue;
        }
        return out;
      }
    }
    return list(text.length);
  }

  /* One line of plain text, for the paper roll and for copying. */
  const RAISED = { '-': '⁻', '−': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const raise = t => [...t].map(c => RAISED[c]).join('');
  const plain = text => String(text).replace(/→ ?/g, ' → ')
    .replace(/ᴇ([−-]?\d+)/g, (_, n) => '×10' + raise(n))
    .replace(/ⁿ√\((\d+),/g, (_, n) => raise(n) + '√(')
    .replace(/\^\(?([−-]?\d+)(?![\d.])\)?/g, (all, n) => all[1] === '(' && !all.endsWith(')') ? all : raise(n))
    .replace(/\((\d[\d.]*|[A-Za-zα-ωΑ-Ω][\w₀-₉]*)\)⁄/g, '$1⁄').replace(/⁄\((\d[\d.]*|[A-Za-zα-ωΑ-Ω][\w₀-₉]*)\)/g, '⁄$1').replace(/⁄/g, '/');

  /* ---------- drawing ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Names whose tail is an index, though it has no digit or underscore to say so.
  const SUBS = { Veq: ['V', 'eq'], Req: ['R', 'eq'], Rp: ['R', 'p'], Td: ['T', 'd'], Ts: ['T', 's'], Tf: ['T', 'f'], Tb: ['T', 'b'],
    zb: ['z', 'b'], es: ['e', 's'], Patm: ['P', 'atm'], Ap: ['A', 'p'], Pe: ['P', 'e'], an: ['a', 'n'], Sn: ['S', 'n'] };
  const splitName = n => SUBS[n] || (n.match(/^(.+?)_(.+)$/) || n.match(/^(\D+?)(\d+)$/) || [n, n, '']).slice(1);
  function nameHTML(n) {
    const [base, sub] = splitName(n);
    return `<var${base.length > 1 ? ' class="long"' : ''}>${esc(base)}</var>${sub ? `<sub>${esc(sub)}</sub>` : ''}`;
  }
  const unitHTML = t => esc(t).replace(/⁻([¹²³⁴])/g, '−$1').replace(/[¹²³⁴]/g, c => `<sup>${'¹²³⁴'.indexOf(c) + 1}</sup>`);
  const RADICAL = '<svg class="rad" viewBox="0 0 10 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="0.4,14.5 2.8,12.8 6,23 9.8,0"/></svg>';
  const TALL = new Set(['frac', 'nroot', 'big', 'deriv', 'lim']);
  const tall = slot => slot.items.some(it => TALL.has(it.k) || (it.slots && !['pow', 'exp'].includes(it.k) && it.slots.some(tall)));
  const boundName = (text, prefer) => {
    const seen = new Set((text.match(/[A-Za-zθ][A-Za-z0-9_]*/g) || []));
    return [prefer, 'x', 't', 'n', 'k', 'i', 'u', 'θ', 'y', 'z'].find(n => seen.has(n)) || prefer;
  };
  /* opts: edit – leave a mark at every place the caret can stand, for the display;
           sel – [from, to], drawn as selected; names – letters that carry data-v;
           on – the letter being worked out. */
  function html(text, opts = {}) {
    const { edit = false, sel = null, names = null, on = null } = opts;
    const mark = i => edit ? `<i class="anc" data-i="${i}"></i>` : '';
    const picked = it => sel && sel[0] !== sel[1] && it.s >= sel[0] && it.e <= sel[1] ? ' sel' : '';
    const part = (slot, cls = '') => `<span class="slot${cls ? ' ' + cls : ''}${slot.from === slot.to ? ' empty' : ''}" data-from="${slot.from}" data-to="${slot.to}">${draw(slot)}${mark(slot.to)}</span>`;
    const bracket = (slot, inner) => tall(slot)
      ? `<span class="pt l"></span>${inner}<span class="pt r"></span>`
      : `<span class="p">(</span>${inner}<span class="p">)</span>`;
    const fraction = (a, b, cls = '') => `<span class="frac${cls}"><span class="up">${a}</span><span class="bar"></span><span class="dn">${b}</span></span>`;
    // what stands above and below a sign, with the sign exactly in the middle of the line
    const limits = (top, sign, bottom) => `<span class="lims"><span class="up">${top}</span>${sign}<span class="dn">${bottom}</span></span>`;
    function draw(slot) {
      const its = slot.items, out = [];
      its.forEach((it, n) => {
        const one = body(it, its[n - 1], its[n + 1]);
        if (it.k === 'pow' || it.k === 'raised') {
          const base = n ? out.pop() : '';
          const big = it.slots && tall(it.slots[0]);
          out.push(`<span class="powb${big ? ' big' : ''}">${base}${one}</span>`);
        } else out.push(one);
      });
      return out.join('');
    }
    function body(it, prev, next) {
      const s = it.slots || [], cls = picked(it), m = it.k === 'ch' ? '' : mark(it.s);
      const src = slot => text.slice(slot.from, slot.to);
      switch (it.k) {
        case 'ch': {
          let ch = text[it.s], kind = '';
          if ('+−-×÷·*=⁄'.includes(ch)) {
            const unary = '−-'.includes(ch) && (!prev || (prev.k === 'ch' && '+−-×÷·*=,⁄'.includes(text[prev.s])));
            kind = unary ? ' neg' : ' op';
            if ('×·*'.includes(ch)) ch = [prev, next].some(x => x && x.k === 'name') ? '·' : '×';
            if (ch === '-') ch = '−';
          } else if (ch === ',') kind = ' comma'; else if (ch === '→') kind = ' op'; else if (ch === ' ') kind = ' gap';
          return `<span class="ch${kind}${cls}" data-i="${it.s}">${esc(ch)}</span>`;
        }
        case 'name': {
          const v = names && names.includes(it.name);
          return `${m}<span class="nm${v ? ' v' : ''}${it.name === on ? ' on' : ''}${cls}"${v ? ` data-v="${esc(it.name)}"` : ''}>${nameHTML(it.name)}</span>`;
        }
        case 'unit': return `${m}<span class="un${cls}">${unitHTML(it.text)}</span>`;
        case 'raised': return `${m}<sup class="${cls.trim()}">${it.text}</sup>`;
        case 'pow': return `${m}<sup class="${cls.trim()}">${part(s[0])}</sup>`;
        case 'exp': return `${m}<span class="exp10${cls}"><span class="op">×</span>10<sup>${part(s[0])}</sup></span>`;
        case 'paren': return `${m}<span class="grp${cls}">${bracket(s[0], part(s[0]))}</span>`;
        case 'fn': return `${m}<span class="grp${cls}"><span class="fn">${esc(it.name)}</span>${it.inverse ? '<sup>−1</sup>' : ''}${bracket(s[0], part(s[0]))}</span>`;
        case 'frac': return `${m}<span class="grp${cls}">${fraction(part(s[0]), part(s[1]))}</span>`;
        case 'abs': return `${m}<span class="grp abs${cls}">${part(s[0])}</span>`;
        case 'root': return `${m}<span class="root${cls}">${it.index ? `<span class="ix">${it.index}</span>` : ''}${RADICAL}<span class="roof">${part(s[0])}</span></span>`;
        case 'nroot': {
          const [n, x] = it.swapped ? [s[1], s[0]] : s;
          return `${m}<span class="root${cls}"><span class="ix">${n ? part(n) : ''}</span>${RADICAL}<span class="roof">${x ? part(x) : ''}</span></span>`;
        }
        case 'logb': return `${m}<span class="grp${cls}"><span class="fn">log</span><sub>${part(s[1])}</sub>${bracket(s[0], part(s[0]))}</span>`;
        case 'big': {
          const named = s.length === 4, [a, b] = named ? [s[2], s[3]] : [s[1], s[2]];
          const by = named ? text.slice(s[1].from, s[1].to) : boundName(src(s[0]), it.sign === '∫' ? 'x' : 'n');
          const low = a ? part(a) : '', high = b ? part(b) : '';
          const sum = it.sign !== '∫', inner = part(s[0]);
          return `${m}<span class="grp${cls}">${limits(high, `<span class="sign${sum ? '' : ' int'}">${it.sign}</span>`, (sum ? `${nameHTML(by)}<span class="op">=</span>` : '') + low)}${sum ? bracket(s[0], inner) : inner + `<span class="dx">d${nameHTML(by)}</span>`}</span>`;
        }
        case 'deriv': {
          const by = nameHTML(it.by), up = it.second ? 'd<sup>2</sup>' : 'd', down = `d${by}${it.second ? '<sup>2</sup>' : ''}`;
          return `${m}<span class="grp${cls}">${fraction(`<span class="slot">${up}</span>`, `<span class="slot">${down}</span>`)}${bracket(s[0], part(s[0]))}${s[1] ? `<span class="where">${by}<span class="op">=</span>${part(s[1])}</span>` : ''}</span>`;
        }
        case 'lim': {
          const named = s.length === 3, to = named ? s[2] : s[1], by = named ? src(s[1]) : boundName(src(s[0]), 'x');
          return `${m}<span class="grp${cls}">${limits('', '<span class="fn">lim</span>', `${nameHTML(by)}<span class="op">→</span>${to ? part(to) : ''}`)}${bracket(s[0], part(s[0]))}</span>`;
        }
      }
      return '';
    }
    const top = read(text);
    return `<span class="mth">${draw(top)}${mark(top.to)}</span>`;
  }

  /* ---------- a decimal as it would be written: 0.58333… is 7/12, 1.0471… is π/3 ---------- */
  function ratio(v, most) {
    let [h0, h1, k0, k1] = [0, 1, 1, 0], x = Math.abs(v);
    for (let n = 0; n < 24; n++) {
      const a = Math.floor(x);
      [h0, h1] = [h1, a * h1 + h0]; [k0, k1] = [k1, a * k1 + k0];
      if (k1 > most) return null;
      if (Math.abs(h1 / k1 - Math.abs(v)) <= 4e-13 * Math.max(1e-3, Math.abs(v))) return [h1, k1];
      if (x === a) return null;
      x = 1 / (x - a);
    }
    return null;
  }
  function exact(v) {
    if (!Number.isFinite(v) || v === 0 || Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4 || Number.isInteger(v)) return null;
    const sign = v < 0 ? '−' : '', over = (n, d) => sign + (d === 1 ? n : `(${n})⁄(${d})`);
    const r = ratio(v, 1000);
    if (r) return over(String(r[0]), r[1]);
    const p = ratio(v / Math.PI, 24);
    if (p && p[0] < 1000) return over(p[0] === 1 ? 'π' : `${p[0]}π`, p[1]);
    const q = ratio(v * v, 100);
    if (q && q[0] <= 10000) {
      let n = q[0] * q[1], out = 1;                      // √(p/q) = √(pq)/q
      for (let k = Math.floor(Math.sqrt(n)); k > 1; k--) if (n % (k * k) === 0) { n /= k * k; out = k; break; }
      let d = q[1], a = out, b = d;
      while (b) [a, b] = [b, a % b];
      return over((out / a === 1 ? '' : out / a) + `√(${n})`, d / a);
    }
    return null;
  }

  return { read, stops, around, wholeRange, operandStart, unwrap, balance, brackets, stack, plain, html, unitHTML, nameHTML, splitName, exact };
});
