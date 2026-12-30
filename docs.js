/*
 * QS CRM v5.46.0 — Documents: the register of tender, project and company documents, each with its revisions and a link to the file (Drive).
 * View "docs" = all of them; "tab" = the Documents tab of a project. Reads crm_docs; writes crm_docsave / crm_docset. The files themselves stay in Drive.
 */
(function () {
  'use strict';
  var A, el, fixed = '', D = { no: '', kind: '', q: '', soon: false, void: false, d: null, all: null };
  function $(id) { return document.getElementById(id); }
  function e(s) { return A.esc(s); }
  function load() { return A.api('docs', { arza_no: fixed || D.no, void: D.void }).then(function (d) { D.d = d; }); }
  function place(no) { return no || 'Company'; }
  function open(root, app) { fixed = ''; if (window.QSDOC) { D.no = window.QSDOC; D.soon = true; D.kind = ''; D.q = window.QSDOCQ || ''; D.soon = !D.q; window.QSDOC = window.QSDOCQ = ''; } start(root, app); }
  function tab(root, app, x) { fixed = x.no; start(root, app); }
  function start(root, app) { A = app; el = root; load().then(draw).catch(function (x) { el.innerHTML = '<div class="note w">' + e(x.message) + '</div>'; }); }
  function again() { return load().then(function () { if (el.isConnected) draw(); }).catch(A.fail); }
  function exp(d) { if (!d.expires) return ''; var t = d.days < 0 ? 'ran out ' + -d.days + ' days ago' : d.days === 0 ? 'today' : d.days <= 60 ? 'in ' + d.days + ' days' : ''; return '<span class="nw' + (d.days <= 30 && d.status === 'Current' ? ' neg' : '') + '">' + e(A.fmtDate(d.expires)) + '</span>' + (t ? '<div class="sub2">' + t + '</div>' : ''); }
  function opt(v, t, on) { return '<option value="' + e(v) + '"' + (on ? ' selected' : '') + '>' + e(t) + '</option>'; }
  function rows() {
    var w = D.q.toLowerCase().split(/\s+/).filter(Boolean);
    return D.d.docs.filter(function (d) { return (!D.kind || d.kind === D.kind) && (!D.soon || (d.expires && d.days <= 60)) && w.every(function (x) { return (d.no + ' ' + d.title + ' ' + d.note + ' ' + d.kind + ' ' + place(d.arza_no)).toLowerCase().indexOf(x) >= 0; }); })
      .sort(function (a, b) { return D.soon ? a.days - b.days : 0; });
  }
  function canAdd() { return fixed ? D.d.places.some(function (p) { return p.arza_no === fixed && p.write; }) : D.d.can_company || D.d.places.some(function (p) { return p.write; }); }
  function draw() {
    var d = D.d, cur = d.docs.filter(function (x) { return x.status === 'Current'; }), K = {}; d.docs.forEach(function (x) { K[x.kind] = (K[x.kind] || 0) + 1; });
    el.innerHTML = (fixed ? '' : '<div class="bar"><div><h2>Documents</h2><div class="scope">One register for tender, project and company documents, each with its revisions. The files stay in Google Drive; this keeps the link, the revision and the date it runs out.</div></div></div>' +
        A.kpiRow([['Documents', cur.length, D.no === 'company' ? 'company' : D.no || 'all'], ['Expired', cur.filter(function (x) { return x.expires && x.days < 0; }).length, 'bonds, insurance, licences'], ['Runs out in 30 days', cur.filter(function (x) { return x.expires && x.days >= 0 && x.days <= 30; }).length, 'also in the bell']])) +
      '<div class="card"><div class="bar" style="margin-top:0"><input id="dcQ" type="search" placeholder="Search number, title, note" value="' + e(D.q) + '">' +
        (fixed ? '' : '<select id="dcNo" title="Belongs to" style="max-width:260px">' + opt('', 'All tenders and projects', !D.no) + (d.company ? opt('company', 'Company documents', D.no === 'company') : '') + d.places.map(function (p) { return opt(p.arza_no, p.arza_no + ' ' + p.title.slice(0, 40), p.arza_no === D.no); }).join('') + '</select>') +
        '<select id="dcK" title="Kind">' + opt('', 'All kinds', !D.kind) + d.kinds.filter(function (k) { return K[k] || k === D.kind; }).map(function (k) { return opt(k, k + ' (' + (K[k] || 0) + ')', k === D.kind); }).join('') + '</select>' +
        '<label class="chkrow"><input type="checkbox" id="dcS"' + (D.soon ? ' checked' : '') + '> With an expiry within 60 days</label><label class="chkrow"><input type="checkbox" id="dcV"' + (D.void ? ' checked' : '') + '> Show void</label>' +
        '<button class="btn" id="dcX">Excel</button>' + (canAdd() ? '<button class="btn pri" id="dcAdd">+ Document</button>' : '') + '</div><div id="dcT"></div></div>';
    $('dcQ').oninput = function () { D.q = this.value; table(); }; if ($('dcNo')) $('dcNo').onchange = function () { D.no = this.value; again(); };
    $('dcK').onchange = function () { D.kind = this.value; table(); }; $('dcS').onchange = function () { D.soon = this.checked; table(); }; $('dcV').onchange = function () { D.void = this.checked; again(); };
    $('dcX').onclick = excel; if ($('dcAdd')) $('dcAdd').onclick = function () { edit(null); };
    table();
  }
  function table() {
    var R = rows();
    $('dcT').innerHTML = '<div class="tbl"><table class="mini" id="dcTb"><thead><tr>' + (fixed ? '' : '<th>For</th>') + '<th>Kind</th><th>No.</th><th>Title</th><th>Rev</th><th>Date</th><th>Runs out</th><th>File</th></tr></thead><tbody>' +
      (R.length ? R.map(function (d) { var r = d.revs[0] || {}; return '<tr data-d="' + d.id + '" style="cursor:pointer"' + (d.status === 'Void' ? ' class="void"' : '') + '>' + (fixed ? '' : '<td class="nw">' + e(place(d.arza_no)) + '</td>') + '<td>' + e(d.kind) + '</td><td class="nw">' + e(d.no) + '</td><td class="dsc"><b>' + e(d.title) + '</b>' + (d.status === 'Void' ? ' <span class="sub2">void</span>' : '') + (d.note ? '<div class="sub2">' + e(d.note) + '</div>' : '') + '</td><td>' + e(r.rev || '') + (d.revs.length > 1 ? ' <span class="sub2">of ' + d.revs.length + '</span>' : '') + '</td><td class="nw">' + e(A.fmtDate(r.date) || '') + '</td><td>' + exp(d) + '</td><td>' + (r.url ? '<a href="' + e(A.safeUrl(r.url)) + '" target="_blank" rel="noopener">Open</a>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="8" class="sub2">' + (D.d.docs.length ? 'No document here.' : 'No document yet.' + (canAdd() ? ' Add the first one with + Document: the letter of award, the bond, the insurance, the drawings.' : '')) + '</td></tr>') + '</tbody></table></div>';
    $('dcTb').onclick = function (ev) { if (ev.target.closest('a')) return; var tr = ev.target.closest('tr[data-d]'); if (tr) show(+tr.dataset.d); };
  }
  function get(id) { return D.d.docs.filter(function (x) { return x.id === id; })[0]; }
  function show(id) {
    var d = get(id); if (!d) return; var w = d.can_write, del = D.d.admin || d.mine;
    A.modal((d.no ? d.no + ' — ' : '') + d.title, '<div class="scope">' + e(place(d.arza_no)) + ' · ' + e(d.kind) + (d.status === 'Void' ? ' · void' : '') + (d.money ? ' · shows amounts, hidden from Project engineers' : '') + ' · added by ' + e(d.by || '') + '</div>' + (d.expires ? '<p>Runs out ' + exp(d) + '</p>' : '') + (d.note ? '<p>' + e(d.note) + '</p>' : '') +
      '<div class="tbl"><table class="mini"><thead><tr><th>Rev</th><th>Date</th><th>What changed</th><th>Added</th><th>File</th>' + (del && w ? '<th></th>' : '') + '</tr></thead><tbody>' + d.revs.map(function (r, i) { return '<tr><td><b>' + e(r.rev || '-') + '</b>' + (i ? ' <span class="sub2">superseded</span>' : '') + '</td><td class="nw">' + e(A.fmtDate(r.date)) + '</td><td class="dsc">' + e(r.note) + '</td><td>' + e(r.by || '') + '<div class="sub2">' + e(r.at || '') + '</div></td><td><a href="' + e(A.safeUrl(r.url)) + '" target="_blank" rel="noopener">Open</a></td>' + (del && w ? '<td>' + (d.revs.length > 1 ? '<a href="#" data-rx="' + r.id + '">remove</a>' : '') + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>',
      '<button class="btn" id="dvX">Close</button>' + (w ? (del ? '<button class="btn" data-do="delete">Delete</button>' : '') + (d.status === 'Void' ? '<button class="btn" data-do="reopen">Open again</button>' : '<button class="btn" data-do="void">Mark void</button><button class="btn" id="dvE">Edit</button><button class="btn pri" id="dvR">+ Revision</button>') : ''));
    $('dvX').onclick = A.closeModal; if ($('dvE')) $('dvE').onclick = function () { edit(d); }; if ($('dvR')) $('dvR').onclick = function () { rev(d); };
    var act = function (p, msg) { return A.api('docSet', Object.assign({ id: d.id }, p)).then(function () { A.toast(msg); return again(); }).then(A.notif); };
    $('impFoot').onclick = function (ev) { var b = ev.target.closest('[data-do]'); if (!b) return; var k = b.dataset.do; if (k === 'delete' && !confirm('Delete this entry from the register? The file in Drive stays.')) return; act({ do: k }, k === 'delete' ? 'Deleted from the register' : k === 'void' ? 'Marked void' : 'Open again').then(A.closeModal).catch(A.fail); };
    $('impBody').onclick = function (ev) { var a = ev.target.closest('[data-rx]'); if (!a) return; ev.preventDefault(); if (confirm('Remove this revision from the register? The file in Drive stays.')) act({ do: 'delete', rev_id: +a.dataset.rx }, 'Revision removed').then(function () { show(d.id); }).catch(A.fail); };
  }
  function revFields(no) {
    return '<div class="f"><label for="drV">Revision</label><input id="drV" maxlength="20" placeholder="0, 1, A"></div><div class="f"><label for="drD">Date of this revision</label><input id="drD" type="date" value="' + A.today() + '"></div>' +
      '<div class="f full"><label for="drU">Link of the file</label><input id="drU" type="url" placeholder="https://drive.google.com/…"></div>' + (D.d.upload && no ? '<div class="f full"><label for="drF">or upload it to the Drive folder of ' + e(no) + '</label><input id="drF" type="file"></div>' : '');
  }
  /* a chosen file goes to the Drive folder of the tender first; its link is what is kept */
  function link(no) { var f = $('drF') && $('drF').files[0]; if (!f) return Promise.resolve($('drU').value.trim()); return A.fileData(f).then(function (x) { return A.driveUp(x, { arza_no: no }); }).then(function (r) { $('drU').value = r.url; $('drF').value = ''; return r.url; }); }
  function rev(d) {
    A.modal('New revision — ' + (d.no || d.title), '<div class="form">' + revFields(d.arza_no) + '<div class="f full"><label for="drN">What changed</label><input id="drN" maxlength="300"></div></div>', '<button class="btn" id="drX">Cancel</button><button class="btn pri" id="drGo">Save</button>');
    $('drX').onclick = function () { show(d.id); };
    $('drGo').onclick = function () { var b = this; A.busy(b, true); link(d.arza_no).then(function (u) { return A.api('docSave', { id: d.id, rev: { rev: $('drV').value, date: $('drD').value, url: u, note: $('drN').value } }); }).then(function () { A.toast('Revision saved'); return again(); }).then(function () { show(d.id); }).catch(function (x) { A.busy(b, false); A.fail(x); }); };
  }
  function edit(d) {
    var P = D.d.places.filter(function (p) { return p.write; }), no = d ? d.arza_no || '' : fixed || (D.no === 'company' ? '' : D.no), M = A.can('project', 'money') || A.can('tender', 'write');
    var form = function () {
      A.modal(d ? 'Edit document' : 'New document', '<div class="form">' + (d || fixed ? '' : '<div class="f full"><label for="deP">Belongs to</label><select id="deP">' + (D.d.can_company ? opt('', 'Company (registration, licences, insurance)', no === '') : '') + P.map(function (p) { return opt(p.arza_no, p.arza_no + ' ' + p.title, p.arza_no === no); }).join('') + '</select></div>') +
        '<div class="f"><label for="deK">Kind</label><select id="deK">' + D.d.kinds.map(function (k) { return opt(k, k, d ? d.kind === k : k === (D.kind || (no ? 'Drawing' : 'Licence / registration'))); }).join('') + '</select></div><div class="f"><label for="deN">Number</label><input id="deN" maxlength="80" value="' + e(d ? d.no : '') + '" placeholder="A-101, ref. of the letter"></div>' +
        '<div class="f full"><label for="deT">Title</label><input id="deT" maxlength="200" value="' + e(d ? d.title : '') + '"></div><div class="f"><label for="deE">Runs out on <span class="hint">bond, insurance, licence</span></label><input id="deE" type="date" value="' + e(d && d.expires || '') + '"></div>' +
        (M ? '<div class="f"><label class="chkrow"><input type="checkbox" id="deM" style="width:auto"' + (d && d.money ? ' checked' : '') + '> Shows amounts <span class="hint">hidden from Project engineers</span></label></div>' : '') + '<div class="f full"><label for="deO">Note</label><input id="deO" maxlength="500" value="' + e(d ? d.note : '') + '"></div>' + (d ? '' : revFields(no)) + '</div>',
        '<button class="btn" id="deX">Cancel</button><button class="btn pri" id="deGo">Save</button>');
      $('deX').onclick = function () { if (d) show(d.id); else A.closeModal(); };
      if ($('deP')) { if (!P.some(function (p) { return p.arza_no === no; }) && !(no === '' && D.d.can_company)) no = $('deP').value; $('deP').onchange = function () { no = this.value; var lab = $('drF') && $('drF').closest('.f'); if (lab) lab.style.display = no ? '' : 'none'; if (lab && no) lab.querySelector('label').textContent = 'or upload it to the Drive folder of ' + no; else if (!lab && no && D.d.upload) form(); }; }
      $('deK').onchange = function () { if ($('deM') && !d) $('deM').checked = /^(BQ|Quotation|Letter of award|Bond)/.test(this.value); };
      $('deGo').onclick = function () {
        var b = this, p = { id: d ? d.id : null, arza_no: no || null, kind: $('deK').value, no: $('deN').value, title: $('deT').value, expires: $('deE').value || null, money: $('deM') ? $('deM').checked : !!(d && d.money), note: $('deO').value }; if (d) delete p.arza_no;
        if (p.title.trim().length < 3) { A.toast('Give the document a title', true); return; } A.busy(b, true);
        (d ? Promise.resolve() : link(no).then(function (u) { p.rev = { rev: $('drV').value, date: $('drD').value, url: u }; })).then(function () { return A.api('docSave', p); }).then(function (x) { A.toast('Saved'); A.closeModal(); return again().then(function () { if (d) show(x.id); }); }).then(A.notif).catch(function (x) { A.busy(b, false); A.fail(x); });
      };
    };
    form();
  }
  function excel() {
    A.needXlsx().then(function () { var X = window.XLSX, a = [['For', 'Kind', 'No.', 'Title', 'Rev', 'Date', 'Runs out', 'Status', 'Note', 'Link', 'Revisions']]; rows().forEach(function (d) { var r = d.revs[0] || {}; a.push([place(d.arza_no), d.kind, d.no, d.title, r.rev, r.date, d.expires || '', d.status, d.note, r.url, d.revs.length]); });
      var ws = X.utils.aoa_to_sheet(a), wb = X.utils.book_new(); ws['!cols'] = [9, 20, 16, 50, 6, 11, 11, 9, 40, 50, 9].map(function (w) { return { wch: w }; }); X.utils.book_append_sheet(wb, ws, 'Documents'); X.writeFile(wb, 'Document register ' + (fixed || D.no || 'all') + ' ' + A.today() + '.xlsx'); }).catch(A.fail);
  }
  (window.QSMOD = window.QSMOD || {}).docs = { docs: open, tab: tab };
})();
