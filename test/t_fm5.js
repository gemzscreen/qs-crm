// v5.22.0 FM 5-year claim view (src/fm5.js) — a small made-up contract worked out by hand. node test/t_fm5.js
const path = require('path');
const F = require('../src/fm5.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

// contract years, months, bill lists, rhythm
eq(F.cycles('2025-12', 60).map(c => c.label), ['1ST CYCLE (2025-2026)', '2ND CYCLE (2026-2027)', '3RD CYCLE (2027-2028)', '4TH CYCLE (2028-2029)', '5TH CYCLE (2029-2030)'], 'five contract years');
eq([F.cycles('2025-12', 60)[0].months[0], F.cycles('2025-12', 60)[1].months[11], F.cycles('2025-12', 30).map(c => c.months.length)], ['2025-12', '2027-11', [12, 12, 6]], 'Dec to Nov; a short last year');
eq([F.cycleOf('2025-12', 60, '2026-11'), F.cycleOf('2025-12', 60, '2026-12'), F.cycleOf('2025-12', 60, '2025-01'), F.cycleOf('2025-12', 60, '2040-01')], [1, 2, 1, 5], 'year of a month, kept inside the contract');
eq([F.billsOf('A1, C4 to C6', ['A1', 'B1', 'C4', 'C5', 'C6']), F.billsOf('C1-C2; b1', ['B1', 'C1', 'C2']), F.billsOf(null, [])], [['A1', 'C4', 'C5', 'C6'], ['C1', 'C2', 'B1'], []], 'bills named in words');
eq(['Switchboard (Quarterly)', 'Gutter (HY)', 'Roof (Y)', 'Toilets', 'Chillers (Monthly)', 'Half-yearly service'].map(x => F.perYear(x)), [4, 2, 1, 0, 12, 2], 'times a year from the description');
eq([F.perYear('Switchboard', 20, 5), F.perYear('Pumps', 10, 5), F.perYear('Pumps (Half-yeerly)', 20, 5), F.perYear('Extinguisher', 7, 5), F.perYear('Printer', 1, 5)], [4, 2, 2, 0, 0], 'else from the BQ quantity; a spelling slip is read, an odd quantity has no rhythm');

// contract from Jan 2025, today 10 May 2025 (4 finished months)
const item = (id, bill, page, letter, d, unit, rate, qty, basis, bldg) => ({ id, bill, page, letter, bldg_no: '', bldg: bldg || '', label: page + ' ' + letter, description: d, unit, rate, qty, amount: Math.round(rate * qty * 100) / 100, basis, active: true });
const D = () => ({ today: '2025-05-10', start: '2025-01', months: 24, bill_names: { A1: 'General', B1: 'Provisional sums', C1: 'Cleaning' },
  items: [item(1, 'A1', 'A1/1', 'A', 'Manager', 'Mth', 100, 24, 'Monthly', 'TEAM'), item(2, 'A1', 'A1/1', 'B', 'Bond', 'LS', 480, 1, 'Lump sum', 'TEAM'), item(3, 'B1', 'B1/1', 'A', 'Provisional sum', 'LS', 5000, 1, 'Lump sum'),
    item(4, 'C1', 'C1/1', 'A', 'Toilets', 'Mth', 50, 24, 'Monthly', 'OFFICE'), item(5, 'C1', 'C1/1', 'B', 'Gutters (Quarterly)', 'Lot', 30, 8, 'Quantity', 'OFFICE'), item(6, 'C1', 'C1/2', 'A', 'Toilets', 'Mth', 60, 24, 'Monthly', 'ANNEX')],
  cells: [[1, '2025-01', 100, 1], [2, '2025-01', 20, 1], [4, '2025-01', 50, 1], [6, '2025-01', 60, 1], [1, '2025-02', 90, 2], [4, '2025-02', 50, 2], [6, '2025-02', 0, 2], [5, '2025-02', 30, 2], [4, '2025-04', 50, 5]],
  out: [[6, '2025-04-01', '']],
  claims: [{ claim_no: 1, period: '2025-01', status: 'Certified', history: false, bills: 'A1, C1', gross: 230, lad: 5, certified: 215, retention: 21.5 }, { claim_no: 2, period: '2025-02', status: 'Submitted', history: false, bills: 'A1, C1', gross: 170, lad: 0, certified: null },
    { claim_no: 3, period: '2025-03', status: 'Submitted', history: true, bills: 'A1, C1', gross: 260, lad: 0 }, { claim_no: 4, period: '2025-03', status: 'Submitted', history: true, bills: 'B1', gross: 700, lad: 0 }, { claim_no: 5, period: '2025-04', status: 'Draft', history: false, bills: 'C1', gross: 50, lad: 0 }],
  wo: [{ claim_no: 'WC-1', period: '2025-04', status: 'Submitted', gross: 300, retention: 30 }] });
let V = F.build(D(), { year: 1 });
const B = k => V.bills.find(b => b.bill === k), rowOf = (b, t, n) => B(b).rows.filter(r => r.t === t)[n || 0];
eq(V.bills.map(b => b.rows.map(r => r.t)), [['item', 'item', 'page', 'coll'], ['item', 'page', 'total', 'total', 'coll'], ['item', 'item', 'page', 'item', 'page', 'coll']], 'a subtotal per page, a collection per bill, totals-only claims before the collection');
eq(B('C1').rows.filter(r => r.t === 'item').map(r => r.heading), ['OFFICE', '', 'ANNEX'], 'heading on the first item of a group');
eq([rowOf('A1', 'page').sum.m['2025-01'], rowOf('A1', 'page').sum.tender, B('C1').sum.m['2025-02'], B('B1').sum.m['2025-03'], B('B1').sum.m['2025-04']], [120, 2880, 80, 700, 300], 'page and bill sums; past claim of one bill and the work-order claim go to B1');
eq([V.mix.length, V.mix[0].name, V.mix[0].sum.m['2025-03']], [1, 'Claim No. 3 (A1, C1, not split to items)', 260], 'past claim of several bills has a row of its own');
eq([V.grand.m['2025-01'], V.grand.m['2025-02'], V.grand.m['2025-03'], V.grand.m['2025-04'], V.grand.todate], [230, 170, 960, 350, 1710], 'months add up to the claims');
eq([V.ded.lad.m['2025-01'], V.ded.other.m['2025-01'], V.ded.ret.m['2025-01'], V.ded.ret.m['2025-04'], V.net.m['2025-01'], V.net.todate], [-5, -10, -21.5, -30, 193.5, 1643.5], 'LAD, other certificate deductions (230 - 5 - 215), retention, net');
eq([V.claims['2025-03'], V.claims['2025-04']], [[3, 4], [5, 'WC-1']], 'claims of a month');
const ms = id => { let x; V.bills.forEach(b => b.rows.forEach(r => { if (r.t === 'item' && r.i.id === id) x = r.missing; })); return x; };
eq([ms(1).months, ms(1).amt, ms(1).unsure], [['2025-04'], 100, 1], 'monthly item: April not claimed, March not judged (total only)');
eq([ms(6).months, ms(4).months, ms(5).times, ms(2).times], [[], [], 0, 0], 'zero line counts as claimed, place not under FM left out, May not finished');
let E2 = D(); E2.claims = E2.claims.filter(c => c.claim_no !== 3); V = F.build(E2, { year: 1 });
eq([ms(1).months, ms(4).amt], [['2025-03', '2025-04'], 50], 'without the past claim March is missing too');
E2.cells = E2.cells.filter(c => c[0] !== 5); E2.claims[1].gross = 140; V = F.build(E2, { year: 1 }); eq([ms(5).times, ms(5).amt], [1, 30], 'quarterly item due once in 4 months, never claimed');
V = F.build(D(), { year: 2 }); eq([V.grand.prev, V.grand.year, V.grand.todate, V.net.prev], [1710, 0, 1710, 1643.5], 'second year: everything is in Before');

// reading a workbook in the layout; March has claims 3 (A1, C1) and 4 (B1)
const sheet = () => [['ITEM', '', 'DESCRIPTION', '', '', 'REF', 'UNIT', 'RATE', 'QUANTITY', 'TENDERED AMOUNT ($)', '', '1ST CYCLE (2025-2025)', '', '', ''], ['', '', '', '', '', '', '', '', '', '', 'MONTH', 'JAN', 'FEB', 'MAR', 'APR'], ['', '', '', '', '', '', '', '', '', '', 'CLAIMS', '1', '2', '3, 4', '5'],
  ['A1', '', 'GENERAL'], ['A', 'TEAM', 'Manager', '', '', 'A1/1 A', 'Mth', 100, 24, 2400, '', 100, 90, 100, ''], ['B', '', 'Bond', '', '', 'A1/1 B', 'LS', 480, 1, 480, '', 20, '', 20, ''], ['A1/1', '', '', '', '', '', '', '', '', 2880, '', 120, 90, 120, ''],
  ['A', '', 'Provisional sum', '', '', 'B1/1 A', 'LS', 5000, 1, 5000, '', '', '', 700, ''],
  ['A', 'OFFICE', 'Toilets', '', '', 'C1/1', 'Mth', 50, 24, 1200, '', 50, 50, 50, 50], ['B', '', 'Gutters (Quarterly)', '', '', 'C1/1', 'Lot', 30, 8, 240, '', '', 30, 30, ''], ['A', 'ANNEX', 'Toilets', '', '', 'C1/2', 'Mth', 60, 24, 1440, '', 60, '', 60, ''], ['Z', '', 'Not in the BQ', '', '', 'C1/2', 'Mth', 9, 24, 216, '', '', '', 9, ''],
  ['', '', 'SUMMARY OF PAYMENT CLAIM'], ['A1', '', 'GENERAL', '', '', '', '', '', '', '', '', 120, 90, 120, '']];
const bk = F.readBook([{ name: 'Notes', rows: [['x']] }, { name: 'Attachment A (2)', rows: sheet() }, { name: 'copy', rows: sheet() }], '2025-01');
eq([bk.sheets, bk.months, bk.rows.length], [['Attachment A (2)'], ['2025-01', '2025-02', '2025-03', '2025-04'], 7], 'the sheet, its months and its items; subtotals, summary and a copied sheet left out');
let R = F.plan(D(), bk);
eq(R.cells, [[3, 1, '2025-03', 100], [3, 2, '2025-03', 20], [4, 3, '2025-03', 700], [3, 4, '2025-03', 50], [3, 5, '2025-03', 30], [3, 6, '2025-03', 60]], 'only the past claims are filled, by month and bill');
eq([R.claims, R.unmatched.map(x => x.desc), R.monthly > 0, R.noclaim], [[{ claim_no: 3, period: '2025-03', bills: 'A1, C1', gross: 260, items: 260, diff: 0 }, { claim_no: 4, period: '2025-03', bills: 'B1', gross: 700, items: 700, diff: 0 }], ['Not in the BQ'], true, []], 'agrees with the recorded totals; unknown row reported');
// two claims of the same bill and month
const D2 = D(); D2.claims.push({ claim_no: 6, period: '2025-03', status: 'Submitted', history: true, bills: 'B1', gross: 250, lad: 0 }); const s2 = sheet(); s2[7][13] = 950;
R = F.plan(D2, F.readBook([{ name: 'a', rows: s2 }], '2025-01'));
eq([R.cells.filter(c => c[1] === 3), R.ambiguous.map(a => a.how)], [[[4, 3, '2025-03', 700], [6, 3, '2025-03', 250]], ['split']], 'one cell of two claims is split by their totals');
s2[7][13] = 900; R = F.plan(D2, F.readBook([{ name: 'a', rows: s2 }], '2025-01')); eq([R.ambiguous[0].how, R.claims.map(c => c.items)], ['rest', [260, 650, 250]], 'totals do not fit: the smaller claim at its total, the rest to the largest');
R = F.plan(D2, F.readBook([{ name: 'a', rows: s2 }], '2025-01'), { '2025-03|B1': 6 }); eq([R.ambiguous[0].how, R.claims[2].items], ['pick', 900], 'the user picks the claim');
// month names without a year run on from the contract start
eq(F.readBook([{ name: 'a', rows: [['ITEM', 'DESCRIPTION', 'REF', 'RATE', 'Nov', 'Dec', 'Jan'], ['A', 'Manager', 'A1/1 A', 100, 1, 1, 1]] }], '2025-11').months, ['2025-11', '2025-12', '2026-01'], 'months cross the year end');

// the Excel file: formulas and their results, read back
const E = require(path.join('..', 'vendor', 'exceljs-4.4.0.min.js'));
(async () => {
  const wb = F.toExcel(E, D(), [1, 2]), w = new E.Workbook(); await w.xlsx.load(await wb.xlsx.writeBuffer());
  eq(w.worksheets.map(s => s.name), ['Attachment A - Year 1', 'Attachment A - Year 2', 'Claims'], 'one sheet per year and the claims');
  const s = w.worksheets[0], c = a => { const v = s.getCell(a).value; return v && v.formula ? [v.formula, v.result || 0] : v; }, find = (t, col) => { let n = 0; s.eachRow((r, i) => { if (!n && String(r.getCell(col).value).trim() === t) n = i; }); return n; };
  eq([c('A1'), c('L1'), c('L2'), c('K3'), c('N3')], ['ITEM', '1ST CYCLE (2025-2025)', 'JAN', 'CLAIMS', '3, 4'], 'three header rows');
  eq([c('A5'), c('B5'), c('B6'), c('J5'), c('J7'), c('L7'), c('L8')], ['A', 'TEAM', null, ['H5*I5', 2400], ['SUM(J5:J6)', 2880], ['SUM(L5:L6)', 120], ['L7', 120]], 'tendered = rate x quantity, page subtotal, collection');
  const t = find('TOTAL', 3), n = find('NET AMOUNT AFTER DEDUCTIONS', 3), b1 = find('SUMMARY OF PAYMENT CLAIM', 3) + 2;
  eq([c('L' + t)[1], c('N' + t)[1], c('L' + (t + 1)), c('L' + (t + 2)), c('L' + (t + 3)), c('L' + n)], [230, 960, -5, -10, -21.5, ['SUM(L' + t + ':L' + (t + 3) + ')', 193.5]], 'total, deductions, net');
  eq([c('A' + b1), c('N' + b1)[1], c('O' + b1)[1]], ['B1', 700, 300], 'summary row of a bill is linked to its collection');
  eq(s.getCell('L5').fill.fgColor.argb.slice(2), F.color(1), 'amounts carry the colour of their claim');
  // the export can be read back by the same reader
  const rows = []; s.eachRow({ includeEmpty: true }, r => { const L = []; r.eachCell({ includeEmpty: true }, (x, k) => { const v = x.value; L[k - 1] = v == null ? '' : v.formula ? v.result : v; }); rows.push(L); });
  const back = F.readBook([{ name: 'x', rows }], '2025-01'); eq([back.months.length, back.rows.length, back.rows[0].cells], [12, 6, [['2025-01', 100], ['2025-02', 90]]], 'the export reads back');
  console.log(`t_fm5: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
