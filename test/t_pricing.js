// v5.0.0 rate library — masterlist v4 workbook reader (src/pricing-read.js). Synthetic data only. node test/t_pricing.js
const P = require('../src/pricing-read.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

const title = ['Dashboard', 'RESOURCES'], note = ['', 'note'];
const sheets = {
  Resources: [title, note, [], ['Code', 'Resource', 'Unit', 'Price (B$)', 'Conf.', 'Price date', 'Source / basis', 'Updated by', 'Used in (lines)', 'Best quote (B$)', 'SSOR ref', 'New col'],
    ['MATERIALS & PRODUCTS'],
    ['M01', 'Sample concrete', 'm3', '129.60', 'B', 'Oct 2026', 'estimate', 'Masterlist', '1', '120.00', 'AB41', 'x'],
    ['M02', 'Sample rebar', 'kg', '1.10', 'A', '2026-12-01', 'quote', 'Claude', '', '', '', ''],
    ['', '', '', '', '', '', '', '', '', '', '', ''],
    ['LABOUR'],
    [' L01 ', 'Sample skilled', 'day', '41.13', 'B', '', '', '', '', '', '', ''],
    ['Note: prices exclude GST', 'something', '', '', '', '', '', '', '', '', '', ''],
    ['M02', 'Duplicate', 'kg', '1', 'C', '', '', '', '', '', '', '']],
  Quotes: [title, note, [], ['Quote ID', 'Captured on', 'Quote date', 'Valid until', 'Supplier ID', 'Supplier', 'Item (as written)', 'Unit (as quoted)', 'Currency',
    'Unit price (quoted)', 'FX to B$', 'Unit price (B$)', 'Res code', 'Status'],
    ['Q-00001', '2026-12-07', '2026-12-03', 'not in doc', 'SUP-0001', 'Sample Co', 'Block', 'pc', 'MYR', '9.4', '0.3135', '2.95', 'M01', 'Logged'],
    ['Q-00002', '2026-12-07', '2026-12-03', '2026-12-19', 'SUP-0001', 'Sample Co', 'Thing', 'nos', 'BND', '3', '1', '3', 'M99', 'Logged'],
    ['total', '', '', '', '', '', '', '', '', '', '', '', '', '']],
  Suppliers: [title, note, ['', '', '', 'LINKED (formulas)'], ['Supplier ID', 'Supplier', 'Country', 'Specialty', 'Contact', 'Email', 'Phone/WhatsApp', 'No. of quotes'],
    ['SUP-0001', 'Sample Co', 'Brunei', 'Blocks', 'Ali', 'ali@example.com', '+673 000', '2']],
  'ARZA SOR': [title, note, [], ['Code', 'Trade', 'Description', 'Unit', 'Net cost now (B$)', 'All-in @ default mark-up (B$)', 'Keywords (add your own)', 'search', 'SSOR ref'],
    ['SUB-PG', 'Sub', 'Gloss system', 'm2', '5.75', '6.34', 'paint', 'gloss paint', ''],
    ['DM-001', 'Demolition', 'Dismantle', 'L.S', '5,135.40', '5,661.78', '', 'dismantle', 'J147']],
  'Labour & Plant': [title, [], ['A. WORKING TIME'], ['Key', 'Parameter', 'Unit', 'Value', '', ''], ['WDW', 'Working days', 'days', '5.0', '', '']],
  Log: [title, note, [], ['Date', 'Code', 'Resource / item', 'Unit', 'Old price (B$)', 'New price (B$)', 'Source', 'Link / reference', 'Updated by', 'Workplace / project', 'Notes'],
    ['Dec 2025', 'M09', 'Cement', 'bag', '', '8.50', 'survey', 'https://example.com', 'Claude', 'Library', 'grade A'], ['', '', '', '', '', '', '', '', '', '', '']]
};

const r = P.read(sheets);
eq(r.errors, ['Resource code M02 is used twice (rows 7 and 12)'], 'duplicate resource code is an error');
eq(r.tabs.resources.map(o => [o.code, o.grp]), [['M01', 'MATERIALS & PRODUCTS'], ['M02', 'MATERIALS & PRODUCTS'], ['L01', 'LABOUR'], ['M02', 'LABOUR']], 'groups from heading rows; code trimmed');
eq(r.tabs.resources[0].price, '129.60', 'price as shown');
eq(r.tabs.resources[0].price_date, 'Oct 2026', 'price date as typed (the database reads it)');
eq(Object.keys(r.tabs.resources[0].data), ['Code', 'Resource', 'Unit', 'Price (B$)', 'Conf.', 'Price date', 'Source / basis', 'Updated by', 'Used in (lines)', 'New col'],
  'formula columns left out, new columns kept');
eq(r.headers.resources.includes('Best quote (B$)'), false, 'headers without formula columns');
eq(r.warnings.some(w => /row 11: "Note: prices exclude GST" is not a resource code/.test(w)), true, 'stray note row warned');
eq(r.tabs.quotes.map(o => [o.id, o.code, o.price, o.valid_until]), [['Q-00001', 'M01', '2.95', 'not in doc'], ['Q-00002', '', '3', '2026-12-19']], 'quotes; link to unknown resource removed; total row out');
eq(r.warnings.some(w => /Quote Q-00002: resource M99/.test(w)), true, 'unknown resource on a quote warned');
eq(r.tabs.suppliers.map(o => [o.id, o.name, o.email, o.phone]), [['SUP-0001', 'Sample Co', 'ali@example.com', '+673 000']], 'suppliers by header (LINKED line above skipped)');
eq('No. of quotes' in r.tabs.suppliers[0].data, false, 'supplier formula column left out');
eq(r.tabs.sor.map(o => [o.code, o.net_cost, o.ssor_ref]), [['SUB-PG', '5.75', ''], ['DM-001', '5,135.40', 'J147']], 'ARZA SOR rows incl. sub-analyses');
eq('search' in r.tabs.sor[1].data, false, 'search helper column left out');
eq(r.tabs.lp, [['Dashboard', 'RESOURCES'], ['A. WORKING TIME'], ['Key', 'Parameter', 'Unit', 'Value'], ['WDW', 'Working days', 'days', '5.0']], 'Labour & Plant rows as they stand, trailing blanks trimmed');
eq(r.tabs.log.map(o => [o.on, o.code, o.new, o.by]), [['Dec 2025', 'M09', '8.50', 'Claude']], 'log rows');
eq(r.counts, { resources: 4, quotes: 2, suppliers: 1, sor: 2, log: 1, lp: 4 }, 'counts');
eq(r.tabs.resources.every(o => !('_row' in o)), true, 'row numbers not sent');

const r2 = P.read({ Quotes: sheets.Quotes });
eq(r2.errors, ['No "Resources" tab in the file'], 'Resources tab required');
eq(r2.warnings.includes('No "Suppliers" tab in the file'), true, 'other tabs optional (warned)');
eq(P.read({ resources: sheets.Resources.slice(0, 7) }).tabs.resources.length, 2, 'tab names in any case');
eq(P.read({ Resources: [['x'], ['y']] }).errors, ['Resources: header row with "Code" not found'], 'no header row');

eq(P.age('2026-12-01', '2026-12-16'), '', 'fresh');
eq(P.age('2026-06-01', '2026-12-16'), 'amber', '198 days amber');
eq(P.age('2025-12-01', '2026-12-16'), 'red', '380 days red');
eq(P.age('', '2026-12-16'), 'nodate', 'no date');

console.log(`t_pricing: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
