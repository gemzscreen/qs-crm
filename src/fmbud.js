/*
 * QS CRM v5.23.0 — FM budget of one contract year: the income proposal from the BQ (rounds of work per month, places not under FM taken off, the OCCM allowance),
 * and budget against actual per bill, per spending head and per month. Pure functions: data of crm_fmbudget in, rows out. Browser global FmBud, Node module.exports.
 */
(function (root) {
  'use strict';

  function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
  function n0(x) { return Number(x) || 0; }
  function addM(ym, n) { var k = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0'); }
  function days(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); }
  function months(start) { var L = []; for (var i = 0; i < 12; i++) L.push(addM(start, i)); return L; }
  /* the rhythm of an item: M monthly, Q quarterly, HY half-yearly, Y yearly, S a sum paid in equal months (instalment), '' not in the year by itself.
     The description says it, else the BQ quantity does: 20 lots in 5 years = 4 a year */
  function rhythm(i, yrs) { var d = String(i.description || '');
    if (i.basis === 'Monthly') return 'M'; if (i.basis === 'Instalment') return 'S';
    if (/quarterly|\(\s*Q\s*\)/i.test(d)) return 'Q'; if (/half[\s-]*ye|bi-?annual|\(\s*HY\s*\)|twice (a|per) year/i.test(d)) return 'HY';
    if (/\byearly|annual|\(\s*Y\s*\)|once (a|per) year/i.test(d)) return 'Y'; if (/monthly|\(\s*M\s*\)/i.test(d)) return 'M';
    return i.basis === 'Quantity' && n0(i.rate) ? { 12: 'M', 4: 'Q', 2: 'HY', 1: 'Y' }[n0(i.qty) / (yrs || 5)] || '' : ''; }
  /* months (1..12 of the contract year) in which the rounds fall; contract years from December: Q = Feb, May, Aug, Nov, HY = May, Nov, Y = Nov */
  var ROUNDS = { Q: [3, 6, 9, 12], HY: [6, 12], Y: [12] };
  function rounds(b) { var o = {}; ['Q', 'HY', 'Y'].forEach(function (k) { var L = b && b.rounds && b.rounds[k]; o[k] = Array.isArray(L) && L.length ? L.map(Number).filter(function (n) { return n >= 1 && n <= 12; }).sort(function (a, c) { return a - c; }) : ROUNDS[k].slice(); }); return o; }
  /* share of the month the place is not under FM (overlapping periods counted once) */
  function outShare(L, ym) { if (!L || !L.length) return 0; var n = days(ym), c = 0; for (var d = 1; d <= n; d++) { var x = ym + '-' + String(d).padStart(2, '0'); if (L.some(function (o) { return o[1] <= x && (!o[2] || o[2] >= x); })) c++; } return c / n; }

  /* the income a full year of the BQ brings: {full, off (places not under FM, as minus), left out items}, per bill and month. occm = allowance of the year */
  function propose(D, rd, allow) {
    var M = months(D.start), R = rounds({ rounds: rd }), full = {}, off = {}, none = [], out = {}, yrs = (D.months_n || 60) / 12;
    var add = function (T, b, m, v) { if (!v) return; T[b] = T[b] || {}; T[b][m] = r2((T[b][m] || 0) + v); };
    (D.out || []).forEach(function (o) { (out[o[0]] = out[o[0]] || []).push(o); });
    (D.items || []).forEach(function (i) {
      if (i.bill === 'B1') return; var k = rhythm(i, yrs), rate = n0(i.rate), o = out[i.id];
      if (!k) { none.push(i); return; }
      if (k === 'M' || k === 'S') { var v = k === 'S' ? r2(n0(i.amount) / (D.months_n || 60)) : i.basis === 'Monthly' ? rate : rate * Math.max(1, Math.round(n0(i.qty) / (D.months_n || 60)));
        M.forEach(function (m) { add(full, i.bill, m, v); if (k === 'M') add(off, i.bill, m, -r2(v * outShare(o, m))); }); return; }
      var ny = { Q: 4, HY: 2, Y: 1 }[k], lots = Math.max(1, Math.round(n0(i.qty) / (ny * yrs)));
      R[k].slice(0, ny).forEach(function (n) { var m = M[n - 1]; add(full, i.bill, m, rate * lots); if (outShare(o, m) >= 0.5) add(off, i.bill, m, -r2(rate * lots)); });
    });
    // OCCM: the proposals of the year in the month they end (else 3 months from now), the rest of the allowance in the last month
    var A = n0(allow), left = A, now = String(D.today).slice(0, 7), occ = {};
    if (A) { (D.occm || []).filter(function (x) { return x.group !== 'draft' && n0(x.value); }).forEach(function (x) { var m = String(x.pc_on || x.end_on || x.start_on || '').slice(0, 7) || addM(now, 3); if (M.indexOf(m) < 0) m = m < M[0] ? M[0] : M[11]; var v = Math.min(n0(x.value), left); left = r2(left - v); if (v) occ[m] = r2((occ[m] || 0) + v); });
      if (left > 0) occ[M[11]] = r2((occ[M[11]] || 0) + left); full.B1 = occ; }
    var net = {}; Object.keys(full).forEach(function (b) { net[b] = {}; M.forEach(function (m) { var v = r2((full[b][m] || 0) + ((off[b] || {})[m] || 0)); if (v > 0) net[b][m] = v; }); });
    return { months: M, full: full, off: off, net: net, none: none, rounds: R };
  }

  /* budget lines -> {income:{bill:{month:amt}}, spend:{head:{...}}} and back */
  function unpack(L) { var o = { income: {}, spend: {} }; (L || []).forEach(function (x) { (o[x[0]][x[1]] = o[x[0]][x[1]] || {})[x[2]] = n0(x[3]); }); return o; }
  function pack(o) { var L = []; ['income', 'spend'].forEach(function (k) { Object.keys(o[k] || {}).forEach(function (h) { Object.keys(o[k][h]).forEach(function (m) { var v = r2(o[k][h][m]); if (v > 0) L.push([k, h, m, v]); }); }); }); return L; }
  function sum(T, f) { var t = 0; Object.keys(T || {}).forEach(function (k) { if (!f || f(k)) t += T[k]; }); return r2(t); }

  /* budget against actual. "To date" = the finished months of the year (the running month is left out of both sides) */
  function compare(D) {
    var M = months(D.start), B = unpack(D.lines), now = String(D.today).slice(0, 7), done = M.filter(function (m) { return m < now; }), isD = function (m) { return done.indexOf(m) >= 0; }, inY = function (m) { return M.indexOf(m) >= 0; };
    var act = { income: {}, spend: {} }, draft = 0, before = {}, put = function (T, h, m, v) { T[h] = T[h] || {}; T[h][m] = r2((T[h][m] || 0) + v); };
    (D.income || []).forEach(function (x) { if (inY(x[1])) { put(act.income, x[0], x[1], n0(x[2])); draft += n0(x[3]); } else if (x[1] < M[0]) before[x[0]] = r2((before[x[0]] || 0) + n0(x[2])); });
    var todo = []; (D.spend || []).forEach(function (x) { if (!x.head) todo.push(x); put(act.spend, x.head || '', String(x.date).slice(0, 7), n0(x.amt)); });
    var row = function (kind, h, name) { var b = B[kind][h] || {}, a = act[kind][h] || {}, o = { key: h, name: name, b: b, a: a, year: sum(b), b_todate: sum(b, isD), a_todate: sum(a, isD), a_year: sum(a) };
      o.diff = r2(o.a_todate - o.b_todate); o.pct = o.b_todate ? o.a_todate / o.b_todate : null; o.left = r2(o.year - o.a_year); return o; };
    var inc = (D.bills || []).map(function (b) { var o = row('income', b.bill, b.name); o.contract = n0(b.sum); o.before = before[b.bill] || 0; return o; }); if (act.income['']) inc.push(row('income', '', 'Claims kept as totals (several bills)'));
    var sp = (D.heads || []).map(function (h) { return row('spend', h, h); }); if (act.spend['']) sp.push(row('spend', '', 'Not sorted yet'));
    var tot = function (L) { var o = { b: {}, a: {} }; ['year', 'b_todate', 'a_todate', 'a_year', 'diff', 'left', 'contract', 'before'].forEach(function (k) { o[k] = r2(L.reduce(function (s, x) { return s + (x[k] || 0); }, 0)); });
      M.forEach(function (m) { o.b[m] = r2(L.reduce(function (s, x) { return s + (x.b[m] || 0); }, 0)); o.a[m] = r2(L.reduce(function (s, x) { return s + (x.a[m] || 0); }, 0)); }); o.pct = o.b_todate ? o.a_todate / o.b_todate : null; return o; };
    var A = D.budget && D.budget.occm_allow != null ? n0(D.budget.occm_allow) : null, g = { used: 0, waiting: 0, draft: 0 }, unp = 0; (D.occm || []).forEach(function (x) { if (x.value == null) unp++; g[x.group] = r2(g[x.group] + n0(x.value)); });
    // the government year runs April to March
    var fy = {}, fa = {}; M.forEach(function (m) { var y = +m.slice(0, 4) - (+m.slice(5, 7) < 4 ? 1 : 0), k = y + '/' + (y + 1); fy[k] = 0; fa[k] = 0; }); var ti = tot(inc), ts = tot(sp);
    M.forEach(function (m) { var y = +m.slice(0, 4) - (+m.slice(5, 7) < 4 ? 1 : 0), k = y + '/' + (y + 1); fy[k] = r2(fy[k] + ti.b[m]); fa[k] = r2(fa[k] + ti.a[m]); });
    return { months: M, done: done, now: now, income: inc, spend: sp, ti: ti, ts: ts, draft: r2(draft), todo: todo, lad: r2((D.lad || []).reduce(function (s, x) { return s + n0(x[1]); }, 0)),
      occm: { allow: A, used: g.used, waiting: g.waiting, draft: g.draft, left: A == null ? null : r2(A - g.used), after: A == null ? null : r2(A - g.used - g.waiting), unpriced: unp },
      fy: Object.keys(fy).map(function (k) { return { year: k, budget: fy[k], actual: fa[k] }; }) };
  }

  var api = { months: months, rhythm: rhythm, rounds: rounds, outShare: outShare, propose: propose, unpack: unpack, pack: pack, compare: compare };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FmBud = api;
})(this);
