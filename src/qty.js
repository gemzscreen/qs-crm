/*
 * QS CRM v4.4.0 — Quantities & manpower: measurement maths, measure sets, manpower day sheets, monthly man-days and cost vs the schedule.
 * Pure functions: data in, figures out. Works in the browser (global Qty) and in Node (module.exports).
 * Costs are never worked out here: the database prices each manpower row with the labour rate in force on its day (crm_mp_cost) and
 * sends the cost only to roles with project amounts; this module only adds them up.
 */
(function (root) {
  'use strict';

  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dt(s) { return new Date(String(s).slice(0, 10) + 'T00:00:00Z'); }
  function iso(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(s, n) { var d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }

  /* quantity from the dimensions given (Nos x L x W x H, blanks ignored) - same rule as crm_qtysave; null when no dimension */
  function dims(o) {
    var v = ['nos', 'l', 'w', 'h'].map(function (k) { return num(o[k]); }).filter(function (x) { return x != null; });
    if (!v.length) return null;
    return r3(v.reduce(function (a, b) { return a * b; }, 1));
  }
  /* quantity of an entry form: dimensions win, else the typed qty */
  function qtyOf(o) { var d = dims(o); return d != null ? d : num(o.qty); }

  /* measure sets of a project: [{k, n, last, site}] - "Site" (in-app) first, then the imported sets by name */
  function sets(rows) {
    var o = {};
    (rows || []).forEach(function (r) { var k = r.measure_set || ''; var s = o[k] || (o[k] = { k: k, n: 0, last: '', site: k === 'Site' });
      s.n++; var d = String(r.measured_date || r.imported_at || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > s.last) s.last = d; });
    return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return a.site !== b.site ? (a.site ? -1 : 1) : a.k.localeCompare(b.k); });
  }
  /* default set to show: Site when it has lines, else the most recently measured set */
  function defaultSet(rows) {
    var S = sets(rows); if (!S.length) return 'Site';
    if (S[0].site) return 'Site';
    return S.slice().sort(function (a, b) { return b.last.localeCompare(a.last); })[0].k;
  }
  /* filter for the Quantities table: all | measured | not | over (beyond +-10%) | lump */
  function filterItems(items, f, q) {
    var words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return (items || []).filter(function (i) {
      if (i.qty == null && i.ab_qty == null && !i.lines) return false;   // headings / notes
      if (f === 'measured' && i.ab_qty == null) return false;
      if (f === 'not' && (i.ab_qty != null || i.lump)) return false;
      if (f === 'over' && !/10%/.test(i.flag || '')) return false;
      var hay = [i.item_id, i.description, i.unit, i.bill].join(' ').toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
  }

  /* ---------- manpower ---------- */
  /* day sheets: [{date, rows, workers, mandays, ot, cost (null when no amounts), sub (subcontractor workers)}], newest first */
  function days(entries) {
    var o = {};
    (entries || []).forEach(function (e) {
      var d = o[e.date] || (o[e.date] = { date: e.date, rows: [], workers: 0, mandays: 0, ot: 0, cost: null, sub: 0 });
      d.rows.push(e); d.workers += +e.workers || 0; d.mandays += +e.mandays || 0; d.ot += +e.ot_mandays || 0;
      if (e.party !== 'ARZA') d.sub += +e.workers || 0;
      if (e.cost != null) d.cost = (d.cost || 0) + Number(e.cost);
    });
    return Object.keys(o).sort().reverse().map(function (k) { var d = o[k]; d.mandays = r3(d.mandays); d.ot = r3(d.ot); if (d.cost != null) d.cost = r2(d.cost); return d; });
  }
  /* months from a to b (YYYY-MM, inclusive) */
  function months(a, b) {
    var out = [], y = +String(a).slice(0, 4), m = +String(a).slice(5, 7), ey = +String(b).slice(0, 4), em = +String(b).slice(5, 7);
    if (!y || !m || !ey || !em) return out;
    while ((y < ey || (y === ey && m <= em)) && out.length < 240) { out.push(y + '-' + pad(m)); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }
  /* month span of a project: commencement (else first entry / plan) to completion (else last entry / plan / today) */
  function span(mp) {
    var P = mp.project || {}, firsts = [], lasts = [];
    (mp.entries || []).forEach(function (e) { firsts.push(e.date); lasts.push(e.date); });
    (mp.plan || []).forEach(function (p) { firsts.push(p.month + '-01'); lasts.push(p.month + '-01'); });
    var a = P.commencement_date || firsts.sort()[0] || mp.today, b = P.revised_due || P.completion_due || lasts.sort().reverse()[0] || mp.today;
    firsts.forEach(function (f) { if (f < a) a = f; }); lasts.forEach(function (l) { if (l > b) b = l; });
    if (b < a) b = a;
    return months(String(a).slice(0, 7), String(b).slice(0, 7));
  }
  /*
   * monthly table: { months:[YYYY-MM], codes:[{code, trade}], cell(m, code) -> {plan, act, ot, cost, pcost}, month(m) -> totals, total }
   * act = normal man-days of ARZA and subcontractors; ot = overtime man-days; cost / pcost only when the data carries amounts
   */
  function monthly(mp) {
    var M = span(mp), C = {}, cells = {}, tr = {};
    (mp.trades || []).forEach(function (t) { tr[t.code] = t.trade; });
    var get = function (m, c) { var k = m + '|' + c; C[c] = 1; return cells[k] || (cells[k] = { plan: 0, act: 0, ot: 0, cost: null, pcost: null }); };
    (mp.entries || []).forEach(function (e) { var x = get(String(e.date).slice(0, 7), e.code); x.act += +e.mandays || 0; x.ot += +e.ot_mandays || 0;
      if (e.cost != null) x.cost = (x.cost || 0) + Number(e.cost); if (!tr[e.code]) tr[e.code] = e.trade; });
    (mp.plan || []).forEach(function (p) { var x = get(p.month, p.code); x.plan += +p.mandays || 0; if (p.cost != null) x.pcost = (x.pcost || 0) + Number(p.cost); });
    var codes = Object.keys(C).sort().map(function (c) { return { code: c, trade: tr[c] || c }; });
    var zero = function () { return { plan: 0, act: 0, ot: 0, cost: null, pcost: null }; };
    var add = function (t, x) { t.plan += x.plan; t.act += x.act; t.ot += x.ot; if (x.cost != null) t.cost = (t.cost || 0) + x.cost; if (x.pcost != null) t.pcost = (t.pcost || 0) + x.pcost; return t; };
    var fin = function (t) { t.plan = r3(t.plan); t.act = r3(t.act); t.ot = r3(t.ot); if (t.cost != null) t.cost = r2(t.cost); if (t.pcost != null) t.pcost = r2(t.pcost); return t; };
    var mt = {}, total = zero(), bycode = {};
    M.forEach(function (m) { mt[m] = zero(); });
    Object.keys(cells).forEach(function (k) { var m = k.split('|')[0], c = k.split('|')[1]; if (!mt[m]) { mt[m] = zero(); M.push(m); } add(mt[m], cells[k]); add(total, cells[k]); add(bycode[c] || (bycode[c] = zero()), cells[k]); });
    M.sort(); Object.keys(cells).forEach(function (k) { fin(cells[k]); }); M.forEach(function (m) { fin(mt[m]); }); fin(total); Object.keys(bycode).forEach(function (c) { fin(bycode[c]); });
    return { months: M, codes: codes, total: total,
      cell: function (m, c) { return cells[m + '|' + c] || zero(); }, month: function (m) { return mt[m] || zero(); }, code: function (c) { return bycode[c] || zero(); } };
  }
  /* working days without a day sheet between from and to (inclusive), weekend pattern Mon..Sun (1 = off) */
  function missing(entries, from, to, weekend) {
    var w = /^[01]{7}$/.test(String(weekend || '')) ? String(weekend) : '0000101', have = {}, out = [];
    (entries || []).forEach(function (e) { have[e.date] = 1; });
    if (!from || !to || from > to) return out;
    for (var s = from, i = 0; s <= to && i < 400; s = addDays(s, 1), i++) { var d = dt(s).getUTCDay(); if (w.charAt((d + 6) % 7) === '0' && !have[s]) out.push(s); }
    return out;
  }
  /* labour rates from the masterlist Res tab (Procure.resIndex): L-codes only -> [{code, trade, unit, rate}] */
  function labourFromRes(idx) {
    return Object.keys(idx || {}).filter(function (c) { return /^L\d{1,4}[a-z]?$/i.test(c); }).sort().map(function (c) {
      var r = idx[c]; return { code: c.toUpperCase(), trade: String(r.name || '').trim() || c, unit: String(r.unit || '').trim() || 'day', rate: r2(+r.price) };
    });
  }
  /* rows for the day form from the last sheet (copy yesterday's crew) */
  function copyRows(day) {
    return ((day && day.rows) || []).map(function (e) { return { code: e.code, party: e.party, workers: e.workers, hours: e.hours, ot_hours: e.ot_hours, activity_id: e.activity_id || '', note: '' }; });
  }

  var api = { num: num, dims: dims, qtyOf: qtyOf, sets: sets, defaultSet: defaultSet, filterItems: filterItems,
    days: days, months: months, span: span, monthly: monthly, missing: missing, labourFromRes: labourFromRes, copyRows: copyRows, addDays: addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Qty = api;
})(this);
