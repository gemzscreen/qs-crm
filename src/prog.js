/*
 * QS CRM v4.3.0 — Programme of works: working calendar, CPM scheduling, ARZA tender-workbook reader (TASK / TASKPRED / Programme),
 * cost weights, planned vs actual, S-curve, 2-week look-ahead and delay flags.
 * Pure functions: data in, figures out. Works in the browser (global Prog) and in Node (module.exports).
 * Units: durations and lags in working days (as the workbook and its P6 import guide). Day 0 = the first working day on / after the
 * day-0 date. Progress is measured linearly in calendar days between the baseline start and finish (the database bell uses the same rule).
 */
(function (root) {
  'use strict';

  var TYPES = ['Task', 'LOE', 'Start MS', 'Finish MS'];
  var REL = ['FS', 'SS', 'FF', 'SF'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function dt(s) { return new Date(String(s).slice(0, 10) + 'T00:00:00Z'); }
  function addDays(s, n) { var d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function days(a, b) { return Math.round((dt(b) - dt(a)) / 86400000); }
  function r4(x) { return Math.round(x * 10000) / 10000; }

  /* working calendar: weekend pattern Mon..Sun ('0000101' = Friday and Sunday off), optional holiday dates */
  function calendar(weekend, holidays) {
    var w = /^[01]{7}$/.test(String(weekend || '')) ? String(weekend) : '0000101', H = {};
    if (w === '1111111') w = '0000101';
    (holidays || []).forEach(function (h) { H[String(h).slice(0, 10)] = 1; });
    function working(s) { var d = dt(s).getUTCDay(); return w.charAt((d + 6) % 7) === '0' && !H[s]; }
    var cache = {};
    return {
      weekend: w, working: working,
      /* date of working day n (0 = first working day on / after day0) */
      wdDate: function (day0, n) {
        var k = day0 + '|' + n; if (cache[k]) return cache[k];
        var s = day0; while (!working(s)) s = addDays(s, 1);
        var i = 0; while (i < n) { s = addDays(s, 1); if (working(s)) i++; }
        return (cache[k] = s);
      },
      /* working days from day0 up to (not incl.) date s */
      wdBetween: function (a, b) { var n = 0, s = a; while (s < b) { if (working(s)) n++; s = addDays(s, 1); } return n; }
    };
  }
  function normType(t) {
    var s = String(t || '').toLowerCase().replace(/^tt_/, '');
    if (/level|^loe/.test(s)) return 'LOE';
    if (/finish\s*m|finmile|finish ms/.test(s)) return 'Finish MS';
    if (/start\s*m|^mile|start ms/.test(s)) return 'Start MS';
    return 'Task';
  }
  function normRel(t) { var s = String(t || 'FS').toUpperCase().replace(/^PR_/, ''); return REL.indexOf(s) >= 0 ? s : 'FS'; }

  /* CPM: acts [{code, type, dur}], links [{pred, succ, type, lag}] -> {acts with es, ef, ls, lf, tf, critical, start, finish; finish wd; errors} */
  function schedule(acts, links, day0, cal) {
    var A = {}, order = [], errs = [];
    acts.forEach(function (a) { var c = String(a.code); if (A[c]) { errs.push('Activity ' + c + ' appears twice'); return; }
      A[c] = Object.assign({}, a, { code: c, type: normType(a.type), dur: Math.max(0, Math.round(+a.dur || 0)), preds: [], succs: [] }); order.push(c); });
    (links || []).forEach(function (l) { var p = String(l.pred), s = String(l.succ);
      if (!A[p] || !A[s]) { errs.push('Link ' + p + ' -> ' + s + ': activity not found'); return; }
      if (p === s) { errs.push('Link ' + p + ' -> ' + s + ': an activity cannot follow itself'); return; }
      var L = { pred: p, succ: s, type: normRel(l.type), lag: Math.round(+l.lag || 0) }; A[s].preds.push(L); A[p].succs.push(L); });
    Object.keys(A).forEach(function (c) { var a = A[c]; if (a.type === 'Start MS' || a.type === 'Finish MS') a.dur = 0; });
    // topological order (LOE spans are set after the others)
    var indeg = {}, q = [], topo = [];
    order.forEach(function (c) { indeg[c] = A[c].preds.length; if (!indeg[c]) q.push(c); });
    while (q.length) { var c = q.shift(); topo.push(c); A[c].succs.forEach(function (l) { if (--indeg[l.succ] === 0) q.push(l.succ); }); }
    if (topo.length < order.length) { errs.push('Logic loop between: ' + order.filter(function (c) { return indeg[c] > 0; }).slice(0, 8).join(', ')); return { acts: [], errors: errs }; }
    var cand = function (a, l) { var p = A[l.pred], d = a.type === 'LOE' ? 0 : a.dur;
      return l.type === 'FS' ? p.ef + l.lag : l.type === 'SS' ? p.es + l.lag : l.type === 'FF' ? p.ef + l.lag - d : p.es + l.lag - d; };
    topo.forEach(function (c) { var a = A[c], es = 0;
      a.preds.forEach(function (l) { if (a.type === 'LOE' && (l.type === 'FF' || l.type === 'SF')) return; es = Math.max(es, cand(a, l)); });
      a.es = Math.max(0, es); a.ef = a.es + (a.type === 'LOE' ? 0 : a.dur); });
    var fin = 0; topo.forEach(function (c) { if (A[c].type !== 'LOE') fin = Math.max(fin, A[c].ef); });
    // LOE: from its start predecessors to its FF predecessor, else to the end of the programme
    topo.forEach(function (c) { var a = A[c]; if (a.type !== 'LOE') return; var ff = null;
      a.preds.forEach(function (l) { if (l.type === 'FF') ff = Math.max(ff == null ? 0 : ff, A[l.pred].ef + l.lag); });
      a.ef = Math.max(a.es, ff == null ? fin : ff); a.dur = a.ef - a.es; });
    // backward pass
    topo.slice().reverse().forEach(function (c) { var a = A[c], lf = fin;
      if (a.type === 'LOE') { a.lf = a.ef; a.ls = a.es; return; }
      a.succs.forEach(function (l) { var s = A[l.succ]; if (s.type === 'LOE') return;
        var v = l.type === 'FS' ? s.ls - l.lag : l.type === 'SS' ? s.ls - l.lag + a.dur : l.type === 'FF' ? s.lf - l.lag : s.lf - l.lag + a.dur; lf = Math.min(lf, v); });
      a.lf = lf; a.ls = lf - a.dur; });
    var out = order.map(function (c) { var a = A[c], tf = a.type === 'LOE' ? null : a.lf - a.ef;
      var st = cal.wdDate(day0, a.es), fi = a.type === 'Finish MS' ? cal.wdDate(day0, Math.max(a.es - 1, 0)) : a.dur > 0 ? cal.wdDate(day0, a.ef - 1) : st;
      if (a.type === 'Finish MS') st = fi;
      return { code: a.code, name: a.name, wbs: a.wbs, type: a.type, dur: a.dur, es: a.es, ef: a.ef, tf: tf, critical: tf != null && tf <= 0,
        start: st, finish: fi, budget: a.budget, bq_items: a.bq_items, preds: a.preds.map(function (l) { return l.pred + ' ' + l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''); }).join('; ') };
    });
    return { acts: out, finish_wd: fin, finish: cal.wdDate(day0, Math.max(fin - 1, 0)), errors: errs };
  }

  /* ---------- the ARZA tender workbook: TASK + TASKPRED (P6 field codes on row 1) and the optional Programme sheet ---------- */
  function cell(v) { return v == null ? '' : Object.prototype.toString.call(v) === '[object Date]' ? iso(new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()))) : String(v).trim(); }
  function num(v) { if (v == null || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,\sB$]/g, '')); return isFinite(n) ? n : null; }
  function serialDate(v) { if (typeof v === 'number' && v > 20000 && v < 80000) return iso(new Date(Math.round((v - 25569) * 86400000))); var s = cell(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
  function colsOf(row, want) { var m = {}; (row || []).forEach(function (h, i) { var k = String(h == null ? '' : h).trim().toLowerCase(); Object.keys(want).forEach(function (key) { if (m[key] == null && want[key].indexOf(k) >= 0) m[key] = i; }); }); return m; }
  /* sheets: {name: array of rows}. Returns {acts, links, meta:{day0, weekend, title, source}, errors, warnings} */
  function readWorkbook(sheets) {
    var names = Object.keys(sheets), find = function (n) { for (var i = 0; i < names.length; i++) if (names[i].trim().toUpperCase() === n) return sheets[names[i]]; return null; };
    var T = find('TASK'), P = find('TASKPRED'), G = find('PROGRAMME'), errs = [], warn = [], acts = [], links = [], meta = { source: '' };
    if (T) {
      var h = colsOf(T[0], { code: ['task_code', 'activity id'], wbs: ['wbs_id', 'wbs code', 'wbs'], name: ['task_name', 'activity name'], type: ['task_type', 'activity type'],
        dur: ['target_drtn_hr_cnt', 'original duration(d)', 'original duration', 'duration'] });
      if (h.code == null || h.name == null) errs.push('TASK sheet: the columns task_code and task_name are missing');
      else T.slice(1).forEach(function (r) { var c = cell(r[h.code]); if (!c || /^activity id$/i.test(c)) return; if (r[6] && /^y/i.test(cell(r[6]))) return;
        acts.push({ code: c, name: cell(r[h.name]), wbs: h.wbs != null ? cell(r[h.wbs]) : '', type: normType(h.type != null ? r[h.type] : ''), dur: num(r[h.dur]) || 0 }); });
      meta.source = 'TASK / TASKPRED';
    }
    if (P) {
      var k = colsOf(P[0], { pred: ['pred_task_id', 'predecessor'], succ: ['task_id', 'successor'], type: ['pred_type', 'relationship type'], lag: ['lag_hr_cnt', 'lag(d)', 'lag'] });
      if (k.pred == null || k.succ == null) errs.push('TASKPRED sheet: the columns pred_task_id and task_id are missing');
      else P.slice(1).forEach(function (r) { var p = cell(r[k.pred]), s = cell(r[k.succ]); if (!p || !s || /^predecessor$/i.test(p)) return; if (r[6] && /^y/i.test(cell(r[6]))) return;
        links.push({ pred: p, succ: s, type: normRel(k.type != null ? r[k.type] : 'FS'), lag: num(r[k.lag]) || 0 }); });
    } else if (T) warn.push('No TASKPRED sheet: activities have no logic (each starts on day 0)');
    if (G) {
      var hr = -1; for (var i = 0; i < Math.min(G.length, 40); i++) if (cell((G[i] || [])[0]).toLowerCase() === 'activity id') { hr = i; break; }
      for (var j = 0; j < (hr < 0 ? Math.min(G.length, 15) : hr); j++) { var lab = cell((G[j] || [])[0]).toLowerCase(), v = (G[j] || [])[2];
        if (/weekend pattern/.test(lab) && /^[01]{7}$/.test(cell(v))) meta.weekend = cell(v);
        else if (!meta.day0 && /(day 0|site possession|commencement|letter of acceptance)/.test(lab) && serialDate(v)) { meta.day0 = serialDate(v); meta.day0_label = cell((G[j] || [])[0]); }
      }
      if (j > 0) meta.title = cell((G[0] || [])[0]);
      if (hr >= 0) {
        var g = colsOf(G[hr], { code: ['activity id'], name: ['activity name'], wbs: ['wbs'], type: ['type'], dur: ['dur (wd)', 'duration'], budget: ['budget (b$)', 'budget'],
          bq: ['bq items', 'schedule of price items', 'bq refs'], es: ['es (wd)'], ef: ['ef (wd)'] }), byCode = {};
        acts.forEach(function (a) { byCode[a.code] = a; });
        G.slice(hr + 1).forEach(function (r) { var c = cell(r[g.code]); if (!c) return; var a = byCode[c];
          if (!a) { if (T) { warn.push('Programme sheet activity ' + c + ' is not in TASK - left out'); return; }
            a = { code: c, name: cell(r[g.name]), wbs: g.wbs != null ? cell(r[g.wbs]) : '', type: normType(r[g.type]), dur: num(r[g.dur]) || 0 }; acts.push(a); byCode[c] = a; }
          if (g.budget != null) a.budget = num(r[g.budget]);
          if (g.bq != null) a.bq_items = cell(r[g.bq]);
          if (g.es != null) a.wb_es = num(r[g.es]); if (g.ef != null) a.wb_ef = num(r[g.ef]);
        });
        meta.source = meta.source ? meta.source + ' + Programme' : 'Programme sheet (no logic)';
      }
    }
    if (!T && !G) errs.push('No TASK / TASKPRED or Programme sheet found - use the ARZA tender workbook or its P6 import file');
    if (!acts.length && !errs.length) errs.push('No activities found');
    return { acts: acts, links: links, meta: meta, errors: errs, warnings: warn };
  }

  /* weights: budget share when the programme is cost-loaded, else duration share; milestones 0 */
  function weights(acts) {
    var tb = 0, td = 0; acts.forEach(function (a) { if (/MS$/.test(a.type)) return; tb += Math.max(+a.budget || 0, 0); td += +a.dur || 0; });
    var basis = tb > 0 ? 'cost' : 'duration';
    acts.forEach(function (a) { a.w = /MS$/.test(a.type) ? 0 : basis === 'cost' ? Math.max(+a.budget || 0, 0) / tb : td ? (+a.dur || 0) / td : 0; });
    return basis;
  }
  /* planned fraction of one activity at date d: linear in calendar days over the baseline (finish day included) */
  function plannedFrac(a, d) {
    var s = a.bl_start || a.start, f = a.bl_finish || a.finish; if (!s || !f) return 0;
    if (d < s) return 0; if (d >= f) return 1;
    return (days(s, d) + 1) / (days(s, f) + 1);
  }
  /* the activity's % to date at date d from its progress entries (sorted any way) */
  function pctAt(entries, d) { var best = null; (entries || []).forEach(function (e) { if (e.entry_date <= d && (!best || e.entry_date > best.entry_date || (e.entry_date === best.entry_date && (e.id || 0) > (best.id || 0)))) best = e; }); return best ? +best.pct : 0; }
  /* project planned and actual % at date d (LOE progress follows time) */
  function status(acts, entries, d) {
    var E = {}; (entries || []).forEach(function (e) { (E[e.activity_id] = E[e.activity_id] || []).push(e); });
    var pl = 0, ac = 0;
    acts.forEach(function (a) { var w = +a.w || 0; if (!w) return; var p = plannedFrac(a, d); pl += w * p; ac += w * (a.type === 'LOE' ? p : pctAt(E[a.id], d) / 100); });
    return { planned: r4(pl), actual: r4(ac), variance: r4(ac - pl) };
  }
  /* monthly S-curve from the first baseline month to the last (actual only up to today) */
  function curve(acts, entries, today) {
    var s = null, f = null; acts.forEach(function (a) { var x = a.bl_start || a.start, y = a.bl_finish || a.finish; if (x && (!s || x < s)) s = x; if (y && (!f || y > f)) f = y; });
    if (!s) return [];
    var out = [], m = s.slice(0, 7); var end = (f > today ? f : today).slice(0, 7);
    while (m <= end && out.length < 120) {
      var y = +m.slice(0, 4), mo = +m.slice(5, 7), last = iso(new Date(Date.UTC(y, mo, 0)));
      var st = status(acts, entries, last), stT = status(acts, entries, last > today ? today : last);
      out.push({ month: m, end: last, planned: st.planned, actual: m <= today.slice(0, 7) ? stT.actual : null });
      m = mo === 12 ? (y + 1) + '-01' : y + '-' + pad(mo + 1);
    }
    return out;
  }
  /* activities to work on in the next n days (not complete; starting or running in the window, or late) */
  function lookahead(acts, today, n) {
    var to = addDays(today, n || 14);
    return acts.filter(function (a) { if (a.type === 'LOE' || a.type === 'Start MS' || +a.pct >= 100) return false; var s = a.start, f = a.finish; if (!s) return false;
      return (s <= to && f >= today) || (f < today) || (+a.pct > 0); })
      .sort(function (a, b) { return String(a.start).localeCompare(String(b.start)) || String(a.code).localeCompare(String(b.code)); });
  }
  /* delay flags: late start (baseline start passed, not started), late finish (baseline finish passed, not complete); LOE and start milestones are never late */
  function flags(acts, today) {
    return acts.map(function (a) {
      var s = a.bl_start || a.start, f = a.bl_finish || a.finish, p = +a.pct || 0, lateS = false, lateF = false;
      if (a.type !== 'LOE' && a.type !== 'Start MS') { lateS = !!s && s < today && p <= 0 && !a.act_start; lateF = !!f && f < today && p < 100; }
      return { code: a.code, late_start: lateS, late_finish: lateF, days_late: lateF ? days(f, today) : lateS ? days(s, today) : 0 };
    });
  }
  var BEHIND = 0.05;

  var api = { TYPES: TYPES, REL: REL, BEHIND: BEHIND, calendar: calendar, schedule: schedule, readWorkbook: readWorkbook, weights: weights, plannedFrac: plannedFrac,
    pctAt: pctAt, status: status, curve: curve, lookahead: lookahead, flags: flags, normType: normType, normRel: normRel, addDays: addDays, days: days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Prog = api;
})(this);
