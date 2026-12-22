/*
 * QS CRM v5.11.0 — reads supplier prices from a sheet for ASOR › Capture (pricing.html). Input: rows as arrays (from the Excel library).
 * Finds the header row by name, maps the column names (the price-capture template, the masterlist Quotes tab and common supplier wording)
 * and returns {rows: [{supplier, country, contact, email, phone, code, item, spec, unit, currency, price, fx, quote_date, valid_until, basis, ref, link, notes, new_res, package, no_code, at}], missing: [...]}.
 * Nothing is guessed: a blank cell stays blank and the database says what is missing.
 */
(function (root) {
  'use strict';
  var COLS = [
    ['supplier', 'Supplier', ['supplier', 'supplier name', 'company', 'company name', 'vendor']],
    ['country', 'Country', ['country']],
    ['contact', 'Contact', ['contact', 'contact person']],
    ['email', 'Email', ['email', 'e-mail']],
    ['phone', 'Phone/WhatsApp', ['phone/whatsapp', 'phone / whatsapp', 'phone', 'tel', 'whatsapp']],
    ['code', 'Res code', ['res code', 'resource code', 'asor code', 'code']],
    ['item', 'Item (as written)', ['item (as written)', 'item', 'description', 'item description', 'product']],
    ['spec', 'Model / spec', ['model / spec', 'model', 'spec', 'specification', 'size']],
    ['unit', 'Unit (as quoted)', ['unit (as quoted)', 'unit', 'uom']],
    ['currency', 'Currency', ['currency', 'cur']],
    ['price', 'Unit price (quoted)', ['unit price (quoted)', 'unit price', 'price', 'rate', 'unit rate', 'unit price (b$)', 'price b$', 'price (b$)']],
    ['fx', 'FX to B$', ['fx to b$', 'fx', 'exchange rate']],
    ['basis', 'Price basis', ['price basis', 'incoterm', 'incoterms', 'terms of delivery']],
    ['quote_date', 'Quote date', ['quote date', 'quotation date', 'invoice date', 'date']],
    ['valid_until', 'Valid until', ['valid until', 'validity', 'valid to', 'expiry']],
    ['ref', 'Doc ref no.', ['doc ref no.', 'doc ref no', 'ref', 'ref no', 'quotation no', 'quote no', 'quotation ref', 'invoice no']],
    ['link', 'Source file / link', ['source file / link', 'source', 'file', 'link']],
    ['notes', 'Notes', ['notes', 'remarks', 'note']],
    ['new_res', 'New resource', ['new resource', 'new resource name']],                   // v5.15.0: what the line becomes when ASOR has no code for it
    ['package', 'Package', ['package', 'package name', 'part of package']],
    ['no_code', 'History only (why)', ['history only (why)', 'history only', 'no code']]
  ];
  var NEED = ['item', 'unit', 'price'];
  function norm(v) { return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').replace(/[*:]+$/, '').trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(v) {   // Excel serial or Date -> YYYY-MM-DD; text stays as written (the database reads 7 Dec 2026, 07/12/2026, 2026-12-07)
    if (v == null || v === '') return '';
    if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return String(v); var d = new Date(Math.round((Math.floor(v) - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    return String(v).trim();
  }
  function mapHeader(cells) {
    var m = {}, names = cells.map(norm);
    COLS.forEach(function (c) { for (var k = 0; k < c[2].length && m[c[0]] == null; k++) { var i = names.indexOf(c[2][k]); if (i >= 0) m[c[0]] = i; } });
    return m;
  }
  function read(aoa, extra) {
    var best = null; extra = extra || {};
    for (var i = 0; i < Math.min(aoa.length, 25); i++) {
      var m = mapHeader(aoa[i] || []), n = Object.keys(m).length;
      if (m.item != null && m.price != null && (!best || n > best.n)) best = { at: i, m: m, n: n };
    }
    if (!best) return { rows: [], missing: ['Item', 'Unit price'] };
    var missing = NEED.concat(['supplier', 'quote_date']).filter(function (k) { return best.m[k] == null && !extra[k]; }).map(function (k) { return COLS.filter(function (c) { return c[0] === k; })[0][1]; });
    var rows = [];
    for (var r = best.at + 1; r < aoa.length; r++) {
      var a = aoa[r] || [], o = { at: r + 1 };
      COLS.forEach(function (c) { var v = best.m[c[0]] == null ? '' : a[best.m[c[0]]]; if (v == null) v = '';
        o[c[0]] = /^(quote_date|valid_until)$/.test(c[0]) ? dateText(v) : typeof v === 'number' ? v : String(v).trim(); });
      if (o.item === '' && o.price === '') continue;                                  // blank or note rows
      Object.keys(extra).forEach(function (k) { if (o[k] === '' || o[k] == null) o[k] = extra[k]; });
      rows.push(o);
    }
    return { rows: rows, missing: missing };
  }
  var api = { COLS: COLS, HEAD: COLS.map(function (c) { return c[1]; }), read: read, mapHeader: mapHeader, dateText: dateText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CaptureRead = api;
})(typeof window !== 'undefined' ? window : this);
