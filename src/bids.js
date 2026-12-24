/*
 * QS CRM v5.26.0 — Bid analysis: our place in every opened tender, the gap to the lowest price, competitors and what a lower price would have changed.
 * Pure functions: data of crm_bidstats in, rows out. Only recorded prices are used; nothing is estimated. Browser global Bids, Node module.exports.
 */
(function (root) {
  'use strict';

  var OURS = 'ARZA SDN BHD';
  function num(x) { if (x === null || x === undefined || x === '') return null; var n = Number(x); return isFinite(n) && n > 0 ? n : null; }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function median(a) { if (!a.length) return null; var v = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  /* the same company written in different ways: Sdn Bhd, (B), & Co and punctuation do not count */
  function key(name) { return String(name || '').toLowerCase().replace(/\(b\)/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(sdn|sendirian|bhd|berhad|co|company|ltd|limited)\b/g, ' ').replace(/\s+/g, ' ').trim().replace(/ and$/, ''); }
  function isOurs(name) { return /^arza\b/.test(key(name)); }

  /* one tender: every price known, ours and the recorded winner included, ranked */
  function row(t, B) {
    var L = [], seen = {}, our = ['No bid', 'Cancelled'].indexOf(t.status) >= 0 && !B.length ? null : t.status === 'No bid' ? null : num(t.our_sum), win = t.status === 'Won' ? OURS : t.winner || '';
    B.forEach(function (b) { var k = key(b.bidder); if (!k || isOurs(b.bidder) || seen[k]) return; seen[k] = L.push({ name: String(b.bidder).trim(), key: k, amount: num(b.amount) }); });
    if (t.status === 'Lost' && win && !isOurs(win)) { var w = key(win); if (!seen[w]) seen[w] = L.push({ name: String(win).trim(), key: w, amount: num(t.winning_sum) }); else if (L[seen[w] - 1].amount == null) L[seen[w] - 1].amount = num(t.winning_sum); L[seen[w] - 1].won = true; }
    if (our != null) L.push({ name: OURS, key: 'arza', amount: our, ours: true, won: t.status === 'Won' });
    var P = L.filter(function (x) { return x.amount != null; }).sort(function (a, b) { return a.amount - b.amount; }), low = P.length ? P[0].amount : null, oth = P.filter(function (x) { return !x.ours; });
    P.forEach(function (x) { x.rank = P.filter(function (y) { return y.amount < x.amount - 0.004; }).length + 1; x.over = low ? x.amount / low - 1 : null; });
    var me = P.filter(function (x) { return x.ours; })[0], lowO = oth.length ? oth[0].amount : null, winner = L.filter(function (x) { return x.won; })[0];
    return { no: t.arza_no, title: t.title, group: t.client_group || '', type: t.tender_type || '', status: t.status, date: String(t.result_date || t.closing || '').slice(0, 10), markup: t.markup == null ? null : Number(t.markup), bidders: P.concat(L.filter(function (x) { return x.amount == null; })), n: L.length, priced: P.length,
      our: our, rank: me ? me.rank : null, low: low, low_name: P.length ? P[0].name : '', gap_low: me && lowO != null ? me.amount / lowO - 1 : null, winner: winner ? winner.name : '', win_sum: winner ? winner.amount : null,
      gap_win: me && winner && !winner.ours && winner.amount != null ? me.amount / winner.amount - 1 : null, lowest_lost: t.status === 'Lost' && !!me && me.rank === 1 && oth.length > 0,
      not_lowest_won: !!winner && !winner.ours && winner.rank > 1 };
  }

  /* D = crm_bidstats; f = {group, type, from}; tenders decided, or with another price known */
  function build(D, f) {
    f = f || {}; var by = {}; (D.bids || []).forEach(function (b) { (by[b.arza_no] = by[b.arza_no] || []).push(b); });
    var R = (D.tenders || []).map(function (t) { return row(t, by[t.arza_no] || []); }).filter(function (r) { return (r.status === 'Won' || r.status === 'Lost' || r.bidders.some(function (x) { return !x.ours; })) && (!f.group || r.group === f.group) && (!f.type || r.type === f.type) && (!f.from || r.date >= f.from); });
    R.sort(function (a, b) { return b.date.localeCompare(a.date) || a.no.localeCompare(b.no); });
    return { rows: R, k: kpi(R), comp: competitors(R), groups: split(R, 'group'), types: split(R, 'type'), whatif: whatif(R) };
  }
  function kpi(R) {
    var dec = R.filter(function (r) { return r.status === 'Won' || r.status === 'Lost'; }), won = dec.filter(function (r) { return r.status === 'Won'; }), lost = dec.filter(function (r) { return r.status === 'Lost'; });
    var g = lost.filter(function (r) { return r.gap_low != null; }).map(function (r) { return r.gap_low; }), rk = R.filter(function (r) { return r.rank != null && r.priced > 1; });
    /* left on the table: how far below the next price our winning bids were */
    var left = won.filter(function (r) { return r.gap_low != null && r.gap_low < 0; }).map(function (r) { return -r.gap_low; });
    return { n: R.length, decided: dec.length, won: won.length, lost: lost.length, rate: dec.length ? won.length / dec.length : null, gap: median(g), gap_n: g.length, rank: mean(rk.map(function (r) { return r.rank; })), rank_n: rk.length,
      bidders: mean(R.filter(function (r) { return r.n > 1; }).map(function (r) { return r.n; })), left: median(left), left_n: left.length, lowest_lost: lost.filter(function (r) { return r.lowest_lost; }).length, no_prices: lost.filter(function (r) { return r.gap_low == null; }).length };
  }
  function split(R, k) { var G = {}; R.forEach(function (r) { (G[r[k] || 'Not set'] = G[r[k] || 'Not set'] || []).push(r); }); return Object.keys(G).sort().map(function (n) { return Object.assign({ name: n }, kpi(G[n])); }); }
  /* every other company: tenders met, how often it was cheaper than us, its price against ours, wins, last time met */
  function competitors(R) {
    var C = {}; R.forEach(function (r) { r.bidders.forEach(function (b) { if (b.ours) return; var c = C[b.key] = C[b.key] || { name: b.name, key: b.key, met: 0, won: 0, priced: 0, below: 0, vs: [], rank: [], groups: {}, last: '', nos: [] };
      c.met++; c.nos.push(r.no); if (b.won) c.won++; if (r.date > c.last) { c.last = r.date; c.name = b.name; } if (r.group) c.groups[r.group] = 1; if (b.rank) c.rank.push(b.rank);
      if (b.amount != null && r.our != null) { c.priced++; if (b.amount < r.our) c.below++; c.vs.push(b.amount / r.our - 1); } }); });
    return Object.keys(C).map(function (k) { var c = C[k]; return { name: c.name, key: k, met: c.met, won: c.won, priced: c.priced, below: c.below, vs: median(c.vs), rank: mean(c.rank), groups: Object.keys(c.groups).sort(), last: c.last, nos: c.nos }; })
      .sort(function (a, b) { return b.met - a.met || b.won - a.won || a.name.localeCompare(b.name); });
  }
  /* on price alone: with our price x lower, in how many of the lost tenders would we have been the lowest */
  function whatif(R) { var L = R.filter(function (r) { return r.status === 'Lost' && r.gap_low != null && !r.lowest_lost; });
    return [0.025, 0.05, 0.075, 0.1, 0.15].map(function (x) { return { cut: x, n: L.filter(function (r) { return r.gap_low > 0 && 1 - x < 1 / (1 + r.gap_low); }).length, of: L.length, value: L.filter(function (r) { return r.gap_low > 0 && 1 - x < 1 / (1 + r.gap_low); }).reduce(function (s, r) { return s + r.our * (1 - x); }, 0) }; }); }

  /* one or two plain sentences drawn from the figures; nothing when there is too little to say */
  function notes(B) {
    var k = B.k, L = [], pc = function (x) { return (Math.round(Math.abs(x) * 1000) / 10) + '%'; };
    if (k.gap_n >= 3) L.push('On lost bids our price was usually ' + pc(k.gap) + (k.gap >= 0 ? ' above' : ' below') + ' the lowest other price.');
    if (k.lowest_lost) L.push(k.lowest_lost + (k.lowest_lost === 1 ? ' tender was' : ' tenders were') + ' lost although we were the lowest: look at the documents, the period or the registration, not the price.');
    if (k.left_n >= 2 && k.left > 0.05) L.push('Our winning bids were usually ' + pc(k.left) + ' below the next price: there was room for a higher price.');
    var c = B.comp.filter(function (x) { return x.priced >= 3 && x.below / x.priced >= 0.67; })[0]; if (c) L.push(c.name + ' was cheaper than us in ' + c.below + ' of ' + c.priced + ' tenders' + (c.vs != null ? ', usually by ' + pc(c.vs) : '') + '.');
    if (k.no_prices) L.push(k.no_prices + (k.no_prices === 1 ? ' lost tender has' : ' lost tenders have') + ' no other price recorded, so ' + (k.no_prices === 1 ? 'it is' : 'they are') + ' not in the gaps.');
    if (k.decided < 5) L.push('Only ' + k.decided + (k.decided === 1 ? ' tender is' : ' tenders are') + ' decided so far: read the averages with care.');
    return L;
  }

  /* Excel sheets */
  function r4(x) { return x == null ? '' : Math.round(x * 10000) / 10000; }
  function sheets(B) {
    var T = [['No.', 'Title', 'Client group', 'Type', 'Result', 'Date', 'Bidders', 'Our price', 'Our rank', 'Lowest other price', 'Ours against it', 'Winner', 'Winning price', 'Ours against the winner', 'Mark-up in the estimate']], P = [['No.', 'Title', 'Bidder', 'Price', 'Rank', 'Above the lowest', 'Won']];
    B.rows.forEach(function (r) { var o = r.bidders.filter(function (x) { return !x.ours && x.amount != null; })[0]; T.push([r.no, r.title || '', r.group, r.type, r.status || '', r.date, r.n, r.our == null ? '' : r.our, r.rank == null ? '' : r.rank, o ? o.amount : '', r4(r.gap_low), r.winner, r.win_sum == null ? '' : r.win_sum, r4(r.gap_win), r4(r.markup)]);
      r.bidders.forEach(function (x) { P.push([r.no, r.title || '', x.name, x.amount == null ? '' : x.amount, x.rank || '', r4(x.over), x.won ? 'yes' : '']); }); });
    var C = [['Company', 'Tenders met', 'Won', 'Cheaper than us', 'Of (prices known)', 'Its price against ours (median)', 'Average rank', 'Client groups', 'Last met', 'Tenders']];
    B.comp.forEach(function (c) { C.push([c.name, c.met, c.won, c.below, c.priced, r4(c.vs), c.rank == null ? '' : Math.round(c.rank * 10) / 10, c.groups.join(', '), c.last, c.nos.join(', ')]); });
    return [{ name: 'Tenders', aoa: T, cols: [8, 44, 14, 16, 11, 12, 9, 15, 9, 17, 14, 28, 15, 18, 16] }, { name: 'Competitors', aoa: C, cols: [32, 12, 8, 15, 16, 22, 12, 20, 12, 40] }, { name: 'All prices', aoa: P, cols: [8, 44, 32, 15, 8, 14, 8] }];
  }

  var api = { key: key, isOurs: isOurs, row: row, build: build, notes: notes, sheets: sheets, median: median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Bids = api;
})(this);
