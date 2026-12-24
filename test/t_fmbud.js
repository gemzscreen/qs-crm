// v5.23.0 FM budget of a contract year (src/fmbud.js) — made-up contract, figures worked out by hand. node test/t_fmbud.js
const F = require('../src/fmbud.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const it = (id, bill, description, rate, qty, basis) => ({ id, bill, description, rate, qty, amount: rate * qty, basis });
eq([['Toilets', 'Monthly'], ['Chillers (Monthly)', 'Quantity'], ['Boards (Quarterly)', 'Quantity'], ['Gutter (HY)', 'Quantity'], ['Roof (Y)', 'Quantity'], ['Bond', 'Instalment'], ['Printer', 'Quantity'], ['Survey', 'Lump sum']].map(x => F.rhythm({ description: x[0], basis: x[1] })), ['M', 'M', 'Q', 'HY', 'Y', 'S', '', ''], 'rhythm of an item');
eq(F.months('2025-12').slice(-2), ['2026-10', '2026-11'], 'contract year from December');
eq([F.outShare([[1, '2026-04-16', '']], '2026-04'), F.outShare([[1, '2026-04-01', '2026-04-10'], [1, '2026-04-06', '2026-04-15']], '2026-04'), F.outShare([], '2026-04')], [0.5, 0.5, 0], 'half a month out; overlaps counted once');
eq(F.rounds({ rounds: { Q: ['12', 3, 99, 6, 9] } }), { Q: [3, 6, 9, 12], HY: [6, 12], Y: [12] }, 'rounds set by the user, the rest as usual');

// 5-year contract from Dec 2025; budget of year 2 (Dec 2026 to Nov 2027); today 10 Mar 2027
const D = () => ({ today: '2027-03-10', start: '2026-12', months_n: 60, cycle: 2, heads: ['Petty cash', 'Salary'],
  bills: [{ bill: 'A1', name: 'General', sum: 61200 }, { bill: 'B1', name: 'Provisional', sum: 50000 }, { bill: 'C1', name: 'Cleaning', sum: 20000 }],
  items: [it(1, 'A1', 'Manager', 1000, 60, 'Monthly'), it(2, 'A1', 'Bond', 1200, 1, 'Instalment'), it(3, 'B1', 'Provisional sum', 50000, 1, 'Lump sum'), it(4, 'C1', 'Toilets', 100, 60, 'Monthly'), it(5, 'C1', 'Toilets, store', 60, 60, 'Monthly'),
    it(6, 'C1', 'Gutter (HY)', 50, 10, 'Quantity'), it(7, 'C1', 'Boards (Quarterly)', 40, 40, 'Quantity'), it(8, 'C1', 'Roof (Y)', 300, 5, 'Quantity'), it(9, 'C1', 'Printer', 500, 1, 'Quantity')],
  out: [[5, '2027-01-01', '2027-02-14'], [8, '2027-06-01', '']],
  occm: [{ value: 3000, group: 'used', status: 'Approved', end_on: '2027-02-20' }, { value: 2000, group: 'waiting', status: 'Submitted' }, { value: 900, group: 'draft', status: 'Draft' }, { value: null, group: 'draft', status: 'Draft' }],
  lines: [], income: [], spend: [], lad: [] });
let P = F.propose(D(), null, 10000);
eq([P.net.A1['2026-12'], P.net.C1['2026-12'], P.net.C1['2027-01'], P.net.C1['2027-02']], [1020, 160, 100, 210], 'Dec 1,000 + 20; store out all January; February 100 + 60 x 14/28 + boards 2 x 40');
eq([P.net.C1['2027-05'], P.net.C1['2027-11'], P.full.C1['2027-11'], P.off.C1['2027-11']], [160 + 50 + 80, 160 + 50 + 80, 590, -300], 'May: gutter and boards; November: roof is due but the place is out');
eq([P.net.B1, P.none.map(i => i.description)], [{ '2027-02': 3000, '2027-06': 2000, '2027-11': 5000 }, ['Printer']], 'OCCM: known ones in their month, the balance in the last month; an item with no rhythm is listed');
eq(F.propose(D(), { Y: [3], HY: [1, 7], Q: [] }, 0).net.C1['2027-02'], 130 + 80 + 300, 'other rounds: the yearly item in February, before the place closes');
eq(F.propose(D(), null, 4000).net.B1, { '2027-02': 3000, '2027-06': 1000 }, 'known OCCMs never go above the allowance');

// budget against actual
const E = D(); E.budget = { status: 'Draft', occm_allow: 10000 }; E.lines = F.pack({ income: P.net, spend: { Salary: { '2026-12': 500, '2027-01': 500, '2027-02': 500, '2027-03': 500 }, 'Petty cash': { '2027-01': 100, '2027-02': 0 } } });
eq(F.unpack(E.lines).spend, { Salary: { '2026-12': 500, '2027-01': 500, '2027-02': 500, '2027-03': 500 }, 'Petty cash': { '2027-01': 100 } }, 'lines there and back, zero left out');
E.income = [['A1', '2026-11', 900, 0], ['A1', '2026-12', 1020, 0], ['A1', '2027-01', 1000, 0], ['A1', '2027-02', 1020, 1020], ['A1', '2027-03', 50, 0], ['', '2027-01', 77, 0], ['C1', '2026-12', 150, 0]];
E.spend = [{ src: 'entry', head: 'Salary', date: '2026-12-31', amt: 520 }, { src: 'receipt', head: 'Petty cash', date: '2027-01-05', amt: 40.5 }, { src: 'po', head: null, date: '2027-02-02', amt: 200 }, { src: 'entry', head: 'Salary', date: '2027-03-02', amt: 500 }]; E.lad = [['2026-12', 12.5]];
const C = F.compare(E), r = (L, k) => L.find(x => x.key === k);
eq([C.done, r(C.income, 'A1').b_todate, r(C.income, 'A1').a_todate, r(C.income, 'A1').diff, r(C.income, 'A1').before], [['2026-12', '2027-01', '2027-02'], 3060, 3040, -20, 900], 'to date = finished months on both sides; the year before kept apart');
eq([r(C.income, 'A1').year, r(C.income, 'A1').a_year, r(C.income, 'A1').left, r(C.income, 'A1').contract], [12240, 3090, 9150, 61200], 'whole year and what is left');
eq([r(C.income, '').a_todate, r(C.spend, '').a_todate, C.todo.length, C.draft, C.lad], [77, 200, 1, 1020, 12.5], 'totals of several bills, unsorted spending, drafts and LADs shown');
eq([C.ts.b_todate, C.ts.a_todate, C.ts.a_year, C.ti.a_todate], [1600, 760.5, 1260.5, 3040 + 77 + 150], 'totals');
eq(C.occm, { allow: 10000, used: 3000, waiting: 2000, draft: 900, left: 7000, after: 5000, unpriced: 1 }, 'OCCM allowance used and left');
eq(C.fy.map(x => x.year), ['2026/2027', '2027/2028'], 'government years April to March'); eq(Math.round((C.fy[0].budget + C.fy[1].budget - C.ti.year) * 100), 0, 'the two government years add up to the contract year');
eq(F.compare(D()).occm.left, null, 'no allowance set: nothing is left out of thin air');
console.log(`t_fmbud: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
