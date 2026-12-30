/* v5.47.0: BQ checks by rules (src/bqcheck.js). Made-up lines only. */
'use strict';
var C = require('../src/bqcheck.js'), n = 0, id = 0;
function ok(c, m) { if (!c) { console.error('FAIL: ' + m); process.exit(1); } n++; console.log('ok  ' + m); }
function L(d, u, q, r, x) { id++; return Object.assign({ id: id, item_id: 'B1.1.' + id, bill: 'B1', page: '1/1', heading: '', description: d, unit: u, qty: q, rate: r === undefined ? null : r }, x || {}); }
function g(lines, k) { var y = C.run(lines).groups.filter(function (z) { return z.k === k; })[0]; return y ? y.rows : []; }
ok(g([L('Vibrated reinforced concrete in beams', 'm3', 5)], 'spec').length === 1, 'concrete without a grade');
ok(g([L('In beams', 'm3', 5, 1, { heading: 'Vibrated reinforced concrete Grade 30' }), L('Concrete C25 in slabs', 'm3', 2), L('Paint to concrete surface, 2 coats', 'm2', 2)], 'spec').length === 0, 'the grade in the heading or the line is enough');
ok(g([L('Vibrated concrete in beams', 'm3', 5, 1, { heading: 'Reinforced concrete work Grade 30' })], 'spec').length === 0, 'the heading counts for the size too');
ok(/diameter/.test(g([L('Supply and lay uPVC pipe', 'm', 5)], 'spec')[0].q) && !g([L('100mm dia uPVC pipe', 'm', 5), L('Excavate trench for pipe', 'm', 5)], 'spec').length, 'pipe without a size; a trench for a pipe is no pipe');
ok(g([L('Homogeneous floor tiles', 'm2', 5), L('Homogeneous floor tiles 300 x 300 mm', 'm2', 5), L('Hack off existing tiles', 'm2', 5)], 'spec').length === 1, 'tiles without a size, not where they are removed');
ok(g([L('100mm dia uPVC pipe', 'm', 5), L('Ditto 150mm', 'm', 5), L('Ditto', 'm', 6)], 'spec').length === 0, 'ditto takes the size of the line above');
ok(g([L('Sawn formwork to beams', 'm3', 5), L('Sawn formwork to beams', 'm2', 5)], 'unit').length === 1, 'formwork in m3');
ok(g([L('Emulsion painting to walls, 2 coats', 'm3', 5)], 'unit').length === 1 && !g([L('Emulsion painting to walls, 2 coats', 'sq.m', 5)], 'unit').length, 'painting in m3; sq.m is m2');
ok(g([L('Hardwood skirting 100 x 25 mm', '', 5)], 'nounit').length === 1, 'no unit');
ok(g([L('Hardwood skirting 100 x 25 mm', 'm', null), L('Hardwood skirting 100 x 25 mm', 'm', 0), L('Hardwood skirting (rate only)', 'm', null), L('Site office', 'Item', null)], 'noqty').length === 2, 'no quantity; rate only and lump sums are fine');
ok(g([L('Allow for making good etc. as directed', 'Item', 1), L('Make good as directed', 'm2', 4)], 'vague').length === 1, 'open wording counts in a lump sum only');
ok(g([L('Works', 'Item', 1)], 'thin').length === 1, 'one word is no description');
ok(g([L('Metal door, 1000mm W x 2100mm H', 'Set', 1), L('Door painting works, please refer to clause no. 26', 'm2', 1), L('100mm dia pipe fixed to concrete', 'm', 1), L('Epoxy injection for concrete cracks', 'm', 1), L('Anti-corrosion coating on reinforcement bars', 'm', 1), L('Waterproofing reinforced with fibre glass mesh', 'm2', 1)], 'spec').length === 0, 'wording that is clear enough is left alone');
var S = [L('Skirting tiles 100 x 300 mm', 'm', 5, 10), L('Skirting tiles 100 x 300 mm', 'm', 8, 12, { bill: 'B2' }), L('Skirting tiles 100 x 300 mm', 'm', 5, 10)];
ok(g(S, 'same').length === 3 && g(S, 'dup').length === 1, 'the same work at two rates, and a line twice in a bill');
ok(!g([L('Skirting tiles 100 x 300 mm', 'm', 5, 10), L('Skirting tiles 100 x 300 mm', 'm', 8, 10, { bill: 'B2' })], 'same').length, 'one rate in two bills is right');
var P = [L('100mm dia uPVC pipe', 'm', 5, 20), L('150mm dia uPVC pipe', 'm', 5, 18), L('200mm dia uPVC pipe', 'm', 5, 40)];
ok(g(P, 'size').length === 1 && /150 at B\$18\.00, but 100 at B\$20\.00/.test(g(P, 'size')[0].msg), 'a bigger pipe at a lower rate');
ok(!g([L('Door 900 x 2100 mm', 'No', 5, 200), L('Door 800 x 2400 mm', 'No', 5, 180)], 'size').length, 'two sizes change: nothing said');
ok(g([L('Provisional sum for signage', 'Item', 1, 5000)], 'prov')[0].amount === 5000 && g([L('Door stopper', 'No', 5, 0)], 'zero').length === 1, 'provisional sums listed, zero rates caught');
var B = []; for (var i = 0; i < 12; i++) B.push(L('Door stopper type ' + i, 'No', 1, i === 3 ? 900 : 10)); ok(g(B, 'big').length === 1 && g(B, 'big')[0].share > 0.88, 'one line carries the tender');
var R = C.run([L('Vibrated reinforced concrete in beams', 'm3', 5), L('Hardwood skirting', '', 5)]), T = C.questions(R);
ok(R.ask === 2 && /^1\. Page 1\/1, item B1\.1\.\d+ \(Vibrated reinforced concrete in beams\): the concrete grade is not stated\. Please confirm\.\n2\. /.test(T), 'questions ready to paste');
ok(C.run([]).groups.length === 0 && C.run(null).lines === 0, 'an empty BQ');
var big = []; for (i = 0; i < 6000; i++) big.push(L('Supply and lay item type ' + (i % 900) + ' of ' + (i % 7) + 'mm board', 'm2', i % 50 + 1, 10 + i % 13)); var t0 = Date.now(); C.run(big); ok(Date.now() - t0 < 1500, '6,000 lines in ' + (Date.now() - t0) + ' ms');
console.log(n + ' checks passed');
