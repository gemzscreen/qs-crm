// v4.4.0 quantities & manpower (src/qty.js) — synthetic data only. node test/t_qty.js
const fs = require('fs'), path = require('path');
const Q = require('../src/qty.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

// measurement maths (same rule as crm_qtysave)
eq(Q.dims({ nos: 1, l: 20, w: 1.2, h: 1.5 }), 36, '1 x 20 x 1.2 x 1.5 = 36');
eq(Q.dims({ nos: -1, l: '2', w: '1.2', h: '1.5' }), -3.6, 'negative Nos = deduction');
eq(Q.dims({ l: '12.5', w: '' }), 12.5, 'blank dimensions ignored');
eq(Q.dims({ qty: 5 }), null, 'no dimension -> null');
eq(Q.qtyOf({ qty: '5' }), 5, 'typed qty when no dimension');
eq(Q.qtyOf({ l: 3, w: 2, qty: 999 }), 6, 'dimensions win over the typed qty');
eq(Q.dims({ nos: 3, l: 0.333 }), 0.999, 'rounded to 3 decimals');
eq(Q.num('1,250.5'), 1250.5, 'thousands separator');

// measure sets
const rows = [{ measure_set: 'Interim 1', imported_at: '2026-11-02 10:00' }, { measure_set: 'Site', measured_date: '2026-12-01' }, { measure_set: 'Site', measured_date: '2026-12-03' },
  { measure_set: 'Final', imported_at: '2026-11-20' }];
eq(Q.sets(rows).map(s => [s.k, s.n, s.last]), [['Site', 2, '2026-12-03'], ['Final', 1, '2026-11-20'], ['Interim 1', 1, '2026-11-02']], 'sets: Site first, then by name, with last dates');
eq(Q.defaultSet(rows), 'Site', 'default = Site when it has lines');
eq(Q.defaultSet(rows.filter(r => r.measure_set !== 'Site')), 'Final', 'else the latest measured set');
eq(Q.defaultSet([]), 'Site', 'no lines -> Site');

const items = [{ item_id: 'B2.1.A', description: 'Excavate', unit: 'm3', qty: 100, ab_qty: 72, flag: 'Under −10%', lines: 2 },
  { item_id: 'B2.1.B', description: 'Blinding', unit: 'm2', qty: 50, ab_qty: null, flag: 'Not measured', lines: 0 },
  { item_id: 'B2.9', description: 'Preliminaries', unit: 'LS', qty: 1, ab_qty: null, lump: true, flag: 'Lump sum (carried)', lines: 0 },
  { item_id: 'B2', description: 'BILL 2 heading', qty: null, ab_qty: null, lines: 0 }];
eq(Q.filterItems(items, 'all').map(i => i.item_id), ['B2.1.A', 'B2.1.B', 'B2.9'], 'headings left out');
eq(Q.filterItems(items, 'measured').map(i => i.item_id), ['B2.1.A'], 'measured');
eq(Q.filterItems(items, 'not').map(i => i.item_id), ['B2.1.B'], 'not measured (lump sums carried, not counted)');
eq(Q.filterItems(items, 'over').map(i => i.item_id), ['B2.1.A'], 'beyond 10%');
eq(Q.filterItems(items, 'all', 'blind m2').map(i => i.item_id), ['B2.1.B'], 'search words');

// manpower: day sheets (costs from the database; null for roles without amounts)
const E = [
  { date: '2026-12-01', code: 'L01', trade: 'Gen', party: 'ARZA', workers: 4, mandays: 4, ot_mandays: 1, cost: 275 },
  { date: '2026-12-01', code: 'L03', trade: 'Bar', party: 'Sample Rebar', workers: 3, mandays: 3, ot_mandays: 0, cost: null },
  { date: '2026-11-20', code: 'L01', trade: 'Gen', party: 'ARZA', workers: 5, mandays: 5, ot_mandays: 0, cost: 200 },
  { date: '2026-11-20', code: 'L02', trade: 'Carp', party: 'ARZA', workers: 2, mandays: 1, ot_mandays: 0, cost: 80 }];
const D = Q.days(E);
eq(D.map(d => [d.date, d.workers, d.mandays, d.ot, d.cost, d.sub]), [['2026-12-01', 7, 7, 1, 275, 3], ['2026-11-20', 7, 6, 0, 280, 0]], 'day sheets: workers, man-days, OT, cost (ARZA only), subcon workers');
eq(Q.days(E.map(e => Object.assign({}, e, { cost: undefined })))[0].cost, null, 'no amounts -> cost null');
eq(Q.copyRows(D[0]).map(r => [r.code, r.party, r.workers]), [['L01', 'ARZA', 4], ['L03', 'Sample Rebar', 3]], 'copy the last sheet');

eq(Q.months('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02'], 'months across a year end');
eq(Q.months('2027-02', '2026-11'), [], 'reversed span -> none');

const mp = { today: '2026-12-03', project: { commencement_date: '2026-11-10', completion_due: '2027-01-31', revised_due: '2027-01-31' },
  trades: [{ code: 'L01', trade: 'Gen' }, { code: 'L02', trade: 'Carp' }, { code: 'L03', trade: 'Bar' }], entries: E,
  plan: [{ month: '2026-11', code: 'L01', mandays: 20, cost: 800 }, { month: '2026-12', code: 'L01', mandays: 30, cost: 1500 }, { month: '2027-01', code: 'L02', mandays: 10, cost: 800 }] };
const T = Q.monthly(mp);
eq(T.months, ['2026-11', '2026-12', '2027-01'], 'span: commencement to completion');
eq(T.codes.map(c => c.code), ['L01', 'L02', 'L03'], 'trades with plan or actual');
eq([T.cell('2026-11', 'L01').plan, T.cell('2026-11', 'L01').act, T.cell('2026-11', 'L01').cost], [20, 5, 200], 'Nov L01: plan 20, actual 5, cost 200');
eq([T.month('2026-12').plan, T.month('2026-12').act, T.month('2026-12').ot, T.month('2026-12').cost, T.month('2026-12').pcost], [30, 7, 1, 275, 1500], 'Dec totals (subcon in man-days, not in cost)');
eq([T.total.plan, T.total.act, T.total.cost, T.total.pcost], [60, 13, 555, 3100], 'project totals');
eq(T.code('L03').act, 3, 'by trade');
eq(Q.monthly(Object.assign({}, mp, { project: {}, plan: [] })).months, ['2026-11', '2026-12'], 'no dates -> span of the entries');
eq(Q.monthly(Object.assign({}, mp, { project: { commencement_date: '2026-12-01', completion_due: '2026-12-31' } })).months, ['2026-11', '2026-12', '2027-01'], 'entries / plan outside the contract dates widen the span');

// missing day sheets (Fri + Sun off): 2026-11-30 Mon .. 2026-12-06 Sun
eq(Q.missing([{ date: '2026-12-01' }], '2026-11-30', '2026-12-06', '0000101'), ['2026-11-30', '2026-12-02', '2026-12-03', '2026-12-05'], 'working days without a sheet');
eq(Q.missing([], '2026-12-06', '2026-12-01'), [], 'empty range');

// labour codes from the masterlist resource index (Procure.resIndex shape)
const idx = { L01: { name: 'General worker', unit: 'day', price: 41.13 }, L02: { name: 'Carpenter', unit: '', price: 29.5249 }, M02: { name: 'Rebar', unit: 'kg', price: 1.1 }, P01: { name: 'Excavator', unit: 'day', price: 300 } };
eq(Q.labourFromRes(idx), [{ code: 'L01', trade: 'General worker', unit: 'day', rate: 41.13 }, { code: 'L02', trade: 'Carpenter', unit: 'day', rate: 29.52 }], 'only L-codes, rate to cents, unit day by default');

// the copy embedded in index.html is the same file
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'qty.js'), 'utf8').trim();
eq(html.indexOf(src) >= 0, true, 'index.html embeds src/qty.js verbatim');

console.log(`t_qty: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
