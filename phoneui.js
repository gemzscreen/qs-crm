/*
 * QS CRM v5.12.0 — phone layout helpers shared by index.html, pricing.html and estimate.html. Nothing here changes data.
 *  - Filters: a bar with a search box and filters gets one "Filters" button; the filters open under it (phones only, CSS in each page).
 *  - Short rows: <table data-c="k=Code;t=Description;v=Price B$;m=Unit|Conf."> shows each row as two lines on a phone
 *    (t title, v main figure, k code, m small details, w full width); the rest shows when the row is tapped.
 *    "Label:" shows the column name in front of the figure, "t=Label+" keeps the small text under the title.
 *  - 50 rows at a time on a phone, with a "Show 50 more" button. Wider screens show the full table as before.
 *  - <div class="pcol" data-pcol="Title">: folded behind a button on a phone.
 * v5.38.0, index.html only (its styles are in phone.css, loaded for phones only):
 *  - Every table wider than the phone turns into cards by itself: number and status on the first line, the title, then each figure
 *    under its column name. Tables of figures (5 or more number columns), comparisons and the 5-year view keep their columns and
 *    scroll inside their own box with the first column fixed. A new table needs nothing; class "keep" leaves it as a table.
 *  - Dashboard: every card folds to its heading with the main figures beside it.
 */
