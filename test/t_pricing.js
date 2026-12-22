// v5.0.0 / v5.1.0 rate library — masterlist v4 workbook reader (src/pricing-read.js). Synthetic data only. node test/t_pricing.js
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

// v5.16.1: only the masterlist passes the Load page
eq(P.wrongFile(Object.keys(sheets)), '', 'masterlist accepted');
eq(P.wrongFile(['Dashboard', 'resources', ' Suppliers ', 'arza sor', 'Build-ups', 'Quotes', 'Summary', 'Prelims', 'Past BQ lines']), '', 'masterlist: any case; its own Summary and Prelims tabs do not count against it');
eq(P.wrongFile(['Tender Info', 'Summary', 'B1', 'Prelims', 'Rate Analysis', 'Resources', 'Quotes']), 'priced', 'priced BQ (Rate Analysis layout)');
eq(P.wrongFile(['Summary', 'A', 'B', 'Rates', 'Prelims', 'Resources', 'Production']), 'priced', 'priced BQ (standard v3, lettered bills)');
eq(P.wrongFile(['Final Summary', 'BQ', 'Rate Analysis']), 'priced', 'priced BQ (first layout)');
eq(P.wrongFile(['For JPPE', 'FMOCCM_00', 'Quotes']), 'priced', 'FM OCCM proposal');
eq(P.wrongFile(['Internal Pricing Info', 'Page 5 Priced', 'Build-ups']), 'priced', 'internal pricing');
eq(P.wrongFile(['Prices', 'Held - not loaded']), 'other', 'price capture sheet');
eq(P.wrongFile(['Resources']), 'other', 'a Resources tab alone is not the masterlist');
eq(P.wrongFile([]), 'other', 'no tabs');

eq(P.age('2026-12-01', '2026-12-16'), '', 'fresh');
eq(P.age('2026-06-01', '2026-12-16'), 'amber', '198 days amber');
eq(P.age('2025-12-01', '2026-12-16'), 'red', '380 days red');
eq(P.age('', '2026-12-16'), 'nodate', 'no date');

// ---------- v5.1.0: build-ups, Outputs, Labour & Plant, Settings, past tender workbooks (cells with formulas) ----------
const C = (v, f) => (v === undefined && f === undefined) ? {} : { v: v, w: v == null ? '' : String(v), f: f || '' };
const row = a => a.map(x => Array.isArray(x) ? C(x[0], x[1]) : C(x));
eq(P.formula('=k_PRIMER_L'), 'PRIMER_L', 'formula: k_ dropped');
eq(P.formula('=1/k_GLOSS_OUT'), '1/GLOSS_OUT', 'formula: division');
eq(P.formula('=(ROUNDUP(k_BN_L1/k_BN_WALL_SP,0)+1)*k_X'), '(ROUNDUP(BN_L1/BN_WALL_SP,0)+1)*X', 'formula: ROUNDUP kept');
eq(P.formula('=D12*2'), null, 'formula: cell reference refused');
eq(P.formula("=Outputs!D5"), null, 'formula: other sheet refused');
eq(P.formula('=0.1'), '0.1', 'formula: plain number');

const BU = [row(['Dashboard', 'BUILD-UPS']), row([]), row([]),
  row(['Code', 'Type', 'Resource / description', 'Qty / unit', 'Unit', 'Price (B$)', 'Amount (B$)', 'Basis']),
  row(['SUB - Sub-analyses']),
  row(['SUB-PG', '← ARZA SOR', 'Sample paint coat  (per m2)', '', '', '', '', 'Source: T2 Sub PG']),
  row(['M10', 'Material', 'Sample primer', [0.1, '=k_PRIMER_L'], 'L', 10, 1, 'per coat']),
  row(['L01', 'Labour', 'Sample painter', [0.125, '=1/k_PAINT_OUT'], 'day', 37.5, 4.69, '']),
  row(['', '', 'Direct cost (built up)', '', '', '', [5.69, '=SUM(G7:G8)'], '']),
  row(['', '', 'Subcon quote per unit (0 = use build-up)', '', '', '', 0, '']),
  row(['', '', 'Direct cost used', '', '', '', [5.69, '=IF(G10>0,G10,G9)'], '']),
  row(['', '', 'Add overhead', '', '', '', [0.28, '=G11*k_OH'], '']),
  row(['', '', 'Add profit', '', '', '', [0.3, '=(G11+G12)*k_PR'], '']),
  row(['', '', 'ALL-IN RATE per m2', '', '', '', [6.27, '=ROUND(G11+G12+G13,2)'], '']),
  row(['WL - Walls']),
  row(['WL-001', '', 'Sample wall  (per m2)', '', '', '', '', 'Source: T19']),
  row(['M20', 'Material', 'Sample block', [10.5, '=k_BRICKS*(1+k_BWASTE)'], 'nr', 1, 10.5, '']),
  row(['SUB-PG', 'Sub-analysis', 'Paint', [2, '=D12*2'], 'm2', 5.69, 11.38, '']),
  row(['', '', 'Direct cost (built up)', '', '', '', 21.88, '']),
  row(['', '', 'Direct cost used', '', '', '', 21.88, '']),
  row(['', '', 'Add overhead', '', '', '', [2.19, '=G20*0.1'], '']),
  row(['', '', 'Add profit', '', '', '', [1.2, '=(G20+G21)*k_PR'], '']),
  row(['', '', 'ALL-IN RATE per m2', '', '', '', 25.27, '']),
  row(['XX-001', '', 'Empty block  (per nr)', '', '', '', '', ''])];
