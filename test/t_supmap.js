// v5.37.0 — tests for src/supmap.js + src/supmap-data.js (supplier map). Made-up suppliers only. Run: node test/t_supmap.js
const M = require('../src/supmap.js'), D = require('../src/supmap-data.js'), P = require('../src/procure-std.js'), fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
function eq(a, b, m) { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } }
const at = (country, city, address) => { const L = M.locate({ country, city, address }); return L.place || '?' + L.why; };

/* ---- town from the City field, then the address; never guessed ---- */
eq(at('BN', 'Gadong'), 'Gadong', 'city');
eq(at('BN', 'Kg Mulaut'), 'Mulaut', 'Kg in front');
eq(at('BN', 'Kampong Mata-Mata'), 'Mata-Mata', 'hyphen');
eq(at('BN', 'BSB'), 'Bandar Seri Begawan', 'BSB');
eq(at('BN', 'Gadong', 'Unit 1, Spg 5, Kg. Beribi, Jln. Gadong'), 'Gadong', 'the City field wins');
eq(at('BN', '', 'Unit 1, Block Z, Beribi Light Industrial Complex, Bandar Seri Begawan'), 'Beribi', 'most exact place first');
eq(at('BN', null, 'Z1 Lambak Kanan Industrial Site, KM 11, Jln Penghubung Berakas'), 'Lambak Kanan', 'site, then road');
eq(at('BN', '', 'No. 9, Jalan Kilanas Mulaut, Kg Kilanas'), 'Kilanas', 'village after a road');
eq(at('BN', '', 'Lot 9, Serasa Muara Industrial Estate (P.O. Box 9, Muara Post Office BT128)'), 'Serasa', 'P.O. box ignored');
eq(at('BN', '', 'P.O. Box 9, Gadong BE3978'), '?unknown', 'P.O. box alone is no place');
eq(at('BN', '', 'No. 9, Jalan Tutong'), '?road', 'a road name is no place');
eq(at('BN', '', 'No. 9, Muara Road'), '?road', 'road name, English');
eq(at('BN', '', 'Lot 9, Brunei-Muara District'), '?unknown', 'district is not Muara town');
eq(at('BN', '', 'Lot 9, Kg Zzz, Tutong District'), '?unknown', 'district is not Tutong town');
eq(at('BN', 'Tutong'), 'Tutong', 'Tutong town');
eq(at('BN', '', ''), '?none', 'nothing on the card');
eq(at('BN', 'Kg Zzz'), '?unknown', 'village not on the list');
eq(at('MY', 'Miri Sarawak'), 'Miri', 'Miri');
eq(at('MY', 'KK, Sabah'), 'Kota Kinabalu', 'KK');
eq(at('MY', '', 'Lot 9, Kota Kinabalu, Sabah. Kuching branch: Lot 8, Kuching, Sarawak (delivers to Brunei site)'), 'Kota Kinabalu', 'first branch');
eq(at('MY', 'Sarawak'), '?unknown', 'a state is no town');
eq(at('SG', ''), 'Singapore', 'Singapore is the town');
eq(at('CN', 'Foshan', 'Shunde District, Foshan City, Guangdong (ships CIF Muara Port)'), 'Foshan', 'Foshan');
eq(at('CN', '', 'Guangzhou, Guangdong (ships to Shanghai Port)'), 'Guangzhou', 'delivery port ignored');
eq(at('CN', 'Taizhou'), '?two', 'two Taizhou');
eq(at('CN', 'Taizhou, Zhejiang'), 'Taizhou', 'the province decides');
eq(Math.round(M.locate({ country: 'CN', city: 'Taizhou', address: 'Jiangsu' }).lat), 32, 'province from the address');
eq(at('VN', 'HCMC'), 'Ho Chi Minh', 'HCMC'); eq(at('VN', 'Đà Nẵng'), 'Da Nang', 'Vietnamese letters'); eq(at('VN', 'Đà Lạt'), 'Da Lat', 'Vietnamese D');
eq(at('XX', 'Nowhere'), '?unknown', 'country without towns'); eq(at('', ''), '?none', 'no country');

