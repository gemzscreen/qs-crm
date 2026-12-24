/*
 * QS CRM v5.30.0 — OCCM method statement and programme: proposes the activities, durations and method text from the priced lines, schedules them with
 * Prog (src/prog.js), and builds the Excel. The time for completion is the higher of 30 calendar days or the estimated duration.
 * Nothing here carries a rate, a cost or a margin: the output goes to the client. Pure functions: browser (global OccmPlan) and Node (module.exports).
 */
(function (root) {
  'use strict';
  var MIN_DAYS = 30, HOURS = 8;
  function str(v) { return v == null ? '' : String(v).trim(); }
  function num(v) { if (v === '' || v == null) return null; var n = Number(String(v).replace(/,/g, '')); return isNaN(n) ? null : n; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function trimN(x) { return String(r2(x)); }
  function unitOf(u) {
    var s = str(u).toLowerCase().replace(/²/g, '2').replace(/³/g, '3').replace(/[\s.]/g, '');
    if (/^(m2|sqm|sm|m\^2)$/.test(s)) return 'm2'; if (/^(m3|cum|m\^3)$/.test(s)) return 'm3'; if (/^(m|lm|linm|rm|mrun)$/.test(s)) return 'm';
    if (/^(no|nos|each|ea|pc|pcs|set|sets|unit|units|pair|pairs|point|points)$/.test(s)) return 'nos';
    if (/^(hr|hrs|hour|hours|manhour|man-hour|mh)$/.test(s)) return 'hr'; if (/^(day|days|manday|man-day|mandays|man-days|md)$/.test(s)) return 'day'; return s;
  }
  /* trades in the order the work is normally done on site. out: [words in the item, unit, ASOR output key] - the output itself is read from ASOR */
  var TRADES = [
    { k: 'strip', name: 'Removal and clearing away', out: [[/tile|terrazzo/, 'm2', 'TILEHACK_OUT'], [/ceiling/, 'm2', 'CEIL_REM_OUT'], [/\broof/, 'm2', 'ROOF_REM_OUT'], [/wall|brick|partition/, 'm2', 'WALL_DEMO'], [/door/, 'nos', 'DR_REMOVE_OUT'], [/mirror/, 'nos', 'MIR_REM_OUT'],
        [/tap|valve|sanitary|basin|w\.?c/, 'nos', 'WC_REM_OUT'], [/grille/, 'nos', 'GR_REM_OUT'], [/pipe/, 'm', 'PIPE_REM_OUT'], [/rail/, 'm', 'RAIL_REM_OUT']],
      steps: ['Close off the work area and protect the finishes that stay', 'Cut off and make safe the services in the area before anything is removed', 'Take out the marked items by hand or with light tools, from the top down', 'Bag the debris and carry it out by the agreed route the same day'] },
    { k: 'ext', name: 'Drainage and external works', re: /drain|manhole|gully|kerb|apron|paving|pavement|fenc|excavat|backfill|hardcore|hardstanding|turf|road|septic/, ext: 1, out: [[/fenc/, 'm', 'FENCE_OUT']],
      steps: ['Mark out the work and check for buried services before digging', 'Excavate, place and compact the base to the levels agreed on site', 'Build or lay the new work to line and fall, then backfill and reinstate', 'Test the flow of drains with water'] },
    { k: 'conc', name: 'Concrete and structural repairs', re: /concrete|spall|reinforce|rebar|formwork|lintel|grout|epoxy|structural/, out: [],
      steps: ['Mark the defective concrete with the Officer in Charge', 'Hack back to sound concrete, clean the bars and treat them against rust', 'Fix formwork and reinforcement where needed, and have them checked before casting', 'Place the concrete or repair mortar, then cure it as the product data sheet says'] },
    { k: 'brick', name: 'Brickwork and blockwork', re: /brick|block ?work|blockwall|hollow block|partition/, out: [[/brick|block/, 'm2', 'BRICK_OUT']],
      steps: ['Set out the wall and tie it to the existing work', 'Lay to line and level, with the bed reinforcement at the specified courses', 'Fill and point the joints, and keep the new work damp while it cures'] },
    { k: 'roof', name: 'Roofing and gutters', re: /\broof|gutter|flashing|fascia|soffit|purlin|downpipe|rain ?water/, ext: 1, out: [[/\broof/, 'm2', 'ROOF_SHEET_OUT']],
      steps: ['Put up safe access and edge protection, and stop when it rains or the wind is strong', 'Open only the area that can be closed again the same day', 'Fix the new sheets, flashings and gutters with the laps and fixings the maker requires', 'Test for leaks with water before the access comes down'] },
    { k: 'wp', name: 'Waterproofing', re: /waterproof|damp|membrane|sealant|leak/, out: [[/waterproof|membrane/, 'm2', 'WP_OUT']],
      steps: ['Clean and dry the surface and repair the cracks', 'Prime and apply the coats at the rate on the product data sheet, turned up at the walls', 'Hold a 24 hour ponding test before any finish covers it'] },
    { k: 'plumb', name: 'Plumbing and pipework', re: /pipe|plumb|valve|water tank|pump|water meter|water heater/, out: [[/100 ?mm.*upvc|upvc.*100 ?mm/, 'm', 'UPVC100_OUT'], [/valve/, 'nos', 'VALVE_FIX_OUT']],
      steps: ['Agree the water shut-down with the building user and keep it short', 'Fix the pipes with the clips and falls required', 'Pressure test the water pipes and flow test the waste pipes before they are covered'] },
    { k: 'elec', name: 'Electrical works', re: /electric|wiring|cable|socket|switch|light|lamp|\bled\b|distribution board|\bmcb\b|\bfan\b|conduit|trunking/, out: [[/ceiling fan/, 'nos', 'CFAN_OUT'], [/exhaust fan/, 'nos', 'EXF_OUT'], [/wall fan/, 'nos', 'WFAN_OUT'], [/socket/, 'nos', 'SOCK_OUT'], [/light|lamp|led/, 'nos', 'LUM_OUT']],
      steps: ['Isolate, lock off and prove dead before work on any circuit', 'Install and connect the cables, points and fittings by competent electricians', 'Test each circuit, record the readings and label the circuits'] },
    { k: 'ac', name: 'Air-conditioning works', re: /air.?con|a\/c|\bac unit|split unit|refrigerant|condens|\bahu\b|\bfcu\b|chiller/, out: [],
      steps: ['Isolate the unit and recover the refrigerant with the right equipment', 'Fix the indoor and outdoor units, pipes, insulation and drain', 'Vacuum, charge and run the unit, then record the temperatures and current'] },
    { k: 'plas', name: 'Plastering and screeding', re: /plaster|render|screed|skim/, out: [[/screed/, 'm2', 'SCREED_OUT'], [/plaster|render/, 'm2', 'PLAS_OUT']],
      steps: ['Clean and wet the background, and apply a bonding coat where needed', 'Apply to the thickness and falls required and check with a straight edge', 'Cure and leave to dry before the finishes'] },
    { k: 'ceil', name: 'Ceiling works', re: /ceiling|gypsum|cornice/, out: [[/cement/, 'm2', 'CBCEIL_FIX_OUT'], [/ceiling|gypsum/, 'm2', 'CEIL_FIX_OUT']],
      steps: ['Set the level and fix the hangers and framing', 'Have the services above the ceiling checked before it is closed', 'Fix the boards or tiles and finish the joints'] },
    { k: 'tile', name: 'Floor and wall tiling', re: /tile|tiling|terrazzo|vinyl|skirting|floor finish/, out: [[/wall/, 'm2', 'WTILE_OUT'], [/tile|tiling/, 'm2', 'TILE_OUT']],
      steps: ['Check the falls and set out so that cuts are at the edges', 'Bed the tiles solidly and keep the joints even', 'Grout, clean and keep people off until the adhesive has set'] },
    { k: 'san', name: 'Sanitary fittings', re: /sanitary|\bw\.?c\.?\b|water closet|urinal|basin|sink|\btap\b|cistern|shower|bidet|squat|grab bar|mirror/, out: [[/w\.?c|closet|squat|pan/, 'nos', 'WC_FIX_OUT'], [/basin/, 'nos', 'WB_FIX_OUT'], [/shower/, 'nos', 'SHW_FIX_OUT'], [/tap/, 'nos', 'TAP_FIX_OUT'], [/mirror/, 'nos', 'MIR_FIX_OUT']],
      steps: ['Fix the fittings level and secure, and connect them to the water and waste', 'Seal around the fittings', 'Run each fitting and check for leaks'] },
    { k: 'joinery', name: 'Doors, windows and joinery', re: /door|window|lockset|hinge|ironmongery|louvre|glass|glazing|cabinet|cupboard|joinery|timber|plywood|wardrobe|counter/, out: [[/double/, 'nos', 'DDR_FIX_OUT'], [/door/, 'nos', 'DR_FIX_OUT'], [/window/, 'm2', 'ALW_FIX_OUT'], [/lockset/, 'nos', 'LOCK_FIX_OUT']],
      steps: ['Measure each opening on site before anything is made', 'Fix the frames plumb and secure, then hang the leaves', 'Fit the ironmongery and check that everything opens, closes and locks'] },
    { k: 'metal', name: 'Metalwork', re: /rail|grille|metal|steel|weld|grating|ladder|gate/, out: [[/rail/, 'm', 'RAIL_FIX_OUT'], [/grating/, 'm', 'GRATE_OUT']],
      steps: ['Measure on site and make in the workshop as far as possible', 'Fix with the anchors required, and grind and treat the site welds', 'Check that it is firm before it is painted or used'] },
    { k: 'paint', name: 'Painting', re: /paint|primer|undercoat|emulsion|gloss|varnish|coat/, out: [[/external|exterior/, 'm2', 'EXT_PAINT_OUT'], [/gloss|timber|metal|wood/, 'm2', 'GLOSS_OUT'], [/paint|emulsion|coat/, 'm2', 'INT_PAINT_OUT']],
      steps: ['Cover the floors, furniture and fittings', 'Scrape, fill and sand, then prime the bare surfaces', 'Apply the finishing coats and let each coat dry as the maker states'] },
    { k: 'other', name: 'Other works', out: [], steps: ['Carry out the works as described in the bill and as agreed on site with the Officer in Charge'] }
  ];
  var STRIP = /\b(remov\w*|demolish\w*|demolition|hack\w*|dismantl\w*|strip\w*|tak(e|ing) (down|out|off|up)|break(ing)? (up|out|down)|clear(ing)? away)\b/, NEW = /\b(replac\w*|new|supply|provide|install\w*|fix\w*|reinstat\w*|refix\w*|renew\w*|make good|making good)\b/;
  function tradeOf(desc) {
    var s = str(desc).toLowerCase(), i;
    if (STRIP.test(s) && !NEW.test(s)) return TRADES[0];
    /* the finish names the trade, not the place it goes on: "paint to ceiling", "floor tiles on concrete" */
    var by = function (k) { return TRADES.filter(function (t) { return t.k === k; })[0]; };
    if (/\bpaint|emulsion|undercoat|varnish/.test(s) && !/waterproof/.test(s)) return by('paint'); if (/waterproof/.test(s)) return by('wp');
    if (/\btil(e|es|ing)\b/.test(s) && !/\broof|ceiling/.test(s)) return by('tile');
    for (i = 0; i < TRADES.length; i++) if (TRADES[i].re && TRADES[i].re.test(s)) return TRADES[i];
    return STRIP.test(s) ? TRADES[0] : TRADES[TRADES.length - 1];
  }
  function refOf(l) { return str(l.no) || str(l.item_ref) || str(l.description).slice(0, 24); }
  function hoursOf(q, u) { var x = unitOf(u); return x === 'hr' ? q : x === 'day' ? q * HOURS : null; }

  /* team-days of one priced line: hours in its labour build-up, an ASOR output, or null (the days are then for the QS to set) */
  function workOf(l, outputs) {
    var q = num(l.qty) || 0, d = str(l.description).toLowerCase(), T = tradeOf(d), by = {}, k;
    (l.build || []).forEach(function (b) { var h = hoursOf(num(b.qty) || 0, b.unit); if (h) { k = str(b.ref) || str(b.desc); by[k] = (by[k] || 0) + h; } });
    var mx = 0; for (k in by) mx = Math.max(mx, by[k]);
    if (mx > 0 && q > 0) return { md: mx * q / HOURS, basis: trimN(mx) + ' h in the build-up x ' + trimN(q) + ' ' + str(l.unit) };
    var u = unitOf(l.unit);
    for (var i = 0; i < T.out.length; i++) { var o = T.out[i], v = num((outputs || {})[o[2]]);
      if (o[0].test(d) && o[1] === u && v > 0 && q > 0) return { md: q / v, basis: trimN(q) + ' ' + str(l.unit) + ' at ' + trimN(v) + ' a day' }; }
    return null;
  }

  /* the proposed activities from the priced lines. opt {outputs, lead (working days for materials), teams} */
  function propose(lines, opt) {
    opt = opt || {}; var G = {}, dw = {}, dwRefs = [], head = '';
    (lines || []).forEach(function (l) {
      if (l.kind === 'head') { head = str(l.description); return; } if (l.kind !== 'item') return;
      var h = l.basis === 'Daywork' ? hoursOf(num(l.qty) || 0, l.unit) : null;
      if (l.basis === 'Daywork') { dwRefs.push(refOf(l)); if (h) { var k = str(l.item_ref) || str(l.description); dw[k] = (dw[k] || 0) + h; } return; }
      var T = tradeOf(l.description); if (T.k === 'other' && head) { var T2 = tradeOf(head); if (T2.k !== 'other' && T2.k !== 'strip') T = T2; }
      var g = G[T.k] = G[T.k] || { T: T, md: 0, refs: [], basis: [], gap: [] }, w = workOf(l, opt.outputs);
      g.refs.push(refOf(l)); if (w) { g.md += w.md; g.basis.push(w.basis); } else g.gap.push(refOf(l));
    });
    var acts = [], n = 0, code = function () { n += 10; return 'A' + ('00' + n).slice(-3); }, nonSor = (lines || []).some(function (l) { return l.kind === 'item' && l.basis === 'Non-SOR'; });
    var add = function (a) { a.code = code(); a.teams = a.teams || 1; a.refs = a.refs || []; a.check = !!a.check; acts.push(a); return a.code; };
    var teams = Math.max(1, Math.round(num(opt.teams) || 1)), lead = num(opt.lead);
    var a1 = add({ k: 'start', name: 'Mobilise, joint measurement with the Officer in Charge and permits', dur: 1, after: '', basis: 'Allowance' });
    var a2 = add({ k: 'mat', name: 'Order and deliver the materials', dur: lead != null ? Math.max(0, Math.round(lead)) : nonSor ? 7 : 2, after: a1, basis: lead != null ? 'Lead time entered' : 'Allowance: confirm the lead time with the supplier', check: lead == null });
    var prev = a1, wet = 0, first = true;
    TRADES.forEach(function (T) { var g = G[T.k]; if (!g) return; var d = Math.max(1, Math.ceil(g.md / teams - 1e-9));
      var bs = g.basis.slice(0, 3).join('; ') + (g.basis.length > 3 ? '; and ' + (g.basis.length - 3) + ' more' : '');
      if (g.gap.length) bs = (bs ? bs + '. ' : '') + 'No output for ' + g.gap.slice(0, 6).join(', ') + (g.gap.length > 6 ? ' and ' + (g.gap.length - 6) + ' more' : '') + ': set the days';
      var af = prev; if (T.k !== 'strip' && first) { af = prev === a1 ? a2 : prev + '; ' + a2; first = false; }
      prev = add({ k: T.k, name: T.name, dur: d, teams: teams, after: af, refs: g.refs, basis: bs, check: g.gap.length > 0 }); if (T.ext) wet += d; });
    if (dwRefs.length) { var mx = 0; Object.keys(dw).forEach(function (k) { mx = Math.max(mx, dw[k]); });
      prev = add({ k: 'dw', name: 'Works paid on daywork', dur: Math.max(1, Math.ceil(mx / HOURS / teams - 1e-9)), teams: teams, after: prev, refs: dwRefs, basis: mx ? trimN(mx) + ' h, the longest labour item' : 'No hours in the daywork items: set the days', check: !mx }); }
    if (wet) prev = add({ k: 'rain', name: 'Allowance for rain', dur: Math.max(1, Math.ceil(wet * 0.1)), after: prev, basis: '10% of the ' + wet + ' days of outside work' });
    if (first && prev !== a1) prev += '; ' + a2; if (prev === a1) prev = a2;
    var c1 = add({ k: 'clean', name: 'Final cleaning and clearing of the site', dur: 1, after: prev, basis: 'Allowance' });
    add({ k: 'hand', name: 'Joint inspection, corrections and handover', dur: 1, after: c1, basis: 'Allowance' });
    return acts;
  }

  /* 'A020; A030 SS+1' -> links; anything that cannot be read comes back in errors */
  function links(acts) {
    var L = [], E = []; acts.forEach(function (a) { str(a.after).split(/[;,\n]+/).forEach(function (t) { t = t.trim(); if (!t) return;
      var m = /^([A-Za-z0-9._-]+?)(?:\s+(FS|SS|FF|SF))?(?:\s*([+-]\s*\d+)\s*d?)?$/i.exec(t); if (!m) { E.push(a.code + ': "' + t + '" is not an activity code'); return; }
      L.push({ pred: m[1].toUpperCase(), succ: str(a.code).toUpperCase(), type: (m[2] || 'FS').toUpperCase(), lag: m[3] ? +m[3].replace(/\s/g, '') : 0 }); }); });
    return { links: L, errors: E };
  }
  function parse(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)); }
  function gap(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function plus(iso, n) { return new Date(parse(iso) + n * 86400000).toISOString().slice(0, 10); }

  /* schedule: {acts with from/to (calendar day numbers), est (calendar days), timeline = higher of 30 and est, errors} */
  function run(acts, start, weekend, holidays, P) {
    var K = links(acts), cal = P.calendar(weekend, holidays), day0 = cal.wdDate(start, 0);
    var S = P.schedule(acts.map(function (a) { return { code: str(a.code).toUpperCase(), name: a.name, type: 'Task', dur: num(a.dur) || 0 }; }), K.links, day0, cal), errs = K.errors.concat(S.errors), by = {};
    S.acts.forEach(function (s) { by[s.code] = s; });
    var out = acts.map(function (a) { var s = by[str(a.code).toUpperCase()]; if (!s) return Object.assign({}, a);
      return Object.assign({}, a, { start: s.start, finish: s.finish, from: gap(day0, s.start) + 1, to: gap(day0, s.finish) + 1, critical: s.critical, float: s.tf }); });
    var est = errs.length ? null : out.reduce(function (m, a) { return Math.max(m, a.to || 0); }, 0);
    return { acts: out, est: est, timeline: est == null ? null : Math.max(MIN_DAYS, est), start: day0, finish: est == null ? null : plus(day0, est - 1), errors: errs, wd: S.finish_wd };
  }
  /* priced items that no activity covers, and activity items that are not in the pricing any more */
  function covers(lines, acts) {
    var have = {}, want = {}; acts.forEach(function (a) { (a.refs || []).forEach(function (r) { have[r] = 1; }); });
    (lines || []).forEach(function (l) { if (l.kind === 'item') want[refOf(l)] = 1; });
    return { missing: Object.keys(want).filter(function (r) { return !have[r]; }), gone: Object.keys(have).filter(function (r) { return !want[r]; }) };
  }

  var RISKS = { strip: ['Falling debris and dust', 'Barriers and signs, helmets, goggles and dust masks, wetting down'], ext: ['Open trenches, buried services', 'Check for services, barricade and cover the trench after work'], conc: ['Dust, noise and falling concrete', 'Props where needed, masks, goggles and ear protection'],
    roof: ['Falls from height', 'Harness and edge protection, no work in rain or strong wind'], elec: ['Electric shock', 'Isolate, lock off, tag and prove dead; competent electricians only'], ac: ['Electric shock, refrigerant and heavy units', 'Isolate, recover the refrigerant, lift with enough men or a lifting aid'],
    metal: ['Fire and burns from welding and grinding', 'Hot work permit, fire extinguisher at hand, fire watch after work'], paint: ['Fumes', 'Keep the area open to air, masks, no smoking'], wp: ['Fumes and skin contact', 'Gloves, masks, follow the safety data sheet'], ceil: ['Falls from ladders and platforms', 'Checked platforms on firm ground, helmets'],
    brick: ['Falling blocks', 'Safe working platform and limited stacking height'], tile: ['Dust and cuts from cutting tiles', 'Wet cutting, goggles and gloves'], plas: ['Skin burns from cement', 'Gloves and washing water on site'], joinery: ['Cuts and heavy lifting', 'Gloves, two men on heavy items'], plumb: ['Flooding and slips', 'Shut-off valve known to the team, floor kept dry'], san: ['Cuts and hygiene', 'Gloves, washing, disinfecting'] };

  /* the method statement as editable sections, written from the activities */
  function method(o, acts, res) {
    var ks = acts.map(function (a) { return a.k; }), T = TRADES.filter(function (t) { return ks.indexOf(t.k) >= 0; }), n = 0;
    var L = function (a) { return a.map(function (x) { return '- ' + x; }).join('\n'); }, place = str(o.building) || 'the building', teams = acts.reduce(function (m, a) { return Math.max(m, num(a.teams) || 1); }, 1);
    var seq = acts.filter(function (a) { return a.k !== 'rain'; }).map(function (a) { var t = TRADES.filter(function (x) { return x.k === a.k; })[0], own = a.k === 'start' ? ['Meet the Officer in Charge and the building user, and agree the working hours, access and storage', 'Measure the works together and record any difference from the proposal'] : a.k === 'mat' ? ['Submit samples or product data for approval where the Officer in Charge asks for them', 'Order after approval and check the delivery against the proposal'] :
        a.k === 'dw' ? ['Record the men, hours and materials each day', 'Have the daywork sheet signed by the Officer in Charge the same day'] : a.k === 'clean' ? ['Remove the leftover materials, tools and protection', 'Clean the area and the route used'] : a.k === 'hand' ? ['Inspect with the Officer in Charge and list the defects', 'Correct the defects and hand over with the photos and test records'] : t ? t.steps : [];
      n++; return n + '. ' + a.name + (a.refs && a.refs.length ? ' (items ' + a.refs.join(', ') + ')' : '') + (own.length ? '\n' + L(own) : ''); });
    var tests = []; if (ks.indexOf('wp') >= 0) tests.push('Ponding test before the waterproofing is covered'); if (ks.indexOf('plumb') >= 0) tests.push('Pressure test of the water pipes before they are covered'); if (ks.indexOf('elec') >= 0) tests.push('Test of the circuits before they are switched on');
    if (ks.indexOf('conc') >= 0) tests.push('Check of the prepared concrete and bars before the repair'); if (ks.indexOf('ceil') >= 0) tests.push('Check of the services above the ceiling before it is closed'); if (ks.indexOf('ac') >= 0) tests.push('Running test of the air-conditioning');
    return [
      { key: 'scope', title: 'Scope and location', text: (str(o.scope) || 'The works in the cost proposal') + '\n\nLocation: ' + place + (str(o.location_detail) ? ', ' + str(o.location_detail) : '') + (str(o.complaint) ? '\n\nReason for the works: ' + str(o.complaint) : '') },
      { key: 'before', title: 'Before the works start', text: L(['The works start only after written approval of the proposal', 'Notice to the building user before the first day', 'Work passes and permits for the men, and the permits to work that the tasks need', 'Photos of the area before the works']) },
      { key: 'seq', title: 'Sequence and method', text: seq.join('\n\n') },
      { key: 'men', title: 'Manpower and equipment', text: L(['One supervisor in charge of the works', teams + (teams > 1 ? ' teams' : ' team') + ' at a time, each a tradesman with helpers' + (T.length ? ': ' + T.filter(function (t) { return t.k !== 'other'; }).map(function (t) { return t.name.toLowerCase(); }).join(', ') : ''), 'Hand and power tools in good order, with checked cables and guards'].concat(ks.indexOf('roof') >= 0 || ks.indexOf('ceil') >= 0 || ks.indexOf('paint') >= 0 ? ['Ladders, platforms or scaffolding checked before use'] : [])) },
      { key: 'mat', title: 'Materials', text: L(['As described in the items of the proposal, new and of the approved type', 'Stored in a dry, locked place agreed with the building user', 'Samples or product data given for approval when the Officer in Charge asks']) },
      { key: 'safe', title: 'Safety and health', text: L(['Works follow the Workplace Safety and Health Order, 2009', 'Safety talk before the work each day; helmets, safety shoes, vests and the equipment each task needs', 'First aid box and fire extinguisher at the work area', 'Accidents are reported to the Officer in Charge at once']) + (T.some(function (t) { return RISKS[t.k]; }) ? '\n\nMain risks and controls:\n' + L(T.filter(function (t) { return RISKS[t.k]; }).map(function (t) { return t.name + ': ' + RISKS[t.k][0].charAt(0).toLowerCase() + RISKS[t.k][0].slice(1) + '. ' + RISKS[t.k][1]; })) : '') },
      { key: 'users', title: 'Protection of the building users', text: L(['Work area closed off, with warning signs and a safe way past', 'Noisy and dusty work outside the hours agreed with the building user', 'Shut-downs of water or power agreed at least one day ahead', 'Furniture and equipment covered or moved, and put back after']) },
      { key: 'qual', title: 'Quality and inspections', text: L(['The Officer in Charge is told before any work is covered up'].concat(tests, ['Photos before, during and after each stage', 'Joint inspection at completion, with a list of defects and the date they are corrected'])) },
      { key: 'waste', title: 'Waste', text: L(['Debris cleared every day and not kept in the corridors', 'Taken to an approved disposal site']) },
      { key: 'time', title: 'Programme', text: timeText(res) }
    ];
  }
  function timeText(res) {
    if (!res || res.est == null) return 'As the programme attached.';
    return 'The time for completion is ' + res.timeline + ' calendar days from the start date. The works are planned to take ' + res.est + ' calendar days' + (res.timeline > res.est ? '; the rest is time in hand for approvals, access and weather.' : '.') + ' The programme is attached.';
  }

  /* ExcelJS workbook: Programme (bars), Method statement, and TASK / TASKPRED, the layout QS CRM and P6 read back */
  function toExcel(E, c) {
    var wb = new E.Workbook(), R = c.res, thin = { style: 'thin', color: { argb: 'FF9AA0B4' } }, box = { top: thin, left: thin, bottom: thin, right: thin }, fill = function (x) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: x } }; };
    var step = R.timeline > 120 ? 7 : 1, cols = Math.ceil(R.timeline / step), C0 = 7, ws = wb.addWorksheet('Programme', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    [8, 46, 16, 8, 12, 12].forEach(function (w, i) { ws.getColumn(i + 1).width = w; }); for (var i = 0; i < cols; i++) ws.getColumn(C0 + i).width = step > 1 ? 4 : 2.7;
    var put = function (r, k, v) { ws.getCell(r, 1).value = k; ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 3).value = v; };
    ws.getCell(1, 1).value = 'PROGRAMME OF WORKS'; ws.getCell(1, 1).font = { bold: true, size: 14 };
    put(2, 'Reference', c.ref + (c.rev ? ' rev ' + c.rev : '')); put(3, 'Location', str(c.o.building)); put(4, 'Scope of works', str(c.o.scope)); put(5, 'Time for completion', R.timeline + ' calendar days'); put(6, 'Planned working period', R.est + ' calendar days');
    var h = 8; ['Code', 'Activity', 'Items', 'Days', c.dates ? 'Start' : 'From day', c.dates ? 'Finish' : 'To day'].forEach(function (t, k) { var x = ws.getCell(h, k + 1); x.value = t; x.font = { bold: true }; x.fill = fill('FFEEF0FB'); x.border = box; });
    for (i = 0; i < cols; i++) { var y = ws.getCell(h, C0 + i); y.value = i * step + 1; y.font = { size: 7, bold: true }; y.alignment = { horizontal: 'center' }; y.fill = fill('FFEEF0FB'); y.border = box; }
    R.acts.forEach(function (a, j) { var r = h + 1 + j; [a.code, a.name, (a.refs || []).join(', '), num(a.dur) || 0, c.dates ? a.start : a.from, c.dates ? a.finish : a.to].forEach(function (v, k) { var x = ws.getCell(r, k + 1); x.value = v; x.border = box; x.alignment = { wrapText: k === 1 || k === 2, vertical: 'top' }; });
      for (i = 0; i < cols; i++) { var z = ws.getCell(r, C0 + i), d1 = i * step + 1, d2 = d1 + step - 1; z.border = box; if (a.dur > 0 && a.from <= d2 && a.to >= d1) z.fill = fill('FF3B5BDB'); } });
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: h }];
    var ms = wb.addWorksheet('Method statement', { pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }); ms.getColumn(1).width = 5; ms.getColumn(2).width = 95;
    ms.addRow(['METHOD STATEMENT']).font = { bold: true, size: 14 }; ms.addRow([c.ref + (c.rev ? ' rev ' + c.rev : '') + (str(c.o.building) ? ' - ' + str(c.o.building) : '')]); ms.addRow([]);
    (c.method || []).forEach(function (s, k) { var r = ms.addRow([k + 1, s.title]); r.font = { bold: true }; str(s.text).split('\n').forEach(function (t) { if (!t.trim()) return; var q = ms.addRow([null, t.trim()]); q.getCell(2).alignment = { wrapText: true, vertical: 'top' }; }); ms.addRow([]); });
    var tk = wb.addWorksheet('TASK'), tp = wb.addWorksheet('TASKPRED');
    tk.addRow(['task_code', 'wbs_id', 'task_name', 'task_type', 'target_drtn_hr_cnt']); tk.addRow(['Activity ID', 'WBS Code', 'Activity Name', 'Activity Type', 'Original Duration(d)']); R.acts.forEach(function (a) { tk.addRow([str(a.code).toUpperCase(), c.ref, a.name, 'Task Dependent', num(a.dur) || 0]); });
    tp.addRow(['pred_task_id', 'task_id', 'pred_type', 'lag_hr_cnt']); tp.addRow(['Predecessor', 'Successor', 'Relationship Type', 'Lag(d)']); links(R.acts).links.forEach(function (l) { tp.addRow([l.pred, l.succ, l.type, l.lag]); });
    [12, 16, 60, 18, 20].forEach(function (w, k) { tk.getColumn(k + 1).width = w; }); [14, 14, 18, 10].forEach(function (w, k) { tp.getColumn(k + 1).width = w; });
    return wb;
  }
  /* the ASOR outputs this module looks for */
  function keys() { var K = {}; TRADES.forEach(function (t) { t.out.forEach(function (o) { K[o[2]] = 1; }); }); return Object.keys(K); }

  var api = { MIN_DAYS: MIN_DAYS, TRADES: TRADES, unitOf: unitOf, tradeOf: tradeOf, refOf: refOf, workOf: workOf, propose: propose, links: links, run: run, covers: covers, method: method, timeText: timeText, toExcel: toExcel, keys: keys };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OccmPlan = api;
})(this);
