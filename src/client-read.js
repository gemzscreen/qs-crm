/*
 * QS CRM v5.41.0 — reads a client's schedule of rates from Excel (ASOR › MINDEF / JKR › Import).
 * One row per rate: an item with several rates (pipe size, supplied and fixed / fixing only) has several rows with the same item no.
 * Pure functions: sheet rows in, items out in the order of the file. Browser global ClientRead, Node module.exports.
 */
(function (root) {
  'use strict';
  var COLS = { item: ['item', 'item no', 'item no.', 'item id'], opt: ['rate column', 'rate heading'], section: ['section'], page: ['page', 'page no', 'page no.'], description: ['description'], unit: ['unit'], rate: ['rate', 'rate (b$)', 'rate b$', 'rate (bnd)'], remarks: ['remarks', 'remark'] };
  function txt(v) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function head(rows) {   // the header row: within the first 20 rows, with Item, Description and Rate
    for (var i = 0; i < Math.min(rows.length, 20); i++) {
      var h = (rows[i] || []).map(function (c) { return txt(c).toLowerCase(); }), m = {};
      Object.keys(COLS).forEach(function (k) { var at = h.findIndex(function (c) { return COLS[k].indexOf(c) >= 0; }); if (at >= 0) m[k] = at; });
      if (m.item !== undefined && m.description !== undefined && m.rate !== undefined) return { row: i, map: m };
    }
    return null;
  }
  function read(rows) {
    var h = head(rows), out = { found: !!h, items: [], rates: 0, blank: 0, sections: [], errors: [] };
    if (!h) return out;
    var at = {}, sec = {}, m = h.map, no = function (r, t) { out.errors.push('Row ' + r + ': ' + t); };
    for (var i = h.row + 1; i < rows.length; i++) {
      var R = rows[i] || [], g = function (k) { return m[k] === undefined ? '' : txt(R[m[k]]); }, id = g('item'), d = g('description'), raw = g('rate'), n = i + 1;
      if (!id && !d && !raw) continue;
      if (!id) { no(n, 'the item no. is missing'); continue; }
      if (!d) { no(n, id + ': the description is missing'); continue; }
      var rt = raw.replace(/^B?\$\s*/i, '').replace(/,/g, '');
      if (rt && typeof R[m.rate] === 'number') rt = String(Math.round(R[m.rate] * 100) / 100);
      if (rt && !/^\d{1,12}(\.\d{1,4})?$/.test(rt)) { no(n, id + ': "' + raw + '" is not a rate'); continue; }
      var k = id.toLowerCase(), it = at[k], opt = g('opt');
      if (!it) { it = at[k] = { item_id: id, section: g('section'), page: g('page'), description: d, unit: g('unit'), remarks: g('remarks'), rates: [] }; out.items.push(it);
        if (!sec[it.section]) { sec[it.section] = { section: it.section, items: 0, rates: 0 }; out.sections.push(sec[it.section]); } sec[it.section].items++; }
      else if (it.description !== d || it.unit !== g('unit')) { no(n, id + ' is already in the file with another description or unit'); continue; }
      if (it.rates.some(function (x) { return x[0].toLowerCase() === opt.toLowerCase(); })) { no(n, id + (opt ? ' "' + opt + '"' : '') + ' is already in the file'); continue; }
      it.rates.push([opt, rt]);
      if (rt) { out.rates++; sec[it.section].rates++; } else out.blank++;
    }
    return out;
  }
  var api = { read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClientRead = api;
})(this);
