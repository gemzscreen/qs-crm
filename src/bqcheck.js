/*
 * QS CRM v5.47.0 — BQ checks by fixed rules: what the client's BQ leaves out (ask before the closing date) and rates that do not hold together.
 * Pure functions: BQ lines in {id, item_id, bill, page, heading, description, unit, qty, rate, amount}, findings out. No rate is suggested. Browser global BQCheck, Node module.exports.
 */
(function (root) {
  'use strict';

  function num(x) { if (x === null || x === undefined || x === '') return null; var n = Number(x); return isFinite(n) ? n : null; }
  function low(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function unit(u) {
    var s = low(u).replace(/[.\s]/g, '').replace('²', '2').replace('³', '3');
    var M = { sqm: 'm2', sm: 'm2', cum: 'm3', cm: 'm3', lm: 'm', rm: 'm', lin: 'm', mtr: 'm', metre: 'm', no: 'nos', nr: 'nos', ea: 'nos', each: 'nos', pc: 'nos', pcs: 'nos', unit: 'nos', units: 'nos', set: 'nos', sets: 'nos', pair: 'nos', pairs: 'nos', point: 'nos', points: 'nos', pt: 'nos', pts: 'nos',
      item: 'ls', items: 'ls', sum: 'ls', lot: 'ls', lumpsum: 'ls', ls: 'ls', job: 'ls', tonne: 't', ton: 't', tonnes: 't', mt: 't', kgs: 'kg' };
    return M[s] || s;
  }
  var DIM = /\d\s*(mm|cm|m)?\s*(w|wide|h|high|l|long)?\.?\s*(x|×|\*)\s*\d/, MM = /\d+(\.\d+)?\s*-?\s*(mm|cm|")/, DIA = /(\d+(\.\d+)?\s*-?\s*(mm|cm|m|")?\s*(dia|diam|ø|φ|nb|n\.b|dn))|((dia|diam|ø|φ|dn)\w*\.?\s*:?\s*\d)|\d+(\.\d+)?\s*-?\s*(mm|")|\d+(\/\d+)?\s*(inch|in\b)/;

  /* work the BQ must size: [name, what the line is, what it is not, what must be stated, the question] */
  var NEED = [
    ['concrete grade', /\bconcrete\b/, /formwork|shutter|precast|kerb|curb|block|screed|repair|epoxy|bonding|crack|fixing|pipes?\b|anchor|bolt|hack|break|demolish|remov|drill|core|sealer|harden|paint|coating|nail|stencil|in concrete|to concrete|on concrete|over concrete|concrete (surface|face|floor|wall|slab|soffit|road|drain|sump|bed|base|plinth|post|pipe|tile|roof|cover|apron)s?\b/, /grade|\bgr\b|\bc\s?\d{2}|\bg\s?\d{2}\b|n\s*\/\s*mm|mpa|1\s*:\s*\d|\bmix\b/, 'the concrete grade'],
    ['bar size', /(reinforcement|reinforcing|rebar|tor steel|high yield|mild steel) .*bars?\b|\bbars? reinforcement|bar reinforcement/, /mesh|fabric|brc|starter|anchor|coat|clean|corrosion/, /\d+\s*mm|\b[tyrh]\s?\d{1,2}\b|various|all sizes|all diameters/, 'the bar diameter'],
    ['mesh type', /\b(brc|fabric mesh|wire mesh reinforcement|mesh reinforcement|welded mesh)\b/, /fence|fencing|gate|chicken|without/, /\b[abc]\s?\d{1,4}\b|\d+\s*mm|kg\s*\/\s*m/, 'the mesh type (A7, A10 ...)'],
    ['pipe size', /\b(pipes?|piping|pipework|conduits?|trunking|ducting|downpipes?)\b/, /test|flush|paint|excavat|trench|bedding|surround|support|bracket|clean|jet|unblock|chok|connect|existing|sleeve|fitting|sundr|lagging|insulat/, DIA, 'the diameter or size'],
    ['tile size', /\btiles?\b|\btiling\b/, /remov|hack|demolish|adhesive|grout|bed\b|backing|screed|skirting|roof|ridge|ceiling|clean|polish|re-?point|carpet/, DIM, 'the tile size'],
    ['thickness', /\b(plaster(ing)?|render(ing)?|screed(ing)?|blinding|hard ?core|crusher run|asphalt|premix|wearing course|binder course|partition|plywood|gypsum|plasterboard|brickwork|blockwork|brick wall|block wall|glazing|glass)\b/, /remov|hack|demolish|strip|paint|repair|patch|waterproof|insulat|glass (mesh|fibre|wool)|board marked|plasterer|door|window|louvre|clean|glass block|preparat|skim|glue/, /\d+(\.\d+)?\s*-?\s*(mm|cm|m\b|")|half brick|one brick|thk|thick\w*\s*\d/, 'the thickness'],
    ['coats of paint', /\bpaint(ing)?\b|\bvarnish|\bemulsion|\benamel\b|\bepoxy coat/, /remov|scrap|strip|line marking|road marking|marking|prepar\w+ surface|wash/, /coats?\b|\bdft\b|micron|system/, 'the number of coats and the paint system'],
    ['door or window size', /\b(doors?|windows?|louvres?|shutters?|gates?)\b/, /remov|repair|service|ease|adjust|lockset|\blocks?\b|hinge|closer|handle|stopper|seal|frame only|paint|ironmonger|formwork|glass|glazing|grille|key|bolt|clean|sill|damper|fire hydrant/, DIM, 'the size'],
    ['cable size', /\bcables?\b/, /tray|ladder|trunk|duct|trench|test|gland|joint|remov|data|cat ?\d|telephone|coax|fib(re|er)|tie|clip/, /mm\s*(2|²|sq)|sq\s*\.?\s*mm|\d\s*(c|core)|\d+(\.\d+)?\s*mm/, 'the cable size and cores'],
    ['fence height', /\b(fence|fencing|hoarding)\b/, /remov|repair|paint|gate|post only/, /\d+(\.\d+)?\s*(mm|m)\b|high/, 'the height']
  ];
  /* the unit that fits the work: [name, what the line is, not, units allowed] */
  var FIT = [
    ['formwork', /\b(formwork|shuttering)\b/, /concrete .*includ|includ\w* .*formwork/, ['m2', 'm', 'ls']],
    ['reinforcement bars', /\b(reinforcement|rebar)\b/, /mesh|fabric|brc|includ|concrete|with|drill|chemical/, ['kg', 't', 'ls']],
    ['painting', /^(apply|prepare|prepar\w+ and|to )?.{0,20}\bpaint(ing)?\b/, /marking|line|logo|sign|lettering/, ['m2', 'm', 'nos', 'ls']],
    ['floor or wall tiles', /\b(floor|wall) (tiles|tiling)\b/, /skirting|loose|supply only/, ['m2', 'm', 'ls']],
    ['bulk excavation', /^(bulk|mass|reduced? level|basement) ?excavat|excavat\w* (to|over|for) (reduced? level|basement|foundation)/, /trench/, ['m3', 'ls']],
    ['pipes in runs', /^(supply|provide|lay|\d+\s*mm).{0,60}\bpipes?\b/, /bend|elbow|tee\b|valve|junction|fitting|clip|coupling|reducer|trap|gully|support|bracket|sleeve|length|each|socket|collar|plug|repair|hydrant|riser|test|support|cap\b|flange/, ['m', 'ls']],
    ['structural steel', /\bstructural steel(work)?\b/, /plate|bracket|bolt|paint|purlin|column|post|repair/, ['kg', 't', 'ls']]
  ];
  var VAGUE = [[/\betc\b/, '“etc”'], [/\bas (directed|instructed|required|necessary)\b/, '“as directed / as required”'], [/\b(where|if|when) (necessary|required|needed|any)\b/, '“where necessary / if any”'], [/\ball (necessary|related|associated|other) (works?|items?|accessor\w+)\b/, '“all necessary works”'], [/\bsundr(y|ies)\b/, '“sundries”'], [/\bto (the )?(satisfaction|approval) of\b/, '“to the satisfaction of”'], [/\bapprox(imate(ly)?)?\b/, '“approximate”']];
  var DITTO = /^(ditto|do\.|do\b|- ?do|as above|as last)/, PROV = /\bprov(isional)?\.? ?sums?\b|\bp\.? ?c\.? sums?\b|\bprime cost\b/, RATEONLY = /rate only|\br\.?o\b/, SEE = /refer to|refer clause|as per (the )?(drawing|schedule|specification|detail)|to be stated|state (the )?(brand|product)/, PCT = /^\s*%|percent|per cent|attendance|profit/;

  function text(l) { return low((l.heading || '') + ' ' + (l.description || '')); }
  function numbers(s) { return (s.match(/\d+(\.\d+)?/g) || []).map(Number); }
  function add(F, k, l, msg, x) { (F[k] = F[k] || []).push(Object.assign({ id: l.id, item_id: l.item_id || l.item || '', page: l.page || '', description: l.description || '', unit: l.unit || '', qty: l.qty, rate: num(l.rate), msg: msg }, x || {})); }

  /* the groups in the order shown; ask = a question for the client */
  var GROUPS = [
    { k: 'nounit', ask: true, title: 'No unit', q: 'no unit is given. Please confirm the unit.' },
    { k: 'noqty', ask: true, title: 'No quantity', q: 'no quantity is given. Please confirm the quantity, or that a rate only is wanted.' },
    { k: 'unit', ask: true, title: 'Unit does not suit the work' },
    { k: 'spec', ask: true, title: 'Size, grade or thickness not stated' },
    { k: 'thin', ask: true, title: 'Description too short to price', q: 'the description does not say what the work is. Please describe the work.' },
    { k: 'vague', ask: true, title: 'Open-ended wording in a lump sum' },
    { k: 'dup', ask: true, title: 'Same line twice in one bill' },
    { k: 'same', title: 'Same work at different rates' },
    { k: 'size', title: 'Bigger size, lower rate' },
    { k: 'zero', title: 'Rate or amount of zero' },
    { k: 'prov', title: 'Provisional and PC sums' },
    { k: 'big', title: 'Lines that carry the tender' }
  ];

  function run(lines) {
    var F = {}, L = (lines || []).filter(function (l) { return l && (l.description || l.item_id); }), total = 0, by = {}, sizes = {}, prev = '';
    L.forEach(function (l) { var r = num(l.rate); if (r != null) total += num(l.amount) != null ? num(l.amount) : (num(l.qty) == null ? 1 : num(l.qty)) * r; });
    L.forEach(function (l) {
      var d = low(l.description), t = text(l), u = unit(l.unit), q = num(l.qty), r = num(l.rate), am = num(l.amount) != null ? num(l.amount) : r == null ? null : (q == null ? 1 : q) * r, ditto = DITTO.test(d), prov = PROV.test(d), own = ditto ? prev + ' ' + d : t;
      if (!ditto) prev = t;
      if (prov) { add(F, 'prov', l, am ? '' : 'no amount yet', { amount: am }); }
      else {
        if (!u && !RATEONLY.test(d) && !PCT.test(d)) add(F, 'nounit', l, '');
        if ((q == null || q === 0) && u !== 'ls' && u !== '%' && !RATEONLY.test(t + ' ' + low(l.remarks)) && !PCT.test(d)) add(F, 'noqty', l, q === 0 ? 'quantity is 0' : '');
        var words = d.replace(/[^a-z]+/g, ' ').trim().split(' ').filter(function (w) { return w.length > 2; });
        if (!ditto && words.length < 2 && !numbers(d).length && !low(l.heading)) add(F, 'thin', l, '');
        if (u && u !== 'ls') {
          for (var i = 0; i < FIT.length; i++) { var f = FIT[i]; if (f[1].test(d) && !f[2].test(d) && f[3].indexOf(u) < 0) { add(F, 'unit', l, f[0] + ' in ' + l.unit, { q: 'the unit is ' + l.unit + ' for ' + f[0] + '. Please confirm the unit and the quantity.' }); break; } }
          var miss = [];
          NEED.forEach(function (n) { if (!SEE.test(d) && n[1].test(d) && !n[2].test(d) && !n[3].test(own)) miss.push(n[4]); });
          if (miss.length) add(F, 'spec', l, miss.join(', ').replace(/^the /, '') + ' not in the line or its heading', { q: miss.join(' and ') + ' ' + (miss.length > 1 ? 'are' : 'is') + ' not stated. Please confirm.' });
        }
        var v = u === 'ls' ? VAGUE.filter(function (x) { return x[0].test(d); }).map(function (x) { return x[1]; }) : [];
        if (v.length) add(F, 'vague', l, v.join(', '), { q: 'the item is a lump sum with ' + v.join(' and ') + '. Please state what is included.' });
      }
      if (r === 0) add(F, 'zero', l, 'the rate is 0');
      if (!prov && u && u !== 'ls') {
        var k = low(own).replace(/[^a-z0-9.]+/g, ' ') + '|' + u; (by[k] = by[k] || []).push(l);
        if (r > 0) { var ns = numbers(own); if (ns.length && ns.length < 12) { var m = low(own).replace(/\d+(\.\d+)?/g, '#').replace(/[^a-z#]+/g, ' ') + '|' + u; (sizes[m] = sizes[m] || []).push({ l: l, n: ns, r: r }); } }
      }
      if (total > 0 && am != null && am / total >= 0.1 && L.length >= 10) add(F, 'big', l, Math.round(am / total * 100) + '% of the sum', { amount: am, share: am / total });
    });
    Object.keys(by).forEach(function (k) {
      var g = by[k]; if (g.length < 2) return;
      var R = g.map(function (l) { return num(l.rate); }).filter(function (x) { return x != null && x > 0; }), lo = Math.min.apply(null, R), hi = Math.max.apply(null, R);
      if (R.length > 1 && hi - lo > 0.005) g.forEach(function (l) { if (num(l.rate) > 0) add(F, 'same', l, 'B$' + lo.toFixed(2) + ' to B$' + hi.toFixed(2) + ' for the same work', { grp: k }); });
      var B = {}; g.forEach(function (l) { var b = (l.bill || '') + '|' + (num(l.qty) == null ? '' : num(l.qty)); (B[b] = B[b] || []).push(l); });
      Object.keys(B).forEach(function (b) { if (B[b].length > 1 && !/\|$/.test(b)) B[b].slice(1).forEach(function (l) { var a = B[b][0]; add(F, 'dup', l, 'same words, unit and quantity as ' + (a.item_id || a.item), { q: 'the item repeats ' + (a.item_id || a.item) + ' (same words, unit and quantity). Please confirm that both are wanted.' }); }); });
    });
    Object.keys(sizes).forEach(function (k) {
      var g = sizes[k]; if (g.length < 2) return;
      var n = g[0].n.length, pos = []; if (g.some(function (x) { return x.n.length !== n; })) return;
      for (var i = 0; i < n; i++) if (g.some(function (x) { return x.n[i] !== g[0].n[i]; })) pos.push(i);
      if (pos.length !== 1) return;   // more than one size changes: no order to check
      g.sort(function (a, b) { return a.n[pos[0]] - b.n[pos[0]]; });
      for (var j = 1; j < g.length; j++) if (g[j].n[pos[0]] > g[j - 1].n[pos[0]] && g[j].r < g[j - 1].r * 0.98)
        add(F, 'size', g[j].l, g[j].n[pos[0]] + ' at B$' + g[j].r.toFixed(2) + ', but ' + g[j - 1].n[pos[0]] + ' at B$' + g[j - 1].r.toFixed(2) + ' (' + (g[j - 1].l.item_id || g[j - 1].l.item) + ')');
    });
    if (F.big) F.big.sort(function (a, b) { return b.amount - a.amount; });
    var out = GROUPS.filter(function (x) { return F[x.k]; }).map(function (x) { return { k: x.k, title: x.title, ask: !!x.ask, q: x.q || '', rows: F[x.k] }; });
    return { groups: out, ask: out.reduce(function (n, x) { return n + (x.ask ? x.rows.length : 0); }, 0), look: out.reduce(function (n, x) { return n + (x.ask || x.k === 'big' || x.k === 'prov' ? 0 : x.rows.length); }, 0), lines: L.length, total: Math.round(total * 100) / 100 };
  }
  /* the questions as text, one per line, in BQ order: ready to paste in the tender clarifications */
  function questions(res) {
    var seen = {}, Q = [];
    res.groups.forEach(function (g) { if (g.ask) g.rows.forEach(function (r) { Q.push({ r: r, t: r.q || g.q }); }); });
    Q.forEach(function (x, i) { x.i = i; }); Q.sort(function (a, b) { return a.r.id - b.r.id || a.i - b.i; });
    return Q.filter(function (x) { var k = x.r.id + x.t; if (seen[k]) return false; seen[k] = 1; return true; }).map(function (x, i) { var d = String(x.r.description).replace(/\s+/g, ' ').trim(); return (i + 1) + '. ' + (x.r.page ? 'Page ' + x.r.page + ', ' : '') + 'item ' + x.r.item_id + ' (' + (d.length > 70 ? d.slice(0, 67) + '...' : d) + '): ' + x.t; }).join('\n');
  }
  var api = { run: run, questions: questions, unit: unit, GROUPS: GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BQCheck = api;
})(typeof window !== 'undefined' ? window : this);
