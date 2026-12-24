/*
 * QS CRM v5.27.0 — read a takeoff list exported from CostX, PlanSwift, Bluebeam or any program (CSV, TXT or Excel): find the header, guess the columns
 * (the user confirms them), read the quantities with their units, and put each takeoff name on a BQ item. Gives the same rows as the Breakdown QTY import.
 * Pure functions. Needs ItemId (itemid.js) and BQTY (bqty-read.js). Browser global Takeoff, Node module.exports.
 */
(function (root) {
  'use strict';
  var ItemId = (typeof require !== 'undefined') ? require('./itemid.js') : root.ItemId;

  function txt(v) { return v == null ? '' : String(v).replace(/\u00a0/g, ' ').trim(); }
  function r3(x) { return Math.round((x + (x < 0 ? -1e-9 : 1e-9)) * 1000) / 1000; }

  /* bytes of a text file -> text: UTF-16 or UTF-8 with or without a mark, else Windows-1252 */
  function decode(buf) {
    var b = new Uint8Array(buf), D = function (e, f) { return new TextDecoder(e, f ? { fatal: true } : undefined).decode(b); };
    if (b[0] === 0xff && b[1] === 0xfe) return D('utf-16le').replace(/^\ufeff/, ''); if (b[0] === 0xfe && b[1] === 0xff) return D('utf-16be').replace(/^\ufeff/, '');
    if (b.length > 3 && b[1] === 0 && b[3] === 0) return D('utf-16le');
    try { return D('utf-8', true).replace(/^\ufeff/, ''); } catch (e) { return D('windows-1252'); }
  }
  /* CSV text -> rows of text. Everything stays text, so an item 2.10 does not become 2.1. Separator: the one that cuts the first lines most evenly */
  function parseCsv(s) {
    s = String(s || '').replace(/\r\n?/g, '\n'); var m = /^sep=(.)\n/i.exec(s), sep = m ? m[1] : ''; if (m) s = s.slice(m[0].length);
    if (!sep) { var best = -1; [',', ';', '\t', '|'].forEach(function (d) { var L = cut(s, d, 25).filter(function (r) { return r.some(txt); }), n = {}, w = 0; L.forEach(function (r) { n[r.length] = (n[r.length] || 0) + 1; }); Object.keys(n).forEach(function (k) { if (+k > 1) w = Math.max(w, n[k] * Math.min(+k, 12)); }); if (w > best) { best = w; sep = d; } }); }
    return cut(s, sep, 0);
  }
  function cut(s, sep, max) {
    var R = [], r = [], c = '', q = false, i = 0, n = s.length;
    for (; i < n; i++) { var ch = s[i];
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"' && !c.trim()) { q = true; c = ''; } else if (ch === sep) { r.push(c); c = ''; }
      else if (ch === '\n') { r.push(c); R.push(r); r = []; c = ''; if (max && R.length >= max) return R; } else c += ch; }
    if (c || r.length) { r.push(c); R.push(r); } return R;
  }

  /* the fields a line can have: key, name for the user, header words that mean it (first match wins, best word first) */
  var FIELDS = [
    ['ref', 'BQ item or takeoff name', [/^(bq|boq)\s*(item)?\s*(ref|no|id)?\.?$/, /^item\s*(ref|no|code|id)\.?$/, /^(code|ref|reference|item)\.?$/, /^(subject|label)$/, /^(item\s*)?name$/, /^(dimension\s*group|group)(\s*name)?$/]],
    ['desc', 'Description', [/^(item\s*)?description$/, /^desc\.?$/, /^comments?$/, /^(item\s*)?name$/, /^label$/]],
    ['qty', 'Quantity', [/^(total\s*)?(qty|quantity)$/, /^(takeoff|take-off|measured)\s*(qty|quantity)?$/, /^measurement$/, /^(qty|quantity)\b/, /^total$/, /^(area|length|volume|count)$/]],
    ['unit', 'Unit', [/^(units?|uom|u\/m)$/, /^(unit\s*of\s*measure(ment)?)$/, /^(measurement|qty|quantity)\s*units?$/, /\bunits?$/]],
    ['nos', 'Times (nos)', [/^(nos?|times|multiplier|repeat)\.?$/]],
    ['l', 'Length', []], ['w', 'Width', []], ['h', 'Height or depth', []],
    ['level', 'Level or drawing', [/^(level|floor|storey)$/, /^(page\s*(label|name)?|sheet(\s*name)?|drawing(\s*(name|no\.?))?|plan)$/]],
    ['loc', 'Location', [/^(location|room|zone|space|area\s*name|folder|building)$/, /^layer$/]],
    ['remark', 'Remark', [/^(remarks?|notes?|status)$/]], ['by', 'Measured by', [/^(author|measured\s*by|user|estimator)$/]], ['date', 'Date', [/^(date|created|creation\s*date|modified)$/]]];
  function norm(v) { return txt(v).toLowerCase().replace(/[_\s]+/g, ' ').replace(/\s*[:*]$/, '').replace(/\s*\((bnd|b\$|metric)\)$/, ''); }
  function mapOf(head) { var H = head.map(norm), used = {}, M = {};
    FIELDS.forEach(function (f) { for (var p = 0; p < f[2].length && M[f[0]] == null; p++) for (var i = 0; i < H.length; i++) if (H[i] && !used[i] && f[2][p].test(H[i])) { M[f[0]] = i; used[i] = 1; break; } });
    return M; }
  /* header row, columns with a name, guessed columns and program */
  function guess(rows) {
    var best = { row: -1, score: 0, map: {} };
    for (var r = 0; r < Math.min(rows.length, 40); r++) { var M = mapOf(rows[r] || []), k = Object.keys(M).length, sc = k + (M.qty != null ? 3 : 0) + (M.ref != null || M.desc != null ? 2 : 0); if (k >= 2 && sc > best.score) best = { row: r, score: sc, map: M }; }
    var w = 0; rows.slice(0, 200).forEach(function (x) { w = Math.max(w, x.length); }); var head = best.row >= 0 ? rows[best.row] : [], cols = [], all = head.map(norm).join('|');
    for (var i = 0; i < w; i++) cols.push(txt(head[i]) || 'Column ' + (i + 1));
    var src = /page label|markup|\bsubject\b/.test(all) ? 'Bluebeam' : /dimension group|\buom\b/.test(all) ? 'CostX' : /takeoff|take-off/.test(all) ? 'PlanSwift' : '';
    return { row: best.row, cols: cols, map: best.map, source: src };
  }

  /* units: the app's own way of writing them; feet and yards become metres */
  var UNITS = { m: 'm', lm: 'm', rm: 'm', metre: 'm', metres: 'm', meter: 'm', meters: 'm', m2: 'm2', sqm: 'm2', 'sq m': 'm2', 'square metres': 'm2', 'square meters': 'm2', m3: 'm3', cum: 'm3', 'cu m': 'm3', cbm: 'm3', 'cubic metres': 'm3', 'cubic meters': 'm3',
    no: 'No', nos: 'No', nr: 'No', ea: 'No', each: 'No', count: 'No', pc: 'No', pcs: 'No', kg: 'kg', t: 't', tonne: 't', tonnes: 't', mm: 'mm', set: 'Set', sets: 'Set', ls: 'LS', item: 'Item' };
  var IMP = { ft: ['m', 0.3048], feet: ['m', 0.3048], lf: ['m', 0.3048], "'": ['m', 0.3048], sf: ['m2', 0.09290304], sqft: ['m2', 0.09290304], 'sq ft': ['m2', 0.09290304], ft2: ['m2', 0.09290304], cf: ['m3', 0.028316846592], 'cu ft': ['m3', 0.028316846592], ft3: ['m3', 0.028316846592],
    yd: ['m', 0.9144], sy: ['m2', 0.83612736], 'sq yd': ['m2', 0.83612736], yd2: ['m2', 0.83612736], cy: ['m3', 0.764554857984], 'cu yd': ['m3', 0.764554857984], yd3: ['m3', 0.764554857984] };
  function unit(u) { var k = txt(u).toLowerCase().replace(/²/g, '2').replace(/³/g, '3').replace(/\^/g, '').replace(/\./g, ' ').replace(/\s+/g, ' ').trim(); if (IMP[k]) return { unit: IMP[k][0], f: IMP[k][1] }; return { unit: UNITS[k] || txt(u), f: 1 }; }
  /* "1,234.50 m2" -> 1234.5 and m2; "(12)" and "-12" are minus; null when it is not a number */
  function qty(v) {
    if (typeof v === 'number') return isFinite(v) ? { n: v, u: '' } : null; var s = txt(v), neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1).trim();
    var m = /^([+-]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?)\s*(.*)$/.exec(s); if (!m || !/\d/.test(m[1])) return null; if (m[2] !== "'" && (/^[\d,.'"\-\/]/.test(m[2]) || /\s\d/.test(m[2]))) return null; var n = Number(m[1].replace(/[,\s]/g, '')); return isFinite(n) ? { n: neg ? -n : n, u: m[2].trim() } : null;
  }
  function isTotal(s) { return /^(grand\s*|sub\s*-?\s*)?totals?\b/i.test(s); }

  /* rows below the header -> lines. nums = the same table with real numbers (Excel), optional. Lines with no quantity are counted, not guessed */
  function read(rows, g, M, opts) {
    opts = opts || {}; var L = [], out = { lines: L, noqty: 0, totals: 0, zero: 0, converted: 0, issues: [] }, nums = opts.nums, at = function (r, f) { return M[f] == null || M[f] === '' ? '' : txt((rows[r] || [])[M[f]]); };
    var num = function (r, f) { if (M[f] == null || M[f] === '') return null; var v = nums && nums[r] ? nums[r][M[f]] : null; return qty(typeof v === 'number' ? v : (rows[r] || [])[M[f]]); };
    for (var r = g.row + 1; r < rows.length; r++) {
      if (!(rows[r] || []).some(txt)) continue; var ref = at(r, 'ref'), desc = at(r, 'desc'); if (isTotal(ref) || (!ref && isTotal(desc))) { out.totals++; continue; }
      var q = num(r, 'qty'), d = ['nos', 'l', 'w', 'h'].map(function (f) { var x = num(r, f); return x ? x.n : null; }), dims = d.slice(1).filter(function (x) { return x != null; }), n;
      if (!q && at(r, 'qty')) { out.issues.push('Row ' + (r + 1) + ': the quantity \u201c' + at(r, 'qty').slice(0, 30) + '\u201d is not a number'); continue; }
      if (q) n = q.n; else if (dims.length || d[0] != null) n = dims.reduce(function (a, b) { return a * b; }, d[0] == null ? 1 : d[0]); else { out.noqty++; continue; }
      if (!ref && !desc) { out.issues.push('Row ' + (r + 1) + ': a quantity with no name'); continue; } if (!n) { out.zero++; continue; }
      var u = unit(at(r, 'unit') || (q ? q.u : '')); if (u.f !== 1) { out.converted++; }
      L.push({ row: r + 1, name: ref || desc, ref_raw: ref, description: desc && desc !== ref ? desc : '', level: at(r, 'level'), location: at(r, 'loc'), unit: u.unit, nos: q || u.f !== 1 ? null : d[0], l: q || u.f !== 1 ? null : d[1], w: q || u.f !== 1 ? null : d[2], h: q || u.f !== 1 ? null : d[3], qty: r3(n * u.f), remark: at(r, 'remark'), measured_by: at(r, 'by'), measured_date: at(r, 'date') });
    }
    return out;
  }
  /* the same name, unit and place as one line */
  function group(L) { var K = {}, O = []; L.forEach(function (x) { var k = [x.name, x.description, x.unit, x.level, x.location].join('\u0001'), o = K[k]; if (!o) { o = K[k] = Object.assign({}, x, { count: 0, qty: 0, nos: null, l: null, w: null, h: null }); O.push(o); } o.count++; o.qty = r3(o.qty + x.qty); if (o.count > 1) o.row = String(o.row).split(' ')[0] + ' +' + (o.count - 1); }); return O; }
  /* the different names in the takeoff, biggest number of lines first */
  function names(L) { var K = {}; L.forEach(function (x) { var k = x.name + '\u0001' + x.unit, o = K[k] || (K[k] = { key: k, name: x.name, desc: x.description, unit: x.unit, n: 0, qty: 0 }); o.n += x.count || 1; o.qty = r3(o.qty + x.qty); if (!o.desc) o.desc = x.description; }); return Object.keys(K).map(function (k) { return K[k]; }); }

  /* the item a name points to: the reference itself, or one at its start ("B2.1.A Concrete footings") */
  function find(name, scheme, known) {
    var one = function (s) { var r = ItemId.resolve(s, scheme, known), ok = r.ids.filter(function (i) { return known.has(i); }); return ok.length === 1 && !r.unmatched.length ? ok[0] : ''; }, s = txt(name);
    if (known.has(s)) return s; if (!/\d/.test(s)) return ''; var h = one(s); if (h) return h;
    var t = s.split(/\s+[-\u2013:]\s+|\s+/); for (var k = Math.min(3, t.length - 1); k >= 1; k--) { h = one(t.slice(0, k).join(' ').replace(/[-:,]$/, '')); if (h) return h; } return '';
  }
  function words(s) { return txt(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length > 2 && !/^(the|and|for|with|including|incl|not|all|per)$/.test(w); }); }
  /* a BQ item with nearly the same words and the same unit: shown as a suggestion only, never chosen by itself */
  function alike(n, items, unitKey) { var a = words(n.name + ' ' + n.desc), best = null, bs = 0; if (a.length < 2) return ''; items.forEach(function (b) { if (n.unit && b.unit && unitKey(n.unit) !== unitKey(b.unit)) return; var w = words((b.heading || '') + ' ' + b.description), hit = a.filter(function (x) { return w.indexOf(x) >= 0; }).length, s = hit / Math.max(a.length, 1); if (hit >= 2 && s > bs) { bs = s; best = b.item_id; } }); return bs >= 0.6 ? best : ''; }
  /* before = {name: item_id} from the measure sets saved earlier */
  function assign(N, scheme, items, before, unitKey) { var known = new Set(items.map(function (b) { return b.item_id; })); before = before || {};
    return N.map(function (n) { var id = before[n.name] && known.has(before[n.name]) ? before[n.name] : '', how = id ? 'before' : ''; if (!id) { id = find(n.name, scheme, known); if (id) how = 'ref'; } return Object.assign({}, n, { id: id, how: how, hint: id ? '' : alike(n, items, unitKey) }); }); }
  /* what earlier imports chose for each name (only where it was always the same item) */
  function memory(rows) { var M = {}; (rows || []).forEach(function (r) { var k = txt(r.item_ref_raw); if (!k || !r.item_id || r.match_status !== 'Matched') return; if (!(k in M)) M[k] = r.item_id; else if (M[k] !== r.item_id) M[k] = ''; }); Object.keys(M).forEach(function (k) { if (!M[k]) delete M[k]; }); return M; }
  /* lines + chosen items -> rows as the Breakdown QTY import saves them. pick = {key: item_id | '' | '-'}; '-' leaves the name out */
  function rows(L, pick, items, unitKey) { var U = {}, S = { Matched: 0, Shared: 0, Unmatched: 0, 'VO?': 0, unitWarn: 0, left: 0 }, O = []; items.forEach(function (b) { U[b.item_id] = b.unit; });
    L.forEach(function (x) { var id = pick[x.name + '\u0001' + x.unit] || ''; if (id === '-') { S.left++; return; } var note = ''; if (id && x.unit && U[id] && unitKey(x.unit) !== unitKey(U[id])) { note = 'Unit ' + x.unit + ' vs BQ ' + U[id]; S.unitWarn++; } S[id ? 'Matched' : 'Unmatched']++;
      O.push({ item_ref_raw: x.name, item_id: id, match_status: id ? 'Matched' : 'Unmatched', level: x.level, location: x.location, description: x.description || x.name, unit: x.unit, nos: x.nos, l: x.l, w: x.w, h: x.h, qty: x.qty, remark: [x.remark, note || (id ? '' : 'No BQ item chosen')].filter(Boolean).join(' | '), measured_by: x.measured_by, measured_date: x.measured_date, source_row: 'row ' + x.row }); });
    return { rows: O, stats: S }; }

  var api = { FIELDS: FIELDS, decode: decode, parseCsv: parseCsv, guess: guess, unit: unit, qty: qty, read: read, group: group, names: names, find: find, assign: assign, memory: memory, rows: rows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Takeoff = api;
})(this);