const w1 = [], bus = P.readBuildups(BU, w1, { oh: 0.05, pr: 0.05 });
eq(bus.map(b => [b.code, b.trade, b.description, b.unit, b.source, b.rate, b.used, b.oh, b.pr]),
  [['SUB-PG', 'Sub-analyses', 'Sample paint coat', 'm2', 'T2 Sub PG', 6.27, 5.69, null, null], ['WL-001', 'Walls', 'Sample wall', 'm2', 'T19', 25.27, 21.88, 0.1, null]], 'build-up blocks, trade, unit, own overhead found');
eq(bus[0].lines.map(l => [l.res, l.kind, l.qty_expr, l.qty, l.price]), [['M10', 'Material', 'PRIMER_L', 0.1, 10], ['L01', 'Labour', '1/PAINT_OUT', 0.125, 37.5]], 'lines with Qty/unit formulas');
eq(bus[1].lines[0].qty_expr, 'BRICKS*(1+BWASTE)', 'key formula with brackets');
eq(bus[1].lines[1].qty_expr, '2', 'cell reference loaded as a fixed number');
eq(w1.some(w => /1 quantity points at cells/.test(w)), true, 'cell reference warned');
eq(w1.some(w => /without lines \(left out\): XX-001/.test(w)), true, 'empty block warned and left out');

const OUT = [row(['Dashboard', 'OUTPUTS']), row([]), row([]), row(['Key', 'Parameter', 'Unit', 'Value', 'Used in']), row(['TENDER 1 - GENERAL CONSTANTS']),
  row(['PAINT_OUT', 'Painting output', 'm2/day', 8, 'SUB-PG']), row(['PRIMER_L', 'Primer per m2', 'L', [0.1, '=1/10']]), row(['BN_AREA', 'Area', 'm2', [3.1416, '=PI()*k_R^2']]),
  row(['BAD', 'Points at a cell', '', [4, '=D6/2']])];
const w2 = [], outs = P.readOutputs(OUT, w2);
eq(outs.map(o => [o.key, o.grp, o.expr, o.value]), [['PAINT_OUT', 'TENDER 1 - GENERAL CONSTANTS', '8', 8], ['PRIMER_L', 'TENDER 1 - GENERAL CONSTANTS', '1/10', 0.1],
  ['BN_AREA', 'TENDER 1 - GENERAL CONSTANTS', 'PI()*R^2', 3.1416], ['BAD', 'TENDER 1 - GENERAL CONSTANTS', '4', 4]], 'outputs: numbers, formulas, group');
eq(w2, ['Outputs: BAD point at cells - loaded as fixed numbers'], 'outputs cell reference warned');

eq(P.readSettings([row(['Default overhead (head office)', 0.06]), row(['Default profit', '5%']), row(['Price base of the library', 'Dec 2026'])]), { oh: 0.06, pr: 0.05, price_base: 'Dec 2026' }, 'settings');

const LP = [row(['A.  WORKING TIME']), row(['Key', 'Working-time parameter', 'Unit', 'Value', 'Basis']), row(['WDW', 'Working days a week', 'days', 5, '']),
  row(['PDY', 'Productive days', 'days', [235, '=52*D3-15']]), row(['B.  ON-COSTS']), row(['Key', 'On-cost', 'B$/month', 'Basis']), row(['ACC', 'Accommodation', 60, 'shared']),
  row(['C.  LABOUR']), row(['Code', 'Trade', 'Basic (B$/month)', 'On-costs (B$/month)', 'Statutory (B$/month)', 'Man-day rate (B$)', 'Notes']),
  row(['L01', 'Sample mason', 500, [136, '=SUM(C7:C11)'], 10, 37.14, 'sample']),
  row(['E.  FUEL']), row(['Key', 'Fuel', 'B$/litre', 'Basis']), row(['DSL', 'Diesel', 0.31, 'pump']),
  row(['F.  PLANT']), row(['Code', 'Plant item', 'Hire rate (B$/day)', 'Fuel', 'Fuel (L/day)', 'Wear (B$/day)', 'All-in rate (B$/day)', 'Basis']),
  row(['P01', 'Sample mixer', 70, 'DSL', 10, 5, 78.1, ''])];
