#!/usr/bin/env node
/*
 * QS CRM v5.37.0 — builds src/supmap-data.js (land outlines by sourcing zone + towns) for the supplier map.
 * Only needed when the map itself changes; the app and the tests do not run it. No supplier data goes in or out.
 *   npm i world-atlas@2.0.2 topojson-client topojson-simplify all-the-cities@3.1.0     (in any folder outside the repo)
 *   node scripts/mapdata.mjs <that folder>
 * Sources
 *   Outlines: Natural Earth 1:10m (public domain), as packed by world-atlas (ISC).
 *   Towns:    GeoNames (CC BY 4.0, geonames.org), as packed by all-the-cities (MIT); Brunei villages below: GeoNames and Wikipedia coordinates.
 */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), req = createRequire(path.resolve(process.argv[2] || '.', 'x.js'));
const { feature } = req('topojson-client'), { presimplify, simplify } = req('topojson-simplify'), cities = req('all-the-cities');
const topo = req('world-atlas/countries-10m.json'), M = createRequire(import.meta.url)('../src/supmap.js');

/* Brunei towns and villages: name, lat, lon. A place that is not here shows as "town not set", never as a guess. */
const BN = `Bandar Seri Begawan,4.89035,114.94006;Gadong,4.90681,114.91664;Kiulap,4.8966,114.9281;Kiarong,4.8963,114.9163;Beribi,4.8841,114.896;Katok,4.91619,114.89353;Mata-Mata,4.9,114.9
Rimba,4.91667,114.9;Berakas,4.94794,114.93583;Lambak Kanan,4.97211,114.96608;Sungai Akar,4.9378,114.9667;Manggis,4.9544,114.9626;Salambigar,4.9818,114.9898;Kilanas,4.8699,114.8621;Telanai,4.8687,114.9014
Madewa,4.8558,114.8954;Mulaut,4.86458,114.84583;Sengkurong,4.88333,114.83333;Jerudong,4.95,114.85;Subok,4.89311,114.96588;Kota Batu,4.88333,114.95;Lumapas,4.85,114.91667;Mentiri,4.97058,115.02078
Kapok,5.02447,115.04664;Serasa,5.0143,115.0582;Muara,5.0268,115.0693;Batu Marang,4.98203,115.03506;Tutong,4.80278,114.64917;Kiudang,4.75,114.73333;Telisai,4.7325,114.5578;Penanjong,4.83793,114.68014
Sungai Liang,4.677473,114.495868;Lumut,4.656,114.434;Seria,4.60637,114.32476;Kuala Belait,4.58361,114.2312;Bukit Puan,4.53333,114.45;Bangar,4.70861,115.07167;Batu Apoi,4.7,115.1`
  .split(/[;\n]/).map(s => s.split(',')).filter(r => r[1]).map(r => [r[0], +r[1], +r[2]]);

