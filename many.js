/*
 * QS CRM v5.51.0 — load the priced BQs of several tenders at once (BQ Library and Rate compare).
 * Reads each workbook in the browser, finds its tender, shows what would change, and loads only the ticked ones through crm_uploadfile / crm_importtender.
 * The tender sum in the register stays as it is when there is one.
 */
(function (root) {
  'use strict';
  function key(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  var STOP = /^(THE|AND|FOR|OF|TO|AT|IN|DAN|DI|KE|BAGI|YANG|TENDER|QUOTATION|SEBUTHARGA|TAWARAN|PROPOSED|CADANGAN|PROJECT|PROJEK|WORKS|WORK|KERJA|FINAL|PRICED|BQ|XLSX|XLSM|NO|REV)$/;
  function words(s) { var o = {}; String(s || '').toUpperCase().split(/[^A-Z0-9]+/).forEach(function (w) { if (w.length > 2 && !STOP.test(w) && !/^\d+$/.test(w)) o[w] = 1; }); return Object.keys(o); }
  function share(a, b) { if (a.length < 3 || b.length < 3) return 0; var n = a.filter(function (w) { return b.indexOf(w) >= 0; }).length; return n < 3 ? 0 : n / Math.min(a.length, b.length); }
  /* -> {no, how: 'ref' | 'number' | 'title' | ''}; only 'ref' and 'number' are sure */
  function match(name, info, tenders) {
    var ref = key(info && info.tender_ref), nm = key(name), hit, m;
    hit = tenders.filter(function (t) { var k = key(t.tender_ref); return k.length >= 5 && (k === ref || nm.indexOf(k) >= 0); });
    if (hit.length === 1) return { no: hit[0].arza_no, how: 'ref' };
    if ((m = String(name).match(/\btender\s*(\d{1,3})\b|\b(T\d{2,3})\b/i))) { var no = m[2] ? m[2].toUpperCase() : 'T' + String(+m[1]).padStart(2, '0'); if (tenders.some(function (t) { return t.arza_no === no; })) return { no: no, how: 'number' }; }
    var w = words([info && info.title, info && info.title_en].join(' ')), f = words(name), best = null, b = 0, second = 0;
    (hit.length ? hit : tenders).forEach(function (t) { if (!hit.length && ref && key(t.tender_ref) && key(t.tender_ref) !== ref) return; var tw = words([t.title, t.title_en].join(' ')), s = Math.max(share(w, tw), share(f, tw)); if (s > b) { second = b; b = s; best = t; } else if (s > second) second = s; });
    return best && b >= 0.6 && b - second >= 0.15 ? { no: best.arza_no, how: 'title' } : { no: '', how: '' };
  }
  /* what to say about one file and its tender: {bad: cannot load, warn: [..], tick: ticked at the start} */
  function judge(x, t, how) {
    var W = [], n = x.items, priced = x.priced; if (x.err) return { bad: x.err, warn: [], tick: false };
    if (!n) return { bad: 'No BQ lines found in this file', warn: [], tick: false };
    if (!priced) return { bad: 'No rate in this file: it is a blank BQ', warn: [], tick: false };
    if (priced < n * 0.5) W.push('only ' + priced + ' of ' + n + ' lines have a rate');
    if (x.issues) W.push(x.issues + (x.issues === 1 ? ' line' : ' lines') + ' to check');
    if (!t) return { bad: '', warn: W, tick: false };
    if (t.locked === 'Y') return { bad: 'The BQ of ' + t.arza_no + ' is locked', warn: [], tick: false };
    if (+t._revs) return { bad: t.arza_no + ' has rationalized revisions, its BQ stays', warn: [], tick: false };
    var sum = Number(t.our_sum) || 0, d = sum ? (x.total - sum) / sum * 100 : 0;
    if (Math.abs(d) >= 0.5) W.push('BQ total is ' + Math.abs(d).toFixed(1) + '% ' + (d > 0 ? 'above' : 'below') + ' our sum in the register');
    if (+t._bq_lines) W.push('replaces the ' + t._bq_lines + ' lines there now');
    if (how === 'title') W.push('found by its title only: check that it is this tender');
    return { bad: '', warn: W, tick: how !== 'title' && how !== '' && !+t._bq_lines && Math.abs(d) < 10 && priced >= n * 0.5 };
  }
  var api = { match: match, judge: judge, key: key };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var A, C, X = [];
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s == null ? '' : s); }
  function tender(no) { return C.tenders().filter(function (t) { return t.arza_no === no; })[0]; }
  function pl(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  /* ctx: {read(file), clean(bq), tenders(), statuses, max, saved(row), done()} */
  function open(app, ctx) {
    A = app; C = ctx; X = [];
    var i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.xlsx,.xlsm'; i.id = 'mnFile'; i.className = 'hidden'; var old = $('mnFile'); if (old) old.remove(); document.body.appendChild(i);
    A.modal('Load priced BQs', '<p>Pick the priced workbooks of past tenders, several at once. The app reads each file, finds its tender and shows you the result. Nothing is saved before you press Load.</p><p class="n">Files are read as in Import: sheets B1, B2 …, BQ or SOQ with item, description, unit, quantity and rate. Our sum in the register stays as it is.</p><div id="mnB"></div>',
      '<span class="msg" id="mnM"></span><button class="btn" id="mnX">Close</button><button class="btn" id="mnP">Pick files…</button><button class="btn pri" id="mnGo" style="display:none">Load</button>');
    $('mnX').onclick = function () { A.closeModal(); i.remove(); if (X.some(function (x) { return x.done; })) C.done(); };
    $('mnP').onclick = function () { i.click(); }; i.onchange = function () { var f = Array.prototype.slice.call(i.files); i.value = ''; readAll(f); }; $('mnGo').onclick = load;
  }
  function readAll(files) {
    var k = 0; if (!files.length) return; A.busy($('mnP'), true, 'Reading…');
    (function next() {
      if (!$('mnB')) return; if (k >= files.length) { A.busy($('mnP'), false); $('mnP').textContent = 'Pick more…'; draw(); return; }
      var f = files[k++]; $('mnM').textContent = 'Reading ' + k + ' of ' + files.length;
      if (X.some(function (x) { return x.name === f.name && x.size === f.size; })) return next();
      (f.size > C.max ? Promise.resolve({ err: 'The file is larger than 20 MB' }) : C.read(f)).then(function (r) {
        var bq = r.bq || { items: [], issues: [], total: 0 }, m = r.info ? match(f.name, r.info, C.tenders()) : { no: '', how: '' };
        X.push({ name: f.name, size: f.size, err: r.err, bq: bq, info: r.info || {}, items: bq.items.length, priced: bq.items.filter(function (i) { return Number(i.rate) > 0; }).length, issues: (bq.issues || []).length, total: bq.total, no: m.no || 'new', how: m.how });
        judged(X[X.length - 1], true);
      }).catch(function (x) { X.push({ name: f.name, size: f.size, err: x.message, items: 0, no: 'skip', info: {} }); judged(X[X.length - 1], true); }).then(function () { setTimeout(next, 0); });
    })();
  }
  function judged(x, first) { x.j = judge(x, x.no === 'new' ? null : tender(x.no), x.how); if (first) x.on = x.j.tick && !X.some(function (y) { return y !== x && y.no === x.no && y.on; }); if (x.j.bad) x.on = false; }
  function draw() {
    var T = C.tenders().slice().sort(function (a, b) { return a.arza_no < b.arza_no ? 1 : -1; }), n = X.filter(function (x) { return x.on && !x.done; });
    $('mnB').innerHTML = X.length ? '<div class="tbl"><table class="mini"><thead><tr><th></th><th>File</th><th>Tender</th><th class="r">Lines</th><th class="r">BQ total B$</th><th>To check</th></tr></thead><tbody>' + X.map(function (x, i) {
      var t = x.no === 'new' ? null : tender(x.no), dup = x.on && X.some(function (y) { return y !== x && y.on && !y.done && x.no !== 'new' && y.no === x.no; });
      return '<tr><td>' + (x.done ? '' : '<input type="checkbox" data-i="' + i + '"' + (x.on ? ' checked' : '') + (x.j.bad ? ' disabled' : '') + ' aria-label="Load ' + e(x.name) + '">') + '</td><td class="dsc">' + e(x.name) + '</td><td>' + (x.done ? '<b>' + e(x.done) + '</b>' : !x.items ? '' : '<select data-t="' + i + '" aria-label="Tender of ' + e(x.name) + '" style="max-width:230px"><option value="new">New tender</option>' + T.map(function (z) { return '<option value="' + e(z.arza_no) + '"' + (z.arza_no === x.no ? ' selected' : '') + '>' + e(z.arza_no + ' ' + String(z.title_en || z.title || '').slice(0, 45)) + '</option>'; }).join('') + '</select>' +
          (x.no === 'new' ? '<div class="sub2">' + e(x.info.title_en || x.info.title || 'no title found') + '</div><select data-s="' + i + '" aria-label="Status" style="max-width:230px"><option value="">Status…</option>' + C.statuses.map(function (s) { return '<option' + (s === x.st ? ' selected' : '') + '>' + e(s) + '</option>'; }).join('') + '</select>' : t && t.tender_ref ? '<div class="sub2">' + e(t.tender_ref) + '</div>' : '')) +
        '</td><td class="r num">' + (x.items || '') + '</td><td class="r num">' + (x.items ? A.money(x.total) : '') + (t && Number(t.our_sum) ? '<div class="sub2">our sum ' + A.money(t.our_sum) + '</div>' : '') + '</td><td class="dsc">' + (x.done ? 'Loaded' : x.fail ? '<span style="color:var(--crit,#b42318)">' + e(x.fail) + '</span>' : x.j.bad ? '<span style="color:var(--crit,#b42318)">' + e(x.j.bad) + '</span>' : e((dup ? ['two ticked files for the same tender: keep one'] : []).concat(x.j.warn).join('; ')) || 'OK') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    $('mnM').textContent = X.length ? pl(X.length, 'file') + ', ' + n.length + ' ticked' : ''; $('mnGo').style.display = n.length ? '' : 'none'; $('mnGo').textContent = 'Load ' + pl(n.length, 'BQ');
    $('mnB').onchange = function (ev) { var d = ev.target.dataset, x = X[d.i != null ? d.i : d.t != null ? d.t : d.s]; if (!x) return; x.fail = ''; if (d.i != null) x.on = ev.target.checked; else if (d.s != null) x.st = ev.target.value; else { x.no = ev.target.value; x.how = 'picked'; judged(x); if (!x.j.bad) x.on = true; } draw(); };
  }
  function load() {
    var L = X.filter(function (x) { return x.on && !x.done; }), seen = {}, k = 0, ok = 0;
    for (var i = 0; i < L.length; i++) { if (L[i].no === 'new') { if (!L[i].st) { A.toast('Choose a status for the new tender of ' + L[i].name, true); return; } } else if (seen[L[i].no]) { A.toast('Two ticked files are for ' + L[i].no + '. Keep one.', true); return; } seen[L[i].no] = 1; }
    A.busy($('mnGo'), true, 'Loading…'); $('mnP').disabled = $('mnX').disabled = true;
    (function next() {
      if (k >= L.length) { A.busy($('mnGo'), false); $('mnP').disabled = $('mnX').disabled = false; draw(); A.toast(pl(ok, 'BQ') + ' loaded' + (ok < L.length ? ', ' + (L.length - ok) + ' not: see the list' : ''), ok < L.length); return; }
      var x = L[k++], t = tender(x.no), i = x.info; $('mnM').textContent = 'Loading ' + k + ' of ' + L.length;
      (x.no === 'new' ? A.api('importTender', { arza_no: '', file_name: x.name, items: C.clean(x.bq), fields: { tender_ref: i.tender_ref || '', title: i.title || i.title_en || (i.tender_ref ? '' : x.name.replace(/\.\w+$/, '')), title_en: i.title_en || '', client: i.client || '', client_group: i.client_group || '', status: x.st, closing_date: i.closing_date || '', our_sum: x.total, id_scheme: x.bq.scheme, completion_period: i.completion_period || '', project_no: i.project_no || '', location: i.location || '' } })
        : A.api('uploadFile', { arza_no: x.no, replaceBQ: true, items: C.clean(x.bq), our_sum: Number(t.our_sum) ? null : x.total, id_scheme: x.bq.scheme }))
        .then(function (r) { x.done = r.arza_no; ok++; C.saved(r); }).catch(function (er) { x.fail = er.message; }).then(next);
    })();
  }
  (root.QSMOD = root.QSMOD || {}).many = { open: open };
})(typeof window !== 'undefined' ? window : this);
