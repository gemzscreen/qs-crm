/*
 * QS CRM v5.0.0 — Rate library: reads the masterlist v4 workbook (File › Download › Microsoft Excel) into the load for crm_primport.
 * v5.1.0: also Build-ups (blocks of resource lines; Qty / unit formulas over the Outputs keys kept as formulas), Outputs, Labour & Plant
 * (working time, on-costs, labour, site staff, fuel, plant), Settings (default overhead / profit), and past tender build-ups from an ARZA
 * priced-BQ workbook (Rate Analysis) or an MOE FM OCCM cost proposal (FMOCCM sheet, SSOR selling rates).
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
  /* v5.16.1: is this the masterlist? '' = yes; 'priced' = a priced BQ / internal pricing / FM OCCM workbook; 'other' = anything else.
     By tab names only: the masterlist always has Suppliers and ARZA SOR, and a priced workbook also has a Resources tab. */
  function wrongFile(names) {
    var n = (names || []).map(norm), has = function (x) { return n.indexOf(x) >= 0; };
    if (has('suppliers') && has('arza sor')) return '';
    return n.some(function (x) { return /^(rate analysis|rates|prelims|final summary|b\d+[a-z]?|fmoccm.*)$/.test(x) || /\bpriced\b/.test(x); }) ? 'priced' : 'other';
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

  /* ---------- v5.1.0: cells with formulas ---------- */
  /* SheetJS worksheet (read with {cellFormula: true, sheetStubs: true}) -> rows of {v: raw value, w: shown text, f: formula without "="} (blank cells as {}) */
  function cellsOf(XLSX, ws) {
    var out = [];
    if (!ws || !ws['!ref']) return out;
    var R = XLSX.utils.decode_range(ws['!ref']);
    for (var r = 0; r <= R.e.r; r++) {
      var row = [];
      for (var c = 0; c <= R.e.c; c++) {
        var cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
        if (cell && cell.t === 'z') row.push({ v: undefined, w: '', f: cell.f ? String(cell.f) : '' });   // a stub: formula without a saved value
        else row.push(cell ? { v: cell.v, w: cell.w != null ? String(cell.w) : (cell.v == null ? '' : String(cell.v)), f: cell.f ? String(cell.f) : '' } : {});
      }
      out.push(row);
    }
    return out;
  }
  function workbookCells(XLSX, wb) { var o = {}; wb.SheetNames.forEach(function (n) { o[n] = cellsOf(XLSX, wb.Sheets[n]); }); return o; }
  function ct(c) { return c ? s(c.w != null ? c.w : c.v) : ''; }
  function cn(c) {
    if (!c) return null;
    if (typeof c.v === 'number') return isFinite(c.v) ? c.v : null;
    var t = s(c.v != null ? c.v : c.w).replace(/[,\s]/g, '').replace(/^B\$/i, '');
    if (/^-?\d+(\.\d+)?%$/.test(t)) return Number(t.slice(0, -1)) / 100;
    return t !== '' && isFinite(Number(t)) ? Number(t) : null;
  }
  function cellsSheet(cells, re) { var k = Object.keys(cells || {}).filter(function (n) { return re.test(s(n)); })[0]; return k == null ? null : cells[k]; }
  function findHead(rows, test, max) { for (var i = 0; i < Math.min(rows.length, max || 15); i++) { if (test((rows[i] || []).map(ct))) return i; } return -1; }
  function colOf(head, re) { for (var i = 0; i < head.length; i++) { if (re.test(head[i])) return i; } return -1; }
  var BU_CODE = /^[A-Z]{2,4}-[0-9A-Z]{1,6}$/;
  /* a sheet formula -> the library's form: no "=", the k_ of named ranges dropped. null when it points at cells (A1, Sheet!B2). */
  function formula(f) {
    var t = s(f).replace(/^=/, '');
    if (t === '') return null;
    if (/!/.test(t) || /(^|[^A-Za-z0-9_$])\$?[A-Z]{1,3}\$?[0-9]+(?![A-Za-z0-9_(])/.test(t)) return null;
    return t.replace(/\bk_([A-Za-z_][A-Za-z0-9_]*)/g, '$1').replace(/\s+/g, '');
  }
  function qtyOf(c) {
    if (c && c.f) { var x = formula(c.f); if (x != null) return { expr: x, qty: cn(c) }; return { expr: cn(c) == null ? '' : String(cn(c)), qty: cn(c), cellref: true }; }
    var n = cn(c); return { expr: n == null ? '' : String(n), qty: n };
  }

  /* an overhead / profit fraction: the number in the formula (=G20*0.1, =G20*10%) when there is one, else amount / base to 0.1% (amounts are rounded) */
  function pctOf(f, amt, base) {
    var m = s(f).match(/\*\s*([0-9]*\.?[0-9]+)(%?)\s*$/);
    if (m) return m[2] ? Number(m[1]) / 100 : Number(m[1]);
    return base > 0 ? Math.round(amt / base * 1e3) / 1e3 : null;
  }
  /* Build-ups: trade headings, then blocks (code + description "(per m2)", lines, Direct cost (built up), Subcon quote, Direct cost used,
     overhead, profit, ALL-IN RATE per <unit>). A line whose code is a resource or another build-up takes its library price later. */
  function readBuildups(rows, warn, settings) {
    var h = findHead(rows, function (r) { return norm(r[0]) === 'code' && r.some(function (x) { return /qty \/ unit/i.test(x); }); });
    if (h < 0) { warn.push('Build-ups: header row with "Code" and "Qty / unit" not found'); return []; }
    var H = rows[h].map(ct), cT = colOf(H, /^type$/i), cD = colOf(H, /^resource/i), cQ = colOf(H, /^qty \/ unit/i), cU = colOf(H, /^unit$/i),
      cP = colOf(H, /^price/i), cA = colOf(H, /^amount/i), cB = colOf(H, /^basis/i);
    var out = [], cur = null, trade = '', refs = 0;
    var oh = settings && settings.oh != null ? settings.oh : 0.05, pr = settings && settings.pr != null ? settings.pr : 0.05;
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [], a = ct(row[0]), d = ct(row[cD]), qc = row[cQ], amt = cn(row[cA]);
      if (a === '' && d === '') continue;
      if (a !== '' && !BU_CODE.test(a) && !RES_CODE.test(a) && d === '' && amt == null) { trade = a.replace(/^[A-Z]{2,4}\s*[-–]\s*/, ''); cur = null; continue; }
      if (BU_CODE.test(a) && d !== '' && cn(qc) == null && amt == null && !(qc && qc.f)) {
        var m = d.match(/^(.*?)\s*\(per ([^)]+)\)\s*$/), src = cB >= 0 ? ct(row[cB]).replace(/^source:\s*/i, '') : '';
        cur = { code: a, trade: trade, description: m ? m[1] : d, unit: m ? s(m[2]) : '', source: src, subcon: 0, oh: null, pr: null, rate: null, used: null, lines: [], _row: r + 1 };
        out.push(cur); continue;
      }
      if (!cur) continue;
      if (a === '' && /^direct cost \(built up\)/i.test(d)) { cur.direct = amt; continue; }
      if (a === '' && /quote per unit/i.test(d)) { cur.subcon = amt || 0; continue; }
      if (a === '' && /^direct cost used/i.test(d)) { cur.used = amt; continue; }
      if (a === '' && /^add overhead/i.test(d)) { cur._oh = amt; cur._ohf = row[cA] && row[cA].f; continue; }
      if (a === '' && /^add profit/i.test(d)) { cur._pr = amt; cur._prf = row[cA] && row[cA].f; continue; }
      var all = a === '' && d.match(/^all-in rate per\s+(.+?)(\s+>>.*)?$/i);
      if (all) {
        cur.rate = amt; if (!cur.unit) cur.unit = s(all[1]);
        // a block with its own % (formula without the k_OH / k_PR named range) keeps it as an override
        if (cur.used > 0 && cur._oh != null && !/k_OH\b/i.test(cur._ohf || '')) { var o1 = pctOf(cur._ohf, cur._oh, cur.used); if (o1 != null && Math.abs(o1 - oh) > 1e-4) cur.oh = o1; }
        if (cur.used > 0 && cur._pr != null && !/k_PR\b/i.test(cur._prf || '')) { var p1 = pctOf(cur._prf, cur._pr, cur.used + (cur._oh || 0)); if (p1 != null && Math.abs(p1 - pr) > 1e-4) cur.pr = p1; }
        delete cur._oh; delete cur._pr; delete cur._ohf; delete cur._prf; cur = null; continue;
      }
      if (qc == null || (cn(qc) == null && !(qc && qc.f))) { if (a === '' && amt == null) continue; }
      var q = qtyOf(qc);
      if (q.cellref) refs++;
      cur.lines.push({ res: a, kind: cT >= 0 ? ct(row[cT]) : '', description: d, qty_expr: q.expr, qty: q.qty, unit: cU >= 0 ? ct(row[cU]) : '',
        price: cP >= 0 ? cn(row[cP]) : null, basis: cB >= 0 ? ct(row[cB]) : '' });
    }
    if (refs) warn.push('Build-ups: ' + refs + ' quantit' + (refs === 1 ? 'y points' : 'ies point') + ' at cells instead of Outputs keys - loaded as fixed numbers');
    var empty = out.filter(function (b) { return !b.lines.length; });
    if (empty.length) warn.push('Build-ups without lines (left out): ' + empty.map(function (b) { return b.code; }).slice(0, 10).join(', ') + (empty.length > 10 ? ' …' : ''));
    out = out.filter(function (b) { return b.lines.length; });
    out.forEach(function (b) { delete b._row; });
    return out;
  }
  /* Outputs: Key | Parameter | Unit | Value (number or formula over other keys) | Used in; a row with only its first cell = group heading */
  function readOutputs(rows, warn) {
    var h = findHead(rows, function (r) { return norm(r[0]) === 'key' && r.some(function (x) { return norm(x) === 'value'; }); });
    if (h < 0) { warn.push('Outputs: header row with "Key" and "Value" not found'); return []; }
    var H = rows[h].map(ct), cP = colOf(H, /^parameter/i), cU = colOf(H, /^unit$/i), cV = colOf(H, /^value$/i), cI = colOf(H, /^used in/i);
    var out = [], grp = '', refs = [];
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [], k = ct(row[0]), vc = row[cV];
      if (k === '') continue;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) { if (cn(vc) == null && !(vc && vc.f)) grp = k; continue; }
      var e;
      if (vc && vc.f) { e = formula(vc.f); if (e == null) { refs.push(k); e = cn(vc) == null ? '' : String(cn(vc)); } }
      else e = cn(vc) == null ? '' : String(cn(vc));
      out.push({ key: k.toUpperCase(), grp: grp, parameter: ct(row[cP]), unit: cU >= 0 ? ct(row[cU]) : '', expr: e, value: cn(vc), used_in: cI >= 0 ? ct(row[cI]) : '' });
    }
    if (refs.length) warn.push('Outputs: ' + refs.join(', ') + ' point at cells - loaded as fixed numbers');
    return out;
  }
  /* Settings tab: the library's default overhead and profit (and the price base label) */
  function readSettings(rows) {
    var o = {};
    (rows || []).forEach(function (row) {
      var l = ct(row && row[0]).toLowerCase(), c = row && row[1];
      if (/^default overhead/.test(l) && cn(c) != null) o.oh = cn(c);
      else if (/^default profit/.test(l) && cn(c) != null) o.pr = cn(c);
      else if (/^price base/.test(l)) o.price_base = ct(c);
    });
    return o;
  }
  /* Labour & Plant: sections found by their header rows */
  function readLP(rows, warn) {
    var params = [], items = [], sec = '', H = null, idx = {};
    var SEC = [['A', /^working-time parameter/i], ['B', /^on-cost$/i], ['L', /^trade/i], ['ST', /^site staff/i], ['E', /^fuel$/i], ['P', /^plant item/i]];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || [], t = row.map(ct), hit = null;
      if (/^(key|code)$/i.test(t[0])) SEC.forEach(function (x) { if (x[1].test(t[1])) hit = x[0]; });
      if (hit) {
        sec = hit; H = t;
        idx = { val: colOf(H, /^(value|b\$\/month|b\$\/litre)$/i), unit: colOf(H, /^unit$/i), basis: H.length - 1 - H.slice().reverse().findIndex(function (x) { return /^basis|notes/i.test(x); }),
          a: colOf(H, /^(basic|hire rate)/i), b: colOf(H, /^(on-costs|other on-costs)/i), c: colOf(H, /^(statutory|spk employer)/i), fuel: colOf(H, /^fuel$/i),
          litres: colOf(H, /^fuel \(l\/day\)/i), wear: colOf(H, /^wear/i), rate: colOf(H, /(man-day rate|monthly cost|all-in rate)/i) };
        if (idx.basis >= H.length) idx.basis = -1;
        continue;
      }
      if (!sec) continue;
      var k = t[0];
      if (k === '') { if (t.every(function (x) { return x === ''; })) continue; else continue; }
      if (/^[A-F]\.\s/.test(k)) { sec = ''; continue; }   // next section title ("C.  LABOUR - ...")
      if (sec === 'A' || sec === 'B' || sec === 'E') {
        if (!/^[A-Z]{2,4}$/.test(k)) continue;
        var vc = row[idx.val];
        if (sec === 'A' && vc && vc.f) continue;   // worked out (productive days / hours): the database does it
        params.push({ key: k, section: sec, label: t[1], unit: sec === 'A' ? (idx.unit >= 0 ? t[idx.unit] : '') : (sec === 'B' ? 'B$/month' : 'B$/litre'), value: cn(vc), basis: idx.basis >= 0 ? t[idx.basis] : '' });
      } else {
        if (!/^(L|P|ST)\d{1,3}$/.test(k)) continue;
        var bc = idx.b >= 0 ? row[idx.b] : null;
        items.push({ code: k, kind: sec, name: t[1], a: idx.a >= 0 ? cn(row[idx.a]) : null,
          b: sec === 'L' ? (bc && bc.f ? null : cn(bc)) : (idx.b >= 0 ? cn(bc) : null), c: idx.c >= 0 ? cn(row[idx.c]) : null,
          fuel: idx.fuel >= 0 ? (t[idx.fuel] === '-' ? '' : t[idx.fuel]) : '', litres: idx.litres >= 0 ? cn(row[idx.litres]) : null, wear: idx.wear >= 0 ? cn(row[idx.wear]) : null,
          rate: idx.rate >= 0 ? cn(row[idx.rate]) : null, basis: idx.basis >= 0 ? t[idx.basis] : '' });
      }
    }
    if (!params.length && !items.length) warn.push('Labour & Plant: no sections found (Working-time parameter, On-cost, Trade, Site staff, Fuel, Plant item)');
    return { params: params, items: items };
  }
  /* the v5.1 tabs from the workbook's cells: {bu, outputs, lp_params, lp_items, settings} (+ warnings) */
  function readModel(cells, warn) {
    var st = readSettings(cellsSheet(cells, /^settings$/i) || []);
    var bu = cellsSheet(cells, /^build-?ups$/i), op = cellsSheet(cells, /^outputs$/i), lp = cellsSheet(cells, /^labour\s*&\s*plant$/i);
    if (!bu) warn.push('No "Build-ups" tab in the file');
    if (!op) warn.push('No "Outputs" tab in the file');
    var L = lp ? readLP(lp, warn) : { params: [], items: [] };
    return { settings: st, bu: bu ? readBuildups(bu, warn, st) : [], outputs: op ? readOutputs(op, warn) : [], lp_params: L.params, lp_items: L.items };
  }

  /* ---------- v5.1.0: past tender build-ups ---------- */
  function tenderOf(name) {
    var n = s(name), m;
    if ((m = n.match(/TENDER\s+FM\s*(\d+)/i))) return 'FM ' + m[1];
    if ((m = n.match(/\bFM[- ]OCCM[- ](\d+)/i))) return 'FM-OCCM-' + m[1];
    if ((m = n.match(/\b(IP\d{1,3})\b/i))) return m[1].toUpperCase();
    if ((m = n.match(/\b(T\d{1,3})\b/i))) return m[1].toUpperCase();
    return '';
  }
  var TYPES = /^(labour|material|plant|subcontract|sub-?analysis|allowance|preliminar|other|supplier)/i;
  /* formulas saved without their values (a file written by a script and never opened in Excel): nothing can be read from it */
  function noValues(rows) { var f = 0, v = 0; (rows || []).forEach(function (r) { (r || []).forEach(function (c) { if (c && c.f) { if (c.v === undefined || c.v === null) f++; else v++; } }); }); return f > 20 && v < f * 0.1; }
  /* priced-BQ workbook "Rate Analysis": item rows (label + description "[per unit]"), resource lines per unit, totals, ALL-IN RATE */
  function readRateAnalysis(rows, warn) {
    var h = findHead(rows, function (r) { return norm(r[0]) === 'code' && r.some(function (x) { return /qty \/ unit/i.test(x); }); });
    if (h < 0) return null;
    var H = rows[h].map(ct), cT = colOf(H, /^type$/i), cR = colOf(H, /^resource$/i), cQ = colOf(H, /^qty \/ unit/i), cU = colOf(H, /^unit$/i),
      cP = colOf(H, /^price/i), cA = colOf(H, /^amount/i), cB = colOf(H, /^basis/i), cBQ = colOf(H, /^bill qty/i), cNB = colOf(H, /^net amount for bill/i);
    var out = [], cur = null;
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [], a = ct(row[0]), b = ct(row[1]), d = ct(row[cR]), amt = cn(row[cA]), q = cn(row[cQ]);
      if (a === '' && b === '' && d === '') continue;
      if (a !== '' && (/\[per [^\]]+\]\s*$/i.test(b) || (b !== '' && d === '' && q == null && amt == null && !TYPES.test(b)))) {
        var m = b.match(/^(.*?)(?:\.{3})?\s*\[per ([^\]]+)\]\s*$/);
        cur = { item: a, description: m ? m[1].replace(/\.{3}$/, '').trim() : b, unit: m ? s(m[2]) : '', rate: null, direct: null, used: null, lines: [], data: {} };
        out.push(cur); continue;
      }
      if (!cur) continue;
      if (a === '' && /^direct cost \(built up\)/i.test(d)) { cur.direct = amt; continue; }
      if (a === '' && /quote per unit/i.test(d)) { if (amt) cur.data.subcon = amt; continue; }
      if (a === '' && /^direct cost used/i.test(d)) { cur.used = amt; continue; }
      if (a === '' && /^add general items/i.test(d)) { cur.data.ga = amt; continue; }
      if (a === '' && /^add overhead/i.test(d)) { cur.data.oh = amt; continue; }
      if (a === '' && /^add profit/i.test(d)) { cur.data.pr = amt; continue; }
      var all = a === '' && d.match(/^all-in rate per\s+(.+?)(\s+>>\s*(.*))?$/i);
      if (all) { cur.rate = amt; if (!cur.unit) cur.unit = s(all[1]); if (all[3]) cur.data.bill = s(all[3]); cur = null; continue; }
      if (q == null && amt == null) continue;
      var ln = { res: a, kind: cT >= 0 ? ct(row[cT]) : '', description: d, qty: q, unit: cU >= 0 ? ct(row[cU]) : '', price: cP >= 0 ? cn(row[cP]) : null,
        amount: amt, basis: cB >= 0 ? ct(row[cB]) : '' };
      /* v5.2.0: what the line costs for the whole bill quantity (feeds the top-50 refresh list) */
      if (cNB >= 0 && cn(row[cNB]) != null) ln.bill_amount = cn(row[cNB]);
      if (cBQ >= 0 && cn(row[cBQ]) != null && cur.data.bill_qty == null) cur.data.bill_qty = cn(row[cBQ]);
      cur.lines.push(ln);
    }
    var none = out.filter(function (i) { return i.rate == null; }).length;
    if (none) warn.push(none + ' item' + (none === 1 ? '' : 's') + ' without an ALL-IN RATE line (kept, no rate)');
    return out;
  }
  /* MOE FM OCCM cost proposal (FMOCCM_* sheet): items priced at the MOE SSOR (selling rates, not ARZA cost) or as Non-SOR star rates */
  function readOccm(rows, warn) {
    var h = findHead(rows, function (r) { return /^no\.?$/i.test(r[0]) && r.some(function (x) { return /sor rate/i.test(x); }); }, 30);
    if (h < 0) return null;
    var H = rows[h].map(ct), cD = colOf(H, /^description/i), cPg = colOf(H, /^ref\/?\s*pg/i), cRef = colOf(H, /^ref\/?\s*item/i), cQ = colOf(H, /^qty$/i),
      cU = colOf(H, /^unit$/i), cR = colOf(H, /sor rate/i), cN = colOf(H, /^remarks/i);
    var out = [];
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [], a = ct(row[0]), rate = cn(row[cR]);
      if (!/^\d+(\.\d+)*[a-z]?$/i.test(a) || rate == null) continue;
      var ref = cRef >= 0 ? ct(row[cRef]) : '', note = cN >= 0 ? ct(row[cN]) : '';
      out.push({ item: a, description: ct(row[cD >= 0 ? cD : 1]), unit: cU >= 0 ? ct(row[cU]) : '', rate: rate, direct: null, used: null, lines: [],
        data: { ssor_ref: ref, page: cPg >= 0 ? ct(row[cPg]) : '', qty: cQ >= 0 ? cn(row[cQ]) : null, remarks: note, nonsor: /non-?\s*sor|^\*/i.test(ref + ' ' + note) } });
    }
    if (!out.length) warn.push('No priced items found on the OCCM sheet');
    return out;
  }
  /* ---------- v5.2.0: past BQ lines (the priced bill sheets of the same workbook) ---------- */
  var TOTAL = /\b(carried|carry|brought|bring)\b.*\bforward\b|^\(?page[^)]*\)?\s*(amount|total)\b|^(sub-?)?total\b|\btotal\b.*\b(forward|summary|carried)\b|collection/i;
  /* one bill sheet: header row with Item, Description, Rate and Amount; heading rows (no rate, no amount) give the context of the lines below */
  function readBill(rows, bill) {
    var h = findHead(rows, function (r) { return colOf(r, /^item$/i) >= 0 && colOf(r, /^description/i) >= 0 && colOf(r, /^rate/i) >= 0 && colOf(r, /^amount/i) >= 0; }, 20);
    if (h < 0) return null;
    var H = rows[h].map(ct), cPg = colOf(H, /^page$/i), cI = colOf(H, /^item$/i), cD = colOf(H, /^description/i), cQ = colOf(H, /^qty|^quantity/i),
      cU = colOf(H, /^unit$/i), cR = colOf(H, /^rate/i), cA = colOf(H, /^amount/i), cN = colOf(H, /^remarks/i);
    var out = [], head = '';
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r] || [], it = ct(row[cI]), d = ct(row[cD]), rate = cn(row[cR]), amt = cn(row[cA]);
      if (it === '' && d === '') continue;
      if (it === '' && (TOTAL.test(d) || (rate == null && amt != null))) continue;
      if (rate == null && amt == null) { if (d !== '' && d.length <= 200) head = d; continue; }
      out.push({ bill: bill, page: cPg >= 0 ? ct(row[cPg]) : '', item: it, heading: head, description: d,
        qty: cQ >= 0 ? cn(row[cQ]) : null, unit: cU >= 0 ? ct(row[cU]) : '', rate: rate, amount: amt, remarks: cN >= 0 ? ct(row[cN]) : '' });
    }
    return out;
  }
  /* all bill sheets of a priced-BQ workbook: sheets named B1, B2 ... or "... Priced" (internal pricing); never Prelims, Rate Analysis or Summary */
  function readBQ(cells) {
    var out = [];
    Object.keys(cells || {}).forEach(function (n) {
      var name = s(n);
      if (!/^B\d+[a-z]?$/i.test(name) && !/priced/i.test(name)) return;
      var lines = readBill(cells[n], name.replace(/\s*priced\s*/i, ' ').trim() || name);
      if (lines) out = out.concat(lines);
    });
    return out;
  }
  /* MOE FM OCCM: the measured items are the BQ lines (SSOR selling rates) */
  function occmBQ(rows) {
    return (rows || []).map(function (i) { var q = i.data.qty; return { bill: 'OCCM', page: i.data.page || '', item: i.item, heading: '', description: i.description,
      qty: q, unit: i.unit, rate: i.rate, amount: q != null && i.rate != null ? Math.round(q * i.rate * 100) / 100 : null, remarks: i.data.remarks || '' }; });
  }

  /* a past workbook -> {tender, kind, rows, bq, warnings, errors} */
  function readPast(cells, fileName) {
    var warn = [], err = [], ra = cellsSheet(cells, /^rate\s*analysis$/i), oc = cellsSheet(cells, /^fmoccm/i), rows = null, kind = '';
    if (ra) { rows = readRateAnalysis(ra, warn); kind = 'Rate Analysis'; if (!rows) warn.push('Rate Analysis: header row with "Code" and "Qty / unit" not found'); }
    if ((!rows || !rows.length) && oc) { rows = readOccm(oc, warn); kind = 'FM OCCM (SSOR selling rates)'; }
    if ((ra && noValues(ra)) || (!ra && oc && noValues(oc))) return { tender: tenderOf(fileName), kind: kind, rows: [], bq: [], warnings: warn,
      errors: ['The file keeps its formulas but not their results: open it in Excel, save it, then load it again'] };
    var bq = oc && /OCCM/.test(kind) ? occmBQ(rows) : readBQ(cells);
    if (!ra && !oc && !bq.length) err.push('No "Rate Analysis" sheet (priced-BQ workbook), bill sheets (B1, B2 ...) or "FMOCCM" sheet (FM OCCM cost proposal) in the file');
    else if ((!rows || !rows.length) && !bq.length) err.push('No priced items found');
    else if (!rows || !rows.length) warn.push('No build-ups found: only the ' + bq.length + ' BQ lines are loaded');
    else if (!bq.length && kind === 'Rate Analysis') warn.push('No priced bill sheets (B1, B2 ...) found: only the build-ups are loaded');
    return { tender: tenderOf(fileName), kind: kind || 'BQ lines', rows: rows || [], bq: bq, warnings: warn, errors: err };
  }

  var api = { TABS: TABS, read: read, wrongFile: wrongFile, readTab: readTab, sheetsOf: sheetsOf, headerRow: headerRow, age: age, RES_CODE: RES_CODE,
    cellsOf: cellsOf, workbookCells: workbookCells, formula: formula, readBuildups: readBuildups, readOutputs: readOutputs, readLP: readLP,
    readSettings: readSettings, readModel: readModel, readPast: readPast, readBQ: readBQ, readBill: readBill, tenderOf: tenderOf, BU_CODE: BU_CODE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PricingRead = api;
})(this);
