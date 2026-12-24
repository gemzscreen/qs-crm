// v5.26.0 — unit tests for src/bids.js (bid analysis). Synthetic data. Run: node test/t_bids.js
const fs = require('fs'), path = require('path'), B = require('../src/bids.js');
let pass = 0, fail = 0; const eq = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) { pass++; } else { fail++; console.log('FAIL', n, '\n  got ', x, '\n  want', y); } };
const r3 = x => x == null ? x : Math.round(x * 1000) / 1000;
eq([B.key('Bina Contoh Sdn. Bhd.'), B.key('BINA CONTOH (B) SDN BHD'), B.key('Bina-Contoh & Co')], ['bina contoh', 'bina contoh', 'bina contoh'], 'names'); eq([B.isOurs('ARZA Sdn Bhd'), B.isOurs('Arzana Works')], [true, false], 'our own name');
const D = { tenders: [
  { arza_no: 'T1', title: 'One', client_group: 'JKR', tender_type: 'Tender', status: 'Lost', result_date: '2026-03-01', our_sum: '110', winner: 'Bina Contoh', winning_sum: '100' },
  { arza_no: 'T2', title: 'Two', client_group: 'JKR', tender_type: 'Tender', status: 'Won', result_date: '2026-05-01', our_sum: 90, winner: 'ARZA SDN BHD', winning_sum: 90, markup: 0.1 },
  { arza_no: 'T3', title: 'Three', client_group: 'MOE', tender_type: 'Quotation', status: 'Lost', result_date: '2026-07-01', our_sum: 200, winner: 'Misal Sdn Bhd', winning_sum: null },
  { arza_no: 'T4', title: 'Four', client_group: 'MOE', tender_type: 'Tender', status: 'Submitted', closing: '2026-08-01 14:00', our_sum: 100 },
  { arza_no: 'T5', title: 'Five', client_group: 'MOE', tender_type: 'Tender', status: 'Lost', result_date: '2026-09-01', our_sum: 50, winner: 'Bina Contoh Sdn Bhd', winning_sum: 60 },
  { arza_no: 'T6', title: 'Six', status: 'Lost', client_group: 'JKR', tender_type: 'Tender', result_date: '2025-02-01', our_sum: null, winner: 'Misal', winning_sum: 70 }, { arza_no: 'T7', title: 'Seven', status: 'No bid', our_sum: 10 }],
  bids: [{ arza_no: 'T1', bidder: 'BINA CONTOH (B) SDN BHD', amount: 100 }, { arza_no: 'T1', bidder: 'Misal', amount: 105 }, { arza_no: 'T1', bidder: 'Tiada Harga', amount: null }, { arza_no: 'T2', bidder: 'Bina Contoh', amount: 99 }, { arza_no: 'T4', bidder: 'Misal', amount: 104 }] };
const A = B.build(D), R = n => A.rows.find(x => x.no === n);
eq(A.rows.map(x => x.no), ['T5', 'T4', 'T3', 'T2', 'T1', 'T6'], 'newest first; a tender we did not bid is left out');
eq([R('T1').n, R('T1').priced, R('T1').rank, r3(R('T1').gap_low), r3(R('T1').gap_win)], [4, 3, 3, 0.1, 0.1], 'lost: winner already on the list counts once'); eq(R('T1').bidders.map(x => [x.rank || 0, x.won || false]), [[1, true], [2, false], [3, false], [0, false]], 'ranks; no price: no rank');
eq([R('T2').rank, r3(R('T2').gap_low), R('T2').winner], [1, -0.091, 'ARZA SDN BHD'], 'won'); eq([R('T3').rank, R('T3').gap_low, R('T3').winner], [1, null, 'Misal Sdn Bhd'], 'lost, price not known: no gap'); eq([R('T5').lowest_lost, R('T5').not_lowest_won], [true, true], 'lost although lowest'); eq([R('T6').rank, R('T6').low], [null, 70], 'our price missing');
eq([A.k.decided, A.k.won, A.k.rate, r3(A.k.gap), A.k.gap_n, r3(A.k.left), A.k.lowest_lost, A.k.no_prices], [5, 1, 0.2, -0.033, 2, 0.091, 1, 2], 'figures: median of +10% and -16.7%'); eq([A.k.rank_n, A.k.rank], [4, 1.5], 'average rank over tenders with 2+ prices: (3 + 1 + 1 + 1) / 4');
eq(A.comp.map(c => [c.name, c.met, c.won, c.below, c.priced, r3(c.vs)]), [['Bina Contoh Sdn Bhd', 3, 2, 1, 3, 0.1], ['Misal', 4, 2, 1, 2, -0.003], ['Tiada Harga', 1, 0, 0, 0, null]].sort((a, b) => b[1] - a[1]), 'competitors: the same company under different spellings is one');
eq(A.whatif.map(w => [w.cut, w.n, w.of]), [[0.025, 0, 1], [0.05, 0, 1], [0.075, 0, 1], [0.1, 1, 1], [0.15, 1, 1]], 'what if: 110 less 10% = 99, below 100'); eq(Math.round(A.whatif[3].value * 100) / 100, 99, 'value at the lower price');
eq(B.build(D, { group: 'JKR' }).rows.length, 3, 'filter by client'); eq(B.build(D, { type: 'Quotation' }).rows.length, 1, 'filter by type'); eq(B.build(D, { from: '2026-01-01' }).rows.length, 5, 'filter by year'); eq(A.groups.map(g => [g.name, g.decided, g.won]), [['JKR', 3, 1], ['MOE', 2, 0]], 'by client');
const N = B.notes(A).join('|'); eq([/lost although we were the lowest/.test(N), /2 lost tenders have no other price/.test(N), /Only/.test(N), /usually .* above/.test(N)], [true, true, false, false], 'notes: only what the data carries'); eq(B.notes(B.build({ tenders: [], bids: [] })), ['Only 0 tenders are decided so far: read the averages with care.'], 'empty');
const S = B.sheets(A); eq([S.map(x => x.name), S[0].aoa.length, S[1].aoa.length, S[0].aoa.every(x => x.length === 15), S[1].aoa.every(x => x.length === 10)], [['Tenders', 'Competitors', 'All prices'], 7, 4, true, true], 'Excel sheets');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bids.js'), 'utf8').trim();
eq(html.indexOf('<script>\n' + src + '\n</script>') >= 0, true, 'index.html embeds src/bids.js unchanged');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
