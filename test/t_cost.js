// v4.5.1 cost budget, actual cost & final account (src/cost.js) — synthetic data only. node test/t_cost.js
// The workbook below copies the LAYOUT of the ARZA priced-BQ workbook (Rate Analysis, Prelims) with invented figures; the label
// styles cover the cases met in real tender workbooks: "B3.2 A" (page-letter), "4.4.2" (JKR item no. that collides with another id),
// "B3.3 B(i)" (bracketed sub-item), "1.A" (bill 1 item A, which also ends like B2.2.1.A), a quotation line, provisional sums.
const fs = require('fs'), path = require('path');
const C = require('../src/cost.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

const items = [
  { item_id: 'B1.1.0.A', bill: 'B1', item: 'A', description: 'Site supervision', unit: 'Item', amount: 1100 },
  { item_id: 'B2.2.1.A', bill: 'B2', item: 'A', description: 'Designer', unit: 'LS', amount: 1050 },
  { item_id: 'B3.2.A', bill: 'B3', item: 'A', description: 'Rebar 10mm', unit: 'kg', qty: 100, rate: 3.3, amount: 330 },
  { item_id: 'B3.3.BI', bill: 'B3', item: 'B(i)', description: 'Grouting', unit: 'm2', amount: 220 },
  { item_id: 'B4.4.2', bill: 'B4', item: '4.2', description: 'Other item 4.2', unit: 'm2', amount: 110 },
  { item_id: 'B4.4.4.2', bill: 'B4', item: '4.4.2', description: 'Ceramic tiles', unit: 'm2', amount: 2200 },
  { item_id: 'B5.1.A', bill: 'B5', item: 'A', description: 'Provisional sum for testing', unit: 'PS', amount: 500, provisional: 'Y' },
  { item_id: 'B5.1.B', bill: 'B5', item: 'B', description: 'Not built up', unit: 'm', amount: 1100 }];
const RA = [['RATE ANALYSIS - SAMPLE'], [], ['ARZA'],
  ['Code', 'Type', 'Resource', 'Qty / unit', 'Unit', 'Price (B$)', 'Amount (B$)', 'Basis of coefficient', 'BQ qty', 'Resource qty for BQ', 'Net amount for BQ (B$)', 'Cost type'],
  ['SCHEDULE ITEM 3'],
  ['B3.2 A', 'Rebar 10mm   [per kg]'],
  ['M02', 'Material', 'Rebar Y10', 1.05, 'kg', 1.1, 1.155, 'waste', 100, 105, 115.5, 'Material'],
  ['L01', 'Labour', 'Skilled', 0.01, 'day', 41.13, 0.41, 'fix', 100, 1, 41.13, 'Labour'],
  ['L02', 'Labour', 'General', 0.05, 'day', 29.52, 1.48, 'carry', 100, 5, 143.37, 'Labour'],
  ['Direct cost (built up)', null, null, null, null, null, 3],
  ['Supplier / sub-contract quotation', null, null, null, null, 0, 0, null, null, null, 0, 'Subcontract'],
  ['Direct cost used', null, null, null, null, null, 3],
  ['Add overhead (Resources - B)', null, null, null, null, null, 0.15],
  ['ALL-IN RATE per kg   >>   B$', null, null, null, null, null, 3.3],
  ['B3.3 B(i)', 'Grouting   [per m2]'],
  ['P01', 'Plant', 'Grout pump', 0.1, 'day', 50, 5, 'x', 20, 2, 100, 'Plant'],
  ['A01', 'Allowance', 'Sundries', 5, 'B$', 1, 5, 'x', 20, 100, 100, 'Allowance'],
  ['4.4.2', 'Ceramic tiles   [per m2]'],
  ['M10', 'Material', 'Tiles', 1.05, 'm2', 15, 15.75, 'x', 100, 105, 1575, 'Material'],
  ['L01', 'Labour', 'Tiler', 0.1, 'day', 41.13, 4.11, 'x', 100, 10, 411.3, 'Labour'],
  ['2.1 A', 'Designer   [per L.S]'],
  ['S01', 'Subcontract', 'Designer fee', 1, 'L.S', 900, 900, 'Fee', 1, 1, 900, 'Subcontract'],
  ['Supplier / sub-contract quotation', null, null, null, null, 950, 950, null, null, null, 950, 'Subcontract'],
  ['9.9 Z', 'Item not in the BQ   [per m]'],
  ['L02', 'Labour', 'General', 1, 'day', 29.52, 29.52, 'x', 2, 2, 59.04, 'Labour']];
const PR = [['GENERAL & PRELIMINARIES BUILD-UP'], ['Each item = quantity x rate'], ['ARZA'], [],
  [null, 'Contract period on site (months)', null, 2],
  ['Item', 'Description', 'Qty', 'Unit', 'Rate (B$)', 'Amount (B$)', 'Basis', 'Res. code'],
  ['1.A', 'Project management & site supervision'],
  [null, 'Site supervisor', 0.5, 'month', 1800, 900, 'Staff', 'ST1'],
  [null, 'Company vehicle', 0.5, 'month', 200, 100, 'Allowance'],
  [null, 'Net cost', null, null, null, 1000],
  [null, 'ALL-IN incl. overhead & profit', null, null, null, 1100]];
const sheets = { 'Tender Info': [['x']], 'Rate Analysis': RA, Prelims: PR };

// item matching
const m = C.matcher(items);
eq(['B3.2 A', 'B3.3 B(i)', '4.4.2', '2.1 A', '1.A', '9.9 Z', '7.A'].map(m), ['B3.2.A', 'B3.3.BI', 'B4.4.4.2', 'B2.2.1.A', 'B1.1.0.A', null, null],
  'labels: page-letter, bracketed sub-item, JKR item no. (not the B4.4.2 collision), page + letter, bill 1 item A (not B2.2.1.A), unknown; "7.A" with no bill 7 item A is not matched by its ending');

// budget from the workbook
const B = C.readBudget(sheets, items);
eq(B.errors, [], 'no errors');
const by = id => Math.round(B.lines.filter(l => l.item_id === id).reduce((a, l) => a + l.amount, 0) * 100) / 100;
eq([by('B3.2.A'), by('B3.3.BI'), by('B4.4.4.2'), by('B2.2.1.A'), by('B1.1.0.A')], [300, 200, 1986.3, 950, 1000],
  'net per item: resource lines; the designer uses the quotation (950), not its built-up line; prelims skip Net cost / ALL-IN rows');
eq(B.lines.filter(l => l.item_id === 'B2.2.1.A').map(l => l.head), ['Subcontract'], 'quotation -> one Subcontract line');
eq(B.unmatched, ['9.9 Z'], 'workbook item outside the contract BQ kept without an item');
// mark-up from the covered items: contract 1100 + 1050 + 330 + 220 + 2200 = 4900; net 1000 + 950 + 300 + 200 + 1986.3 = 4436.3
eq(B.markup, 10.452, 'mark-up = 4900 / 4436.3 - 1 = 10.452%');
eq(B.lines.filter(l => l.head === 'Provisional sum').map(l => [l.item_id, l.amount]), [['B5.1.A', 500]], 'provisional sum at face value');
eq(B.lines.filter(l => l.head === 'Unsplit').map(l => [l.item_id, l.amount]), [['B4.4.2', 99.59], ['B5.1.B', 995.91]], 'items outside the build-up at amount / 1.10452');
eq(B.totals.heads, { Material: 1690.5, Labour: 654.84, Plant: 100, Allowance: 100, Subcontract: 950, Preliminaries: 1000, Unsplit: 1095.5, 'Provisional sum': 500 }, 'totals by head');
eq(B.totals.total, 6090.84, 'budget total');
eq(C.readBudget({ Sheet1: [['a']] }, items).errors.length, 1, 'not an ARZA workbook -> error');
eq(C.readBudget({ 'Rate Analysis': RA }, [], { ohp_pct: 12 }).markup, 12, 'nothing matched -> the OHP % given');

// OHP budget (same rule as crm_costbudget 'ohp')
eq(C.ohpBudget(items.slice(5), 10).map(l => [l.head, l.amount]), [['Unsplit', 2000], ['Provisional sum', 500], ['Unsplit', 1000]], 'contract amount / 1.10; provisional at face value');

// cost-line import
const L = C.readLines([['Ledger export'], [], ['Doc date', 'Category', 'Vendor', 'Invoice no.', 'Particulars', 'BQ item', 'Amount (B$)'],
  [new Date(2026, 11, 1), 'Sub-contract', 'Sample Subcon', 'INV-1', 'Waterproofing', 'B3.2.A', '1,250.50'],
  [46000, 'Hire of plant', 'Sample Hire', 'DO-2', 'Excavator', '', 500],
  ['05/12/2026', '', 'Sample Shop', 'R-3', '', '', -20],
  ['bad date', 'Plant', 'x', 'y', 'z', '', 5], ['2026-12-02', 'Plant', 'x', 'y', 'z', '', ''], ['Total', null, null, null, null, null, 1730.5], []]);
eq(L.rows.map(r => [r.date, r.head, r.supplier, r.ref, r.description, r.item_id, r.amount, r.row]),
  [['2026-12-01', 'Subcontract', 'Sample Subcon', 'INV-1', 'Waterproofing', 'B3.2.A', 1250.5, 4], ['2025-12-09', 'Plant', 'Sample Hire', 'DO-2', 'Excavator', '', 500, 5],
   ['2026-12-05', 'Other', 'Sample Shop', 'R-3', 'Sample Shop', '', -20, 6]], 'ledger columns recognised; Excel serial and D/M/YYYY dates; head guessed; credit kept; total row skipped');
eq(L.errors, ['Row 7: date missing or not a date', 'Row 8: amount missing or zero'], 'row errors with sheet row numbers');
eq(C.readLines([['a', 'b']]).errors.length, 1, 'no header -> error');
eq(C.readLines(C.template()).rows.length, 2, 'the template reads back');

// report: budget vs earned vs actual (the example of test/db/t_cost.sql)
const R = C.report({ items: [{ item_id: 'B2.1.A', bill: 'B2', amount: 2000 }, { item_id: 'B2.1.B', bill: 'B2', amount: 750 }, { item_id: 'B2.2.A', bill: 'B2', amount: 12000 }],
  budget: [{ item_id: 'B2.1.A', head: 'Labour', amount: 800 }, { item_id: 'B2.1.A', head: 'Plant', amount: 1000 }, { item_id: 'B2.1.B', head: 'Material', amount: 600 },
    { item_id: 'B2.2.A', head: 'Material', amount: 6000 }, { item_id: 'B2.2.A', head: 'Labour', amount: 4500 }, { item_id: null, head: 'Preliminaries', amount: 1000 }],
  pct: { 'B2.1.A': 50, 'B2.2.A': 25 }, work_done: 4000, gross: 6000, contract_sum: 14750, vo_value: 1600,
  actual: [{ head: 'Labour', amount: 1200, month: '2026-11' }, { head: 'Material', amount: 900, month: '2026-11', item_id: 'B2.2.A' }, { head: 'Subcontract', amount: 2500, month: '2026-12', item_id: 'B2.2.A' }],
  committed: { Material: 700 } });
eq([R.totals.budget, R.totals.earned, R.totals.actual, R.totals.variance], [13900, 3796.19, 4600, -803.81], 'totals: budget 13 900, earned 3 796.19 (as crm_cost_status), actual 4 600');
eq(R.totals.cpi, 0.825, 'CPI = earned / actual');
eq(R.heads.find(h => h.key === 'Labour'), { key: 'Labour', budget: 5300, earned: 1525, actual: 1200, committed: 0, variance: 325, cpi: 1.271, forecast: 4975 }, 'Labour row; forecast = actual + budget not yet earned');
eq(R.heads.find(h => h.key === 'Subcontract').forecast, 2500, 'unbudgeted head: forecast = actual');
eq([R.totals.forecast, R.totals.revenue, R.totals.forecast_margin, R.totals.tender_margin, R.totals.margin_to_date], [14703.81, 16350, 1646.19, 850, 1400],
  'forecast final cost, revenue (contract + VOs), forecast margin, tender margin, margin to date (value done - actual)');
eq(R.months.map(x => [x.month, x.actual, x.cumulative]), [['2026-11', 2100, 2100], ['2026-12', 2500, 4600]], 'months with the cumulative cost');
eq(R.bills.map(b => [b.key, b.actual]), [['B2', 3400], ['(not in the BQ)', 0], ['(not linked to an item)', 1200]], 'cost by bill (lines with an item) and unlinked');
eq(C.flags(R.totals), ['Cost overrun: B$803.81 above the budget of the work done (CPI 0.82)'], 'flag: overrun (CPI < 0.9)');
eq(C.flags({ cpi: 0.5, earned: 3000, actual: 6000, budget: 5000 }), ['Cost overrun: B$3,000.00 above the budget of the work done (CPI 0.50)', 'Actual cost is above the whole budget'], 'thousands separator; above the whole budget');

// final account statement (the example of test/db/t_cost.sql)
const S = C.statement({ contract_sum: 100000, items: [{ item_id: 'B2.1.A', qty: 100, rate: 20, amount: 2000 }, { item_id: 'B9.PS', unit: 'PS', amount: 5000, provisional: 'Y' }],
  lines: [{ kind: 'Remeasure', item_id: 'B2.1.A', final_qty: 110 }, { kind: 'Other', amount: -150 }], vo_value: 1600, lad: 0, certified: 5300, paid: 3000 });
eq([S.ps, S.ps_expended, S.remeasure, S.final_sum, S.balance, S.ps_missing], [5000, 0, 200, 96650, 91350, ['B9.PS']], 'statement; provisional sum not yet given is listed');
const S2 = C.statement({ contract_sum: 100000, items: [{ item_id: 'B9.PS', unit: 'PS', amount: 5000, provisional: 'Y' }], lines: [{ kind: 'PS', item_id: 'B9.PS', final_amount: 4200 }], lad: 300, certified: 90000 });
eq([S2.final_sum, S2.net_final, S2.balance, S2.ps_missing], [99200, 98900, 8900, []], '100 000 - 5 000 + 4 200 = 99 200; less LADs 300; less certified 90 000 = 8 900');
const SR = C.statementRows(S2);
eq(SR.map(r => r[0]).join(''), 'ABCDEFGHIJK', 'statement rows A-K');
eq(C.statementRows(S2).map(r => r[2])[1] === -5000 && C.statementRows(Object.assign({}, S2, { ps: 0 }))[1][2] === 0, true, 'no -0.00 when there is no provisional sum');
eq(SR[0][2] + SR[1][2] + SR[2][2] + SR[3][2] + SR[4][2] + SR[5][2], SR[6][2], 'A - B + C + D + E + F = G');
eq(C.remeasure([{ item_id: 'B2.1.A', qty: 60 }, { item_id: 'B2.1.A', qty: 50.5 }, { item_id: null, qty: 3 }]), { 'B2.1.A': 110.5 }, 'remeasured quantities from a measure set');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'cost.js'), 'utf8').trim();
eq(html.indexOf(src) >= 0, true, 'index.html embeds src/cost.js verbatim');

console.log(`t_cost: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
