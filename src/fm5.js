/*
 * QS CRM v5.22.0 — FM 5-year claim view: every BQ item by month, all claims together, in the layout of Gemz's "5 Year Claim - Attachment A" workbook
 * (heading on the first item of a group, tendered amount = rate x quantity, one subtotal row per page, one collection row per bill, the summary, the deductions, the net).
 * Pure functions: data of crm_fm5 in, rows out; it also reads such a workbook, so the item amounts of the past claims can be loaded.
 * Works in the browser (global Fm5) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  var MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  var ORD = ['', '1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH', '9TH', '10TH'];
  // one colour per claim, light enough to print
  var PAL = ['DDEBF7', 'E2EFDA', 'FFF2CC', 'FCE4D6', 'E4DFEC', 'DAEEF3', 'F2DCDB', 'EBF1DE', 'FDE9D9', 'D9E1F2', 'FFE699', 'C6E0B4', 'F8CBAD', 'BDD7EE', 'E6B8B7', 'CCC0DA', 'B7DEE8', 'D8E4BC'];
  function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function txt(v) { return str(v).replace(/\s+/g, ' '); }
  function num(v) { if (v === '' || v == null || v instanceof Date) return null; if (typeof v === 'number') return isFinite(v) ? v : null; var s = String(v).replace(/[,\s$]/g, ''); return s !== '' && !isNaN(Number(s)) ? Number(s) : null; }
  function addM(ym, n) { var k = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0'); }
  function diffM(a, b) { return (+b.slice(0, 4) * 12 + +b.slice(5, 7)) - (+a.slice(0, 4) * 12 + +a.slice(5, 7)); }
  function label(ym) { var m = MON[+ym.slice(5, 7) - 1]; return m[0] + m.slice(1).toLowerCase() + ' ' + ym.slice(0, 4); }
  function money(x) { var n = r2(x), a = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '-' : '') + a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + a[1]; }
  function color(no) { return PAL[(no - 1) % PAL.length]; }

  /* contract years (cycles) of 12 months from the commencement month */
  function cycles(start, months) { var L = [], n = Math.ceil((months || 60) / 12);
    for (var c = 0; c < n; c++) { var M = []; for (var k = c * 12; k < Math.min((c + 1) * 12, months || 60); k++) M.push(addM(start, k));
      L.push({ n: c + 1, months: M, label: (ORD[c + 1] || (c + 1) + 'TH') + ' CYCLE (' + M[0].slice(0, 4) + '-' + M[M.length - 1].slice(0, 4) + ')' }); }
    return L; }
  function cycleOf(start, months, ym) { var n = Math.floor(diffM(start, ym) / 12) + 1, max = Math.ceil((months || 60) / 12); return Math.min(Math.max(n, 1), max); }

  /* "A1, A2, C4 to C6" -> the bills of the BQ it names */
  function billsOf(s, all) { var out = [], t = str(s).toUpperCase().replace(/([A-Z]\d{1,2})\s*(?:-|–|TO)\s*([A-Z]\d{1,2})/g, function (m, a, b) { var i = all.indexOf(a), j = all.indexOf(b); return i >= 0 && j >= i ? all.slice(i, j + 1).join(' ') : a + ' ' + b; });
    (t.match(/[A-Z]\d{1,2}/g) || []).forEach(function (b) { if (out.indexOf(b) < 0) out.push(b); }); return out; }

  /* times a year an item is due: from its description, else from the BQ quantity (20 lots in 5 years = 4 a year); 0 = no fixed rhythm */
  function perYear(d, qty, years) { d = str(d); return /quarterly|\(\s*Q\s*\)/i.test(d) ? 4 : /half[\s-]*ye|bi-?annual|\(\s*HY\s*\)|twice (a|per) year/i.test(d) ? 2 : /\byearly|annual|\(\s*Y\s*\)|once (a|per) year/i.test(d) ? 1
    : /monthly|\(\s*M\s*\)/i.test(d) ? 12 : [12, 4, 2, 1].indexOf(+qty / (years || 5)) >= 0 ? +qty / (years || 5) : 0; }

  /* look-ups used by every view */
  function prep(D) {
    var P = { D: D, cell: {}, bills: [], items: {}, claims: {}, months: {}, rest: [], unsure: {}, out: {}, bySum: {} };
    (D.items || []).forEach(function (i) { P.items[i.id] = i; if (P.bills.indexOf(i.bill) < 0) P.bills.push(i.bill); });
    (D.claims || []).forEach(function (c) { P.claims[c.claim_no] = c; c._sum = 0; });
    (D.cells || []).forEach(function (x) { var m = P.cell[x[0]] = P.cell[x[0]] || {}, c = P.claims[x[3]], v = +x[2] || 0; (m[x[1]] = m[x[1]] || []).push({ amt: v, no: x[3] });
      if (c) c._sum = r2(c._sum + v); var L = P.months[x[1]] = P.months[x[1]] || []; if (v && L.indexOf(x[3]) < 0) L.push(x[3]); });
    (D.claims || []).forEach(function (c) { var L = P.months[c.period] = P.months[c.period] || []; if (L.indexOf(c.claim_no) < 0) L.push(c.claim_no);
      var rest = r2((+c.gross || 0) - c._sum); if (Math.abs(rest) < 0.05) return;
      var b = billsOf(c.bills, P.bills); P.rest.push({ no: c.claim_no, ym: c.period, amt: rest, bill: b.length === 1 && P.bills.indexOf(b[0]) >= 0 ? b[0] : '', bills: b, part: c._sum !== 0 });
      (b.length ? b : P.bills).forEach(function (k) { P.unsure[c.period + '|' + k] = c.claim_no; }); });
    (D.wo || []).forEach(function (w) { P.rest.push({ no: null, name: w.claim_no, ym: w.period, amt: +w.gross || 0, bill: P.bills.indexOf('B1') >= 0 ? 'B1' : '', bills: ['B1'], wo: true }); });
    Object.keys(P.months).forEach(function (k) { P.months[k].sort(function (a, b) { return a - b; }); });
    (D.out || []).forEach(function (o) { (P.out[o[0]] = P.out[o[0]] || []).push({ from: o[1], to: o[2] || '9999-12-31' }); });
    P.now = str(D.today).slice(0, 7);
    return P;
  }
  function isOut(P, id, ym) { return (P.out[id] || []).some(function (o) { return o.from <= ym + '-01' && o.to >= ym + '-28'; }); }
  function val(P, id, ym) { var L = (P.cell[id] || {})[ym]; if (!L) return null; var t = 0; L.forEach(function (x) { t += x.amt; }); return { amt: r2(t), nos: L.map(function (x) { return x.no; }).filter(function (n, i, A) { return A.indexOf(n) === i; }), parts: L }; }

  /* finished months with nothing claimed. Monthly items: each month under FM; items with a rhythm (Q, HY, Y): the times due so far less the times claimed.
     A month whose claim is kept as a total only is not judged. */
  function missing(P, i) {
    var D = P.D, out = { months: [], times: 0, amt: 0, unsure: 0 }, el = Math.min(Math.max(diffM(D.start, P.now), 0), D.months || 60), rate = +i.rate || 0; if (i.active === false || !rate) return out;
    var k, ym;
    if (i.basis === 'Monthly') { for (k = 0; k < el; k++) { ym = addM(D.start, k); if (P.unsure[ym + '|' + i.bill]) { if (!val(P, i.id, ym)) out.unsure++; continue; } if (!val(P, i.id, ym) && !isOut(P, i.id, ym)) out.months.push(ym); }
      out.times = out.months.length; out.amt = r2(out.times * rate); return out; }
    var ny = i.basis === 'Quantity' ? perYear(i.description, i.qty, (D.months || 60) / 12) : 0; if (!ny) return out;
    var t = 0, un = 0, act = 0; for (k = 0; k < el; k++) { ym = addM(D.start, k); if (P.unsure[ym + '|' + i.bill]) un++; if (!isOut(P, i.id, ym)) act++; }
    Object.keys(P.cell[i.id] || {}).forEach(function (m) { t += val(P, i.id, m).amt; });
    var lots = +i.qty && D.months ? Math.max(1, Math.round(+i.qty / (ny * D.months / 12))) : 1, due = Math.floor(ny * act / 12 + 1e-9) * lots, done = Math.round(t / rate * 100) / 100;
    if (un) { out.unsure = un; return out; } if (due - done > 0.01) { out.times = Math.round((due - done) * 100) / 100; out.amt = r2(out.times * rate); } return out;
  }

  /* rows of the view for one contract year. Each row: {t:'bill'|'item'|'page'|'total'|'coll', ...}; months in M */
  function build(D, o) {
    o = o || {}; var P = o.prep || prep(D), C = cycles(D.start, D.months), cy = C[(o.year || cycleOf(D.start, D.months, P.now)) - 1] || C[0], M = cy.months, before = function (ym) { return ym < M[0]; };
    var zero = function () { var x = { m: {}, year: 0, prev: 0, todate: 0, tender: 0, miss: 0 }; M.forEach(function (k) { x.m[k] = 0; }); return x; };
    var add = function (a, b) { M.forEach(function (k) { a.m[k] = r2(a.m[k] + b.m[k]); }); ['year', 'prev', 'todate', 'tender', 'miss'].forEach(function (k) { a[k] = r2(a[k] + b[k]); }); };
    var bills = [], grand = zero();
    P.bills.forEach(function (b) {
      var B = { bill: b, name: (D.bill_names || {})[b] || '', rows: [], pages: [], sum: zero(), items: 0, missN: 0 }, pg = null, ps = null, last = null;
      var close = function () { if (!pg) return; var r = { t: 'page', page: pg, sum: ps }; B.rows.push(r); B.pages.push(r); add(B.sum, ps); };
      D.items.forEach(function (i) { if (i.bill !== b) return;
        if (i.page !== pg) { close(); pg = i.page; ps = zero(); last = null; }
        var s = zero(), cells = {}, all = P.cell[i.id] || {};
        s.tender = r2(i.amount); Object.keys(all).forEach(function (ym) { var v = val(P, i.id, ym); if (before(ym)) s.prev = r2(s.prev + v.amt); else if (s.m[ym] != null) { s.m[ym] = v.amt; s.year = r2(s.year + v.amt); if (v.amt || i.basis === 'Monthly') cells[ym] = v; } });
        s.todate = r2(s.prev + s.year); var ms = missing(P, i); s.miss = ms.amt; if (ms.times) B.missN++;
        var h = [i.bldg_no, i.bldg].filter(Boolean).join(' '), g = h !== last ? h : ''; last = h;
        B.rows.push({ t: 'item', i: i, heading: g, cells: cells, sum: s, missing: ms }); B.items++; add(ps, s); });
      close();
      // claims of this bill that are kept as a total: one row each month set, so the collection still agrees with the claims
      P.rest.forEach(function (x) { if (x.bill !== b) return; var s = zero(); if (before(x.ym)) s.prev = x.amt; else if (s.m[x.ym] != null) { s.m[x.ym] = x.amt; s.year = x.amt; } else return; s.todate = r2(s.prev + s.year);
        var r = { t: 'total', no: x.no, name: x.wo ? 'Claim ' + x.name + ' (OCCM / work orders)' : 'Claim No. ' + x.no + (x.part ? ' (rest not split to items)' : ' (total only)'), ym: x.ym, sum: s }; B.rows.push(r); add(B.sum, s); });
      B.rows.push({ t: 'coll', bill: b, sum: B.sum }); add(grand, B.sum); bills.push(B);
    });
    var mix = []; P.rest.forEach(function (x) { if (x.bill) return; var s = zero(); if (before(x.ym)) s.prev = x.amt; else if (s.m[x.ym] != null) { s.m[x.ym] = x.amt; s.year = x.amt; } else return; s.todate = r2(s.prev + s.year);
      mix.push({ no: x.no, name: (x.wo ? 'Claim ' + x.name : 'Claim No. ' + x.no) + ' (' + (x.bills.length ? x.bills.join(', ') + ', ' : '') + (x.part ? 'rest ' : '') + 'not split to items)', ym: x.ym, sum: s }); add(grand, s); });
    // deductions as recorded on the claims, in the month of the claim
    var ded = { lad: zero(), other: zero(), ret: zero() }, put = function (z, ym, v) { v = r2(v); if (!v) return; if (before(ym)) z.prev = r2(z.prev + v); else if (z.m[ym] != null) { z.m[ym] = r2(z.m[ym] + v); z.year = r2(z.year + v); } z.todate = r2(z.prev + z.year); };
    (D.claims || []).forEach(function (c) { var lad = +c.lad || 0; put(ded.lad, c.period, -lad); if (c.certified != null) put(ded.other, c.period, -(r2((+c.gross || 0) - lad - +c.certified))); put(ded.ret, c.period, -(+c.retention || 0)); });
    (D.wo || []).forEach(function (w) { put(ded.ret, w.period, -(+w.retention || 0)); });
    var net = zero(); add(net, grand); ['lad', 'other', 'ret'].forEach(function (k) { add(net, ded[k]); });
    var cl = {}; M.forEach(function (k) { cl[k] = (P.months[k] || []).slice(); (D.wo || []).forEach(function (w) { if (w.period === k) cl[k].push(w.claim_no); }); });
    return { P: P, cycle: cy, cycles: C, months: M, bills: bills, mix: mix, grand: grand, ded: ded, net: net, claims: cl, last: P.now };
  }

  /* ---- reading a workbook in this layout ---- */
  function normD(s) { return txt(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function readSheet(rows, start) {
    var H = -1, C = {}; for (var i = 0; i < Math.min(rows.length, 15) && H < 0; i++) { var r = (rows[i] || []).map(txt), a = r.findIndex(function (x) { return /^item$/i.test(x); }), b = r.findIndex(function (x) { return /^rate$/i.test(x); }); if (a >= 0 && b >= 0) { H = i;
      C = { item: a, rate: b, desc: r.findIndex(function (x) { return /^description/i.test(x); }), ref: r.findIndex(function (x) { return /^ref/i.test(x); }), qty: r.findIndex(function (x) { return /^(quantity|qty)/i.test(x); }) }; } }
    if (H < 0 || C.ref < 0) return null; if (C.desc < 0) C.desc = 2;
    // month columns: names under the header, years from "(2025-2026)" above them, or from the contract start
    var MC = [], hr = -1; for (i = H; i < Math.min(rows.length, H + 5) && hr < 0; i++) { var n = 0; (rows[i] || []).forEach(function (v) { if (mon(v) >= 0) n++; }); if (n >= 2) hr = i; }
    if (hr < 0) return null;
    var y = null, prevM = null, t = null; (rows[hr] || []).forEach(function (v, j) { var m = mon(v); if (m < 0) return;
      for (var k = H; k <= hr; k++) { var z = /(20\d\d)\s*[-–\/]\s*(20)?\d\d/.exec(txt((rows[k] || [])[j])); if (z) { y = +z[1]; t = m; prevM = null; } }
      var yy = /(20\d\d)/.exec(txt(v)); if (yy) y = +yy[1]; else if (y == null) { y = +start.slice(0, 4); if (m + 1 < +start.slice(5, 7)) y++; } else if (prevM != null && m <= prevM) y++;
      prevM = m; MC.push({ j: j, ym: y + '-' + String(m + 1).padStart(2, '0') }); });
    var out = []; for (i = hr + 1; i < rows.length; i++) { r = rows[i] || []; var it = txt(r[C.item]), ref = txt(r[C.ref]), d = txt(r[C.desc]); if (/^summary of payment/i.test(d)) break;
      var mm = /^([A-Z]\d{1,2})\/\d+/.exec(ref); if (!mm || !d || !(it || num(r[C.rate]) != null)) continue;
      var o = { row: i + 1, bill: mm[1], page: mm[0], ref: ref, letter: it, desc: d, rate: num(r[C.rate]), cells: [] }; MC.forEach(function (c) { var v = num(r[c.j]); if (v) o.cells.push([c.ym, r2(v)]); }); out.push(o); }
    return { months: MC.map(function (c) { return c.ym; }), rows: out };
  }
  function mon(v) { if (v instanceof Date) return v.getMonth(); var s = txt(v).toUpperCase(); if (!/^[A-Z]{3,9}\.?([\s'-]*\d{2,4})?$/.test(s)) return -1; var k = MON.indexOf(s.slice(0, 3)); return k; }
  /* sheets = [{name, rows}] -> the rows of every sheet in the layout, months of a second sheet added */
  function readBook(sheets, start) { var out = { sheets: [], rows: [], months: [] }; sheets.forEach(function (s) { var x = readSheet(s.rows, start); if (!x || !x.rows.length) return;
      if (x.months.some(function (m) { return out.months.indexOf(m) >= 0; })) return;   // a copy of the same months
      out.sheets.push(s.name); out.months = out.months.concat(x.months); out.rows = out.rows.concat(x.rows.map(function (r) { r.sheet = s.name; return r; })); }); return out; }

  /* workbook rows + the CRM -> amounts per past claim. pick = {'2026-10|B1': claim no} for months where two claims share a bill */
  function plan(D, bk, pick) {
    pick = pick || {}; var P = prep(D), R = { cells: [], claims: [], unmatched: [], noclaim: [], ambiguous: [], monthly: 0, matched: 0, rates: [] }, K = {}, used = {};
    var key = function (p, l, d, r) { return [p, l, d, r].join('|'); }, addK = function (k, i) { (K[k] = K[k] || []).push(i); };
    D.items.forEach(function (i) { var d = normD(i.description), r = String(+i.rate || 0); addK('1' + key(i.page, i.letter, d, r), i); addK('2' + key(i.page, i.letter, d, ''), i); addK('3' + key(i.page, '', d, r), i); addK('4' + key(i.page, i.letter, '', r), i); });
    bk.rows.forEach(function (x) { x._u = {}; });
    var match = function (x) { var d = normD(x.desc), r = String(+x.rate || 0), T = ['1' + key(x.page, x.letter, d, r), '2' + key(x.page, x.letter, d, ''), '3' + key(x.page, '', d, r), '4' + key(x.page, x.letter, '', r)], u = used[x.sheet] = used[x.sheet] || {};
      for (var k = 0; k < 4; k++) { var L = (K[T[k]] || []).filter(function (i) { return !u[i.id]; }); if (L.length) { u[L[0].id] = 1; return L[0]; } } return null; };
    // exact rows first, so a doubtful row never takes the item of an exact one
    var M = bk.rows.map(function () { return null; }); bk.rows.forEach(function (x, n) { var u = used[x.sheet] = used[x.sheet] || {}, L = (K['1' + key(x.page, x.letter, normD(x.desc), String(+x.rate || 0))] || []).filter(function (i) { return !u[i.id]; }); if (L.length) { u[L[0].id] = 1; M[n] = L[0]; } });
    bk.rows.forEach(function (x, n) { if (!M[n]) M[n] = match(x); });
    var past = (D.claims || []).filter(function (c) { return c.history; }), G = {};
    bk.rows.forEach(function (x, n) { var i = M[n]; if (!i) { if (x.cells.length) R.unmatched.push(x); return; } R.matched++; if (x.rate != null && Math.abs(x.rate - (+i.rate || 0)) > 0.004) R.rates.push({ row: x, item: i });
      x.cells.forEach(function (c) { var g = c[0] + '|' + i.bill; (G[g] = G[g] || []).push({ item: i, amt: c[1], row: x }); }); });
    var sum = {}, put = function (no, i, ym, amt) { R.cells.push([no, i.id, ym, r2(amt)]); sum[no] = r2((sum[no] || 0) + amt); };
    Object.keys(G).sort().forEach(function (g) { var ym = g.slice(0, 7), bill = g.slice(8), L = G[g], tot = r2(L.reduce(function (s, x) { return s + x.amt; }, 0));
      var live = (D.claims || []).filter(function (c) { return !c.history && c.period === ym && billsOf(c.bills, P.bills).indexOf(bill) >= 0; });
      var S = past.filter(function (c) { return c.period === ym && billsOf(c.bills, P.bills).indexOf(bill) >= 0; }); if (!S.length) S = past.filter(function (c) { return c.period === ym && !billsOf(c.bills, P.bills).length; });
      if (!S.length) { if (live.length || (P.cell[L[0].item.id] || {})[ym] && !past.some(function (c) { return c.period === ym; })) { R.monthly += L.length; return; } R.noclaim.push({ ym: ym, bill: bill, n: L.length, amt: tot }); return; }
      if (S.length === 1) { L.forEach(function (x) { put(S[0].claim_no, x.item, ym, x.amt); }); return; }
      var tg = r2(S.reduce(function (s, c) { return s + (+c.gross || 0); }, 0)), A = { key: g, ym: ym, bill: bill, amt: tot, claims: S.map(function (c) { return { no: c.claim_no, gross: +c.gross || 0 }; }), how: '' };
      if (pick[g]) { A.how = 'pick'; L.forEach(function (x) { put(+pick[g], x.item, ym, x.amt); }); }
      else if (L.length === 1 && Math.abs(tg - tot) < 0.02) { A.how = 'split'; S.forEach(function (c) { put(c.claim_no, L[0].item, ym, +c.gross || 0); }); }
      else if (L.length === 1) { // one cell, totals apart (e.g. a claim recorded net of retention): the smaller claims at their totals, the rest to the largest
        A.how = 'rest'; var by = S.slice().sort(function (x, y) { return x.gross - y.gross; }), top = by.pop(), lf = tot; by.forEach(function (c) { var v = Math.min(+c.gross || 0, lf); if (v > 0) put(c.claim_no, L[0].item, ym, v); lf = r2(lf - v); }); if (lf) put(top.claim_no, L[0].item, ym, lf); }
      else { var left = S.slice(), rest = []; L.forEach(function (x) { var h = left.findIndex(function (c) { return Math.abs((+c.gross || 0) - x.amt) < 0.02; }); if (h >= 0) { put(left[h].claim_no, x.item, ym, x.amt); left.splice(h, 1); } else rest.push(x); });
        if (rest.length && left.length === 1) { rest.forEach(function (x) { put(left[0].claim_no, x.item, ym, x.amt); }); A.how = 'gross'; } else if (rest.length) { rest.forEach(function (x) { put((left[0] || S[0]).claim_no, x.item, ym, x.amt); }); A.how = 'check'; } else A.how = 'gross'; }
      R.ambiguous.push(A); });
    R.claims = past.map(function (c) { var s = sum[c.claim_no]; return { claim_no: c.claim_no, period: c.period, bills: c.bills, gross: r2(c.gross), items: s == null ? null : s, diff: s == null ? null : r2(s - (+c.gross || 0)) }; }).sort(function (a, b) { return a.claim_no - b.claim_no; });
    R.total = r2(R.cells.reduce(function (t, c) { return t + c[3]; }, 0));
    // for the database: [claim no, item, month, amount], equal keys added up
    var Z = {}, O = []; R.cells.forEach(function (c) { var k = c.slice(0, 3).join('|'); if (Z[k]) Z[k][3] = r2(Z[k][3] + c[3]); else { Z[k] = c.slice(); O.push(Z[k]); } }); R.cells = O;
    return R;
  }

  /* ---- Excel (ExcelJS): one sheet per contract year in his layout + a sheet with the claims and their colours ---- */
  function colL(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }
  function toExcel(E, D, years) {
    var P = prep(D), wb = new E.Workbook(), FMT = '#,##0.00;-#,##0.00;"-"', thin = { style: 'thin', color: { argb: 'FFBFBFBF' } }, BR = { top: thin, left: thin, bottom: thin, right: thin };
    var fill = function (c) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c } }; };
    years.forEach(function (y) {
      var V = build(D, { year: y, prep: P }), M = V.months, n = M.length, L0 = 12, LZ = L0 + n - 1, X = LZ + 1, ws = wb.addWorksheet('Attachment A - Year ' + y, { views: [{ state: 'frozen', xSplit: 3, ySplit: 3, topLeftCell: 'D4', zoomScale: 80 }],
        pageSetup: { paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' } });
      [8, 38, 48, 2, 2, 11, 6, 10, 9, 14, 8].concat(M.map(function () { return 11; }), [13, 13, 13, 8, 14, 13]).forEach(function (w, k) { ws.getColumn(k + 1).width = w; });
      var T = X + 5, row = 0, sumCols = [10]; for (var k = L0; k <= X + 2; k++) sumCols.push(k); sumCols.push(X + 4, X + 5);
      var line = function (vals, o) { o = o || {}; row++; var r = ws.getRow(row); vals.forEach(function (v, k) { if (v !== '' && v != null) r.getCell(k + 1).value = v; });
        for (var k = 1; k <= T; k++) { var c = r.getCell(k); c.border = BR; c.font = { name: 'Arial', size: 9, bold: !!o.bold }; if (o.fill) c.fill = fill(o.fill); c.alignment = { vertical: 'top', wrapText: k === 2 || k === 3, horizontal: o.center ? 'center' : (k === 1 || k === 6 || k === 7 || k === 11) ? 'center' : undefined };
          if (k >= 8 && k !== 11) c.numFmt = k === 9 ? '#,##0.##' : k === X + 3 ? '0.0%' : FMT; } return r; };
      var f = function (s, res) { return { formula: s, result: res }; }, J = 'J';
      line(['ITEM', '', 'DESCRIPTION', '', '', 'REF', 'UNIT', 'RATE', 'QUANTITY', 'TENDERED AMOUNT ($)', '', V.cycle.label].concat(M.slice(1).map(function () { return ''; }), ['THIS CYCLE', 'PREVIOUS CYCLES', 'TO DATE', '% DONE', 'BALANCE', 'NOT CLAIMED YET']), { bold: true, center: true, fill: 'D9D9D9' });
      line(['', '', '', '', '', '', '', '', '', '', 'MONTH'].concat(M.map(function (m) { return MON[+m.slice(5, 7) - 1]; })), { bold: true, center: true, fill: 'D9D9D9' });
      line(['', '', '', '', '', '', '', '', '', '', 'CLAIMS'].concat(M.map(function (m) { return V.claims[m].join(', '); })), { bold: true, center: true, fill: 'D9D9D9' });
      ws.mergeCells(1, L0, 1, LZ); for (k = 1; k <= 3; k++) for (var q = L0; q <= LZ; q++) ws.getRow(k).getCell(q).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; ws.getRow(1).height = 26;
      var tail = function (r, s) { var a = row, o = s.tender; r.getCell(X).value = f('SUM(' + colL(L0) + a + ':' + colL(LZ) + a + ')', s.year); r.getCell(X + 2).value = f(colL(X) + a + '+' + colL(X + 1) + a, s.todate);
        r.getCell(X + 3).value = f('IF(' + J + a + '=0,0,' + colL(X + 2) + a + '/' + J + a + ')', o ? s.todate / o : 0); r.getCell(X + 4).value = f(J + a + '-' + colL(X + 2) + a, r2(o - s.todate)); };
      var get = function (s, k) { return k === 10 ? s.tender : k <= LZ ? s.m[M[k - L0]] : k === X ? s.year : k === X + 1 ? s.prev : k === X + 2 ? s.todate : k === X + 4 ? r2(s.tender - s.todate) : s.miss; };
      var totals = function (r, s, fx) { sumCols.forEach(function (k) { r.getCell(k).value = f(fx(colL(k)), get(s, k)); }); var a = row; r.getCell(X + 3).value = f('IF(J' + a + '=0,0,' + colL(X + 2) + a + '/J' + a + ')', s.tender ? s.todate / s.tender : 0); };
      var coll = {}, r;
      V.bills.forEach(function (B) {
        line([B.bill, '', (B.name || 'BILL ' + B.bill).toUpperCase()], { bold: true, fill: 'F2F2F2' });
        var from = row + 1, parts = [];
        B.rows.forEach(function (x) {
          if (x.t === 'item') { r = line([x.i.letter, x.heading, x.i.description, '', '', x.i.label, x.i.unit, num(x.i.rate), num(x.i.qty)]); r.getCell(10).value = Math.abs(r2((+x.i.rate || 0) * (+x.i.qty || 0)) - r2(x.i.amount)) < 0.006 ? f('H' + row + '*I' + row, r2(x.i.amount)) : r2(x.i.amount);
            M.forEach(function (m, q) { var c = x.cells[m]; if (!c) return; var e = r.getCell(L0 + q); e.value = c.amt; e.fill = fill(color(c.nos[0])); if (c.nos.length > 1) e.note = c.parts.map(function (z) { return 'Claim ' + z.no + ': ' + money(z.amt); }).join('\n'); });
            if (x.sum.prev) r.getCell(X + 1).value = x.sum.prev; tail(r, x.sum); if (x.sum.miss) r.getCell(X + 5).value = x.sum.miss; if (x.missing.months.length) r.getCell(X + 5).note = 'Nothing claimed for ' + x.missing.months.map(label).join(', '); }
          else if (x.t === 'page') { r = line([x.page], { bold: true, fill: 'F2F2F2' }); totals(r, x.sum, function (c) { return 'SUM(' + c + from + ':' + c + (row - 1) + ')'; }); parts.push(row); from = row + 1; }
          else if (x.t === 'total') { r = line(['', '', x.name]); var q = M.indexOf(x.ym); if (q >= 0) { r.getCell(L0 + q).value = x.sum.year; if (x.no) r.getCell(L0 + q).fill = fill(color(x.no)); } if (x.sum.prev) r.getCell(X + 1).value = x.sum.prev;
            r.getCell(X).value = f('SUM(' + colL(L0) + row + ':' + colL(LZ) + row + ')', x.sum.year); r.getCell(X + 2).value = f(colL(X) + row + '+' + colL(X + 1) + row, x.sum.todate); r.getCell(X + 4).value = f('J' + row + '-' + colL(X + 2) + row, -x.sum.todate); parts.push(row); from = row + 1; }
          else { r = line([B.bill, '', 'COLLECTION '], { bold: true, fill: 'DDEBF7' }); totals(r, x.sum, function (c) { return parts.length ? addUp(c, parts) : '0'; }); coll[B.bill] = row; } });
      });
      line([]); line(['', '', 'SUMMARY OF PAYMENT CLAIM'], { bold: true, fill: 'F2F2F2' }); var s0 = row + 1;
      V.bills.forEach(function (B) { r = line([B.bill, '', (B.name || 'BILL ' + B.bill).toUpperCase()]); totals(r, B.sum, function (c) { return c + coll[B.bill]; }); });
      V.mix.forEach(function (x) { r = line(['', '', x.name]); var q = M.indexOf(x.ym); if (q >= 0) { r.getCell(L0 + q).value = x.sum.year; if (x.no) r.getCell(L0 + q).fill = fill(color(x.no)); } if (x.sum.prev) r.getCell(X + 1).value = x.sum.prev;
        r.getCell(X).value = f('SUM(' + colL(L0) + row + ':' + colL(LZ) + row + ')', x.sum.year); r.getCell(X + 2).value = f(colL(X) + row + '+' + colL(X + 1) + row, x.sum.todate); r.getCell(X + 4).value = f('J' + row + '-' + colL(X + 2) + row, -x.sum.todate); });
      r = line(['', '', 'TOTAL'], { bold: true, fill: 'DDEBF7' }); var tr = row, s1 = row - 1; totals(r, V.grand, function (c) { return 'SUM(' + c + s0 + ':' + c + s1 + ')'; });
      [['LESS: LAD shown on each claim', V.ded.lad], ['LESS: other deductions on the certificates', V.ded.other], ['LESS: retention', V.ded.ret]].forEach(function (x) { r = line(['', '', x[0]]); M.forEach(function (m, q) { if (x[1].m[m]) r.getCell(L0 + q).value = x[1].m[m]; }); if (x[1].prev) r.getCell(X + 1).value = x[1].prev;
        r.getCell(X).value = f('SUM(' + colL(L0) + row + ':' + colL(LZ) + row + ')', x[1].year); r.getCell(X + 2).value = f(colL(X) + row + '+' + colL(X + 1) + row, x[1].todate); });
      r = line(['', '', 'NET AMOUNT AFTER DEDUCTIONS'], { bold: true, fill: 'DDEBF7' }); for (k = L0; k <= X + 2; k++) r.getCell(k).value = f('SUM(' + colL(k) + tr + ':' + colL(k) + (tr + 3) + ')', get(V.net, k));
    });
    var w2 = wb.addWorksheet('Claims'), hd = ['CLAIM NO.', 'MONTH', 'STATUS', 'BILLS', 'GROSS ($)', 'IN THE ITEMS ($)', 'DIFFERENCE ($)', 'LAD ($)', 'CERTIFIED ($)']; [11, 12, 18, 26, 14, 16, 14, 12, 14].forEach(function (w, k) { w2.getColumn(k + 1).width = w; });
    var put2 = function (vals, bold, c) { var r = w2.addRow(vals); for (var k = 1; k <= hd.length; k++) { var e = r.getCell(k); e.border = BR; e.font = { name: 'Arial', size: 9, bold: bold }; if (k >= 5) e.numFmt = FMT; } if (c) r.getCell(1).fill = fill(c); return r; };
    put2(hd, true); (D.claims || []).forEach(function (c) { var r = put2([c.claim_no, label(c.period), c.status + (c.history ? ' (past)' : ''), c.bills, +c.gross || 0, c._sum, 0, +c.lad || 0, c.certified == null ? null : +c.certified], false, color(c.claim_no)); r.getCell(7).value = f2('E' + r.number + '-F' + r.number, r2((+c.gross || 0) - c._sum)); });
    function f2(s, v) { return { formula: s, result: v }; }
    return wb;
  }
  /* A15+A21+…, in groups of SUM() when there are many pages */
  function addUp(c, rows) { return rows.length <= 60 ? rows.map(function (r) { return c + r; }).join('+') : rows.reduce(function (A, r, i) { var k = Math.floor(i / 60); (A[k] = A[k] || []).push(c + r); return A; }, []).map(function (g) { return '(' + g.join('+') + ')'; }).join('+'); }

  var api = { cycles: cycles, cycleOf: cycleOf, billsOf: billsOf, perYear: perYear, prep: prep, build: build, missing: missing, readBook: readBook, plan: plan, toExcel: toExcel, label: label, color: color, addM: addM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Fm5 = api;
})(this);
