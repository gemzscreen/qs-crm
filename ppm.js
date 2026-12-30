/*
 * QS CRM v5.50.0 — FM › Manpower & visits › PPM schedule: the planned maintenance of the FM contract, a year at a time.
 * Reads crm_fmppm (rounds from the BQ quantities, done by the visit record or a claim), writes crm_fmppmsave (own months, team, left out) and crm_fmvisitsave (a round done). No amounts.
 */
(function () {
  'use strict';
  var A, el, no, D, V = 'month', M = '', Y = 0, F = { bill: '', bldg: '', q: '', st: '' }, sel = {}, all = false;
  var W = { done: 'Done', failed: 'Failed', late: 'Late', due: 'Due', plan: 'Planned', missed: 'Missed' }, COL = { done: ['#dcf5e6', '#14683a', '✓'], failed: ['#fde2e2', '#a11919', '✕'], late: ['#fde2e2', '#a11919', '!'], due: ['#fff0cf', '#7a5200', '●'], plan: ['#e9ebf7', '#3d4680', '○'], missed: ['#ececec', '#555', '–'] };
  var EV = [[1, 'Every month'], [2, 'Every 2 months'], [3, 'Every 3 months'], [4, 'Every 4 months'], [6, 'Every 6 months'], [12, 'Once a year'], [24, 'Every 2 years']], MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s == null ? '' : s); }
  function mn(m, y) { return MN[+m.slice(5) - 1] + (y ? ' ' + m.slice(0, 4) : ''); }
  function add(m, n) { var t = +m.slice(0, 4) * 12 + (+m.slice(5) - 1) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); }
  function months() { var o = []; for (var i = 0; i < 12; i++) o.push(add(D.from.slice(0, 7), i)); return o; }
  function ev(n) { var x = EV.filter(function (v) { return v[0] === n; })[0]; return x ? x[1] : ''; }
  function now() { return D.today.slice(0, 7); }
  function pl(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function chip(s) { return '<span style="display:inline-block;padding:1px 7px;border-radius:9px;font-size:11.5px;white-space:nowrap;background:' + COL[s][0] + ';color:' + COL[s][1] + '">' + W[s] + '</span>'; }
  function uniq(k) { var o = []; D.items.forEach(function (i) { if (o.indexOf(i[k]) < 0) o.push(i[k]); }); return o; }
  function items() { var q = F.q.toLowerCase().split(/\s+/).filter(Boolean); return D.items.filter(function (i) { if (F.bill && i.bill !== F.bill || F.bldg && i.bldg !== F.bldg) return false; var t = (i.label + ' ' + i.d + ' ' + i.bldg + ' ' + i.team).toLowerCase(); return q.every(function (w) { return t.indexOf(w) >= 0; }); }); }
  /* the rounds to look at in a month: its own, and in the present month also the last one that is late or failed from before (one visit now settles both) */
  function rounds(m) { var o = [], cur = m === now(); items().forEach(function (i) { if (i.off) return; var L = i.r.filter(function (r) { return r.m < m && (r.s === 'late' || r.s === 'failed'); }), H = i.r.filter(function (r) { return r.m === m; });
      if (cur && L.length) { var o1 = H[0], x = Object.assign({ n: L.length - 1 }, L[L.length - 1]); if (o1 && o1.s === 'due') { x.again = 1; H = []; } H.push(x); } H.forEach(function (r) { if (!F.st || (F.st === 'open' ? r.s !== 'done' && r.s !== 'missed' : r.s === F.st)) o.push({ i: i, r: r }); }); });
    var n = { failed: 0, late: 1, due: 2, plan: 3, done: 4, missed: 5 }; return o.sort(function (a, b) { return n[a.r.s] - n[b.r.s] || (a.r.m < b.r.m ? -1 : a.r.m > b.r.m ? 1 : 0); }); }

  function tab(root, app, x) { A = app; el = root; if (no !== x.no) { no = x.no; Y = 0; M = ''; sel = {}; F = { bill: '', bldg: '', q: '', st: '' }; all = false; } load().then(draw).catch(function (err) { el.innerHTML = '<div class="note w">' + e(err.message) + (/schema cache|does not exist/i.test(err.message) ? ' — the v5.50.0 database update has not run yet.' : '') + '</div>'; }); }
  function load() { return A.api('fmPpm', { arza_no: no, year: Y || '' }).then(function (d) { D = d; Y = d.year; var ms = months(); if (ms.indexOf(M) < 0) M = ms.indexOf(now()) >= 0 ? now() : ms[0]; }); }
  function again() { return load().then(function () { if (el.isConnected) draw(); A.notif(); }).catch(A.fail); }

  function draw() {
    var c = { done: 0, failed: 0, late: 0, due: 0, plan: 0, missed: 0 }, n = 0; D.items.forEach(function (i) { if (!i.off) i.r.forEach(function (r) { c[r.s]++; n++; }); });
    var sofar = c.done + c.failed + c.late + c.missed + c.due;
    el.innerHTML = (D.no_start ? '<div class="note w">The contract has no commencement date, so the months are a guess. Fill it in under Set-up.</div>' : '') +
      A.kpiRow([['Rounds this contract year', n, D.items.length + ' items'], ['Done', c.done, sofar ? Math.round(c.done / sofar * 100) + '% of what was due so far' : ''], ['Late', c.late + c.failed, [c.failed && pl(c.failed, 'failed inspection'), c.missed && c.missed + ' missed'].filter(Boolean).join(', ')], ['Due this month', c.due, '']]) +
      '<div class="tabs" id="ppV"><a href="#" data-v="month"' + (V === 'month' ? ' class="on"' : '') + '>By month</a><a href="#" data-v="year"' + (V === 'year' ? ' class="on"' : '') + '>Whole year</a></div>' +
      '<div class="bar">' + '<select id="ppY" aria-label="Contract year">' + Array.apply(null, { length: D.years }).map(function (_, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === Y ? ' selected' : '') + '>Year ' + (i + 1) + '</option>'; }).join('') + '</select>' +
      (V === 'month' ? '<select id="ppM" aria-label="Month">' + months().map(function (m) { return '<option value="' + m + '"' + (m === M ? ' selected' : '') + '>' + mn(m, 1) + '</option>'; }).join('') + '</select><select id="ppS" aria-label="State"><option value="">All rounds</option><option value="open"' + (F.st === 'open' ? ' selected' : '') + '>Not done</option>' + Object.keys(W).map(function (k) { return '<option value="' + k + '"' + (F.st === k ? ' selected' : '') + '>' + W[k] + '</option>'; }).join('') + '</select>' : '') +
      pick('ppB', 'All bills', uniq('bill'), F.bill) + pick('ppP', 'All places', uniq('bldg'), F.bldg) + '<input id="ppQ" type="search" placeholder="Words, item or team" value="' + e(F.q) + '" style="flex:1 1 140px;min-width:0"></div>' +
      '<div class="bar"><button class="btn" id="ppPr">' + (V === 'month' ? 'Print the checklist' : 'Print the programme') + '</button><button class="btn" id="ppX">Excel</button><span style="flex:1"></span>' +
      (D.can ? '<button class="btn" id="ppAdd">Add an item</button><button class="btn" id="ppSet">Change plan</button>' + (V === 'month' ? '<button class="btn pri" id="ppDo">Record as done</button>' : '') : '') + '</div><div id="ppB1"></div>' +
      '<p class="n">The months come from the BQ: 20 times in 60 months is a quarterly round, due in the last month of its quarter. A round counts as done with a passed job sheet or inspection in its months, or when the item was claimed for one of them. Missed means that it was not done, but the work was done again since.' + (D.used ? '' : ' The bell starts to warn about late rounds once you change the plan of any item.') + '</p>';
    $('ppV').onclick = function (x) { var a = x.target.closest('[data-v]'); if (!a) return; x.preventDefault(); V = a.dataset.v; sel = {}; all = false; draw(); };
    $('ppY').onchange = function () { Y = +this.value; sel = {}; load().then(draw).catch(A.fail); };
    if ($('ppM')) $('ppM').onchange = function () { M = this.value; sel = {}; body(); }; if ($('ppS')) $('ppS').onchange = function () { F.st = this.value; body(); };
    $('ppB').onchange = function () { F.bill = this.value; all = false; body(); }; $('ppP').onchange = function () { F.bldg = this.value; all = false; body(); }; $('ppQ').oninput = function () { F.q = this.value; all = false; body(); };
    $('ppPr').onclick = V === 'month' ? printMonth : printYear; $('ppX').onclick = excel;
    if ($('ppSet')) { $('ppSet').onclick = planDlg; $('ppAdd').onclick = addDlg; } if ($('ppDo')) $('ppDo').onclick = doneDlg;
    body();
  }
  function pick(id, t, L, on) { return '<select id="' + id + '" aria-label="' + t + '" style="max-width:210px"><option value="">' + t + '</option>' + L.map(function (x) { return '<option' + (x === on ? ' selected' : '') + '>' + e(x) + '</option>'; }).join('') + '</select>'; }
  function count() { var n = Object.keys(sel).length; if ($('ppSet')) $('ppSet').textContent = n ? 'Change plan of ' + n : 'Change plan'; if ($('ppDo')) $('ppDo').textContent = n ? 'Record ' + n + ' as done' : 'Record as done'; }
  function body() {
    var b = $('ppB1'), can = D.can, cap = all ? 1e9 : 120, more = function (n) { return n > cap ? '<p><a href="#" id="ppAll">Show all ' + n + '</a></p>' : ''; };
    if (V === 'month') {
      var R = rounds(M);
      b.innerHTML = R.length ? '<div class="tbl"><table class="mini"><thead><tr>' + (can ? '<th><input type="checkbox" id="ppT" aria-label="Tick all"></th>' : '') + '<th>Item</th><th>Place and work</th><th>Due</th><th>State</th><th>Record</th></tr></thead><tbody>' + R.slice(0, cap).map(function (x) { var i = x.i, r = x.r;
        return '<tr>' + (can ? '<td><input type="checkbox" data-i="' + i.id + '"' + (sel[i.id] ? ' checked' : '') + ' aria-label="' + e(i.label) + '"></td>' : '') + '<td class="no">' + e(i.label) + '</td><td class="dsc">' + e(i.bldg) + '<div class="sub2">' + e(i.d) + (i.team ? ' · ' + e(i.team) : '') + '</div></td><td>' + mn(r.m, r.m.slice(0, 4) !== M.slice(0, 4)) + '<div class="sub2">' + e(ev(i.every).toLowerCase()) + '</div></td><td>' + chip(r.s) + (r.n || r.again ? '<div class="sub2">' + [r.n && r.n + ' more before', r.again && 'due again now'].filter(Boolean).join(', ') + '</div>' : '') + '</td><td>' + rec(r) + '</td></tr>'; }).join('') + '</tbody></table></div>' + more(R.length)
        : '<div class="empty">' + (D.items.length ? 'No round in ' + mn(M, 1) + ' for this choice.' : 'The BQ has no item that is counted a few times a year. Use Add an item to plan one.') + '</div>';
    } else {
      var L = items(), ms = months();
      b.innerHTML = L.length ? '<div class="tbl"><table class="mini"><thead><tr>' + (can ? '<th><input type="checkbox" id="ppT" aria-label="Tick all"></th>' : '') + '<th>Item</th><th>Place and work</th><th>How often</th>' + ms.map(function (m) { return '<th style="text-align:center' + (m === now() ? ';text-decoration:underline' : '') + '">' + mn(m) + '</th>'; }).join('') + '</tr></thead><tbody>' + L.slice(0, cap).map(function (i) { var by = {}; i.r.forEach(function (r) { by[r.m] = r; });
        return '<tr' + (i.off ? ' style="opacity:.55"' : '') + '>' + (can ? '<td><input type="checkbox" data-i="' + i.id + '"' + (sel[i.id] ? ' checked' : '') + ' aria-label="' + e(i.label) + '"></td>' : '') + '<td class="no">' + e(i.label) + '</td><td class="dsc">' + e(i.bldg) + '<div class="sub2">' + e(i.d) + (i.team ? ' · ' + e(i.team) : '') + '</div></td><td>' + (i.off ? 'Left out' : e(ev(i.every))) + (i.own && !i.off ? '<div class="sub2">own plan</div>' : '') + '</td>' +
          ms.map(function (m) { var r = by[m]; return r ? '<td style="text-align:center;background:' + COL[r.s][0] + ';color:' + COL[r.s][1] + '" title="' + e(W[r.s] + (r.on ? ' ' + r.on : '') + (r.c ? ', Claim ' + r.c : '')) + '">' + COL[r.s][2] + '</td>' : '<td></td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div><p class="n">' + Object.keys(W).map(function (k) { return '<b style="color:' + COL[k][1] + '">' + COL[k][2] + '</b> ' + W[k].toLowerCase(); }).join(' &nbsp; ') + '</p>' + more(L.length)
        : '<div class="empty">Nothing found for this choice.</div>';
    }
    if ($('ppAll')) $('ppAll').onclick = function (x) { x.preventDefault(); all = true; body(); };
    if ($('ppT')) $('ppT').onchange = function () { var on = this.checked; sel = {}; (V === 'month' ? rounds(M).map(function (x) { return x.i; }) : items()).forEach(function (i) { if (on) sel[i.id] = 1; }); b.querySelectorAll('[data-i]').forEach(function (c) { c.checked = on; }); count(); };
    b.onchange = function (x) { var c = x.target.closest('[data-i]'); if (!c) return; b.querySelectorAll('[data-i="' + c.dataset.i + '"]').forEach(function (z) { z.checked = c.checked; }); if (c.checked) sel[c.dataset.i] = 1; else delete sel[c.dataset.i]; count(); };
    count();
  }
  function rec(r) { return [r.ref && e(r.ref), r.on && e(A.fmtDate(r.on)), r.c && 'Claim ' + e(r.c)].filter(Boolean).join(' · '); }
  function ids() { return Object.keys(sel).map(Number); }
  function save(p, msg, b) { A.busy(b, true); return A.api('fmPpmSave', Object.assign({ arza_no: no }, p)).then(function (r) { A.closeModal(); sel = {}; A.toast(msg.replace('#', pl(r.items, 'item'))); return again(); }).catch(function (x) { A.busy(b, false); A.toast(x.message, true); }); }
  function fields(add) { return '<div class="form"><div class="f"><label for="pdE">How often</label><select id="pdE">' + (add ? '' : '<option value="">as now</option>') + EV.map(function (v) { return '<option value="' + v[0] + '"' + (add && v[0] === 3 ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></div>' +
    '<div class="f"><label for="pdF">First round due in</label><input id="pdF" type="month"' + (add ? ' value="' + now() + '"' : '') + '></div><div class="f full"><label for="pdT">Team or subcontractor</label><input id="pdT" maxlength="80"' + (add ? '' : ' placeholder="blank = as now"') + '></div></div>'; }
  function vals() { var p = {}; if ($('pdE').value) p.every = +$('pdE').value; if ($('pdF').value) p.first = $('pdF').value; if ($('pdT').value.trim()) p.team = $('pdT').value.trim(); return p; }
  function planDlg() {
    var L = ids(); if (!L.length) { A.toast('Tick the items first', true); return; }
    A.modal('Plan of ' + pl(L.length, 'item'), fields(false) + '<p class="n">Leave a field blank to keep it. The first month sets all later rounds. This changes the plan only, not the BQ and not a claim.</p>', '<button class="btn" id="pdR">Back to the BQ</button><button class="btn" id="pdO">Leave out</button><span style="flex:1"></span><button class="btn" id="pdX">Cancel</button><button class="btn pri" id="pdGo">Save</button>');
    $('pdX').onclick = A.closeModal; $('pdR').onclick = function () { save({ items: L, reset: true }, '# back to the BQ', this); }; $('pdO').onclick = function () { save({ items: L, off: true }, '# left out of the plan', this); };
    $('pdGo').onclick = function () { var p = vals(); if (!Object.keys(p).length) { A.toast('Nothing to change', true); return; } save(Object.assign({ items: L, off: false }, p), 'Plan saved for #', this); };
  }
  function addDlg() {
    A.api('fmPpm', { arza_no: no, year: Y, more: true }).then(function (d) {
      var P = {}, L = d.more;
      A.modal('Add items to the plan', '<p class="n">For work that the BQ pays monthly or in another count but that you want to plan, such as a quarterly pest treatment.</p><div class="form"><div class="f full"><label for="paQ">Find</label><input id="paQ" type="search" placeholder="Bill, item, place or words"></div></div><div id="paL" style="margin:8px 0"></div>' + fields(true), '<button class="btn" id="paX">Cancel</button><button class="btn pri" id="paGo">Add</button>');
      var list = function () { var q = $('paQ').value.toLowerCase().split(/\s+/).filter(Boolean), H = L.filter(function (i) { var t = (i.bill + ' ' + i.label + ' ' + i.bldg + ' ' + i.d).toLowerCase(); return P[i.id] || q.every(function (w) { return t.indexOf(w) >= 0; }); });
        $('paL').innerHTML = '<div class="tbl" style="max-height:34vh"><table class="mini"><tbody>' + H.slice(0, 60).map(function (i) { return '<tr><td><input type="checkbox" data-p="' + i.id + '"' + (P[i.id] ? ' checked' : '') + ' aria-label="' + e(i.label) + '"></td><td class="no">' + e(i.label) + '</td><td class="dsc">' + e(i.bldg) + '<div class="sub2">' + e(i.d) + '</div></td></tr>'; }).join('') + '</tbody></table></div><div class="sub2">' + (H.length > 60 ? 'The first 60 of ' + H.length + '. Type more words.' : pl(H.length, 'item')) + '</div>'; };
      list(); $('paQ').oninput = list; $('paL').onchange = function (x) { if (x.target.checked) P[x.target.dataset.p] = 1; else delete P[x.target.dataset.p]; };
      $('paX').onclick = A.closeModal; $('paGo').onclick = function () { var k = Object.keys(P).map(Number); if (!k.length) { A.toast('Tick at least one item', true); return; } save(Object.assign({ items: k }, vals()), '# added to the plan', this); };
    }).catch(A.fail);
  }
  function doneDlg() {
    var L = ids(); if (!L.length) { A.toast('Tick the rounds first', true); return; }
    A.modal('Record ' + pl(L.length, 'item') + ' as done', '<div class="form"><div class="f"><label for="poK">Kind</label><select id="poK"><option>Job sheet</option><option>Inspection</option></select></div><div class="f"><label for="poD">Date</label><input id="poD" type="date" max="' + D.today + '" value="' + D.today + '"></div>' +
      '<div class="f"><label for="poR">Result</label><select id="poR"><option>Pass</option><option>Fail</option></select></div><div class="f"><label for="poN">Job sheet no.</label><input id="poN"></div><div class="f"><label for="poB">Done by</label><input id="poB"></div><div class="f"><label for="poU">Link to the sheet or photos</label><input id="poU" placeholder="https://"></div><div class="f full"><label for="poT">Note</label><input id="poT"></div></div>' +
      '<p class="n">This goes to the Visit record. The date decides which round it closes; older rounds that are late then read Missed.</p>', '<button class="btn" id="poX">Cancel</button><button class="btn pri" id="poGo">Record</button>');
    $('poX').onclick = A.closeModal; $('poGo').onclick = function () { var b = this; A.busy(b, true);
      A.api('fmVisitSave', { arza_no: no, kind: $('poK').value, on_date: $('poD').value, result: $('poR').value, ref: $('poN').value.trim(), by_name: $('poB').value.trim(), file_url: $('poU').value.trim(), note: $('poT').value.trim(), items: L.map(function (i) { return { item_id: i, done: '1', req: '' }; }) })
        .then(function (r) { A.closeModal(); sel = {}; A.toast('Recorded for ' + pl(r.items, 'item')); return again(); }).catch(function (x) { A.busy(b, false); A.toast(x.message, true); }); };
  }

  /* ---------- paper and Excel ---------- */
  function head(t, sub) { return A.letterhead() + '<h1>' + t + '</h1><table class="meta"><tr><td class="k">Contract</td><td><b>' + e(no) + '</b> ' + e(D.title) + '</td></tr><tr><td class="k">Period</td><td>' + e(sub) + '</td></tr>' + (F.bill || F.bldg ? '<tr><td class="k">Part</td><td>' + e([F.bill && 'Bill ' + F.bill, F.bldg].filter(Boolean).join(', ')) + '</td></tr>' : '') + '</table>'; }
  function printMonth() {
    var g = {}, O = []; rounds(M).forEach(function (x) { if (x.r.s === 'done' || x.r.s === 'missed') return; if (!g[x.i.bldg]) { g[x.i.bldg] = []; O.push(x.i.bldg); } g[x.i.bldg].push(x); });
    if (!O.length) { A.toast('Nothing left to do in ' + mn(M, 1), true); return; }
    A.printDoc('PPM checklist ' + no + ' ' + M, head('PLANNED MAINTENANCE CHECKLIST', mn(M, 1)) + O.map(function (p) { return '<h3>' + e(p) + '</h3><table class="it" style="margin-top:2px"><thead><tr><th style="width:62px">Item</th><th>Work</th><th style="width:58px">Due</th><th style="width:62px">Date done</th><th style="width:74px">OK / not OK</th><th style="width:120px">Remarks</th></tr></thead><tbody>' + g[p].map(function (x) { return '<tr><td>' + e(x.i.label) + '</td><td>' + e(x.i.d) + (x.i.team ? '<br><i>' + e(x.i.team) + '</i>' : '') + '</td><td>' + mn(x.r.m, 1) + (x.r.s === 'late' ? ' (late)' : x.r.s === 'failed' ? ' (failed)' : '') + '</td><td></td><td></td><td></td></tr>'; }).join('') + '</tbody></table>'; }).join('') +
      '<table class="it" style="margin-top:18px"><tr><td style="height:58px">Done by<br><br>Name, signature, date</td><td>Checked by<br><br>Name, signature, date</td><td>Accepted for the client<br><br>Name, signature, date</td></tr></table>', 'tr{break-inside:avoid}h3{break-after:avoid}');
  }
  function printYear() {
    var ms = months(), L = items().filter(function (i) { return !i.off && i.r.length; }).sort(function (x, y) { return x.bill < y.bill ? -1 : x.bill > y.bill ? 1 : 0; }), b = ''; if (!L.length) { A.toast('Nothing to print', true); return; }
    A.printDoc('PPM programme ' + no + ' year ' + Y, head('PLANNED MAINTENANCE PROGRAMME', 'Contract year ' + Y + ', ' + mn(ms[0], 1) + ' to ' + mn(ms[11], 1)) + '<table class="it"><thead><tr><th style="width:58px">Item</th><th style="width:16%">Place</th><th>Work</th><th style="width:74px">How often</th>' + ms.map(function (m) { return '<th style="width:24px;text-align:center">' + mn(m) + '</th>'; }).join('') + '</tr></thead><tbody>' + L.map(function (i) { var by = {}, h = i.bill !== b ? '<tr><td colspan="16" style="background:#f3f4fa"><b>Bill ' + e(i.bill) + '</b></td></tr>' : ''; b = i.bill; i.r.forEach(function (r) { by[r.m] = r; });
      return h + '<tr><td>' + e(i.label) + '</td><td>' + e(i.bldg) + '</td><td>' + e(i.d) + '</td><td>' + e(ev(i.every)) + '</td>' + ms.map(function (m) { return '<td style="text-align:center">' + (by[m] ? by[m].s === 'done' ? '✓' : '○' : '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table><p>○ planned &nbsp; ✓ done</p>', '@page{size:A4 landscape;margin:10mm 10mm 14mm}tr{break-inside:avoid}.it td,.it th{padding:2px 4px;font-size:9.5px}');
  }
  function excel() {
    A.needXlsx().then(function () { var X = window.XLSX, ms = months(), a = [['Bill', 'Item', 'Place', 'Work', 'How often', 'Team'].concat(ms.map(function (m) { return mn(m, 1); }))], b = [['Bill', 'Item', 'Place', 'Work', 'Due', 'State', 'Date', 'Job sheet', 'Claim']];
      items().forEach(function (i) { if (i.off) return; var by = {}; i.r.forEach(function (r) { by[r.m] = W[r.s]; b.push([i.bill, i.label, i.bldg, i.d, r.m, W[r.s], r.on || '', r.ref || '', r.c || '']); }); a.push([i.bill, i.label, i.bldg, i.d, ev(i.every), i.team].concat(ms.map(function (m) { return by[m] || ''; }))); });
      var wb = X.utils.book_new(), s = X.utils.aoa_to_sheet(a), t = X.utils.aoa_to_sheet(b); s['!cols'] = [6, 11, 26, 44, 15, 14].concat(ms.map(function () { return 9; })).map(function (w) { return { wch: w }; }); t['!cols'] = [6, 11, 26, 44, 9, 9, 11, 14, 7].map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, s, 'Programme'); X.utils.book_append_sheet(wb, t, 'Rounds'); X.writeFile(wb, 'PPM ' + no + ' year ' + Y + '.xlsx'); }).catch(A.fail);
  }
  (window.QSMOD = window.QSMOD || {}).ppm = { tab: tab };
})();
