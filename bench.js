/*
 * QS CRM v5.45.0 — Rate compare (Reports > Rate compare). Our rates for the same work across tenders, by date and client; older rates brought to
 * today's prices with a price index the QS typed in (with its source). Reads crm_bench; writes only the price indexes (crm_rateidxsave), never a rate.
 */
(function () {
  'use strict';
  var A, el, B = { no: '', from: '', client: '', won: false, series: null, to: '', gap: 20, flt: 'past', q: '', d: null, ix: null, err: '' };
  function $(id) { return document.getElementById(id); }
  function pct(x) { return x == null || !isFinite(x) ? '' : (x >= 0 ? '+' : '') + Math.round(x * 1000) / 10 + '%'; }
  function ref(l) { return l.adj == null ? null : Number(l.adj); }
  function gap(l) { var a = ref(l); return a && l.rate != null ? Number(l.rate) / a - 1 : null; }
  function side(l) { var g = gap(l); return g == null ? '' : g > B.gap / 100 ? 'high' : g < -B.gap / 100 ? 'low' : 'in'; }
  function ser() { return B.series ? (B.ix.series.filter(function (s) { return s.id === B.series; })[0] || null) : null; }
  function load() {
    return A.api('bench', { arza_no: B.no, from: B.from, client: B.client, won: B.won, series: B.series, to: B.to }).then(function (d) { B.d = d; if (!B.to) B.to = d.to; B.from = d.from || ''; });
  }
  function fail(e) { el.innerHTML = '<div class="note w">' + A.esc(e.message) + '</div>'; }
  function again() { var t = $('bcBody'); if (t) t.style.opacity = '.5'; load().then(draw).catch(A.fail); }
  function open(root, app) {
    A = app; el = root;
    A.api('rateIdx', {}).then(function (x) { B.ix = x; if (B.series == null) { var s = x.series.filter(function (y) { return y.is_default; })[0]; B.series = s ? s.id : 0; } if (B.series && !ser()) B.series = 0; return load(); }).then(function () {
      if (!B.no && B.d.tenders.length) { B.no = B.d.tenders[0].arza_no; return load(); } }).then(draw).catch(fail);
  }
  function opt(v, t, on) { return '<option value="' + A.esc(v) + '"' + (on ? ' selected' : '') + '>' + A.esc(t) + '</option>'; }
  function rows() {
    var w = B.q.toLowerCase().split(/\s+/).filter(Boolean);
    return B.d.lines.filter(function (l) { var s = side(l); return (B.flt === 'all' || (B.flt === 'past' ? l.n > 0 : B.flt === 'none' ? !l.n && !l.ls : s === B.flt)) && w.every(function (x) { return (l.item + ' ' + l.description).toLowerCase().indexOf(x) >= 0; }); });
  }
  function draw() {
    var d = B.d, T = d.tenders, cur = T.filter(function (t) { return t.arza_no === d.arza_no; })[0], L = d.lines, cmp = L.filter(function (l) { return l.n > 0; }), hi = L.filter(function (l) { return side(l) === 'high'; }), lo = L.filter(function (l) { return side(l) === 'low'; }), s = ser(),
      eff = function (x) { return x.reduce(function (a, l) { return a + (l.qty == null ? 0 : Number(l.qty)) * (Number(l.rate) - ref(l)); }, 0); }, miss = cmp.filter(function (l) { return l.noadj > 0; }).length;
    el.innerHTML = '<div class="bar"><div><h2>Rate compare</h2><div class="scope">Each line of a tender beside our rates for the same work in other tenders: same unit, same sizes, same kind of work. Older rates can be brought to today’s prices with a price index. Nothing here changes a rate.</div></div>' +
        '<div class="fl">' + (A.can('tender', 'write') ? '<button class="btn" id="bcMany">Load priced BQs…</button>' : '') + '<button class="btn" id="bcIx">Price indexes…</button>' + (L.length ? '<button class="btn" id="bcXl">Excel</button>' : '') + '</div></div>' +
      '<div class="bar"><select id="bcNo" title="Tender" style="max-width:340px">' + (T.length ? '' : opt('', 'No priced tender yet')) + T.map(function (t) { return opt(t.arza_no, t.arza_no + ' ' + (t.title || '').slice(0, 50) + (t.status ? ' (' + t.status + ')' : ''), t.arza_no === d.arza_no); }).join('') + '</select>' +
        (cur && cur.bq && cur.est ? '<select id="bcFrom" title="Rates of">' + opt('bq', 'Tendered BQ', d.from === 'bq') + opt('est', 'Estimate Engine', d.from === 'est') + '</select>' : '') +
        '<select id="bcCl" title="Compare with">' + opt('', 'All clients', !B.client) + d.clients.map(function (c) { return opt(c, c, c === B.client); }).join('') + '</select>' +
        '<select id="bcIdx" title="Price index">' + opt('0', 'Rates as they were', !B.series) + B.ix.series.map(function (x) { return opt(x.id, 'To today: ' + x.name, x.id === B.series); }).join('') + '</select>' +
        (B.series ? '<input type="date" id="bcTo" title="Prices of this date" value="' + A.esc(B.to) + '">' : '') + '<label class="chkrow"><input type="checkbox" id="bcWon"' + (B.won ? ' checked' : '') + '> Won tenders only</label></div>' +
      '<div id="bcBody">' +
      A.kpiRow([['Lines with past rates', cmp.length + ' of ' + L.length, d.past_n + ' past rates in ' + d.past_t + ' other tenders'], ['More than ' + B.gap + '% above', hi.length, hi.length ? 'B$ ' + A.money(eff(hi)) + ' above our usual rate' : ''], ['More than ' + B.gap + '% below', lo.length, lo.length ? 'B$ ' + A.money(-eff(lo)) + ' under our usual rate' : ''],
        ['Price index', s ? A.esc(s.name) : 'none', s ? (miss ? miss + ' lines: a figure is missing for their year' : 'to ' + A.esc(A.fmtDate(B.to))) : 'rates as they were']]) +
      (d.nobq.length ? '<div class="note">' + d.nobq.length + ' tenders we submitted have no priced BQ in the app, so their rates are not compared: ' + A.esc(d.nobq.join(', ')) + '. Press Load priced BQs and pick their workbooks together.</div>' : '') +
      '<div class="card"><div class="bar" style="margin-top:0"><input id="bcQ" type="search" placeholder="Search item or description" value="' + A.esc(B.q) + '"><select id="bcF">' + [['past', 'Lines with past rates'], ['high', 'Above our usual rate'], ['low', 'Below our usual rate'], ['none', 'No past rate found'], ['all', 'All lines']].map(function (o) { return opt(o[0], o[1], o[0] === B.flt); }).join('') + '</select>' +
        '<label class="chkrow">Flag from <input id="bcG" inputmode="numeric" value="' + B.gap + '" style="width:56px;text-align:right"> %</label></div><div id="bcT"></div></div></div>';
    $('bcIx').onclick = function () { indexes(); }; if ($('bcMany')) $('bcMany').onclick = function () { A.manyBqs(again); };
    if ($('bcXl')) $('bcXl').onclick = excel;
    $('bcNo').onchange = function () { B.no = this.value; B.from = ''; again(); }; if ($('bcFrom')) $('bcFrom').onchange = function () { B.from = this.value; again(); };
    $('bcCl').onchange = function () { B.client = this.value; again(); }; $('bcIdx').onchange = function () { B.series = Number(this.value); again(); }; $('bcWon').onchange = function () { B.won = this.checked; again(); };
    if ($('bcTo')) $('bcTo').onchange = function () { if (this.value) { B.to = this.value; again(); } };
    $('bcQ').oninput = function () { B.q = this.value; table(); }; $('bcF').onchange = function () { B.flt = this.value; table(); };
    $('bcG').onchange = function () { var n = parseFloat(this.value); if (n > 0 && n <= 200) { B.gap = n; draw(); } else this.value = B.gap; };
    table();
  }
  function table() {
    var R = rows(), s = ser();
    $('bcT').innerHTML = '<div class="tbl"><table class="mini" id="bcTb"><thead><tr><th>Item</th><th>Description</th><th>Unit</th><th class="r">Our rate B$</th><th class="r">Past rates</th><th class="r">Lowest</th><th class="r">Highest</th><th class="r">Middle rate</th>' + (s ? '<th class="r">Middle, today’s prices</th>' : '') + '<th class="r">Difference</th></tr></thead><tbody>' +
      (R.length ? R.slice(0, 400).map(function (l) { var g = gap(l), sd = side(l), i = B.d.lines.indexOf(l);
        return '<tr data-i="' + i + '"' + (l.n ? ' style="cursor:pointer"' : '') + '><td class="no nw">' + A.esc(l.item) + '</td><td class="dsc">' + A.esc(l.description) + '</td><td>' + A.esc(l.unit || '') + '</td><td class="r num">' + A.money(l.rate) + '</td><td class="r num">' + (l.n ? l.n + ' in ' + l.tenders : l.ls ? 'lump sum' : 'none') + '</td><td class="r num">' + A.money(l.min) + '</td><td class="r num">' + A.money(l.max) + '</td><td class="r num">' + A.money(l.med) + '</td>' +
          (s ? '<td class="r num">' + (l.n && l.adj == null ? 'no figure' : A.money(l.adj)) + '</td>' : '') + '<td class="r num ' + (sd === 'low' || sd === 'high' ? 'neg' : '') + '">' + pct(g) + '</td></tr>'; }).join('') : '<tr><td colspan="' + (s ? 10 : 9) + '" class="sub2">' + (B.d.lines.length ? 'No line here.' : 'This tender has no BQ lines.') + '</td></tr>') + '</tbody></table></div>' +
      (R.length > 400 ? '<div class="n">The first 400 of ' + R.length + ' lines. Search to narrow the list; Excel has all of them.</div>' : '') +
      '<div class="n">Middle rate = half of our past rates are lower, half are higher. Tap a line to see each tender. A different specification can hide behind the same words, so read the description before you use a rate.</div>';
    $('bcTb').onclick = function (e) { var tr = e.target.closest('tr[data-i]'), l = tr && B.d.lines[+tr.dataset.i]; if (l && l.n) detail(l); };
  }
  function detail(l) {
    var s = ser();
    A.modal(l.item + ' — ' + A.money(l.rate) + ' per ' + (l.unit || ''), '<p>' + A.esc(l.description) + '</p><div class="tbl"><table class="mini"><thead><tr><th>Tender</th><th>Date</th><th>Client</th><th>Status</th><th>Item</th><th>Description there</th><th class="r">Rate B$</th>' + (s ? '<th class="r">Today’s prices B$</th>' : '') + '<th class="r">Ours is</th></tr></thead><tbody>' +
      l.past.map(function (x) { var v = x.adj == null ? null : Number(x.adj); return '<tr><td class="no nw">' + A.esc(x.no) + (x.set !== 'Tendered' ? ' <span class="sub2">' + A.esc(x.set) + '</span>' : '') + '</td><td class="nw">' + A.esc(A.fmtDate(x.d) || 'no date') + '</td><td>' + A.esc(x.client) + '</td><td>' + A.esc(x.status) + '</td><td>' + A.esc(x.item) + '</td><td class="dsc">' + A.esc(x.description) + '</td><td class="r num">' + A.money(x.rate) + '</td>' +
        (s ? '<td class="r num">' + (v == null ? 'no figure' : A.money(v)) + '</td>' : '') + '<td class="r num">' + (v && l.rate != null ? pct(Number(l.rate) / v - 1) : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (s ? '<div class="n">' + A.esc(s.name) + ': ' + s.points.map(function (p) { return A.esc(p.period.slice(0, s.kind === 'pct' ? 4 : 7)) + ' ' + p.value + (s.kind === 'pct' ? '%' : ''); }).join(', ') + '. An adjusted rate is a guide, not a quote.</div>' : ''), '<button class="btn" id="bdX">Close</button>');
    $('bdX').onclick = A.closeModal;
  }
  /* ---------- price indexes ---------- */
  function indexes() {
    var X = B.ix, w = X.can_write;
    A.modal('Price indexes', '<p class="n">Figures you type in, each with its source, for example a published price index or the yearly increase your suppliers confirmed. The app has none of its own.</p>' +
      (X.series.length ? '<div class="tbl"><table class="mini" id="ixT"><thead><tr><th>Name</th><th>Kind</th><th>Figures</th><th>Last source</th><th>By</th></tr></thead><tbody>' + X.series.map(function (s) { var p = s.points, z = p[p.length - 1];
        return '<tr data-s="' + s.id + '"' + (w ? ' style="cursor:pointer"' : '') + '><td><b>' + A.esc(s.name) + '</b>' + (s.is_default ? ' <span class="sub2">used first</span>' : '') + (s.note ? '<div class="sub2">' + A.esc(s.note) + '</div>' : '') + '</td><td>' + (s.kind === 'pct' ? 'Yearly %' : 'Index') + '</td><td>' + p.map(function (q) { return A.esc(q.period.slice(0, s.kind === 'pct' ? 4 : 7)) + ': ' + q.value + (s.kind === 'pct' ? '%' : ''); }).join(', ') + '</td><td>' + A.esc(z ? z.source : '') + '</td><td>' + A.esc(s.by || '') + '<div class="sub2">' + A.esc(s.at || '') + '</div></td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">No price index yet.</div>'),
      '<button class="btn" id="ixX">Close</button>' + (w ? '<button class="btn pri" id="ixN">+ Price index</button>' : ''));
    $('ixX').onclick = A.closeModal; if ($('ixN')) $('ixN').onclick = function () { edit(null); };
    if ($('ixT') && w) $('ixT').onclick = function (e) { var tr = e.target.closest('tr[data-s]'); if (tr) edit(X.series.filter(function (s) { return s.id === +tr.dataset.s; })[0]); };
  }
  function edit(s) {
    var P = s ? s.points.map(function (p) { return { period: p.period.slice(0, s.kind === 'pct' ? 4 : 7), value: p.value, source: p.source }; }) : [], y = new Date().getFullYear(); if (!s) for (var i = 3; i >= 0; i--) P.push({ period: String(y - i), value: '', source: '' }); P.push({ period: '', value: '', source: '' });
    var row = function (p) { return '<tr><td><input class="ixp" value="' + A.esc(p.period) + '" placeholder="2026 or 2026-07" style="width:120px"></td><td class="r"><input class="ixv" inputmode="decimal" value="' + A.esc(p.value) + '" style="width:90px;text-align:right"></td><td><input class="ixs" value="' + A.esc(p.source) + '" placeholder="Publication, letter or quote, with its date" style="width:100%;min-width:220px"></td></tr>'; };
    A.modal(s ? 'Price index: ' + s.name : 'New price index', '<div class="form"><div class="f"><label for="ixNm">Name</label><input id="ixNm" maxlength="80" value="' + A.esc(s ? s.name : '') + '" placeholder="Building materials, Brunei"></div><div class="f"><label for="ixK">Kind</label><select id="ixK"><option value="pct"' + (s && s.kind === 'index' ? '' : ' selected') + '>Yearly change in %</option><option value="index"' + (s && s.kind === 'index' ? ' selected' : '') + '>Index figures (100, 104.2 …)</option></select></div>' +
      '<div class="f full"><label for="ixNo">Note</label><input id="ixNo" maxlength="500" value="' + A.esc(s ? s.note : '') + '"></div><div class="f full"><label class="chkrow"><input type="checkbox" id="ixD" style="width:auto"' + (!s || s.is_default ? ' checked' : '') + '> Use this one first when the page opens</label></div></div>' +
      '<div class="tbl"><table class="mini keep" id="ixR"><thead><tr><th>Year or month</th><th class="r">Figure</th><th>Source (needed)</th></tr></thead><tbody>' + P.map(row).join('') + '</tbody></table></div><button class="btn sm" id="ixAdd">+ Row</button><div class="n">Yearly %: the increase during that year; part of a year counts by days. Index: the figure stands until the next one. An empty row is left out.</div>',
      '<button class="btn" id="ixB">Back</button>' + (s ? '<button class="btn" id="ixDel">Delete</button>' : '') + '<button class="btn pri" id="ixGo">Save</button>');
    $('ixB').onclick = indexes; $('ixAdd').onclick = function () { $('ixR').tBodies[0].insertAdjacentHTML('beforeend', row({ period: '', value: '', source: '' })); };
    var save = function (btn, p) { A.busy(btn, true); A.api('rateIdxSave', p).then(function (x) { B.ix = x; if (x.id) B.series = x.id; if (B.series && !ser()) B.series = 0; A.toast(p.delete ? 'Price index deleted' : 'Price index saved'); indexes(); return load(); }).then(draw).catch(function (e) { A.busy(btn, false); A.fail(e); }); };
    if (s) $('ixDel').onclick = function () { if (confirm('Delete the price index ' + s.name + ' and its figures?')) save(this, { id: s.id, delete: true }); };
    $('ixGo').onclick = function () { save(this, { id: s ? s.id : null, name: $('ixNm').value, kind: $('ixK').value, note: $('ixNo').value, is_default: $('ixD').checked, points: [].map.call($('ixR').tBodies[0].rows, function (r) { return { period: r.querySelector('.ixp').value.trim(), value: r.querySelector('.ixv').value.trim(), source: r.querySelector('.ixs').value.trim() }; }).filter(function (p) { return p.value !== ''; }) }); };
  }
  function excel() {
    A.needXlsx().then(function () {
      var X = window.XLSX, d = B.d, s = ser(), wb = X.utils.book_new(), a = [['Rate compare', d.arza_no, d.from === 'est' ? 'Estimate Engine' : 'Tendered BQ', 'made ' + A.today()], ['Price index', s ? s.name : 'none', s ? 'to ' + B.to : '', B.client || 'all clients', B.won ? 'won tenders only' : 'all tenders'], [], ['Item', 'Description', 'Unit', 'Qty', 'Our rate B$', 'Past rates', 'Tenders', 'Lowest B$', 'Highest B$', 'Middle B$', 'Middle, adjusted B$', 'Difference']],
        b = [['Our item', 'Tender', 'Date', 'Client', 'Status', 'Item there', 'Description there', 'Unit', 'Rate B$', 'Adjusted B$', 'Our rate B$']];
      d.lines.forEach(function (l, i) { var r = 5 + i; a.push([l.item, l.description, l.unit, l.qty, l.rate, l.n || 0, l.tenders || 0, l.min, l.max, l.med, l.adj, l.adj && l.rate != null ? { t: 'n', f: 'E' + r + '/K' + r + '-1', v: gap(l), z: '0.0%' } : null]);
        (l.past || []).forEach(function (x) { b.push([l.item, x.no, x.d, x.client, x.status, x.item, x.description, l.unit, x.rate, x.adj, l.rate]); }); });
      var w1 = X.utils.aoa_to_sheet(a), w2 = X.utils.aoa_to_sheet(b); w1['!cols'] = [10, 60, 7, 9, 11, 9, 8, 10, 10, 10, 14, 10].map(function (w) { return { wch: w }; }); w2['!cols'] = [10, 9, 11, 10, 10, 10, 60, 7, 10, 11, 11].map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, w1, 'Compare'); X.utils.book_append_sheet(wb, w2, 'Past rates');
      if (s) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Period', s.kind === 'pct' ? 'Change %' : 'Index', 'Source']].concat(s.points.map(function (p) { return [p.period, p.value, p.source]; }))), 'Price index');
      X.writeFile(wb, 'Rate compare ' + d.arza_no + ' ' + A.today() + '.xlsx');
    }).catch(A.fail);
  }
  (window.QSMOD = window.QSMOD || {}).bench = { bench: open };
})();
