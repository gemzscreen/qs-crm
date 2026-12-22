// v4.2.0 term contracts (src/termc.js) — synthetic data only. node test/t_termc.js
const fs = require('fs'), path = require('path');
const T = require('../src/termc.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

// dates
eq(T.isoDate('2026-01-31'), '2026-01-31', 'ISO date');
eq(T.isoDate('31/01/2026'), '2026-01-31', 'day first d/m/yyyy');
eq(T.isoDate('3.4.26'), '2026-04-03', 'd.m.yy');
eq(T.isoDate('5 Feb 2026'), '2026-02-05', 'd Mon yyyy');
eq(T.isoDate('5-September-2026'), '2026-09-05', 'd-Month-yyyy');
eq(T.isoDate(46053), '2026-01-31', 'Excel serial number');
eq(T.isoDate(new Date(2026, 1, 3)), '2026-02-03', 'Date object');
eq(T.isoDate('31/02/2026'), '31/02/2026', 'impossible date is left as text (the database reports it)');
eq(T.isoDate(''), '', 'blank');

// templates
const st = T.template('sor'), wt = T.template('wo');
eq(st.head, ['Item', 'Section', 'Page', 'Description', 'Unit', 'Rate (B$)', 'Remarks'], 'SOR template header');
eq(wt.head.length, 16, 'WO template: 16 columns');
eq(wt.rows.every(r => r.length === 16 && /^SAMPLE/.test(r[0])), true, 'WO sample rows are complete and marked SAMPLE');
eq(st.rows.every(r => /^SAMPLE/.test(r[0])), true, 'SOR sample rows marked SAMPLE');

// read the templates back (header + sample rows)
let R = T.readSheet([['SOR - sample contract'], [], st.head].concat(st.rows), 'sor');
eq([R.header, R.rows.length, R.missing, R.rows[0].item_id, R.rows[0].rate], [3, 7, [], 'SAMPLE-A.1', '18.5'], 'SOR template reads back (title rows above the header)');
R = T.readSheet([wt.head].concat(wt.rows), 'wo');
eq([R.rows.length, R.rows[0].client_wo_no, R.rows[0].received_on, R.rows[0].value, R.rows[3].status], [7, 'SAMPLE/WO/001', '2026-06-03', '220', 'Certified'], 'WO template reads back');
// a client list with other headings, extra columns, a section row and money text
R = T.readSheet([['No.', 'WO No', 'Date', 'House no', 'Desc', 'Amount (B$)', 'Status', 'Paid'],
  [1, 'MOE/23/0045', '12/03/2025', 'Kg. Sample 12', 'Repair gate', 'B$ 1,250.50', 'awaiting payment', ''],
  [], [2, 'MOE/23/0046', 45730, 'Kg. Sample 14', 'Paint fence', 300, 'Paid', '01/06/2025']], 'wo');
eq([R.rows.length, R.rows[0].client_wo_no, R.rows[0].received_on, R.rows[0].value, R.rows[0].location, R.rows[1].received_on, R.rows[1].paid_on, R.missing],
  [2, 'MOE/23/0045', '2025-03-12', '1250.50', 'Kg. Sample 12', '2025-03-14', '2025-06-01', []], 'aliases (WO No, Date, House no, Desc, Amount), blank row skipped, money text cleaned');
R = T.readSheet([['Item', 'Description', 'Unit', 'Rate'], ['', 'A PAINTING', '', ''], ['A.1', 'Paint walls', 'm2', 6]], 'sor');
eq([R.rows.length, R.rows[0].item_id], [1, 'A.1'], 'SOR section heading rows skipped');
eq(T.readSheet([['foo', 'bar'], [1, 2]], 'wo').rows.length, 0, 'no header -> nothing');
eq(/No header row/.test(T.readSheet([['foo']], 'sor').error), true, 'no header -> message');
eq(T.readSheet([['Client WO no.', 'Location'], ['X', 'Y']], 'wo').missing, ['Date received', 'Description'], 'required columns reported');

// aging and the letter
const today = '2026-11-29';
const C = [
  { claim_no: 'C01', status: 'Paid', gross: 1000, retention: 50, net: 950, paid: 950, released: 0, outstanding: 0, submitted_on: '2026-05-01', tafis_on: '2026-05-10', period: '2026-04' },
  { claim_no: 'C02', status: 'Uploaded to TAFIS', gross: 2000, retention: 100, net: 1900, paid: 0, released: 0, outstanding: 1900, submitted_on: '2026-08-01', tafis_on: '2026-08-15', period: '2026-07' },
  { claim_no: 'C03', status: 'Part paid', gross: 3000, retention: 150, net: 2850, paid: 850, released: 0, outstanding: 2000, submitted_on: '2026-10-01', tafis_on: '2026-10-10', period: '2026-09' },
  { claim_no: 'C04', status: 'Submitted', gross: 500, retention: 25, net: 475, paid: 0, released: 0, outstanding: 475, submitted_on: '2026-11-20', period: '2026-10' },
  { claim_no: 'C05', status: 'Draft', gross: 9999, retention: 0, net: 9999, paid: 0, outstanding: 9999, period: '2026-11' }
];
const A = T.aging(C, today);
eq([A.d0, A.d31, A.d61, A.d90, A.total, A.n, A.tafis, A.submitted, A.retention], [475, 2000, 0, 1900, 4375, 3, 3900, 475, 325], 'aging: C02 106 days (90+), C03 50 days (31-60), C04 9 days; draft left out; retention 325 held');
const G = T.letterGroups(C, today);
eq([G.tafis.map(x => x.claim_no), G.submitted.map(x => x.claim_no), G.retention.length, G.t.tafis, G.t.submitted, G.t.retention, G.t.all, G.tafis[0].age],
  [['C02', 'C03'], ['C04'], 4, 3900, 475, 325, 4700, 106], 'letter groups: TAFIS, submitted, retention held (incl. the paid claim)');
eq(T.aging([{ status: 'Paid', gross: 100, retention: 5, released: 5, net: 95, paid: 95, outstanding: 0 }], today).retention, 0, 'released retention is not held');
eq(T.termElapsed('2025-12-01', '2030-11-30', '2026-11-29'), 363 / 1825, '% of term elapsed');
eq(T.termElapsed('', '2030-11-30', today), null, 'no start -> null');

// work-order groups and totals
const W = [{ status: 'Received', late: true }, { status: 'On hold' }, { status: 'Completed' }, { status: 'Certified', money: { value: 268.85 } }, { status: 'Certified', claim_id: 4, money: { value: 10 } }, { status: 'Uploaded to TAFIS' }, { status: 'Paid' }, { status: 'Cancelled' }];
eq(T.WO_GROUPS.map(g => W.filter(g[2]).length), [2, 1, 1, 1, 1, 1, 1, 8], 'filter groups');
eq(T.totals(W, C), { open: 2, late: 1, tocert: 1, toclaim: 1, toclaimValue: 268.85, claimed: 1, value: 6500 }, 'totals');
eq([T.rank('Received'), T.rank('Paid'), T.rank('On hold')], [0, 9, -1], 'status order');

// the copy embedded in index.html is the same as src/termc.js
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), src = fs.readFileSync(path.join(__dirname, '..', 'src', 'termc.js'), 'utf8').trim();
eq(html.indexOf('<script>\n' + src + '\n</script>') >= 0, true, 'index.html embeds src/termc.js unchanged');

