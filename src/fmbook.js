/*
 * QS CRM v5.28.0 — FM claim workbook in and out: turns a claim workbook read by FmCheck.readBook into the lines of a claim (preview first, nothing is saved here),
 * and writes the claim workbook that goes to the client (Cover Letter, Summary of Claim, one Summary Bill per bill, AttachmentA) with live formulas.
 * Works in the browser (global FmBook) and in Node (module.exports). The Excel part needs ExcelJS.
 */
(function (root) {
  'use strict';

  function str(v) { return v == null ? '' : String(v).trim(); }
  function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
  function r4(x) { return Math.round((Number(x) || 0) * 10000) / 10000; }
  function near(a, b, t) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) <= (t == null ? 0.011 : t); }
  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '')); return isNaN(n) ? null : n; }
  function norm(s) { return str(s).toLowerCase().replace(/^\d+[.)]\s*/, '').replace(/[^a-z0-9]/g, ''); }
  function same(a, b) { a = norm(a); b = norm(b); if (!a || !b) return false; var n = Math.min(a.length, b.length, 24); return n >= 4 && a.slice(0, n) === b.slice(0, n); }
  function billSort(a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (+a.slice(1)) - (+b.slice(1)); }
  function addMonth(ym, n) { var k = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7)) - 1 + n; return Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0'); }

  /* work rate of a quantity item: the full rate of every round started (the database does the same: crm_fmqrate) */
  function qtyRate(rate, qty, amt, vacant) { var r = +rate || 0, q = num(qty), a = num(amt); if (vacant) return r2(r * Math.max(Math.ceil(q == null ? 1 : q), 1));
    var n = a > 0 && !q && r > 0 ? Math.ceil(r4(a / r)) : Math.ceil(q || 0); return Math.max(a != null ? a : r2(r * (q || 0)), r2(r * n)); }

  /* The Summary Bill lists the work rate of every place in the claim, also the ones deducted in full; AttachmentA only shows an amount or nothing.
     Walk both in BQ order: a row is one item, or a whole building (Bill C7), with the same work rate (times the months) and the same gross.
     inn = the months each matched item is listed for (v5.54.2: an item of a 2-month bill can be there for 1 month). */
  function align(rows, its) {
    var R = rows.filter(function (x) { return (x.wr || 0) > 0.004; }), p = 0, k = 1, inn = {}, lost = [];
    var grp = function (q) { var a = its[q], L = [], j = q; if (q > 0 && its[q - 1].bldg_no === a.bldg_no && its[q - 1].bldg === a.bldg) return null;
      while (j < its.length && its[j].bldg_no === a.bldg_no && its[j].bldg === a.bldg) { L.push(its[j]); j++; } return L.length > 1 ? L : null; };
    var fits = function (L, x) { var w = 0, c = 0; L.forEach(function (i) { w += +i.rate || 0; c += i.cur; }); if (!near(c, x.gross, 0.02)) return 0;
      if (L.length === 1 && L[0].basis !== 'Monthly' && L[0].basis !== 'Quantity') return near(x.wr, c, 0.02) ? 1 : 0;
      var m = w > 0 ? x.wr / w : 0, n = Math.round(m); return n >= 1 && n <= 12 && near(w * n, x.wr, 0.02) ? n : 0; };
    R.forEach(function (x) { var hit = null;
      [true, false].forEach(function (strict) { if (hit) return;
        for (var q = p; q < its.length && !hit; q++) { var one = [its[q]], n = fits(one, x), g;
          if (n && (!strict || same(x.desc, its[q].description) || same(x.desc, its[q].bldg))) hit = { L: one, n: n, q: q };
          else if ((g = grp(q)) && (n = fits(g, x)) && (!strict || same(x.desc, its[q].bldg))) hit = { L: g, n: n, q: q }; } });
      if (!hit) { lost.push(x); return; } p = hit.q + hit.L.length; if (hit.n > k && hit.L[0].basis === 'Monthly') k = hit.n; hit.L.forEach(function (i) { inn[i.id] = hit.n; }); });
    return { k: k, inn: inn, lost: lost };
  }

  /* b = FmCheck.readBook(...), its = crm_fmbq (id, label, bill, bldg_no, bldg, letter, description, rate, qty, amount, basis, inst), months of the cover period.
     opt: {period:'YYYY-MM', bills:['C4'], months:{C2:['2026-06','2026-07','2026-09']}, term: contract months}
     -> {claim_no, period, bills:[{bill, gross, work_rate, deduction, lad, want..., months, need, notes, bad}], lines:[...], unmatched, rates, blocked, gross, want} */
  function plan(b, its, opt) {
    opt = opt || {}; var a = b.att, R = { claim_no: (b.cover && b.cover.claim_no) || (a && a.claim_no) || (b.summary && b.summary.claim_no) || null, period: opt.period || '', bills: [], lines: [], unmatched: [], rates: [], over: [], negative: [], gross: 0, want: null };
    if (!a) { R.error = 'The workbook has no AttachmentA sheet, so there are no item amounts to read.'; return R; }
    var P = b.cover ? (opt.dates || []) : [], M = {}, B = {}, S = (b.summary && b.summary.bills) || {}; if (!R.period && P.length) R.period = P[P.length - 1].slice(0, 7);
    var cov = []; if (P.length > 1) { for (var m = P[0].slice(0, 7), z = P[P.length - 1].slice(0, 7), g = 0; m <= z && g < 24; m = addMonth(m, 1), g++) cov.push(m); }
    its.forEach(function (i) { M[i.label] = i; (B[i.bill] = B[i.bill] || []).push({ id: i.id, label: i.label, bill: i.bill, bldg_no: i.bldg_no || '', bldg: i.bldg || '', description: i.description, rate: +i.rate || 0, amount: +i.amount || 0, basis: i.basis, inst: num(i.inst), cur: 0 }); });
    var byId = {}; Object.keys(B).forEach(function (k) { B[k].forEach(function (i) { byId[i.id] = i; }); });
    var other = {}; a.items.forEach(function (x) { var i = M[x.ref]; if (!i) { if (x.cur) { R.unmatched.push(x); other[x.bill] = r2((other[x.bill] || 0) + x.cur); } return; }
      byId[i.id].cur = r2(byId[i.id].cur + x.cur); if (x.cur && !near(num(x.rate), i.rate, 0.005)) R.rates.push({ label: x.ref, file: num(x.rate), bq: +i.rate }); });
    var all = {}; Object.keys(B).forEach(function (k) { all[k] = 1; }); Object.keys(S).forEach(function (k) { all[k] = 1; });
    Object.keys(all).sort(billSort).forEach(function (k) {
      var L = B[k] || [], s = S[k] || null, cur = r2(L.reduce(function (t, i) { return t + i.cur; }, 0)), un = other[k] || 0;
      var act = s ? (s.gross || 0) !== 0 || (s.wr || 0) !== 0 : cur !== 0 || un !== 0; if (!act && !cur && !un) return;
      var X = b.bills[k], ok = X && s && near(X.total.gross, s.gross, 0.02) && near(X.total.wr, s.wr, 0.02), al = ok ? align(X.rows || [], L) : null;
      var need = 1; L.forEach(function (i) { if (i.basis === 'Monthly' && i.rate > 0 && i.cur > 0) need = Math.max(need, Math.ceil(i.cur / i.rate - 0.0001)); }); if (al) need = Math.max(need, al.k);
      var mo = (opt.months && opt.months[k]) || (cov.length >= need && need > 1 ? cov.slice(cov.length - need) : null); if (!mo) { mo = []; for (var q = need - 1; q >= 0; q--) mo.push(addMonth(R.period || '2000-01', -q)); } mo = mo.slice().sort();
      var o = { bill: k, on: opt.bills ? opt.bills.indexOf(k) >= 0 : act, months: mo, need: need, items: 0, vacant: 0, gross: 0, work_rate: 0, want: s ? s.gross : null, want_rate: s ? s.wr : null, lad: s ? s.lad || 0 : 0, att: r2(cur + un), read: !!al, lost: al ? al.lost.length : 0, bq: L.length, rows: 0, notes: [] }, Q = [], fewer = 0;
      L.forEach(function (i) { var c = i.cur; if (c < -0.004) { R.negative.push({ label: i.label, amt: c, bill: k }); return; }
        var vac = al && al.inn[i.id] && c === 0 && (i.basis === 'Monthly' || i.basis === 'Quantity'); if (!c && !vac) return; o.items++; if (vac) o.vacant++;
        if (i.basis === 'Monthly') { var left = c, listed = (al && al.inn[i.id]) || 0, put = 0; if (listed && listed < mo.length) fewer++;
          mo.forEach(function (ym) { var v = Math.min(i.rate, left); left = r2(left - v); if (v <= 0.004 && put >= listed) return; put++; o.work_rate = r2(o.work_rate + i.rate); o.gross = r2(o.gross + v);
            Q.push({ item_id: i.id, label: i.label, period: ym, vacant: v <= 0.004, qty: '', amt: v <= 0.004 || near(v, i.rate, 0.004) ? '' : v, v: v }); }); if (left > 0.004) { R.over.push({ label: i.label, bill: k, amt: c, left: left, rate: i.rate }); o.short = r2((o.short || 0) + left); } return; }
        var ym = mo[mo.length - 1], n, calc; o.gross = r2(o.gross + c);
        if (vac) { o.work_rate = r2(o.work_rate + i.rate); Q.push({ item_id: i.id, label: i.label, period: ym, vacant: true, qty: '', amt: '', v: 0 }); return; }
        if (i.basis === 'Lump sum') { n = i.amount > 0 ? r4(c / i.amount) : 0; calc = r2(i.amount * n); }
        else if (i.basis === 'Instalment') { var iv = i.inst != null ? i.inst : r2(i.amount / (opt.term || 60)), w = Math.round(iv > 0 ? c / iv : 1);
          // whole instalments, the last one with the cents of the balance; else the part claimed, with its amount (v5.54.2: 50.00 of 200.00 is 0.25, not 1)
          n = !(iv > 0) ? 1 : w >= 1 && near(c, iv * w, Math.max(0.011, Math.min((opt.term || 60) * 0.005 + 0.01, iv * 0.05))) ? w : r4(c / iv); calc = n === w || !(iv > 0) ? r2(iv * n) : null; }
        else { n = i.rate > 0 ? r4(c / i.rate) : 0; calc = r2(i.rate * n); }
        o.work_rate = r2(o.work_rate + (i.basis === 'Quantity' ? qtyRate(i.rate, n, c, false) : c));
        Q.push({ item_id: i.id, label: i.label, period: ym, vacant: false, qty: n, amt: calc != null && near(calc, c, 0.004) ? '' : c, v: c }); });
      o.rows = Q.length; if (!Q.length) o.notes.push('no item to load: what the CRM has for this bill stays as it is');
      if (fewer) o.notes.push(fewer + (fewer === 1 ? ' item is' : ' items are') + ' listed for fewer months than the bill, and put on the first of them: check the month on the Lines tab');
      if (s && !near(o.att, s.gross, 0.02)) o.notes.push('AttachmentA has ' + money(o.att) + ', the Summary of Claim ' + money(s.gross));
      if (!s && b.summary) o.notes.push('not in the Summary of Claim');
      if (un) o.notes.push(money(un) + ' on rows not found in the FM BQ');
      if (o.short) o.notes.push(money(o.short) + ' does not fit in the months given: add the missing month');
      if (s && !near(o.work_rate, s.wr, 0.02) && near(o.gross, s.gross, 0.02)) o.notes.push('deductions of ' + money(r2(s.wr - o.work_rate)) + ' are not tied to an item: tick Vacant on the lines, or leave them as left out');
      o.bad = !!(un || o.short || (s && !near(o.gross, s.gross, 0.02))); R.bills.push(o); if (!o.on) return; R.gross = r2(R.gross + o.gross); R.lines = R.lines.concat(Q); });
    R.want = b.cover && b.cover.total != null ? b.cover.total : b.summary && b.summary.total ? b.summary.total.gross : null; R.lad = b.summary && b.summary.total ? b.summary.total.lad || 0 : 0;
    var onB = R.bills.filter(function (x) { return x.on; }).map(function (x) { return x.bill; }); ['over', 'negative', 'unmatched'].forEach(function (k) { R[k] = R[k].filter(function (x) { return onB.indexOf(x.bill) >= 0; }); });
    return R;
  }

  function money(x) { var n = r2(x), a = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '-' : '') + a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + a[1]; }

  /* 1234.05 -> "ONE THOUSAND TWO HUNDRED THIRTY-FOUR DOLLARS AND FIVE CENTS ONLY", as on the submitted cover letters */
  function words(x) {
    var a = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'], t = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
    var h = function (n) { var s = []; if (n >= 100) { s.push(a[Math.floor(n / 100)] + ' HUNDRED'); n %= 100; } if (n >= 20) s.push(t[Math.floor(n / 10)] + (n % 10 ? '-' + a[n % 10] : '')); else if (n) s.push(a[n]); return s.join(' '); };
    var v = Math.round(Math.abs(Number(x) || 0) * 100), d = Math.floor(v / 100), c = v % 100, s = [], n = d;
    [[1e9, 'BILLION'], [1e6, 'MILLION'], [1e3, 'THOUSAND']].forEach(function (p) { if (n >= p[0]) { s.push(h(Math.floor(n / p[0])) + ' ' + p[1]); n %= p[0]; } }); if (n) s.push(h(n));
    return (s.join(' ') || 'ZERO') + (d === 1 ? ' DOLLAR' : ' DOLLARS') + (c ? ' AND ' + h(c) + (c === 1 ? ' CENT' : ' CENTS') : '') + ' ONLY';
  }
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(d) { return (+d.slice(8, 10)) + ' ' + MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }
  function longMonth(m) { return MON[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }

  /* REF of AttachmentA so that the reader makes the same label again: the page (C7/3) when the label is page + building no. + letter, else the label itself (A1/1 A) */
  function refOf(i) { var l = str(i.label).replace(/ \(\d+\)$/, ''), p = str(i.page); return p && l === [p, str(i.bldg_no), str(i.letter)].filter(Boolean).join(' ') && !/[A-Z]$/.test(p.split('/').pop()) ? p : l; }

  /* v5.54.2: the LADs of a claim by where the Summary Bills show them: item = on the row of a claimed item; rest = a row of their own on the bill (a building that is not in this claim, or no building picked),
     so the Summary Bills add up to the LADs of the claim. Used by the workbook and by the print */
  function ladRows(c) {
    var on = {}, bill = {}, R = { item: {}, rest: {} }, at = {}; (c.lines || []).forEach(function (l) { bill[l.item_id] = l.bill; if (l.inc) on[l.item_id] = 1; });
    (c.lads || []).forEach(function (x) { var a = x.waived ? 0 : +x.amount || 0; if (!a) return; if (x.item_id && on[x.item_id]) { R.item[x.item_id] = r2((R.item[x.item_id] || 0) + a); return; }
      var b = (x.item_id && (x.item_bill || bill[x.item_id])) || 'C7', no = x.item_id ? str(x.item_bldg_no) : '', nm = !x.item_id ? 'LADs not tied to a building' : 'LADs of ' + (str(x.item_bldg) || str(x.item) || 'an item') + ' (not in this claim)', k = b + '|' + no + '|' + nm;
      if (!at[k]) { at[k] = { no: no, name: nm, tied: !!x.item_id, amt: 0 }; (R.rest[b] = R.rest[b] || []).push(at[k]); } at[k].amt = r2(at[k].amt + a); });
    Object.keys(R.rest).forEach(function (b) { R.rest[b].sort(function (x, y) { return x.tied === y.tied ? 0 : x.tied ? -1 : 1; }); }); return R;
  }

  /* D = {claim, att (crm_fmatt), names, project:{title, contract_no}, terms:{invoice_to, bank, signatory}, company, cover:{rows:[{bill,name,amt}], total, adj, net}, date:'YYYY-MM-DD'} */
  function toExcel(E, D) {
    var c = D.claim, wb = new E.Workbook(), bn = D.names || {}, FMT = '#,##0.00;-#,##0.00;"-"', thin = { style: 'thin', color: { argb: 'FF7F7F7F' } }, BR = { top: thin, left: thin, bottom: thin, right: thin }, co = str(D.company).toUpperCase(), pj = D.project || {}, tm = D.terms || {};
    var f = function (s, v) { return { formula: s, result: v }; }, grey = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } }, light = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    var sheet = function (name, land, widths, extra) { var ws = wb.addWorksheet(name, Object.assign({ pageSetup: { paperSize: 9, orientation: land ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } } }, extra || {}));
      widths.forEach(function (w, k) { ws.getColumn(k + 1).width = w; }); ws.headerFooter.oddFooter = '&L&8' + (co || 'CONTRACTOR').replace(/&/g, '&&') + ' - PROGRESS CLAIM NO. ' + c.claim_no + '&R&8Page &P of &N'; return ws; };
    var put = function (ws, a, v, o) { o = o || {}; var x = ws.getCell(a); x.value = v; x.font = { name: 'Arial', size: o.size || 9, bold: !!o.bold }; if (o.num) x.numFmt = o.num === true ? FMT : o.num; if (o.box) x.border = BR; if (o.fill) x.fill = o.fill; x.alignment = { vertical: o.mid ? 'middle' : 'top', horizontal: o.h, wrapText: o.wrap !== false }; return x; };
    var rev = c.rev ? ' (REV. ' + c.rev + ')' : '', cv = D.cover, L = {}, tot = {};
    // Cover Letter first in the file, filled last (it links to the Summary of Claim)
    var W1 = sheet('Cover Letter', false, [3, 3, 3, 14, 50, 14, 20, 3]), W2 = sheet('Summary of Claim', false, [13, 56, 15, 15, 16, 16, 16]);
    var heads = ['Total Work Rate\n(BND)', 'Total Deduction\n(BND)', 'Gross Amount Claim\n(BND)', 'LADs Imposed Amount\n(BND)', 'Work Done Amount\n(BND)'];
    var top = function (ws, t, first) { put(ws, 'A1', t, { bold: true, size: 12, wrap: false }); put(ws, 'A3', 'Project Title:', { wrap: false }); put(ws, 'B3', pj.title || '', { bold: true }); ws.mergeCells('B3:G3'); ws.getRow(3).height = 26; put(ws, 'A4', 'Contract No.:', { wrap: false }); put(ws, 'B4', pj.contract_no || '', { bold: true });
      put(ws, 'A5', 'Claim period:', { wrap: false }); put(ws, 'B5', longDate(c.period_from) + ' to ' + longDate(c.period_to) + also, { bold: true }); put(ws, 'A7', 'SUMMARY OF WORKS COMPLETED', { bold: true, wrap: false });
      [first, 'Description'].concat(heads).forEach(function (h, k) { put(ws, String.fromCharCode(65 + k) + '8', h, { bold: true, box: true, fill: grey, h: 'center', mid: true }); }); ws.getRow(8).height = 28; ws.pageSetup.printTitlesRow = '8:8'; };
    var ex = (c.periods || []).filter(function (p) { return p !== c.period; }), also = ex.length ? ' and ' + ex.map(longMonth).join(', ') : '';
    var sum = function (ws, r, no, d, v, o) { o = o || {}; put(ws, 'A' + r, no, { box: true, h: 'center', bold: o.bold, fill: o.fill }); put(ws, 'B' + r, d, { box: true, bold: o.bold, fill: o.fill }); ['C', 'D', 'E', 'F', 'G'].forEach(function (k) { put(ws, k + r, v ? v[k] : null, { box: true, num: true, bold: o.bold, fill: o.fill }); }); };
    // one Summary Bill per bill of the claim
    var lr = ladRows(c), ladI = lr.item;
    var use = {}; c.lines.forEach(function (l) { if (l.inc) (use[l.bill] = use[l.bill] || []).push(l); }); Object.keys(lr.rest).forEach(function (b) { use[b] = use[b] || []; });
    Object.keys(use).sort(billSort).forEach(function (b) {
      var ws = sheet('Summary Bill ' + b, false, [13, 56, 15, 15, 16, 16, 16]), r = 8, done = {}, T = { C: 0, D: 0, E: 0, F: 0, G: 0 }; top(ws, 'SUMMARY OF BILL ' + b + (bn[b] ? ' - ' + bn[b].toUpperCase() : ''), 'Item No.');
      var row = function (no, d, ls, la0) { var wr = 0, gr = 0, la = la0 || 0; ls.forEach(function (l) { wr += +l.work_rate; gr += +l.claim; if (!done[l.item_id]) { done[l.item_id] = 1; la += ladI[l.item_id] || 0; } }); wr = r2(wr); gr = r2(gr); la = r2(la); r++;
        sum(ws, r, no, d, { C: wr, D: f('C' + r + '-E' + r, r2(wr - gr)), E: gr, F: la, G: f('E' + r + '-F' + r, r2(gr - la)) }); T.C += wr; T.D += wr - gr; T.E += gr; T.F += la; T.G += gr - la; };
      var per = []; use[b].forEach(function (l) { if (per.indexOf(l.period) < 0) per.push(l.period); });
      per.sort().forEach(function (p) { if (per.length > 1 || (per[0] && per[0] !== c.period)) { r++; sum(ws, r, '', longMonth(p).toUpperCase(), null, { bold: true, fill: light }); }
        var G = [], gm = {}; use[b].forEach(function (l) { if (l.period !== p) return; var k = (l.bldg_no || '') + '|' + (l.bldg || ''); if (!gm[k]) { gm[k] = []; G.push(k); } gm[k].push(l); });
        G.forEach(function (k) { var I = gm[k], no = I[0].bldg_no || ''; if (!no && !I[0].bldg) I.forEach(function (l) { row(l.letter || '', l.description, [l]); });
          else if (I.length >= 10) row(no, I[0].bldg || '', I); else { r++; sum(ws, r, no, I[0].bldg || '', null, { bold: true }); I.forEach(function (l) { row(l.letter || '', l.description, [l]); }); } }); });
      (lr.rest[b] || []).forEach(function (x) { row(x.no, x.name, [], x.amt); });
      var z = r; r++; var V = {}; ['C', 'D', 'E', 'F', 'G'].forEach(function (k) { V[k] = f(z > 8 ? 'SUM(' + k + '9:' + k + z + ')' : '0', r2(T[k])); }); sum(ws, r, 'TOTAL', '', V, { bold: true, fill: grey }); L[b] = r; tot[b] = T; });
    // Summary of Claim: linked to the Summary Bills
    top(W2, 'SUMMARY OF PROGRESS CLAIM NO: ' + c.claim_no + rev, 'Bill No.'); var r = 8, bills = cv.rows.map(function (x) { return x.bill; }), at = {}, ZZ = { C: 0, D: 0, E: 0, F: 0, G: 0 }; Object.keys(use).forEach(function (b) { if (bills.indexOf(b) < 0) bills.push(b); }); bills.sort(billSort);
    bills.forEach(function (b) { r++; at[b] = r; var V = {}; ['C', 'D', 'E', 'F', 'G'].forEach(function (k) { V[k] = L[b] ? f("'Summary Bill " + b + "'!" + k + L[b], r2(tot[b][k])) : 0; ZZ[k] += L[b] ? tot[b][k] : 0; }); sum(W2, r, b, bn[b] || '', V); });
    var last = r; r++; var V2 = {}; ['C', 'D', 'E', 'F', 'G'].forEach(function (k) { V2[k] = f('SUM(' + k + '9:' + k + last + ')', r2(ZZ[k])); }); sum(W2, r, 'TOTAL', '', V2, { bold: true, fill: grey });
    // Cover Letter
    put(W1, 'D3', 'To:', { bold: true }); str(tm.invoice_to).split(/\n/).slice(0, 8).forEach(function (t, k) { put(W1, 'E' + (3 + k), t, { wrap: false }); }); put(W1, 'G3', 'INVOICE', { bold: true, size: 16, h: 'right', wrap: false }); put(W1, 'G4', 'Date: ' + longDate(D.date), { h: 'right', wrap: false });
    put(W1, 'D12', 'Project Title:', { wrap: false }); put(W1, 'E12', str(pj.title).toUpperCase(), { bold: true }); W1.mergeCells('E12:G12'); W1.getRow(12).height = 40; put(W1, 'D14', 'Contract No:', { wrap: false }); put(W1, 'E14', pj.contract_no || '', { bold: true });
    put(W1, 'C16', 'PROGRESS CLAIM NO. ' + c.claim_no + rev, { bold: true, size: 12, h: 'center', wrap: false }); W1.mergeCells('C16:H16');
    [['D', 'Bill No.'], ['E', 'Description'], ['F', ''], ['G', 'Work Done Amount\n(BND)']].forEach(function (h) { put(W1, h[0] + '18', h[1], { bold: true, box: true, fill: grey, h: 'center', mid: true }); }); W1.mergeCells('E18:F18'); W1.getRow(18).height = 28; r = 18;
    var line = function (b, d, v, o) { r++; o = o || {}; put(W1, 'D' + r, b, { box: true, h: 'center', bold: o.bold, fill: o.fill }); put(W1, 'E' + r, d, { box: true, bold: o.bold, fill: o.fill }); put(W1, 'F' + r, null, { box: true, fill: o.fill }); W1.mergeCells('E' + r + ':F' + r); put(W1, 'G' + r, v, { box: true, num: true, bold: o.bold, fill: o.fill }); };
    cv.rows.forEach(function (x) { line(x.bill, x.name || bn[x.bill] || '', at[x.bill] ? f("'Summary of Claim'!" + (cv.net ? 'G' : 'E') + at[x.bill], x.amt) : x.amt); }); if (cv.adj) line('', 'LADs as agreed by the client (adjustment)', cv.adj);
    var c1 = r; line(cv.net ? 'APPROVED AMOUNT' : 'TOTAL PAYABLE AMOUNT', '', f('SUM(G19:G' + c1 + ')', cv.total), { bold: true, fill: grey }); W1.unMergeCells('E' + r + ':F' + r); W1.mergeCells('D' + r + ':F' + r); W1.getCell('D' + r).alignment = { horizontal: 'left', vertical: 'top' }; var tr = r;
    var kv = function (k, v, o) { r += 2; put(W1, 'D' + r, k, { wrap: false }); put(W1, 'F' + r, v, Object.assign({ bold: true, wrap: false }, o || {})); };
    kv('Claim period:', longDate(c.period_from) + ' to ' + longDate(c.period_to) + also, { h: 'left' }); kv('Total amount this claim:', f('G' + tr, cv.total), { num: '"B$ "#,##0.00', h: 'left' });
    r += 2; put(W1, 'D' + r, 'Brunei Dollars:', { wrap: false }); put(W1, 'E' + r, words(cv.total), { bold: true }); W1.mergeCells('E' + r + ':G' + r); W1.getRow(r).height = 28;
    if (tm.bank) { r += 2; put(W1, 'D' + r, 'BANK DETAILS', { bold: true, wrap: false }); str(tm.bank).split(/\n/).forEach(function (t) { r++; put(W1, 'D' + r, t, { wrap: false }); }); }
    r += 2; put(W1, 'D' + r, 'for ' + co, { bold: true, wrap: false }); r += 4; put(W1, 'D' + r, '________________________________', { wrap: false }); str(tm.signatory).split(/\n|,\s*/).filter(Boolean).slice(0, 3).forEach(function (t) { r++; put(W1, 'D' + r, t, { wrap: false }); });
    W1.pageSetup.fitToHeight = 1;
    // AttachmentA: same columns as the submitted file (A item ... Q %, R remarks)
    var A = sheet('AttachmentA', true, [6, 16, 5, 30, 10, 6, 12, 10, 15, 12, 11, 11, 11, 14, 14, 14, 8, 26], { views: [{ state: 'frozen', ySplit: 8, topLeftCell: 'A9', zoomScale: 85 }] }), COL = 'ABCDEFGHIJKLMNOPQR'.split('');
    put(A, 'A1', 'ATTACHMENT A     -     PROGRESS CLAIM NO: ' + c.claim_no + rev, { bold: true, size: 12, wrap: false }); put(A, 'A2', 'CONTRACT NO.:', { wrap: false }); put(A, 'D2', pj.contract_no || '', { bold: true, wrap: false }); put(A, 'A3', 'PROJECT:', { wrap: false }); put(A, 'D3', str(pj.title).toUpperCase(), { bold: true, wrap: false }); put(A, 'A4', 'CLAIM PERIOD:', { wrap: false }); put(A, 'D4', longDate(c.period_from) + ' to ' + longDate(c.period_to) + also, { bold: true, wrap: false });
    var hd = [['', '', '', '', '', '', 'TENDER', '', '', 'WORK DONE', '', '', '', '', '', '', '', 'REMARKS'], ['ITEM', 'DESCRIPTION', '', '', 'REF', 'UNIT', 'RATE', 'QUANTITY', 'TENDERED AMOUNT ($)', 'RATE', 'QUANTITY (PREVIOUS)', 'QUANTITY', 'QUANTITY (TO DATE)', 'AMOUNT', '', '', '%', ''], ['', '', '', '', '', '', '', '', '', '', '', '', '', 'PREVIOUS (BND)', 'CURRENT (BND)', 'TO DATE (BND)', '', '']];
    hd.forEach(function (H, k) { COL.forEach(function (q, j) { put(A, q + (6 + k), H[j] || null, { bold: true, box: true, fill: grey, h: 'center', mid: true }); }); }); ['G6:I6', 'J6:Q6', 'B7:D7', 'N7:P7'].forEach(function (m) { A.mergeCells(m); }); A.mergeCells('B6:D6'); A.mergeCells('B8:D8'); A.getRow(7).height = 26; A.pageSetup.printTitlesRow = '6:8';
    var y = 8, note = {}; c.lines.forEach(function (l) { if (l.inc && l.note) note[l.item_id] = (note[l.item_id] ? note[l.item_id] + '; ' : '') + l.note; });
    var ar = function (v, o) { o = o || {}; y++; COL.forEach(function (q, j) { put(A, q + y, v[q] == null ? null : v[q], { box: true, bold: o.bold, fill: o.fill, h: 'AEFKLM'.indexOf(q) >= 0 ? 'center' : undefined, num: 'GIJNOP'.indexOf(q) >= 0 ? true : 'HKLM'.indexOf(q) >= 0 ? '#,##0.####' : q === 'Q' ? '0.0%' : null, wrap: true }); }); A.mergeCells('B' + y + ':D' + y); return y; };
    var SUMS = ['I', 'N', 'O', 'P'], pct = function (n, S) { return f('IF(I' + n + '=0,0,P' + n + '/I' + n + ')', S.I ? S.P / S.I : 0); };
    var cur = '', bg = null, pg = '', from = 0, PG = null, BL = null, coll = {}, order = [], N = { I: 0, N: 0, O: 0, P: 0 }, zero = function () { return { I: 0, N: 0, O: 0, P: 0, rows: [] }; };
    var endPage = function () { if (!PG) return; var v = { A: pg }, n = y + 1; SUMS.forEach(function (q) { v[q] = f('SUM(' + q + from + ':' + q + y + ')', r2(PG[q])); BL[q] += PG[q]; }); v.Q = pct(n, PG); ar(v, { bold: true, fill: light }); BL.rows.push(n); PG = null; };
    var endBill = function () { endPage(); if (!BL) return; var v = { A: '', B: 'COLLECTION ' + cur }, n = y + 1; SUMS.forEach(function (q) { v[q] = f(plus(q, BL.rows), r2(BL[q])); }); v.Q = pct(n, BL); ar(v, { bold: true, fill: grey }); coll[cur] = { at: n, s: BL }; BL = null; };
    D.att.items.forEach(function (i) {
      if (i.bill !== cur) { endBill(); cur = i.bill; order.push(cur); BL = zero(); bg = null; ar({ A: cur, B: (bn[cur] || 'BILL ' + cur).toUpperCase() }, { bold: true, fill: light }); }
      if (!PG || str(i.page) !== pg) { endPage(); pg = str(i.page) || cur; PG = zero(); from = y + 1; }
      var k = str(i.bldg_no) + '|' + str(i.bldg); if (k !== bg) { bg = k; if (k !== '|') ar({ A: str(i.bldg_no) || null, B: str(i.bldg) }, { bold: true }); }
      var n = y + 1, g = +i.rate || 0, h = num(i.qty), am = r2(i.amount), pv = r2(i.prev_amt), cu = r2(i.cur_amt), T = r2(pv + cu), pq = r4(i.prev_qty), cq = r4(i.cur_qty);
      ar({ A: str(i.letter) || null, B: i.description, E: refOf(i), F: i.unit || null, G: g || null, H: h, I: h != null && near(r2(g * h), am, 0.004) ? f('G' + n + '*H' + n, am) : am, J: g || null, K: pq || 0, L: cq || 0, M: f('K' + n + '+L' + n, r4(pq + cq)), N: pv, O: cu, P: f('N' + n + '+O' + n, T), Q: f('IF(I' + n + '=0,0,P' + n + '/I' + n + ')', am ? T / am : 0), R: note[i.item_id] || null });
      PG.I += am; PG.N += pv; PG.O += cu; PG.P += T; }); endBill();
    ar({}); ar({ A: '', B: 'SUMMARY OF PAYMENT CLAIM' }, { bold: true }); var s0 = y + 1; order.forEach(function (b) { var v = { A: b, B: (bn[b] || '').toUpperCase() || b }, o = coll[b], n = y + 1; SUMS.forEach(function (q) { v[q] = f(q + o.at, r2(o.s[q])); N[q] += o.s[q]; }); v.Q = pct(n, o.s); ar(v); });
    var t1 = y, vT = { A: '', B: 'TOTAL' }; SUMS.forEach(function (q) { vT[q] = f('SUM(' + q + s0 + ':' + q + t1 + ')', r2(N[q])); }); vT.Q = pct(y + 1, N); ar(vT, { bold: true, fill: grey });
    if ((D.att.history || []).length) { y += 2; put(A, 'A' + y, 'Past claims recorded as totals only are not in the PREVIOUS column: ' + D.att.history.map(function (x) { return 'No. ' + x.claim_no + ' B$ ' + money(x.gross); }).join(', ') + '.', { wrap: false }); }
    // the work requests with LADs, with the headings the import reads
    if ((c.lads || []).length) { var W = sheet('LAD Calculation', true, [18, 22, 12, 14, 22, 34, 18, 10, 13, 9, 13, 13, 9, 12, 12, 12]); put(W, 'A1', 'LAD CALCULATION - PROGRESS CLAIM NO. ' + c.claim_no + rev, { bold: true, size: 12, wrap: false }); put(W, 'A2', 'LAD ' + (+c.lad_pct) + '% of the CCM rate a day, divided by the days in the month the work request was submitted', { wrap: false });
      ['Work Request No', 'Location', 'Block', 'Room', 'Request Type', 'Description', 'BQ item', 'Priority Level', 'Date WR Submitted', 'Days Given', 'Last Day', 'Date of Work Completion', 'Days Late', 'CCM Rate', 'LAD a day', 'LAD (BND)'].forEach(function (h, k) { put(W, COL[k] + '4', h, { bold: true, box: true, fill: grey, h: 'center', mid: true }); }); W.pageSetup.printTitlesRow = '4:4'; var q = 4;
      c.lads.forEach(function (x) { q++; [x.wr_no, x.location, x.block, x.room, x.trade, x.description, x.item, x.priority, x.submitted_on, x.days_given, x.last_day, x.completed_on, x.days_late, +x.ccm_rate, +x.per_day, x.waived ? 0 : +x.amount].forEach(function (v, k) { put(W, COL[k] + q, v == null ? null : v, { box: true, num: k >= 13 ? true : null }); }); });
      put(W, 'A' + (q + 1), 'TOTAL', { bold: true }); put(W, 'P' + (q + 1), f('SUM(P5:P' + q + ')', r2(c.tot.lad)), { bold: true, box: true, num: true }); }
    return wb;
  }
  /* A15+A21+…, in groups when there are many pages */
  function plus(q, rows) { if (!rows.length) return '0'; var G = []; rows.forEach(function (n, i) { var k = Math.floor(i / 40); (G[k] = G[k] || []).push(q + n); }); return G.length === 1 ? G[0].join('+') : G.map(function (g) { return '(' + g.join('+') + ')'; }).join('+'); }

  var api = { align: align, qtyRate: qtyRate, plan: plan, words: words, longDate: longDate, refOf: refOf, ladRows: ladRows, toExcel: toExcel, money: money };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FmBook = api;
})(this);
