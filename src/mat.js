/*
 * QS CRM v4.4.1 — Purchase orders & stock: PO lines from an awarded quote (landed B$ per unit), PO sums and outstanding quantities,
 * the material-need list reader (Excel), item keys and PO print rows.
 * Pure functions: data in, figures out. Works in the browser (global Mat) and in Node (module.exports).
 * Stock balances and weighted-average costs are worked out by the database (crm_mat); prices reach only roles with project amounts.
 */
(function (root) {
  'use strict';

  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '').trim()); return isFinite(n) ? n : null; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function r4(x) { return Math.round(x * 10000) / 10000; }
  function txt(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }

  /* item key: masterlist resource code when it looks like one, else description + unit (same rule as crm_ikey) */
  function ikey(code, desc, unit) {
    var c = txt(code).toUpperCase();
    if (/^[A-Z]{1,3}\d{1,4}[A-Z]?$/.test(c)) return c;
    return 'X:' + txt(desc).toLowerCase() + '|' + txt(unit).toLowerCase();
  }

  /*
   * PO lines from an awarded quote: L = Procure.landed(quote, rfq items, fx). Freight, insurance, duty and local charges are spread over
   * the lines in proportion to their goods value, so the PO total equals the awarded landed total.
   * -> [{line, code, description, unit, qty, unit_price}] (B$ per unit, 4 decimals); lines without a price are left out.
   */
  function linesFromAward(items, L) {
    if (!L || L.total_bnd == null) return [];
    var byLine = {}; (L.lines || []).forEach(function (l) { byLine[l.line] = l; });
    var goods = L.goods_bnd || 0, extra = (L.total_bnd || 0) - goods;
    return (items || []).map(function (it) {
      var l = byLine[it.line]; if (!l || l.amount_bnd == null || !l.qty) return null;
      var share = goods > 0 ? extra * (l.amount_bnd / goods) : 0;
      return { line: it.line, code: txt(it.res_code).toUpperCase(), description: txt(it.short || it.description), unit: txt(l.unit || it.unit) || 'No',
        qty: l.qty, unit_price: r4((l.amount_bnd + share) / l.qty) };
    }).filter(Boolean);
  }
  /* sums of a PO's lines: ordered value, delivered value / quantity share, outstanding lines */
  function poSum(po) {
    var o = { total: 0, qty: 0, delivered: 0, pct: 0, open: [] };
    (po.lines || []).forEach(function (l) {
      var q = +l.qty || 0, d = Math.min(+l.delivered || 0, q);
      o.qty += q; o.delivered += d; if (l.unit_price != null) o.total += q * l.unit_price;
      if (d < q) o.open.push({ line: l.line, description: l.description, unit: l.unit, ordered: q, delivered: d, outstanding: Math.round((q - d) * 1000) / 1000 });
    });
    o.total = r2(o.total); o.pct = o.qty ? o.delivered / o.qty : 0;
    return o;
  }
  /* need list rows with what is still to order (need - ordered) and still to deliver */
  function needRows(needs) {
    return (needs || []).map(function (n) {
      var need = +n.qty || 0, ord = +n.ordered || 0, del = (+n.delivered || 0) + (+n.transferred_in || 0);
      return Object.assign({}, n, { to_order: Math.max(0, Math.round((need - ord) * 1000) / 1000), to_deliver: Math.max(0, Math.round((ord - (+n.delivered || 0)) * 1000) / 1000),
        received: del, used_pct: need ? (+n.issued || 0) / need : null });
    });
  }

  /* material-need list from a sheet (array of rows): header row with Description / Unit / Qty (Code optional) -> {rows, errors} */
  var NEED_HEAD = { code: ['code', 'ml code', 'res code', 'resource code', 'item code'], description: ['description', 'material', 'item', 'resource'],
    unit: ['unit', 'uom'], qty: ['qty', 'quantity', 'need', 'required qty', 'total qty'], note: ['note', 'remark', 'remarks'] };
  function readNeeds(aoa) {
    var rows = aoa || [], h = null, at = -1, out = [], errors = [];
    for (var i = 0; i < Math.min(rows.length, 15) && !h; i++) {
      var r = (rows[i] || []).map(function (c) { return txt(c).toLowerCase(); }), m = {};
      Object.keys(NEED_HEAD).forEach(function (k) { for (var j = 0; j < r.length; j++) if (NEED_HEAD[k].indexOf(r[j]) >= 0 && m[k] == null) { m[k] = j; break; } });
      if (m.description != null && m.unit != null && m.qty != null) { h = m; at = i; }
    }
    if (!h) return { rows: [], errors: ['No header row with Description, Unit and Qty found in the first 15 rows'] };
    var seen = {};
    rows.slice(at + 1).forEach(function (r, k) {
      r = r || []; var d = txt(r[h.description]), u = txt(r[h.unit]), q = num(r[h.qty]), c = h.code != null ? txt(r[h.code]).toUpperCase() : '';
      if (!d && !u && q == null) return;
      var row = at + k + 2;
      if (!d || !u) { errors.push('Row ' + row + ': description and unit needed'); return; }
      if (q == null || q < 0) { errors.push('Row ' + row + ' (' + d + '): quantity must be a number'); return; }
      var key = ikey(c, d, u);
      if (seen[key]) { seen[key].qty = Math.round((seen[key].qty + q) * 1000) / 1000; return; }
      seen[key] = { code: c, description: d, unit: u, qty: q, note: h.note != null ? txt(r[h.note]) : '' }; out.push(seen[key]);
    });
    return { rows: out, errors: errors };
  }

  /* PO statuses and the actions each allows */
  var STATUS = ['Draft', 'Issued', 'Part delivered', 'Delivered', 'Closed', 'Cancelled'];
  function actions(po, can) {
    var s = po.status, a = [];
    if (can.po && s === 'Draft') a.push('edit', 'issue', 'delete');
    if (can.write && (s === 'Issued' || s === 'Part delivered')) a.push('deliver');
    if (can.po && s === 'Issued' && !(po.lines || []).some(function (l) { return +l.delivered > 0; })) a.push('draft', 'cancel');
    if (can.po && s === 'Part delivered') a.push('close');
    if (can.po && s === 'Closed') a.push('reopen');
    if (can.money && s !== 'Draft' && s !== 'Cancelled') a.push('print');
    return a;
  }

  var api = { num: num, ikey: ikey, linesFromAward: linesFromAward, poSum: poSum, needRows: needRows, readNeeds: readNeeds, STATUS: STATUS, actions: actions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Mat = api;
})(this);
