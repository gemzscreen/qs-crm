// v5.44.0 — unit tests for src/bq-client.js (our rates in the client's own BQ file) and the wider header reader of src/bq-read.js. Made-up data. Run: node test/t_bq_client.js
const X = require('../vendor/xlsx-0.20.3.full.min.js'), E = require('../vendor/exceljs-4.4.0.min.js'), R = require('../src/bq-read.js'), C = require('../src/bq-client.js'), fs = require('fs'), path = require('path');
let pass = 0, fail = 0; const eq = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log('FAIL', n, '\n  got ', x, '\n  want', y); } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
(async () => {
  // a client file: logo, merged title, own column names, a page total, a collection, a bill total, a bill with formulas, a summary
  const wb = new E.Workbook(), a = wb.addWorksheet('Bill 1 Prelims'), b = wb.addWorksheet('Bill 2 Works & <Sundry>'), s = wb.addWorksheet('Summary'), n = wb.addWorksheet('Notes');
  a.mergeCells('A1:F1'); a.getCell('A1').value = 'SAMPLE MINISTRY'; a.addImage(wb.addImage({ base64: PNG, extension: 'png' }), 'H1:I2');
  a.getRow(3).values = ['Item', 'Particulars', 'Quantity', 'Unit', 'Unit Rate (B$)', 'Total (B$)'];
  a.getRow(4).values = ['', 'INSURANCES']; a.getRow(5).values = ['A', 'Contractor\u2019s all risks', 1, 'LS']; a.getRow(6).values = ['B', 'Site office', 6, 'mth']; a.getRow(7).values = ['', 'Page total'];
  a.getRow(8).values = ['C', 'Temporary fence', 40, 'm']; a.getRow(9).values = ['D', 'Signboard', 2, 'No']; a.getRow(10).values = ['', 'Page total']; a.getRow(11).values = ['', 'COLLECTION']; a.getRow(12).values = ['', 'Page 1/1']; a.getRow(13).values = ['', 'Page 1/2']; a.getRow(14).values = ['', 'Total carried to Summary'];
  a.getCell('F5').border = { top: { style: 'thin' } }; a.getCell('E6').numFmt = '0.000';
  b.getRow(2).values = ['Ref.', 'Description of works', 'Qty.', 'Unit', 'Rate', 'Amount']; b.getRow(3).values = ['1', 'Excavate', 12.5, 'm\u00b3']; b.getCell('F3').value = { formula: 'C3*E3' }; b.getRow(4).values = ['2', 'Hardcore bed', 30, 'm2']; b.getCell('F4').value = { formula: 'C4*E4' }; b.getRow(5).values = ['3', 'Extra item not in our estimate', 1, 'No']; b.getRow(6).values = ['', 'Total of Bill No. 2 to Summary']; b.getCell('F6').value = { formula: 'SUM(F3:F5)' };
  s.getRow(1).values = ['', 'Description', 'Amount (B$)']; s.getRow(2).values = ['', 'Bill No. 1 - Prelims']; s.getRow(3).values = ['', 'Bill No. 2 - Works']; s.getRow(4).values = ['', 'TENDER SUM']; n.getCell('A1').value = 'Keep me';
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer()), w = X.read(bytes, { type: 'array', sheetStubs: true }), bq = R.readBQ(w, { XLSX: X });
  eq(bq.items.map(i => i.item_id), ['B1.A', 'B1.B', 'B1.C', 'B1.D', 'B2.1', 'B2.2', 'B2.3'], 'client sheet names and column names are read');
  const L = (id, d, q, u, r) => ({ item_id: id, bill: id.slice(0, 2), description: d, qty: q, unit: u, rate: r, cost: 999.99, bref: 'SECRET SUPPLIER', margin: 5, heading: 'X' });
  const lines = [L('B1.A', 'Contractor\u2019s all risks', 1, 'LS', 1500), L('B1.B', 'Site office', 6, 'mth', 250.5), L('B1.C', 'Temporary fence', 40, 'm', 12.345), L('B1.D', 'Signboard', 2, 'No', 80), L('B2.1', 'Excavate', 12.5, 'm3', 8.1), L('B2.2', 'Hardcore', 30, 'm2', 9), L('B9.Z', 'Not in the file', 1, 'No', 1)];
  const p = C.plan(w, lines, { XLSX: X });
  eq([p.done, p.missing.map(l => l.item_id), p.extra.map(x => x.id), p.diff.map(x => x.id + ': ' + x.why), p.held], [6, ['B9.Z'], ['B2.3'], ['B2.2: different description'], []], 'matched, missing, extra, different');
  eq(p.sum, 4028.05, '1 500 + 1 503 + 493.80 + 160 + 101.25 + 270, by hand');
  eq(p.totals.map(t => [t.at, t.v]), [['Bill 1 Prelims!F7', 3003], ['Bill 1 Prelims!F10', 653.8], ['Bill 1 Prelims!F12', 3003], ['Bill 1 Prelims!F13', 653.8], ['Bill 1 Prelims!F14', 3656.8], ['Summary!C2', 3656.8], ['Summary!C3', 371.25], ['Summary!C4', 4028.05]], 'page, collection, bill and summary totals');
  const out = C.write(bytes, p.edits, X.CFB), w2 = X.read(out, { type: 'array', cellNF: true }), g = (sh, c) => { const x = w2.Sheets[sh][c] || {}; return [x.v, x.f || '']; };
  eq([g('Bill 1 Prelims', 'E5'), g('Bill 1 Prelims', 'F8'), g('Bill 1 Prelims', 'F10'), g('Bill 1 Prelims', 'F14')], [[1500, ''], [493.8, 'ROUND(C8*E8,2)'], [653.8, 'SUM(F8:F9)'], [3656.8, 'SUM(F12:F13)']], 'values and formulas in the file');
  eq([g('Bill 2 Works & <Sundry>', 'E3'), g('Bill 2 Works & <Sundry>', 'F3'), g('Bill 2 Works & <Sundry>', 'F6'), g('Summary', 'C3'), g('Summary', 'C4')], [[8.1, ''], [101.25, 'C3*E3'], [371.25, 'SUM(F3:F5)'], [371.25, "'Bill 2 Works & <Sundry>'!F6"], [4028.05, 'SUM(C2:C3)']], 'the client\u2019s own formulas stay');
  eq([w2.Sheets['Bill 1 Prelims'].E5.z, w2.Sheets['Bill 1 Prelims'].E6.z, g('Notes', 'A1')[0], g('Bill 1 Prelims', 'A1')[0]], ['#,##0.00', '0.000', 'Keep me', 'SAMPLE MINISTRY'], 'money format only where the cell had none');
  const re = new E.Workbook(); await re.xlsx.load(Buffer.from(out)); eq([re.worksheets.map(x => x.name), re.worksheets[0].getImages().length, re.worksheets[0].getCell('A1').isMerged, re.worksheets[0].getCell('F5').border.top.style], [['Bill 1 Prelims', 'Bill 2 Works & <Sundry>', 'Summary', 'Notes'], 1, true, 'thin'], 'logo, merged cells and borders stay');
  const all = X.CFB.read(out, { type: 'array' }).FileIndex.map(f => f.content ? Buffer.from(f.content).toString('latin1') : '').join(''); eq([/SECRET|999\.99/.test(all), /fullCalcOnLoad="1"/.test(all)], [false, true], 'no cost, supplier or margin in the file; Excel recalculates when it opens');
  // totals off; brought forward; unpriced line; rate cell with a formula
  eq([C.plan(w, lines, { XLSX: X, totals: false }).totals.length, C.plan(w, lines, { XLSX: X, totals: false }).hand.length > 3], [0, true], 'totals can be left to the QS');
  const aoa = [['Item', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], ['1.1', 'Dig', 'm3', 2, null, null], [null, 'Carried forward'], [null, 'Brought forward'], ['1.2', 'Fill', 'm3', 3, null, null], ['1.3', 'Turf', 'm2', 4, null, null], [null, 'Carried to Summary']];
  const w3 = { SheetNames: ['BQ'], Sheets: { BQ: X.utils.aoa_to_sheet(aoa) } }; w3.Sheets.BQ.E5 = { t: 'n', v: 0, f: 'X1' }; w3.Sheets.BQ['!ref'] = 'A1:F7';
  const p3 = C.plan(w3, [L('B1.1.1', 'Dig', 2, 'm3', 10), L('B1.1.2', 'Fill', 3, 'm3', 5), Object.assign(L('B1.1.3', 'Turf', 4, 'm2', null))].map(l => Object.assign(l, { item_id: R.readBQ(w3, { XLSX: X }).items[Number(l.item_id.slice(-1)) - 1].item_id })), { XLSX: X });
  eq([p3.totals.map(t => [t.at, t.v, t.f]), p3.held, p3.blank.length], [[['BQ!F3', 20, 'SUM(F2:F2)'], ['BQ!F4', 20, 'F3'], ['BQ!F7', 35, 'SUM(F4:F6)']], ['BQ!E5'], 1], 'brought forward runs on, a rate formula is never overwritten, unpriced stays blank');
  // flat list
  eq(C.flat([L('B1.A', 'One', 2, 'm', 3), Object.assign(L('B2.A', 'Two', null, 'LS', null), { heading: '' })], true), [['Code', 'Item ID', 'Description', 'Quantity', 'Unit', 'Rate', 'Amount'], ['1', 'B1', 'BILL 1', '', '', '', ''], ['1.1', '', 'X', '', '', '', ''], ['1.1.1', 'B1.A', 'One', 2, 'm', 3, 6], ['2', 'B2', 'BILL 2', '', '', '', ''], ['2.1', '', 'General', '', '', '', ''], ['2.1.1', 'B2.A', 'Two', 1, 'LS', '', '']], 'flat list with codes'); eq(C.flat([L('B1.A', 'One', 2, 'm', 3)], false)[3], ['1.1.1', 'B1.A', 'One', 2, 'm'], 'flat list without rates');
  // the standard workbook still reads as before
  eq(R.findHeader([['Page', 'Item', 'Description', 'Qty', 'Unit', 'Rate (B$)', 'Amount (B$)', 'Remarks']]), { page: 0, item: 1, desc: 2, qty: 3, unit: 4, rate: 5, amount: 6, remarks: 7, row: 0 }, 'standard header');
  eq(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').indexOf(fs.readFileSync(path.join(__dirname, '..', 'src/bq-read.js'), 'utf8').trim()) > 0, true, 'index.html holds the same bq-read.js');
  if (process.argv[2]) { fs.writeFileSync(process.argv[2], out); fs.writeFileSync(process.argv[2].replace('.xlsx', '-blank.xlsx'), bytes); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