const w3 = [], L = P.readLP(LP, w3);
eq(L.params.map(p => [p.key, p.section, p.value]), [['WDW', 'A', 5], ['ACC', 'B', 60], ['DSL', 'E', 0.31]], 'LP inputs (worked-out PDY left out)');
eq(L.items.map(i => [i.code, i.kind, i.a, i.b, i.c, i.fuel, i.litres, i.wear, i.rate]), [['L01', 'L', 500, null, 10, '', null, null, 37.14], ['P01', 'P', 70, null, null, 'DSL', 10, 5, 78.1]],
  'LP items: on-costs formula = section B total (null), plant fuel');

// stubs (formula without a saved value) read through SheetJS
const X = require('../vendor/xlsx-0.20.3.full.min.js');
const ws = X.utils.aoa_to_sheet([['a', 1]]); ws.C1 = { t: 'z', f: 'A1*2' }; ws['!ref'] = 'A1:C1';
eq(P.cellsOf(X, ws)[0].map(c => [c.v, c.f]), [['a', ''], [1, ''], [undefined, 'A1*2']], 'stub cell = formula without a value');
const wsS = X.utils.aoa_to_sheet([['Default overhead (head office)', 0.07]]);
const m = P.readModel({ Settings: P.cellsOf(X, wsS), 'Build-ups': BU, Outputs: OUT, 'Labour & Plant': LP }, []);
eq([m.settings.oh, m.bu.length, m.outputs.length, m.lp_items.length], [0.07, 2, 4, 2], 'readModel puts the tabs together');

// past tender workbooks
eq([P.tenderOf('T19 Rate Analysis rev2.xlsx'), P.tenderOf('TENDER FM 6 SBR.xlsx'), P.tenderOf('FM-OCCM-0046 rev3.xlsx'), P.tenderOf('IP23 T23 BQ.xlsx'), P.tenderOf('x.xlsx')],
  ['T19', 'FM 6', 'FM-OCCM-0046', 'IP23', ''], 'tender from the file name');
const RA = [row(['RATE ANALYSIS']), row([]), row(['Code', 'Type', 'Resource', 'Qty / unit', 'Unit', 'Price (B$)', 'Amount (B$)', 'Basis']),
  row(['B1.1', 'Sample excavation... [per m3]']), row(['L01', 'Labour', 'Labourer', 0.5, 'day', 30, 15, '']), row(['P01', 'Plant', 'Excavator', 0.05, 'day', 400, 20, 'hire']),
  row(['', '', 'Direct cost (built up)', '', '', '', 35, '']), row(['', '', 'Direct cost used', '', '', '', 35, '']), row(['', '', 'Add overhead', '', '', '', 1.75, '']),
  row(['', '', 'ALL-IN RATE per m3 >> B1 item 1', '', '', '', 38.59, '']), row(['B1.2', 'Sample fill [per m3]']), row(['M30', 'Material', 'Sand', 1.2, 'm3', 25, 30, ''])];
const pa = P.readPast({ 'Rate Analysis': RA }, 'T19 priced BQ.xlsx');
eq([pa.tender, pa.kind, pa.errors, pa.rows.length], ['T19', 'Rate Analysis', [], 2], 'past: Rate Analysis read');
eq([pa.rows[0].item, pa.rows[0].description, pa.rows[0].unit, pa.rows[0].rate, pa.rows[0].used, pa.rows[0].data.bill, pa.rows[0].lines.length], ['B1.1', 'Sample excavation', 'm3', 38.59, 35, 'B1 item 1', 2], 'past item, lines, bill ref');
eq(pa.warnings, ['1 item without an ALL-IN RATE line (kept, no rate)', 'No priced bill sheets (B1, B2 ...) found: only the build-ups are loaded'], 'item without a rate warned');
const OC = [row(['FM OCCM']), row(['No.', 'Description', 'Ref/pg', 'Ref/item', 'Qty', 'Unit', 'SoR Rate B$', 'Remarks']),
  row(['1', 'Sample SSOR item', '12', 'M146', 10, 'm2', 25.5, '']), row(['2', 'Sample star item', '', 'Non-SOR', 1, 'nr', 100, '3 quotes']), row(['', 'Total', '', '', '', '', 355, ''])];
