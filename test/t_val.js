// v4.5.0 variations, valuations & collections (src/val.js) — synthetic data only. node test/t_val.js
// The figures repeat the hand-worked example of test/db/t_val.sql so the screen preview and the database agree.
const fs = require('fs'), path = require('path');
const V = require('../src/val.js');
let pass = 0, fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };

// small sums
eq(V.lineValue(12000, 25), 3000, '25% of 12 000');
eq(V.lineValue('1,234.50', 33.333), 411.5, 'rounded to cents');
eq(V.lineValue(null, 50), 0, 'no amount -> 0');
eq(V.pctFromQty(50, 100), 50, 'qty done -> %');
eq(V.pctFromQty(1, 3), 33.333, '3 decimals');
eq(V.pctFromQty(120, 100), 100, 'capped at 100');
eq(V.pctFromQty(5, 0), null, 'no contract qty -> null');
eq(V.voValue([{ qty: 2, rate: 850 }, { qty: 3 }]), 1700, 'VO value from priced lines; unpriced ignored');
eq(V.voValue([{ qty: '', rate: '250' }]), 250, 'line without qty = 1');
eq(V.voValue([{ qty: 2 }]), null, 'nothing priced -> null');
eq(V.voValue([{ qty: 2, rate: 850 }], '-200'), -200, 'lump sum wins (omission)');
eq(V.retention(6000, 10, 5, 100000), 600, 'retention 10%');
eq(V.retention(10100, 10, 0.5, 100000), 500, 'capped at 0.5% of 100 000');
eq(V.retention(-500, 10), 0, 'never negative');
eq(V.retention(6000, null), 0, 'no retention % -> 0');
eq(V.parseList('B2.1.A, B2.1.B; B2.2.A\nB3'), ['B2.1.A', 'B2.1.B', 'B2.2.A', 'B3'], 'BQ item lists from the programme');

// suggestions from the site measurements and the programme
const items = [{ item_id: 'B2.1.A', bill: 'B2', qty: 100, amount: 2000 }, { item_id: 'B2.1.B', bill: 'B2', qty: 50, amount: 750 },
  { item_id: 'B2.2.A', bill: 'B2', qty: 40, amount: 12000 }, { item_id: 'B3.1', bill: 'B3', qty: null, unit: 'LS', amount: 5000 }];
const sg = V.suggest(items, { 'B2.1.A': 72, 'B2.2.A': 50 }, [{ code: 'A1', pct: 60, bq_items: 'B2.1.A, B2.1.B' }, { code: 'A2', pct: 40, bq_items: 'B2.1.A' }, { code: 'A3', pct: 10, bq_items: 'B3.1' }]);
eq(sg['B2.1.A'], { site: 72, site_qty: 72, prog: 50 }, 'B2.1.A: measured 72/100; programme mean of 60 and 40');
eq(sg['B2.1.B'], { prog: 60 }, 'B2.1.B: programme only');
eq(sg['B2.2.A'].site, 100, 'measured above the contract qty -> 100 (the extra is a VO)');
eq(sg['B3.1'], { prog: 10 }, 'lump sum: programme only (no qty)');

// the draft preview mirrors crm_val_calc (example of test/db/t_val.sql)
const P = { retention_pct: 10, retention_limit_pct: 5, contract_sum: 100000 };
const L1 = [{ kind: 'BQ', item_id: 'B2.1.A', amount: 2000, pct: 50 }, { kind: 'BQ', item_id: 'B2.2.A', amount: 12000, pct: 25 }, { kind: 'VO', vo_id: 7, amount: 1600, pct: 50 },
  { kind: 'MOS', id: 1, value: 1200 }];
const t1 = V.preview({}, L1, P);
eq([t1.work, t1.vos, t1.mos, t1.gross, t1.retention, t1.net, t1.amount], [4000, 800, 1200, 6000, 600, 5400, 5400], 'V01: gross 6000, retention 600, this valuation 5400');
const L2 = [{ kind: 'BQ', item_id: 'B2.1.A', amount: 2000, pct: 100 }, { kind: 'BQ', item_id: 'B2.2.A', amount: 12000, pct: 50 }, { kind: 'VO', vo_id: 7, amount: 1600, pct: 100 },
  { kind: 'MOS', id: 2, value: 500 }];
