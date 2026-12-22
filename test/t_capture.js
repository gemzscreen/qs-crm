// v5.11.0 src/capture-read.js: supplier price sheets -> rows for ASOR › Capture. Synthetic data only.
const C = require('../src/capture-read.js'); let p = 0, f = 0;
const ok = (c, m) => { if (c) p++; else { f++; console.log('FAIL ' + m); } };
let r = C.read([['ABC price list'], [], C.HEAD, C.HEAD.map(h => ({ 'Supplier': 'S1', 'Item (as written)': ' Pipe ', 'Unit (as quoted)': 'm', 'Unit price (quoted)': 2.5, 'Quote date': 46377, 'Valid until': '31/12/2026' })[h] ?? ''), [], ['', '', 'note only']]);
ok(r.rows.length === 1 && !r.missing.length, 'template read; blank and note rows left out');
ok(r.rows[0].quote_date === '2026-12-21' && r.rows[0].valid_until === '31/12/2026', 'Excel serial date read; text date kept');
ok(r.rows[0].item === 'Pipe' && r.rows[0].price === 2.5 && r.rows[0].at === 4 && r.rows[0].fx === '', 'cells trimmed, sheet row kept, blanks stay blank');
r = C.read([['No', 'Description', 'UOM', 'Unit Price'], [1, 'Cement', 'bag', '7.20'], [2, 'Sand', 'm3', '']]);
ok(r.missing.join() === 'Supplier,Quote date', 'supplier wording mapped; missing columns named');
ok(r.rows.length === 2 && r.rows[1].price === '', 'a row without a price is kept so the check can report it');
r = C.read([['Description', 'UOM', 'Price'], ['Cement', 'bag', 7]], { supplier: 'S2', quote_date: '2026-12-01' });
ok(!r.missing.length && r.rows[0].supplier === 'S2' && r.rows[0].quote_date === '2026-12-01', 'supplier and date typed on the page fill the blanks');
r = C.read([['Supplier', 'Quote date', 'Description', 'UOM', 'Price', 'New resource', 'Package', 'History only (why)'], ['S', '2026-12-01', 'Door', 'nos', 7, 'Door leaf', 'P1', 'tool']]);
ok(r.rows[0].new_res === 'Door leaf' && r.rows[0].package === 'P1' && r.rows[0].no_code === 'tool', 'New resource, Package and History only columns read');
ok(C.read([['a', 'b'], ['c', 'd']]).rows.length === 0, 'a sheet without the columns gives nothing');
console.log(`t_capture: ${p} passed, ${f} failed`); process.exit(f ? 1 : 0);
