/*
 * QS CRM v5.37.0 — supplier map (RFQ › Suppliers › Map). Loaded on demand with src/supmap-data.js; no outside map service.
 *  - locate(s): the town of a supplier from its City field, then its address. Never guessed: no match = "town not set".
 *  - groups(rows): suppliers per place; the "town not set" ones per country (Malaysia: per zone), shown in the sea beside it.
 *  - draw(el, o): the map, zone buttons and the list. Reads only; the page passes the rows (already filtered) and what to do on a press.
 * Browser global SupMap, Node module.exports.
 */
(function (g) {
  'use strict';
  var data = function () { return g.SupMapData || (typeof require === 'function' ? require('./supmap-data.js') : null); };
  // Mercator, 1000 units per degree of longitude, y down
  function project(lon, lat) { return [lon * 1000, -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180000 / Math.PI]; }

  /* ---------- where is a supplier ---------- */
  // "town not set" markers: a spot in the sea next to the country (Malaysia: zone 2 off Sarawak, zone 3 off the peninsula)
  var SEA = { BN: [114.3, 5.0], MY2: [112.4, 4.5], MY3: [104.7, 4.6], CN: [122.6, 33.5], VN: [110.6, 13.2], ID: [109.5, -5.2], TH: [100.7, 11.6], PH: [126.6, 15.5], IN: [85.8, 15],
    TW: [122.9, 24], KR: [130.4, 37.3], JP: [143, 36], AE: [53.6, 25.1], TR: [34, 42.9], AU: [131, -34.5], GB: [1.8, 54.6], DE: [7.2, 54.5], IT: [11.6, 40.2], US: [-71.5, 36] };
  var CITY_STATE = { SG: ['Singapore', 1.32, 103.82], HK: ['Hong Kong', 22.32, 114.17] };   // the country is the town
  var ALIAS = { BN: { bsb: 'bandar seri begawan', 'mata mata gadong': 'mata mata' }, MY: { kk: 'kota kinabalu', kl: 'kuala lumpur', jb: 'johor bahru', pj: 'petaling jaya' },
    VN: { hcmc: 'ho chi minh', hcm: 'ho chi minh', saigon: 'ho chi minh', 'sai gon': 'ho chi minh', 'ha noi': 'hanoi', danang: 'da nang', 'hai phong': 'haiphong' } };
  function norm(t) {
    return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
      .replace(/[,;()\/|·\n\r]+/g, ' , ').replace(/[^a-z0-9,]+/g, ' ').replace(/ +/g, ' ').trim();
  }
  // a P.O. box, a delivery port or a district name is not where the supplier is
  function clean(t, cc) {
    t = String(t == null ? '' : t).replace(/\bp\.?\s?o\.?\s?box[^);]*/gi, ' ').replace(/\b(ships?|shipping|delivers?|delivery|exports?)\b[^);]*/gi, ' ');
    if (cc === 'BN') t = t.replace(/\bbrunei[\s-]+muara(\s+district)?\b/gi, ' ').replace(/\b(tutong|belait|temburong)\s+district\b/gi, ' ').replace(/\bdaerah\s+(tutong|belait|temburong)\b/gi, ' ');
    return norm(t);
  }
  var IDX = {};
  function index(cc) {
    if (IDX[cc]) return IDX[cc];
    var m = {}, D = data(), t = D && D.towns[cc];
    if (t) t.split(';').forEach(function (r) { var a = r.split('|'), k = norm(a[0]); (m[k] = m[k] || []).push({ place: a[0], lat: +a[1], lon: +a[2], adm: norm(a[3]) }); });
    Object.keys(ALIAS[cc] || {}).forEach(function (k) { var v = m[ALIAS[cc][k]]; if (v && !m[k]) m[k] = v; });
    return (IDX[cc] = m);
  }
  var ROAD = /\b(jalan|jln|jl|lorong|lrg|lebuh|lebuhraya)\b(?!.*\b(kg|kampong|kampung|pekan|bandar)\b)/, ROAD2 = /^ (road|rd|street|st|highway|avenue|ave)\b/;
  // first town named in the text that is not part of a road name ("Jalan Gadong" can run far from Gadong)
  function find(text, cc) {
    var m = index(cc), best = null, road = false, pad = ' ' + text + ' ';
    Object.keys(m).forEach(function (k) {
      for (var i = pad.indexOf(' ' + k + ' '); i >= 0; i = pad.indexOf(' ' + k + ' ', i + 1)) {
        var seg = pad.slice(pad.lastIndexOf(',', i) + 1, i + 1), after = pad.slice(i + 1 + k.length);
        if (ROAD.test(seg) || ROAD2.test(after)) { road = true; continue; }
        if (!best || i < best.i || (i === best.i && k.length > best.k.length)) best = { i: i, k: k };
        break;
      }
    });
    if (!best) return { why: road ? 'road' : '' };
    var c = m[best.k]; if (c.length > 1) c = c.filter(function (x) { return x.adm && pad.indexOf(' ' + x.adm + ' ') >= 0; });   // two towns with this name: the province decides
    return c.length === 1 ? { place: c[0].place, lat: c[0].lat, lon: c[0].lon } : { why: 'two' };
  }
  // -> { place, lat, lon } or { why: 'none' no town and no address | 'unknown' not on the map list | 'road' only a road name | 'two' two towns with that name }
  function locate(s) {
    var cc = s.country || '', cs = CITY_STATE[cc]; if (cs) return { place: cs[0], lat: cs[1], lon: cs[2] };
    var city = clean(s.city, cc), adr = clean(s.address, cc), a = find(city, cc); if (a.place) return a;
    if (a.why === 'two') { var both = find(city + ' , ' + adr, cc); return both.place ? both : a; }
    var b = find(adr, cc); if (b.place) return b;
    return { why: b.why || a.why || (String(s.city || '').trim() || String(s.address || '').trim() ? 'unknown' : 'none') };
  }
  function checked(s) { return s.verification === 'Checked' || s.verification === 'Verified'; }
  function groups(rows) {
    var m = {}, out = [];
    (rows || []).forEach(function (s) {
      var L = locate(s), cc = s.country || '', z = +s.zone || 0, key = L.place ? cc + '|' + L.place : cc + '|?' + (cc === 'MY' ? z : ''), G = m[key];
      if (!G) {
        G = m[key] = { key: key, cc: cc, zone: z, place: L.place || '', rows: [], why: {}, checked: 0 }; out.push(G);
        var at = L.place ? [L.lon, L.lat] : SEA[cc === 'MY' ? 'MY' + (z === 2 ? 2 : 3) : cc];
        if (at) { var p = project(at[0], at[1]); G.x = p[0]; G.y = p[1]; G.on = true; }
      }
      G.rows.push(s); if (L.why) G.why[s.supplier_id] = L.why; if (checked(s)) G.checked++;
    });
    out.forEach(function (G) { G.rows.sort(function (a, b) { return checked(b) - checked(a) || String(a.name).localeCompare(String(b.name)); }); });
    return out.sort(function (a, b) { return (a.zone || 9) - (b.zone || 9) || (!a.place) - (!b.place) || b.rows.length - a.rows.length || a.place.localeCompare(b.place); });
  }
  // places of one zone closer than `gap` pixels share one marker
  function cluster(G, k, gap) {
    var C = [];
    G.filter(function (x) { return x.on; }).sort(function (a, b) { return b.rows.length - a.rows.length; }).forEach(function (x) {
      var c = C.filter(function (c) { return c.g[0].zone === x.zone && Math.hypot(c.x - x.x, c.y - x.y) * k < gap; })[0];
      if (c) c.g.push(x); else C.push({ x: x.x, y: x.y, g: [x] });
    });
    return C.map(function (c) { c.n = c.g.reduce(function (n, x) { return n + x.rows.length; }, 0); c.checked = c.g.reduce(function (n, x) { return n + x.checked; }, 0); return c; });
  }

  // markers of different zones that would cover each other move apart (pixels px, py)
  function spread(C, gap) {
    for (var t = 0; t < 12; t++) for (var i = 0, hit = false; i < C.length; i++) for (var j = i + 1; j < C.length; j++) {
      var a = C[i], b = C[j], dx = b.px - a.px, dy = b.py - a.py, d = Math.hypot(dx, dy); if (d >= gap) continue;
      if (d < 0.5) { dx = 1; dy = 0; d = 1; } var m = (gap - d) / 2 + 0.5; hit = true; a.px -= dx / d * m; a.py -= dy / d * m; b.px += dx / d * m; b.py += dy / d * m;
    }
    return hit;
  }

  /* ---------- the map on the page ---------- */
  var VIEW = { 0: [96, -2, 125, 41], 1: [113.9, 3.95, 115.55, 5.25], 2: [108.9, 0.6, 119.6, 7.6], 3: [98.8, 0.6, 105.6, 7.2], 4: [97, 8, 126, 43], 5: [-130, -45, 155, 62] };
  var NAMES = { 1: 'Brunei', 2: 'Borneo', 3: 'MY/SG', 4: 'China / Vietnam', 5: 'Other countries' };
  var WHY = { none: 'no town or address on the card', unknown: 'no town on the card that the map knows', road: 'the address gives only a road name', two: 'two towns have this name: add the province' };
  var CSS = '.smz{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}.smz button{border:1px solid var(--line);background:var(--card);border-radius:16px;padding:5px 11px;font-size:12.5px;font-weight:600;color:var(--ink2);cursor:pointer}' +
    '.smz button[aria-pressed=true]{border-color:var(--z,var(--ink3));box-shadow:inset 0 0 0 1px var(--z,var(--ink3));color:var(--ink)}.smz i{display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--z);margin-right:6px}.smz b{margin-left:5px;font-variant-numeric:tabular-nums}' +
    '.z1c{--z:var(--s3)}.z2c{--z:var(--s1)}.z3c{--z:var(--s7)}.z4c{--z:var(--s2)}.z5c,.z0c{--z:var(--s8)}' +
    '.smg{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:12px;align-items:start}.smg>*{min-width:0}' +
    '.smm{position:relative;height:540px;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--bg);touch-action:pan-y;cursor:grab;user-select:none;-webkit-user-select:none}.smm.drag{cursor:grabbing}' +
    '.smm svg{position:absolute;inset:0;width:100%;height:100%}.smm path{fill:var(--z);fill-opacity:.5;stroke:var(--card);stroke-width:.8;vector-effect:non-scaling-stroke;stroke-linejoin:round}.smm path.z5c{fill-opacity:.32}.smm path.dim{fill-opacity:.16}' +
    '.smk{position:absolute;transform:translate(-50%,-50%);min-width:26px;height:26px;padding:0 6px;border-radius:13px;border:2px solid var(--z);background:var(--card);color:var(--ink);font-size:12.5px;font-weight:700;line-height:1;cursor:pointer;font-variant-numeric:tabular-nums;box-shadow:0 1px 3px rgba(0,0,0,.25)}' +
    '.smk::after{content:"";position:absolute;inset:-9px}.smk.un{border-style:dashed}.smk.q{border-radius:6px;background:var(--mutebg)}.smk.on{outline:3px solid var(--z);outline-offset:2px}.smk:hover{z-index:3}' +
    '.sml{position:absolute;transform:translate(0,-50%);font-size:11.5px;font-weight:600;color:var(--ink);white-space:nowrap;pointer-events:none;text-shadow:0 0 3px var(--card),0 0 3px var(--card),0 0 3px var(--card)}' +
    '.smc{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:4px;z-index:4}.smc button{width:36px;height:36px;border:1px solid var(--line);border-radius:7px;background:var(--card);font-size:18px;line-height:1;cursor:pointer}' +
    '.smp{border:1px solid var(--line);border-radius:10px;background:var(--card);max-height:540px;overflow:auto;overscroll-behavior:contain}.smp h3{margin:0;padding:10px 12px;font-size:14px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--card);z-index:1}.smp h3 .btn{margin-right:8px}' +
    '.smr{display:flex;width:100%;gap:8px;align-items:center;text-align:left;border:0;border-bottom:1px solid var(--line2);background:none;padding:9px 12px;cursor:pointer;font-size:13px}.smr:hover{background:var(--hover)}.smr i{flex:none;width:10px;height:10px;border-radius:3px;background:var(--z)}.smr span{flex:1;min-width:0}.smr em{font-style:normal;color:var(--ink3);font-size:12px}' +
    '.smh{padding:7px 12px;font-size:12px;font-weight:600;color:var(--ink3);background:var(--th);border-bottom:1px solid var(--line2)}' +
    '.sms{padding:10px 12px;border-bottom:1px solid var(--line2);font-size:13px;overflow-wrap:anywhere}.sms.un{border-left:3px dashed var(--line)}.sms.ok{border-left:3px solid var(--ok)}.sms .nm{border:0;background:none;padding:0;font-weight:700;color:var(--bink);cursor:pointer;text-align:left}.sms .nm:hover{text-decoration:underline}' +
    '.sms .ct{margin-top:5px;display:flex;gap:4px 8px;flex-wrap:wrap;align-items:center}.sms .cb{text-decoration:none;color:inherit}.sms .sub2{font-size:11.5px;color:var(--ink3)}.smn{font-size:11.5px;color:var(--ink3);margin:6px 0 0}' +
    '.smy{display:flex;flex-wrap:wrap;gap:2px 14px}.smn .smk,.smn .smk::after{position:static;transform:none;box-shadow:none}.smn .smk{display:inline-block;min-width:0;width:14px;height:14px;padding:0;vertical-align:-3px;margin:0 4px 0 0;cursor:default;--z:var(--ink3)}' +
    '@media (max-width:900px){.smg{grid-template-columns:minmax(0,1fr)}.smm{height:min(340px,52vh)}.smp{max-height:none}.smk{min-width:30px;height:30px;border-radius:15px}}';
  var ST = { v: null, sel: null, zone: null, el: null, o: null, ro: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function box() { var m = ST.el.querySelector('.smm'); return { w: m.clientWidth || 600, h: m.clientHeight || 400 }; }
  function fit(a, b, c, d) { var B = box(), p = project(a, d), q = project(c, b); fitU(p[0], p[1], q[0], q[1], B); }
  function fitU(x1, y1, x2, y2, B) { ST.v = { x: (x1 + x2) / 2, y: (y1 + y2) / 2, k: Math.min(B.w / (x2 - x1), B.h / (y2 - y1)) }; }
  function home(z) { var V = VIEW[z || 0]; if (!z && ST.G.some(function (x) { return x.zone === 5 && x.on; })) V = VIEW[5]; fit(V[0], V[1], V[2], V[3]); }
  function gname(x) { return x.place || (ST.o.countryName(x.cc) || 'Country not set') + (x.cc === 'MY' ? (x.zone === 2 ? ' (Borneo)' : ' (peninsula)') : '') + ', town not set'; }
  function cname(c) {
    if (c.g.length === 1) return gname(c.g[0]);
    var cc = c.g[0].cc, same = c.g.every(function (x) { return x.cc === cc; });
    return same && ST.v.k < 0.12 ? (c.g[0].zone === 2 ? 'Borneo' : ST.o.countryName(cc)) : c.g[0].place ? c.g[0].place + ' and ' + (c.g.length - 1) + ' more' : plural(c.g.length, 'place');
  }

  function draw(el, o) {
    ST.o = o; ST.G = groups(o.rows);
    if (ST.el !== el || !el.querySelector('.smm')) {
      ST.el = el;
      if (!document.getElementById('smCss')) { var st = document.createElement('style'); st.id = 'smCss'; st.textContent = CSS; document.head.appendChild(st); }
      var D = data();
      el.innerHTML = '<div class="smz" role="group" aria-label="Sourcing zone"></div><div class="smg"><div><div class="smm" aria-label="Map of suppliers"><svg aria-hidden="true">' +
        [5, 4, 3, 2, 1].map(function (z) { return '<path class="z' + z + 'c" data-z="' + z + '" d="' + D.land[z] + '"/>'; }).join('') + '</svg><div class="smk0"></div>' +
        '<div class="smc"><button type="button" data-zoom="1.8" aria-label="Zoom in">+</button><button type="button" data-zoom="0.5556" aria-label="Zoom out">−</button><button type="button" data-zoom="0" aria-label="Back to the whole zone" title="Back to the whole zone">⤢</button></div></div>' +
        '<p class="smn smy"><span><span class="smk"></span>some checked or verified</span><span><span class="smk un"></span>all unverified</span><span><span class="smk q un"></span>town not set</span></p>' +
        '<p class="smn">A marker sits at the town or village, not at the street address. Map: Natural Earth. Towns: GeoNames (CC BY 4.0). The map is part of QS CRM, so no supplier details go to a map service.</p></div><div class="smp"></div></div>';
      wire(el); ST.v = null;
      if (ST.ro) ST.ro.disconnect();
      if (g.ResizeObserver) { var last = 0; ST.ro = new g.ResizeObserver(function () { var w = box().w; if (w !== last && el.isConnected) { last = w; paint(); } }); ST.ro.observe(el.querySelector('.smm')); }
    }
    var z = +o.zone || 0; if (!ST.v || ST.zone !== z) { ST.zone = z; ST.sel = null; home(z); }
    if (ST.sel) { var has = {}; ST.G.forEach(function (x) { has[x.key] = 1; }); ST.sel = ST.sel.filter(function (k) { return has[k]; }); if (!ST.sel.length) ST.sel = null; }
    var tot = 0; [1, 2, 3, 4, 5].forEach(function (i) { tot += o.counts[i] || 0; }); tot += o.counts[0] || 0;
    el.querySelector('.smz').innerHTML = [0, 1, 2, 3, 4, 5].map(function (i) { return '<button type="button" class="' + (i ? 'z' + i + 'c' : '') + '" data-z="' + (i || '') + '" aria-pressed="' + (z === i) + '">' + (i ? '<i></i>' + i + ' ' + NAMES[i] : 'All zones') + '<b>' + (i ? o.counts[i] || 0 : tot) + '</b></button>'; }).join('');
    el.querySelectorAll('.smm path').forEach(function (p) { p.classList.toggle('dim', !!z && +p.dataset.z !== z); });
    paint(); list();
  }
  function paint() {
    if (!ST.v || !ST.el) return; var v = ST.v, B = box(), k0 = B.w / 360000; v.k = Math.max(k0, Math.min(14, v.k));
    v.x = Math.max(-180000, Math.min(180000, v.x)); v.y = Math.max(-150000, Math.min(110000, v.y));
    ST.el.querySelector('.smm svg').setAttribute('viewBox', [v.x - B.w / 2 / v.k, v.y - B.h / 2 / v.k, B.w / v.k, B.h / v.k].join(' '));
    var C = cluster(ST.G, v.k, 32), taken = [[B.w - 56, 0, B.w, 136]], sel = ST.sel || [], fo = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.keys : '';
    C.forEach(function (c) { c.px = (c.x - v.x) * v.k + B.w / 2; c.py = (c.y - v.y) * v.k + B.h / 2; }); spread(C, 32);
    C.forEach(function (c) { c.off = c.n > 99 ? 24 : c.n > 9 ? 21 : 18; c.vis = c.px > -20 && c.py > -20 && c.px < B.w + 20 && c.py < B.h + 20; if (c.vis) taken.push([c.px - 17, c.py - 15, c.px + 17, c.py + 15]); });
    ST.el.querySelector('.smk0').innerHTML = C.filter(function (c) { return c.vis; }).map(function (c) {
      var keys = c.g.map(function (x) { return x.key; }), nm = cname(c), q = c.g.every(function (x) { return !x.place; }), on = keys.some(function (x) { return sel.indexOf(x) >= 0; }), short = q ? 'town not set' : nm;
      var w = short.length * 6.6 + 4, r = [c.px + c.off, c.py - 8, c.px + c.off + w, c.py + 8],
        free = function (r) { return r[0] > 0 && r[2] < B.w && !taken.some(function (t) { return t[0] < r[2] && t[2] > r[0] && t[1] < r[3] && t[3] > r[1] && !(t[0] === c.px - 17 && t[1] === c.py - 15); }); }, lab = free(r);
      if (!lab) { r = [c.px - c.off - w, r[1], c.px - c.off, r[3]]; lab = free(r); }   // v5.38.0: no room on the right (or under the zoom buttons): on the left
      if (lab) taken.push(r);
      return '<button type="button" class="smk z' + c.g[0].zone + 'c' + (c.checked ? '' : ' un') + (q ? ' q' : '') + (on ? ' on' : '') + '" data-keys="' + esc(keys.join('\n')) + '" style="left:' + c.px.toFixed(1) + 'px;top:' + c.py.toFixed(1) + 'px" title="' + esc(nm + ': ' + plural(c.n, 'supplier') + ', ' + c.checked + ' checked or verified') + '" aria-label="' + esc(nm + ', ' + plural(c.n, 'supplier')) + '">' + c.n + '</button>' +
        (lab ? '<span class="sml" style="left:' + r[0].toFixed(1) + 'px;top:' + c.py.toFixed(1) + 'px">' + esc(short) + '</span>' : '');
    }).join('');
    if (fo) { var f = [].filter.call(ST.el.querySelectorAll('.smk'), function (b) { return b.dataset.keys === fo; })[0]; if (f) f.focus({ preventScroll: true }); }
  }
  function list() {
    var p = ST.el.querySelector('.smp'), o = ST.o, G = ST.G, off = G.reduce(function (n, x) { return n + (x.place ? 0 : x.rows.length); }, 0), all = o.rows.length;
    if (!all) { p.innerHTML = '<h3>No supplier matches the filter</h3>'; return; }
    if (!ST.sel) {
      p.innerHTML = '<h3>' + (all - off) + ' on the map, ' + off + ' with no town set</h3>' + G.map(function (x) {
        return '<button type="button" class="smr z' + x.zone + 'c" data-keys="' + esc(x.key) + '"><i></i><span>' + esc(gname(x)) + '</span><em>' + x.rows.length + '</em></button>'; }).join('');
      return;
    }
    var S = G.filter(function (x) { return ST.sel.indexOf(x.key) >= 0; }), n = S.reduce(function (t, x) { return t + x.rows.length; }, 0);
    p.innerHTML = '<h3><button type="button" class="btn sm" data-back>‹ All places</button>' + plural(n, 'supplier') + '</h3>' + S.map(function (x) {
      return '<div class="smh">' + esc(gname(x)) + ' · ' + x.rows.length + '</div>' + x.rows.map(function (s) {
        var why = x.why[s.supplier_id], cons = s.contacts || [];
        return '<div class="sms ' + (checked(s) ? 'ok' : 'un') + '"><button type="button" class="nm" data-open="' + esc(s.supplier_id) + '">' + esc(s.name) + '</button> ' + o.vChip(s.verification) + (s.status && s.status !== 'Active' ? ' ' + o.sChip(s.status) : '') +
          '<div>' + o.catChips(s.categories) + '</div>' + (s.address || s.city ? '<div class="sub2">' + esc(s.address || s.city) + '</div>' : '') +
          (why ? '<div class="sub2">Not placed: ' + esc(WHY[why]) + '.' + (o.canEdit ? ' <button type="button" class="btn sm" data-edit="' + esc(s.supplier_id) + '">Add the town</button>' : '') + '</div>' : '') +
          (cons.length ? cons.map(function (c) { return '<div class="ct"><span>' + esc([c.name, c.email, c.phone || c.whatsapp].filter(Boolean).join(' · ') || 'No details') + '</span>' + o.contactBtns(c) + '</div>'; }).join('') : '<div class="sub2">No contact details yet</div>') + '</div>'; }).join(''); }).join('');
    p.scrollTop = 0;
  }
  function select(keys, zoom) {
    ST.sel = keys; var S = ST.G.filter(function (x) { return keys.indexOf(x.key) >= 0 && x.on; }), B = box();
    if (zoom && S.length) {
      var xs = S.map(function (x) { return x.x; }), ys = S.map(function (x) { return x.y; }), x1 = Math.min.apply(0, xs), x2 = Math.max.apply(0, xs), y1 = Math.min.apply(0, ys), y2 = Math.max.apply(0, ys), old = ST.v.k;
      var px = Math.max((x2 - x1) * 0.25, 15), py = Math.max((y2 - y1) * 0.25, 15);
      if (S.length > 1) { fitU(x1 - px, y1 - py, x2 + px, y2 + py, { w: B.w - 60, h: B.h - 20 }); ST.v.k = Math.max(old, ST.v.k); ST.v.x += 30 / ST.v.k; }   // clear of the zoom buttons
      else { ST.v.x = S[0].x; ST.v.y = S[0].y; ST.v.k = Math.max(old, S[0].place ? 0.12 : 0.03); }
    }
    paint(); list();
  }
  function wire(el) {
    var m = el.querySelector('.smm'), P = {}, moved = 0;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !el.contains(b)) return; var d = b.dataset;
      if (d.z != null) { if (String(ST.zone || '') === d.z) { ST.sel = null; home(ST.zone); paint(); list(); } else ST.o.onZone(d.z); }
      else if (d.zoom != null) { if (+d.zoom) ST.v.k *= +d.zoom; else { ST.sel = null; home(ST.zone); list(); } paint(); }
      else if (d.keys) { if (moved > 6) return; var k = d.keys.split('\n'); select(k, k.length > 1 || b.classList.contains('smr')); }
      else if ('back' in d) { ST.sel = null; paint(); list(); }
      else if (d.open) ST.o.onOpen(d.open);
      else if (d.edit) ST.o.onEdit(d.edit);
    });
    var ids = function () { return Object.keys(P); };
    m.addEventListener('pointerdown', function (e) { if (e.target.closest('.smc')) return; P[e.pointerId] = [e.clientX, e.clientY]; moved = 0; });
    g.addEventListener('pointermove', function (e) {
      var a = P[e.pointerId]; if (!a || !ST.v) return; var i = ids(), dx = e.clientX - a[0], dy = e.clientY - a[1]; moved += Math.abs(dx) + Math.abs(dy);
      if (i.length === 1) { ST.v.x -= dx / ST.v.k; ST.v.y -= dy / ST.v.k; }
      else { var o = P[i[0] === String(e.pointerId) ? i[1] : i[0]], d0 = Math.hypot(a[0] - o[0], a[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (d0 > 5 && d1 > 5) ST.v.k *= d1 / d0; }
      P[e.pointerId] = [e.clientX, e.clientY]; if (moved > 6) { m.classList.add('drag'); paint(); }
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { g.addEventListener(t, function (e) { delete P[e.pointerId]; m.classList.remove('drag'); setTimeout(function () { moved = 0; }, 0); }); });
    m.addEventListener('wheel', function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); ST.v.k *= e.deltaY < 0 ? 1.25 : 0.8; paint(); }, { passive: false });
  }
  var API = { project: project, locate: locate, groups: groups, cluster: cluster, spread: spread, draw: draw, SEA: SEA };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else g.SupMap = API;
})(typeof window !== 'undefined' ? window : this);
