// v5.28.0 FM claim workbook in and out (src/fmbook.js) — made-up claim: read a workbook into lines, write the workbook, read it back. node test/t_fmbook.js
const fs = require('fs'), path = require('path');
const F = require('../src/fmcheck.js'), B = require('../src/fmbook.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

eq(B.words(9482.17), 'NINE THOUSAND FOUR HUNDRED EIGHTY-TWO DOLLARS AND SEVENTEEN CENTS ONLY', 'amount in words');
eq([B.words(1), B.words(100000.01), B.words(0.5), B.words(1200000)], ['ONE DOLLAR ONLY', 'ONE HUNDRED THOUSAND DOLLARS AND ONE CENT ONLY', 'ZERO DOLLARS AND FIFTY CENTS ONLY', 'ONE MILLION TWO HUNDRED THOUSAND DOLLARS ONLY'], 'words: one dollar, one cent, no dollars, million');
let bad = 0; for (let k = 0; k < 4000; k++) { const v = Math.round(Math.random() * 1e8) / 100; if (v >= 1 && F.words(B.words(v)) !== v) bad++; } eq(bad, 0, 'the claim check reads every amount in words back to the same figure');
eq([B.refOf({ label: 'C7/3 2.1.1 A', page: 'C7/3', bldg_no: '2.1.1', letter: 'A' }), B.refOf({ label: 'A1/1 A', page: 'A1/1', bldg_no: '', letter: 'A' }), B.refOf({ label: 'C7/3 2.1.1 A (2)', page: 'C7/3', bldg_no: '2.1.1', letter: 'A' })], ['C7/3', 'C7/3'.replace('C7/3', 'A1/1'), 'C7/3'], 'REF column');

// the BQ in the CRM: C1 by item, C2 for several months, C7 by building, A1 with a lump sum, an instalment and a quantity
let n = 0; const I = (bill, page, no, bldg, letter, description, rate, qty, basis, o) => Object.assign({ id: ++n, bill, page, bldg_no: no, bldg, letter, label: [page, no, letter].filter(Boolean).join(' '), description, unit: 'Mth', rate, qty, amount: Math.round(rate * qty * 100) / 100, basis: basis || 'Monthly' }, o || {});
const BQ = [
  I('A1', 'A1/1', '', '', 'A', 'Manager', 2100, 60), I('A1', 'A1/1', '', '', 'B', 'Bond', 6900, 1, 'Instalment', { inst: 115 }), I('A1', 'A1/1', '', '', 'C', 'Training', 900, 1, 'Lump sum'), I('A1', 'A1/1', '', '', 'D', 'Extra visits', 45, 30, 'Quantity'),
  I('C1', 'C1/3', '1', 'MAIN OFFICE', 'A', 'Toilets', 800, 60), I('C1', 'C1/3', '1', 'MAIN OFFICE', 'B', 'Supplies', 250, 60), I('C1', 'C1/4', '2', 'ANNEX', 'A', 'Toilets', 400, 60), I('C1', 'C1/4', '2', 'ANNEX', 'B', 'Supplies', 250, 60),
  I('C2', 'C2/1', '1', 'MAIN OFFICE', 'A', 'Grass cutting', 300, 60),
  I('C7', 'C7/3', '2.1', 'BLOCK A', 'A', 'Concrete', 50, 60), I('C7', 'C7/3', '2.1', 'BLOCK A', 'B', 'Painting', 60, 60), I('C7', 'C7/3', '2.2', 'BLOCK B', 'A', 'Concrete', 50, 60), I('C7', 'C7/3', '2.2', 'BLOCK B', 'B', 'Painting', 60, 60)];
const id = l => BQ.find(i => i.label === l).id, A = (o) => { const r = new Array(18).fill(''); Object.keys(o).forEach(k => { r[+k] = o[k]; }); return r; };
const sb = (name, rows) => ({ name, hidden: false, errs: [], rows: [A({ 0: 'Item No.', 1: 'Description', 2: 'Total Work Rate', 3: 'Total Deduction', 4: 'Gross Amount Claim', 5: 'LADs Imposed Amount', 6: 'Work Done Amount' })].concat(rows.map(r => A({ 0: r[0], 1: r[1], 2: r[2], 3: r[2] === '' ? '' : r[2] - r[3], 4: r[3], 5: 0, 6: r[3] }))) });
const attRow = (lab, cur, prev) => { const i = BQ.find(x => x.label === lab); return A({ 0: i.letter, 1: i.description, 4: B.refOf(i), 5: 'Mth', 6: i.rate, 7: i.qty, 8: i.amount, 13: prev || 0, 14: cur, 15: (prev || 0) + cur }); };
const att = cur => { const R = [A({ 0: 'ATTACHMENT A - PROGRESS CLAIM NO: 9' }), A({ 13: 'PREVIOUS (BND)', 14: 'CURRENT (BND)', 15: 'TO DATE (BND)' })]; let bl = '', b = ''; BQ.forEach(i => { if (i.bill !== bl) { bl = i.bill; b = ''; R.push(A({ 0: bl, 1: 'BILL ' + bl })); } if (i.bldg_no && i.bldg_no !== b) { b = i.bldg_no; R.push(A({ 0: b, 1: i.bldg })); } R.push(attRow(i.label, cur[i.label] || 0)); }); return { name: 'AttachmentA', hidden: false, errs: [], rows: R }; };
const cover = (rows, tot, per) => ({ name: 'Cover Letter', hidden: false, errs: [], rows: [A({ 2: 'PROGRESS CLAIM NO. 9' }), A({ 3: 'Bill No.', 4: 'Description', 6: 'Work Done Amount (BND)' })].concat(rows.map(r => A({ 3: r[0], 6: r[1] })), [A({ 3: 'TOTAL PAYABLE AMOUNT', 6: tot }), A({ 3: 'Claim period:', 5: per || '1 November 2026 to 30 November 2026' })]) });
const summ = rows => { const s = sb('Summary of Claim', rows.map(r => [r[0], '', r[1], r[2]]).concat([['TOTAL', '', rows.reduce((t, r) => t + r[1], 0), rows.reduce((t, r) => t + r[2], 0)]])); s.rows[0][0] = 'Bill No.'; return s; };

// C1: annex toilets not done (deducted in full), main office toilets 760 of 800; annex supplies not in the claim at all. C7: block B deducted in full, shown as one row
const cur = { 'C1/3 1 A': 760, 'C1/3 1 B': 250, 'C7/3 2.1 A': 50, 'C7/3 2.1 B': 60, 'A1/1 B': 115, 'A1/1 C': 300, 'A1/1 D': 135 };
const book = F.readBook([cover([['A1', 550], ['C1', 1010], ['C7', 110]], 1670), summ([['A1', 550, 550], ['C1', 1450, 1010], ['C2', 0, 0], ['C7', 220, 110]]),
  sb('Summary Bill C1', [['1', 'MAIN OFFICE', '', ''], ['A', 'Toilets', 800, 760], ['B', 'Supplies', 250, 250], ['2', 'ANNEX', '', ''], ['A', 'Toilets', 400, 0], ['TOTAL', '', 1450, 1010]]), sb('Summary Bill C7', [['2.1', 'BLOCK A', 110, 110], ['2.2', 'BLOCK B', 110, 0], ['TOTAL', '', 220, 110]]), att(cur)]);
const D = { dates: F.periodDates(book.cover.period), term: 60 };
let P = B.plan(book, BQ, D); const L = l => P.lines.filter(x => x.label === l).map(x => [x.period, x.vacant, x.qty, x.amt]);
eq([P.claim_no, P.period, P.gross, P.want, P.unmatched.length], [9, '2026-11', 1670, 1670, 0], 'number, month and total');
eq(P.bills.map(x => [x.bill, x.on, x.items, x.vacant, x.work_rate, x.gross, x.bad]), [['A1', true, 3, 0, 550, 550, false], ['C1', true, 3, 1, 1450, 1010, false], ['C7', true, 4, 2, 220, 110, false]], 'bills: work rate and gross as in the workbook; C2 without an amount is not listed');
eq([L('C1/3 1 A'), L('C1/3 1 B'), L('C1/4 2 A'), L('C1/4 2 B')], [[['2026-11', false, '', 760]], [['2026-11', false, '', '']], [['2026-11', true, '', '']], []], 'part of the rate is typed, a full month is not, deducted in full = vacant, not in the Summary Bill = left out');
eq([L('C7/3 2.2 A')[0][1], L('C7/3 2.2 B')[0][1]], [true, true], 'a building shown as one row: all its items');
eq([L('A1/1 B'), L('A1/1 C'), L('A1/1 D')], [[['2026-11', false, 1, '']], [['2026-11', false, 0.3333, 300]], [['2026-11', false, 3, '']]], 'instalment, lump sum (percentage and the exact amount) and quantity');
P = B.plan(book, BQ, Object.assign({ bills: ['C7'] }, D)); eq([P.gross, P.lines.length], [110, 4], 'only the bills ticked');
// a bill over several months: 900 = 3 x 300, months chosen by the user
const b2 = F.readBook([cover([['C2', 900]], 900), summ([['C2', 900, 900]]), att({ 'C2/1 1 A': 900 })]);
P = B.plan(b2, BQ, D); eq([P.bills[0].need, P.bills[0].months, P.lines.length, P.gross], [3, ['2026-09', '2026-10', '2026-11'], 3, 900], 'three months of the rate: three months proposed');
P = B.plan(b2, BQ, Object.assign({ months: { C2: ['2026-09', '2026-06', '2026-07'] } }, D)); eq(P.lines.map(x => x.period), ['2026-06', '2026-07', '2026-09'], 'months chosen by the user');
P = B.plan(b2, BQ, Object.assign({ months: { C2: ['2026-11'] } }, D)); eq([P.bills[0].bad, P.over[0].left, /add the missing month/.test(P.bills[0].notes.join())], [true, 600, true], 'more than the months given: reported, never more than the rate on a line');
const b3 = F.readBook([cover([['C2', 550]], 550), summ([['C2', 600, 550]]), sb('Summary Bill C2', [['A', 'Grass cutting', 600, 550], ['TOTAL', '', 600, 550]]), att({ 'C2/1 1 A': 550 })]);
P = B.plan(b3, BQ, D); eq([P.bills[0].work_rate, P.lines.map(x => [x.period, x.amt])], [600, [['2026-10', ''], ['2026-11', 250]]], 'two months, the deduction on the last one');
// quarterly boards and serviced units: Quantity items (unit Lot), with the full rate in the Summary Bill and the rest deducted
eq([B.qtyRate(240, 0.3333, 80, false), B.qtyRate(50, '', null, true), B.qtyRate(300, 1, null, false), B.qtyRate(300, '', null, false), B.qtyRate(45, 3, null, false), B.qtyRate(80, '', 30, false)], [240, 50, 300, 0, 135, 80], 'work rate of a quantity item');
const Q4 = [I('C4', 'C4/1', '1', 'MAIN OFFICE', 'A', 'Boards', 90, 20, 'Quantity'), I('C4', 'C4/1', '2', 'HOUSE', 'A', 'Boards', 55, 20, 'Quantity'), I('C4', 'C4/1', '3', 'STORE', 'A', 'Units serviced', 210, 60, 'Quantity')], a4 = att({}); Q4.forEach(i => a4.rows.push(A({ 0: i.bldg_no, 1: i.bldg }), A({ 0: 'A', 1: i.description, 4: 'C4/1', 5: 'Lot', 6: i.rate, 7: i.qty, 14: { 1: 90, 2: 0, 3: 70 }[i.bldg_no] })));
a4.rows.splice(a4.rows.length - 6, 0, A({ 0: 'C4', 1: 'ELECTRICAL' }));
P = B.plan(F.readBook([cover([['C4', 160]], 160), summ([['C4', 355, 160]]), sb('Summary Bill C4', [['1', 'MAIN OFFICE', '', ''], ['A', 'Boards', 90, 90], ['2', 'HOUSE', '', ''], ['A', 'Boards', 55, 0], ['A', 'Units serviced', 210, 70], ['TOTAL', '', 355, 160]]), a4]), BQ.concat(Q4), D);
eq([P.bills.map(x => [x.bill, x.need, x.work_rate, x.gross, x.vacant, x.notes]), P.lines.map(x => [x.vacant, x.qty, x.amt])], [[['C4', 1, 355, 160, 1, []]], [[false, 1, ''], [true, '', ''], [false, 0.3333, 70]]], 'quarterly boards: not done = vacant with its rate deducted, 1 of 3 units = part');
// what cannot be loaded is listed
const b4a = att({ 'C1/3 1 A': 800, 'C1/3 1 B': -20 }); b4a.rows.push(A({ 0: 'Z', 1: 'Not in the BQ', 4: 'C1/9', 5: 'Mth', 6: 70, 14: 70 })); const b4 = F.readBook([cover([['C1', 850]], 850), summ([['C1', 850, 850]]), b4a]);
P = B.plan(b4, BQ, D); eq([P.gross, P.unmatched.map(x => x.cur), P.negative.map(x => x.amt), P.bills[0].bad], [800, [70], [-20], true], 'unknown row and negative amount: listed, not loaded');
eq(/no AttachmentA/.test(B.plan(F.readBook([cover([], 0)]), BQ, D).error), true, 'no AttachmentA: nothing to read');

// ---------- the workbook to the client, read back by the claim check and by the import ----------
const E = require(path.join('..', 'vendor', 'exceljs-4.4.0.min.js')), X = require('../vendor/xlsx-0.20.3.full.min.js');
const line = (l, period, wr, cl, o) => { const i = BQ.find(x => x.label === l); return Object.assign({ item_id: i.id, bill: i.bill, label: l, period, inc: true, bldg_no: i.bldg_no, bldg: i.bldg, letter: i.letter, description: i.description, work_rate: wr, claim: cl, deduction: wr - cl, note: '' }, o || {}); };
const M = '2026-11', lines = [line('A1/1 A', M, 2100, 2100), line('A1/1 C', M, 300, 300), line('C1/3 1 A', M, 800, 760, { note: '19 of 20 days' }), line('C1/3 1 B', M, 250, 250), line('C1/4 2 A', M, 400, 0), line('C7/3 2.1 A', M, 50, 50), line('C7/3 2.1 B', M, 60, 60), line('C1/4 2 B', M, 0, 0, { inc: false })];
const bill = b => { const L = lines.filter(l => l.bill === b), s = k => L.reduce((t, l) => t + l[k], 0), la = b === 'C7' ? 7.5 : 0; return { bill: b, work_rate: s('work_rate'), deduction: s('deduction'), gross: s('claim'), lad: la, work_done: s('claim') - la }; }, bills = ['A1', 'C1', 'C7'].map(bill), T = k => bills.reduce((t, b) => t + b[k], 0);
const claim = { claim_no: 9, rev: 1, period: M, period_from: '2026-11-01', period_to: '2026-11-30', periods: [M], status: 'Submitted', lad_pct: 15, lines, tot: { bills, work_rate: T('work_rate'), deduction: T('deduction'), gross: T('gross'), lad: T('lad'), work_done: T('work_done') },
  lads: [{ item_id: id('C7/3 2.1 A'), wr_no: 'WR-0001', location: 'Main office', trade: 'Concrete', description: 'Cracked step', item: 'C7/3 2.1 A', priority: '3', submitted_on: '2026-10-02', days_given: 30, last_day: '2026-11-01', completed_on: '2026-11-04', days_late: 3, ccm_rate: 50, per_day: 2.5, amount: 7.5, waived: false }] };
const attD = { history: [{ claim_no: 1, gross: 5000 }], items: BQ.map(i => { const l = lines.find(z => z.item_id === i.id); return Object.assign({ item_id: i.id, prev_qty: i.label === 'A1/1 A' ? 2 : 0, prev_amt: i.label === 'A1/1 A' ? 4200 : 0, cur_qty: l && l.claim ? l.claim / i.rate : 0, cur_amt: l ? l.claim : 0 }, i); }) };
const names = { A1: 'General', C1: 'Cleaning', C2: 'Grass', C7: 'Repairs' };
const cov = net => { const rows = ['A1', 'C1', 'C2', 'C7'].map(b => { const x = bills.find(z => z.bill === b); return { bill: b, name: names[b], amt: x ? x.gross - (net ? x.lad : 0) : 0 }; }); return { rows, total: rows.reduce((t, r) => t + r.amt, 0), adj: 0, net }; };
const args = net => ({ claim, att: attD, names, project: { title: 'Sample contract', contract_no: 'SAMPLE/1' }, terms: { invoice_to: 'The Director\nSample Ministry', bank: 'Bank name: Sample\nAccount no. 000-111-222', signatory: 'A. Person, Manager' }, company: 'Sample & Sons', cover: cov(net), date: '2026-12-05' });
(async () => {
  const load = async net => { const buf = await B.toExcel(E, args(net)).xlsx.writeBuffer(); return X.read(buf, { type: 'buffer', bookFiles: true }); };
  const w = await load(false), bk = F.readBook(F.sheetsOf(w, X));
  eq(w.SheetNames, ['Cover Letter', 'Summary of Claim', 'Summary Bill A1', 'Summary Bill C1', 'Summary Bill C7', 'AttachmentA', 'LAD Calculation'], 'sheets named as in the submitted workbook');
  const ctx = net => ({ claim_no: 9, period: M, periods: [M], gross: 3520, work_done: 3512.5, lines: true, prev_known: true, bank: 'Bank name: Sample\nAccount no. 000-111-222', items: attD.items.map(i => ({ label: i.label, rate: i.rate, prev_amt: i.prev_amt, cur_amt: i.cur_amt })) });
  eq([bk.cover.claim_no, bk.cover.total, bk.cover.amount, bk.summary.total.gross, bk.summary.total.lad, bk.att.total.cur, bk.att.items.length, bk.footers.length], [9, 3520, 3520, 3520, 7.5, 3520, 13, 7], 'read back: cover, summary, LADs, AttachmentA, footers');
  eq(F.check(bk, ctx()), [], 'the claim check finds nothing wrong in the file the CRM writes');
  eq(F.check(F.readBook(F.sheetsOf(await load(true), X)), ctx()), [], 'net invoice after the LADs: nothing wrong either');
  eq(bk.att.items.map(i => i.ref), BQ.map(i => i.label), 'the same item labels come back');
  P = B.plan(bk, BQ, { dates: F.periodDates(bk.cover.period) }); eq([P.gross, P.bills.filter(x => x.on).map(x => [x.bill, x.work_rate, x.gross, x.vacant, x.bad])], [3520, [['A1', 2400, 2400, 0, false], ['C1', 1450, 1010, 1, false], ['C7', 110, 110, 0, false]]], 'and the import makes the same lines again');
  const f = (s, a) => (w.Sheets[s][a] || {}).f; eq([/^'?Summary of Claim'?!E9$/.test(f('Cover Letter', 'G19')), /^'?Summary Bill A1'?!E\d+$/.test(f('Summary of Claim', 'E9')), f('Summary Bill C1', 'D10')], [true, true, 'C10-E10'], 'cover, summary and bills are linked with formulas');
  const cell = Object.keys(w.Sheets.AttachmentA).filter(k => /^R\d/.test(k) && w.Sheets.AttachmentA[k].v === '19 of 20 days').length; eq(cell, 1, 'the note of the line is in Remarks');

  // ---------- v5.54.2: what the second outside review found ----------
  // a small calculator for the formulas the workbook uses (SUM, +, -, links to other sheets), because the stored results are not what Excel shows after a recalculation
  const calc = w => { const go = (sh, a, seen) => { const c = w.Sheets[sh][a]; if (!c) return 0; if (!c.f) return typeof c.v === 'number' ? c.v : 0; const k = sh + '!' + a; if (seen.indexOf(k) >= 0) throw new Error('circular ' + k); return ev(sh, c.f, seen.concat(k)); };
    const ev = (sh, f, seen) => { let t = f.replace(/SUM\(([A-Z]+)(\d+):[A-Z]+(\d+)\)/g, (_, q, x, y) => { let s = 0; for (let n = +x; n <= +y; n++) s += go(sh, q + n, seen); return '(' + s + ')'; });
      t = t.replace(/'([^']+)'!([A-Z]+\d+)/g, (_, s2, a) => '(' + go(s2, a, seen) + ')').replace(/\b([A-Z]{1,2}\d+)\b/g, (_, a) => '(' + go(sh, a, seen) + ')'); if (!/^[\d+\-().e]+$/.test(t)) throw new Error('formula not understood: ' + f); return Math.round(Function('return ' + t)() * 100) / 100; };
    return (sh, a) => go(sh, a, []); };
  const last = (w, sh, col, word) => Object.keys(w.Sheets[sh]).filter(k => k.startsWith(col) && w.Sheets[sh][k].v === word).map(k => +k.slice(1)).pop();
  const lad = (l, amount, o) => { const i = BQ.find(x => x.label === l) || {}; return Object.assign({ item_id: i.id || null, item: l || null, item_bill: i.bill, item_bldg_no: i.bldg_no, item_bldg: i.bldg, wr_no: 'WR-' + amount, submitted_on: '2026-10-02', last_day: '2026-11-01', completed_on: '2026-11-04', days_late: 3, ccm_rate: 50, per_day: 2.5, amount, waived: false }, o || {}); };
  // C7: block A is claimed (LAD 7.50), block B is not in the claim (LADs 100 and 50); C2 is not in the claim at all (LAD 20); one LAD with no building (4); one waived
  const lads1 = [lad('C7/3 2.1 A', 7.5), lad('C7/3 2.2 A', 100), lad('C7/3 2.2 B', 50), lad('C2/1 1 A', 20), lad(null, 4), lad('C7/3 2.2 A', 999, { waived: true })];
  eq(B.ladRows({ lines, lads: lads1 }), { item: { [id('C7/3 2.1 A')]: 7.5 }, rest: { C7: [{ no: '2.2', name: 'LADs of BLOCK B (not in this claim)', tied: true, amt: 150 }, { no: '', name: 'LADs not tied to a building', tied: false, amt: 4 }], C2: [{ no: '1', name: 'LADs of MAIN OFFICE (not in this claim)', tied: true, amt: 20 }] } }, '1: LADs of places not in the claim get their own rows, a waived one none');
  const tot1 = bills.map(b => b.bill === 'C7' ? Object.assign({}, b, { lad: 161.5, work_done: b.gross - 161.5 }) : b).concat([{ bill: 'C2', work_rate: 0, deduction: 0, gross: 0, lad: 20, work_done: -20 }]), sum1 = k => tot1.reduce((t, b) => t + b[k], 0);
  const cl1 = Object.assign({}, claim, { status: 'LADs agreed', lads: lads1, tot: { bills: tot1, work_rate: sum1('work_rate'), deduction: sum1('deduction'), gross: sum1('gross'), lad: sum1('lad'), work_done: sum1('work_done') } });
  for (const net of [true, false]) { const rows = ['A1', 'C1', 'C2', 'C7'].map(b => { const x = tot1.find(z => z.bill === b); return { bill: b, name: names[b], amt: x.gross - (net ? x.lad : 0) }; }), want = rows.reduce((t, r) => t + r.amt, 0);
    const w1 = X.read(await B.toExcel(E, Object.assign(args(net), { claim: cl1, cover: { rows, total: want, adj: 0, net } })).xlsx.writeBuffer(), { type: 'buffer', bookFiles: true }), c1 = calc(w1), s1 = last(w1, 'Summary Bill C7', 'A', 'TOTAL'), z1 = last(w1, 'Summary of Claim', 'A', 'TOTAL'), g1 = last(w1, 'Cover Letter', 'D', net ? 'APPROVED AMOUNT' : 'TOTAL PAYABLE AMOUNT');
    eq([c1('Summary Bill C7', 'F' + s1), c1('Summary Bill C7', 'G' + s1), c1('Summary of Claim', 'F' + z1), c1('Summary of Claim', 'G' + z1), c1('Cover Letter', 'G' + g1), w1.Sheets['Cover Letter']['G' + g1].v], [161.5, -51.5, 181.5, 3338.5, net ? 3338.5 : 3520, net ? 3338.5 : 3520], '1: recalculated by its formulas, the ' + (net ? 'net' : 'gross') + ' workbook gives the figures of the claim');
    const bk1 = F.readBook(F.sheetsOf(w1, X)); eq(F.check(bk1, Object.assign(ctx(), { work_done: 3338.5 })), [], '1: the claim check finds nothing wrong in it'); eq(B.plan(bk1, BQ, { dates: F.periodDates(bk1.cover.period) }).bills.filter(x => x.on && x.rows).map(x => [x.bill, x.work_rate, x.gross]), [['A1', 2400, 2400], ['C1', 1450, 1010], ['C7', 110, 110]], '1: the LAD rows are not read as items'); }

  // 3: a bill of two months, one item listed for one month only
  const two = (rows, cur, wr, gr) => F.readBook([cover([['C1', gr]], gr, '1 October 2026 to 30 November 2026'), summ([['C1', wr, gr]]), sb('Summary Bill C1', rows.concat([['TOTAL', '', wr, gr]])), att(cur)]), pl = (b, l) => b.lines.filter(x => x.label === l).map(x => [x.period, x.vacant, x.v]);
  P = B.plan(two([['A', 'Toilets', 1600, 1600], ['B', 'Supplies', 250, 250]], { 'C1/3 1 A': 1600, 'C1/3 1 B': 250 }, 1850, 1850), BQ, { dates: ['2026-10-01', '2026-11-30'] });
  eq([P.bills[0].work_rate, P.bills[0].gross, pl(P, 'C1/3 1 B'), /1 item is listed for fewer months/.test(P.bills[0].notes.join())], [1850, 1850, [['2026-10', false, 250]], true], '3: no vacant month is made up: work rate 1,850.00, not 2,100.00');
  P = B.plan(two([['A', 'Toilets', 1600, 1600], ['A', 'Toilets', 400, 0]], { 'C1/3 1 A': 1600 }, 2000, 1600), BQ, { dates: ['2026-10-01', '2026-11-30'] }); eq([P.bills[0].work_rate, pl(P, 'C1/4 2 A')], [2000, [['2026-10', true, 0]]], '3: a place deducted in full for one month is vacant for one month');
  P = B.plan(two([['A', 'Toilets', 1600, 1600], ['A', 'Toilets', 800, 400]], { 'C1/3 1 A': 1600, 'C1/4 2 A': 400 }, 2400, 2000), BQ, { dates: ['2026-10-01', '2026-11-30'] }); eq([P.bills[0].work_rate, pl(P, 'C1/4 2 A'), P.bills[0].notes.length], [2400, [['2026-10', false, 400], ['2026-11', true, 0]], 0], '3: listed for both months with one deducted in full: as before');
  const grp = F.readBook([cover([['C7', 330]], 330, '1 October 2026 to 30 November 2026'), summ([['C7', 330, 330]]), sb('Summary Bill C7', [['2.1', 'BLOCK A', 220, 220], ['2.2', 'BLOCK B', 110, 110], ['TOTAL', '', 330, 330]]), att({ 'C7/3 2.1 A': 100, 'C7/3 2.1 B': 120, 'C7/3 2.2 A': 50, 'C7/3 2.2 B': 60 })]);
  P = B.plan(grp, BQ, { dates: ['2026-10-01', '2026-11-30'] }); eq([P.bills[0].work_rate, pl(P, 'C7/3 2.1 A').length, pl(P, 'C7/3 2.2 B').length], [330, 2, 1], '3: the same for a building shown as one row');

  // 4: parts of an instalment (115.00 a month)
  const inst = (c, o) => { const q = B.plan(F.readBook([cover([['A1', c]], c), summ([['A1', c, c]]), att({ 'A1/1 B': c })]), o ? BQ.map(i => i.label === 'A1/1 B' ? Object.assign({}, i, o) : i) : BQ, D).lines[0]; return [q.qty, q.amt]; };
  eq([inst(28.75), inst(115), inst(230), inst(172.5), inst(114.9), inst(38.33)], [[0.25, 28.75], [1, ''], [2, ''], [1.5, 172.5], [1, 114.9], [0.3333, 38.33]], '4: a quarter is 0.25, whole ones stay whole, a balance a few cents off is still one');
  eq(inst(28.75, { inst: null, amount: 0 }), [1, 28.75], '4: no instalment known: 1, with the amount');

  // 6: a bill with a figure in the Summary of Claim and no row in AttachmentA
  P = B.plan(F.readBook([cover([['A1', 2100], ['C2', 300]], 2400), summ([['A1', 2100, 2100], ['C2', 300, 300]]), att({ 'A1/1 A': 2100 })]), BQ, D);
  eq(P.bills.map(x => [x.bill, x.on, x.rows, x.bq > 0, /no item to load/.test(x.notes.join())]), [['A1', true, 1, true, false], ['C2', true, 0, true, true]], '6: said in the preview');

  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  eq(html.indexOf(fs.readFileSync(path.join(__dirname, '..', 'src', 'fmbook.js'), 'utf8').trim()) >= 0, true, 'index.html embeds src/fmbook.js verbatim');
  console.log(`t_fmbook: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
