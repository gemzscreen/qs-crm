// v5.54.3 OCCM pricing: the Excel cost proposal, calculated again from its formulas, gives the totals of the screen (opTot) to the cent; nothing refers to itself;
// the comparison of two revisions keeps items with the same wording. The functions are taken from index.html. Made-up items. node test/t_occmxl.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
let pass = 0, fail = 0; const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in index.html: ' + a); return html.slice(i, j); };
let book, cmp = { innerHTML: '' };
const C = vm.createContext({ XLSX: { utils: { book_new: () => ({ s: {} }), aoa_to_sheet: a => ({ a }), book_append_sheet: (w, s, n) => { w.s[n] = s.a; } }, writeFile: w => { book = w.s; } },
  $: () => cmp, esc: x => String(x), money: x => x == null ? '' : (+x).toFixed(2) });
vm.runInContext(cut('var OP={', 'function opEdit()') + cut('function opTotDraw()', 'function opRevs()') + cut('function opCompare(', '/* Excel in the OCCM template layout') + cut('function opExcel()', '/* ----- v4.6.1: FM claims tab'), C);
const set = (L, h) => { C.L = JSON.parse(JSON.stringify(L)).map(l => Object.assign({ kind: 'item', basis: 'SOR', description: 'Item', quotes: [], calc: [], build: [] }, l)); C.h = Object.assign({ deduct_pct: '21', gen_cost: '' }, h);
  vm.runInContext("OP.d={ref_no:'FM-OCCM-0001',rev:0,title:'T'}; OP.L=L; OP.h=h;", C); return vm.runInContext('opTot()', C); };

/* a small calculator for the formulas used: + - * /, ROUND, SUM, SUMPRODUCT, COUNT, IF(x=0,..) and references to another sheet */
const r2 = x => { const s = x < 0 ? -1 : 1, t = Math.abs(x) * 100; return s * Math.round(t + 1e-7) / 100; };
function calc(B) {
  const memo = {}, busy = {};
  const cell = (s, c, r) => { const k = s + '!' + c + r; if (k in memo) return memo[k]; if (busy[k]) throw new Error('refers to itself: ' + k); busy[k] = 1;
    let x = (B[s][r - 1] || [])[c.charCodeAt(0) - 65]; x = x == null ? null : typeof x !== 'object' ? x : x.f ? run(s, x.f) : x.v; busy[k] = 0; return memo[k] = x; };
  const run = (s, f) => { const V = [], put = x => '$' + (V.push(x) - 1) + '$';
    const js = f.replace(/([A-Z])(\d+):([A-Z])(\d+)/g, (_, a, i, b, j) => { const o = []; for (let r = Math.min(i, j); r <= Math.max(i, j); r++) o.push(cell(s, a, r)); return put(o); })
      .replace(/'([^']+)'!([A-Z])(\d+)/g, (_, t, c, r) => put(cell(t, c, +r))).replace(/\b([A-Z])(\d+)\b/g, (_, c, r) => put(cell(s, c, +r)))
      .replace(/([^<>])=0/g, '$1==0').replace(/\$(\d+)\$/g, (_, i) => `num(V[${i}])`);
    const num = x => Array.isArray(x) ? x : x == null ? null : +x, flat = a => [].concat(...a);
    return Function('V', 'num', 'ROUND', 'SUM', 'SUMPRODUCT', 'COUNT', 'IF', 'return ' + js)(V, num, x => r2(x), (...a) => flat(a).reduce((t, x) => t + (typeof x === 'number' ? x : 0), 0),
      (a, b) => a.reduce((t, x, i) => t + (x || 0) * (b[i] || 0), 0), (...a) => flat(a).filter(x => typeof x === 'number').length, (c, a, b) => c ? a : b); };
  const at = (s, lab, c) => { const i = B[s].findIndex(r => r && r.some(x => typeof x === 'string' && x.indexOf(lab) === 0)); return i < 0 ? null : cell(s, c, i + 1); };
  Object.keys(B).forEach(s => B[s].forEach((r, i) => (r || []).forEach((x, j) => { if (x && x.f) cell(s, String.fromCharCode(65 + j), i + 1); })));   // every formula once: a cell that refers to itself throws
  return { at, cell };
}
const near = x => x == null ? null : Math.round(x * 1e6) / 1e6 + 0;
function sheets(L, h) {
  const t = set(L, h); vm.runInContext('opExcel()', C); const X = calc(book), fm = Object.keys(book).find(k => /^FMOCCM/.test(k));
  return { t, X, fm, got: { jppe: [X.at('For JPPE', 'TOTAL', 'H'), X.at('For JPPE', 'LESS', 'H'), X.at('For JPPE', 'TOTAL AMOUNT OF OCCM', 'H')].map(near), fm: [X.at(fm, 'AMOUNT', 'I'), X.at(fm, 'less', 'I'), X.at(fm, 'TOTAL AMOUNT CLAIM', 'I')].map(near),
    chk: [X.at('SSOR Check', 'Claim value', 'K'), X.at('SSOR Check', 'ARZA net cost total', 'K'), X.at('SSOR Check', 'PROPOSAL MARGIN', 'K')].map(near) },
    want: { jppe: [t.measured, t.deduction, t.total].map(near), fm: [t.measured, t.deduction, t.total].map(near), chk: [t.total, t.cost || 0, t.margin == null ? 0 : t.margin].map(near) } };
}
const same = (L, h, m) => { let r; try { r = sheets(L, h); } catch (e) { fail++; console.log('FAIL', m, e.message); return; } eq(r.got, r.want, m); return r; };
/* the values stored in the file are the calculated ones too (a viewer that does not calculate shows them) */
const stored = m => { const X = calc(book); let bad = []; Object.keys(book).forEach(s => book[s].forEach((r, i) => (r || []).forEach((x, j) => { if (x && x.f) { const v = X.cell(s, String.fromCharCode(65 + j), i + 1); if (Math.abs(v - x.v) > 0.000001) bad.push(s + '!' + String.fromCharCode(65 + j) + (i + 1) + ' ' + x.f + ' = ' + v + ', stored ' + x.v); } }))); eq(bad, [], m); };

