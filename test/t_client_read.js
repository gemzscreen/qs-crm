// v5.41.0 — unit tests for src/client-read.js (client schedule of rates from Excel). Synthetic data. Run: node test/t_client_read.js
const C = require('../src/client-read.js');
let pass = 0, fail = 0; const eq = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log('FAIL', n, '\n  got ', x, '\n  want', y); } };
const H = ['Item', 'Rate column', 'Section', 'Page', 'Description', 'Unit', 'Rate (B$)', 'Remarks'];
let r = C.read([['Sample schedule'], H, ['L2', 'Medium, 75mm', 'L Plumber', 'L/1', 'Sample  pipe', 'm', 10.5, ''], ['L2', 'Medium, 100mm', 'L Plumber', 'L/1', 'Sample pipe', 'm', '1,200.00', ''], [], ['A1', '', 'A Excavator', 'A/1', 'Sample dig', 'm3', '', 'No rate'], ['A2', '', 'A Excavator', 'A/1', 'Sample fill', 'm3', 0.1 + 0.2, '']]);
eq(r.errors, [], 'clean file'); eq(r.items.map(x => [x.item_id, x.rates]), [['L2', [['Medium, 75mm', '10.5'], ['Medium, 100mm', '1200.00']]], ['A1', [['', '']]], ['A2', [['', '0.3']]]], 'rows of one item grouped, order of the file, binary noise off');
eq([r.items[0].description, r.items[1].remarks, r.rates, r.blank], ['Sample pipe', 'No rate', 3, 1], 'text and counts'); eq(r.sections, [{ section: 'L Plumber', items: 1, rates: 2 }, { section: 'A Excavator', items: 2, rates: 1 }], 'sections');
r = C.read([['Item No.', 'Description', 'Unit', 'Rate'], ['', 'x', 'm', 1], ['A1', '', 'm', 1], ['A2', 'x', 'm', 'N/A'], ['A3', 'x', 'm', 1], ['a3', 'x', 'm', 2], ['A3', 'y', 'm', 3], ['A4', 'x', 'm', -5], ['A5', 'x', 'm', '$ 5']]);
eq(r.errors, ['Row 2: the item no. is missing', 'Row 3: A1: the description is missing', 'Row 4: A2: "N/A" is not a rate', 'Row 6: a3 is already in the file', 'Row 7: A3 is already in the file with another description or unit', 'Row 8: A4: "-5" is not a rate'], 'every fault named with its row');
eq(r.items.map(x => x.item_id), ['A3', 'A5'], 'good rows still read'); eq(C.read([['Code', 'Name', 'Price'], ['1', '2', '3']]).found, false, 'another workbook');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
