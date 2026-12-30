/*
 * QS CRM v5.47.0 — Measure on site: a full-screen page made for a phone, for the measure set "Site" of a project (tab Quantities).
 * The place and the date stay while you go from item to item; several rows of Nos x L x W x H at once, with the running total against the contract.
 * Rows wait on this phone (localStorage) until the server has them: no signal, nothing lost. Each row carries its own number, so a row sent twice is saved once.
 * measure = the page; send / waiting = the rows still on this phone; sheet = the measurement sheet to print and sign. Writes crm_qtybatch.
 */
(function () {
  'use strict';
  var A, X, D, no, st, box, busySend = false, item = null, R = [], q = '';
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s); }
  function num(v) { v = String(v == null ? '' : v).replace(/,/g, '').trim(); return v === '' || !isFinite(Number(v)) ? null : Number(v); }
  function r3(x) { return Math.round((x + Number.EPSILON) * 1000) / 1000; }
  function key(app, n) { return 'qscrm.measure.' + ((app.me() || {}).id || '') + '.' + n; }
  function read(app, n) { var x = null; try { x = JSON.parse(localStorage.getItem(key(app, n))); } catch (err) { x = null; } return Object.assign({ rows: [], level: '', location: '', recent: [] }, x || {}); }
  function keep() { try { localStorage.setItem(key(A, no), JSON.stringify(st)); return true; } catch (err) { A.toast('This phone has no room to keep the rows. Send them now.', true); return false; } }
  function uid() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }

  /* fields by unit: [key, label] */
  function fields(u) {
    var s = String(u || '').toLowerCase().replace(/[.\s]/g, '').replace('²', '2').replace('³', '3');
    if (/^(m|lm|rm|lin|mtr|metre)$/.test(s)) return [['nos', 'Nos'], ['l', 'L']];
    if (/^(m2|sqm|sm)$/.test(s)) return [['nos', 'Nos'], ['l', 'L'], ['w', 'W or H']];
    if (/^(m3|cum)$/.test(s)) return [['nos', 'Nos'], ['l', 'L'], ['w', 'W'], ['h', 'H']];
    if (s === 'kg') return [['nos', 'Nos'], ['l', 'L (m)'], ['w', 'kg/m']];
    return [['qty', 'Qty']];
  }
  function qtyOf(r) { var F = r.typed ? [['qty']] : fields(item.unit), p = null; F.forEach(function (f) { var v = num(r[f[0]]); if (v != null) p = p == null ? v : p * v; }); if (F.length > 1 && F.every(function (f) { return f[0] === 'nos' || num(r[f[0]]) == null; })) return null; return p == null ? null : r3(r.minus ? -Math.abs(p) : p); }
  function blank(from) { var r = { nos: '', l: '', w: '', h: '', qty: '', minus: false, typed: false, remark: '' }; return from ? Object.assign(r, { nos: from.nos, l: from.l, w: from.w, h: from.h, typed: from.typed }) : r; }
  function site(id) { return D.rows.filter(function (r) { return r.measure_set === 'Site' && r.item_id === id; }); }
  function done(id) { return r3(site(id).concat(st.rows.filter(function (r) { return !r.vo && r.item_id === id; })).reduce(function (a, r) { return a + (Number(r.q != null ? r.q : r.qty) || 0); }, 0)); }

  function css() {
    if ($('msCss')) return; var s = document.createElement('style'); s.id = 'msCss';
    s.textContent = '.ms{position:fixed;inset:0;z-index:55;background:var(--bg);color:var(--ink);display:flex;flex-direction:column}.ms-t{background:var(--bar);color:#fff;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;display:flex;gap:10px;align-items:center}.ms-t b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px}.ms-t button{background:none;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;min-height:40px;padding:0 14px;font-size:15px}' +
      '.ms-b{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;width:100%;max-width:760px;margin:0 auto;box-sizing:border-box}.ms-f{border-top:1px solid var(--line);background:var(--card);padding:10px 14px calc(10px + env(safe-area-inset-bottom))}.ms-f>div{max-width:760px;margin:0 auto}.ms input{width:100%;box-sizing:border-box;min-height:44px;font-size:16px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink);padding:8px 10px}.ms label{font-size:12px;color:var(--ink3);display:block;min-width:0}' +
      '.ms-p{display:grid;grid-template-columns:1fr 1.4fr 1.1fr;gap:8px;margin-bottom:10px}.ms-i{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:11px 12px;margin-top:8px;cursor:pointer;overflow-wrap:anywhere}.ms-i .s,.ms .s{font-size:12.5px;color:var(--ink3)}.ms-r{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-top:10px}.ms-d{display:flex;gap:8px;align-items:flex-end}.ms-d label{flex:1}.ms-r.minus{border-color:var(--bad)}' +
      '.ms-a{display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap}.ms-a .btn{min-height:40px}.ms-a b{margin-left:auto;font-size:16px}.ms-f .btn{min-height:46px;font-size:15.5px}.ms-w{background:var(--warnbg);color:var(--warn);border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:14px}.ms-w a{color:inherit;font-weight:600}';
    document.head.appendChild(s);
  }

  /* ---------- sending ---------- */
  function send(app, n, quiet) {
    var S = app === A && n === no && st ? st : read(app, n), P = S.rows.slice(0, 100); if (!P.length || busySend) return Promise.resolve(null);
    busySend = true;
    return app.api('qtyBatch', { arza_no: n, rows: P.map(function (r) { return { uid: r.uid, item_id: r.item_id, vo: r.vo, description: r.description, unit: r.unit, date: r.date, level: r.level, location: r.location, nos: r.nos, l: r.l, w: r.w, h: r.h, qty: r.qty, remark: r.remark }; }) }).then(function (d) {
      var T = {}; d.results.forEach(function (x) { T[x.uid] = x; }); if (!(app === A && n === no && st)) S = read(app, n);
      S.rows = S.rows.filter(function (r) { var t = T[r.uid]; if (!t) return true; if (t.id) return false; r.err = t.error; return true; });
      try { localStorage.setItem(key(app, n), JSON.stringify(S)); } catch (err) { /* told when the row was kept */ }
      busySend = false; if (app === A && n === no) D = d; app.onData && app.onData(d); return d;
    }).catch(function (err) { busySend = false; if (!quiet) app.toast(err.message + '. The rows stay on this phone.', true); throw err; });
  }
  function sync(quiet) { if (!st.rows.some(function (r) { return !r.err; })) return Promise.resolve(); return send(A, no, quiet).then(function (d) { if (d) X.done(d); if (box) { if (item) foot(); else list(); } }).catch(function () { if (box && !item) list(); }); }
  function back() { if (box && st) sync(true); }

  /* ---------- the list of items ---------- */
  function open(app, x) {
    A = app; X = x; D = x.data; no = x.no; st = read(app, no); item = null; q = ''; css(); if (box) box.remove();
    box = document.createElement('div'); box.className = 'ms'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Measure on site'); document.body.appendChild(box); document.body.style.overflow = 'hidden';
    if (!st.date || st.day !== A.today()) { st.date = D.today; st.day = A.today(); }
    window.addEventListener('online', back); list(); sync(true); if (x.item) pick(x.item);
  }
  function close() { keep(); window.removeEventListener('online', back); box.remove(); box = null; item = null; document.body.style.overflow = ''; X.done(D); }
  function waiting() {
    var W = st.rows, bad = W.filter(function (r) { return r.err; }); if (!W.length) return '';
    return '<div class="ms-w"><b>' + W.length + ' row' + (W.length === 1 ? '' : 's') + ' on this phone, not sent yet.</b> ' + (navigator.onLine === false ? 'They go out when you have a signal and open this page.' : '<a href="#" data-send="1">Send now</a>') +
      bad.map(function (r) { return '<div style="margin-top:6px">' + e((r.item_id || r.description) + ' ' + A.qty(r.q) + ' ' + (r.unit || '')) + ': ' + e(r.err) + ' <a href="#" data-drop="' + r.uid + '">remove</a></div>'; }).join('') + '</div>';
  }
  function row(i) { var d = done(i.item_id), c = Number(i.qty); return '<div class="ms-i" data-i="' + e(i.item_id) + '"><b>' + e(i.item_id) + '</b> <span class="s">' + e(i.unit || '') + '</span><div>' + e(String(i.description || '').slice(0, 150)) + '</div><div class="s">contract ' + A.qty(i.qty) + (d ? ' · measured <b>' + A.qty(d) + '</b>' + (c ? ' (' + Math.round(d / c * 100) + '%)' : '') : ' · not measured yet') + '</div></div>'; }
  function list() {
    item = null; var pos = $('msB') ? $('msB').scrollTop : 0;
    box.innerHTML = '<div class="ms-t"><b>Measure ' + e(no) + '</b><button type="button" id="msX">Close</button></div><div class="ms-b" id="msB"><div id="msW">' + waiting() + '</div>' +
      '<div class="ms-p"><label>Level / zone<input id="msLv" maxlength="60" value="' + e(st.level) + '"></label><label>Location / room<input id="msLo" maxlength="120" value="' + e(st.location) + '"></label><label>Date<input id="msDt" type="date" max="' + D.today + '" value="' + e(st.date) + '"></label></div>' +
      '<input id="msQ" type="search" placeholder="Search the item or its description" value="' + e(q) + '"><div id="msL"></div></div><div class="ms-f"><div><button type="button" class="btn" id="msV" style="width:100%">Not in the BQ (possible variation)</button></div></div>';
    $('msX').onclick = close; $('msV').onclick = function () { pick(''); };
    [['msLv', 'level'], ['msLo', 'location'], ['msDt', 'date']].forEach(function (x) { $(x[0]).onchange = function () { st[x[1]] = this.value.trim(); keep(); }; });
    $('msQ').oninput = function () { q = this.value; items(); };
    $('msB').onclick = function (ev) {
      var a = ev.target.closest('[data-send],[data-drop]'); if (a) { ev.preventDefault(); if (a.dataset.send) { st.rows.forEach(function (r) { delete r.err; }); sync(false); } else if (confirm('Remove this row? It was not saved.')) { st.rows = st.rows.filter(function (r) { return r.uid !== a.dataset.drop; }); keep(); list(); } return; }
      var i = ev.target.closest('[data-i]'); if (i) pick(i.dataset.i); };
    items(); $('msB').scrollTop = pos;
  }
  function items() {
    var w = q.toLowerCase().split(/\s+/).filter(Boolean), L = X.items.filter(function (i) { return i.item_id && i.unit; }), T = L;
    if (w.length) T = L.filter(function (i) { var s = (i.item_id + ' ' + (i.heading || '') + ' ' + i.description).toLowerCase(); return w.every(function (x) { return s.indexOf(x) >= 0; }); });
    var rec = w.length ? [] : st.recent.map(function (id) { return L.filter(function (i) { return i.item_id === id; })[0]; }).filter(Boolean);
    $('msL').innerHTML = (rec.length ? '<p class="s" style="margin:12px 0 0">Last measured</p>' + rec.map(row).join('') + '<p class="s" style="margin:14px 0 0">All items</p>' : '') + T.slice(0, 60).map(row).join('') + (T.length > 60 ? '<p class="s">The first 60 of ' + T.length + '. Type a word to find the others.</p>' : '') + (T.length ? '' : '<p class="s">No item with these words.</p>');
  }

  /* ---------- one item ---------- */
  function pick(id) {
    item = id ? X.items.filter(function (i) { return i.item_id === id; })[0] : { vo: true, item_id: '', unit: '', description: '' }; if (!item) return;
    R = [blank()]; draw(0);
  }
  function draw(focus) {
    var F = fields(item.unit), old = item.vo ? [] : site(item.item_id).slice(-6).reverse();
    box.innerHTML = '<div class="ms-t"><button type="button" id="msK">‹ Items</button><b>' + e(item.vo ? 'Not in the BQ' : item.item_id) + '</b></div><div class="ms-b" id="msB">' +
      (item.vo ? '<label>What was done<input id="msDs" maxlength="300" value="' + e(item.description) + '"></label><label style="margin-top:8px">Unit<input id="msU" list="msUL" value="' + e(item.unit) + '" placeholder="m, m2, m3, No"><datalist id="msUL"><option value="m"><option value="m2"><option value="m3"><option value="No"><option value="kg"><option value="Item"></datalist></label>'
        : '<div style="overflow-wrap:anywhere">' + (item.heading ? '<span class="s">' + e(item.heading) + '</span><br>' : '') + e(item.description) + '</div>') +
      '<div class="ms-p" style="margin-top:10px"><label>Level / zone<input id="msLv" maxlength="60" value="' + e(st.level) + '"></label><label>Location / room<input id="msLo" maxlength="120" value="' + e(st.location) + '"></label><label>Date<input id="msDt" type="date" max="' + D.today + '" value="' + e(st.date) + '"></label></div>' +
      '<div id="msR">' + R.map(function (r, i) {
        var G = r.typed ? [['qty', 'Qty']] : F;
        return '<div class="ms-r' + (r.minus ? ' minus' : '') + '" data-r="' + i + '"><div class="ms-d">' + G.map(function (f) { return '<label>' + f[1] + '<input inputmode="decimal" autocomplete="off" data-k="' + f[0] + '" value="' + e(r[f[0]]) + '"' + (f[0] === 'nos' ? ' placeholder="1"' : '') + '></label>'; }).join('') + '</div>' +
          (r.remark !== '' || r.note ? '<label style="margin-top:8px">Note<input data-k="remark" maxlength="300" value="' + e(r.remark) + '"></label>' : '') +
          '<div class="ms-a"><button type="button" class="btn sm" data-a="minus">' + (r.minus ? 'Deduction' : 'Deduct') + '</button><button type="button" class="btn sm" data-a="copy">Copy</button>' + (F.length > 1 ? '<button type="button" class="btn sm" data-a="typed">' + (r.typed ? 'Sizes' : 'Qty only') + '</button>' : '') + (r.note || r.remark !== '' ? '' : '<button type="button" class="btn sm" data-a="note">Note</button>') + (R.length > 1 ? '<button type="button" class="btn sm" data-a="del" aria-label="Remove this row">×</button>' : '') + '<b data-q="1"></b></div></div>'; }).join('') + '</div>' +
      '<div class="ms-a"><button type="button" class="btn" id="msAdd">+ Row</button></div>' +
      (old.length ? '<p class="s" style="margin:16px 0 4px">Measured before</p>' + old.map(function (r) { return '<div class="s" style="padding:4px 0;border-bottom:1px dashed var(--line)"><b>' + A.qty(r.qty) + '</b> ' + e(r.unit || '') + ' (' + e([r.nos, r.l, r.w, r.h].filter(function (v) { return v != null; }).map(A.qty).join(' × ') || 'typed') + ') · ' + e([r.level, r.location].filter(Boolean).join(' / ') || 'no place') + ' · ' + e(A.fmtDate(r.measured_date) || '') + '</div>'; }).join('') : '') +
      '</div><div class="ms-f"><div id="msF"></div></div>';
    $('msK').onclick = function () { if (R.some(function (r) { return qtyOf(r) != null; }) && !confirm('Leave without saving these rows?')) return; list(); };
    [['msLv', 'level'], ['msLo', 'location'], ['msDt', 'date']].forEach(function (x) { $(x[0]).onchange = function () { st[x[1]] = this.value.trim(); keep(); }; });
    if (item.vo) { $('msDs').oninput = function () { item.description = this.value; }; $('msU').onchange = function () { item.unit = this.value.trim(); draw(-1); }; }
    $('msAdd').onclick = function () { R.push(blank()); draw(R.length - 1); };
    $('msR').oninput = function (ev) { var k = ev.target.dataset.k; if (!k) return; R[+ev.target.closest('[data-r]').dataset.r][k] = ev.target.value; foot(); };
    $('msR').onclick = function (ev) { var b = ev.target.closest('[data-a]'); if (!b) return; var i = +b.closest('[data-r]').dataset.r, r = R[i], a = b.dataset.a;
      if (a === 'minus') r.minus = !r.minus; else if (a === 'typed') r.typed = !r.typed; else if (a === 'note') r.note = true; else if (a === 'copy') { R.splice(i + 1, 0, blank(r)); i++; } else if (a === 'del') { R.splice(i, 1); i = -1; } draw(a === 'note' || a === 'minus' ? -1 : i); };
    foot(); if (focus >= 0 && !(item.vo && !item.description)) { var el = document.querySelector('[data-r="' + focus + '"] input[data-k="' + (F.length > 1 && !R[focus].typed ? 'l' : 'qty') + '"]'); if (el) { el.focus({ preventScroll: focus === 0 }); el.select(); } }
  }
  function foot() {
    if (!$('msF')) return; var here = 0, n = 0;
    R.forEach(function (r, i) { var v = qtyOf(r), b = document.querySelector('[data-r="' + i + '"] [data-q]'); if (v != null) { here += v; n++; } if (b) b.textContent = v == null ? '' : '= ' + A.qty(v) + ' ' + (item.unit || ''); });
    here = r3(here); var all = item.vo ? here : r3(done(item.item_id) + here), c = Number(item.qty);
    $('msF').innerHTML = '<div class="s" style="margin-bottom:8px">' + (item.vo ? 'Total <b>' + A.qty(here) + '</b> ' + e(item.unit) : 'Here <b>' + A.qty(here) + '</b> · all <b>' + A.qty(all) + '</b> of ' + A.qty(item.qty) + ' ' + e(item.unit) + (c ? ' <span' + (all > c * 1.1 ? ' class="neg"' : '') + '>(' + Math.round(all / c * 100) + '%)</span>' : '')) + '</div><button type="button" class="btn pri" id="msS" style="width:100%"' + (n ? '' : ' disabled') + '>Save ' + (n || '') + ' row' + (n === 1 ? '' : 's') + '</button>';
    $('msS').onclick = save;
  }
  function save() {
    if (item.vo && (item.description.trim().length < 3 || !item.unit)) { A.toast('Say what was done, and the unit', true); return; }
    var F = fields(item.unit).map(function (f) { return f[0]; }), bad = R.some(function (r) { return (r.typed ? ['qty'] : F).some(function (k) { return String(r[k]).trim() !== '' && num(r[k]) == null || (k !== 'nos' && k !== 'qty' && num(r[k]) < 0); }); });
    if (bad) { A.toast('One of the sizes is not a number. For a deduction use the Deduct button.', true); return; }
    var N = R.filter(function (r) { return qtyOf(r) != null; }).map(function (r) {
      var o = { uid: uid(), item_id: item.item_id, vo: !!item.vo, description: item.vo ? item.description.trim() : '', unit: item.unit, date: st.date || D.today, level: st.level, location: st.location, remark: r.remark.trim(), q: qtyOf(r), nos: '', l: '', w: '', h: '', qty: '' };
      if (r.typed || F[0] === 'qty') o.qty = String(o.q); else { F.forEach(function (k) { var v = num(r[k]); if (v != null) o[k] = String(v); }); if (r.minus) o.nos = String(-Math.abs(num(r.nos) == null ? 1 : num(r.nos))); }
      return o; });
    st.rows = st.rows.concat(N); if (item.item_id) st.recent = [item.item_id].concat(st.recent.filter(function (x) { return x !== item.item_id; })).slice(0, 5);
    if (!keep()) { st.rows = st.rows.slice(0, st.rows.length - N.length); return; }
    A.toast(N.length + ' row' + (N.length === 1 ? '' : 's') + (navigator.onLine === false ? ' kept on this phone' : ' saved')); list(); sync(false);
  }

  /* ---------- the sheet to sign ---------- */
  function sheet(app, x) {
    A = app; var B = x.rows, P = {}; B.forEach(function (r) { var p = [r.level, r.location].filter(Boolean).join(' / '); if (p) P[p] = 1; });
    A.modal('Measurement sheet — ' + x.no, '<div class="form"><div class="f"><label for="mhA">Measured from</label><input id="mhA" type="date"></div><div class="f"><label for="mhB">to</label><input id="mhB" type="date"></div><div class="f full"><label for="mhP">Place</label><select id="mhP"><option value="">All places</option>' + Object.keys(P).sort().map(function (p) { return '<option>' + e(p) + '</option>'; }).join('') + '</select></div>' +
      '<div class="f full"><label for="mhC">Measured together with <span class="hint">name printed under the second signature, optional</span></label><input id="mhC" maxlength="80"></div></div>', '<button class="btn" id="mhX">Cancel</button><button class="btn pri" id="mhGo">Print / PDF</button>');
    $('mhX').onclick = A.closeModal;
    $('mhGo').onclick = function () {
      var a = $('mhA').value, b = $('mhB').value, pl = $('mhP').value, C = $('mhC').value.trim(), T = B.filter(function (r) { var d = String(r.measured_date || '').slice(0, 10); return (!a || d >= a) && (!b || d <= b) && (!pl || [r.level, r.location].filter(Boolean).join(' / ') === pl); });
      if (!T.length) { A.toast('No measurement in these dates and place', true); return; }
      var g = {}, order = []; T.forEach(function (r) { var k = r.item_id || '~' + r.description + '|' + r.unit; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(r); });
      var it = {}; x.items.forEach(function (i, n) { it[i.item_id] = { i: i, n: n }; }); order.sort(function (m, n) { return (it[m] ? it[m].n : 1e9) - (it[n] ? it[n].n : 1e9); });
      var f = function (v) { return v == null ? '' : A.qty(v); };
      var html = order.map(function (k) { var L = g[k], I = it[k] && it[k].i, s = r3(L.reduce(function (z, r) { return z + (Number(r.qty) || 0); }, 0));
        return '<tr style="break-after:avoid"><td colspan="8" style="background:#f4f5fb"><b>' + e(I ? k : 'Not in the BQ') + '</b> ' + e(I ? String(I.description || '').slice(0, 260) : L[0].description) + '</td></tr>' + L.map(function (r) { return '<tr><td>' + e(A.fmtDate(r.measured_date) || '') + '</td><td>' + e([r.level, r.location].filter(Boolean).join(' / ')) + (r.remark ? '<br><i>' + e(r.remark) + '</i>' : '') + '</td><td class="r">' + f(r.nos) + '</td><td class="r">' + f(r.l) + '</td><td class="r">' + f(r.w) + '</td><td class="r">' + f(r.h) + '</td><td class="r">' + f(r.qty) + '</td><td>' + e(r.unit || '') + '</td></tr>'; }).join('') +
          '<tr><td colspan="6" class="r"><b>Total' + (I && I.qty != null ? ' (contract ' + A.qty(I.qty) + ')' : '') + '</b></td><td class="r"><b>' + A.qty(s) + '</b></td><td>' + e(L[0].unit || '') + '</td></tr>'; }).join('');
      A.printDoc('Measurement sheet ' + x.no, x.head + '<h1>MEASUREMENT SHEET</h1><table class="meta"><tr><td class="k">Project</td><td><b>' + e(x.no) + '</b> ' + e(x.title) + '</td></tr><tr><td class="k">Measured</td><td>' + e((a || b) ? (a ? A.fmtDate(a) : 'start') + ' to ' + (b ? A.fmtDate(b) : A.fmtDate(A.today())) : 'all dates') + (pl ? ' · ' + e(pl) : '') + '</td></tr></table>' +
        '<table class="it"><thead><tr><th>Date</th><th>Place / note</th><th class="r">Nos</th><th class="r">L</th><th class="r">W</th><th class="r">H</th><th class="r">Quantity</th><th>Unit</th></tr></thead><tbody>' + html + '</tbody></table>' +
        '<table style="margin-top:28px;break-inside:avoid"><tr><td style="width:48%;border-top:1px solid #333;padding-top:4px">Measured by, for ARZA SDN BHD<br><br>Name:<br>Date:</td><td></td><td style="width:48%;border-top:1px solid #333;padding-top:4px">Agreed by' + (C ? ', ' + e(C) : '') + '<br><br>Name:<br>Date:</td></tr></table>');
      A.closeModal();
    };
  }
  (window.QSMOD = window.QSMOD || {}).measure = { measure: open, sheet: sheet, send: send };
})();
