// v5.24.0 — unit tests for src/pjdash.js (projects dashboard). Synthetic data. Run: node test/t_pjdash.js
const fs = require('fs'), path = require('path'), D = require('../src/pjdash.js');
let pass = 0, fail = 0; const eq = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) { pass++; } else { fail++; console.log('FAIL', n, '\n  got ', x, '\n  want', y); } };
const today = '2026-12-10', keys = p => D.flags(Object.assign({ arza_no: 'X', ptype: 'Project', status: 'Ongoing' }, p), today).map(f => f.k);
eq(keys({ days_left: -1 }), ['overdue'], 'past completion'); eq(keys({ days_left: -1, status: 'On hold', hold_reason: 'Payment', hold_days: 4 }), ['hold'], 'on hold is not overdue');
eq(keys({ days_left: 30 }), ['due'], 'due within 30 days'); eq(keys({ days_left: 31 }), [], '31 days: nothing');
eq(keys({ prog: { planned: 0.5, actual: 0.45 } }), ['delayed'], '5 points behind'); eq(keys({ prog: { planned: 0.5, actual: 0.46 } }), [], '4 points: not yet'); eq(keys({ status: 'Completed', prog: { planned: 1, actual: 0.9 } }), [], 'completed: programme no longer counts');
eq(keys({ money: { cost: { earned: 90, actual: 100 } } }), [], 'CPI 0.90 is the limit'); eq(keys({ money: { cost: { earned: 89, actual: 100 } } }), ['cpi'], 'CPI 0.89'); eq(keys({ money: { cost: { earned: 0, actual: 100 } } }), [], 'nothing earned yet: no CPI');
eq(keys({ money: { d60: 50 } }), [], '31 to 60 days'); eq(keys({ money: { d90: 1 } }), ['unpaid'], 'over 60 days'); eq(keys({ money: { over90: '12.50' } }), ['unpaid'], 'over 90 days, amount as text');
eq(keys({ money: { waiting_days: 31, waiting_n: 2 } }), ['waiting'], 'with the client 31 days'); eq(keys({ wo_overdue: 2 }), ['wo'], 'work orders');
const C = x => Object.assign({ status: 'Completed' }, x);
eq(keys(C({ dlp_end: '2027-01-09' })), ['warranty'], 'warranty ends in 30 days'); eq(keys(C({ dlp_end: '2027-01-10' })), [], '31 days'); eq(keys(C({ dlp_end: '2026-12-09' })), ['archive'], 'warranty over, final payment missing'); eq(keys(C({ dlp_end: '2026-12-09', final_paid_on: '2026-12-01' })), [], 'final payment recorded');
eq(D.flags({ ptype: 'Term contract', status: 'Ongoing', money: { d90: 5 } }, today)[0].tab, 'claims', 'term contract: opens Claims'); eq(D.flags({ ptype: 'Project', status: 'Ongoing', money: { d90: 5 } }, today)[0].tab, 'valuations', 'project: opens Valuations');
eq(D.flags({ ptype: 'Project', status: 'Ongoing', days_left: -1 }, today)[0].text, '1 day past the completion date', 'singular');

const data = { today, projects: [
  { arza_no: 'P1', title: 'Quiet job', ptype: 'Project', status: 'Ongoing', days_left: 200, money: { contract: 1000, owed: 10, d30: 10, retention: 5, cost: { budget: 500, earned: 100, actual: 80, committed: 20 } } },
  { arza_no: 'P2', title: 'Late job', client: 'Sample ministry', ptype: 'Project', status: 'Ongoing', days_left: -5, prog: { planned: 0.9, actual: 0.6 }, money: { contract: 2000, owed: 100, over90: 100, cost: { budget: 1000, earned: 400, actual: 500, committed: 50 } } },
  { arza_no: 'P3', title: 'Held', ptype: 'Term contract', is_fm: true, status: 'On hold', money: { contract: 0.1 } }, { arza_no: 'P4', title: 'New', ptype: 'Project', status: 'For implementation', money: {} }, { arza_no: 'P5', title: 'Done', ptype: 'Project', status: 'Completed' }] };
const B = D.build(data);
eq(B.rows.map(x => x.p.arza_no), ['P2', 'P3', 'P1', 'P4', 'P5'], 'warnings first, then flags, active before completed'); eq([B.active, B.attention, B.warn, B.count.overdue, B.count.delayed, B.count.cpi, B.count.unpaid, B.count.hold], [4, 2, 1, 1, 1, 1, 1, 1], 'counts');
eq([B.t.contract, B.t.owed, B.t.d30, B.t.over90, B.t.retention], [3000.1, 110, 10, 100, 5], 'totals');
eq(D.filter(B, { flag: 'any' }).length, 2, 'filter: needs attention'); eq(D.filter(B, { flag: 'hold' }).map(x => x.p.arza_no), ['P3'], 'filter by flag'); eq(D.filter(B, { ty: 'FM' }).length, 1, 'FM'); eq(D.filter(B, { ty: 'Term contract' }).length, 0, 'term contracts on Works leave FM out'); eq(D.filter(B, { q: 'MINISTRY' }).length, 1, 'search');
const K = D.costs(B.rows);
eq(K.rows.map(x => [x.no, x.variance, Math.round(x.cpi * 100) / 100, x.forecast]), [['P2', -100, 0.8, 1250], ['P1', 20, 1.25, 500]], 'cost: forecast = budget / CPI when over cost, else the budget'); eq([K.t.budget, K.t.actual, K.t.forecast, Math.round(K.t.cpi * 1000) / 1000], [1500, 580, 1750, 0.862], 'cost totals'); eq(K.none, ['P4'], 'live project with no budget');
eq(D.costs([{ p: { arza_no: 'Q', money: { cost: { budget: 100, earned: 50, actual: 50, committed: 90 } } }, cpi: 1 }]).rows[0].forecast, 140, 'forecast never below spent + on order');
const S = D.sheet(B, B.rows); eq([S.length, S[0].length, S[0].length === S[1].length, S[6].length], [7, 25, true, 25], 'Excel: header, 5 projects, total'); eq([S[6][13].f, S[6][13].v, S[6][24].f], ['SUM(N2:N6)', 3000.1, 'SUM(Y2:Y6)'], 'Excel totals are formulas');
eq(D.costSheet(K)[1][7], { t: 'n', f: 'E2/F2', v: 0.8 }, 'Excel CPI is a formula'); eq(D.costSheet(K)[3][3].f, 'SUM(D2:D3)', 'Excel cost total');
const N = D.build({ today, projects: [{ arza_no: 'E', ptype: 'Project', status: 'Ongoing', money: null }] }); eq([N.money, D.sheet(N, N.rows)[0].length], [false, 13], 'no amounts: no amount columns');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), src = fs.readFileSync(path.join(__dirname, '..', 'src', 'pjdash.js'), 'utf8').trim();
eq(html.indexOf('<script>\n' + src + '\n</script>') >= 0, true, 'index.html embeds src/pjdash.js unchanged');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
