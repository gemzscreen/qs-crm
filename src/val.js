/*
 * QS CRM v4.5.0 — Variations, interim valuations & collections: valuation sums, retention, suggestions from site measurements and the
 * programme, bill summaries, aging of certified amounts. Pure functions: data in, figures out. Works in the browser (global Val) and in
 * Node (module.exports). The database (crm_val_calc) is the record: preview() only mirrors it so the screen can show the effect of a
 * change before it is saved.
 */
(function (root) {
  'use strict';

  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function r2(x) { return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function days(a, b) { return Math.round((Date.parse(String(b).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(a).slice(0, 10) + 'T00:00:00Z')) / 864e5); }

  var VO_STATUS = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Withdrawn'];
  var VO_SOURCES = ['Site instruction', 'Client instruction', 'Not in the BQ', 'Design change', 'Other'];
  var VO_BASIS = ['BQ rate', 'Pro-rata', 'Star rate', 'Daywork', 'Quotation', 'Omission'];
  var VAL_STATUS = ['Draft', 'Submitted', 'Certified', 'Part paid', 'Paid'];

  /* value of a line: contract amount x % done (2 decimals) */
  function lineValue(amount, pct) { return r2((num(amount) || 0) * (num(pct) || 0) / 100); }
  /* % from the quantity done (3 decimals, capped at 100) - same as crm_valact */
  function pctFromQty(done, qty) { var d = num(done), q = num(qty); if (d == null || !q || q <= 0) return null; return Math.min(r3(d / q * 100), 100); }
  /* VO value: the lump sum, else the sum of the priced lines (null when nothing is priced) */
  function voValue(lines, lump) {
    if (num(lump) != null) return r2(num(lump));
    var any = false, s = 0;
    (lines || []).forEach(function (l) { var r = num(l.rate); if (r == null) return; any = true; s += r2((num(l.qty) == null ? 1 : num(l.qty)) * r); });
    return any ? r2(s) : null;
  }
  /* retention on a gross value: % capped at limit % of the contract sum (never negative) */
  function retention(gross, pct, limitPct, contractSum) {
    var r = Math.max(r2((num(gross) || 0) * (num(pct) || 0) / 100), 0);
    if (num(limitPct) != null && num(contractSum) != null) r = Math.min(r, r2(num(contractSum) * num(limitPct) / 100));
    return r;
  }
  /* BQ item list of a programme activity ("B2.1.A, B2.1.B; B2.2.A") */
  function parseList(s) { return String(s || '').split(/[\s,;]+/).map(function (x) { return x.trim(); }).filter(Boolean); }

  /* suggestions per BQ item: site = measured qty (set "Site") as % of the contract qty; prog = mean % of the activities listing the item */
  function suggest(items, site, acts) {
    var by = {}, out = {};
    (acts || []).forEach(function (a) { parseList(a.bq_items).forEach(function (id) { (by[id] = by[id] || []).push(num(a.pct) || 0); }); });
    (items || []).forEach(function (i) {
      var o = {}, m = site ? num(site[i.item_id]) : null, q = num(i.qty);
      if (m != null && q && q > 0) o.site = Math.max(0, Math.min(r3(m / q * 100), 100));
      if (m != null) o.site_qty = m;
      if (by[i.item_id]) o.prog = r3(by[i.item_id].reduce(function (a, b) { return a + b; }, 0) / by[i.item_id].length);
      if (o.site != null || o.prog != null) out[i.item_id] = o;
    });
    return out;
  }

  /* key of a valuation line: BQ:<item> | VO:<id> | MOS:<id> */
  function key(l) { return l.kind === 'BQ' ? 'BQ:' + l.item_id : l.kind === 'VO' ? 'VO:' + l.vo_id : 'MOS:' + l.id; }
  function index(lines) { var o = {}; (lines || []).forEach(function (l) { o[key(l)] = l; }); return o; }

  /* the draft's figures before saving: v = valuation (retention_set, retention, released, lad, other, previous), lines with value,
     p = project {retention_pct, retention_limit_pct, contract_sum} - mirrors crm_val_calc */
  function preview(v, lines, p) {
    var t = { work: 0, vos: 0, mos: 0 };
    (lines || []).forEach(function (l) {
      var x = l.kind === 'MOS' ? (num(l.value) || 0) : lineValue(l.amount, l.pct);
      if (l.kind === 'BQ') t.work += x; else if (l.kind === 'VO') t.vos += x; else t.mos += x;
    });
    t.work = r2(t.work); t.vos = r2(t.vos); t.mos = r2(t.mos); t.gross = r2(t.work + t.vos + t.mos);
    p = p || {};
    t.retention = v && v.retention_set ? num(v.retention) || 0 : retention(t.gross, p.retention_pct, p.retention_limit_pct, p.contract_sum);
    t.released = Math.min(num(v && v.released) || 0, t.retention);
    t.lad = num(v && v.lad) || 0; t.other = num(v && v.other) || 0;
    t.held = r2(t.retention - t.released);
    t.net = r2(t.gross - t.held - t.lad - t.other);
    t.previous = num(v && v.previous) || 0;
    t.amount = r2(t.net - t.previous);
    return t;
  }

  /* bill summary: contract amount, value to date and % per bill (BQ lines only), in the order of the contract BQ */
  function bills(items, lines) {
    var order = [], o = {}, L = index(lines);
    (items || []).forEach(function (i) {
      var b = i.bill || '(no bill)';
      if (!o[b]) { o[b] = { bill: b, contract: 0, done: 0, items: 0, valued: 0 }; order.push(b); }
      var l = L['BQ:' + i.item_id];
      o[b].contract += num(i.amount) || 0; o[b].items++;
      if (l) { o[b].done += lineValue(i.amount, l.pct); o[b].valued++; }
    });
    return order.map(function (b) { var x = o[b]; x.contract = r2(x.contract); x.done = r2(x.done); x.pct = x.contract ? r3(x.done / x.contract * 100) : 0; return x; });
  }

  /* change of % per line since the previous valuation (negative = gone back: needs a reason on the claim) */
  function movement(lines, prev) {
    var P = index(prev), out = {};
    (lines || []).forEach(function (l) { var k = key(l), b = P[k]; out[k] = { pct: num(l.pct), prev: b ? num(b.pct) : 0, change: r3((num(l.pct) || 0) - (b ? num(b.pct) || 0 : 0)) }; });
    (prev || []).forEach(function (b) { var k = key(b); if (!out[k] && b.kind !== 'MOS') out[k] = { pct: 0, prev: num(b.pct), change: -(num(b.pct) || 0) }; });
    return out;
  }

  /* collections across the valuations of a project */
  function collections(vals, today) {
    var s = { claimed: 0, certified: 0, paid: 0, outstanding: 0, held: 0, last: null, aging: { a30: 0, a60: 0, a90: 0, over: 0 }, waiting: 0 };
    (vals || []).forEach(function (v) {
      if (v.status === 'Draft') return;
      s.claimed += num(v.amount) || 0;
      s.last = v;
      if (v.status === 'Submitted') { s.waiting += num(v.amount) || 0; return; }
      var c = num(v.certified) != null ? num(v.certified) : num(v.amount) || 0, paid = num(v.paid) || 0, out = r2(c - paid);
      s.certified += c; s.paid += paid;
      if (out > 0.004) {
        s.outstanding += out;
        var d = days(v.cert_date || v.submitted_on, today);
        if (d <= 30) s.aging.a30 += out; else if (d <= 60) s.aging.a60 += out; else if (d <= 90) s.aging.a90 += out; else s.aging.over += out;
      }
    });
    if (s.last) s.held = r2((num(s.last.retention) || 0) - (num(s.last.released) || 0));
    ['claimed', 'certified', 'paid', 'outstanding', 'waiting'].forEach(function (k) { s[k] = r2(s[k]); });
    Object.keys(s.aging).forEach(function (k) { s.aging[k] = r2(s.aging[k]); });
    return s;
  }

  /* VO register totals: count and value by status (approved value for approved VOs, else the claimed value) */
  function voTotals(vos) {
    var o = {};
    VO_STATUS.forEach(function (s) { o[s] = { n: 0, value: 0 }; });
    (vos || []).forEach(function (v) {
      var x = o[v.status] || (o[v.status] = { n: 0, value: 0 }), val = v.status === 'Approved' ? num(v.approved_value) : num(v.claimed);
      x.n++; x.value = r2(x.value + (val || 0));
    });
    return o;
  }

  /* summary rows of a valuation (the printed certificate request, JKR style); v = saved valuation row */
  function summary(v) {
    var g = function (k) { return num(v[k]) || 0; }, m = function (k) { var x = g(k); return x ? -x : 0; };
    return [
      ['A', 'Value of work done (contract BQ)', g('work')],
      ['B', 'Variations (approved)', g('vos')],
      ['C', 'Materials on site', g('mos')],
      ['D', 'Gross value of work done (A + B + C)', g('gross'), 'sub'],
      ['E', 'Less retention', m('retention')],
      ['F', 'Add retention released', g('released')],
      ['G', 'Less liquidated damages', m('lad')],
      ['H', 'Less other deductions' + (v.other_note ? ' (' + v.other_note + ')' : ''), m('other')],
      ['I', 'Net value (D − E + F − G − H)', g('net'), 'sub'],
      ['J', 'Less previous valuations (certified)', m('previous')],
      ['K', 'Amount of this valuation (I − J)', g('amount'), 'total']
    ];
  }

  var api = { VO_STATUS: VO_STATUS, VO_SOURCES: VO_SOURCES, VO_BASIS: VO_BASIS, VAL_STATUS: VAL_STATUS, num: num, lineValue: lineValue, pctFromQty: pctFromQty,
    voValue: voValue, retention: retention, parseList: parseList, suggest: suggest, key: key, index: index, preview: preview, bills: bills, movement: movement,
    collections: collections, voTotals: voTotals, summary: summary, days: days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Val = api;
})(this);
