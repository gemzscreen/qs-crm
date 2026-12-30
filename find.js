/*
 * QS CRM v5.53.0 — one search box for the whole app: the magnifier in the header, / or Ctrl+K.
 * crm_find answers with what the account may open (no amounts); the pages of the menu are matched here. The last eight things opened are kept on this device.
 */
(function () {
  'use strict';
  var A, C, L = [], at = 0, seq = 0, timer = 0;
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s == null ? '' : s); }
  function key() { return 'qscrm.find.' + C.uid; }
  function last() { try { var x = JSON.parse(localStorage.getItem(key()) || '[]'); return Array.isArray(x) ? x : []; } catch (x) { return []; } }
  function keep(x) { try { localStorage.setItem(key(), JSON.stringify([{ k: x.k, no: x.no, t: x.t, s: x.s, go: x.go }].concat(last().filter(function (y) { return y.go !== x.go; })).slice(0, 8))); } catch (x2) { /* no room: no list */ } }
  function pages(w) {
    var O = []; document.querySelectorAll('#nav a').forEach(function (a) { if (a.classList.contains('hidden') || a.closest('.hidden')) return; var b = a.querySelector('b'), t = (b ? b.textContent : a.textContent).trim(), s = b && a.querySelector('span') ? a.querySelector('span').textContent : '';
      if (t && w.every(function (x) { return (t + ' ' + s).toLowerCase().indexOf(x) >= 0; })) O.push({ k: 'Page', no: '', t: t, s: s, el: a }); });
    return O.sort(function (a, b) { return (a.t.toLowerCase().indexOf(w[0]) === 0 ? 0 : 1) - (b.t.toLowerCase().indexOf(w[0]) === 0 ? 0 : 1); }).slice(0, 5);
  }
  function css() {
    if ($('fdCss')) return; var s = document.createElement('style'); s.id = 'fdCss';
    s.textContent = '#fdQ{width:100%;box-sizing:border-box;font-size:16px;padding:10px 12px}#fdL{margin-top:10px;min-height:38vh}.fd-g{font-size:11.5px;color:var(--mute);margin:12px 0 4px;text-transform:uppercase;letter-spacing:.04em}.fd-i{display:block;padding:8px 10px;border-radius:8px;color:inherit;text-decoration:none;overflow-wrap:anywhere}.fd-i.on,.fd-i:hover{background:var(--hover,rgba(42,120,214,.12))}.fd-i code{font-weight:600;margin-right:6px}.fd-i .sub2{margin-top:1px}';
    document.head.appendChild(s);
  }
  function open(app, ctx) {
    A = app; C = ctx; css(); L = []; at = 0;
    A.modal('Search', '<input id="fdQ" type="search" autocomplete="off" spellcheck="false" aria-label="Search" placeholder="Number, title, supplier, price item, document…"><div id="fdL" role="listbox" aria-label="Results"></div>', '<span class="msg">Arrow keys and Enter, or tap. Open it with / or Ctrl+K.</span><button class="btn" id="fdX">Close</button>');
    $('fdX').onclick = A.closeModal; var q = $('fdQ'); q.focus(); show('');
    q.oninput = function () { clearTimeout(timer); var v = q.value.trim(); if (v.length < 2) { seq++; show(v); return; } timer = setTimeout(function () { ask(v); }, 220); };
    q.onkeydown = function (ev) { if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (L.length) { at = (at + (ev.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; mark(true); } } else if (ev.key === 'Enter' && L[at]) { ev.preventDefault(); go(L[at]); } };
    $('fdL').onclick = function (ev) { var a = ev.target.closest('[data-i]'); if (!a) return; ev.preventDefault(); go(L[+a.dataset.i]); };
  }
  function show(v) { var R = v ? [] : last(); L = R; at = 0; list(R.length ? 'Opened last' : '', R.length ? '' : '<p class="n">Type two letters or more. Every word must be found, in any order.</p>'); }
  function ask(v) {
    var n = ++seq, w = v.toLowerCase().split(/\s+/), P = pages(w); if (!L.length) $('fdL').innerHTML = '<div class="empty"><span class="spin"></span> Searching…</div>';
    A.api('find', { q: v }).then(function (r) { if (n !== seq || !$('fdL')) return; L = r[0] && String(r[0].no).toLowerCase() === v.toLowerCase() ? r.concat(P) : P.concat(r); at = 0; list('', '<div class="empty">Nothing found. Try fewer words, or another part of the name.</div>'); })
      .catch(function (x) { if (n !== seq || !$('fdL')) return; $('fdL').innerHTML = '<div class="note w">' + e(x.message) + (/schema cache|does not exist/i.test(x.message) ? ' — the v5.53.0 database update has not run yet.' : '') + '</div>'; });
  }
  function list(head, none) {
    var g = ''; $('fdL').innerHTML = L.length ? (head ? '<div class="fd-g">' + head + '</div>' : '') + L.map(function (x, i) { var h = !head && x.k !== g ? '<div class="fd-g">' + e(x.k) + '</div>' : ''; g = x.k;
      return h + '<a href="#" class="fd-i" role="option" data-i="' + i + '">' + (x.no ? '<code>' + e(x.no) + '</code>' : '') + e(x.t) + (x.s || head ? '<div class="sub2">' + e([head && x.k, x.s].filter(Boolean).join(' · ')) + '</div>' : '') + '</a>'; }).join('') : none; mark(false);
  }
  function mark(scroll) { $('fdL').querySelectorAll('.fd-i').forEach(function (a, i) { a.classList.toggle('on', i === at); a.setAttribute('aria-selected', i === at ? 'true' : 'false'); if (i === at && scroll) a.scrollIntoView({ block: 'nearest' }); }); }
  function go(x) { A.closeModal(); if (x.el) { x.el.click(); return; } keep(x); C.go(x.go); }
  (window.QSMOD = window.QSMOD || {}).find = { open: open };
})();
