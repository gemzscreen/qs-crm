/*
 * QS CRM v5.0.0 — Rate library: reads the masterlist v4 workbook (File › Download › Microsoft Excel) into the load for crm_primport.
 * Tabs by name: Resources, Quotes, Suppliers, ARZA SOR, Labour & Plant, Log. Header row = the row whose first cell is the tab's first
 * header (row 4 in v4). Columns are found by header name, so new columns at the right are kept (in data) and moved columns still work.
 * Formula columns that the database works out itself (best quote, stock, ABCi, SSOR look-ups, counts) are left out.
 * Pure functions: rows in, load out. Browser: global PricingRead. Node: module.exports.
 */
(function (root) {
  'use strict';

  var TABS = {
    resources: { sheet: 'Resources', first: 'Code', keys: { code: 'Code', name: 'Resource', unit: 'Unit', price: 'Price (B$)', conf: 'Conf.', price_date: 'Price date',
      source: 'Source / basis', updated_by: 'Updated by' },
      drop: ['Stock on hand', 'Best quote (B$)', 'Best quote supplier', 'ABCi status', 'SSOR ref', 'SSOR rate (B$)', 'SSOR unit', 'Ours vs SSOR'] },
    quotes: { sheet: 'Quotes', first: 'Quote ID', keys: { id: 'Quote ID', supplier_id: 'Supplier ID', supplier: 'Supplier', item: 'Item (as written)', unit: 'Unit (as quoted)',
      currency: 'Currency', price_quoted: 'Unit price (quoted)', fx: 'FX to B$', price: 'Unit price (B$)', quote_date: 'Quote date', valid_until: 'Valid until',
      code: 'Res code', status: 'Status' }, drop: [] },
    suppliers: { sheet: 'Suppliers', first: 'Supplier ID', keys: { id: 'Supplier ID', name: 'Supplier', country: 'Country', specialty: 'Specialty', contact: 'Contact',
      email: 'Email', phone: 'Phone/WhatsApp' }, drop: ['No. of quotes', 'Latest quote ID', 'ABCi products'] },
    sor: { sheet: 'ARZA SOR', first: 'Code', keys: { code: 'Code', trade: 'Trade', description: 'Description', unit: 'Unit', net_cost: 'Net cost now (B$)',
      all_in: 'All-in @ default mark-up (B$)', ssor_ref: 'SSOR ref' }, drop: ['search', 'Keywords (add your own)'] },
    log: { sheet: 'Log', first: 'Date', keys: { on: 'Date', code: 'Code', item: 'Resource / item', unit: 'Unit', old: 'Old price (B$)', new: 'New price (B$)',
      source: 'Source', link: 'Link / reference', by: 'Updated by', note: 'Notes' }, drop: [] }
  };
  var RES_CODE = /^[A-Z]{1,4}-?\d[0-9A-Z]{0,7}$/;

  function s(v) { return v == null ? '' : String(v).replace(/ /g, ' ').trim(); }
  function norm(h) { return s(h).toLowerCase().replace(/\s+/g, ' '); }
  function blank(row) { return !row || row.every(function (c) { return s(c) === ''; }); }
  /* header row: the first row (of the first 12) whose first non-empty cell is the tab's first header */
  function headerRow(rows, first) {
    for (var i = 0; i < Math.min(rows.length, 12); i++) {
      var r = rows[i] || [], c = r.map(s).filter(function (x) { return x !== ''; })[0];
      if (c && norm(c) === norm(first)) return i;
    }
    return -1;
  }
  /* one tab -> [{key fields..., data:{header: value}}], headers kept */
  function readTab(rows, def) {
    var h = headerRow(rows, def.first);
    if (h < 0) return null;
    var head = (rows[h] || []).map(s), drop = def.drop.map(norm), idx = {}, keep = [];
    head.forEach(function (name, i) { if (name === '') return; var n = norm(name); if (!(n in idx)) idx[n] = i; if (drop.indexOf(n) < 0) keep.push(i); });
    var out = [];
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      if (blank(row)) continue;
      var o = { _row: r + 1, data: {} };
      Object.keys(def.keys).forEach(function (k) { var i = idx[norm(def.keys[k])]; o[k] = i == null ? '' : s(row[i]); });
      keep.forEach(function (i) { var v = s(row[i]); if (v !== '') o.data[head[i]] = v; });
      out.push(o);
    }
    return { rows: out, headers: keep.map(function (i) { return head[i]; }), headerRow: h + 1 };
  }
  /* Resources: a row with only its first cell filled (and no code) is a group heading; codes must look like M01, L02, P24, S08 */
  function resources(t, warn) {
    var grp = '', out = [];
    t.rows.forEach(function (o) {
      var vals = Object.keys(o.data);
      if (!RES_CODE.test(o.code)) {
        if (o.code !== '' && vals.length <= 1) { grp = o.code; return; }
        if (o.code !== '' || o.name !== '') warn.push('Resources row ' + o._row + ': "' + (o.code || o.name) + '" is not a resource code - left out');
        return;
      }
      o.grp = grp; out.push(o);
    });
    return out;
  }
  /* the workbook as {sheetName: rows (arrays of cell text)} -> {tabs, headers, warnings, errors, counts} */
  function read(sheets) {
    var warn = [], err = [], tabs = {}, headers = {};
    function rowsOf(name) {
      var k = Object.keys(sheets).filter(function (n) { return norm(n) === norm(name); })[0];
      return k == null ? null : sheets[k];
    }
    Object.keys(TABS).forEach(function (key) {
      var def = TABS[key], rows = rowsOf(def.sheet);
      if (!rows) { (key === 'resources' ? err : warn).push('No "' + def.sheet + '" tab in the file'); tabs[key] = []; return; }
      var t = readTab(rows, def);
      if (!t) { (key === 'resources' ? err : warn).push(def.sheet + ': header row with "' + def.first + '" not found'); tabs[key] = []; return; }
      headers[key] = t.headers;
      if (key === 'resources') tabs.resources = resources(t, warn);
      else if (key === 'quotes') tabs.quotes = t.rows.filter(function (o) { return /^Q-\d+$/.test(o.id); });
      else if (key === 'suppliers') tabs.suppliers = t.rows.filter(function (o) { return /^SUP-\d+$/.test(o.id); });
      else if (key === 'sor') tabs.sor = t.rows.filter(function (o) { return o.code !== '' && o.description !== ''; });
      else if (key === 'log') tabs.log = t.rows.filter(function (o) { return o.code !== '' || o.new !== ''; });
    });
    var lp = rowsOf('Labour & Plant');
    tabs.lp = lp ? lp.filter(function (r) { return !blank(r); }).map(function (r) { var a = r.map(s); while (a.length && a[a.length - 1] === '') a.pop(); return a; }) : [];
    if (!lp) warn.push('No "Labour & Plant" tab in the file');
    // checks the database repeats: codes / IDs once only; quotes for resources that exist
    var seen = {};
    (tabs.resources || []).forEach(function (o) { if (seen[o.code]) err.push('Resource code ' + o.code + ' is used twice (rows ' + seen[o.code] + ' and ' + o._row + ')'); seen[o.code] = o._row; });
    var q = {};
    (tabs.quotes || []).forEach(function (o) {
      if (q[o.id]) err.push('Quote ID ' + o.id + ' is used twice'); q[o.id] = 1;
      if (o.code !== '' && !seen[o.code]) warn.push('Quote ' + o.id + ': resource ' + o.code + ' is not on Resources - link removed');
    });
    (tabs.quotes || []).forEach(function (o) { if (o.code !== '' && !seen[o.code]) o.code = ''; });
    Object.keys(tabs).forEach(function (k) { if (Array.isArray(tabs[k])) tabs[k].forEach(function (o) { if (o && typeof o === 'object' && !Array.isArray(o)) delete o._row; }); });
    var counts = {}; Object.keys(tabs).forEach(function (k) { counts[k] = tabs[k].length; });
    return { tabs: tabs, headers: headers, warnings: warn, errors: err, counts: counts };
  }
  /* SheetJS workbook -> {name: rows}; cells as shown in the sheet (raw:false) */
  function sheetsOf(XLSX, wb) {
    var o = {};
    wb.SheetNames.forEach(function (n) { o[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '', blankrows: true }); });
    return o;
  }
  /* price age as the database works it out: '' fresh, amber > 182 days, red > 365 days, nodate */
  function age(d, today) {
    if (!d) return 'nodate';
    var n = Math.round((Date.parse(String(today).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(d).slice(0, 10) + 'T00:00:00Z')) / 864e5);
    return n > 365 ? 'red' : n > 182 ? 'amber' : '';
  }

  var api = { TABS: TABS, read: read, readTab: readTab, sheetsOf: sheetsOf, headerRow: headerRow, age: age, RES_CODE: RES_CODE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PricingRead = api;
})(this);
