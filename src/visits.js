/*
 * QS CRM v5.29.0 — FM visit record: job sheets, attendance and inspections per BQ item. Reads a list from Excel, says how an item stands for the month,
 * and turns the records into done / required of a claim line. Pure functions: browser (global Visits) and Node (module.exports).
 */
(function (root) {
  'use strict';
  var KINDS = ['Job sheet', 'Attendance', 'Inspection'];
  var COLS = ['Date', 'Kind', 'Item', 'Bill', 'Building', 'Trade', 'Done', 'Required', 'Result', 'Ref', 'By', 'Link', 'Note'];
  function str(v) { return v == null ? '' : String(v).trim(); }
  function low(v) { return str(v).toLowerCase().replace(/\s+/g, ' '); }
  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '')); return isNaN(n) ? null : n; }
  function trim(x) { return String(Math.round((Number(x) || 0) * 1000) / 1000); }
  function pad(n) { return String(n).padStart(2, '0'); }
  /* 25/11/2026, 25-Nov-26, 2026-11-25, an Excel serial or a Date -> YYYY-MM-DD, '' when it is not a real date */
  function ymd(v) {
    var y, m, d, a; if (v instanceof Date) return isNaN(v) ? '' : v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number') { if (v < 36526 || v > 73050) return ''; var t = new Date(Math.round((v - 25569) * 864e5)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); }
    var s = str(v); if ((a = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) { y = +a[1]; m = +a[2]; d = +a[3]; }
    else if ((a = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s))) { d = +a[1]; m = +a[2]; y = +a[3]; }
    else if ((a = /^(\d{1,2})[\s\-]([a-z]{3})[a-z]*[\s\-,]+(\d{2}|\d{4})$/i.exec(s))) { d = +a[1]; m = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(a[2].toLowerCase()) / 3 + 1; y = +a[3]; if (m % 1 || m < 1) return ''; }
    else return ''; if (y < 100) y += 2000; var z = new Date(y, m - 1, d); return z.getFullYear() === y && z.getMonth() === m - 1 && z.getDate() === d ? y + '-' + pad(m) + '-' + pad(d) : ''; }
  function kindOf(v) { var s = low(v); return !s ? 'Job sheet' : /attend|present|absen/.test(s) ? 'Attendance' : /inspect|check|audit|snag/.test(s) ? 'Inspection' : /job|sheet|service|visit|clean|cut|ppm|mainten|report/.test(s) ? 'Job sheet' : ''; }
  function resultOf(v) { var s = low(v); return !s || /^(pass|passed|ok|good|done|complete|completed|satisfactory|yes|y)$/.test(s) ? 'Pass' : /^(fail|failed|not ok|poor|reject|rejected|not done|unsatisfactory|no|n)$/.test(s) ? 'Fail' : ''; }

  /* items = [{id, label, bill, bldg_no, bldg, description}] ; one row of the list -> the BQ items it is about */
  function match(r, items) {
    var it = low(r.item), b = str(r.bill).toUpperCase(), pl = low(r.building), tr = low(r.trade);
    if (it) { var e = items.filter(function (i) { return low(i.label) === it; }); if (e.length) return e; }
    if (!b && !pl) return [];
    return items.filter(function (i) { if (b && i.bill !== b) return false; if (pl && low(i.bldg_no) !== pl && (/^[\d.]+$/.test(pl) || low(i.bldg).indexOf(pl) < 0)) return false;
      if (tr && low(i.description).indexOf(tr) < 0) return false; return !(it && low(i.letter) !== it && low(i.description).indexOf(it) < 0); }); }

  /* rows of the sheet (header row anywhere in the first 20) -> {visits:[{kind, on_date, result, ref, by_name, file_url, note, items:[{item_id, done, req}]}], bad:[{row, why}], n} */
  function read(rows, items) {
    var H = null, at = -1, i; for (i = 0; i < Math.min(rows.length, 20) && at < 0; i++) { var h = (rows[i] || []).map(low); if (h.indexOf('date') >= 0 && (h.indexOf('item') >= 0 || h.indexOf('bill') >= 0 || h.indexOf('building') >= 0)) { H = h; at = i; } }
    if (at < 0) return null; var C = {}; COLS.forEach(function (c) { C[c.toLowerCase()] = H.indexOf(c.toLowerCase()); });
    var out = { visits: [], bad: [], n: 0 }, K = {};
    for (i = at + 1; i < rows.length; i++) { var q = rows[i] || [], g = function (k) { return C[k] >= 0 ? q[C[k]] : ''; }; if (!q.some(function (v) { return str(v) !== ''; })) continue; out.n++;
      var o = { on_date: ymd(g('date')), kind: kindOf(g('kind')), result: resultOf(g('result')), ref: str(g('ref')).slice(0, 80), by_name: str(g('by')).slice(0, 120), file_url: str(g('link')).slice(0, 500), note: str(g('note')).slice(0, 500) }, done = num(g('done')), req = num(g('required'));
      var why = !o.on_date ? 'the date is not understood: ' + str(g('date')) : !o.kind ? 'kind must be Job sheet, Attendance or Inspection' : !o.result ? 'result must be Pass or Fail' : str(g('done')) !== '' && (done == null || done < 0) ? 'done is not a number' : str(g('required')) !== '' && (req == null || req < 0) ? 'required is not a number'
        : done != null && req != null && done > req ? 'done is more than required' : o.kind === 'Attendance' && (done == null || !req) ? 'attendance needs done and required' : o.file_url && !/^https?:\/\//i.test(o.file_url) ? 'the link must start with https://' : '';
      var L = why ? [] : match({ item: g('item'), bill: g('bill'), building: g('building'), trade: g('trade') }, items); if (!why && !L.length) why = 'no BQ item found for ' + [str(g('item')), str(g('bill')), str(g('building')), str(g('trade'))].filter(Boolean).join(', ');
      if (why) { out.bad.push({ row: i + 1, why: why }); continue; }
      var k = [o.on_date, o.kind, o.result, o.ref, o.by_name, o.file_url, o.note].join('|'), v = K[k]; if (!v) { v = K[k] = Object.assign({ items: [] }, o); out.visits.push(v); }
      L.forEach(function (x) { var had = v.items.filter(function (z) { return z.item_id === x.id; })[0]; if (!had) v.items.push({ item_id: x.id, done: done, req: req }); else if (done != null) { had.done = (had.done || 0) + done; if (req != null) had.req = (had.req || 0) + req; } }); }
    return out;
  }

  /* s = {need, n, done, att, areq, fail_on, bad}: how the item stands. need = visits in the BQ period, 0 / null = one is enough */
  function status(s) {
    if (s.fail_on) return ['fail', 'Failed, not passed again'];
    if (!s.n) return ['none', 'No record'];
    if (+s.areq > 0) return +s.att + 0.0001 < +s.areq ? ['part', trim(s.att) + ' of ' + trim(s.areq) + ' attended'] : ['ok', 'Full attendance'];
    var need = +s.need || 1; return +s.done + 0.0001 < need ? ['part', trim(s.done) + ' of ' + trim(need) + (need === 1 ? ' visit' : ' visits')] : ['ok', trim(s.done) + (+s.done === 1 ? ' visit' : ' visits')]; }
  /* the record as done / required of a monthly claim line; null = nothing to take over */
  function toLine(s) {
    if (!s || !s.n) return null; if (+s.areq > 0) return { req: trim(s.areq), act: trim(Math.min(+s.att, +s.areq)) };
    if (+s.need > 0) return { req: trim(s.need), act: trim(Math.min(+s.done, +s.need)) }; return null; }

  var api = { KINDS: KINDS, COLS: COLS, ymd: ymd, kindOf: kindOf, resultOf: resultOf, match: match, read: read, status: status, toLine: toLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Visits = api;
})(this);
