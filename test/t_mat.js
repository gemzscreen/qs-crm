// v4.4.1 POs & stock (src/mat.js) — synthetic data only. node test/t_mat.js
const fs = require('fs'), path = require('path');
const M = require('../src/mat.js'), P = require('../src/procure-std.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

eq(M.ikey('m01', 'Cement', 'bag'), 'M01', 'masterlist code upper-cased');
eq(M.ikey('', '  River   Sand ', 'M3'), 'X:river sand|m3', 'description + unit, spaces and case ignored');
eq(M.ikey('Cement', 'Cement', 'bag'), 'X:cement|bag', 'a word is not a code');

// landed PO lines from an awarded quote: MYR quote, freight + duty + local charges spread by goods value
const items = [{ line: 1, description: 'Steel section 100x50', short: 'RHS 100x50x3', qty: 100, unit: 'm', res_code: 'm93' }, { line: 2, description: 'Bolts M16', qty: 200, unit: 'No' }, { line: 3, description: 'Not priced', qty: 5, unit: 'No' }];
const quote = { currency: 'MYR', freight: 100, insurance: 0, duty_pct: 0, clearing_bnd: 50, delivery_bnd: 0, lines: [{ line: 1, unit_price: 30 }, { line: 2, unit_price: 1 }] };
const L = P.landed(quote, items, { MYR: { rate: 0.3 } });
const PL = M.linesFromAward(items, L);
eq(PL.length, 2, 'unpriced line left out');
eq(PL[0], { line: 1, code: 'M93', description: 'RHS 100x50x3', unit: 'm', qty: 100, unit_price: 9.75 }, 'goods 900 + 3/3.2 of extras 80 = 975 over 100 m -> 9.75');
eq(PL[1].unit_price, 0.325, 'bolts: goods 60 + 5 = 65 over 200 -> 0.325');
const tot = PL.reduce((s, l) => s + l.qty * l.unit_price, 0);
eq(Math.round(tot * 100) / 100, Math.round(L.total_bnd * 100) / 100, 'PO total = awarded landed total (B$1,040)');
eq(M.linesFromAward(items, { total_bnd: null }), [], 'no landed total (FX missing) -> no lines');

// PO sums
const po = { status: 'Part delivered', lines: [{ line: 1, description: 'A', unit: 'bag', qty: 100, delivered: 60, unit_price: 12.5 }, { line: 2, description: 'B', unit: 'm3', qty: 10, delivered: 10, unit_price: 30 }] };
const S = M.poSum(po);
eq([S.total, S.qty, S.delivered, Math.round(S.pct * 1000) / 1000], [1550, 110, 70, 0.636], 'total 1 550, 70 of 110 delivered');
eq(S.open, [{ line: 1, description: 'A', unit: 'bag', ordered: 100, delivered: 60, outstanding: 40 }], 'outstanding line 1: 40 bags');
eq(M.poSum({ lines: [{ qty: 5, delivered: 7 }] }).open, [], 'over-delivery counted as complete');

// actions by status and rights
const can = { po: true, write: true, money: true }, site = { po: false, write: true, money: false };
eq(M.actions({ status: 'Draft', lines: [] }, can), ['edit', 'issue', 'delete'], 'draft');
eq(M.actions({ status: 'Issued', lines: [{ delivered: 0 }] }, can), ['deliver', 'draft', 'cancel', 'print'], 'issued, nothing delivered');
eq(M.actions({ status: 'Issued', lines: [{ delivered: 0 }] }, site), ['deliver'], 'engineer: deliver only, no print (prices)');
eq(M.actions(po, can), ['deliver', 'close', 'print'], 'part delivered');
eq(M.actions({ status: 'Closed', lines: [] }, can), ['reopen', 'print'], 'closed');

// needs
eq(M.needRows([{ qty: 300, ordered: 200, delivered: 150, transferred_in: 10, issued: 60 }]).map(n => [n.to_order, n.to_deliver, n.received, n.used_pct]), [[100, 50, 160, 0.2]], 'need 300: to order 100, to deliver 50, received 160, used 20%');
const R = M.readNeeds([['Material need list — sample'], [], ['ML code', 'Material', 'Unit', 'Qty', 'Remarks'], ['M01', 'Cement', 'bag', 120, ''], ['', 'River sand', 'm3', '12.5', 'washed'],
  ['m01', 'Cement OPC', 'bag', 30, ''], ['', 'Bad row', '', 3, ''], ['', 'Gravel', 'm3', 'abc', ''], [], ['', '', '', '', '']]);
eq(R.rows.map(r => [r.code, r.description, r.unit, r.qty, r.note]), [['M01', 'Cement', 'bag', 150, ''], ['', 'River sand', 'm3', 12.5, 'washed']], 'need list: header found on row 3, same code added up');
eq(R.errors, ['Row 7: description and unit needed', 'Row 8 (Gravel): quantity must be a number'], 'row errors with sheet row numbers');
eq(M.readNeeds([['a', 'b']]).errors.length, 1, 'no header -> error');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'mat.js'), 'utf8').trim();
eq(html.indexOf(src) >= 0, true, 'index.html embeds src/mat.js verbatim');

console.log(`t_mat: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
