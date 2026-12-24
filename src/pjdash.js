/*
 * QS CRM v5.24.0 — Projects dashboard: what needs attention on each project, totals of the portfolio, money owed by age and the rows of the Excel export.
 * Pure functions: data of crm_pjdash in, rows out. Browser global PjDash, Node module.exports.
 */
(function (root) {
  'use strict';

  var BEHIND = 0.05, CPI = 0.9, DUE = 30, WAIT = 30;
  var ACTIVE = ['For implementation', 'Ongoing', 'On hold'];
  /* the flags, most pressing first: key, short name (chips, filter), tab of the project page to open, amounts needed */
  var FLAGS = [['overdue', 'Overdue', 'overview'], ['delayed', 'Behind programme', 'programme'], ['cpi', 'Cost overrun', 'cost', 1], ['unpaid', 'Unpaid over 60 days', 'money', 1], ['wo', 'Work orders overdue', 'wo'],
    ['hold', 'On hold', 'overview'], ['waiting', 'Waiting for a certificate', 'money', 1], ['due', 'Completion within 30 days', 'overview'], ['warranty', 'Warranty ending', 'overview'], ['archive', 'Final payment to record', 'overview']];
  var WARN = { overdue: 1, delayed: 1, cpi: 1, unpaid: 1, wo: 1 };

  function n0(x) { return Number(x) || 0; }
  function r2(x) { return Math.round((n0(x) + (n0(x) < 0 ? -1e-9 : 1e-9)) * 100) / 100; }
  function dayDiff(a, b) { return Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5); }
  function pl(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function pc(x) { return (Math.round(n0(x) * 1000) / 10) + '%'; }
  function bnd(x) { return 'B$ ' + n0(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function active(p) { return ACTIVE.indexOf(p.status) >= 0; }
  /* cost performance: budget earned / actual cost; null when there is nothing to compare */
  function cpi(p) { var c = p.money && p.money.cost; return c && n0(c.earned) > 0 && n0(c.actual) > 0 ? n0(c.earned) / n0(c.actual) : null; }
  function behind(p) { var g = p.prog; return g && g.planned != null ? n0(g.planned) - n0(g.actual) : null; }

  /* the flags of one project: [{k, name, tab, warn, text}] */
  function flags(p, today) {
    var L = {}, m = p.money, b = behind(p), c = cpi(p), left = p.dlp_end ? dayDiff(today, p.dlp_end) : null;
    if (active(p) && p.status !== 'On hold' && p.days_left != null) {
      if (p.days_left < 0) L.overdue = pl(-p.days_left, 'day', 'days') + ' past the completion date';
      else if (p.days_left <= DUE) L.due = p.days_left === 0 ? 'Completion is due today' : 'Completion in ' + pl(p.days_left, 'day', 'days');
    }
    if (p.status === 'Ongoing' && b != null && b >= BEHIND - 1e-9) L.delayed = Math.round(b * 1000) / 10 + ' points behind: planned ' + pc(p.prog.planned) + ', actual ' + pc(p.prog.actual);
    if (c != null && c < CPI) L.cpi = 'Cost performance ' + c.toFixed(2) + ': spent ' + bnd(m.cost.actual) + ' for ' + bnd(m.cost.earned) + ' of budget earned';
    if (m && n0(m.d90) + n0(m.over90) > 0.005) L.unpaid = bnd(n0(m.d90) + n0(m.over90)) + ' certified and unpaid for over 60 days';
    if (n0(p.wo_overdue)) L.wo = pl(n0(p.wo_overdue), 'work order is', 'work orders are') + ' past the due date';
    if (p.status === 'On hold') L.hold = 'On hold' + (p.hold_reason ? ': ' + p.hold_reason : '') + ' (' + pl(n0(p.hold_days), 'day', 'days') + ')';
    if (m && n0(m.waiting_days) > WAIT) L.waiting = pl(n0(m.waiting_n), 'claim', 'claims') + ' with the client, the oldest for ' + m.waiting_days + ' days';
    if (p.status === 'Completed' && left != null && !p.final_paid_on) {
      if (left < 0) L.archive = 'Warranty ended ' + pl(-left, 'day', 'days') + ' ago; record the final payment to archive the project';
      else if (left <= DUE) L.warranty = left === 0 ? 'Warranty ends today' : 'Warranty ends in ' + pl(left, 'day', 'days');
    }
    return FLAGS.filter(function (f) { return L[f[0]]; }).map(function (f) { return { k: f[0], name: f[1], tab: f[2] === 'money' ? (p.ptype === 'Project' ? 'valuations' : 'claims') : f[2], warn: !!WARN[f[0]], text: L[f[0]] }; });
  }

  var SUMS = ['contract', 'vo_approved', 'claimed', 'certified', 'paid', 'retention', 'waiting', 'owed', 'd30', 'd60', 'd90', 'over90'];
  function sums(R) { var t = {}; SUMS.forEach(function (k) { t[k] = r2(R.reduce(function (s, x) { return s + (x.p.money ? n0(x.p.money[k]) : 0); }, 0)); }); return t; }

  /* rows (warnings first, then other flags, then the rest), number of projects per flag and per status, totals */
  function build(D) {
    var R = (D.projects || []).map(function (p) { var F = flags(p, D.today); return { p: p, flags: F, warn: F.filter(function (f) { return f.warn; }).length, cpi: cpi(p), behind: behind(p) }; });
    R.sort(function (a, b) { return b.warn - a.warn || b.flags.length - a.flags.length || active(b.p) - active(a.p) || String(a.p.arza_no).localeCompare(String(b.p.arza_no)); });
    var count = {}, status = {}; FLAGS.forEach(function (f) { count[f[0]] = 0; });
    R.forEach(function (x) { status[x.p.status] = (status[x.p.status] || 0) + 1; x.flags.forEach(function (f) { count[f.k]++; }); });
    return { today: D.today, money: R.some(function (x) { return x.p.money; }), rows: R, count: count, status: status, active: R.filter(function (x) { return active(x.p); }).length, attention: R.filter(function (x) { return x.flags.length; }).length, warn: R.filter(function (x) { return x.warn; }).length, t: sums(R) };
  }
  function filter(B, f) { f = f || {}; var q = String(f.q || '').trim().toLowerCase();
    return B.rows.filter(function (x) { var p = x.p; return (!f.flag || (f.flag === 'any' ? x.flags.length : x.flags.some(function (y) { return y.k === f.flag; }))) && (!f.ty || (f.ty === 'FM' ? p.is_fm : p.ptype === f.ty && !p.is_fm)) &&
      (!q || [p.arza_no, p.title, p.client, p.contract_no, p.location, p.pm].join(' ').toLowerCase().indexOf(q) >= 0); }); }

  /* cost of the projects that have a budget: budget, earned, actual, committed, variance, CPI, forecast (budget / CPI when over cost, never below what is spent + ordered) */
  function costs(R) {
    var L = R.filter(function (x) { return x.p.money && x.p.money.cost; }).map(function (x) { var c = x.p.money.cost, k = x.cpi, b = n0(c.budget), a = n0(c.actual), o = n0(c.committed);
      return { no: x.p.arza_no, title: x.p.title, status: x.p.status, budget: b, earned: n0(c.earned), actual: a, committed: o, variance: r2(n0(c.earned) - a), cpi: k, forecast: r2(Math.max(k != null && k < 1 ? b / k : b, a + o)) }; });
    var t = { budget: 0, earned: 0, actual: 0, committed: 0, variance: 0, forecast: 0 }; L.forEach(function (x) { Object.keys(t).forEach(function (k) { t[k] = r2(t[k] + x[k]); }); }); t.cpi = t.earned > 0 && t.actual > 0 ? t.earned / t.actual : null;
    return { rows: L, t: t, none: R.filter(function (x) { return x.p.money && !x.p.money.cost && x.p.ptype === 'Project' && active(x.p); }).map(function (x) { return x.p.arza_no; }) };
  }

  /* Excel: the project register with its figures, and the cost sheet */
  var HEAD = ['No.', 'Project', 'Client', 'Type', 'Status', 'Project manager', 'Commencement', 'Completion (revised)', 'Days left', 'Planned', 'Actual', 'Work orders overdue', 'Needs attention'],
    MHEAD = ['Contract sum', 'Approved variations', 'Claimed (gross)', 'Certified', 'Received', 'With the client', 'Owed', '0 to 30 days', '31 to 60', '61 to 90', 'Over 90', 'Retention held'],
    MKEY = ['contract', 'vo_approved', 'claimed', 'certified', 'paid', 'waiting', 'owed', 'd30', 'd60', 'd90', 'over90', 'retention'];
  function type(p) { return p.is_fm ? 'FM contract' : p.ptype; }
  function sheet(B, R) {
    var A = [HEAD.concat(B.money ? MHEAD : [])], c0 = HEAD.length;
    R.forEach(function (x) { var p = x.p, m = p.money || {}, g = p.prog; A.push([p.arza_no, p.title, p.client || '', type(p), p.status, p.pm || '', p.commencement || '', p.revised_due || p.completion || '', p.days_left == null ? '' : p.days_left, g ? n0(g.planned) : '', g ? n0(g.actual) : '', n0(p.wo_overdue) || '', x.flags.map(function (f) { return f.text; }).join('; ')]
      .concat(B.money ? MKEY.map(function (k) { return m[k] == null ? '' : n0(m[k]); }) : [])); });
    if (B.money && R.length) { var t = sums(R), row = ['', 'Total']; while (row.length < c0) row.push(''); A.push(row.concat(MKEY.map(function (k, i) { var c = colName(c0 + i); return { t: 'n', f: 'SUM(' + c + '2:' + c + (R.length + 1) + ')', v: t[k] }; }))); }
    return A;
  }
  function colName(i) { var s = ''; i++; while (i) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; }
  function costSheet(C) {
    var A = [['No.', 'Project', 'Status', 'Budget', 'Earned', 'Actual', 'Variance', 'CPI', 'Ordered, not delivered', 'Forecast final']];
    C.rows.forEach(function (x, i) { var r = i + 2; A.push([x.no, x.title, x.status, x.budget, x.earned, x.actual, { t: 'n', f: 'E' + r + '-F' + r, v: x.variance }, x.cpi == null ? '' : { t: 'n', f: 'E' + r + '/F' + r, v: x.cpi }, x.committed, x.forecast]); });
    if (C.rows.length) { var n = C.rows.length + 1, s = function (c, v) { return { t: 'n', f: 'SUM(' + c + '2:' + c + n + ')', v: v }; }; A.push(['', 'Total', '', s('D', C.t.budget), s('E', C.t.earned), s('F', C.t.actual), s('G', C.t.variance), C.t.cpi == null ? '' : { t: 'n', f: 'E' + (n + 1) + '/F' + (n + 1), v: C.t.cpi }, s('I', C.t.committed), s('J', C.t.forecast)]); }
    return A;
  }

  var api = { FLAGS: FLAGS, ACTIVE: ACTIVE, CPI: CPI, BEHIND: BEHIND, flags: flags, cpi: cpi, behind: behind, build: build, filter: filter, costs: costs, sums: sums, type: type, sheet: sheet, costSheet: costSheet };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PjDash = api;
})(this);