const ten = Array.from({ length: 10 }, (_, i) => ({ no: '1.' + (i + 1), qty: '1.15', rate: '1.15', cost: '0.50' }));
let r = same(ten, {}, 'ten items of 1.15 x 1.15 less 21%'); eq(r.got, { jppe: [13.2, 2.77, 10.43], fm: [13.2, 2.77, 10.43], chk: [10.43, 5.75, 4.68] }, 'as on the screen: 13.20, 10.43, margin 4.68 (it was 13.23, 10.45, 4.70)'); stored('stored = calculated');
const dw = [{ kind: 'head', no: '1.0', description: 'DAYWORK' }, { no: '1.1', basis: 'Daywork', qty: '8', rate: '12.555', cost: '6' }];
r = same(dw, {}, 'daywork only: no cell refers to itself'); eq([r.got.jppe, r.X.at('For JPPE', 'DAYWORK TOTAL', 'H')], [[0, 0, 100.44], 100.44], 'daywork only: total 0, daywork 100.44'); stored('daywork only: stored = calculated');
same([], {}, 'no items at all'); stored('no items: stored = calculated'); same([], { gen_cost: '50' }, 'no items, general costs only');
same([{ kind: 'head', description: 'HEADING ONLY' }], {}, 'a heading with no items');
r = same([{ qty: '2', rate: '100', cost: '60' }, { qty: '1', rate: '50' }], { gen_cost: '10.50' }, 'one item without a net cost, and general costs'); eq([r.X.at('SSOR Check', 'Direct margin', 'K'), near(r.X.at('SSOR Check', 'Rounding', 'K'))], [38, 39.5], 'the row for items without a cost takes up the difference'); stored('general costs: stored = calculated');
same([{ qty: '2', rate: '100' }], {}, 'no net cost at all: no margin'); same([{ calc: [{ nos: '3', l: '1.255' }, { result: '2.5' }], rate: '7.777' }, { basis: 'Non-SOR', qty: '1', rate: '33.335', build: [{ qty: '1', rate: '20' }] }], { deduct_pct: '12.5' }, 'Qty Calc, Non-SOR and a deduction of 12.5%'); stored('Qty Calc: stored = calculated');
/* made-up pricings: exact arithmetic in whole numbers, the screen and the calculated sheets agree */
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const half = (a, b) => (2n * a + b) / (2n * b); let off = 0, off2 = 0;
for (let k = 0; k < 400; k++) { const d = [21, 21, 21, 0, 15, 12.5][rnd(6)], L = Array.from({ length: 1 + rnd(12) }, () => ({ basis: ['SOR', 'SOR', 'Non-SOR', 'Daywork'][rnd(4)], qty: (rnd(5000) / 100).toFixed(2), rate: (rnd(900000) / 10000).toFixed(4), cost: rnd(4) ? (rnd(600000) / 10000).toFixed(4) : '' }));
  const q = sheets(L, { deduct_pct: String(d), gen_cost: rnd(2) ? '25.75' : '' }), I = (s, p) => BigInt(Math.round(+s * p)); let m = 0n, w = 0n;
  L.forEach(l => { const a = half(I(l.qty, 100) * I(l.rate, 10000), 10000n); if (l.basis === 'Daywork') w += a; else m += a; });
  if (Number(half(m * BigInt(1000 - d * 10), 1000n) + w) !== Math.round(q.t.total * 100)) off++; if (JSON.stringify(q.got) !== JSON.stringify(q.want)) off2++; }
