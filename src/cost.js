/*
 * QS CRM v4.5.1 — Cost budget, actual cost & final account: reads the cost budget from the ARZA tender workbook (Rate Analysis +
 * Prelims sheets: net cost per BQ item by cost head), matches workbook item labels to the contract BQ item IDs, reads cost-line imports,
 * builds the budget vs earned vs actual report and the final account statement. Pure functions: data in, figures out. Works in the
 * browser (global Cost) and in Node (module.exports). The database keeps the records; the statement figures are mirrored by crm_fa.
 */
(function (root) {
  'use strict';

  var HEADS = ['Labour', 'Material', 'Plant', 'Subcontract', 'Allowance', 'Preliminaries', 'Provisional sum', 'Unsplit', 'Other'];
  var LINE_HEADS = ['Labour', 'Material', 'Plant', 'Subcontract', 'Preliminaries', 'Other'];   // heads for typed / imported cost lines

  function num(v) { if (v === '' || v == null) return null; if (typeof v === 'number') return isFinite(v) ? v : null; var n = Number(String(v).replace(/[,\s]/g, '').replace(/^B\$/i, '')); return isFinite(n) ? n : null; }
  function r2(x) { return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function txt(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* cost type of a Rate Analysis line -> budget head */
  function headOf(t) {
    var s = txt(t).toLowerCase();
    if (/^lab/.test(s)) return 'Labour';
    if (/^mat|suppl/.test(s)) return 'Material';
    if (/^plant|equip/.test(s)) return 'Plant';
    if (/sub-?con|quot|fee/.test(s)) return 'Subcontract';
    if (/^allow/.test(s)) return 'Allowance';
    return s ? 'Other' : '';
  }
  function provisional(i) { return i.provisional === 'Y' || /^(PS|PC|Prov)$/i.test(i.unit || ''); }

  /* workbook item label ("B3.2 A", "3.1.1", "2.1 A", "1.A") -> contract BQ item_id, or null */
  function matcher(items) {
    var ids = {}, byItem = {}, list = [];
    (items || []).forEach(function (i) { if (!i.item_id) return; ids[i.item_id.toUpperCase()] = i.item_id; list.push(i);
      var k = txt(i.item).toUpperCase(); if (k) (byItem[k] = byItem[k] || []).push(i.item_id); });
    return function (label) {
      var L = txt(label).toUpperCase().replace(/[()]/g, ''); if (!L) return null;
      var d = L.replace(/\s+/g, '.').replace(/\.+/g, '.');
      if (ids[d]) return ids[d];
      if (byItem[L] && byItem[L].length === 1) return byItem[L][0];   // JKR numbered items: the item no. ("4.4.2" = B4.4.4.2, not B4.4.2)
      if (ids['B' + d]) return ids['B' + d];
      var m = L.match(/^B?(\d+)[.\s]+([A-Z]{1,2})$/);   // "1.A" = bill 1, item A (before the suffix rule: B2.2.1.A also ends in .1.A)
      if (m) {
        var c = list.filter(function (i) { return String(i.bill || '').toUpperCase() === 'B' + parseInt(m[1], 10) && txt(i.item).toUpperCase() === m[2]; });
        return c.length === 1 ? c[0].item_id : null;   // "1.A" with no such item: not a match (B2.1.A also ends in .1.A)
      }
      var end = list.filter(function (i) { return i.item_id.toUpperCase().slice(-(d.length + 1)) === '.' + d; });
      if (end.length === 1) return end[0].item_id;
      return null;
    };
  }

  function findRow(aoa, test) { for (var r = 0; r < Math.min(aoa.length, 60); r++) { if (aoa[r] && test(aoa[r])) return r; } return -1; }
  function col(row, re) { for (var c = 0; c < row.length; c++) { if (re.test(txt(row[c]))) return c; } return -1; }
  var SKIP = /^(direct cost|supplier|add |all-in|net cost|sub-?total|total)/i;

  /* Rate Analysis: item rows (label + description), resource rows (code, type, resource, ..., net amount for the BQ qty, cost type).
     An item priced from a supplier / sub-contract quotation uses the quote line instead of its resource lines. */
  function readRA(aoa, match) {
    var h = findRow(aoa, function (r) { return col(r, /^cost type$/i) >= 0 && col(r, /^net amount/i) >= 0; });
    if (h < 0) return null;
    var H = aoa[h], cN = col(H, /^net amount/i), cT = col(H, /^cost type$/i), cR = col(H, /^resource$/i), cU = col(H, /^unit$/i), cQ = col(H, /^resource qty/i);
    var out = [], cur = null, quote = {}, lines = {};
    aoa.slice(h + 1).forEach(function (r) {
      if (!r) return;
      var a = txt(r[0]), net = num(r[cN]), ty = txt(r[cT]);
      if (a && txt(r[1]) && net == null && !ty && !SKIP.test(a)) { cur = { label: a, item_id: match(a), description: txt(r[1]) }; lines[a] = []; return; }
      if (!cur || !ty || net == null) return;
      if (/^supplier/i.test(a)) { if (net) quote[cur.label] = { item: cur, net: net }; return; }
      if (!net) return;
      lines[cur.label].push({ label: cur.label, item_id: cur.item_id, head: headOf(ty), code: a, description: txt(r[cR >= 0 ? cR : 2]), unit: txt(r[cU]), qty: cQ >= 0 ? num(r[cQ]) : null, amount: r2(net) });
    });
    Object.keys(lines).forEach(function (k) {
      if (quote[k]) { var q = quote[k]; out.push({ label: k, item_id: q.item.item_id, head: 'Subcontract', code: '', description: 'Supplier / sub-contract quotation', unit: '', qty: null, amount: r2(q.net) }); }
      else out.push.apply(out, lines[k]);
    });
    return out;
  }
  /* Prelims: item rows (label + description), resource rows (description, qty, unit, rate, amount, basis, res. code); "Net cost" / "ALL-IN" skipped */
  function readPR(aoa, match) {
    var h = findRow(aoa, function (r) { return /^item$/i.test(txt(r[0])) && col(r, /^amount/i) >= 0; });
    if (h < 0) return null;
    var H = aoa[h], cA = col(H, /^amount/i), cQ = col(H, /^qty$/i), cU = col(H, /^unit$/i), cC = col(H, /^res\.? ?code$/i), cD = col(H, /^description$/i);
    var out = [], cur = null;
    aoa.slice(h + 1).forEach(function (r) {
      if (!r) return;
      var a = txt(r[0]), d = txt(r[cD >= 0 ? cD : 1]), amt = num(r[cA]);
      if (a && d && amt == null) { cur = { label: a, item_id: match(a) }; return; }
      if (!cur || amt == null || !amt || SKIP.test(d)) return;
      out.push({ label: cur.label, item_id: cur.item_id, head: 'Preliminaries', code: cC >= 0 ? txt(r[cC]) : '', description: d, unit: txt(r[cU]), qty: cQ >= 0 ? num(r[cQ]) : null, amount: r2(amt) });
    });
    return out;
  }

  /* the cost budget from a workbook. sheets = {name: aoa}; items = contract BQ (item_id, bill, item, description, unit, qty, amount, provisional).
     Lines matched to an item keep its id; contract items without lines: provisional sums at face value, the rest at amount / (1 + mark-up)
     where mark-up = the workbook's own (contract amount of the covered items / their net cost - 1), else opts.ohp_pct. */
  function readBudget(sheets, items, opts) {
    opts = opts || {};
    var names = Object.keys(sheets || {}), pick = function (re) { var n = names.filter(function (x) { return re.test(x); })[0]; return n ? sheets[n] : null; };
    var ra = pick(/^rate\s*analysis$/i), pr = pick(/^prelim/i), match = matcher(items), res = { lines: [], errors: [], warnings: [], unmatched: [] };
    if (!ra && !pr) { res.errors.push('No "Rate Analysis" or "Prelims" sheet - is this the ARZA priced-BQ workbook?'); return res; }
    var L = [].concat(ra ? readRA(ra, match) || [] : [], pr ? readPR(pr, match) || [] : []);
    if (!L.length) { res.errors.push('No priced resource lines found in Rate Analysis / Prelims'); return res; }
    var I = {}, cov = {}, um = {};
    (items || []).forEach(function (i) { I[i.item_id] = i; });
    L.forEach(function (l) { if (l.item_id && I[l.item_id]) cov[l.item_id] = (cov[l.item_id] || 0) + l.amount; else { l.item_id = null; um[l.label] = 1; } });
    res.unmatched = Object.keys(um);
    var cAmt = 0, cNet = 0;
    Object.keys(cov).forEach(function (k) { if (!provisional(I[k])) { cAmt += num(I[k].amount) || 0; cNet += cov[k]; } });
    var mk = cNet > 0 && cAmt > 0 ? r3((cAmt / cNet - 1) * 100) : num(opts.ohp_pct);
    res.markup = mk;
    var fill = [];
    (items || []).forEach(function (i) {
      var a = num(i.amount); if (!a || cov[i.item_id]) return;
      if (provisional(i)) fill.push({ label: i.item_id, item_id: i.item_id, head: 'Provisional sum', code: '', description: txt(i.description).slice(0, 200), unit: i.unit || '', qty: null, amount: r2(a) });
      else if (mk != null) fill.push({ label: i.item_id, item_id: i.item_id, head: 'Unsplit', code: '', description: txt(i.description).slice(0, 200), unit: i.unit || '', qty: null, amount: r2(a / (1 + mk / 100)) });
      else res.warnings.push(i.item_id + ': not in the workbook build-up and no mark-up to work out its net cost');
    });
    res.lines = L.concat(fill);
    if (res.unmatched.length) res.warnings.push(res.unmatched.length + ' workbook item' + (res.unmatched.length === 1 ? '' : 's') + ' not found in the contract BQ (kept, without an item): ' + res.unmatched.slice(0, 8).join(', ') + (res.unmatched.length > 8 ? ' …' : ''));
    if (fill.some(function (f) { return f.head === 'Unsplit'; })) res.warnings.push(fill.filter(function (f) { return f.head === 'Unsplit'; }).length + ' contract items not in the build-up: net cost = amount ÷ (1 + ' + mk + '%)');
    res.covered = Object.keys(cov).length;
    res.totals = totals(res.lines);
    return res;
  }
  /* budget from the contract BQ and one OHP % (projects without a workbook) - same rule as crm_costbudget 'ohp' */
  function ohpBudget(items, pct) {
    var p = num(pct) || 0;
    return (items || []).filter(function (i) { return num(i.amount); }).map(function (i) {
      return { label: i.item_id, item_id: i.item_id, head: provisional(i) ? 'Provisional sum' : 'Unsplit', code: '', description: txt(i.description).slice(0, 200), unit: i.unit || '', qty: null,
        amount: provisional(i) ? r2(num(i.amount)) : r2(num(i.amount) / (1 + p / 100)) };
    });
  }
  function totals(lines) {
    var t = { total: 0, heads: {} };
    (lines || []).forEach(function (l) { t.total += num(l.amount) || 0; t.heads[l.head] = r2((t.heads[l.head] || 0) + (num(l.amount) || 0)); });
    t.total = r2(t.total); return t;
  }

  /* ----- cost-line import (accounts ledger / typed sheet) ----- */
  var LINE_COLS = [['date', /^(date|doc\.? ?date|invoice date|posting date)$/i], ['head', /^(cost head|head|category|type)$/i], ['supplier', /^(supplier|vendor|subcon(tractor)?|payee|name)$/i],
    ['ref', /^(ref|reference|invoice( no\.?)?|doc(ument)? no\.?|voucher( no\.?)?)$/i], ['description', /^(description|details|particulars|narration)$/i], ['item_id', /^(bq item|item|bq ref)$/i],
    ['amount', /^(amount|amount \(b\$\)|net amount|value|cost|debit)$/i]];
  function isoDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { var d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    var s = txt(v), m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/); if (m) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    return null;
  }
  function lineHead(v) { var s = txt(v).toLowerCase(); if (!s) return 'Other';
    for (var i = 0; i < LINE_HEADS.length; i++) if (s.indexOf(LINE_HEADS[i].toLowerCase().slice(0, 4)) === 0) return LINE_HEADS[i];
    if (/sub|contract/.test(s)) return 'Subcontract'; if (/hire|equip|machin|transport|lorry/.test(s)) return 'Plant'; if (/wage|salar|labou?r/.test(s)) return 'Labour'; if (/mater|supply/.test(s)) return 'Material';
    return 'Other'; }
  function readLines(aoa) {
    var h = findRow(aoa || [], function (r) { return col(r, LINE_COLS[0][1]) >= 0 && col(r, LINE_COLS[6][1]) >= 0; });
    if (h < 0) return { rows: [], errors: ['No header row with Date and Amount found (use the template)'] };
    var C = {}; LINE_COLS.forEach(function (k) { C[k[0]] = col(aoa[h], k[1]); });
    var rows = [], errors = [];
    aoa.slice(h + 1).forEach(function (r, i) {
      if (!r || !r.some(function (x) { return txt(x) !== ''; })) return;
      var g = function (k) { return C[k] >= 0 ? r[C[k]] : null; }, n = h + i + 2, d = isoDate(g('date')), a = num(g('amount')), desc = txt(g('description')) || txt(g('supplier'));
      if (/^total/i.test(txt(r[0])) || /^total/i.test(desc)) return;
      if (!d) { errors.push('Row ' + n + ': date missing or not a date'); return; }
      if (a == null || a === 0) { errors.push('Row ' + n + ': amount missing or zero'); return; }
      if (!desc) { errors.push('Row ' + n + ': give a description or supplier'); return; }
      rows.push({ date: d, head: lineHead(g('head')), supplier: txt(g('supplier')), ref: txt(g('ref')), description: desc, item_id: txt(g('item_id')), amount: r2(a), row: n });
    });
    return { rows: rows, errors: errors };
  }
  function template() {
    return [['Cost lines — template (one row per invoice / voucher; negative amount = credit)'], [],
      ['Date', 'Cost head', 'Supplier', 'Ref', 'Description', 'BQ item', 'Amount (B$)'],
      ['2026-12-01', 'Subcontract', 'SAMPLE Subcon Sdn Bhd', 'INV-001', 'SAMPLE - waterproofing, progress 1', '', 1000],
      ['2026-12-02', 'Plant', 'SAMPLE Hire', 'DO-12', 'SAMPLE - excavator hire 2 days', '', 500]];
  }

  /* ----- report: budget vs earned vs actual ----- */
  /* d = { items (contract BQ: item_id, bill, amount), budget (lines), pct {item_id: % done in the latest valuation}, work_done (B$ of contract BQ valued),
     actual: [{head, amount, month, item_id?}], committed: {head: B$}, contract_sum, vo_value, vo_earned, gross } */
  function report(d) {
    var I = {}, ctot = 0; (d.items || []).forEach(function (i) { I[i.item_id] = i; ctot += num(i.amount) || 0; });
    var overall = ctot > 0 ? Math.min((num(d.work_done) || 0) / ctot, 1) : 0, H = {}, B = {}, M = {};
    var row = function (o, k) { return o[k] || (o[k] = { key: k, budget: 0, earned: 0, actual: 0, committed: 0 }); };
    (d.budget || []).forEach(function (l) {
      var a = num(l.amount) || 0, p = l.item_id && d.pct && d.pct[l.item_id] != null ? num(d.pct[l.item_id]) / 100 : (l.item_id ? 0 : overall), e = a * p;
      var h = row(H, l.head); h.budget += a; h.earned += e;
      var bl = l.item_id && I[l.item_id] ? (I[l.item_id].bill || '(no bill)') : '(not in the BQ)', b = row(B, bl); b.budget += a; b.earned += e;
    });
    (d.actual || []).forEach(function (x) {
      var a = num(x.amount) || 0, h = row(H, x.head || 'Other'); h.actual += a;
      if (x.item_id && I[x.item_id]) row(B, I[x.item_id].bill || '(no bill)').actual += a; else row(B, '(not linked to an item)').actual += a;
      if (x.month) { var m = M[x.month] || (M[x.month] = { month: x.month, actual: 0, heads: {} }); m.actual += a; m.heads[x.head] = (m.heads[x.head] || 0) + a; }
    });
    Object.keys(d.committed || {}).forEach(function (k) { row(H, k).committed += num(d.committed[k]) || 0; });
    var fin = function (o) { return Object.keys(o).map(function (k) { var x = o[k]; ['budget', 'earned', 'actual', 'committed'].forEach(function (f) { x[f] = r2(x[f]); });
      x.variance = r2(x.earned - x.actual); x.cpi = x.actual > 0 ? r3(x.earned / x.actual) : null; x.forecast = r2(x.actual + Math.max(x.budget - x.earned, 0)); return x; }); };
    var heads = fin(H).sort(function (a, b) { return HEADS.indexOf(a.key) - HEADS.indexOf(b.key); }), bills = fin(B);
    var T = { budget: 0, earned: 0, actual: 0, committed: 0, forecast: 0 };
    heads.forEach(function (x) { ['budget', 'earned', 'actual', 'committed', 'forecast'].forEach(function (f) { T[f] += x[f]; }); });
    Object.keys(T).forEach(function (k) { T[k] = r2(T[k]); });
    T.variance = r2(T.earned - T.actual); T.cpi = T.actual > 0 ? r3(T.earned / T.actual) : null; T.overall = r3(overall * 100);
    T.contract = r2(ctot); T.tender_margin = r2(ctot - T.budget);
    T.revenue = r2((num(d.contract_sum) || ctot) + (num(d.vo_value) || 0));
    T.forecast_margin = r2(T.revenue - T.forecast - (num(d.vo_cost_to_come) || 0));
    T.value_done = r2(num(d.gross) || 0); T.margin_to_date = r2(T.value_done - T.actual);
    var months = Object.keys(M).sort().map(function (k) { var x = M[k]; x.actual = r2(x.actual); return x; }), cum = 0;
    months.forEach(function (x) { cum += x.actual; x.cumulative = r2(cum); });
    return { heads: heads, bills: bills, months: months, totals: T };
  }
  /* flags for the bell / screen: overrun when earned > 0 and CPI < 0.9, or actual above the whole budget */
  function flags(T) {
    var f = [];
    if (T.cpi != null && T.earned > 0 && T.cpi < 0.9) f.push('Cost overrun: B$' + (T.actual - T.earned).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' above the budget of the work done (CPI ' + T.cpi.toFixed(2) + ')');
    if (T.budget > 0 && T.actual > T.budget) f.push('Actual cost is above the whole budget');
    return f;
  }

  /* ----- final account ----- */
  /* remeasured quantity per contract item from a measure set: {item_id: qty} for items measured in it */
  function remeasure(rows) { var o = {}; (rows || []).forEach(function (r) { if (r.item_id && num(r.qty) != null) o[r.item_id] = r3((o[r.item_id] || 0) + num(r.qty)); }); return o; }
  /* the JKR-style statement. f = {contract_sum, items, lines:[{kind PS|Remeasure|Other, item_id, final_amount, final_qty, amount}], vo_value, lad, certified, paid, held}
     - mirrors crm_fa */
  function statement(f) {
    var I = {}; (f.items || []).forEach(function (i) { I[i.item_id] = i; });
    var ps = 0, psExp = 0, rem = 0, oth = 0, missing = [];
    (f.items || []).forEach(function (i) { if (provisional(i) && num(i.amount)) ps += num(i.amount); });
    var L = f.lines || [], psL = {};
    L.forEach(function (l) {
      if (l.kind === 'PS') { psExp += num(l.final_amount) || 0; psL[l.item_id] = 1; }
      else if (l.kind === 'Remeasure') { var i = I[l.item_id]; if (i && num(l.final_qty) != null) rem += r2((num(l.final_qty) - (num(i.qty) || 0)) * (num(i.rate) || 0)); }
      else oth += num(l.amount) || 0;
    });
    (f.items || []).forEach(function (i) { if (provisional(i) && num(i.amount) && !psL[i.item_id]) missing.push(i.item_id); });
    var A = r2(num(f.contract_sum) || 0), G = r2(A - ps + psExp + rem + (num(f.vo_value) || 0) + oth), lad = r2(num(f.lad) || 0), cert = r2(num(f.certified) || 0);
    return { contract_sum: A, ps: r2(ps), ps_expended: r2(psExp), remeasure: r2(rem), vos: r2(num(f.vo_value) || 0), other: r2(oth), final_sum: G, lad: lad,
      net_final: r2(G - lad), certified: cert, balance: r2(G - lad - cert), paid: r2(num(f.paid) || 0), unpaid: r2(G - lad - (num(f.paid) || 0)), ps_missing: missing };
  }
  function statementRows(s) {
    return [['A', 'Contract sum', s.contract_sum], ['B', 'Less provisional & prime cost sums', s.ps ? -s.ps : 0], ['C', 'Add provisional & prime cost sums expended', s.ps_expended],
      ['D', 'Add / (less) remeasurement of quantities', s.remeasure], ['E', 'Add / (less) approved variations', s.vos], ['F', 'Add / (less) other adjustments', s.other],
      ['G', 'Final contract sum (A − B + C + D + E + F)', s.final_sum, 'sub'], ['H', 'Less liquidated damages', s.lad ? -s.lad : 0], ['I', 'Net final account (G − H)', s.net_final, 'sub'],
      ['J', 'Less amounts certified to date', s.certified ? -s.certified : 0], ['K', 'Balance due on the final certificate (I − J)', s.balance, 'total']];
  }

  var api = { HEADS: HEADS, LINE_HEADS: LINE_HEADS, num: num, headOf: headOf, provisional: provisional, matcher: matcher, readBudget: readBudget, ohpBudget: ohpBudget, totals: totals,
    readLines: readLines, isoDate: isoDate, lineHead: lineHead, template: template, report: report, flags: flags, remeasure: remeasure, statement: statement, statementRows: statementRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cost = api;
})(this);