/* ---- groups and markers ---- */
const S = (id, country, city, verification) => ({ supplier_id: id, name: id, country, city, zone: P.zoneOf(country, city), verification: verification || 'Unverified' });
const rows = [S('a', 'BN', 'Gadong'), S('b', 'BN', 'Gadong', 'Verified'), S('c', 'BN', 'Beribi'), S('d', 'BN', ''), S('e', 'MY', 'Miri'), S('f', 'MY', ''), S('g', 'MY', 'Sabah'), S('h', 'CN', 'Foshan', 'Checked'), S('i', '', '')];
const G = M.groups(rows), g = k => G.find(x => x.key === k);
eq(G.reduce((n, x) => n + x.rows.length, 0), rows.length, 'every supplier is in one group');
eq([g('BN|Gadong').rows.map(r => r.supplier_id), g('BN|Gadong').checked], [['b', 'a'], 1], 'checked first');
eq([g('MY|?2').rows[0].supplier_id, g('MY|?3').rows[0].supplier_id], ['g', 'f'], 'Malaysia without a town splits by zone');
eq(!!g('|?').on, false, 'no country, no marker'); eq(g('BN|?').on, true, 'town not set still shows');
const far = M.cluster(G, 0.02, 32), close = M.cluster(G, 4, 32);
eq(far.reduce((n, c) => n + c.n, 0), 8, 'no supplier lost when markers join'); eq(close.length, 7, 'zoomed in: every place apart');

eq(far.every(c => c.g.every(x => x.zone === c.g[0].zone)), true, 'a marker never mixes two zones');
const Q = [{ px: 0, py: 0 }, { px: 0, py: 0 }, { px: 9, py: 4 }]; M.spread(Q, 32); eq(Math.min(Math.hypot(Q[0].px - Q[1].px, Q[0].py - Q[1].py), Math.hypot(Q[0].px - Q[2].px, Q[0].py - Q[2].py), Math.hypot(Q[1].px - Q[2].px, Q[1].py - Q[2].py)) > 28, true, 'covering markers move apart');

/* ---- map data: towns on their own zone, sea markers in the sea ---- */
const rings = d => d.split('M').slice(1).map(s => { const [m, l] = s.replace('z', '').split('l'), n = l.match(/-?\d+/g).map(Number); let [x, y] = m.split(' ').map(Number); const r = [[x, y]]; for (let i = 0; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; r.push([x, y]); } return r; });
const land = {}; for (const z in D.land) land[z] = rings(D.land[z]);
const inside = (p, R) => { let c = false; for (const r of R) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const zoneAt = p => [1, 2, 3, 4, 5].filter(z => inside(p, land[z]));
const near = (p, z, d) => zoneAt(p).includes(z) || Array.from({ length: 16 }, (_, i) => [p[0] + d * Math.cos(i * Math.PI / 8), p[1] + d * Math.sin(i * Math.PI / 8)]).some(q => zoneAt(q).includes(z));
eq(zoneAt(M.project(114.65, 4.6)), [1], 'Brunei is zone 1'); eq(zoneAt(M.project(115.07, 4.6)), [1], 'Temburong is zone 1'); eq(zoneAt(M.project(113.5, 3)), [2], 'Sarawak is zone 2');
eq(zoneAt(M.project(102.5, 4)), [3], 'peninsula is zone 3'); eq(zoneAt(M.project(103.8, 1.36)), [3], 'Singapore is zone 3'); eq(zoneAt(M.project(113, 25)), [4], 'China is zone 4'); eq(zoneAt(M.project(107.5, 16)), [4], 'Vietnam is zone 4'); eq(zoneAt(M.project(114, 0)), [5], 'Kalimantan is zone 5');
for (const [n, lo, la] of [['Russia', 60, 60], ['Russia far east', 150, 62], ['Germany', 10, 51], ['USA', -100, 40], ['Australia', 134, -25], ['India', 78, 22], ['Japan', 138, 36.3], ['Turkey', 33, 39]]) eq(zoneAt(M.project(lo, la)), [5], n + ' is on the map, zone 5');
for (const [k, v] of Object.entries(M.SEA)) eq(zoneAt(M.project(v[0], v[1])), [], 'sea marker ' + k);
let off = [];
for (const cc of ['BN', 'MY', 'CN', 'VN']) for (const t of D.towns[cc].split(';')) { const [n, la, lo] = t.split('|'), z = cc === 'BN' ? 1 : cc === 'MY' ? (+lo > 108 ? 2 : 3) : 4; if (!near(M.project(+lo, +la), z, cc === 'BN' ? 40 : 250)) off.push(cc + ' ' + n); }
eq(off, [], 'every town is on the land of its zone');
// a Brunei place must have one spelling only, and the page must load the two files on demand
const bn = D.towns.BN.split(';').map(t => t.split('|')[0]); eq(new Set(bn).size, bn.length, 'no Brunei place twice');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
eq(/<script src="src\/supmap/.test(html), false, 'the map loads only when opened'); eq(html.includes("'supmap-data.js','supmap.js'"), true, 'index.html loads both files');
eq([1, 2, 3, 4, 5].every(z => new RegExp('\\.zn\\.z' + z + '::before\\{background:var\\((--s\\d)\\)').exec(html)[1] === new RegExp('\\.z' + z + 'c[^{]*\\{--z:var\\((--s\\d)\\)').exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'supmap.js'), 'utf8'))[1]), true, 'map colors = zone chip colors');
console.log(`t_supmap: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