// v5.14.0: one claims list (monthly FM claims + contract claims), hand-calculated
{ const fm = [
    { id: 1, claim_no: 1, period: '2026-08', status: 'Certified', tot: { gross: 1050, lad: 60 }, lad_agreed: 50, certified: 1000, claim_id: 11 },
    { id: 2, claim_no: 2, period: '2026-09', status: 'Certified', tot: { gross: 2000, lad: 0 }, lad_agreed: 0, certified: 2000, claim_id: 12 },
    { id: 3, claim_no: 3, period: '2026-10', status: 'OIC verified', tot: { gross: 1500, lad: 20 }, lad_agreed: null, certified: null, claim_id: null },
    { id: 4, claim_no: 4, period: '2026-11', status: 'Returned', tot: { gross: 700, lad: 0 }, lad_agreed: null, certified: null, claim_id: null },
    { id: 5, claim_no: 5, period: '2026-07', status: 'Certified', tot: { gross: 300, lad: 0 }, lad_agreed: 0, certified: 300, claim_id: 15 }];
  const k = [
    { id: 11, claim_no: 'FM-01', source: 'fm', period: '2026-08', status: 'Part paid', gross: 1000, retention: 50, released: 0, net: 950, paid: 400, outstanding: 550, tafis_on: '2026-09-20', submitted_on: '2026-09-10', age_days: 93 },
    { id: 12, claim_no: 'FM-02', source: 'fm', period: '2026-09', status: 'Submitted', gross: 2000, retention: 100, released: 0, net: 1900, paid: 0, outstanding: 1900, tafis_on: null, submitted_on: '2026-12-01', age_days: 21 },
    { id: 15, claim_no: 'FM-05', source: 'fm', period: '2026-07', status: 'Paid', gross: 300, retention: 15, released: 15, net: 285, paid: 285, outstanding: 0, tafis_on: '2026-08-20', submitted_on: '2026-08-10', age_days: null },
    { id: 20, claim_no: 'P-C01', source: 'app', period: '2026-10', status: 'Submitted', gross: 500, retention: 25, released: 0, net: 475, paid: 0, outstanding: 475, tafis_on: null, submitted_on: '2026-11-22', age_days: 30 },
    { id: 21, claim_no: 'P-C02', source: 'app', period: '2026-11', status: 'Draft', gross: 80, retention: 4, released: 0, net: 76, paid: 0, outstanding: 76, tafis_on: null, submitted_on: null, age_days: null }];
  const R2 = T.claimRows(fm, k), U = T.claimSums(R2);
  eq(R2.map(x => x.key + ' ' + x.stage + ' ' + x.group), ['f4 Returned arza', 'w21 Draft arza', 'f3 OIC verified client', 'w20 Submitted pay', 'f2 Certified pay', 'f1 Part paid pay', 'f5 Paid paid'], 'claims list: one row per claim, newest month first, stage and group');
  eq([U.pay, U.over60, U.client, U.arza, U.paid], [{ n: 3, v: 2925 }, { n: 1, v: 550 }, { n: 1, v: 1500 }, { n: 2, v: 780 }, { n: 1, v: 285 }], 'claims list: tiles');
  eq([U.held, U.certified], [175, 3800], 'claims list: retention held and certified to date');
  const A2 = T.aging(k, '2026-12-22'); eq([U.pay.v, U.pay.n, U.held], [A2.total, A2.n, A2.retention], 'claims list agrees with the aging figures');
  eq(T.claimRows([], []), [], 'no claims'); }

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