let t2 = V.preview({ previous: 5300 }, L2, P);
eq([t2.gross, t2.retention, t2.net, t2.amount], [10100, 1010, 9090, 3790], 'V02: gross 10100, retention 1010, less previous 5300 = 3790');
t2 = V.preview({ previous: 5300, lad: 200, other: 100 }, L2, P);
eq([t2.net, t2.amount], [8790, 3490], 'LADs and other deductions');
t2 = V.preview({ previous: 5300, lad: 200, other: 100, released: 505 }, L2, P);
eq([t2.held, t2.net, t2.amount], [505, 9295, 3995], 'half the retention released');
eq(V.preview({ released: 9999 }, L2, P).released, 1010, 'release never above the retention');
eq(V.preview({ retention_set: true, retention: 999 }, L2, P).retention, 999, 'retention set by hand');
eq(V.preview({}, L2, { retention_pct: 10, retention_limit_pct: 0.5, contract_sum: 100000 }).retention, 500, 'cap at the limit');

// bills and movement
eq(V.bills(items, L1), [{ bill: 'B2', contract: 14750, done: 4000, items: 3, valued: 2, pct: 27.119 }, { bill: 'B3', contract: 5000, done: 0, items: 1, valued: 0, pct: 0 }],
  'bill summary in contract order');
const mv = V.movement([{ kind: 'BQ', item_id: 'B2.1.A', pct: 100 }, { kind: 'VO', vo_id: 7, pct: 40 }], L1);
eq([mv['BQ:B2.1.A'].change, mv['VO:7'].change, mv['BQ:B2.2.A'].change], [50, -10, -25], 'movement since the previous valuation (negative = gone back)');

// collections and aging
const vals = [
  { status: 'Paid', amount: 5400, certified: 5300, paid: 5300, retention: 600, released: 0, cert_date: '2026-09-01' },
  { status: 'Part paid', amount: 3000, certified: 3000, paid: 1000, retention: 900, released: 0, cert_date: '2026-10-10' },
  { status: 'Certified', amount: 2000, certified: null, paid: 0, retention: 1100, released: 0, cert_date: '2026-11-20' },
  { status: 'Submitted', amount: 1500, retention: 1250, released: 625, submitted_on: '2026-11-30' },
  { status: 'Draft', amount: 999 }];
const C = V.collections(vals, '2026-12-04');
eq([C.claimed, C.certified, C.paid, C.outstanding, C.waiting, C.held], [11900, 10300, 6300, 4000, 1500, 625], 'claimed, certified (claimed when no figure), paid, outstanding, waiting, held');
eq(C.aging, { a30: 2000, a60: 2000, a90: 0, over: 0 }, 'aging from the certificate date: 14 days and 55 days');

// VO totals and the printed summary
eq(V.voTotals([{ status: 'Approved', approved_value: 1600, claimed: 1700 }, { status: 'Rejected', claimed: -200 }, { status: 'Draft', claimed: null }, { status: 'Approved', approved_value: '400' }]).Approved,
  { n: 2, value: 2000 }, 'approved VOs at the approved value');
const S = V.summary({ work: 8000, vos: 1600, mos: 500, gross: 10100, retention: 1010, released: 505, lad: 200, other: 100, other_note: 'Water', net: 9295, previous: 5300, amount: 3995 });
eq(S.map(r => r[0]).join(''), 'ABCDEFGHIJK', 'summary rows A-K');
eq(S[3][2] + S[4][2] + S[5][2] + S[6][2] + S[7][2], S[8][2], 'D - E + F - G - H = I');
eq(S[8][2] + S[9][2], S[10][2], 'I - J = K');
eq(S[7][1], 'Less other deductions (Water)', 'other deduction note shown');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'val.js'), 'utf8').trim();
eq(html.indexOf(src) >= 0, true, 'index.html embeds src/val.js verbatim');

console.log(`t_val: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
