/*
 * QS CRM v5.54.0 — FM › OCCM: follow-up letter for the OCCMs that wait for the client: submitted without an answer, and completed without a CPC.
 * Made on this device from the list that is already open. It prints or saves; it never sends anything and changes no OCCM.
 */
(function () {
  'use strict';
  var A;
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s == null ? '' : s); }
  function kept(no) { try { return JSON.parse(localStorage.getItem('qscrm.occmfu.' + no) || '{}') || {}; } catch (x) { return {}; } }
  function groups(O, days) {
    var by = function (k) { return function (a, b) { return b[k] - a[k]; }; };
    return { wait: O.filter(function (o) { return o.status === 'Submitted' && o.waiting_days != null && o.waiting_days >= days; }).sort(by('waiting_days')), cpc: O.filter(function (o) { return o.status === 'Practical completion' && o.cpc_wait != null && o.cpc_wait >= days; }).sort(by('cpc_wait')) };
  }
  function sum(L) { return Math.round(L.reduce(function (s, o) { return s + (Number(o.value) || 0); }, 0) * 100) / 100; }
  function pl(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  /* x: {no, title, client, contract_no, occm, company, longDate} */
  function open(app, x) {
    A = app; var K = kept(x.no), off = {}, days = K.days == null ? 14 : K.days, c = x.company;
    A.modal('OCCM follow-up letter — ' + x.no, '<div class="form"><div class="f"><label for="ofR">Our ref</label><input id="ofR" value="' + e('ARZA/' + x.no + '/OCCM/' + A.today().replace(/-/g, '')) + '"></div><div class="f"><label for="ofD">Date</label><input id="ofD" type="date" value="' + A.today() + '"></div>' +
      '<div class="f full"><label for="ofT">To <span class="hint">one line each</span></label><textarea id="ofT" rows="3">' + e(K.to || x.client || '') + '</textarea></div><div class="f"><label for="ofA">Attention</label><input id="ofA" value="' + e(K.att || '') + '"></div><div class="f"><label for="ofN">Waiting at least (days)</label><input id="ofN" inputmode="numeric" value="' + days + '"></div>' +
      '<div class="f full"><label for="ofB">Opening paragraph</label><textarea id="ofB" rows="4"></textarea></div><div class="f full"><label><input type="checkbox" id="ofV" style="width:auto"' + (K.val === false ? '' : ' checked') + '> Show the value of each OCCM</label></div></div><div id="ofL"></div>',
      '<span class="msg">Print or save as PDF. Nothing is sent.</span><button class="btn" id="ofX">Cancel</button><button class="btn pri" id="ofGo">Print / save PDF</button>');
    var G, typed = false;
    function pick(L) { return L.filter(function (o) { return !off[o.id]; }); }
    function text() {
      var w = pick(G.wait), q = pick(G.cpc), t = [];
      if (w.length) t.push(pl(w.length, 'cost proposal') + ' submitted and awaiting your approval'); if (q.length) t.push(pl(q.length, 'completed work') + ' awaiting inspection and the certificate of practical completion');
      return 'We refer to the above contract and to our submissions listed below: ' + t.join(', and ') + '. We would be grateful for your decision or your comments, so that ' + [w.length && 'the works can start on time', q.length && 'the completed works can be closed and claimed'].filter(Boolean).join(' and ') + '.';
    }
    function list() {
      G = groups(x.occm, days); if (!typed) $('ofB').value = text();
      var t = function (h, L, k) { return L.length ? '<h3>' + h + ' <span class="n">' + pick(L).length + ' of ' + L.length + ' · B$ ' + A.money(sum(pick(L))) + '</span></h3><div class="tbl"><table class="mini"><tbody>' + L.map(function (o) { return '<tr><td><input type="checkbox" data-o="' + o.id + '"' + (off[o.id] ? '' : ' checked') + ' aria-label="' + e(o.ref_no) + '"></td><td class="no">' + e(o.ref_no) + '</td><td class="dsc">' + e(o.building || '') + '<div class="sub2">' + e(o.scope || '') + '</div></td><td class="r num">' + A.money(o.value) + '</td><td class="nw r">' + pl(o[k], 'day') + '</td></tr>'; }).join('') + '</tbody></table></div>' : ''; };
      $('ofL').innerHTML = t('Waiting for approval', G.wait, 'waiting_days') + t('Waiting for the CPC', G.cpc, 'cpc_wait') || '<div class="note">No OCCM waits that long.</div>'; $('ofGo').disabled = !(pick(G.wait).length + pick(G.cpc).length);
    }
    list(); $('ofB').oninput = function () { typed = true; };
    $('ofN').oninput = function () { var n = parseInt(this.value, 10); days = n >= 0 ? n : 0; list(); };
    $('ofL').onchange = function (ev) { var b = ev.target.closest('[data-o]'); if (!b) return; if (b.checked) delete off[b.dataset.o]; else off[b.dataset.o] = 1; list(); };
    $('ofX').onclick = A.closeModal;
    $('ofGo').onclick = function () {
      var V = $('ofV').checked, W = pick(G.wait), Q = pick(G.cpc), d = $('ofD').value || A.today(), n = 0, h = function (t) { n++; return '<h3>' + String.fromCharCode(64 + n) + '. ' + t + '</h3>'; };
      try { localStorage.setItem('qscrm.occmfu.' + x.no, JSON.stringify({ to: $('ofT').value, att: $('ofA').value, days: days, val: V })); } catch (y) { /* not kept */ }
      var tbl = function (L, head, when, k) { return '<table class="it"><thead><tr><th style="width:24px">No.</th><th style="width:92px">Our ref</th><th style="width:70px">Your ref</th><th>Building and works</th><th style="width:66px">' + head + '</th><th class="r" style="width:36px">Days</th>' + (V ? '<th class="r" style="width:74px">Value (B$)</th>' : '') + '</tr></thead><tbody>' +
        L.map(function (o, i) { return '<tr><td>' + (i + 1) + '</td><td>' + e(o.ref_no) + (o.rev ? ' rev' + e(o.rev) : '') + '</td><td>' + e(o.client_occm_no || '') + '</td><td><b>' + e(o.building || '') + '</b><br>' + e(o.scope || '') + '</td><td>' + e(A.fmtDate(o[when])) + '</td><td class="r">' + e(o[k]) + '</td>' + (V ? '<td class="r">' + A.money(o.value) + '</td>' : '') + '</tr>'; }).join('') +
        (V ? '<tr><td colspan="6" class="r"><b>Total</b></td><td class="r"><b>' + A.money(sum(L)) + '</b></td></tr>' : '') + '</tbody></table>'; };
      if (!A.printDoc('OCCM follow-up ' + x.no + ' ' + d, A.letterhead() + '<table class="meta"><tr><td class="k">Our ref</td><td>' + e($('ofR').value) + '</td><td class="k" style="width:60px">Date</td><td>' + e(x.longDate(d)) + '</td></tr></table>' +
        '<p style="margin:10px 0 4px">' + $('ofT').value.split(/\n/).map(function (z) { return e(z.trim()); }).filter(Boolean).join('<br>') + '</p>' + ($('ofA').value.trim() ? '<p><b>Attention:</b> ' + e($('ofA').value.trim()) + '</p>' : '') +
        '<p>Dear Sir / Madam,</p><p><b>FOLLOW-UP ON COST PROPOSALS (OCCM) — ' + e(String(x.title || '').toUpperCase()) + (x.contract_no ? ' (' + e(x.contract_no) + ')' : '') + '</b></p><p>' + e($('ofB').value.trim()).replace(/\n/g, '<br>') + '</p>' +
        (W.length ? h('Submitted, awaiting your approval') + tbl(W, 'Submitted', 'submitted_on', 'waiting_days') : '') + (Q.length ? h('Completed, awaiting inspection and CPC') + tbl(Q, 'Completed', 'pc_on', 'cpc_wait') : '') +
        '<p style="margin-top:12px">Please contact the undersigned for any clarification, or if a site visit would help.</p><p>Thank you.</p><p>Yours faithfully,<br>for and on behalf of ' + e(c.name) + '</p><br><br><p>' + e(c.sender_name || '') + [c.sender_designation, c.sender_phone, c.sender_email].filter(Boolean).map(function (z) { return '<br>' + e(z); }).join('') + '</p>' +
        '<div class="ft">OCCM follow-up ' + e(x.no) + ' · ' + e(c.name) + ' · QS CRM</div>', '.it{font-size:9.5px}h3{page-break-after:avoid}tr{page-break-inside:avoid}')) return;
      A.closeModal();
    };
  }
  (window.QSMOD = window.QSMOD || {}).occmfu = { open: open, groups: groups };
})();