(function () {
  'use strict';
  var STEP = 50, open = {}, seen = {};
  function each(list, f) { Array.prototype.forEach.call(list, f); }

  function countOn(bar) {
    var n = 0;
    each(bar.querySelectorAll('select'), function (s) { if (s.selectedIndex > 0) n++; });
    each(bar.querySelectorAll('input[type=checkbox]'), function (c) { if (c.checked) n++; });
    return n;
  }
  function label(b, bar) { var n = countOn(bar), t = 'Filters' + (n ? ' (' + n + ')' : ''); if (b.textContent !== t) b.textContent = t; b.classList.toggle('on', n > 0); }
  function filters(root) {
    each(root.querySelectorAll('.bar'), function (bar) {
      var q = bar.querySelector('input[type=search]'); if (!q || !bar.querySelector('select,label.chk,label.chkrow')) return;
      var b = bar.querySelector('.fbtn'), key = q.id || 'q';
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'btn fbtn';
        bar.classList.add('fbar'); bar.classList.toggle('fopen', !!open[key]); b.setAttribute('aria-expanded', String(!!open[key]));
        q.insertAdjacentElement('afterend', b);
        b.onclick = function () { open[key] = !open[key]; bar.classList.toggle('fopen', open[key]); b.setAttribute('aria-expanded', String(open[key])); };
        bar.addEventListener('change', function () { label(b, bar); });
      }
      label(b, bar);
    });
  }

  function spec(s) {
    var o = {};
    s.split(';').forEach(function (p) {
      var i = p.indexOf('='), role = p.slice(0, i);
      p.slice(i + 1).split('|').forEach(function (n) {
        var last = n.slice(-1), name = last === ':' || last === '+' ? n.slice(0, -1) : n;
        o[name] = 'c-' + role + (last === ':' ? ' c-l' : last === '+' ? ' c-s' : '');
      });
    });
    return o;
  }
  function rows(t) {
    if (t.dataset.cd) return; t.dataset.cd = '1'; t.classList.add('cmp');
    var map = spec(t.dataset.c), trs = t.tBodies[0] ? t.tBodies[0].rows : [], n = trs.length, key = location.pathname + t.dataset.c + n;
    each(trs, function (tr, i) {
      if (i >= STEP) tr.classList.add('late');
      if (tr.cells[0] && tr.cells[0].colSpan > 1) tr.classList.add('grp');
      each(tr.cells, function (td, j) {
        var c = map[td.dataset.l] || (j === 0 && td.colSpan > 1 ? 'c-t' : ''); if (c) td.className += (td.className ? ' ' : '') + c;
      });
    });
    t.addEventListener('click', function (e) {   // rows without their own page open in place
      var tr = e.target.closest('tr'); if (!tr || tr.classList.contains('click') || tr.classList.contains('grp') || e.target.closest('a,button,input,select')) return;
      tr.classList.toggle('open');
    });
    if (n <= STEP) return;
    var lim = STEP, box = t.closest('.tbl') || t, b = document.createElement('button');
    b.type = 'button'; b.className = 'btn morebtn';
    var show = function (to) { for (var i = lim; i < Math.min(to, n); i++) trs[i].classList.remove('late'); lim = Math.min(to, n); seen[key] = lim; b.hidden = lim >= n; b.textContent = 'Show ' + Math.min(STEP, n - lim) + ' more (' + (n - lim) + ' left)'; };
    b.onclick = function () { show(lim + STEP); };
    box.insertAdjacentElement('afterend', b); show(seen[key] || STEP);
  }
  function folds(root) {
    each(root.querySelectorAll('.pcol'), function (d) {
      if (d.dataset.cd) return; d.dataset.cd = '1';
      var k = d.dataset.pcol, b = document.createElement('button'); b.type = 'button'; b.className = 'btn pcolb';
      var set = function () { d.classList.toggle('open', !!open[k]); b.setAttribute('aria-expanded', String(!!open[k])); b.textContent = k + (open[k] ? ' ▴' : ' ▾'); };
      b.onclick = function () { open[k] = !open[k]; set(); }; set(); d.insertAdjacentElement('beforebegin', b);
    });
  }
  /* ---------- v5.38.0: cards, boxes that scroll, dashboard headings (index.html) ---------- */
  var PH = window.matchMedia ? matchMedia('(max-width:720px)') : { matches: false }, APP = document.documentElement.hasAttribute('data-phone');
  var TITLE = [/^title/i, /^description/i, /^project/i, /^company/i, /^supplier/i, /^bidder/i, /^name/i, /^item/i, /^tender\b/i, /^question/i, /^what is wrong/i, /^place/i, /^trade/i, /^category/i, /^check/i];
  function text(c) { return c ? c.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function head(th) { var c = th.cloneNode(true); each(c.querySelectorAll('.ar,input'), function (x) { x.remove(); }); return text(c).replace(/[▲▼]/g, '').trim(); }
  function blank(t) { return t === '' || t === '–' || t === '—' || t === '-'; }
  function ctl(td) { return td.querySelector('input,select,textarea,button,img,svg'); }
  function bodyRows(t) { var a = []; each(t.tBodies, function (b) { each(b.rows, function (r) { a.push(r); }); }); if (t.tFoot) each(t.tFoot.rows, function (r) { a.push(r); }); return a; }
  /* what each column is on the card: k number / code, s status, t title, p1 p2 p3 a figure on a third / half / all of the line, a buttons, c tick box */
  function plan(t, rs) {
    var H = t.tHead ? [].map.call(t.tHead.rows[0].cells, head) : [], S = rs.filter(function (r) { return ![].some.call(r.cells, function (c) { return c.colSpan > 1; }); }).slice(0, 40), n = H.length || (S[0] ? S[0].cells.length : 0), C = [], j, ti = -1;
    for (j = 0; j < n; j++) {
      var x = { h: H[j] || '', len: 0, num: 0, inp: 0, two: 0, box: 0, btn: 0, cls: '' };
      S.forEach(function (r) { var c = r.cells[j]; if (!c) return; var l = 0;
        each(c.children.length ? c.innerText.split('\n') : [c.textContent], function (y) { l = Math.max(l, y.trim().length); });
        var q = c.querySelectorAll('select,textarea,input:not([type=checkbox]):not([type=radio])').length; if (q > 1) x.two++; if (q) x.inp++; else if (c.querySelector('input')) x.box++; else x.len = Math.max(x.len, l);
        if (c.querySelector('button,a.btn')) x.btn++; if (/(^|\s)(r|num)(\s|$)/.test(c.className)) x.num++; x.cls = x.cls || c.className; });
      C.push(x);
    }
    C.forEach(function (c, i) { if (ti < 0 && /(^|\s)(dsc|ttl|clip|ct-d)(\s|$)/.test(c.cls)) ti = i; });
    TITLE.some(function (re) { if (ti >= 0) return true; C.some(function (c, i) { if (re.test(c.h) && c.num * 2 <= S.length && !c.inp) { ti = i; return true; } return false; }); return false; });
    if (ti < 0) C.some(function (c, i) { if (!c.inp && !c.box && c.len > 2) { ti = i; return true; } return false; });
    C.forEach(function (c, i) {
      c.role = i === ti ? 't' : c.box && !c.len ? 'c' : !c.h && !c.inp && (c.btn || i === n - 1 && c.len < 3) ? 'a' : /^(status|state|stage|result|verification|verified)\b/i.test(c.h) && !c.inp && c.len < 26 ? 's' :
        (ti < 0 || i < ti || i === 0 && /(^|\s)no(\s|$)/.test(c.cls)) && i < 3 && !c.inp && !c.btn && c.len && (c.len < 17 || c.len < 26 && /(^|\s)no(\s|$)/.test(c.cls)) ? 'k' : c.inp ? (/note|remark|reason|comment|^(item|description|title|supplier|material)$/i.test(c.h) ? 'p3' : c.two ? 'p2' : c.num || /qty|rate|price|hours|days|no\.?$|amount|b\$|%|workers|month/i.test(c.h) ? 'p1' : 'p2') : c.btn ? 'p3' : c.len <= 13 ? 'p1' : c.len <= 21 ? 'p2' : 'p3';
      if (c.role === 's' && C.some(function (d, k) { return k < i && d.role === 's'; })) c.role = 'p2';
    });
    var F = C.filter(function (c) { return /^p/.test(c.role); }); if (F.length === 4 && F.every(function (c) { return c.role === 'p1'; })) F.forEach(function (c) { c.role = 'p2'; });   // 2 and 2, not 3 and 1
    return { C: C, S: S.length, inp: C.some(function (c) { return c.inp; }), sort: !!(t.tHead && t.tHead.querySelector('th[data-k],th[data-sk]')) };
  }
  function kind(t, w, rs) {
    var P = t._pp = plan(t, rs);
    if (t.matches('.keep,.f5,.cmp,.hct,.lp,[data-c]') || (t.tHead && (t.tHead.rows.length !== 1 || t.tHead.querySelector('th[colspan]:not([colspan="1"])')))) return 'scroll';
    if (t.offsetWidth <= w + 1) return 'fit';
    var num = P.C.filter(function (c) { return c.num * 2 > P.S && !c.inp; }).length;
    if (P.C.length < 3 || P.C.length > 16) return 'scroll';
    return num >= 5 && P.C.length - num <= 2 && P.S >= 2 ? 'scroll' : 'cards';
  }
  function edge(box) { box.classList.toggle('pend', box.scrollLeft + box.clientWidth >= box.scrollWidth - 2); }
  function card(t, rs) {
    var P = t._pp, C = P.C, body = t.tBodies[0], n = body.rows.length, lim = Math.max(STEP, Math.min(t._pl || STEP, n));
    rs.forEach(function (r, k) {
      if (k >= lim && r.parentNode === body) return;   // not shown yet: set up when "Show more" reaches it
      var sig = P.inp ? r.cells.length : r.textContent; if (r._ps === sig) return; r._ps = sig; r.classList.add('pr'); var i = 0, solo = r.cells.length === 1;
      each(r.cells, function (c) {
        var p = C[i] || { h: '', role: 'p1' }, role = c.colSpan > 1 ? 'g' : p.role; i += c.colSpan;
        each(['k', 's', 't', 'p1', 'p2', 'p3', 'a', 'c', 'g'], function (x) { c.classList.toggle('p-' + x, x === role); });
        c.classList.toggle('p-two', !!p.two && role === 'p2'); if (/^(p|s|k|c)/.test(role) && p.h) c.setAttribute('data-pl', p.h); c.classList.toggle('p-0', !P.inp && !ctl(c) && blank(text(c)));   // tables with fields fill their other cells while you type: never hidden
      });
      r.classList.toggle('p-solo', solo);
    });
    if (n > STEP || t._pb) {
      var b = t._pb;
      if (!b) { b = t._pb = document.createElement('button'); b.type = 'button'; b.className = 'btn pmoreb'; (t.closest('.tbl') || t).insertAdjacentElement('afterend', b);
        b.onclick = function () { t._pl = Math.max(STEP, t._pl || STEP) + STEP; card(t, bodyRows(t)); }; }
      each(body.rows, function (r, k) { r.classList.toggle('pmore', k >= lim); });
      b.hidden = lim >= n; var tx = 'Show ' + Math.min(STEP, n - lim) + ' more (' + (n - lim) + ' left)'; if (b.textContent !== tx) b.textContent = tx;
    }
  }
  function tables() {
    each(document.querySelectorAll('main .tbl table,.drawer .tbl table,.modal .tbl table'), function (t) {
      var box = t.closest('.tbl'), rs = bodyRows(t); if (!rs.length || box.contains(t.parentElement.closest('table'))) return;
      if (!t._pk || t._pk === 'fit') {
        var w = box.clientWidth; if (!w) return; var k = kind(t, w, rs); if (k === t._pk) return; t._pk = k;
        if (k === 'cards') { t.classList.add('pc'); box.classList.add('pcb'); if (t._pp.sort) t.classList.add('pcs'); if (!t._pp.C.some(function (c) { return c.role === 'k' || c.role === 'c'; })) t.classList.add('pnk'); if (t.tHead && t.tHead.querySelector('input')) t.classList.add('pct'); }
        if (k === 'scroll') { box.classList.add('psc'); if (!t.querySelector('.fx')) t.classList.add('pf1', t._pp.C[0] && t._pp.C[0].len > 12 ? 'pwide' : 'pnar'); box.addEventListener('scroll', function () { edge(box); }, { passive: true }); }
      }
      if (t._pk === 'cards') card(t, rs); else if (t._pk === 'scroll') edge(box);
    });
  }
  /* a tool bar with 4 buttons or more keeps the main one (blue); the others are behind "More" (class "pkeep" stays out) */
  function more() {
    each(document.querySelectorAll('main .bar,.modal .bar'), function (bar) {
      var B = [].filter.call(bar.querySelectorAll('.btn'), function (b) { return !b.matches('.fbtn,.pmb,.hidden') && !b.closest('.hidden,.fopen .chkrow'); }), m = bar.querySelector('.pmb');
      if (!m) { if (B.length < 4 || bar.querySelector('.btn[data-fl]')) return; m = document.createElement('button'); m.type = 'button'; m.className = 'btn pmb'; m.setAttribute('aria-expanded', 'false'); bar.appendChild(m);
        m.onclick = function () { var on = bar.classList.toggle('pmo'); m.setAttribute('aria-expanded', String(on)); m.textContent = on ? 'Less' : 'More'; }; m.textContent = 'More'; }
      var main = B.filter(function (b) { return b.classList.contains('pri'); }); if (!main.length) main = B.slice(0, 1);
      B.forEach(function (b) { b.classList.toggle('pmx', main.indexOf(b) < 0 && !b.classList.contains('pkeep')); });
    });
  }
  /* the heading of a folded dashboard card says what is in it: what needs action first, then the first figures that are not 0 */
  function sum(c) {
    if (c.classList.contains('ptodo')) return c.dataset.sum || '';   // v5.43.1
    var K = [].map.call(c.querySelectorAll('.kpi'), function (k) { return { v: text(k.querySelector('.v')), l: text(k.querySelector('.l')), a: /\b(act|late)\b/.test(k.className) }; });
    each(c.querySelectorAll('.fmk'), function (k) { K.push({ v: text(k.querySelector('b')), l: text(k.querySelector('span')), a: false }); });
    if (K.length) {
      K = K.filter(function (k) { return /[1-9]/.test(k.v); }).sort(function (a, b) { return b.a - a.a; }).slice(0, 2);
      return K.length ? K.map(function (k) { return k.v.split(' · ')[0] + ' ' + k.l.charAt(0).toLowerCase() + k.l.slice(1); }).join(' · ') : 'nothing open';
    }
    var n = c.querySelectorAll('tbody tr').length; return n ? n + ' listed' : c.querySelector('.spin') ? '' : 'none';
  }
  function dash() {
    each(document.querySelectorAll('#vDB .card:not(.nofold)'), function (c) {
      var h = c.querySelector(':scope>h3'); if (!h) return; var k = h.firstChild ? text({ textContent: h.firstChild.textContent }) : '', s = h.querySelector('.pfs');
      if (!s) {
        s = document.createElement('span'); s.className = 'pfs'; h.appendChild(s); c.classList.add('pfold'); c.classList.toggle('open', !!open['d:' + k]);
        h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', String(!!open['d:' + k]));
        var go = function () { if (!PH.matches) return; open['d:' + k] = !open['d:' + k]; c.classList.toggle('open', open['d:' + k]); h.setAttribute('aria-expanded', String(open['d:' + k])); };
        h.addEventListener('click', go); h.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
      var tx = sum(c); if (s.textContent !== tx) s.textContent = tx;
    });
  }
  function strips() {   // the open tab is always in sight
    each(document.querySelectorAll('.tabs'), function (d) {
      var a = d.querySelector('a.on'); if (!d.clientWidth || d._pa === a) return; d._pa = a;
      if (!d._pe) { d._pe = 1; d.classList.add('pstrip'); d.addEventListener('scroll', function () { edge(d); }, { passive: true }); }
      if (a) d.scrollLeft = Math.max(0, a.offsetLeft - d.offsetLeft - (d.clientWidth - a.offsetWidth) / 2); edge(d);
    });
  }
  function phone() { if (!APP || !PH.matches) return; dash(); tables(); strips(); more(); }
  function phoneStart() {
    if (!APP) return; var due = 0, soon = function () { if (due) return; due = 1; requestAnimationFrame(function () { due = 0; phone(); }); };
    if (window.MutationObserver) new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    if (PH.addEventListener) PH.addEventListener('change', soon);
    document.addEventListener('click', function (e) { var s = e.target.closest && e.target.closest('main>.bar:first-child .scope'); if (s && PH.matches && !e.target.closest('a,button')) s.classList.toggle('popen'); });
    soon();
  }
  function wideLp(root) {   // v5.38.0: labour, plant and build-up tables of the ASOR pages scroll in their box; the edge fades until the last column shows
    if (!APP && PH.matches) each(root.querySelectorAll('.tbl>table.lp'), function (t) { var b = t.parentElement; if (!b._pe) { b._pe = 1; b.classList.add('psc'); b.addEventListener('scroll', function () { edge(b); }, { passive: true }); } edge(b); });
  }
  function run(root) { filters(root); each(root.querySelectorAll('table[data-c]'), rows); folds(root); wideLp(root); }
  function start() {
    each(document.querySelectorAll('main,#dlgBody'), function (m) {
      run(m); if (window.MutationObserver) new MutationObserver(function () { run(m); }).observe(m, { childList: true, subtree: true });
    });
  }
  window.PhoneUI = { run: run, spec: spec, plan: plan, phone: phone };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); phoneStart(); }); else { start(); phoneStart(); }
})();