const po = P.readPast({ FMOCCM_0046: OC }, 'TENDER FM 1 rev3.xlsx');
eq([po.tender, po.kind, po.rows.map(r => [r.item, r.rate, r.data.ssor_ref, r.data.nonsor])], ['FM 1', 'FM OCCM (SSOR selling rates)', [['1', 25.5, 'M146', false], ['2', 100, 'Non-SOR', true]]], 'past: OCCM sheet read');
const stub = [row(['Code', 'Type', 'Resource', 'Qty / unit', 'Amount (B$)'])].concat(Array.from({ length: 25 }, (_, i) => [C('M' + i), C('Material'), C('x'), { v: undefined, w: '', f: 'k_A' }, { v: undefined, w: '', f: 'D2*2' }]));
eq(P.readPast({ 'Rate Analysis': stub }, 'T20.xlsx').errors, ['The file keeps its formulas but not their results: open it in Excel, save it, then load it again'], 'past: formulas without results refused');
eq(P.readPast({ Sheet1: [] }, 'a.xlsx').errors.length, 1, 'past: no known sheet');

/* v5.2.0: past BQ lines from the bill sheets */
const HEAD = ['Page', 'Item', 'Description', 'Qty', 'Unit', 'Rate (B$)', 'Amount (B$)', 'Remarks'];
const B1 = [row(['PRICED QUOTATION']), row([]), row(HEAD), row(['1', '', 'PRELIMINARIES']), row(['1', 'A', 'Sample prelims sum', 'Sum', 'Lump', 500, 500, 'own']),
  row(['1', 'B', 'SAMPLE WORKS']), row(['1', 'i', 'Sample screed 13mm', 20, 'm²', 8, 160, '']), row(['1', 'ii', 'Sample screed 25mm', 10, 'm²', 9.5, 95, '']),
  row(['1', '', 'Electrical  [lump sum for c-d]', 'Sum', 'Lump', 300, 300, '']), row(['1', 'c', 'Sample socket']), row([]),
  row(['', '', '(PAGE 1) TOTAL - Bring forward to Summary', '', '', '', 1055, '']), row(['', '', 'Amount carried to total (page 1 of 1)', '', '', '', 1055, ''])];
const PRE = [row(['Item', 'Description', 'Qty', 'Unit', 'Rate', 'Amount', 'Basis']), row(['1', 'Site office', 1, 'month', 800, 800, ''])];
const RA2 = [row(['Code', 'Type', 'Resource', 'Qty / unit', 'Unit', 'Price (B$)', 'Amount (B$)', 'Basis', 'Bill qty', 'Resource qty for bill', 'Net amount for bill (B$)', 'Cost type']),
  row(['i', 'Sample screed 13mm [per m2]']), row(['M10', 'Material', 'Cement', 0.2, 'bag', 9, 1.8, '', 20, 4, 36, 'Material']),
  row(['', '', 'ALL-IN RATE per m2 >> B1 item i', '', '', '', 8, ''])];
const pb = P.readPast({ B1: B1, Prelims: PRE, Summary: [row(HEAD), row(['1', 'B1', 'x', '', '', '', 1055])], 'Rate Analysis': RA2 }, 'T22 rev4.xlsx');
eq(pb.bq.map(l => [l.bill, l.item, l.heading, l.qty, l.unit, l.rate, l.amount]), [['B1', 'A', 'PRELIMINARIES', null, 'Lump', 500, 500], ['B1', 'i', 'SAMPLE WORKS', 20, 'm²', 8, 160],
  ['B1', 'ii', 'SAMPLE WORKS', 10, 'm²', 9.5, 95], ['B1', '', 'SAMPLE WORKS', null, 'Lump', 300, 300]], 'BQ lines: priced lines with headings, totals and Prelims/Summary left out');
eq(Math.round(pb.bq.reduce((a, l) => a + l.amount, 0) * 100) / 100, 1055, 'BQ lines add up to the bill total');
eq([pb.rows[0].lines[0].bill_amount, pb.rows[0].data.bill_qty], [36, 20], 'Rate Analysis line keeps its net amount for the bill');
const pi = P.readPast({ 'Page 5 Priced': [row(['Page', 'Item', 'Description', 'Qty', 'Unit', 'Net cost', 'Rate', 'Amount', 'Remarks']), row(['5/8', 'J1', 'Sample tank', 1, 'nr', 900, 1000, 1000, ''])] }, 'IP26 rev0.xlsx');
eq([pi.tender, pi.kind, pi.errors, pi.bq.map(l => [l.bill, l.item, l.rate])], ['IP26', 'BQ lines', [], [['Page 5', 'J1', 1000]]], 'internal pricing sheet read as BQ lines');
eq(po.bq.map(l => [l.bill, l.item, l.amount]), [['OCCM', '1', 255], ['OCCM', '2', 100]], 'OCCM items become BQ lines');

console.log(`t_pricing: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
