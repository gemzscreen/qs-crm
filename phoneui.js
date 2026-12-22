/*
 * QS CRM v5.12.0 — phone layout helpers shared by index.html, pricing.html and estimate.html. Nothing here changes data.
 *  - Filters: a bar with a search box and filters gets one "Filters" button; the filters open under it (phones only, CSS in each page).
 *  - Short rows: <table data-c="k=Code;t=Description;v=Price B$;m=Unit|Conf."> shows each row as two lines on a phone
 *    (t title, v main figure, k code, m small details, w full width); the rest shows when the row is tapped.
 *    "Label:" shows the column name in front of the figure, "t=Label+" keeps the small text under the title.
 *  - 50 rows at a time on a phone, with a "Show 50 more" button. Wider screens show the full table as before.
 *  - <div class="pcol" data-pcol="Title">: folded behind a button on a phone.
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
  function run(root) { filters(root); each(root.querySelectorAll('table[data-c]'), rows); folds(root); }
  function start() {
    each(document.querySelectorAll('main,#dlgBody'), function (m) {
      run(m); if (window.MutationObserver) new MutationObserver(function () { run(m); }).observe(m, { childList: true, subtree: true });
    });
  }
  window.PhoneUI = { run: run, spec: spec };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
