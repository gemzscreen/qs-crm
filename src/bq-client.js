/*
 * QS CRM v5.44.0 — our rates in the client's own blank BQ (.xlsx / .xlsm). Used by estimate.html.
 *  plan(wb, lines, opts): finds the row of every estimate line in the client's file, and the empty page, bill and summary totals.
 *  write(bytes, edits, CFB): puts the values into the cells of the original file and touches nothing else (layout, logos, print set-up, macros stay).
 *  flat(lines, withRates): one flat table for CostX or another estimating program.
 * Only the rate and the amount of a line are ever read here: no net cost, build-up, supplier or margin can reach a client file.
 */
(function (root) {
  'use strict';
  var R = (typeof require !== 'undefined') ? require('./bq-read.js') : root.BQRead;
  function str(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function r2(n) { return Math.round((n + (n < 0 ? -1 : 1) * 1e-9) * 100) / 100; }
  function same(a, b) { var k = function (s) { return str(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }; return k(a) === k(b); }
  function colName(c) { var s = ''; c++; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - 1 - m) / 26; } return s; }
  function addr(r, c) { return colName(c) + (r + 1); }
  function unit(u) { return R.normUnit(u).toLowerCase(); }
  function q(n) { return "'" + n.replace(/'/g, "''") + "'"; }

  /* the cell of a merged block that holds the value */
  function anchor(ws, r, c) { var m = (ws['!merges'] || []).filter(function (x) { return r >= x.s.r && r <= x.e.r && c >= x.s.c && c <= x.e.c; })[0]; return m ? { r: m.s.r, c: m.s.c } : { r: r, c: c }; }

  var FWD = /brought\s*(forward|over|fwd)|\bb\s*\/\s*f\b/i, PAGE = /(page|sub)[\s-]*total|to(tal)?\s+(of|for|on)\s+(this\s+)?page|to\s+collection|carried\s*(forward|over|fwd)|\bc\s*\/\s*f\b|jumlah\s+(muka|kecil)/i,
    BILL = /to\s+(the\s+)?(general\s+|main\s+|final\s+|tender\s+)?summary|total\s+(of|for)\s+(the\s+)?bill|bill\s+no\.?\s*\d+\s+total|^total\b|grand\s+total|tender\s+(sum|price|total)|jumlah/i, COLL = /^(from\s+)?page\s*(no\.?)?\s*[\w./-]*\d[\w./-]*$/i;

  function plan(wb, lines, opts) {
    var X = opts.XLSX, enc = X.utils.encode_cell, bq = R.readBQ(wb, { XLSX: X, scheme: opts.scheme || undefined }), by = {}, out = { edits: [], done: 0, blank: [], missing: [], extra: [], diff: [], held: [], totals: [], hand: [], sum: 0, issues: bq.issues, norate: [], cols: {} };
    bq.items.forEach(function (x) { by[x.item_id] = x; });
    var rows = {}, heads = {}, vals = {}, qty = {};
    wb.SheetNames.forEach(function (n) { rows[n] = R.grid(wb.Sheets[n], X); vals[n] = {}; });
    var used = {}, inFile = {};
    bq.items.forEach(function (x) { var k = x.source.lastIndexOf('!'); inFile[x.item_id] = { sheet: x.source.slice(0, k), r: Number(x.source.slice(k + 1)) - 1, x: x }; });
    function cell(n, r, c) { return wb.Sheets[n][enc({ r: r, c: c })]; }
    function put(n, r, c, v, f, why) { var a = anchor(wb.Sheets[n], r, c), old = cell(n, a.r, a.c), e = { sheet: n, r: a.r, c: a.c, v: v, f: f || '', why: why || '' };
      if (old && old.f) { if (why === 'rate') { out.held.push(n + '!' + addr(a.r, a.c)); return; } e.keep = true; } out.edits.push(e); vals[n][a.r] = v; }
    lines.forEach(function (l) {
      var at = inFile[l.item_id]; if (!at) { out.missing.push(l); return; }
      used[l.item_id] = 1; var n = at.sheet, h = heads[n] || (heads[n] = R.findHeader(rows[n]));
      if (h.rate == null || h.amount == null) { if (out.norate.indexOf(n) < 0) out.norate.push(n); return; }
      var u0 = unit(at.x.unit), u1 = unit(l.unit), q0 = at.x.qty, q1 = l.qty == null ? null : Number(l.qty), d = [];
      if (u0 !== u1) d.push('unit ' + (at.x.unit || 'blank') + ' in the file, ' + (l.unit || 'blank') + ' in the estimate');
      if (q0 != null && q1 != null && Math.abs(q0 - q1) > 0.0005) d.push('quantity ' + q0 + ' in the file, ' + q1 + ' in the estimate');
      if (!same(at.x.description, l.description)) d.push('different description');
      if (d.length) out.diff.push({ id: l.item_id, at: n + '!' + (at.r + 1), why: d.join('; ') });
      if (l.rate == null) { out.blank.push(l); return; }
      var qc = cell(n, at.r, h.qty), numQ = qc && qc.t === 'n' && typeof qc.v === 'number', fileQ = numQ ? qc.v : (q0 == null ? 1 : q0), rate = Number(l.rate), amt = r2(fileQ * rate), qa = anchor(wb.Sheets[n], at.r, h.qty);
      put(n, at.r, h.rate, rate, '', 'rate'); put(n, at.r, h.amount, amt, numQ ? 'ROUND(' + addr(qa.r, qa.c) + '*' + addr(at.r, h.rate) + ',2)' : '', 'amount');
      out.done++; out.sum = r2(out.sum + amt);
    });
    bq.items.forEach(function (x) { if (!used[x.item_id]) out.extra.push({ id: x.item_id, at: x.source, description: x.description }); });

    /* totals: a page total adds the rows above it; a page that starts with "brought forward" runs on; a collection lists the page totals; a bill total adds the collection or the pages */
    var bill = {}, order = [];
    function total(n, r, c, v, f, label) { var o = cell(n, r, c); if (o && (o.f || typeof o.v === 'number')) { if (o.f) { vals[n][r] = v; out.edits.push({ sheet: n, r: r, c: c, v: v, f: '', keep: true, why: 'total' }); } return; }
      if (opts.totals === false) { out.hand.push({ at: n + '!' + addr(r, c), text: label }); return; } put(n, r, c, v, f, 'total'); out.totals.push({ at: n + '!' + addr(r, c), text: label, f: f, v: v }); }
    Object.keys(heads).forEach(function (n) {
      var h = heads[n], c = h && h.amount; if (c == null) return; order.push(n);
      var A = colName(c), from = h.row + 1, pages = [], coll = [], last = null, run = false, end = null;
      var isItem = {}; bq.items.forEach(function (x) { var k = x.source.lastIndexOf('!'); if (x.source.slice(0, k) === n) isItem[Number(x.source.slice(k + 1)) - 1] = 1; });
      rows[n].forEach(function (row, r) {
        if (r <= h.row || isItem[r] || end != null) return;
        var tx = str((row || []).filter(function (v, i) { return typeof v === 'string' && i !== c; }).join(' ')); if (!tx) return;
        if (R.findHeader([row])) { from = r + 1; return; }
        var sumUp = function () { var s = 0; for (var k = from; k < r; k++) { if (vals[n][k] != null) s += vals[n][k]; else { var o = cell(n, k, c); if (o && typeof o.v === 'number') s += o.v; } } return r2(s); };
        if (FWD.test(tx)) { if (last != null) { total(n, r, c, vals[n][last], A + (last + 1), tx); from = r; run = true; } else out.hand.push({ at: n + '!' + addr(r, c), text: tx }); return; }
        if (COLL.test(tx) && pages.length) { coll.push({ r: r, tx: tx }); return; }
        var isBill = BILL.test(tx) && !(PAGE.test(tx) && !/summary/i.test(tx)), any = false; for (var k = from; k < r; k++) if (vals[n][k] != null && isItem[k]) any = true;
        if (isBill) {
          if (coll.length && !any) {
            if (coll.length !== pages.length) { coll.forEach(function (x) { out.hand.push({ at: n + '!' + addr(x.r, c), text: x.tx }); }); out.hand.push({ at: n + '!' + addr(r, c), text: tx }); return; }
            coll.forEach(function (x, i) { total(n, x.r, c, vals[n][pages[i]], A + (pages[i] + 1), x.tx); });
            total(n, r, c, r2(coll.reduce(function (s, x) { return s + (vals[n][x.r] || 0); }, 0)), 'SUM(' + addr(coll[0].r, c) + ':' + addr(coll[coll.length - 1].r, c) + ')', tx);
          } else if (any || !pages.length) { var extraP = run ? [] : pages; total(n, r, c, r2(sumUp() + extraP.reduce(function (s, p) { return s + vals[n][p]; }, 0)), 'SUM(' + A + (from + 1) + ':' + A + r + ')' + extraP.map(function (p) { return '+' + A + (p + 1); }).join(''), tx); }
          else if (run) total(n, r, c, vals[n][last], A + (last + 1), tx);
          else total(n, r, c, r2(pages.reduce(function (s, p) { return s + vals[n][p]; }, 0)), pages.map(function (p) { return A + (p + 1); }).join('+'), tx);
          end = r; bill[n] = { r: r, c: c }; return;
        }
        if (PAGE.test(tx) && any) { total(n, r, c, sumUp(), 'SUM(' + A + (from + 1) + ':' + A + r + ')', tx); if (vals[n][r] == null) vals[n][r] = sumUp(); pages.push(r); last = r; from = r + 1; }
      });
    });
    /* the summary sheet: "Bill No. 2 …" takes the total of that bill, the last line adds them */
    wb.SheetNames.forEach(function (n) {
      if (heads[n] || !/summary|ringkasan/i.test(n)) return; var c = null, hr = 0, got = [];
      rows[n].slice(0, 30).some(function (row, r) { return (row || []).some(function (v, i) { if (/^(amount|total|jumlah|b\$|sum)/i.test(str(v)) && (row || []).some(function (w) { return /^(description|bill|item|particulars|keterangan|section|no\.?)/i.test(str(w)); })) { c = i; hr = r; return true; } return false; }); });
      if (c == null) { out.hand.push({ at: n, text: 'summary: no amount column found' }); return; }
      rows[n].forEach(function (row, r) {
        if (r <= hr) return; var tx = str((row || []).filter(function (v, i) { return v != null && i !== c; }).join(' ')); if (!tx) return;
        var m = tx.match(/\bbill\s*(?:no\.?)?\s*(\d+)/i) || tx.match(/^b(\d+)\b/i), s = m && order.filter(function (o) { var k = o.match(/(\d+)/); return k && Number(k[1]) === Number(m[1]); })[0];
        if (m && s && bill[s]) { var v = vals[s][bill[s].r]; if (v == null) { var o = cell(s, bill[s].r, bill[s].c); v = o && o.v; } total(n, r, c, v, q(s) + '!' + addr(bill[s].r, bill[s].c), tx); got.push(r); }
        else if (/total|tender\s+(sum|price)|jumlah/i.test(tx) && got.length) { total(n, r, c, r2(got.reduce(function (a, k) { return a + (vals[n][k] || 0); }, 0)), 'SUM(' + addr(got[0], c) + ':' + addr(got[got.length - 1], c) + ')', tx); got = []; }
        else if (m) out.hand.push({ at: n + '!' + addr(r, c), text: tx });
      });
    });
    out.bq = bq; return out;
  }

  /* ---------- the file itself ---------- */
  function dec(b) { return new TextDecoder('utf-8').decode(b instanceof Uint8Array ? b : new Uint8Array(b)); }
  function attr(s, k) { var m = s.match(new RegExp('(?:^|\\s)' + k + '="([^"]*)"')); return m ? m[1] : null; }
  function xe(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function un(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(n); }).replace(/&amp;/g, '&'); }
  function col(a) { var n = 0; a.replace(/\d+/, '').split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n - 1; }
  var ODD = 'This Excel file is written in a form that cannot be filled safely. Use the clean client copy instead, or open it in Excel and save it again as .xlsx.';

  function write(bytes, edits, CFB) {
    var z = CFB.read(bytes, { type: 'array' }), find = function (p) { return CFB.find(z, '/' + p); }, get = function (p) { var f = find(p); if (!f) throw new Error(ODD); return dec(f.content); };
    var set = function (p, s) { var f = find(p), b = new TextEncoder().encode(s); f.content = b; f.size = b.length; };
    var wbx = get('xl/workbook.xml'), rel = get('xl/_rels/workbook.xml.rels'), paths = {};
    (wbx.match(/<sheet\b[^>]*>/g) || []).forEach(function (s) { var id = attr(s, 'r:id'), t = (rel.match(/<Relationship\b[^>]*>/g) || []).filter(function (x) { return attr(x, 'Id') === id; })[0]; if (t) { t = attr(t, 'Target'); paths[un(attr(s, 'name'))] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); } });
    /* a cell with the General format gets a copy of its own style with #,##0.00 */
    var sty = get('xl/styles.xml'), xfm = sty.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/); if (!xfm) throw new Error(ODD);
    var xfs = xfm[1].match(/<xf\b[^>]*?\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g) || [], made = {};
    function money(s) { s = Number(s) || 0; if (made[s] != null) return made[s]; var x = xfs[s] || xfs[0] || '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
      if (Number(attr(x, 'numFmtId') || 0) !== 0) return (made[s] = s);
      var y = x.replace(/^<xf\b([^>]*?)(\/?)>/, function (_, a, e) { return '<xf' + a.replace(/\s(numFmtId|applyNumberFormat)="[^"]*"/g, '') + ' numFmtId="4" applyNumberFormat="1"' + e + '>'; }); xfs.push(y); return (made[s] = xfs.length - 1); }
    var per = {}; edits.forEach(function (e) { (per[e.sheet] = per[e.sheet] || {}); (per[e.sheet][e.r] = per[e.sheet][e.r] || {})[e.c] = e; });
    Object.keys(per).forEach(function (n) {
      var p = paths[n]; if (!p) throw new Error(ODD); var x = get(p), want = per[n];
      function newCell(e, s) { return '<c r="' + addr(e.r, e.c) + '" s="' + money(s) + '">' + (e.f ? '<f>' + xe(e.f) + '</f>' : '') + '<v>' + e.v + '</v></c>'; }
      function row(r, body) {
        var W = want[r], todo = Object.keys(W).map(Number).sort(function (a, b) { return a - b; }), out = '', cells = body.match(/<c\b[^>]*?\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []; if (body.trim() && !cells.length) throw new Error(ODD);
        cells.forEach(function (c) {
          var head = c.match(/^<c\b([^>]*?)\/?>/)[1], a = attr(head, 'r'); if (!a) throw new Error(ODD); var k = col(a);
          while (todo.length && todo[0] < k) { out += newCell(W[todo.shift()], 0); }
          if (todo.length && todo[0] === k) { var e = W[todo.shift()];
            var f = c.match(/<f\b[^>]*?\/>|<f\b[^>]*>[\s\S]*?<\/f>/);   // a formula of the client is never replaced, only its shown value
            if (e.keep || f) { out += '<c' + head.replace(/\st="[^"]*"/, '').replace(/\s+$/, '') + '>' + (f ? f[0] : '') + '<v>' + e.v + '</v></c>'; }
            else out += newCell(e, attr(head, 's')); return; }
          out += c; });
        todo.forEach(function (k) { if (!W[k].keep) out += newCell(W[k], 0); }); return out;
      }
      var sd = x.match(/<sheetData\s*\/>|<sheetData>([\s\S]*?)<\/sheetData>/); if (!sd) throw new Error(ODD);
      var need = Object.keys(want).map(Number).sort(function (a, b) { return a - b; }), fresh = function (r) { return '<row r="' + (r + 1) + '">' + row(r, '') + '</row>'; };
      var body = (sd[1] || '').replace(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, function (all, at, _e, inner) {
        var r = attr(at, 'r'), pre = ''; if (r == null) throw new Error(ODD); r = Number(r) - 1;
        while (need.length && need[0] < r) pre += fresh(need.shift());   // rows the file leaves out because they were empty
        if (need[0] !== r) return pre + all; need.shift(); return pre + '<row' + at.replace(/\sspans="[^"]*"/, '') + '>' + row(r, inner || '') + '</row>'; });
      need.forEach(function (r) { body += fresh(r); });
      x = x.replace(sd[0], function () { return '<sheetData>' + body + '</sheetData>'; });
      set(p, x);
    });
    set('xl/styles.xml', sty.replace(xfm[0], xfm[0].replace(/^<cellXfs\b[^>]*>/, '<cellXfs count="' + xfs.length + '">').replace(xfm[1], function () { return xfs.join(''); })));
    if (/<calcPr\b/.test(wbx)) wbx = wbx.replace(/<calcPr\b([^>]*?)\/>/, function (_, a) { return '<calcPr' + a.replace(/\sfullCalcOnLoad="[^"]*"/, '') + ' fullCalcOnLoad="1"/>'; });
    else wbx = wbx.replace(/(<\/definedNames>|<\/sheets>)(?![\s\S]*<\/definedNames>)/, '$1<calcPr calcId="0" fullCalcOnLoad="1"/>');
    set('xl/workbook.xml', wbx);
    var o = CFB.write(z, { fileType: 'zip', type: 'array', compression: true }); return o instanceof Uint8Array ? o : new Uint8Array(o);
  }

  /* one flat table: bill and heading rows carry a code and a description only */
  function flat(lines, rates) {
    var out = [['Code', 'Item ID', 'Description', 'Quantity', 'Unit'].concat(rates ? ['Rate', 'Amount'] : [])], b = null, h = null, bi = 0, hi = 0, li = 0, pad = rates ? ['', ''] : [];
    lines.forEach(function (l) {
      if (l.bill !== b) { b = l.bill; bi++; hi = 0; h = null; out.push([String(bi), l.bill || '', 'BILL ' + String(l.bill || bi).replace(/^B(?=\d)/, ''), '', ''].concat(pad)); }
      var t = str(l.heading) || 'General'; if (t !== h) { h = t; hi++; li = 0; out.push([bi + '.' + hi, '', t, '', ''].concat(pad)); } li++;
      out.push([bi + '.' + hi + '.' + li, l.item_id, str(l.description), l.qty == null ? 1 : Number(l.qty), l.unit || ''].concat(rates ? [l.rate == null ? '' : Number(l.rate), l.rate == null ? '' : r2((l.qty == null ? 1 : Number(l.qty)) * Number(l.rate))] : []));
    });
    return out;
  }

  var api = { plan: plan, write: write, flat: flat, r2: r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BQClient = api;
})(this);
