/*
 * QS CRM v5.31.0 — Monthly FM pack for management: one page of claims, collections, budget against actual and OCCMs of an FM contract, with what needs attention.
 * Pure functions: data of crm_fmpack in, figures and rows out. Uses FmBud.compare for the budget. Browser global FmPack, Node module.exports.
 */
(function (root) {
  'use strict';
  function n0(x) { return Number(x) || 0; }
  function r2(x) { return Math.round(n0(x) * 100) / 100; }
  function B(x) { var s = Math.abs(r2(x)).toFixed(2).split('.'); return (x < 0 ? '-' : '') + 'B$ ' + s[0].replace(/\B(?=(\d{3})+$)/g, ',') + '.' + s[1]; }
  function monthEnd(m) { return m + '-' + String(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()).padStart(2, '0'); }
  function next(m) { var k = +m.slice(0, 4) * 12 + +m.slice(5, 7); return Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0'); }
  function pl(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  var OCCM = ['Draft', 'Submitted', 'Approved', 'In progress', 'Practical completion', 'CPC', 'Closed'];
  var LIMIT = 0.05;   // a bill or head more than 5% off the budget to date is listed

  function build(d, FmBud) {
    var m = d.month, c = d.collect || {}, today = String(d.today), run = today <= monthEnd(m);
    /* the budget stands at the end of the month: "to date" = up to and including the month of the pack (the running month is left out) */
    var C = FmBud.compare(Object.assign({}, d.budget, { today: run ? today : next(m) + '-01' }));
    var inM = function (x) { return x && String(x).slice(0, 7) === m; }, sum = function (L, k) { return r2((L || []).reduce(function (s, x) { return s + n0(x[k]); }, 0)); };
    var cl = d.claims || [], sent = cl.filter(function (x) { return inM(x.sent_on); }), cert = cl.filter(function (x) { return inM(x.certified_on); }), back = cl.filter(function (x) { return x.returned; });
    var occ = d.occm || [], open = occ.filter(function (o) { return OCCM.indexOf(o.status) >= 0 && OCCM.indexOf(o.status) < 5; });
    var F = { sent_n: sent.length, sent: sum(sent, 'gross'), cert_n: cert.length, certified: sum(cert, 'certified'), lads: sum(cert, 'lad'), paid: sum(d.payments, 'amount'), paid_n: (d.payments || []).length, returned_n: back.length,
      work: r2(C.ti.a[m] || 0), work_budget: r2(C.ti.b[m] || 0), spent: r2(C.ts.a[m] || 0), spent_budget: r2(C.ts.b[m] || 0),
      outstanding: n0(c.outstanding), outstanding_n: n0(c.outstanding_n), occm_new: occ.filter(function (o) { return inM(o.submitted_on); }).length, occm_ok: occ.filter(function (o) { return inM(o.approved_on); }) };
    F.occm_ok_n = F.occm_ok.length; F.occm_ok = sum(F.occm_ok, 'value');
    var by = OCCM.map(function (s) { var L = occ.filter(function (o) { return o.status === s; }); return { status: s, n: L.length, value: sum(L, 'value'), unpriced: L.filter(function (o) { return o.value == null; }).length }; }).filter(function (x) { return x.n; });
    return { month: m, running: run, C: C, F: F, sent: sent, certified: cert, returned: back, by: by, open: open, attention: attention(d, C, open) };
  }

  /* what management should look at, the most pressing first: [weight, area, text] */
  function attention(d, C, open) {
    var A = [], add = function (w, area, text) { A.push({ w: w, area: area, text: text }); }, c = d.collect || {};
    var late = (c.held || []).filter(function (h) { return h.late; });
    late.slice(0, 6).forEach(function (h) { add(3 + Math.min(n0(h.days) / 1000, 0.9), 'Collections', 'Claim No. ' + h.claim_no + ', ' + B(h.amount) + ': ' + String(h.stage || '').replace(/^./, function (x) { return x.toLowerCase(); }) + ' for ' + pl(n0(h.days), 'day') + '. Next: ' + String(h.next || 'follow up') + (h.owner ? ' (' + h.owner + ')' : '')); });
    if (late.length > 6) add(2.9, 'Collections', (late.length - 6) + ' more claims are past the alert days');
    (d.claims || []).filter(function (x) { return x.returned; }).forEach(function (x) { if (!late.some(function (h) { return h.claim_no === x.claim_no; })) add(2.8, 'Claims', 'Claim No. ' + x.claim_no + ' was returned this month' + (x.return_reason ? ': ' + x.return_reason : '')); });
    if (!(d.budget || {}).budget) add(1, 'Budget', 'There is no budget for contract year ' + (d.budget || {}).cycle + ' yet, so nothing can be compared');
    else {
      if (d.budget.budget.status !== 'Approved') add(1.1, 'Budget', 'The budget of contract year ' + d.budget.cycle + ' is still a draft');
      C.income.forEach(function (r) { if (r.key && r.b_todate && r.diff < 0 && -r.diff / r.b_todate > LIMIT) add(2 + Math.min(-r.diff / (C.ti.b_todate || 1), 0.7), 'Budget', 'Bill ' + r.key + (r.name ? ' ' + r.name : '') + ': claimed ' + B(-r.diff) + ' less than the budget to date (' + Math.round(r.pct * 100) + '%)'); });
      C.spend.forEach(function (r) { if (r.key && r.b_todate && r.diff > 0 && r.diff / r.b_todate > LIMIT) add(2 + Math.min(r.diff / (C.ts.b_todate || 1), 0.7), 'Budget', r.name + ': spent ' + B(r.diff) + ' more than the budget to date (' + Math.round(r.pct * 100) + '%)'); else if (r.key && !r.b_todate && r.a_todate > 0 && C.ts.year) add(1.5, 'Budget', r.name + ': ' + B(r.a_todate) + ' spent without a budget'); });
      if (C.occm.after != null && C.occm.after < 0) add(2.5, 'OCCM', 'The OCCM allowance is passed by ' + B(-C.occm.after) + ' if every waiting proposal is approved');
    }
    if (C.todo.length) add(0.8, 'Budget', pl(C.todo.length, 'purchase') + ' not sorted under a spending head yet');
    var nm = function (o) { return o.ref_no + (o.building ? ', ' + o.building : ''); }, today = String(d.today);
    open.forEach(function (o) {
      if (o.status === 'Submitted' && n0(o.waiting_days) >= 30) add(2.2 + Math.min(n0(o.waiting_days) / 1000, 0.5), 'OCCM', nm(o) + ': with the client for ' + o.waiting_days + ' days' + (o.value != null ? ', ' + B(o.value) : ''));
      if (o.status === 'Draft' && o.target_submit && o.target_submit < today) add(1.8, 'OCCM', nm(o) + ': was due to be submitted on ' + o.target_submit);
      if ((o.status === 'Approved' || o.status === 'In progress') && o.end_on && o.end_on < today) add(2.4, 'OCCM', nm(o) + ': works were due to finish on ' + o.end_on);
      if (o.status === 'Practical completion' && n0(o.cpc_wait) >= 30) add(1.7, 'OCCM', nm(o) + ': ' + o.cpc_wait + ' days after practical completion without the CPC');
    });
    return A.sort(function (a, b) { return b.w - a.w; });
  }

  /* sheets for xlsxFrom: every figure of the pack */
  function sheets(d, R) {
    var F = R.F, C = R.C, c = d.collect || {}, head = 'Monthly FM report ' + d.arza_no + ', ' + R.month, S = [];
    S.push({ name: 'Summary', cols: [44, 18, 18, 60], aoa: [[head], ['Figures as at', String(d.today)], [], ['This month', 'B$', 'Number'], ['Claims sent', F.sent, F.sent_n], ['Certified', F.certified, F.cert_n], ['LADs on the certified claims', F.lads], ['Payments received', F.paid, F.paid_n], ['Sent and not paid yet', F.outstanding, F.outstanding_n], ['OCCMs approved', F.occm_ok, F.occm_ok_n], ['Spent for the contract', F.spent], [],
      ['Needs attention']].concat(R.attention.map(function (a) { return [a.area + ': ' + a.text]; })).concat([[], ['Summary']], String(d.summary || '').split('\n').map(function (t) { return [t]; }), [[], ['Decisions needed']], String(d.decisions || '').split('\n').map(function (t) { return [t]; })) });
    S.push({ name: 'Claims', cols: [10, 12, 14, 22, 14, 14, 14, 14, 14], aoa: [['Claim no.', 'Work month', 'Bills', 'Status', 'Sent on', 'Certified on', 'Gross (B$)', 'LADs (B$)', 'Certified (B$)']].concat((d.claims || []).map(function (x) { return [x.claim_no, x.period || '', x.bills || '', x.status || '', x.sent_on || '', x.certified_on || '', n0(x.gross), n0(x.lad), x.certified == null ? '' : n0(x.certified)]; }), [[], ['Payments this month'], ['Date', 'Claim no.', 'Reference', '', '', '', 'B$']], (d.payments || []).map(function (p) { return [p.paid_on, p.claim_no, p.ref || '', '', '', '', n0(p.amount)]; })) });
    S.push({ name: 'Collections', cols: [28, 16, 12, 22, 12, 40, 36, 16], aoa: [['Position on ' + d.today], ['Stage', 'B$', 'Claims', 'Late']].concat((c.stages || []).map(function (s) { return [s.label, n0(s.amount), s.n, n0(s.late)]; }), [[], ['Age from the first submission', 'B$', 'Claims']], (c.ageing || []).map(function (a) { return [a.label, n0(a.amount), a.n]; }), [[], ['Claim no.', 'B$', 'Month', 'Stage', 'Days', 'Reason', 'Next action', 'Owner']], (c.held || []).map(function (h) { return [h.claim_no, n0(h.amount), h.period || '', h.stage || '', h.days == null ? '' : h.days, h.reason || '', h.next || '', h.owner || '']; })) });
    var rows = function (L, t) { return L.filter(function (r) { return r.year || r.a_year; }).map(function (r) { return [r.key ? (r.key === r.name ? r.name : r.key + ' ' + r.name) : r.name, n0(r.b[R.month]), n0(r.a[R.month]), r.b_todate, r.a_todate, r.diff, r.year]; }).concat([['Total ' + t.name, n0(t.b[R.month]), n0(t.a[R.month]), t.b_todate, t.a_todate, t.diff, t.year]]); };
    var H = function (x) { return [x, 'Budget, month', 'Actual, month', 'Budget to date', 'Actual to date', 'Difference', 'Budget, year']; };
    S.push({ name: 'Budget', cols: [40, 16, 16, 16, 16, 16, 16], aoa: [H('Income: work claimed (B$)')].concat(rows(C.income, Object.assign({ name: 'income' }, C.ti)), [[], H('Spending (B$)')], rows(C.spend, Object.assign({ name: 'spending' }, C.ts)), [[], ['OCCM allowance', C.occm.allow == null ? 'not set' : C.occm.allow], ['Approved', C.occm.used], ['With the client', C.occm.waiting]]) });
    S.push({ name: 'OCCM', cols: [18, 10, 26, 44, 22, 14, 14, 14, 14], aoa: [['Reference', 'Rev', 'Location', 'Scope', 'Status', 'Submitted', 'Approved', 'Works end', 'Value (B$)']].concat((d.occm || []).map(function (o) { return [o.ref_no, o.rev || 0, o.building || '', o.scope || '', o.status, o.submitted_on || '', o.approved_on || '', o.end_on || '', o.value == null ? '' : n0(o.value)]; })) });
    return S;
  }

  var api = { build: build, attention: attention, sheets: sheets, money: B, monthEnd: monthEnd, next: next, OCCM: OCCM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FmPack = api;
})(this);
