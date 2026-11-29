// v4.3.0 programme (src/prog.js) — synthetic data only. node test/t_prog.js
const fs = require('fs'), path = require('path');
const P = require('../src/prog.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

// calendar: Friday + Sunday off (ARZA 5-day), 4 Jan 2027 is a Monday
const C = P.calendar('0000101');
eq([C.wdDate('2027-01-04', 0), C.wdDate('2027-01-04', 3), C.wdDate('2027-01-04', 4), C.wdDate('2027-01-04', 6)], ['2027-01-04', '2027-01-07', '2027-01-09', '2027-01-12'], 'working days skip Friday and Sunday');
eq(C.wdDate('2027-01-08', 0), '2027-01-09', 'day 0 on a Friday moves to Saturday');
eq(P.calendar('0000101', ['2027-01-05']).wdDate('2027-01-04', 1), '2027-01-06', 'holiday skipped when given');
eq(P.calendar('0000100').wdDate('2027-01-04', 5), '2027-01-10', '6-day week (Friday off) works Sunday');
eq(P.calendar('1111111').weekend, '0000101', 'no working day at all -> default pattern');

// a small programme in the workbook layout (rows 1 = P6 codes, 2 = labels)
const sheets = {
  TASK: [['task_code', 'status_code', 'wbs_id', 'task_name', 'task_type', 'target_drtn_hr_cnt', 'delete_record_flag'],
    ['Activity ID', 'Activity Status', 'WBS Code', 'Activity Name', 'Activity Type', 'Original Duration(d)', 'Delete This Row'],
    ['A1000', 'Not Started', 'X.1', 'Commencement', 'Start Milestone', 0, null],
    ['A0900', 'Not Started', 'X.1', 'Preliminaries', 'Level of Effort', 0, null],
    ['A1010', 'Not Started', 'X.2', 'Method statement', 'Task Dependent', 7, null],
    ['A1100', 'Not Started', 'X.2', 'Mobilisation', 'Task Dependent', 5, null],
    ['A2000', 'Not Started', 'X.3', 'Dismantle', 'Task Dependent', 15, null],
    ['A2005', 'Not Started', 'X.3', 'Scaffold', 'Task Dependent', 8, null],
    ['A3000', 'Not Started', 'X.3', 'Repair', 'Task Dependent', 10, null],
    ['A9000', 'Not Started', 'X.9', 'Completion', 'Finish Milestone', 0, null],
    ['A9999', 'Not Started', 'X.9', 'Deleted row', 'Task Dependent', 3, 'Y']],
  TASKPRED: [['pred_proj_id', 'proj_id', 'pred_task_id', 'task_id', 'pred_type', 'lag_hr_cnt', 'delete_record_flag'],
    ['(*)Predecessor Project', '(*)Successor Project', 'Predecessor', 'Successor', 'Relationship Type', 'Lag(d)', 'Delete This Row'],
    ['X', 'X', 'A1000', 'A0900', 'SS', 0, null], ['X', 'X', 'A1000', 'A1010', 'SS', 0, null], ['X', 'X', 'A1000', 'A1100', 'SS', 0, null],
    ['X', 'X', 'A1100', 'A2000', 'FS', 0, null], ['X', 'X', 'A1010', 'A2000', 'FS', 0, null], ['X', 'X', 'A2000', 'A2005', 'SS', 3, null],
    ['X', 'X', 'A2005', 'A3000', 'FS', 0, null], ['X', 'X', 'A2000', 'A3000', 'FF', 2, null], ['X', 'X', 'A3000', 'A9000', 'FS', 0, null]],
  Programme: [['PROGRAMME & CASH FLOW'], [], ['ARZA | X'], ['Contract commencement / site possession', null, new Date(2027, 0, 4)], ['Weekend pattern (Mon..Sun, 1 = non-working)', null, '0000101'], [],
    ['Activity ID', 'Activity name', 'WBS', 'Type', 'Dur (wd)', 'Predecessors', 'ES (wd)', 'EF (wd)', 'LF (wd)', 'Total float (wd)', 'Start', 'Finish', 'Budget (B$)', 'BQ items'],
    ['A0900', 'Preliminaries', 'X.1', 'LOE', 0, null, 0, 0, null, null, null, null, 10000, 'Bill 1'],
    ['A1100', 'Mobilisation', 'X.2', 'Task', 5, null, 0, 5, null, null, null, null, 2000, 'B1.1 H'],
    ['A2000', 'Dismantle', 'X.3', 'Task', 15, null, 7, 22, null, null, null, null, 18000, 'B3.4 A'],
    ['A3000', 'Repair', 'X.3', 'Task', 10, null, 18, 28, null, null, null, null, '20,000.00', 'B3.3 A']]
};
const R = P.readWorkbook(sheets);
eq([R.errors, R.acts.length, R.links.length, R.meta.day0, R.meta.weekend, R.meta.source], [[], 8, 9, '2027-01-04', '0000101', 'TASK / TASKPRED + Programme'], 'workbook read (deleted row skipped)');
eq(R.acts.map(a => a.type).join(','), 'Start MS,LOE,Task,Task,Task,Task,Task,Finish MS', 'P6 activity types normalised');
eq([R.acts.find(a => a.code === 'A3000').budget, R.acts.find(a => a.code === 'A2000').bq_items], [20000, 'B3.4 A'], 'budget and BQ refs from the Programme sheet');
const S = P.schedule(R.acts, R.links, '2027-01-04', C), A = c => S.acts.find(a => a.code === c);
eq(S.errors, [], 'no logic errors');
eq([A('A2000').es, A('A2000').ef, A('A2005').es, A('A2005').ef, A('A3000').es, A('A3000').ef], [7, 22, 10, 18, 18, 28], 'forward pass FS / SS+3 / FF+2: A3000 driven by FS of A2005 (18) - FF+2 gives 24-10=14');
eq([S.finish_wd, A('A9000').es, A('A9000').finish, S.finish], [28, 28, '2027-02-10', '2027-02-10'], 'finish milestone on the last working day');
eq([A('A0900').es, A('A0900').ef, A('A0900').dur, A('A0900').tf], [0, 28, 28, null], 'LOE spans the whole programme');
eq([A('A1010').tf, A('A1100').tf, A('A2000').tf, A('A2005').tf, A('A3000').tf], [0, 2, 0, 0, 0], 'total float');
eq([A('A1010').start, A('A1010').finish, A('A2000').start], ['2027-01-04', '2027-01-12', '2027-01-13'], 'dates on the 5-day calendar');
eq(P.schedule([{ code: 'A', dur: 1 }, { code: 'B', dur: 1 }], [{ pred: 'A', succ: 'B' }, { pred: 'B', succ: 'A' }], '2027-01-04', C).errors[0].indexOf('Logic loop') === 0, true, 'loop detected');
eq(P.schedule([{ code: 'A', dur: 1 }], [{ pred: 'A', succ: 'Z' }], '2027-01-04', C).errors, ['Link A -> Z: activity not found'], 'unknown link reported');
eq(P.readWorkbook({ Foo: [[1]] }).errors[0].indexOf('No TASK') === 0, true, 'no programme sheets -> message');
eq(P.readWorkbook({ TASK: [['task_code', 'status_code', 'wbs_id', 'task_name', 'task_type', 'target_drtn_hr_cnt'], ['A', '', '', 'x', 'TT_Task', 2]] }).warnings.length, 1, 'TASK alone: warning, no logic');

// weights, planned vs actual
const acts = S.acts.map((a, i) => Object.assign(a, { id: i + 1, bl_start: a.start, bl_finish: a.finish, pct: 0 }));
eq(P.weights(acts), 'cost', 'cost-weighted when budgets exist');
eq([A('A0900').w, A('A3000').w, A('A1000').w, A('A1010').w], [0.2, 0.4, 0, 0], 'weights = budget shares; milestones 0');
eq(P.weights([{ type: 'Task', dur: 3 }, { type: 'Task', dur: 1 }, { type: 'Start MS', dur: 0 }]), 'duration', 'duration weights when not cost-loaded');
eq(P.plannedFrac({ bl_start: '2027-01-01', bl_finish: '2027-01-10' }, '2027-01-05'), 0.5, 'planned fraction linear in calendar days (finish day included)');
const E = [{ id: 1, activity_id: A('A1100').id, entry_date: '2027-01-08', pct: 100 }, { id: 2, activity_id: A('A2000').id, entry_date: '2027-01-20', pct: 30 },
  { id: 3, activity_id: A('A2000').id, entry_date: '2027-01-27', pct: 50 }];
const st = P.status(acts, E, '2027-01-27');
// planned: LOE 0.2 x 24/38 days (4 Jan-10 Feb) = 0.1263 + A1100 0.04 x 1 + A2000 0.36 x 15/21 (13 Jan-2 Feb) = 0.2571 + A3000 0 = 0.4235
// actual: LOE 0.1263 + 0.04 + A2000 0.36 x 0.5 = 0.3463
eq([st.planned, st.actual, st.variance], [0.4235, 0.3463, -0.0771], 'planned vs actual (LOE follows time)');
eq(P.pctAt(E.filter(e => e.activity_id === A('A2000').id), '2027-01-25'), 30, 'latest % on or before the date');
const cv = P.curve(acts, E, '2027-01-27');
eq([cv.length, cv[0].month, cv[1].planned, cv[1].actual], [2, '2027-01', 1, null], 'S-curve months; no actual after today');
eq(P.lookahead(acts.map(a => Object.assign({}, a, { pct: a.code === 'A1100' ? 100 : a.pct })), '2027-01-27', 14).map(a => a.code), ['A1010', 'A2000', 'A2005', 'A3000', 'A9000'], 'look-ahead: late, running and starting in 14 days; completed and LOE out');
const F = P.flags(acts.map(a => Object.assign({}, a, { pct: a.code === 'A2000' ? 50 : a.pct })), '2027-01-27');
eq([F.find(f => f.code === 'A1010').late_finish, F.find(f => f.code === 'A2005').late_start, F.find(f => f.code === 'A2000').late_start, F.find(f => f.code === 'A0900').late_finish],
  [true, true, false, false], 'late start / late finish flags (LOE never late)');

// the copy embedded in index.html is the same as src/prog.js
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), src = fs.readFileSync(path.join(__dirname, '..', 'src', 'prog.js'), 'utf8').trim();
eq(html.indexOf('<script>\n' + src + '\n</script>') >= 0, true, 'index.html embeds src/prog.js unchanged');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