eq([off, off2], [0, 0], '400 made-up pricings: exact total = screen = Excel');

/* totals on the screen */
const el = cmp; set([{ basis: 'SOR', qty: '1', rate: '0', cost: '5' }], {}); vm.runInContext('opTotDraw()', C); eq([/Proposal margin/.test(el.innerHTML), /-5\.00(?! \()/.test(el.innerHTML), /\(0\.0%\)/.test(el.innerHTML)], [true, true, false], 'total 0: the margin has no percentage');
set([{ qty: '1', rate: '100', cost: '39.50' }], {}); vm.runInContext('opTotDraw()', C); eq(/39\.50 \(50\.0%\)/.test(el.innerHTML), true, 'a normal margin keeps its percentage');
/* comparison with a frozen revision */
const it = (d, q, rate, ref) => ({ kind: 'item', basis: 'SOR', item_ref: ref || '', description: d, qty: String(q), rate: String(rate), amount: q * rate });
const compare = (was, now) => { set(now, {}); C.old = { rev: 0, lines: was, tot: { total: 0 } }; vm.runInContext('opCompare(old)', C); return (el.innerHTML.match(/<b>(added|changed|removed)<\/b>/g) || []).map(x => x.replace(/<\/?b>/g, '')); };
eq(compare([it('Paint wall', 10, 5, 'A1'), it('Paint wall', 20, 5, 'A1')], [it('Paint wall', 10, 5, 'A1'), it('Paint wall', 20, 5, 'A1')]), [], 'two equal items, nothing changed (one was dropped and the other shown as changed)');
eq(compare([it('Paint wall', 10, 5, 'A1'), it('Paint wall', 20, 5, 'A1')], [it('Paint wall', 20, 5, 'A1')]), ['removed'], 'one of two equal items taken out');
eq(compare([it('Paint wall', 10, 5, 'A1')], [it('Paint wall', 10, 5, 'A1'), it('Paint wall', 10, 5, 'A1')]), ['added'], 'the same item added again');
const long = 'x'.repeat(80); eq(compare([it(long + ' north', 1, 5), it(long + ' south', 2, 5)], [it(long + ' south', 2, 5), it(long + ' north', 3, 5)]), ['changed'], 'same first 80 letters: matched on the whole wording first');
eq(compare([it('Door', 1, 5)], [it('Window', 1, 5)]), ['added', 'removed'], 'another item');
console.log(`t_occmxl: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
