// v5.21.0 FM claim workbook check (src/fmcheck.js) — a made-up claim workbook, then one mistake at a time. node test/t_fmcheck.js
const fs = require('fs'), path = require('path');
const F = require('../src/fmcheck.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const has = (L, code, sev, re, m) => { const x = L.filter(f => f.code === code && f.sev === sev && re.test(f.where + ' | ' + f.what)); if (x.length) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(L, null, 1)); } };

// amounts in words
eq(F.words('NINE THOUSAND FOUR HUNDRED EIGHTY-TWO DOLLARS AND SEVENTEEN CENTS ONLY'), 9482.17, 'words: dollars and cents');
eq(F.words('BRUNEI DOLLARS SEVENTY-THREE THOUSAND NINETEEN ONLY'), 73019, 'words: BRUNEI DOLLARS first, no cents');
eq(F.words('BRUNEI DOLLARS ONE HUNDRED AND FIVE THOUSAND TWO HUNDRED AND TEN AND CENTS FIVE ONLY'), 105210.05, 'words: hundred and five thousand, cents last');
eq(F.words('FOUR THOUSAND AND 34/100'), 4000.34, 'words: 34/100');
eq(F.words('ONE MILLION TWO HUNDRED THOUSAND DOLLARS'), 1200000, 'words: million');
eq(F.words('FORTY CENTS ONLY'), null, 'words: cents only is not understood as dollars');
eq(F.words('SIX THOUSND DOLLARS'), null, 'words: spelling mistake is reported, not guessed');
eq(F.words(''), null, 'words: blank');
// v5.54.1: DOLLARS in front, CENTS behind the cents (they were added to the dollars)
eq(F.words('BRUNEI DOLLARS TEN THOUSAND AND FIFTY CENTS ONLY'), 10000.5, 'words: dollars first, fifty cents');
eq(F.words('BRUNEI DOLLARS ONE THOUSAND FOUR HUNDRED SIX AND FIFTY TWO CENTS ONLY'), 1406.52, 'words: dollars first, fifty two cents');
eq(F.words('BRUNEI DOLLARS THREE HUNDRED AND NINE AND FORTY-ONE CENTS ONLY'), 309.41, 'words: the last AND is in front of the cents');
eq(F.words('TEN THOUSAND AND FIFTY CENTS ONLY'), 10000.5, 'words: the cell beside "Brunei Dollars:", cents last');
eq(F.words('BRUNEI DOLLARS THREE HUNDRED NINE FORTY ONE CENTS'), null, 'words: no AND in front of the cents: reported, not guessed');
eq(F.words('BRUNEI DOLLARS THREE HUNDRED AND NINE FORTY ONE CENTS'), null, 'words: cents that are no number up to 99: reported, not guessed');
eq(F.words('BRUNEI DOLLARS TEN AND ZERO CENTS ONLY'), 10, 'words: zero cents');
eq(F.periodDates('1 November 2026 to 30 November 2026'), ['2026-11-01', '2026-11-30'], 'period in words');
eq(F.periodDates('01/11/2026 - 30/11/2026'), ['2026-11-01', '2026-11-30'], 'period in figures, day first');

// the made-up workbook: C1 (760.00) and C5 (120.00) for November
const A = (n) => new Array(n).fill('');
const row = (o, n) => { const r = A(n || 16); Object.keys(o).forEach(k => { r[+k] = o[k]; }); return r; };
const book = () => ({
  cover: { name: 'Cover Letter', rows: [row({ 6: 'INVOICE' }), row({ 2: 'PROGRESS CLAIM NO. 8' }), row({ 3: 'Bill No.', 4: 'Description', 6: ' Work Done Amount\n(BND)' }), row({ 3: 'C1', 4: 'Cleaning', 6: 760 }), row({ 3: 'C5', 4: 'Aircon', 6: 120 }), row({ 3: 'C7', 4: 'Repairs', 6: 0 }),
    row({ 3: 'TOTAL PAYABLE AMOUNT', 6: 880 }), row({ 3: 'Claim period:', 5: '1 November 2026 to 30 November 2026' }), row({ 3: 'Total amount this claim:', 5: 880 }), row({ 3: 'Brunei Dollars:', 4: 'EIGHT HUNDRED EIGHTY DOLLARS ONLY' }),
    row({ 3: 'ACCOUNT NO.                : 000 111 222' }), row({ 3: 'BANK ADDRESS              : SAMPLE BRANCH' })] },
  summary: { name: 'Summary of Claim', rows: [row({ 0: 'SUMMARY OF PROGRESS CLAIM NO: 8' }), row({ 0: 'Bill No. ', 1: 'Description', 2: 'Total Work Rate', 3: 'Total Deduction', 4: 'Gross Amount Claim', 5: 'LADs Imposed Amount', 6: 'Work Done Amount' }), row({ 2: '(BND)' }),
    row({ 0: 'C1', 2: 800, 3: 40, 4: 760, 5: 0, 6: 760 }), row({ 0: 'C5', 2: 120, 3: 0, 4: 120, 5: 0, 6: 120 }), row({ 0: 'C7', 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }), row({ 0: 'TOTAL', 2: 920, 3: 40, 4: 880, 5: 0, 6: 880 })] },
  b1: { name: 'Summary Bill C1', rows: [row({ 0: 'Item No. ', 2: 'Total Work Rate', 3: 'Total Deduction', 4: 'Gross Amount Claim', 5: 'LADs Imposed Amount', 6: 'Work Done Amount' }), row({ 0: 'A', 2: 800, 3: 40, 4: 760, 5: 0, 6: 760 }), row({ 0: 'TOTAL', 2: 800, 3: 40, 4: 760, 5: 0, 6: 760 })] },
  att: { name: 'AttachmentA', footer: ' ARZA SDN BHD - PROGRESS CLAIM NO. 8', rows: [row({ 0: 'ATTACHMENT A     -     PROGRESS CLAIM NO: 8' }), row({ 0: 'ITEM', 1: 'DESCRIPTION', 4: 'REF' }), row({ 13: 'PREVIOUS (BND)', 14: 'CURRENT (BND)', 15: 'TO DATE (BND)' }),
    row({ 0: 'C1', 1: 'JANITORIAL' }), row({ 0: '1', 1: 'MAIN OFFICE' }), row({ 0: 'A', 1: 'Toilets', 4: 'C1/3', 5: 'Mth', 6: 800, 7: 60, 8: 48000, 13: 7200, 14: 760, 15: 7960 }), row({ 0: 'B', 1: 'Roof (Y)', 4: 'C1/3', 5: 'Lot', 6: 300, 7: 5, 8: 1500, 13: 300, 14: 0, 15: 300 }),
    row({ 0: 'C1/3', 8: 49500, 13: 7500, 14: 760, 15: 8260 }), row({ 0: 'C5', 1: 'AIRCON' }), row({ 0: 'A', 1: 'Chiller', 4: 'C5/1 A', 5: 'Lot', 6: 120, 7: 20, 8: 2400, 13: 240, 14: 120, 15: 360 }), row({ 1: 'TOTAL', 13: 7740, 14: 880, 15: 8620 })] }
});
const ctx = () => ({ claim_no: 8, period: '2026-11', periods: ['2026-11'], gross: 880, work_done: 880, lines: true, prev_known: true, prev_total: 7740, bank: 'Bank: Sample\nAccount no. 000-111-222\nSample Branch',
  items: [{ label: 'C1/3 1 A', rate: 800, prev_amt: 7200, cur_amt: 760 }, { label: 'C1/3 1 B', rate: 300, prev_amt: 300, cur_amt: 0 }, { label: 'C5/1 A', rate: 120, prev_amt: 240, cur_amt: 120 }] });
const run = (ch, c) => { const k = book(); if (ch) ch(k); return F.check(F.readBook(Object.keys(k).map(x => Object.assign({ hidden: false, errs: [] }, k[x]))), c || ctx()); };
const b0 = F.readBook(Object.values(book()));
eq(b0.att.items.map(i => i.ref), ['C1/3 1 A', 'C1/3 1 B', 'C5/1 A'], 'AttachmentA: same item labels as the FM BQ in the CRM');
eq([b0.cover.claim_no, b0.cover.total, b0.cover.amount, b0.summary.total.gross, b0.att.total.cur, b0.footers[0].claim_no], [8, 880, 880, 880, 880, 8], 'cover, summary, AttachmentA and footer read');
eq(run(), [], 'a correct workbook: nothing found');
eq(run(null, {}), [], 'a correct workbook on its own (no claim in the CRM): nothing found');

has(run(k => { k.cover.rows[9][4] = 'THREE THOUSAND FIVE HUNDRED TWELVE DOLLARS ONLY'; }), 'wbwords', 'error', /words read B\$3,512.00, and the total is B\$880.00/, 'words of another claim');
has(run(k => { k.cover.rows[8][5] = 780; }), 'wbcover', 'error', /Total amount this claim" is B\$780.00/, 'amount this claim differs');
has(run(k => { k.cover.rows[3][6] = 700; }), 'wbcover', 'error', /bills add up to B\$820.00/, 'cover bills do not add up');
has(run(k => { k.summary.rows[6][4] = 640; k.summary.rows[6][6] = 640; }), 'wbsum', 'error', /totals B\$640.00.*cover asks B\$880.00/, 'cover and Summary of Claim differ');
has(run(k => { k.summary.rows[3][4] = 700; k.summary.rows[3][6] = 700; }), 'wbbill', 'error', /Summary Bill C1.*B\$760.00 gross.*B\$700.00/, 'Summary Bill not linked to the Summary of Claim');
has(run(k => { k.att.rows[9][14] = 0; k.att.rows[9][15] = 240; k.att.rows[10][14] = 760; }), 'wbatt', 'error', /Bill C5.*claims B\$0.00 this month.*B\$120.00/, 'AttachmentA leaves a bill out');
has(run(k => { k.att.rows[5][15] = 7200; }), 'wbtodate', 'error', /1 item: previous \+ current.*C1\/3 1 A/, 'to-date formula broken');
has(run(k => { k.att.rows[5][13] = 6400; k.att.rows[5][15] = 7160; }), 'wbprev', 'error', /not the sum of the earlier claims for 1 item: C1\/3 1 A \(6,400.00, CRM 7,200.00\)/, 'previous column is old');
has(run(k => { k.att.rows[5][13] = 6400; k.att.rows[5][15] = 7160; }, Object.assign(ctx(), { prev_known: false })), 'wbprev', 'warn', /adds up to B\$6,940.00.*B\$7,740.00/, 'previous total against past claims kept as totals');
has(run(k => { k.att.rows[6][13] = 1500; k.att.rows[6][14] = 300; k.att.rows[6][15] = 1800; }), 'wbover', 'error', /above the tendered amount: C1\/3 1 B \(B\$1,800.00 of B\$1,500.00\)/, 'claimed above the BQ');
has(run(k => { k.att.rows[5][6] = 820; }), 'wbrate', 'error', /1 item with a rate.*C1\/3 1 A/, 'rate is not the contract rate');
has(run(null, Object.assign(ctx(), { gross: 900, work_done: 890 })), 'wbcrm', 'error', /asks B\$880.00.*CRM is B\$900.00 gross/, 'claim in the CRM has another amount');
has(run(k => { k.cover.rows[1][2] = 'PROGRESS CLAIM NO. 7'; }), 'wbno', 'error', /Cover Letter \| It says Claim No\. 7, and this is Claim No\. 8/, 'wrong claim number');
has(run(k => { k.att.footer = 'PROGRESS CLAIM NO. 1'; }), 'wbfoot', 'warn', /AttachmentA \(No\. 1\)/, 'footer of an old claim');
has(run(k => { k.cover.rows[7][5] = '1 October 2026 to 31 October 2026'; }), 'wbmonth', 'error', /says Oct 2026, and the claim is for Nov 2026/, 'wrong month');
has(run(k => { k.cover.rows[7][5] = '1 November 2026 to 31 November 2026'; }), 'wbmonth', 'warn', /not a whole month/, 'day that does not exist');
has(run(k => { k.att.errs = ['N12', 'N13']; }), 'wberr', 'error', /AttachmentA \| 2 cells show an error/, '#VALUE! on a visible sheet');
has(run(k => { k.old = { name: 'Old', hidden: true, rows: [], errs: ['A1'] }; }), 'wberr', 'warn', /1 hidden sheet: Old \(1\)/, '#VALUE! on a hidden sheet');
has(run(k => { k.cover.rows[10][3] = 'ACCOUNT NO. : 999 888 777'; }), 'wbbank', 'error', /account number on the cover is not the one/, 'other account number');
eq(run(k => { k.cover.rows[10][3] = 'ACCOUNT NO. : 999 888 777'; }).some(f => /999|888/.test(f.what)), false, 'the account number itself is never written in a finding');
has(run(k => { k.cover.rows[11][3] = 'BANK ADDRESS : OTHER BRANCH'; }), 'wbbank', 'warn', /bank address/, 'other bank branch');
has(F.check(F.readBook([{ name: 'Sheet1', rows: [['x']] }]), {}), 'wbread', 'error', /No Cover Letter/, 'not a claim workbook');
// net invoice after the LADs are agreed: cover = work done, AttachmentA = gross
eq(run(k => { k.summary.rows[3][5] = 10; k.summary.rows[3][6] = 750; k.summary.rows[6][5] = 10; k.summary.rows[6][6] = 870; k.b1.rows[2][5] = 10; k.b1.rows[2][6] = 750; k.cover.rows[3][6] = 750; k.cover.rows[6][6] = 870; k.cover.rows[8][5] = 870;
  k.cover.rows[9][4] = 'EIGHT HUNDRED SEVENTY DOLLARS ONLY'; }, Object.assign(ctx(), { work_done: 870 })), [], 'net invoice: cover after LADs, AttachmentA gross: nothing found');

// SheetJS workbook with page footers
const X = { utils: { sheet_to_json: ws => ws.rows } };
const S = F.sheetsOf({ SheetNames: ['AttachmentA'], Sheets: { AttachmentA: { '!ref': 'A1', A1: { t: 'e' }, B1: { t: 'n' }, rows: [['x']] } }, Workbook: { Sheets: [{ id: 'rId3', Hidden: 1 }] },
  files: { 'xl/_rels/workbook.xml.rels': { content: '<Relationships><Relationship Id="rId3" Type="w" Target="worksheets/sheet9.xml"/></Relationships>' },
    'xl/worksheets/sheet9.xml': { content: Buffer.from('<worksheet><headerFooter><oddFooter>&amp;L&amp;"Arial,Bold"&amp;10ARZA - PROGRESS CLAIM NO. 12&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>') } } }, X);
eq([S[0].hidden, S[0].errs, /PROGRESS CLAIM NO\. 12/.test(S[0].footer)], [true, ['A1'], true], 'hidden sheet, error cells and page footer read from the file');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
eq(html.indexOf(fs.readFileSync(path.join(__dirname, '..', 'src', 'fmcheck.js'), 'utf8').trim()) >= 0, true, 'index.html embeds src/fmcheck.js verbatim');
console.log(`t_fmcheck: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