/* ---------- outlines ---------- */
// keep detail where it is needed: Brunei most, then the rest of Borneo, then South-East Asia, then the world
const near = (x, y) => x > 113.6 && x < 115.9 && y > 3.8 && y < 5.6 ? 200000 : x > 108 && x < 120 && y > -1 && y < 8 ? 250 : x > 97 && x < 126 && y > -9 && y < 24 ? 60 : x > 73 && x < 135 && y > 18 && y < 54 ? 4 : 1;
const area = t => Math.abs((t[0][0] - t[2][0]) * (t[1][1] - t[0][1]) - (t[0][0] - t[1][0]) * (t[2][1] - t[0][1])) / 2 * near(t[1][0], t[1][1]);
const T = simplify(presimplify(topo, area), 0.12);
const ISO = { '096': 'BN', '458': 'MY', '702': 'SG', '156': 'CN', '704': 'VN' }, zones = { 1: [], 2: [], 3: [], 4: [], 5: [] };
const ringArea = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
for (const f of feature(T, T.objects.countries).features) {
  if (!f.geometry || f.id === '010') continue;                                                  // no Antarctica
  const cc = ISO[f.id] || '';
  for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) {
    const [x, y] = poly[0][0]; if (cc !== 'SG' && ringArea(poly[0]) * near(x, y) < 0.6) continue;     // specks
    const z = cc === 'BN' ? 1 : cc === 'MY' ? (x > 108 ? 2 : 3) : cc === 'SG' ? 3 : cc ? 4 : 5;
    for (const ring of poly) {
      let turn = 0, prev = ring[0][0];                                                                // a ring across the date line stays in one piece
      ring.forEach(p => { const lon = p[0]; if (lon - prev > 180) turn -= 360; else if (prev - lon > 180) turn += 360; prev = lon; p[0] = lon + turn; });
      const mid = ring.reduce((t, p) => t + p[0], 0) / ring.length; if (Math.abs(mid) > 180) ring.forEach(p => { p[0] -= Math.sign(mid) * 360; });
      const pts = ring.map(p => M.project(p[0], p[1]).map(Math.round)); let d = 'M' + pts[0].join(' '), last = pts[0], n = 0, seg = '';
      for (const p of pts.slice(1, -1)) { const dx = p[0] - last[0], dy = p[1] - last[1]; if (!dx && !dy) continue; seg += (n && dx >= 0 ? ' ' : '') + dx + (dy >= 0 ? ' ' : '') + dy; last = p; n++; }
      if (n >= 2) zones[z].push(d + 'l' + seg + 'z');
    }
  }
}
/* ---------- towns ---------- */
const MIN = { CN: 150000, MY: 15000, VN: 50000, ID: 300000, TH: 100000, PH: 150000, IN: 800000, TW: 50000, KR: 300000, JP: 500000, HK: 9e9, AE: 50000, TR: 500000, AU: 200000, GB: 250000, DE: 250000, IT: 250000, US: 400000 };
const CN_ADMIN = { '01': 'Anhui', '02': 'Zhejiang', '03': 'Jiangxi', '04': 'Jiangsu', '05': 'Jilin', '06': 'Qinghai', '07': 'Fujian', '08': 'Heilongjiang', '09': 'Henan', 10: 'Hebei', 11: 'Hunan', 12: 'Hubei', 13: 'Xinjiang', 14: 'Tibet', 15: 'Gansu',
  16: 'Guangxi', 18: 'Guizhou', 19: 'Liaoning', 20: 'Inner Mongolia', 21: 'Ningxia', 22: 'Beijing', 23: 'Shanghai', 24: 'Shanxi', 25: 'Shandong', 26: 'Shaanxi', 28: 'Tianjin', 29: 'Yunnan', 30: 'Guangdong', 31: 'Hainan', 32: 'Sichuan', 33: 'Chongqing' };
const EXTRA = { CN: /^(Shunde|Yiwu)$/ }, towns = { BN: BN.map(([n, la, lo]) => [n, la, lo]) };
for (const cc of Object.keys(MIN)) {
  const keep = [];
  for (const c of cities.filter(c => c.country === cc && !/PPLX|PPLH/.test(c.featureCode)).sort((a, b) => b.population - a.population)) {
    if (!(c.population >= MIN[cc] || /^(PPLC|PPLA|PPLA2)$/.test(c.featureCode) && /^(CN|MY)$/.test(cc) || EXTRA[cc] && EXTRA[cc].test(c.name))) continue;
    const [lo, la] = c.loc.coordinates, nm = c.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[ĐÐ]/g, 'D').replace(/ City$/, '');
    if (keep.some(k => k[0] === nm && Math.hypot(k[1] - la, k[2] - lo) < 0.6)) continue;          // the same town listed twice
    keep.push([nm, +la.toFixed(3), +lo.toFixed(3)].concat(cc === 'CN' ? [CN_ADMIN[c.adminCode] || ''] : []));
  }
  if (keep.length) towns[cc] = keep;
}
const out = `/* QS CRM v5.37.0 — supplier map data. GENERATED by scripts/mapdata.mjs, do not edit by hand.
 * Outlines: Natural Earth 1:10m (public domain), simplified. Towns: GeoNames, CC BY 4.0 (geonames.org); some Brunei villages: Wikipedia coordinates. */
(function (g) { var D = {
land: ${JSON.stringify(Object.fromEntries(Object.entries(zones).map(([z, a]) => [z, a.join('')])))},
towns: {
${Object.entries(towns).map(([cc, a]) => cc + ':' + JSON.stringify(a.map(r => r.join('|')).join(';'))).join(',\n')}
} }; if (typeof module !== 'undefined' && module.exports) module.exports = D; else g.SupMapData = D; })(typeof window !== 'undefined' ? window : this);
`;
fs.writeFileSync(path.join(root, 'src', 'supmap-data.js'), out);
console.log((out.length / 1024).toFixed(0) + ' KB; land ' + Object.entries(zones).map(([z, a]) => z + ':' + a.join('').length).join(' ') + '; towns ' + Object.entries(towns).map(([c, a]) => c + a.length).join(' '));
