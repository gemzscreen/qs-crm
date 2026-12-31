/*
 * QS CRM v5.21.0 — FM claim workbook check: reads a monthly claim workbook (Cover Letter, Summary of Claim, Summary Bill sheets, AttachmentA)
 * and lists what does not agree inside the workbook, with the claim in the CRM and with the earlier claims.
 * Pure functions: rows in, findings out. Works in the browser (global FmCheck) and in Node (module.exports). Nothing is changed in the file or the CRM.
 */
(function (root) {
  'use strict';

  var MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function str(v) { return v == null ? '' : String(v).trim(); }
  function txt(v) { return str(v).replace(/\s+/g, ' '); }
  function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
  function near(a, b, t) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) <= (t == null ? 0.011 : t); }
  function num(v) { if (v === '' || v == null || v instanceof Date) return null; if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/[,\s]/g, '').replace(/^(B?\$|BND)/i, ''), m = /^\((.*)\)$/.exec(s); if (m) s = '-' + m[1]; return s !== '' && !isNaN(Number(s)) ? Number(s) : null; }
  function num4(v) { var n = num(v); return n == null ? '' : String(Math.round(n * 10000) / 10000); }
  function money(x) { var n = r2(x), a = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '-' : '') + a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + a[1]; }
  function monLabel(p) { var m = /^(\d{4})-(\d{2})/.exec(p || ''); return m ? MON[+m[2] - 1].slice(0, 3).replace(/^./, function (c) { return c.toUpperCase(); }) + ' ' + m[1] : str(p); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  /* the items of AttachmentA. Columns A item, B description, E ref, F unit, G rate, H quantity, I tendered amount; the same reader is used for the BQ import, so
     the item labels here are the labels of the FM BQ in the CRM. cols = {prev, cur, todate} columns of the amounts done (0-based) or null */
  function items(rows, cols) {
    var bill = '', bn = '', bname = '', out = [], seen = {}, names = {}, total = null;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || [], a = str(r[0]), b = str(r[1]), e = txt(r[4]), f = str(r[5]);
      if (/^total$/i.test(b) || /^claim no/i.test(a)) { if (cols && /^total$/i.test(b)) total = { prev: num(r[cols.prev]), cur: num(r[cols.cur]), todate: num(r[cols.todate]) }; break; }
      if (/^[A-Z]\d{1,2}$/.test(a) && b && !e) { bill = a; bn = ''; bname = ''; if (!names[a]) names[a] = txt(b); continue; }
      if (/^\d+(\.\d+)*$/.test(a) && b && !e) { bn = a; bname = txt(b); continue; }
      var m = /^([A-Z]\d{1,2})\//.exec(e); if (!m || !(a || b) || !(f || a)) continue;
      if (m[1] !== bill) { bill = m[1]; bn = ''; bname = ''; }
      var lt = a || ((/^(\d+)\./.exec(b) || [])[1] || ''), ref = e;
      if (!/[A-Z]$/.test(e.split('/').pop())) ref = [e, bn, lt].filter(Boolean).join(' ');
      seen[ref] = (seen[ref] || 0) + 1; if (seen[ref] > 1) ref += ' (' + seen[ref] + ')';
      var o = { bill: bill, ref: ref, page: (/^([A-Z]\d{1,2}\/\d+)/.exec(e) || [])[1] || bill, bldg_no: bn, bldg: bname, letter: lt, description: txt(b || a).slice(0, 1000), unit: f,
        rate: num4(r[6]), qty: num4(r[7]), amount: num4(r[8]) };
      if (cols) { o.prev = num(r[cols.prev]) || 0; o.cur = num(r[cols.cur]) || 0; o.todate = num(r[cols.todate]) || 0; o.row = i + 1; }
      out.push(o);
    }
    var res = { rows: out, bills: names }; if (cols) res.total = total; return res;
  }

  /* amount in words -> number ("SIX THOUSAND ... DOLLARS AND THIRTY-FOUR CENTS ONLY", "BRUNEI DOLLARS TEN AND CENTS FIVE ONLY", "BRUNEI DOLLARS TEN AND FIVE CENTS ONLY", "... AND 34/100"); null = not understood */
  var W = { ZERO: 0, ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16, SEVENTEEN: 17,
    EIGHTEEN: 18, NINETEEN: 19, TWENTY: 20, THIRTY: 30, FORTY: 40, FOURTY: 40, FIFTY: 50, SIXTY: 60, SEVENTY: 70, EIGHTY: 80, NINETY: 90 };
  function wordsInt(L) { var tot = 0, cur = 0, any = false;
    for (var i = 0; i < L.length; i++) { var w = L[i]; if (w === 'AND' || w === 'A') continue;
      if (W[w] != null) { cur += W[w]; any = true; } else if (w === 'HUNDRED') { cur = (cur || 1) * 100; any = true; }
      else if (w === 'THOUSAND' || w === 'MILLION') { tot += (cur || 1) * (w === 'MILLION' ? 1e6 : 1e3); cur = 0; any = true; } else return null; }
    return any ? tot + cur : null; }
  /* cents are one number up to 99 ("FIFTY", "FORTY ONE"); anything else is not guessed */
  function centsInt(L) { var A = L.filter(function (w) { return w !== 'AND'; }), x = W[A[0]], y = W[A[1]];
    if (A.length === 1 && x != null) return x; return A.length === 2 && x >= 20 && y >= 1 && y <= 9 ? x + y : null; }
  /* "... THREE HUNDRED NINE AND FORTY ONE" in front of the word CENTS: the cents are what follows the last AND (v5.54.1) */
  function splitCents(L) { var k = L.lastIndexOf('AND'); return k > 0 && centsInt(L.slice(k + 1)) != null ? [L.slice(0, k), L.slice(k + 1)] : null; }
  function words(s) {
    var t = str(s).toUpperCase(), fr = /(\d{1,2})\s*\/\s*100/.exec(t), c0 = null; if (fr) { c0 = +fr[1]; t = t.replace(fr[0], ' '); }
    var L = t.replace(/[^A-Z]+/g, ' ').trim().split(' ').filter(function (w) { return w && !/^(BRUNEI|BND|ONLY|SAHAJA|AMOUNT|TOTAL)$/.test(w); });
    if (!L.length) return null;
    var d = -1, c = -1; L.forEach(function (w, i) { if (/^DOLLARS?$/.test(w) && d < 0) d = i; if (/^CENTS?$/.test(w) && c < 0) c = i; });
    var has = function (A) { return A.some(function (w) { return W[w] != null; }); }, dw, cw = [], sp;
    if (d < 0 && c < 0) dw = L;
    else if (d < 0) { dw = L.slice(0, c); cw = L.slice(c + 1); if (!has(cw)) { sp = splitCents(dw); if (!sp) return null; dw = sp[0]; cw = sp[1]; } }
    else if (has(L.slice(0, d))) { dw = L.slice(0, d); if (c > 0) cw = has(L.slice(d + 1, c)) ? L.slice(d + 1, c) : L.slice(c + 1); }
    else { dw = L.slice(d + 1, c < 0 ? L.length : c); if (c > 0) { cw = L.slice(c + 1); if (!has(cw)) { sp = splitCents(dw); if (!sp) return null; dw = sp[0]; cw = sp[1]; } } }
    var dn = wordsInt(dw), cn = cw.length ? centsInt(cw) : 0; if (dn == null || cn == null || cn > 99) return null;
    return r2(dn + (c0 != null ? c0 : cn) / 100);
  }
  /* the months named in "1 November 2026 to 30 November 2026" or "01/11/2026 - 30/11/2026" */
  function periodDates(s) { var out = [], m, t = str(s), re = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/g, re2 = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/g;
    while ((m = re.exec(t))) { var k = -1; MON.forEach(function (x, i) { if (x.slice(0, 3) === m[2].toLowerCase().slice(0, 3)) k = i; }); if (k >= 0) out.push(m[3] + '-' + String(k + 1).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0')); }
    while ((m = re2.exec(t))) out.push(m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0'));
    return out; }

  function claimNoIn(rows, n) { for (var i = 0; i < Math.min(rows.length, n || 30); i++) for (var j = 0; j < (rows[i] || []).length; j++) { var m = /claim\s*no\.?\s*:?\s*(\d{1,3})/i.exec(txt(rows[i][j])); if (m) return +m[1]; } return null; }
  function nextCell(r, j) { for (var k = j + 1; k < r.length; k++) if (str(r[k]) !== '') return r[k]; return null; }
  /* table with a "Bill No." / "Item No." header row: rows by first column, columns by their header */
  function table(rows, keyRe, colRes) {
    for (var i = 0; i < rows.length; i++) { var r = rows[i] || [], kc = -1; r.forEach(function (v, j) { if (kc < 0 && keyRe.test(txt(v))) kc = j; }); if (kc < 0) continue;
      var C = {}; Object.keys(colRes).forEach(function (k) { r.forEach(function (v, j) { if (C[k] == null && colRes[k].test(txt(v))) C[k] = j; }); });
      var out = { at: i, rows: [], total: null };
      for (var y = i + 1; y < rows.length; y++) { var q = rows[y] || [], key = txt(q[kc]), o = { key: key }; Object.keys(C).forEach(function (k) { o[k] = num(q[C[k]]); });
        if (/total|approved amount/i.test(key)) { out.total = o; break; }
        if (key || o.wr != null) { o.desc = txt(q[kc + 1]); out.rows.push(o); } }
      return out; }
    return null; }

  /* sheets = [{name, hidden, rows, errs:[cell refs with an error value], footer}] */
  function readBook(sheets) {
    var by = function (re) { var L = sheets.filter(function (s) { return re.test(s.name.trim()); }); return L.filter(function (s) { return !s.hidden; })[0] || L[0] || null; };
    var b = { cover: null, summary: null, bills: {}, att: null, footers: [], errors: [] }, s, R;
    if ((s = by(/^cover/i))) { R = s.rows; var c = b.cover = { sheet: s.name, claim_no: claimNoIn(R), bills: {}, total: null, amount: null, words: null, period: '', bank: [] };
      var T = table(R, /^bill\s*no/i, { amt: /amount/i }); if (T) { T.rows.forEach(function (o) { if (/^[A-Z]\d{1,2}$/.test(o.key)) c.bills[o.key] = o.amt || 0; }); c.total = T.total ? T.total.amt : null; }
      if (c.total == null) R.forEach(function (r) { r.forEach(function (v, j) { if (c.total == null && /^(total payable amount|approved amount|total)$/i.test(txt(v))) c.total = num(nextCell(r, j)); }); });
      R.forEach(function (r) { (r || []).forEach(function (v, j) { var t = txt(v); if (!t || v instanceof Date) return;
        if (/^claim period/i.test(t) && !c.period) c.period = txt(nextCell(r, j)) || t.replace(/^claim period\s*:?\s*/i, '');
        if (/^total amount this claim/i.test(t) && c.amount == null) c.amount = num(nextCell(r, j));
        if (/^brunei dollars\s*:?$/i.test(t) && c.words == null) c.words = txt(nextCell(r, j)); else if (/^brunei dollars\s*:?\s*[a-z]/i.test(t) && c.words == null) c.words = t;
        if (/(account\s*n|bank\s*(name|address))/i.test(t) && t.indexOf(':') > 0 && b.cover.bank.length < 6) c.bank.push(t); }); }); }
    if ((s = by(/^summary of claim/i))) { var S = table(s.rows, /^bill\s*no/i, { wr: /work rate/i, ded: /deduction/i, gross: /gross/i, lad: /lad/i, done: /work done/i });
      if (S) { b.summary = { sheet: s.name, claim_no: claimNoIn(s.rows), bills: {}, total: S.total }; S.rows.forEach(function (o) { if (/^[A-Z]\d{1,2}$/.test(o.key)) b.summary.bills[o.key] = o; }); } }
    sheets.forEach(function (x) { var m = /^summary bill\s+([A-Z]\d{1,2})$/i.exec(x.name.trim()); if (!m) return;
      var T2 = table(x.rows, /^(item|bill)\s*no/i, { wr: /work rate/i, ded: /deduction/i, gross: /gross/i, lad: /lad/i, done: /work done/i }); if (T2 && T2.total) b.bills[m[1].toUpperCase()] = { sheet: x.name, hidden: !!x.hidden, total: T2.total, rows: T2.rows }; });
    if ((s = by(/^attachment\s*a$/i))) { var cols = { prev: 13, cur: 14, todate: 15 };
      s.rows.slice(0, 25).forEach(function (r) { (r || []).forEach(function (v, j) { var t = txt(v); if (/^previous \(b/i.test(t)) cols.prev = j; if (/^current \(b/i.test(t)) cols.cur = j; if (/^to date \(b/i.test(t)) cols.todate = j; }); });
      var A = items(s.rows, cols); b.att = { sheet: s.name, claim_no: claimNoIn(s.rows, 12), items: A.rows, total: A.total, names: A.bills }; }
    sheets.forEach(function (x) { if (x.footer) { var m = /claim\s*no\.?\s*:?\s*(\d{1,3})/i.exec(txt(x.footer)); if (m) b.footers.push({ sheet: x.name, hidden: !!x.hidden, claim_no: +m[1] }); }
      if ((x.errs || []).length) b.errors.push({ sheet: x.name, hidden: !!x.hidden, cells: x.errs }); });
    return b;
  }

  /* a SheetJS workbook (read with bookFiles, so the page footers can be read too) -> the sheets readBook() wants */
  function sheetsOf(wb, X) {
    var meta = (wb.Workbook && wb.Workbook.Sheets) || [], files = wb.files || {}, rel = {}, text = function (p) { var e = files[p] || files['/' + p]; if (!e || !e.content) return ''; if (typeof e.content === 'string') return e.content;
      var s = '', u = e.content, i; for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, Array.prototype.slice.call(u, i, i + 8192)); return s; };
    text('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*>/g, function (t) { var a = /Id="([^"]+)"/.exec(t), b = /Target="([^"]+)"/.exec(t); if (a && b) rel[a[1]] = b[1].replace(/^\/?(xl\/)?/, 'xl/'); return t; });
    return wb.SheetNames.map(function (n, i) { var ws = wb.Sheets[n] || {}, errs = [], m = meta[i] || {}, x = rel[m.id] ? text(rel[m.id]) : '';
      Object.keys(ws).forEach(function (k) { if (k[0] !== '!' && ws[k] && ws[k].t === 'e') errs.push(k); });
      var hf = /<headerFooter[\s\S]*?<\/headerFooter>/.exec(x.slice(-20000)), ft = hf ? (/<oddFooter>([\s\S]*?)<\/oddFooter>/.exec(hf[0]) || [])[1] || '' : '';
      return { name: n, hidden: !!m.Hidden, errs: errs, footer: ft.replace(/&amp;/g, '&').replace(/&(?:"[^"]*"|K[0-9A-F]{6}|\d+|[A-Za-z])/g, ' '), rows: X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) }; });
  }

  function sumBills(o, k) { var t = 0; Object.keys(o).forEach(function (b) { t += k ? (o[b][k] || 0) : (o[b] || 0); }); return r2(t); }
  function list(L, n) { return L.slice(0, n || 5).join(', ') + (L.length > (n || 5) ? ' and ' + (L.length - (n || 5)) + ' more' : ''); }

  /* ctx: {claim_no, period:'YYYY-MM', periods:[...], gross, work_done, bills:[{bill, gross, work_done}], items:[{label, rate, qty, amount, prev_amt, cur_amt}], prev_known, prev_total, bank}
     every part is optional: without a claim in the CRM only the workbook itself is checked */
  function check(b, ctx) {
    ctx = ctx || {}; var f = [], c = b.cover, s = b.summary, a = b.att;
    var add = function (code, sev, where, what, fix) { f.push({ code: code, sev: sev, where: where, what: what.slice(0, 590), fix: fix || '' }); };
    if (!c && !s && !a) { add('wbread', 'error', 'Workbook', 'No Cover Letter, Summary of Claim or AttachmentA sheet was found.', 'Pick the claim workbook (Claim No. xx - Rev x.xlsx).'); return f; }
    [['Cover Letter', c], ['Summary of Claim', s], ['AttachmentA', a]].forEach(function (x) { if (!x[1]) add('wbread', 'warn', x[0], 'The sheet ' + x[0] + ' was not found, so it was not checked.', 'Check that the sheet is in the file with its usual name.'); });

    // claim number and month
    var want = ctx.claim_no || (c && c.claim_no) || (a && a.claim_no) || (s && s.claim_no);
    [c, s, a].forEach(function (x) { if (x && x.claim_no != null && x.claim_no !== want) add('wbno', 'error', x.sheet, 'It says Claim No. ' + x.claim_no + ', and this is Claim No. ' + want + '.', 'Correct the number in the title.'); });
    var bad = b.footers.filter(function (x) { return !x.hidden && x.claim_no !== want; });
    if (bad.length) add('wbfoot', 'warn', 'Page footer', 'The footer of ' + list(bad.map(function (x) { return x.sheet + ' (No. ' + x.claim_no + ')'; }), 4) + ' names another claim.', 'Page Layout › Print Titles › Header/Footer: change it to Claim No. ' + want + '.');
    if (c) { var D = periodDates(c.period), per = (ctx.periods && ctx.periods.length ? ctx.periods : ctx.period ? [ctx.period] : []);
      if (!D.length) add('wbmonth', 'warn', c.sheet, 'The claim period could not be read' + (c.period ? ': "' + c.period.slice(0, 60) + '".' : '.'), 'Write it as 1 November 2026 to 30 November 2026.');
      else { if (per.length && !D.some(function (d) { return per.indexOf(d.slice(0, 7)) >= 0; })) add('wbmonth', 'error', c.sheet, 'The claim period says ' + list(D.map(monLabel).filter(function (x, i, L) { return L.indexOf(x) === i; }), 3) + ', and the claim is for ' + per.map(monLabel).join(', ') + '.', 'Correct the claim period on the cover.');
        var e = D[D.length - 1], dim = new Date(+e.slice(0, 4), +e.slice(5, 7), 0).getDate(); if (D.length > 1 && (+D[0].slice(8) !== 1 || +e.slice(8) !== dim)) add('wbmonth', 'warn', c.sheet, 'The claim period is not a whole month: ' + c.period.slice(0, 80) + '.', 'Check the first and last day.'); } }

    // the cover: bills = total = amount this claim = words
    var tot = c ? c.total : null;
    if (c) { var sb = sumBills(c.bills);
      if (tot == null) add('wbcover', 'warn', c.sheet, 'The total of the cover could not be read.', 'Check the total row.');
      else { if (!near(sb, tot)) add('wbcover', 'error', c.sheet, 'The bills add up to B$' + money(sb) + ', and the total says B$' + money(tot) + '.', 'Make the total a sum of the bill rows.');
        if (c.amount != null && !near(c.amount, tot)) add('wbcover', 'error', c.sheet, '"Total amount this claim" is B$' + money(c.amount) + ', and the total of the table is B$' + money(tot) + '.', 'Link it to the total.');
        var w = c.words ? words(c.words) : null;
        if (!c.words) add('wbwords', 'warn', c.sheet, 'The amount in words was not found.', 'Fill the Brunei Dollars line.');
        else if (w == null) add('wbwords', 'warn', c.sheet, 'The amount in words could not be read: "' + c.words.slice(0, 80) + '".', 'Check the spelling against B$' + money(tot) + '.');
        else if (!near(w, tot)) add('wbwords', 'error', c.sheet, 'The words read B$' + money(w) + ', and the total is B$' + money(tot) + '.', 'Rewrite the words for B$' + money(tot) + '.'); } }

    // the cover, the Summary of Claim, the Summary Bills and AttachmentA ask the same amount (gross, or work done once the LADs are agreed)
    var col = 'gross';
    if (s && s.total) { var sg = s.total.gross, sd = s.total.done;
      if (tot != null && !near(tot, sg) && near(tot, sd)) col = 'done';
      if (tot != null && !near(tot, sg) && !near(tot, sd)) add('wbsum', 'error', s.sheet, 'It totals B$' + money(sg) + (near(sg, sd) ? '' : ' gross (B$' + money(sd) + ' work done)') + ', and the cover asks B$' + money(tot) + '.', 'Find which sheet is right, then link the cover to the Summary of Claim.');
      ['gross', 'done'].forEach(function (k) { var t = sumBills(s.bills, k); if (s.total[k] != null && !near(t, s.total[k])) add('wbsum', 'error', s.sheet, 'The ' + (k === 'gross' ? 'gross' : 'work done') + ' column adds up to B$' + money(t) + ', and its total says B$' + money(s.total[k]) + '.', 'Correct the total formula.'); });
      if (c) Object.keys(c.bills).forEach(function (k) { var o = s.bills[k]; if (!near(c.bills[k], o ? o[col] : 0)) add('wbsum', 'error', 'Bill ' + k, 'The cover has B$' + money(c.bills[k]) + ', and the Summary of Claim has B$' + money(o ? o[col] : 0) + '.', 'Both must show the same amount.'); });
      Object.keys(s.bills).forEach(function (k) { var o = s.bills[k], x = b.bills[k]; if (!(o.gross || 0) && !(o.done || 0)) return;
        if (!x) return; if (!near(x.total.gross, o.gross)) add('wbbill', 'error', x.sheet, 'It totals B$' + money(x.total.gross) + ' gross, and the Summary of Claim has B$' + money(o.gross) + ' for Bill ' + k + '.', 'Link the Summary of Claim to this month\'s Summary Bill.');
        else if (!near(x.total.lad, o.lad)) add('wbbill', 'error', x.sheet, 'It has LADs of B$' + money(x.total.lad) + ', and the Summary of Claim has B$' + money(o.lad) + ' for Bill ' + k + '.', 'Link the LADs of this month.'); }); }
    if (a) { var ab = {}, over = [], sumw = [], neg = []; a.items.forEach(function (i) { ab[i.bill] = r2((ab[i.bill] || 0) + i.cur);
        if (!near(i.prev + i.cur, i.todate, 0.02)) sumw.push(i.ref); if (num(i.amount) > 0 && i.todate > num(i.amount) + 0.05) over.push(i.ref + ' (B$' + money(i.todate) + ' of B$' + money(num(i.amount)) + ')'); if (i.cur < -0.004) neg.push(i.ref); });
      var at = sumBills(ab), g = tot != null ? tot : s && s.total ? s.total[col] : null, sg2 = s && s.total ? s.total.gross : null;
      if (a.total && a.total.cur != null && !near(a.total.cur, at, 0.02)) add('wbatt', 'error', a.sheet, 'The current column of the items adds up to B$' + money(at) + ', and its total says B$' + money(a.total.cur) + '.', 'Check the subtotals: a row may be left out or counted twice.');
      if (g != null && !near(at, g, 0.02) && !(sg2 != null && near(at, sg2, 0.02))) add('wbatt', 'error', a.sheet, 'The items claim B$' + money(at) + ' this month, and the ' + (tot != null ? 'cover asks' : 'summary has') + ' B$' + money(g) + '.', 'Compare bill by bill; AttachmentA often keeps last month\'s lines.');
      var bs = s ? Object.keys(s.bills) : c ? Object.keys(c.bills) : [];
      bs.forEach(function (k) { var v = s ? s.bills[k].gross : c.bills[k], v2 = s ? s.bills[k].done : v; if (!near(ab[k] || 0, v, 0.02) && !near(ab[k] || 0, v2, 0.02)) add('wbatt', 'error', 'Bill ' + k, 'AttachmentA claims B$' + money(ab[k] || 0) + ' this month, and the ' + (s ? 'Summary of Claim' : 'cover') + ' has B$' + money(v) + '.', 'Correct the bill that is wrong.'); });
      if (sumw.length) add('wbtodate', 'error', a.sheet, plural(sumw.length, 'item') + ': previous + current is not the to-date amount (' + list(sumw) + ').', 'Restore the to-date formula.');
      if (over.length) add('wbover', 'error', a.sheet, plural(over.length, 'item') + ' claimed above the tendered amount: ' + list(over, 4) + '.', 'Claim only what is left in the BQ.');
      if (neg.length) add('wbneg', 'warn', a.sheet, plural(neg.length, 'item') + ' with a negative amount this month: ' + list(neg) + '.', 'Show a correction as a deduction with its reason.');
      // against the CRM: BQ rates, earlier claims
      if (ctx.items && ctx.items.length) { var M = {}, rt = [], un = [], pv = [], cu = [], pf = 0, pc = 0; ctx.items.forEach(function (i) { M[i.label] = i; });
        a.items.forEach(function (i) { var x = M[i.ref]; if (!x) { if (i.cur) un.push(i.ref); return; } if (!near(num(i.rate), x.rate, 0.005)) rt.push(i.ref); pf += i.prev; pc += +x.prev_amt || 0;
          if (ctx.prev_known && !near(i.prev, x.prev_amt, 0.02)) pv.push(i.ref + ' (' + money(i.prev) + ', CRM ' + money(x.prev_amt) + ')'); if (ctx.gross != null && ctx.lines && !near(i.cur, x.cur_amt, 0.02)) cu.push(i.ref + ' (' + money(i.cur) + ', CRM ' + money(x.cur_amt) + ')'); });
        if (rt.length) add('wbrate', 'error', a.sheet, plural(rt.length, 'item') + ' with a rate that is not the BQ rate: ' + list(rt) + '.', 'Use the contract rate.');
        if (un.length) add('wbitem', 'warn', a.sheet, plural(un.length, 'claimed item') + ' not found in the FM BQ: ' + list(un) + '.', 'Check the REF column.');
        if (ctx.prev_known && pv.length) add('wbprev', 'error', a.sheet, 'The Previous column is not the sum of the earlier claims for ' + plural(pv.length, 'item') + ': ' + list(pv, 4) + '. In total B$' + money(pf) + ' against B$' + money(pc) + '.', 'Copy the previous amounts from the CRM (AttachmentA on the claim).');
        if (cu.length) add('wbline', 'error', a.sheet, plural(cu.length, 'item') + ' with another amount than the claim in the CRM: ' + list(cu, 4) + '.', 'Correct the workbook or the lines in the CRM, so both say the same.'); }
      if (!ctx.prev_known && ctx.prev_total != null) { var p2 = r2(a.items.reduce(function (t, i) { return t + i.prev; }, 0)); if (!near(p2, ctx.prev_total, 1)) add('wbprev', 'warn', a.sheet, 'The Previous column adds up to B$' + money(p2) + ', and the earlier claims in the CRM to B$' + money(ctx.prev_total) + ' gross.', 'Check that every earlier claim is in the Previous column once.'); } }

    // against the claim in the CRM
    if (ctx.gross != null) { var ask = tot != null ? tot : s && s.total ? s.total.gross : null;
      if (ask != null && !near(ask, ctx.gross) && !near(ask, ctx.work_done)) add('wbcrm', 'error', 'CRM', 'The workbook asks B$' + money(ask) + ', and Claim No. ' + ctx.claim_no + ' in the CRM is B$' + money(ctx.gross) + ' gross.', 'Correct the one that is wrong before the claim goes out.'); }
    // bank details: only compared, never changed or shown
    if (c && ctx.bank && c.bank.length) { var acc = (/account\s*no[^\d]*([\d][\d\s-]{5,})/i.exec(c.bank.join(' \n')) || [])[1], accC = String(ctx.bank).replace(/[^\d]/g, ' ').split(/\s+/).join('');
      if (acc && accC.indexOf(acc.replace(/\D/g, '')) < 0) add('wbbank', 'error', 'Bank details', 'The account number on the cover is not the one in FM › Set-up.', 'Do not send it before ARZA finance confirms the account. The CRM changes nothing here.');
      var adr = (/bank address\s*:?\s*([^\n]+)/i.exec(c.bank.join('\n')) || [])[1]; if (adr && txt(ctx.bank).toUpperCase().indexOf(txt(adr).toUpperCase()) < 0) add('wbbank', 'warn', 'Bank details', 'The bank address on the cover is not the one in FM › Set-up.', 'Ask ARZA finance which one is right. The CRM changes nothing here.'); }
    // error values
    b.errors.filter(function (x) { return !x.hidden; }).forEach(function (x) { add('wberr', 'error', x.sheet, plural(x.cells.length, 'cell shows', 'cells show') + ' an error such as #VALUE! or #REF! (' + list(x.cells, 4) + ').', 'Repair the formula, or clear the cell.'); });
    var hid = b.errors.filter(function (x) { return x.hidden; });
    if (hid.length) add('wberr', 'warn', 'Hidden sheets', 'Errors such as #VALUE! on ' + plural(hid.length, 'hidden sheet') + ': ' + list(hid.map(function (x) { return x.sheet + ' (' + x.cells.length + ')'; }), 4) + '.', 'They are not printed, but check that no visible sheet uses them.');
    return f;
  }

  var api = { items: items, words: words, num: num, periodDates: periodDates, readBook: readBook, sheetsOf: sheetsOf, check: check, money: money };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FmCheck = api;
})(this);
