/*
 * QS CRM v4.2.0 — Term contracts & work orders: Excel import templates and readers, aging, payment-request letter groups.
 * Pure functions: data in, figures out. Works in the browser (global TermC) and in Node (module.exports).
 * The database (crm_tcimportsor / crm_tcimportwo / crm_tcclaim) checks everything again; these only shape the rows.
 */
(function (root) {
  'use strict';

  var WO_STATUS = ['Received', 'Inspected', 'Quoted', 'Approved', 'In progress', 'Completed', 'Certified', 'Claimed', 'Uploaded to TAFIS', 'Paid'];
  var WO_SIDE = ['On hold', 'Cancelled'];
  var CATEGORIES = ['Corrective', 'Emergency', 'Routine', 'Additional works'];
  // filter groups on the work-order list
  var WO_GROUPS = [
    ['open', 'Open (received to in progress, on hold)', function (w) { return rank(w.status) >= 0 && rank(w.status) <= 4 || w.status === 'On hold'; }],
    ['late', 'Overdue vs SLA', function (w) { return !!w.late; }],
    ['tocert', 'Completed, not certified', function (w) { return w.status === 'Completed'; }],
    ['toclaim', 'Certified, not claimed', function (w) { return w.status === 'Certified' && !w.claim_id; }],
    ['claimed', 'Claimed / TAFIS, not paid', function (w) { return w.status === 'Claimed' || w.status === 'Uploaded to TAFIS'; }],
    ['paid', 'Paid', function (w) { return w.status === 'Paid'; }],
    ['cancelled', 'Cancelled', function (w) { return w.status === 'Cancelled'; }],
    ['', 'All', function () { return true; }]
  ];
  function rank(s) { return WO_STATUS.indexOf(s); }
  function group(k) { for (var i = 0; i < WO_GROUPS.length; i++) if (WO_GROUPS[i][0] === k) return WO_GROUPS[i]; return WO_GROUPS[WO_GROUPS.length - 1]; }

  // ---------- import templates: [key, header, width, required, help, aliases] ----------
  var SOR_COLS = [
    ['item_id', 'Item', 10, true, 'SOR item no. as in the contract (unique)', ['item no', 'item no.', 'no', 'no.', 'ref', 'code', 'sor item']],
    ['section', 'Section', 22, false, 'Trade / section heading', ['trade', 'heading', 'bill', 'element']],
    ['page', 'Page', 9, false, 'Page ref in the SOR booklet, e.g. SI/26 (optional)', ['page no', 'page no.', 'pg', 'ref/pg no.', 'page ref']],
    ['description', 'Description', 60, true, 'Description of the work item', ['desc', 'item description', 'work description']],
    ['unit', 'Unit', 8, false, 'm2, m, no, sum, hr …', ['uom']],
    ['rate', 'Rate (B$)', 12, false, 'Contract rate in B$ (before the contract ± %)', ['rate', 'rate b$', 'rate (bnd)', 'unit rate', 'price']],
    ['remarks', 'Remarks', 30, false, 'Optional', ['remark', 'notes', 'note']]
  ];
  var WO_COLS = [
    ['client_wo_no', 'Client WO no.', 16, false, 'The client\'s work-order no. (duplicates are skipped)', ['wo no', 'wo no.', 'work order no', 'work order no.', 'client wo', 'client wo no', 'wo number', 'job no', 'job no.']],
    ['received_on', 'Date received', 13, true, 'Date the WO was received', ['date', 'wo date', 'received', 'date issued', 'issue date']],
    ['location', 'Location', 28, false, 'Estate / house no. / school / block', ['house no', 'address', 'site', 'block', 'school']],
    ['category', 'Category', 15, false, CATEGORIES.join(' / ') + ' (blank = Corrective)', ['type', 'work type']],
    ['priority', 'Priority', 13, false, 'Exactly as in the SLA table (Set-up tab), e.g. P3 Normal', ['pri']],
    ['description', 'Description', 50, true, 'Work description', ['desc', 'scope', 'work description', 'details']],
    ['value', 'Value (B$)', 13, false, 'Approved value of the WO in B$ (needed from Certified)', ['amount', 'amount (b$)', 'value', 'amount b$', 'wo value', 'approved value']],
    ['status', 'Status', 18, false, 'Received, Inspected, Quoted, Approved, In progress, Completed, Certified, Claimed (= awaiting payment), Uploaded to TAFIS, Paid, On hold, Cancelled', ['wo status', 'progress']],
    ['completed_on', 'Completed date', 13, false, 'Date the work was completed', ['completed', 'completion date', 'date completed']],
    ['certified_on', 'Certified date', 13, false, 'Date of the client sign-off / job completion certificate', ['certified', 'jcc date', 'sign-off date', 'signoff date']],
    ['cert_ref', 'JCC / cert. ref', 14, false, 'Job completion certificate no. (optional)', ['jcc no', 'jcc', 'cert ref', 'certificate no']],
    ['claim_no', 'Claim no.', 14, false, 'Claim it was claimed on (WOs with the same no. become one claim)', ['claim', 'claim ref', 'invoice no', 'invoice no.']],
    ['claim_date', 'Claim date', 13, false, 'Date the claim was submitted', ['date claimed', 'submitted', 'claim submitted', 'invoice date']],
    ['tafis_on', 'TAFIS date', 13, false, 'Date uploaded to TAFIS', ['tafis', 'uploaded to tafis', 'tafis upload date']],
    ['paid_on', 'Paid date', 13, false, 'Date the payment was received', ['paid', 'payment date', 'date paid']],
    ['remarks', 'Remarks', 30, false, 'Optional', ['remark', 'notes', 'note']]
  ];
  var DATE_KEYS = ['received_on', 'completed_on', 'certified_on', 'claim_date', 'tafis_on', 'paid_on'];

  // sample rows (synthetic - to try the import on a trial contract; replace with the real lists)
  var SAMPLE_SOR = [
    ['SAMPLE-A.1', 'A Building works', 'SA/1', 'Hack off loose plaster and re-plaster wall, 15 mm', 'm2', 18.5, 'sample'],
    ['SAMPLE-A.2', 'A Building works', 'SA/1', 'Supply and fix 12 mm gypsum ceiling board incl. framing', 'm2', 32, 'sample'],
    ['SAMPLE-B.1', 'B Painting', 'SB/1', 'Prepare and apply 2 coats emulsion paint to walls', 'm2', 6, 'sample'],
    ['SAMPLE-C.1', 'C Plumbing', 'SC/1', 'Replace WC flush valve complete', 'no', 85, 'sample'],
    ['SAMPLE-C.2', 'C Plumbing', 'SC/1', 'Clear blocked floor trap / drain', 'no', 110, 'sample'],
    ['SAMPLE-D.1', 'D Electrical', 'SD/1', 'Replace 2 x 18 W LED batten fitting', 'no', 95, 'sample'],
    ['SAMPLE-E.1', 'E Daywork', 'SE/1', 'General worker, normal hours', 'hr', 4.5, 'sample']
  ];
  var SAMPLE_WO = [
    ['SAMPLE/WO/001', '2026-06-03', 'Estate A, house 12', 'Corrective', 'P3 Normal', 'Blocked kitchen drain', 220, 'Paid', '2026-06-06', '2026-06-10', 'JCC-001', 'SAMPLE/C01', '2026-07-01', '2026-07-08', '2026-09-15', 'sample'],
    ['SAMPLE/WO/002', '2026-06-12', 'Estate A, house 7', 'Corrective', 'P3 Normal', 'Replace damaged ceiling boards, kitchen', 640, 'Uploaded to TAFIS', '2026-06-20', '2026-06-25', 'JCC-002', 'SAMPLE/C01', '2026-07-01', '2026-07-08', '', 'sample'],
    ['SAMPLE/WO/003', '2026-07-02', 'School B, block 2', 'Emergency', 'P1 Emergency', 'Burst water pipe at toilet', 380, 'Claimed', '2026-07-02', '2026-07-05', 'JCC-003', 'SAMPLE/C02', '2026-08-01', '', '', 'sample'],
    ['SAMPLE/WO/004', '2026-08-04', 'Estate C, house 3', 'Additional works', 'P4 Planned', 'New grab bars at bathroom (quotation)', 1250, 'Certified', '2026-08-20', '2026-08-28', 'JCC-004', '', '', '', '', 'sample'],
    ['SAMPLE/WO/005', '2026-09-08', 'Estate A, house 21', 'Corrective', 'P2 Urgent', 'Replace LED fittings, living room', 285, 'Completed', '2026-09-10', '', '', '', '', '', '', 'sample'],
    ['SAMPLE/WO/006', '2026-10-15', 'School B, block 1', 'Routine', 'P3 Normal', 'Repaint corridor walls', '', 'In progress', '', '', '', '', '', '', '', 'sample'],
    ['SAMPLE/WO/007', '2026-11-02', 'Estate C, house 9', 'Corrective', 'P3 Normal', 'Leaking roof at bedroom', '', 'Received', '', '', '', '', '', '', '', 'sample']
  ];

  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s_]+/g, ' ').replace(/\s*\(\s*/g, ' (').replace(/[:*]+$/, '').trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* a cell to YYYY-MM-DD: Date, Excel serial number, 2026-01-31, 31/01/2026 (day first, Brunei), 31-01-26, 31 Jan 2026 */
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(v) {
    if (v == null || v === '') return '';
    if (Object.prototype.toString.call(v) === '[object Date]') { if (isNaN(v.getTime())) return ''; return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()); }
    if (typeof v === 'number' && isFinite(v)) {
      if (v < 20000 || v > 80000) return String(v);
      var ms = Math.round((v - 25569) * 86400000), d = new Date(ms);
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
    var s = String(v).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/))) return ok(+m[1], +m[2], +m[3], s);
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))) return ok(m[3].length === 2 ? 2000 + (+m[3]) : +m[3], +m[2], +m[1], s);
    if ((m = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})\.?[\s\-,]+(\d{2,4})$/))) {
      var mo = MON[m[2].toLowerCase()] || MON[m[2].slice(0, 3).toLowerCase()];
      if (mo) return ok(m[3].length === 2 ? 2000 + (+m[3]) : +m[3], mo, +m[1], s);
    }
    return s;
    function ok(y, mo, d, raw) {
      var t = new Date(Date.UTC(y, mo - 1, d));
      return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? y + '-' + pad(mo) + '-' + pad(d) : raw;
    }
  }
  function cellText(v) {
    if (v == null) return '';
    if (Object.prototype.toString.call(v) === '[object Date]') return isoDate(v);
    return String(v).replace(/\s+/g, ' ').trim();
  }
  /* find the header row (in the first 15 rows) and map columns by header text or alias */
  function findHeader(aoa, cols) {
    var best = null;
    for (var r = 0; r < Math.min(aoa.length, 15); r++) {
      var row = aoa[r] || [], map = {}, hits = 0;
      for (var c = 0; c < row.length; c++) {
        var h = norm(row[c]); if (!h) continue;
        for (var i = 0; i < cols.length; i++) {
          var k = cols[i][0]; if (map[k] != null) continue;
          if (h === norm(cols[i][1]) || cols[i][5].indexOf(h) >= 0 || h === k.replace(/_/g, ' ')) { map[k] = c; hits++; break; }
        }
      }
      if (hits >= 2 && (!best || hits > best.hits)) best = { row: r, map: map, hits: hits };
    }
    return best;
  }
  /* rows of a sheet (array of arrays) -> import rows {row: Excel row no., key: value}; blank and SAMPLE-marked header-help rows skipped */
  function readSheet(aoa, kind) {
    var cols = kind === 'sor' ? SOR_COLS : WO_COLS, H = findHeader(aoa, cols);
    if (!H) return { rows: [], missing: cols.filter(function (c) { return c[3]; }).map(function (c) { return c[1]; }), error: 'No header row found - use the template header (' + cols.map(function (c) { return c[1]; }).join(' | ') + ')' };
    var missing = cols.filter(function (c) { return c[3] && H.map[c[0]] == null; }).map(function (c) { return c[1]; });
    var rows = [];
    for (var r = H.row + 1; r < aoa.length; r++) {
      var a = aoa[r] || [], o = { row: r + 1 }, any = false;
      cols.forEach(function (c) {
        var i = H.map[c[0]]; if (i == null) return;
        var v = a[i];
        v = DATE_KEYS.indexOf(c[0]) >= 0 ? isoDate(v) : c[0] === 'rate' || c[0] === 'value' ? (typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : cellText(v).replace(/^B\$\s*/i, '').replace(/,/g, '')) : cellText(v);
        if (v !== '') any = true;
        o[c[0]] = v;
      });
      if (!any) continue;
      if (kind === 'sor' && !o.item_id && !o.rate && o.description) continue;   // section heading rows
      rows.push(o);
    }
    return { rows: rows, missing: missing, header: H.row + 1, mapped: Object.keys(H.map) };
  }
  function template(kind) {
    var cols = kind === 'sor' ? SOR_COLS : WO_COLS, S = kind === 'sor' ? SAMPLE_SOR : SAMPLE_WO;
    return {
      head: cols.map(function (c) { return c[1]; }), widths: cols.map(function (c) { return c[2]; }), rows: S.map(function (r) { return r.slice(); }),
      help: [['Column', 'Required', 'What to put']].concat(cols.map(function (c) { return [c[1], c[3] ? 'yes' : '', c[4]]; }))
    };
  }

  // ---------- money ----------
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function days(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  var BUCKETS = [['d0', '0–30 days', 0, 30], ['d31', '31–60 days', 31, 60], ['d61', '61–90 days', 61, 90], ['d90', 'Over 90 days', 91, 1e9]];
  function bucketOf(n) { for (var i = 0; i < BUCKETS.length; i++) if (n >= BUCKETS[i][2] && n <= BUCKETS[i][3]) return BUCKETS[i][0]; return 'd0'; }
  /* unpaid claims by age (from the TAFIS date, else the submission date) and by status; retention held separately */
  function aging(claims, today) {
    var A = { d0: 0, d31: 0, d61: 0, d90: 0, total: 0, n: 0, tafis: 0, submitted: 0, retention: 0, gross: 0, paid: 0, released: 0 };
    (claims || []).forEach(function (c) {
      if (c.status === 'Draft') return;
      A.gross = r2(A.gross + (+c.gross || 0)); A.paid = r2(A.paid + (+c.paid || 0)); A.released = r2(A.released + (+c.released || 0));
      A.retention = r2(A.retention + (+c.retention || 0) - (+c.released || 0));
      var o = r2(c.outstanding != null ? c.outstanding : (+c.net || 0) - (+c.paid || 0)); if (o <= 0) return;
      var from = c.tafis_on || c.submitted_on, n = from ? Math.max(days(from, today), 0) : 0, b = bucketOf(n);
      A[b] = r2(A[b] + o); A.total = r2(A.total + o); A.n++;
      if (c.tafis_on) A.tafis = r2(A.tafis + o); else A.submitted = r2(A.submitted + o);
    });
    return A;
  }
  /* the payment-request letter: claims uploaded to TAFIS, claims submitted (not yet uploaded), retention held - each with totals */
  function letterGroups(claims, today) {
    var g = { tafis: [], submitted: [], retention: [], t: { tafis: 0, submitted: 0, retention: 0, all: 0 } };
    (claims || []).forEach(function (c) {
      if (c.status === 'Draft') return;
      var o = r2(c.outstanding != null ? c.outstanding : (+c.net || 0) - (+c.paid || 0)), from = c.tafis_on || c.submitted_on;
      var row = { claim_no: c.claim_no, period: c.period, submitted_on: c.submitted_on, tafis_on: c.tafis_on, gross: +c.gross || 0, retention: +c.retention || 0, net: +c.net || 0,
        paid: +c.paid || 0, outstanding: o, age: from ? Math.max(days(from, today), 0) : null, wo_count: c.wo_count || 0, lines: c.lines || [] };
      if (o > 0) { (c.tafis_on ? g.tafis : g.submitted).push(row); g.t[c.tafis_on ? 'tafis' : 'submitted'] = r2(g.t[c.tafis_on ? 'tafis' : 'submitted'] + o); }
      var held = r2((+c.retention || 0) - (+c.released || 0));
      if (held > 0) { g.retention.push({ claim_no: c.claim_no, period: c.period, retention: held, submitted_on: c.submitted_on }); g.t.retention = r2(g.t.retention + held); }
    });
    var by = function (a, b) { return String(a.tafis_on || a.submitted_on || '').localeCompare(String(b.tafis_on || b.submitted_on || '')); };
    g.tafis.sort(by); g.submitted.sort(by); g.retention.sort(function (a, b) { return String(a.period).localeCompare(String(b.period)); });
    g.t.all = r2(g.t.tafis + g.t.submitted + g.t.retention);
    return g;
  }
  /* v5.14.0: one list of an FM contract's claims, draft to paid. fm = the monthly FM claims (crm_fmclaims), claims = the contract claims (crm_tc).
     A certified FM claim and its contract claim (FM-nn, linked by claim_id) are ONE row; every other contract claim (OCCMs, work orders, recurring items,
     imported) is its own row. Amounts to be paid come from the contract claim only, so the sum of the rows equals aging().total.
     group: arza = to send, client = with the client, pay = certified or billed and not fully paid, paid */
  function claimRows(fm, claims) {
    var byId = {}, used = {}, R = [], n = function (v) { return v == null || v === '' ? null : +v; };
    (claims || []).forEach(function (c) { byId[c.id] = c; });
    var pay = function (k) { return { net: n(k.net), paid: n(k.paid) || 0, outstanding: k.status === 'Draft' ? 0 : r2(k.outstanding != null ? k.outstanding : (+k.net || 0) - (+k.paid || 0)),
      held: k.status === 'Draft' ? 0 : r2((+k.retention || 0) - (+k.released || 0)), age: k.age_days == null ? null : +k.age_days, tafis_on: k.tafis_on || null, contract_no: k.claim_no }; };
    (fm || []).forEach(function (c) {
      var k = c.claim_id != null ? byId[c.claim_id] : null, st = c.status, tot = c.tot || {};
      if (k) used[k.id] = 1;
      if (st === 'Certified' && k && k.status !== 'Submitted' && k.status !== 'Draft') st = k.status;
      R.push(Object.assign({ key: 'f' + c.id, kind: 'FM', id: c.id, cid: k ? k.id : null, no: 'No. ' + c.claim_no, sort: +c.claim_no, period: c.period, stage: st, submitted_on: c.submitted_on || null,
        gross: n(tot.gross) || 0, lad: c.lad_agreed != null ? +c.lad_agreed : (n(tot.lad) || 0), certified: n(c.certified),
        group: st === 'Paid' ? 'paid' : c.status === 'Certified' ? 'pay' : c.status === 'Draft' || c.status === 'Returned' ? 'arza' : 'client', src: c },
        k ? pay(k) : { net: null, paid: 0, outstanding: 0, held: 0, age: null, tafis_on: null, contract_no: null }));
    });
    (claims || []).forEach(function (k) {
      if (used[k.id]) return;
      R.push(Object.assign({ key: 'w' + k.id, kind: 'WO', id: k.id, cid: k.id, no: k.claim_no, sort: +k.id, period: k.period, stage: k.status, submitted_on: k.submitted_on || null,
        gross: n(k.gross) || 0, lad: null, certified: k.status === 'Draft' ? null : (n(k.gross) || 0),
        group: k.status === 'Draft' ? 'arza' : k.status === 'Paid' ? 'paid' : 'pay', src: k }, pay(k)));
    });
    return R.sort(function (a, b) { return String(b.period || '').localeCompare(String(a.period || '')) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : b.sort - a.sort); });
  }
  function claimSums(rows) {
    var g = { arza: { n: 0, v: 0 }, client: { n: 0, v: 0 }, pay: { n: 0, v: 0 }, paid: { n: 0, v: 0 }, over60: { n: 0, v: 0 }, held: 0, certified: 0 };
    (rows || []).forEach(function (x) {
      var b = g[x.group]; b.n++; b.v = r2(b.v + (x.group === 'pay' ? x.outstanding : x.group === 'paid' ? x.paid : x.gross));
      if (x.group === 'pay' && x.age != null && x.age > 60) { g.over60.n++; g.over60.v = r2(g.over60.v + x.outstanding); }
      g.held = r2(g.held + (x.held || 0)); g.certified = r2(g.certified + (x.certified || 0));
    });
    return g;
  }
  /* % of the term elapsed */
  function termElapsed(start, end, today) {
    if (!start || !end) return null; var t = days(start, end); if (t <= 0) return null;
    return Math.max(0, Math.min(1, days(start, today) / t));
  }
  /* claimed / paid totals for the dashboard */
  function totals(wos, claims) {
    var T = { open: 0, late: 0, tocert: 0, toclaim: 0, toclaimValue: 0, claimed: 0, value: 0 };
    (wos || []).forEach(function (w) {
      if (group('open')[2](w)) T.open++;
      if (w.late) T.late++;
      if (w.status === 'Completed') T.tocert++;
      if (w.status === 'Certified' && !w.claim_id) { T.toclaim++; if (w.money) T.toclaimValue = r2(T.toclaimValue + (+w.money.value || 0)); }
      if (w.status === 'Claimed' || w.status === 'Uploaded to TAFIS') T.claimed++;
    });
    (claims || []).forEach(function (c) { if (c.status !== 'Draft') T.value = r2(T.value + (+c.gross || 0)); });
    return T;
  }

  var api = { WO_STATUS: WO_STATUS, WO_SIDE: WO_SIDE, CATEGORIES: CATEGORIES, WO_GROUPS: WO_GROUPS, SOR_COLS: SOR_COLS, WO_COLS: WO_COLS, BUCKETS: BUCKETS,
    rank: rank, group: group, isoDate: isoDate, findHeader: findHeader, readSheet: readSheet, template: template, aging: aging, letterGroups: letterGroups, claimRows: claimRows, claimSums: claimSums,
    termElapsed: termElapsed, totals: totals, days: days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TermC = api;
})(this);
