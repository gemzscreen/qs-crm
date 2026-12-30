/*
 * QS CRM v5.3.0 — Estimate page (estimate.html#T27). The client's blank BQ priced from the rate library:
 * load the blank BQ (B1..Bn bill sheets, read by BQRead), each line gets suggestions from the ARZA SOR build-ups, library resources,
 * past tender build-ups, past tendered rates and the MOE SSOR; QS picks a cost basis (or types a net cost) and the rate = cost x (1 + overhead)
 * x (1 + profit), or a selling rate (SOR / past BQ rate / typed). Class rule (v5.42.0, Gemz 29 Dec 2026): Conf. A / B = ASOR rate; Conf. C lower than
 * the client's SOR (MOE, MINDEF), or no ASOR rate = SOR + 10% to 20%. "Send to tendered BQ" writes the priced BQ and our tender sum into QS CRM. Frozen once the tender is Submitted or its BQ locked.
 * Same Supabase sign-in as QS CRM. All data through the crm_est* functions.
 */
/* global PageHead */
(function () {
  'use strict';
  var S = { sb: null, me: null, no: '', d: null, list: null, q: '', bill: '', view: '', pq: '', pane: 'lines' };
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
  function qtyf(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { maximumFractionDigits: 3 }) : esc(v); }
  function pctf(v) { if (v === null || v === undefined || v === '') return ''; return (Math.round(Number(v) * 10000) / 100) + '%'; }
  function fdate(d) { if (!d) return ''; var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return esc(d);
    return '<span class="nw">' + Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1] + '</span>'; }
  function toast(msg, bad) { if (bad && window.BugReport) BugReport.note(msg); var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 7000 : 3500); }
  function errMsg(e) { var m = (e && (e.message || e.error_description)) || String(e); return m.replace(/^AUTH: /, ''); }
  function words(s) { return String(s || '').toLowerCase().split(/\s+/).filter(Boolean); }
  function hit(text, w) { var t = String(text || '').toLowerCase(); return w.every(function (x) { return t.indexOf(x) >= 0; }); }
  function isSor(k) { return k === 'ssor' || k === 'csor'; }
  function sorRef(k, ref) { var a = String(ref || '').split('|'); return k === 'csor' ? a[0] + ' ' + a[1] + (a[2] ? ', ' + a.slice(2).join('|') : '') : 'MOE ' + ref; }   // v5.42.0
  function writer() { return !!(S.d && S.d.can_write && S.d.open); }
  var KIND = { bu: 'ARZA SOR build-up', res: 'Resource', past: 'Past build-up', net: 'Net cost typed', ssor: 'MOE SSOR', csor: 'MINDEF / JKR SOR', pastbq: 'Past tendered rate', rate: 'Rate typed' };

  /* ---------- sign-in (same session store as QS CRM) ---------- */
  function store() { var ls, ss; try { ls = window.localStorage; ss = window.sessionStorage; } catch (e) { return undefined; }
    return { getItem: function (k) { return ls.getItem(k) || ss.getItem(k); }, setItem: function (k, v) { if (ss.getItem(k) && !ls.getItem(k)) ss.setItem(k, v); else ls.setItem(k, v); },
      removeItem: function (k) { ls.removeItem(k); ss.removeItem(k); } }; }
  function client() {
    if (S.sb) return S.sb;
    var c = window.QSCRM_CONFIG || {};
    if (!window.supabase || !c.supabaseUrl) throw new Error('The page did not load completely - check the internet connection and reload.');
    S.sb = window.supabase.createClient(c.supabaseUrl, c.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storage: store(), storageKey: 'qscrm.auth' } });
    return S.sb;
  }
  function rpc(fn, p) { return client().rpc(fn, { p: p || {} }).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function showLogin(msg) {
    $('app').hidden = true; $('login').hidden = false; PageHead.me(null);
    $('lgMsg').textContent = msg || ''; $('lgMsg').className = 'note' + (msg ? ' bad' : '');
  }
  function signIn(ev) {
    ev.preventDefault();
    var b = $('lgBtn'); b.disabled = true; $('lgMsg').textContent = 'Signing in…'; $('lgMsg').className = 'note';
    client().auth.signInWithPassword({ email: $('lgEmail').value.trim(), password: $('lgPass').value })
      .then(function (r) { if (r.error) throw r.error; $('lgPass').value = ''; return load(); })
      .catch(function (e) { showLogin(errMsg(e).replace('Invalid login credentials', 'Wrong email or password')); })
      .then(function () { b.disabled = false; });
  }
  function signOut() { client().auth.signOut().then(function () { S.me = null; S.d = null; showLogin(''); }); }
  function roleName(r) { return { admin: 'Admin', qs: 'QS', viewer: 'Management', pm: 'Project manager', proc: 'Procurement', prv: 'Pricing viewer' }[r] || r; }

  /* ---------- load ---------- */
  function load() {
    S.no = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim().toUpperCase();
    return rpc('crm_est', S.no ? { arza_no: S.no } : {}).then(function (d) {
      S.me = d.me; $('login').hidden = true; $('app').hidden = false;
      PageHead.me(S.me);   // v5.4.0: "Welcome, <display name>" + role, page links
      if (S.no) { S.d = d; S.list = null; document.title = 'Estimate ' + d.tender.arza_no + ' — ARZA'; drawEst(); }
      else { S.d = null; S.list = d.tenders || []; document.title = 'ARZA Estimate'; drawPick(); }
    }).catch(function (e) {
      var m = errMsg(e);
      if (/Not signed in|JWT|session/i.test(m)) return showLogin('');
      if (S.no && /not found/i.test(m)) { toast(m, true); location.hash = ''; return; }
      showLogin(m);
    });
  }
  function reload() { return rpc('crm_est', { arza_no: S.d.tender.arza_no }).then(function (d) { S.d = d; drawEst(); }); }

  /* ---------- tender picker ---------- */
  function drawPick() {
    var w = words(S.pq), rows = S.list.filter(function (t) { return !w.length || hit(t.arza_no + ' ' + t.title + ' ' + t.client + ' ' + t.status, w); });
    $('main').innerHTML = '<div class="card"><h2>Estimate a tender</h2><p class="s">Pick the tender, load the client’s blank BQ (Excel, bill sheets B1, B2 …) and price each line from the rate library. ' +
      'Open tenders are listed (Prospect, Pricing, Pending) and any tender that already has an estimate.</p>' +
      '<div class="bar"><input id="pQ" type="search" placeholder="Search T number, title, client…" value="' + esc(S.pq) + '"></div>' +
      '<div class="tbl"><table data-c="k=Tender;t=Title;v=Estimate;m=Client|Status|Closing:"><thead><tr><th>Tender</th><th>Title</th><th>Client</th><th>Status</th><th>Closing</th><th>Estimate</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (t) {
        return '<tr class="click" data-no="' + esc(t.arza_no) + '"><td data-l="Tender"><b>' + esc(t.arza_no) + '</b></td><td data-l="Title">' + esc(t.title) + '</td><td data-l="Client">' + esc(t.client) +
          '</td><td data-l="Status">' + esc(t.status) + '</td><td data-l="Closing">' + fdate(t.closing_date) + '</td><td data-l="Estimate">' + (t.est ? '<span class="b ok">started</span>' : '<span class="s">—</span>') + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="s">No tender found.</td></tr>') + '</tbody></table></div></div>';
    $('pQ').oninput = function () { S.pq = this.value; var p = this.selectionStart; drawPick(); var e = $('pQ'); e.focus(); if (p != null) e.setSelectionRange(p, p); };
    document.querySelectorAll('tr[data-no]').forEach(function (r) { r.onclick = function () { location.hash = r.dataset.no; }; });
  }

  /* ---------- estimate ---------- */
  function lines() { return (S.d && S.d.lines) || []; }
  function bills() { var o = []; lines().forEach(function (l) { if (o.indexOf(l.bill) < 0) o.push(l.bill); }); return o; }
  function shown() {
    var w = words(S.q);
    return lines().filter(function (l) {
      if (S.bill && l.bill !== S.bill) return false;
      if (S.view === 'unpriced' && l.rate !== null) return false;
      if (S.view === 'flag' && !(l.flags || []).length && !/below cost/.test(l.note || '')) return false;
      if (S.view === 'c' && l.conf !== 'C') return false;
      if (S.view === 'ssor' && !isSor(l.skind)) return false;
      return !w.length || hit(l.item_id + ' ' + l.heading + ' ' + l.description + ' ' + l.unit + ' ' + l.note + ' ' + (l.basis || '') + ' ' + l.cref + ' ' + l.sref, w);
    });
  }
  function confB(c) { return c ? '<span class="c c' + esc(c) + '" title="Confidence of the cost basis">' + esc(c) + '</span>' : ''; }
  function flagB(l) {
    var f = (l.flags || []).filter(function (x) { return x !== 'unpriced'; }).map(function (x) { return '<span class="b ' + (x === 'below cost' || x === 'no cost' || x === 'unit differs' || x === 'build-up error' ? 'red' : 'amb') + '">' + esc(x) + '</span>'; });
    if (/\[S?SOR [^\]]*below cost\]/.test(l.note || '')) f.push('<span class="b amb" title="' + esc(l.note) + '">SOR below cost</span>');
    return f.join(' ');
  }
  function pickedTxt(x) { return 'You picked this in ' + x.last + (Number(x.n) > 1 ? ' and ' + (x.n - 1) + ' other tender(s)' : '') + (Number(x.score) < 1 ? ', for a similar wording (' + Math.round(x.score * 100) + '%)' : ', for the same wording'); }
  function basisCell(l) {
    var h = '';
    if (l.ckind) h += '<div><span class="k">' + esc(KIND[l.ckind]) + '</span> ' + (l.cref && l.ckind !== 'past' ? '<b>' + esc(l.cref) + '</b> ' : '') + confB(l.conf) +
      (l.basis ? '<div class="s">' + esc(l.basis) + '</div>' : '') + '</div>';
    if (l.skind) h += '<div><span class="k">' + esc(KIND[l.skind]) + '</span> ' + (isSor(l.skind) ? '<b>' + esc(sorRef(l.skind, l.sref)) + '</b><div class="s">' + esc(l.src) + (l.swhy ? ' · ' + esc(l.swhy) : '') + (l.srule ? ' · by the class rule' : '') + '</div>' : '') + '</div>';
    if (!h) {
      var hs = l.hint || {}, best = ['bu', 'res', 'past'].map(function (k) { return hs[k] ? { k: k, h: hs[k] } : null; }).filter(Boolean)
        .sort(function (a, b) { return b.h.score - a.h.score; }).slice(0, 2);
      ['ssor', 'csor'].forEach(function (k) { if (hs[k]) best.push({ k: k, h: hs[k] }); });
      var lr = hs.learn;   // v5.18.0: what the QS picked before for this wording comes first
      if (lr) best = best.filter(function (x) { return !(x.k === lr.kind && String(x.h.ref) === String(lr.ref)); });
      h = (lr ? '<button type="button" class="hint learn" data-hk="' + esc(lr.kind) + '" data-hr="' + esc(lr.ref) + '" data-id="' + l.id + '" title="' + esc(pickedTxt(lr) + ': ' + lr.label) + '"><em>Picked before</em> ' +
        esc(lr.kind === 'past' ? '' : lr.ref) + ' B$' + money(lr.value) + ' <em>' + esc(lr.last) + '</em></button>' : '') + (best.length ? best.map(function (x) {
        return '<button type="button" class="hint" data-hk="' + x.k + '" data-hr="' + esc(x.h.ref) + '" data-id="' + l.id + '" title="Use this ' + esc(KIND[x.k]) + ' (match ' + Math.round(x.h.score * 100) + '%)">' +
          '<em>' + esc(x.k === 'bu' ? 'ASOR' : x.k === 'res' ? 'Res' : x.k === 'past' ? 'Past' : 'SOR rate') + '</em> ' + esc(x.k === 'past' ? '' : isSor(x.k) ? sorRef(x.k, x.h.ref) : x.h.ref) + ' B$' + money(x.h.value) + ' <em>' + Math.round(x.h.score * 100) + '%</em></button>';
      }).join('') : lr ? '' : '<span class="s">no match — click the line</span>');
    }
    return h;
  }
  function tile(v, l, c) { if (v === 0) c = ''; return '<div class="tile ' + (c || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; }
  function drawEst() {
    var d = S.d, t = d.tender, all = lines(), rows = shown(), w = writer();
    var below = all.filter(function (l) { return (l.flags || []).indexOf('below cost') >= 0 || /below cost\]/.test(l.note || ''); }).length;
    var costed = all.filter(function (l) { return l.margin != null; });   // margin only where both a cost and a rate are known
    var margin = costed.reduce(function (s, l) { return s + Number(l.margin); }, 0) - (Number(d.prelims_net) || 0), mAmt = costed.reduce(function (s, l) { return s + Number(l.amount); }, 0);
    var html = '<div class="card"><div class="hd"><h2>' + esc(t.arza_no) + ' · ' + esc(t.title) + '</h2><span class="s">' + esc(t.client) + (t.client_group ? ' (' + esc(t.client_group) + ')' : '') +
      ' · ' + esc(t.status || 'no status') + (t.closing_date ? ' · closes ' + fdate(t.closing_date) : '') + (t.locked === 'Y' ? ' · 🔒 BQ locked' : '') + '</span>' +
      '<button class="btn" id="toPick" type="button">Other tender</button></div>' +
      (!d.open ? '<div class="note w">This estimate is frozen: the tender is ' + esc(t.status) + (t.locked === 'Y' ? ' and its BQ is locked' : '') + '. Changes after submission go into a revision (R1, R2 …) in QS CRM.</div>' :
        !d.can_write ? '<div class="note">Read-only: the QS prices the estimate.</div>' : '') +
      (d.exists ? '<p class="s">Blank BQ ' + (d.file ? '<b>' + esc(d.file) + '</b> ' : '') + 'loaded ' + esc(d.loaded_at || '') + (d.loaded_by ? ' by ' + esc(d.loaded_by) : '') +
        (d.sent_at ? '. Sent to the tendered BQ ' + esc(d.sent_at) + (d.sent_by ? ' by ' + esc(d.sent_by) : '') + ' (our sum B$' + money(t.our_sum) + ').' : '. Not yet sent to the tendered BQ.') + '</p>' : '') +
      '</div>';
    if (!d.exists) {
      html += '<div class="card"><h3>Load the client’s blank BQ</h3><p class="s">Excel with bill sheets B1, B2 … (header row Page | Item | Description | Qty | Unit | Rate | Amount), or a single BQ / SOQ sheet. ' +
        'Each line is matched against the rate library and the MOE and MINDEF schedules of rates; nothing is priced until you choose.</p>' +
        (w ? '<button class="btn pri" id="bLoad" type="button">Load blank BQ…</button>' : '<p class="s">The QS loads it.</p>') + '</div>';
      $('main').innerHTML = html; wire(); return;
    }
    html += '<div class="tiles">' + tile(d.priced + ' / ' + all.length, 'lines priced', d.priced === all.length ? 'ok' : 'amb') + tile('B$' + money(d.total), 'estimate total' + (Number(d.total_plain) !== Number(d.total) ? ' (B$' + money(d.total_plain) + ' without the SOR uplift)' : ''), '') +
      tile('B$' + money(d.cost), 'net cost (priced lines + prelims)', '') + tile(pctf(d.ga) || '0%', d.prelims_mode === 'spread' ? 'prelims spread as GA% (B$' + money(d.prelims_net) + ')' : 'prelims priced in the bills (B$' + money(d.prelims_net) + ' net)', '') + tile('B$' + money(margin) + (mAmt ? ' <small>(' + pctf(margin / mAmt) + ')</small>' : ''), 'margin after prelims, on ' + costed.length + ' costed lines', margin < 0 ? 'red' : 'ok') +
      tile(below, 'below cost / SOR below cost', below ? 'red' : '') + tile(all.filter(function (l) { return isSor(l.skind); }).length, 'lines at SOR rate', '') + '</div>';
    html += '<div class="pcol" data-pcol="Mark-up and tools"><div class="card2"><div class="set">' +
      '<div><label for="sOh">Overhead %</label><input id="sOh" class="p" type="number" step="0.1" min="0" max="100" value="' + esc(d.oh == null ? '' : Math.round(d.oh * 10000) / 100) + '"' + (w ? '' : ' disabled') + '></div>' +
      '<div><label for="sPr">Profit %</label><input id="sPr" class="p" type="number" step="0.1" min="0" max="100" value="' + esc(d.pr == null ? '' : Math.round(d.pr * 10000) / 100) + '"' + (w ? '' : ' disabled') + '></div>' +
      (w ? '<button class="btn" id="bSet" type="button">Save mark-up</button>' : '') +
      '<span class="s" style="flex:1 1 220px">Rate = net cost × (1 + overhead) × (1 + profit). Library default ' + pctf(d.oh_lib) + ' + ' + pctf(d.pr_lib) + '; a line can have its own. The class rule adds ' + pctf(d.sor_up) + ' to a SOR rate' + (d.sor_why ? ' (' + esc(d.sor_why) + ')' : '') + ', nothing more on top.</span></div></div>';
    if (w) html += '<div class="acts" style="margin-bottom:12px"><button class="btn" id="bLoad" type="button">Reload blank BQ…</button>' +
      '<button class="btn" id="bHint" type="button" title="Match every line again with the library and the schedules of rates as they are now. Nothing is priced by it">Find suggestions</button>' +
      '<button class="btn" id="bAccLn" type="button" title="Unpriced lines with exactly the same wording and unit as a line you priced before take the same basis, at today\'s price">Accept earlier picks</button>' +
      '<button class="btn" id="bAccBu" type="button" title="Unpriced lines take their best ARZA SOR build-up when the match is 60% or more and the unit is the same">Accept build-up matches</button>' +
      '<button class="btn" id="bAccRes" type="button" title="Unpriced lines take their best library resource when the match is 60% or more and the unit is the same. Material prices have no labour, so they are only taken for lines that say supply only">Accept resource matches</button>' +
      '<button class="btn" id="bRule" type="button" title="Conf. A and B keep the ASOR rate. Conf. C below the SOR, or no ASOR rate = SOR + 10% to 20%. You see the result before anything is saved">Class rule…</button>' +
      '<span style="flex:1"></span><button class="btn" id="bChk" type="button" title="Lines and prices to look at before this estimate goes out">Check before sending</button><button class="btn" id="bXl" type="button" title="Our own file, with net cost, build-ups and checks. Not for the client">Priced BQ (Excel)</button><button class="btn" id="bCl" type="button" title="Rates and amounts only: in the client’s own Excel file, as a clean copy, or as a flat list for CostX">Client file…</button><button class="btn pri" id="bSend" type="button">Send to tendered BQ…</button></div>';
    if (!w) html += '<div class="acts" style="margin-bottom:12px"><button class="btn" id="bXl" type="button">Priced BQ (Excel)</button><button class="btn" id="bCl" type="button">Client file…</button></div>';
    html += '</div>';
    html += '<div class="seg" style="margin-bottom:10px">' + [['lines', 'BQ lines'], ['bills', 'Bills & mark-up'], ['prelims', 'Prelims']].map(function (o) {
      return '<button type="button" data-pane="' + o[0] + '"' + (S.pane === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>';
    if (S.pane === 'bills') { $('main').innerHTML = html + billsPane(); wire(); return; }
    if (S.pane === 'prelims') { $('main').innerHTML = html + prelimsPane(); wire(); return; }
    html += '<div class="bar"><input id="fQ" type="search" placeholder="Search item, description, basis…" value="' + esc(S.q) + '">' +
      '<select id="fB"><option value="">All bills</option>' + bills().map(function (b) { return '<option' + (b === S.bill ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>' +
      '<select id="fV">' + [['', 'All lines'], ['unpriced', 'Unpriced'], ['flag', 'Flagged'], ['c', 'Conf. C'], ['ssor', 'At SOR rate']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.view ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
    var body = '', cur = null, sub = 0, sc = 0;
    function subRow() { return cur === null ? '' : '<tr class="bsum"><td colspan="6" data-l="">Bill ' + esc(cur) + ' total</td><td class="r" data-l="Net cost">' + money(sc) + '</td><td></td><td class="r" data-l="Amount B$">' + money(sub) + '</td><td></td></tr>'; }
    rows.forEach(function (l) {
      if (l.bill !== cur) { body += subRow(); cur = l.bill; sub = 0; sc = 0; body += '<tr class="bill"><td colspan="10" data-l="">Bill ' + esc(l.bill) + '</td></tr>'; }
      sub += Number(l.amount) || 0; sc += (Number(l.cost) || 0) * (l.qty == null ? 1 : Number(l.qty));
      body += '<tr class="click" data-id="' + l.id + '"><td data-l="Item"><b>' + esc(l.item_id) + '</b></td><td data-l="Description">' + (l.heading ? '<div class="s">' + esc(l.heading) + '</div>' : '') + esc(l.description) +
        (l.note ? '<div class="s">' + esc(l.note) + '</div>' : '') + '</td><td data-l="Unit">' + esc(l.unit) + '</td><td class="r" data-l="Qty">' + qtyf(l.qty) + '</td>' +
        '<td class="bas" data-l="Basis">' + basisCell(l) + '</td><td class="r" data-l="Cost B$">' + money(l.cost) + '</td>' +
        '<td class="r" data-l="Net cost">' + (l.cost != null ? money((Number(l.cost) || 0) * (l.qty == null ? 1 : Number(l.qty))) : '—') + '</td>' +
        '<td class="r" data-l="Rate B$"><b>' + money(l.rate) + '</b>' + (l.oh_own != null || l.pr_own != null ? '<div class="s">own ' + pctf(l.oh) + ' + ' + pctf(l.pr) + '</div>' : l.oh_bill != null || l.pr_bill != null ? '<div class="s">bill ' + pctf(l.oh) + ' + ' + pctf(l.pr) + '</div>' : '') +
          (Number(l.ga) ? '<div class="s">incl. GA ' + pctf(l.ga) + '</div>' : '') + '</td>' +
        '<td class="r" data-l="Amount B$">' + money(l.amount) + '</td><td data-l="Flags">' + flagB(l) + '</td></tr>';
    });
    body += subRow();
    html += '<div class="tbl"><table data-c="k=Item;t=Description+;v=Amount B$;m=Unit|Qty:|Rate B$:|Flags;w=Basis"><thead><tr><th>Item</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th>Basis / suggestion</th><th class="r">Cost B$</th><th class="r">Net cost</th><th class="r">Rate B$</th><th class="r">Amount B$</th><th>Flags</th></tr></thead><tbody>' +
      (rows.length ? body : '<tr><td colspan="10" class="s">No line matches the filter.</td></tr>') + '</tbody></table></div>' +
      '<p class="s">Showing ' + rows.length + ' of ' + all.length + ' lines. Click a line to see all suggestions, type a net cost or rate, or set its own mark-up. Costs follow the rate library live until the estimate is sent and the tender submitted.</p>';
    $('main').innerHTML = html; wire();
  }
  /* v5.3.1: mark-up per bill */
  function billsPane() {
    var d = S.d, w = writer();
    return '<div class="tbl"><table><thead><tr><th>Bill</th><th class="r">Lines</th><th class="r">Net cost B$</th><th class="r">Amount B$</th><th class="r">Margin B$</th><th>Overhead %</th><th>Profit %</th><th></th></tr></thead><tbody>' +
      (d.bills || []).map(function (b, i) {
        var dis = w ? '' : ' disabled';
        return '<tr><td data-l="Bill"><b>' + esc(b.bill) + '</b></td><td class="r" data-l="Lines">' + b.lines + '</td><td class="r" data-l="Net cost B$">' + money(b.cost) + '</td>' +
          '<td class="r" data-l="Amount B$">' + money(b.amount) + '</td><td class="r" data-l="Margin B$">' + (b.amount != null && b.cost != null ? money(Number(b.amount) - Number(b.cost)) : '—') + '</td>' +
          '<td data-l="Overhead %"><input class="p" id="bo' + i + '" type="number" step="0.1" placeholder="' + esc(Math.round(d.oh * 10000) / 100) + '" value="' + esc(b.oh == null ? '' : Math.round(b.oh * 10000) / 100) + '"' + dis + '></td>' +
          '<td data-l="Profit %"><input class="p" id="bp' + i + '" type="number" step="0.1" placeholder="' + esc(Math.round(d.pr * 10000) / 100) + '" value="' + esc(b.pr == null ? '' : Math.round(b.pr * 10000) / 100) + '"' + dis + '></td>' +
          '<td data-l="">' + (w ? '<button class="btn" type="button" data-bsave="' + i + '">Save</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="s">Blank = the tender mark-up (shown faint). Order: a line’s own mark-up, then its bill’s, then the tender’s. Margin per bill is before prelims.</p>';
  }
  /* v5.3.1: itemised preliminaries (net cost), spread as GA% or priced in the client's prelims bill */
  function prelimsPane() {
    var d = S.d, w = writer(), dis = w ? '' : ' disabled', items = (d.prelims || []).slice();
    if (w) for (var k = 0; k < 3; k++) items.push({ item: '', description: '', unit: '', qty: '', rate: '', note: '' });
    return '<div class="card2"><div class="set"><div style="flex:1 1 320px"><label for="pMode">How the prelims are tendered</label><select id="pMode"' + dis + '>' +
      [['spread', 'Spread over the rates as GA% (client BQ has no prelims bill)'], ['separate', 'Priced in the client’s prelims bill (this list is the cost check)']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (d.prelims_mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<span class="s" style="flex:1 1 260px">GA% = prelims net cost ÷ net cost of the cost-based lines (lines at a SOR or typed rate do not carry it, except those set by the class rule). Now ' + (pctf(d.ga) || '0%') + ' on B$' + money(d.prelims_net) + '.</span></div></div>' +
      '<div class="tbl"><table class="ed"><thead><tr><th>Item</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Net rate B$</th><th class="r">Net cost B$</th><th>Note</th></tr></thead><tbody id="pBody">' +
      items.map(function (x, i) {
        return '<tr data-pi="' + i + '"><td data-l="Item"><input data-f="item" value="' + esc(x.item) + '" style="width:70px"' + dis + '></td>' +
          '<td data-l="Description"><input data-f="description" value="' + esc(x.description) + '"' + dis + '></td><td data-l="Unit"><input data-f="unit" value="' + esc(x.unit) + '" style="width:70px"' + dis + '></td>' +
          '<td data-l="Qty"><input class="p" data-f="qty" type="number" step="0.01" min="0" value="' + esc(x.qty) + '" style="width:80px"' + dis + '></td>' +
          '<td data-l="Net rate B$"><input class="p" data-f="rate" type="number" step="0.01" min="0" value="' + esc(x.rate) + '" style="width:100px"' + dis + '></td>' +
          '<td class="r" data-l="Net cost B$">' + (x.amount != null ? money(x.amount) : '') + '</td><td data-l="Note"><input data-f="note" value="' + esc(x.note) + '"' + dis + '></td></tr>';
      }).join('') + '<tr class="tot"><td colspan="5" data-l="">Total net cost</td><td class="r" data-l="Total">' + money(d.prelims_net) + '</td><td></td></tr></tbody></table></div>' +
      (w ? '<div class="acts" style="margin-top:10px"><button class="btn" id="pAdd" type="button">+ 5 rows</button><span style="flex:1"></span><button class="btn pri" id="pSave" type="button">Save prelims</button></div>' : '') +
      '<p class="s">Typical items: site supervision, insurances (CAR, WC), performance bond, site office and signboard, transport, temporary water and power, safety (SHENA), testing, as-built drawings. Price each at our net cost.</p>';
  }
  function savePrelims() {
    var items = [];
    document.querySelectorAll('#pBody tr[data-pi]').forEach(function (tr) {
      var o = {}; tr.querySelectorAll('[data-f]').forEach(function (e) { o[e.dataset.f] = e.value.trim(); });
      if (o.description) { o.qty = o.qty === '' ? null : Number(o.qty); o.rate = o.rate === '' ? null : Number(o.rate); items.push(o); }
    });
    act('crm_estprelims', { mode: $('pMode').value, items: items }, function (r) { return r.items + ' prelims items saved, GA ' + (pctf(r.ga) || '0%'); });
  }
  function refocus(id, fn) { return function () { var p = this.selectionStart; fn.call(this); var e = $(id); if (e) { e.focus(); if (p != null && e.setSelectionRange) e.setSelectionRange(p, p); } }; }
  function wire() {
    $('toPick').onclick = function () { location.hash = ''; };
    if ($('bLoad')) $('bLoad').onclick = function () { needXlsx().catch(function () {}); $('bqFile').value = ''; $('bqFile').click(); };
    if (!S.d.exists) return;
    document.querySelectorAll('[data-pane]').forEach(function (b) { b.onclick = function () { S.pane = b.dataset.pane; drawEst(); }; });
    document.querySelectorAll('[data-bsave]').forEach(function (b) {
      b.onclick = function () { var i = b.dataset.bsave, oh = $('bo' + i).value.trim(), pr = $('bp' + i).value.trim();
        act('crm_estbill', { bill: S.d.bills[i].bill, oh: oh === '' ? null : Number(oh) / 100, pr: pr === '' ? null : Number(pr) / 100 }, 'Bill ' + S.d.bills[i].bill + ' mark-up saved'); };
    });
    if ($('pSave')) $('pSave').onclick = savePrelims;
    if ($('pMode') && !$('pSave')) $('pMode').disabled = true;
    if ($('pAdd')) $('pAdd').onclick = function () {
      var body = $('pBody'), tot = body.querySelector('tr.tot'), n = body.querySelectorAll('tr[data-pi]').length, tpl = body.querySelector('tr[data-pi]');
      for (var k = 0; k < 5; k++) { var tr = tpl.cloneNode(true); tr.dataset.pi = n + k; tr.querySelectorAll('input').forEach(function (e) { e.value = ''; }); tr.children[5].textContent = ''; body.insertBefore(tr, tot); }
    };
    if (S.pane !== 'lines') return;
    $('fQ').oninput = refocus('fQ', function () { S.q = this.value; drawEst(); });
    $('fB').onchange = function () { S.bill = this.value; drawEst(); };
    $('fV').onchange = function () { S.view = this.value; drawEst(); };
    if ($('bSet')) $('bSet').onclick = saveSet;
    if ($('bAccLn')) $('bAccLn').onclick = function () { accept({ kind: 'learn' }, 'earlier picks'); };
    if ($('bChk')) $('bChk').onclick = checkDlg;
    if ($('bAccBu')) $('bAccBu').onclick = function () { accept({ kind: 'bu' }, 'build-up'); };
    if ($('bAccRes')) $('bAccRes').onclick = function () { accept({ kind: 'res' }, 'resource'); };
    if ($('bHint')) $('bHint').onclick = function () { var b = this; busy(true);
      matchAll(function (t) { b.textContent = t; }).then(function (r) { toast(r.with_hints + ' of ' + r.lines + ' lines have suggestions'); return reload(); })
        .catch(function (e) { toast(errMsg(e), true); return reload(); }); };
    if ($('bRule')) $('bRule').onclick = ruleDlg;
    if ($('bSend')) $('bSend').onclick = sendDlg;
    if ($('bXl')) $('bXl').onclick = exportXlsx;
    if ($('bCl')) $('bCl').onclick = clientDlg;
    document.querySelectorAll('tr[data-id]').forEach(function (r) { r.onclick = function (ev) { if (ev.target.closest('.hint')) return; pick(Number(r.dataset.id)); }; });
    document.querySelectorAll('.hint').forEach(function (b) {
      b.onclick = function () { if (!writer()) { pick(Number(b.dataset.id)); return; } use(Number(b.dataset.id), b.dataset.hk, b.dataset.hr); };
    });
  }
  function busy(on) { document.querySelectorAll('#main button, #dlgBody button').forEach(function (b) { b.disabled = on; }); }
  function act(fn, p, ok, close) {
    busy(true);
    return rpc(fn, Object.assign({ arza_no: S.d.tender.arza_no }, p)).then(function (r) { if (close) closeDlg(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); return reload(); })
      .catch(function (e) { toast(errMsg(e), true); busy(false); });
  }
  function use(id, k, ref) {
    var p = { id: id };
    if (isSor(k) || k === 'pastbq') { p.skind = k; p.sref = ref; } else { p.ckind = k; p.cref = ref; }
    return act('crm_estline', p, 'Line priced', true);
  }
  function saveSet() {
    var oh = $('sOh').value.trim(), pr = $('sPr').value.trim();
    act('crm_estset', { oh: oh === '' ? null : Number(oh) / 100, pr: pr === '' ? null : Number(pr) / 100 }, 'Mark-up saved');
  }
  function accept(p, what) {
    act('crm_estaccept', p, function (r) {
      return r.applied + ' line(s) priced from ' + (p.kind === 'learn' ? 'your ' : 'the suggested ') + what + (r.skipped ? ', ' + r.skipped + ' left for you (unit differs, material only or past job total)' : '');
    });
  }

  /* ---------- one line: all suggestions, typed cost / rate, own mark-up ---------- */
  function openDlg(html) { $('dlgBody').innerHTML = html; $('dlg').hidden = false; document.body.classList.add('noscroll'); }
  function closeDlg() { $('dlg').hidden = true; $('dlgBody').innerHTML = ''; document.body.classList.remove('noscroll'); }
  /* v5.18.0: our floor, our usual rate and the closest SOR rates for one line */
  function threeFigs(l) {
    if (l.cost == null) return '';
    var c = Number(l.cost_x != null ? l.cost_x : l.cost), ours = Math.round(c * (1 + (Number(l.ga) || 0)) * (1 + (Number(l.oh) || 0)) * (1 + (Number(l.pr) || 0)) * 100) / 100;
    var sr = ['ssor', 'csor'].map(function (k) { var h = (l.hint || {})[k]; if (!h || unitKey(h.unit) !== unitKey(l.unit)) return '';
      return '<b>B$' + money(h.value) + '</b> <span class="s">' + esc(sorRef(k, h.ref)) + ', ' + Math.round(h.score * 100) + '% match' + (h.firm ? '' : ', loose') + (h.doubt ? ', doubtful' : '') + (Number(h.value) < c ? ', below our cost' : '') + '</span>'; }).filter(Boolean);
    return '<div class="kv figs"><div><span>Net cost (our floor)</span><b>B$' + money(c) + '</b></div><div><span>Our usual rate (cost + mark-up)</span><b>B$' + money(ours) + '</b></div>' +
      '<div><span>SOR rate (closest match)</span>' + (sr.length ? sr.join('<br>') : '<span class="s">none in the same unit</span>') + '</div></div>';
  }
  function unitKey(u) { var k = String(u || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return { sqm: 'm2', cum: 'm3', lm: 'm', rm: 'm', no: 'nr', nos: 'nr', pcs: 'nr', each: 'nr', ea: 'nr', unit: 'nr', units: 'nr' }[k] || k; }
  function pick(id) {
    var l = lines().filter(function (x) { return x.id === id; })[0]; if (!l) return;
    var w = writer();
    openDlg('<h2>' + esc(l.item_id) + '</h2><p>' + (l.heading ? '<span class="s">' + esc(l.heading) + '</span><br>' : '') + esc(l.description) + '</p>' +
      '<div class="kv"><div><span>Qty / unit</span>' + qtyf(l.qty) + ' ' + esc(l.unit) + '</div><div><span>Now</span>' + (l.rate != null ? 'B$' + money(l.rate) + ' (amount B$' + money(l.amount) + ')' : 'not priced') + '</div>' +
      '<div><span>Cost basis</span>' + (l.ckind ? esc(KIND[l.ckind]) + ' ' + esc(l.cref) + ' ' + confB(l.conf) + ' — cost B$' + money(l.cost) : '—') + '</div>' +
      '<div><span>Selling rate</span>' + (l.skind ? esc(KIND[l.skind]) + ' ' + esc(isSor(l.skind) ? sorRef(l.skind, l.sref) + ' B$' + money(l.sbase) + (Number(l.sup) ? ' + ' + pctf(l.sup) + ' =' : ' as it is =') : l.sref) + ' B$' + money(l.srate) : '— (cost + mark-up)') + '</div></div>' + threeFigs(l) +
      (w ? '<div class="card2"><div class="set">' +
        '<div><label for="dNet">Net cost B$</label><input id="dNet" class="p" type="number" step="0.01" min="0" value="' + esc(l.ckind === 'net' ? l.cnet : '') + '"></div><button class="btn" id="dNetGo" type="button">Use net cost</button>' +
        '<div><label for="dRate">Rate B$</label><input id="dRate" class="p" type="number" step="0.01" min="0" value="' + esc(l.skind === 'rate' ? l.srate : '') + '"></div><button class="btn" id="dRateGo" type="button">Use rate</button></div>' +
        '<div class="set" style="margin-top:8px"><div><label for="dOh">Own overhead %</label><input id="dOh" class="p" type="number" step="0.1" value="' + esc(l.oh_own == null ? '' : Math.round(l.oh_own * 10000) / 100) + '"></div>' +
        '<div><label for="dPr">Own profit %</label><input id="dPr" class="p" type="number" step="0.1" value="' + esc(l.pr_own == null ? '' : Math.round(l.pr_own * 10000) / 100) + '"></div>' +
        '<div><label for="dConf">Conf.</label><select id="dConf">' + [['', 'auto'], ['A', 'A'], ['B', 'B'], ['C', 'C']].map(function (o) {
          return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div style="flex:1 1 200px"><label for="dNote">Note</label><input id="dNote" type="text" maxlength="500" value="' + esc(l.note) + '"></div>' +
        '<button class="btn" id="dSave" type="button">Save</button></div>' +
        (isSor(l.skind) ? '<div class="set" style="margin-top:8px"><div><label for="dUp">Uplift on this SOR rate %</label><input id="dUp" class="p" type="number" step="1" min="0" max="20" placeholder="' + esc(pctf(S.d.sor_up)) + '" value="' + esc(l.sup_own == null ? '' : Math.round(l.sup_own * 10000) / 100) + '"></div>' +
          '<div style="flex:1 1 200px"><label for="dWhy">Market reason (needed above 10%)</label><input id="dWhy" type="text" maxlength="300" value="' + esc(l.swhy) + '"></div><button class="btn" id="dUpGo" type="button">Set uplift</button>' +
          '<span class="s" style="flex:1 1 100%">10% to 20%, or 0 for the SOR as it is. Blank = the uplift of the tender.</span></div>' : '') +
        '<div class="acts" style="margin-top:8px">' + (l.ckind ? '<button class="btn" id="dClrC" type="button">Clear cost basis</button>' : '') +
        (l.skind ? '<button class="btn" id="dClrS" type="button">Clear selling rate (back to cost + mark-up)</button>' : '') + '</div></div>' : '') +
      '<div id="dPast"></div><h3>Suggestions</h3><div class="bar"><input id="dQ" type="search" placeholder="Other words to search for…"><button class="btn" id="dQGo" type="button">Search</button></div>' +
      '<div id="dSug" class="s">Loading…</div>');
    if (w) {
      $('dNetGo').onclick = function () { var v = $('dNet').value; if (v === '') { toast('Type the net cost', true); return; } act('crm_estline', { id: id, ckind: 'net', cnet: Number(v) }, 'Net cost saved', true); };
      $('dRateGo').onclick = function () { var v = $('dRate').value; if (v === '') { toast('Type the rate', true); return; } act('crm_estline', { id: id, skind: 'rate', srate: Number(v) }, 'Rate saved', true); };
      $('dConf').value = l.conf_own || '';
      $('dSave').onclick = function () {
        var oh = $('dOh').value.trim(), pr = $('dPr').value.trim(), p = { id: id, oh: oh === '' ? null : Number(oh) / 100, pr: pr === '' ? null : Number(pr) / 100, note: $('dNote').value };
        p.conf = $('dConf').value;
        act('crm_estline', p, 'Line saved', true);
      };
      if ($('dUpGo')) $('dUpGo').onclick = function () { var v = $('dUp').value.trim(); act('crm_estline', { id: id, sup: v === '' ? null : Number(v) / 100, swhy: $('dWhy').value.trim() }, 'Uplift saved', true); };
      if ($('dClrC')) $('dClrC').onclick = function () { act('crm_estline', { id: id, ckind: '' }, 'Cost basis cleared', true); };
      if ($('dClrS')) $('dClrS').onclick = function () { act('crm_estline', { id: id, skind: '' }, 'Selling rate cleared', true); };
    }
    function sugg(q) {
      $('dSug').textContent = 'Loading…';
      rpc('crm_estsuggest', { arza_no: S.d.tender.arza_no, id: id, q: q || '' }).then(function (r) {
        var groups = [['learn', 'Picked before'], ['bu', 'ARZA SOR build-ups (cost)'], ['res', 'Library resources (cost)'], ['past', 'Past tender build-ups (cost, Conf. C)'], ['ssor', 'MOE SSOR (selling rate, + ' + pctf(S.d.sor_up) + ' when used)'], ['csor', 'MINDEF / JKR schedule of rates (selling rate, + ' + pctf(S.d.sor_up) + ' when used)'], ['pastbq', 'Past tendered rates (selling rate)']];
        $('dSug').innerHTML = !r.length ? 'No match. Try other words, or type a net cost or rate above.' : groups.map(function (g) {
          var xs = r.filter(function (x) { return x.kind === g[0]; }); if (!xs.length) return '';
          return '<h3>' + g[1] + '</h3><div class="tbl"><table><thead><tr><th class="r">Match</th><th>Ref</th><th>Description</th><th>Unit</th><th class="r">B$</th><th>Conf.</th><th></th></tr></thead><tbody>' +
            xs.map(function (x) {
              return '<tr><td class="r" data-l="Match"><span class="sc">' + Math.round(x.score * 100) + '%</span></td><td data-l="Ref"><b>' + esc(g[0] === 'past' || g[0] === 'pastbq' ? x.extra : x.use === 'past' || x.use === 'pastbq' ? x.last : isSor(g[0]) ? sorRef(g[0], x.ref) : x.ref) + '</b></td>' +
                '<td data-l="Description">' + esc(x.label) + (g[0] === 'learn' ? '<div class="s">' + esc(KIND[x.use] + '. ' + pickedTxt(x)) + '</div>' : '') +
                (isSor(g[0]) ? '<div class="s">' + (x.firm ? 'same work, size and unit' : 'loose match: check the work, size and unit') + (x.doubt ? ' <span class="b amb">doubtful: ' + esc(x.doubt) + '</span>' : '') +
                  (S.d.me && (S.d.me.perms || []).indexOf('pricing.write') >= 0 && x.doubt !== 'whole-dollar rate under B$10' ? ' <button class="btn" type="button" data-dk="' + g[0] + '" data-dr="' + esc(x.ref) + '" data-dc="' + (x.doubt ? 1 : '') + '" title="The class rule never uses a doubtful SOR rate">' + (x.doubt ? 'Clear the mark' : 'Mark doubtful') + '</button>' : '') + '</div>' : '') + '</td><td data-l="Unit">' + esc(x.unit) + (x.unit && l.unit && String(x.unit).toLowerCase() !== String(l.unit).toLowerCase() ? ' <span class="b amb" title="Unit differs from the BQ line">unit</span>' : '') +
                '</td><td class="r" data-l="B$">' + money(x.value) + '</td><td data-l="Conf.">' + confB(x.conf) + '</td><td data-l="">' +
                (w ? '<button class="btn" type="button" data-uk="' + esc(x.use || g[0]) + '" data-ur="' + esc(x.ref) + '">Use</button>' : '') + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }).join('');
        document.querySelectorAll('#dSug [data-uk]').forEach(function (b) { b.onclick = function () { use(id, b.dataset.uk, b.dataset.ur); }; });
        document.querySelectorAll('#dSug [data-dk]').forEach(function (b) { b.onclick = function () { b.disabled = true;
          rpc('crm_sordoubt', { kind: b.dataset.dk, ref: b.dataset.dr, clear: !!b.dataset.dc }).then(function () { toast(b.dataset.dc ? 'Mark cleared' : 'Marked doubtful: the class rule will not use it'); sugg(q); }).catch(function (e) { b.disabled = false; toast(errMsg(e), true); }); }; });
      }).catch(function (e) { $('dSug').textContent = errMsg(e); });
    }
    $('dQGo').onclick = function () { sugg($('dQ').value); };
    $('dQ').onkeydown = function (ev) { if (ev.key === 'Enter') sugg(this.value); };
    sugg('');
    /* v5.45.0: our rates for the same work in other tenders, at today's prices when a price index is kept (Reports > Rate compare). Only a guide: the button types the figure, nothing is saved by it */
    rpc('crm_bench', { arza_no: S.d.tender.arza_no, from: 'est', id: id }).then(function (b) {
      var x = (b.lines || [])[0]; if (!$('dPast') || !x || !x.n) return; var adj = b.series && x.adj != null, v = adj ? x.adj : x.med;
      $('dPast').innerHTML = '<h3>Same work in other tenders</h3><p class="s">' + x.past.slice(0, 5).map(function (y) { return '<b>' + esc(y.no) + '</b> ' + (fdate(y.d) || 'no date') + ' · ' + esc(y.client) + ' · ' + esc(y.status) + ': B$' + money(y.rate) + (b.series && y.adj != null ? ' = B$' + money(y.adj) + ' at today\u2019s prices' : ''); }).join('<br>') + (x.past.length > 5 ? '<br>and ' + (x.n - 5) + ' more on Reports \u203a Rate compare' : '') + '</p>' +
        '<p class="s">Middle rate' + (adj ? ' at today\u2019s prices' : '') + ': <b>B$' + money(v) + '</b> ' + (w ? '<button class="btn" id="dPastGo" type="button">Put B$' + money(v) + ' in the Rate box</button>' : '') + '</p>';
      if ($('dPastGo')) $('dPastGo').onclick = function () { $('dRate').value = v; $('dRate').focus(); toast('Typed in the Rate box. Press Use rate to keep it'); };
    }).catch(function () {});
  }

  /* ---------- v5.42.0: the class rule (crm_estrule): shown first, saved only on Apply ---------- */
  var RACT = [['lift', 'SOR + uplift', 'Conf. C and lower than the SOR, or no ASOR rate'], ['loose', 'SOR match not firm', 'Nothing changed: open the line and use the SOR rate if it is the same work'],
    ['rfq', 'No ASOR rate and no SOR match', 'Build up a rate and send an RFQ'], ['asor', 'ASOR match not accepted yet', 'Accept it first, then run the rule again'], ['fix', 'Cost basis to correct first', 'Nothing changed']];
  function ruleHtml(r) {
    var L = r.lines || [], n = function (a) { return L.filter(function (x) { return x.act === a; }).length; };
    return '<div class="kv figs"><div><span>Total with the rule</span><b>B$' + money(r.total) + '</b></div><div><span>Without the uplift</span><b>B$' + money(r.total_plain) + '</b></div><div><span>Difference</span><b>B$' + money(Number(r.total) - Number(r.total_plain)) + '</b></div></div>' +
      '<p class="s">' + n('ab') + ' line(s) keep the ASOR rate as Conf. A or B, ' + n('keep') + ' Conf. C line(s) keep it because it is not lower than the SOR or no SOR item fits. Rates you picked or typed yourself are not touched. ' +
      'Without the uplift = our own rate, or the plain SOR rate where we have none.</p>' +
      RACT.map(function (a) { var xs = L.filter(function (x) { return x.act === a[0]; }); if (!xs.length) return ''; var up = a[0] === 'lift';
        return '<h3>' + a[1] + ' (' + xs.length + ')</h3><p class="s">' + a[2] + '.</p><div class="tbl chk"><table data-c="k=Item;t=Description;v=' + (up ? 'Rate B$' : 'Our rate B$') + ';m=' + (up ? 'SOR B$:|Our rate B$:' : 'Why') + '"><thead><tr><th>Item</th><th>Description</th><th class="r">Our rate B$</th>' +
          (up ? '<th class="r">SOR B$</th><th class="r">Rate B$</th>' : '<th>Why</th>') + '</tr></thead><tbody>' + xs.slice(0, 200).map(function (x) {
            return '<tr class="click" data-chk="' + x.id + '"><td data-l="Item"><b>' + esc(x.item_id) + '</b></td><td data-l="Description">' + esc(x.description) + (up ? '<div class="s">' + esc(x.ref + ': ' + x.match) + '</div>' : '') + '</td><td class="r" data-l="Our rate B$">' + money(x.ours) + (x.conf ? ' ' + confB(x.conf) : '') + '</td>' +
              (up ? '<td class="r" data-l="SOR B$">' + money(x.sor) + '<div class="s">+ ' + pctf(x.up) + '</div></td><td class="r" data-l="Rate B$"><b>' + money(x.rate) + '</b></td>' : '<td data-l="Why">' + esc(x.text || '—') + '</td>') + '</tr>'; }).join('') +
          '</tbody></table></div>' + (xs.length > 200 ? '<p class="s">The first 200 are shown.</p>' : ''); }).join('');
  }
  function ruleDlg() {
    var d = S.d;
    openDlg('<h2>Class rule — ' + esc(d.tender.arza_no) + '</h2><p class="s">Conf. A or B: the ASOR rate. Conf. C lower than the SOR, or no ASOR rate: SOR + uplift. MOE first, then MINDEF; the client’s own schedule before both. Our rate is compared with GA, overhead and profit in it.</p>' +
      '<div class="card2"><div class="set"><div><label for="rUp">Uplift on the SOR %</label><input id="rUp" class="p" type="number" step="1" min="0" max="20" value="' + esc(Math.round(d.sor_up * 10000) / 100) + '"></div>' +
      '<div style="flex:1 1 220px"><label for="rWhy">Market reason (needed above 10%)</label><input id="rWhy" type="text" maxlength="300" value="' + esc(d.sor_why) + '"></div><button class="btn" id="rGo" type="button">Show</button>' +
      '<span class="s" style="flex:1 1 100%">10% to 20%. Put 0 only where the client’s SOR is the rate as it is (OCCM, MOE FM scope). Do not add another price-risk uplift on the same lines.</span></div></div>' +
      '<div id="rBox" class="s">Matching…</div><div class="acts"><button class="btn" id="rCancel" type="button">Cancel</button><button class="btn pri" id="rApply" type="button" disabled>Apply</button></div>');
    var ask = function (apply) { return { arza_no: d.tender.arza_no, up: Number($('rUp').value || 0) / 100, why: $('rWhy').value.trim(), apply: !!apply }; };
    var show = function () { $('rApply').disabled = true;
      return rpc('crm_estrule', ask()).then(function (r) { if (!$('rBox')) return; $('rBox').className = ''; $('rBox').innerHTML = ruleHtml(r); bindCheck(); $('rApply').disabled = false; })
        .catch(function (e) { if ($('rBox')) { $('rBox').className = 'note bad'; $('rBox').textContent = errMsg(e); } }); };
    $('rCancel').onclick = closeDlg; $('rGo').onclick = show; $('rUp').oninput = function () { $('rApply').disabled = true; };
    $('rApply').onclick = function () { var p = ask(true); delete p.arza_no; act('crm_estrule', p, function (r) { return r.lifted + ' line(s) at SOR + ' + pctf(r.up) + ', total B$' + money(r.total); }, true).then(function () { if ($('rApply')) $('rApply').disabled = false; }); };
    matchAll(function (t) { if ($('rBox')) $('rBox').textContent = t; }).then(function () { if ($('rBox')) return show(); }).catch(function (e) { if ($('rBox')) { $('rBox').className = 'note bad'; $('rBox').textContent = 'The matching stopped: ' + errMsg(e); } });
  }

  /* ---------- load the blank BQ ---------- */
  var XL = null;
  function needXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (XL) return XL;
    XL = new Promise(function (ok, no) { var e = document.createElement('script'); e.src = 'vendor/xlsx-0.20.3.full.min.js'; e.onload = function () { window.XLSX ? ok(window.XLSX) : no(new Error('The Excel tools did not load')); };
      e.onerror = function () { XL = null; no(new Error('The Excel tools did not load - check the internet connection and try again.')); }; document.head.appendChild(e); });
    return XL;
  }
  /* v5.10.0: the suggestions are worked out 25 lines at a time (40 before v5.42.1), so a long BQ never runs into the database's time limit */
  function matchAll(say) {
    var no = S.d.tender.arza_no;
    var step = function (after) {
      return rpc('crm_esthints', { arza_no: no, n: 25, after: after }).then(function (r) {
        say('Matching ' + r.done + ' of ' + r.lines + '…'); return r.last == null || r.done >= r.lines ? r : step(r.last); });
    };
    say('Matching…'); return step(0);
  }
  function fileChosen() {
    var f = $('bqFile').files[0]; if (!f) return;
    if (f.size > 20 * 1024 * 1024) { toast('File is larger than 20 MB.', true); return; }
    needXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
      var wb = window.XLSX.read(buf, { type: 'array', cellDates: false });
      var bq = window.BQRead.readBQ(wb, { XLSX: window.XLSX, scheme: S.d.tender.id_scheme || undefined });   // the tender's item ID scheme when set (QS CRM Details)
      var items = (bq.items || []).map(function (x) { return { item_id: x.item_id, bill: x.bill || '', page: x.page || '', item: x.item || '', heading: x.heading || '', description: x.description || '', unit: x.unit || '', qty: x.qty, remarks: x.remarks || '' }; });
      if (!items.length) throw new Error('No BQ lines found. The workbook needs bill sheets B1, B2 … (or a BQ / SOQ sheet) with a header row Page | Item | Description | Qty | Unit.');
      var bs = {}; items.forEach(function (x) { bs[x.bill] = (bs[x.bill] || 0) + 1; });
      var priced = (bq.items || []).filter(function (x) { return x.rate != null; }).length;
      openDlg('<h2>Load blank BQ — ' + esc(S.d.tender.arza_no) + '</h2><p>Read from <b>' + esc(f.name) + '</b>' + (bq.scheme ? ' (item IDs: ' + esc(bq.scheme) + ')' : '') + ': <b>' + items.length + '</b> lines in ' +
        Object.keys(bs).length + ' bill(s): ' + Object.keys(bs).map(function (b) { return esc(b) + ' ' + bs[b]; }).join(', ') + '.</p>' +
        (priced ? '<div class="note w">' + priced + ' line(s) already carry a rate in the file. Rates in the file are not used: each line is priced here.</div>' : '') +
        (S.d.exists && lines().length ? '<div class="note w">This replaces the ' + lines().length + ' lines loaded now. Lines with the same item ID keep their cost basis, rate and mark-up.</div>' : '') +
        ((bq.issues || []).length ? '<div class="note w"><b>Check:</b><br>' + bq.issues.slice(0, 12).map(esc).join('<br>') + (bq.issues.length > 12 ? '<br>… and ' + (bq.issues.length - 12) + ' more' : '') + '</div>' : '') +
        '<div class="acts"><button class="btn" id="lCancel" type="button">Cancel</button><button class="btn pri" id="lGo" type="button">Load ' + items.length + ' lines</button></div>');
      $('lCancel').onclick = closeDlg;
      $('lGo').onclick = function () {
        busy(true); $('lGo').textContent = 'Loading and matching…';
        rpc('crm_estload', { arza_no: S.d.tender.arza_no, file: f.name, items: items, match: false }).then(function (r) {
          return matchAll(function (t) { if ($('lGo')) $('lGo').textContent = t; }).then(function (h) {
            closeDlg(); toast(r.lines + ' lines loaded' + (r.kept ? ', ' + r.kept + ' priced lines kept' : '') + ', ' + h.with_hints + ' with suggestions'); return reload();
          }, function (e) { closeDlg(); toast(r.lines + ' lines loaded, but the matching stopped: ' + errMsg(e) + '. Press Find suggestions to try again.', true); return reload(); });
        }).catch(function (e) { busy(false); $('lGo').textContent = 'Load'; toast(errMsg(e), true); });
      };
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  /* ---------- v5.3.1: priced BQ Excel in the simple layout (Summary, B1..Bn, Rates, Prelims, Queries & checks); v5.7.0: + Resources, Production, QS Schedules, Programme (standard v3) ---------- */
  var XJ = null;
  function needExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (XJ) return XJ;
    XJ = new Promise(function (ok, no) { var e = document.createElement('script'); e.src = 'vendor/exceljs-4.4.0.min.js'; e.onload = function () { window.ExcelJS ? ok(window.ExcelJS) : no(new Error('The Excel writer did not load')); };
      e.onerror = function () { XJ = null; no(new Error('The Excel writer did not load - check the internet connection and try again.')); }; document.head.appendChild(e); });
    return XJ;
  }
  function sheetName(b, used) { var n = String(b || 'Bill').replace(/[[\]:*?/\\]/g, '-').slice(0, 28) || 'Bill', k = n, i = 2; while (used[k.toLowerCase()]) k = n + ' ' + i++; used[k.toLowerCase()] = 1; return k; }
  function exportXlsx() {
    var d = S.d, t = d.tender;
    toast('Preparing the Excel file…');
    var RS = null;   // v5.4.1: resources behind the estimate (Resources, Production, QS Schedules, Programme tabs)
    Promise.all([needExcelJS(), rpc('crm_estres', { arza_no: t.arza_no })]).then(function (a) {
      var EJ = a[0]; RS = a[1] || { resources: [], lines: [], outputs: [] };
      var wb = new EJ.Workbook(); wb.creator = 'QS CRM'; wb.created = new Date();
      var NAVY = 'FF1F3864', INT = 'FFF4F5F9', AMB = 'FFFFF2CC', GRN = 'FFE2F0D9', RED = 'FFF8E5E3', GREY = 'FFEEF0F4', M = '#,##0.00_);[Red](#,##0.00)', PCT = '0.0%';
      // ARZA priced BQ standard v3 (Gemz 16 Dec 2026): tab colour by function, Calibri, vertical centre, Open / Critical / Closed
      var TABC = { sub: 'FF1F3864', price: 'FFC55A11', qs: 'FF548235', prog: 'FF00808C' }, HEADC = { sub: 'FF1F3864', price: 'FFA3480E', qs: 'FF3F6B28', prog: 'FF00808C' };
      var ST_OK = 'FF92D050', ST_OPEN = 'FFFFFF00', ST_CRIT = 'FFFF0000', grpOf = function (ws) { return /^(Rates|Prelims|Resources|Production)$/.test(ws.name) ? 'price' : /^(Queries & checks|QS Schedules)$/.test(ws.name) ? 'qs' : ws.name === 'Programme' ? 'prog' : 'sub'; };
      function sfill(c) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: c }, bgColor: { argb: c } }; }
      var bd = { style: 'thin', color: { argb: 'FFD9DDE7' } }, BOX = { top: bd, left: bd, bottom: bd, right: bd };
      var tag = 'ARZA SDN BHD  |  ' + t.arza_no + '  |  ' + (t.client || '') + '  |  ' + (t.title || '') + '  |  ' + (d.loaded_at || '').slice(0, 10);
      function title(ws, a, b, widths) {
        ws.getCell('A1').value = a; ws.getCell('A1').font = { bold: true, size: 15, color: { argb: HEADC[grpOf(ws)] } }; ws.getRow(1).height = 19.5; ws.properties.tabColor = { argb: TABC[grpOf(ws)] };
        ws.getCell('A2').value = b; ws.getCell('A2').font = { italic: true, color: { argb: 'FF4A5468' } };
        ws.getCell('A3').value = tag; ws.getCell('A3').font = { size: 9, color: { argb: 'FF4A5468' } };
        widths.forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
        ws.views = [{ showGridLines: false }]; ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
      }
      function head(ws, r, cols, internalFrom) {
        cols.forEach(function (c, i) { var x = ws.getRow(r).getCell(i + 1); x.value = c; x.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: internalFrom && i + 1 >= internalFrom ? 'FF6B6E8C' : HEADC[grpOf(ws)] } }; x.border = BOX; x.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; });
        ws.views = [{ showGridLines: false, state: 'frozen', ySplit: r }];
      }
      function cell(ws, r, c, v, o) { var x = ws.getRow(r).getCell(c); x.value = v; x.border = BOX; x.alignment = { wrapText: true, vertical: 'middle', horizontal: o && o.al }; o = o || {};
        if (o.fmt) x.numFmt = o.fmt; if (o.bold) x.font = { bold: true }; if (o.fill) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } }; return x; }
      function f(s, res) { return { formula: s, result: res }; }
      var Sm = wb.addWorksheet('Summary'), used = { summary: 1, rates: 1, prelims: 1, resources: 1, production: 1, 'qs schedules': 1, 'queries & checks': 1, programme: 1 };
      var bl = d.bills || [], bs = bl.map(function (b) { return wb.addWorksheet(sheetName(b.bill, used)); });
      var R = wb.addWorksheet('Rates'), P = wb.addWorksheet('Prelims'), RE = wb.addWorksheet('Resources'), PD = wb.addWorksheet('Production'), QS = wb.addWorksheet('QS Schedules'),
        Q = wb.addWorksheet('Queries & checks'), PG = wb.addWorksheet('Programme');
      // Rates: one row per BQ line
      title(R, 'RATE ANALYSIS - one row per BQ line', 'Net cost x (1 + GA) x (1 + overhead) x (1 + profit) = rate, unless a selling rate is set (yellow). Prices used: Resources tab; quantities to buy: QS Schedules tab.', [12, 40, 7, 9, 30, 7, 12, 8, 8, 8, 12, 13, 13, 18]);
      head(R, 5, ['Item', 'Description', 'Unit', 'Qty', 'Cost basis', 'Conf.', 'Net cost / unit', 'GA %', 'OH %', 'Profit %', 'Rate (B$)', 'Net cost (B$)', 'Margin (B$)', 'Flag']);
      var r = 6, at = {}, lines = d.lines || [];
      lines.forEach(function (l) {
        at[l.id] = r;
        var basis = (l.ckind ? KIND[l.ckind] + (l.cref && l.ckind !== 'past' ? ' ' + l.cref : '') + (l.basis ? ' - ' + l.basis : '') : '') + (l.skind ? (l.ckind ? ' | ' : '') + 'Selling: ' + KIND[l.skind] + (isSor(l.skind) ? ' ' + l.src + (l.swhy || (Number(l.sup) > 0.1 && d.sor_why) ? '. Reason: ' + (l.swhy || d.sor_why) : '') : '') : '');
        var cost = l.cost_x != null ? Number(l.cost_x) : (l.cost != null ? Number(l.cost) : null), sell = !!l.skind;
        cell(R, r, 1, l.item_id); cell(R, r, 2, l.description + (l.note ? '  [' + l.note + ']' : '')); cell(R, r, 3, l.unit); cell(R, r, 4, l.qty == null ? null : Number(l.qty), { fmt: '#,##0.00' });
        cell(R, r, 5, basis || 'NOT PRICED'); cell(R, r, 6, l.conf || '');
        cell(R, r, 7, cost, { fmt: M }); cell(R, r, 8, sell ? 0 : Number(l.ga) || 0, { fmt: PCT });
        cell(R, r, 9, Number(l.oh) || 0, { fmt: PCT, fill: l.oh_own != null || l.oh_bill != null ? AMB : null }); cell(R, r, 10, Number(l.pr) || 0, { fmt: PCT, fill: l.pr_own != null || l.pr_bill != null ? AMB : null });
        if (sell) cell(R, r, 11, l.rate == null ? null : Number(l.rate), { fmt: M, fill: AMB });
        else cell(R, r, 11, cost == null ? null : f('ROUND(G' + r + '*(1+H' + r + ')*(1+I' + r + ')*(1+J' + r + '),2)', l.rate == null ? undefined : Number(l.rate)), { fmt: M });
        var q = l.qty == null ? 1 : Number(l.qty);
        cell(R, r, 12, f('IF(G' + r + '="","",G' + r + '*' + (l.qty == null ? '1' : 'D' + r) + ')', cost == null ? '' : cost * q), { fmt: M });
        cell(R, r, 13, f('IF(OR(G' + r + '="",K' + r + '=""),"",K' + r + '*' + (l.qty == null ? '1' : 'D' + r) + '-L' + r + ')'), { fmt: M });
        cell(R, r, 14, f('IF(K' + r + '="","NOT PRICED",IF(AND(G' + r + '<>"",K' + r + '<G' + r + '),"BELOW COST",IF(F' + r + '="C","Conf. C - check","")))'));
        r++;
      });
      var rEnd = Math.max(r - 1, 6);
      R.addConditionalFormatting({ ref: 'N6:N' + rEnd, rules: [{ type: 'expression', formulae: ['OR($N6="BELOW COST",$N6="NOT PRICED")'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: RED } }, font: { bold: true, color: { argb: 'FFA8322D' } } } }] });
      R.getCell('B' + (r + 1)).value = 'Yellow = own / bill mark-up or a selling rate (SOR + uplift, past tendered rate, typed). Everything else follows the formula.'; R.getCell('B' + (r + 1)).font = { italic: true, size: 9 };
      // bills
      var billTot = [];
      bl.forEach(function (b, i) {
        var W = bs[i], rr = 6;
        title(W, 'BILL ' + b.bill, 'Client layout (columns A-F). Grey columns G-I are internal: hide or delete them for the client copy.', [12, 48, 10, 8, 13, 14, 13, 7, 44]);
        head(W, 5, ['Item', 'Description', 'Qty', 'Unit', 'Rate (B$)', 'Amount (B$)', 'Net cost (B$)', 'Conf.', 'Remarks (rate source)'], 7);
        var heading = null;
        lines.filter(function (l) { return l.bill === b.bill; }).forEach(function (l) {
          if (l.heading && l.heading !== heading) { heading = l.heading; cell(W, rr, 2, heading, { bold: true }); rr++; }
          var k = at[l.id];
          cell(W, rr, 1, l.item || l.item_id); cell(W, rr, 2, l.description); cell(W, rr, 3, l.qty == null ? null : Number(l.qty), { fmt: '#,##0.00' }); cell(W, rr, 4, l.unit);
          cell(W, rr, 5, f('IF(Rates!K' + k + '="","",Rates!K' + k + ')', l.rate == null ? '' : Number(l.rate)), { fmt: M });
          cell(W, rr, 6, f('IF(E' + rr + '="","",ROUND(' + (l.qty == null ? '1' : 'C' + rr) + '*E' + rr + ',2))', l.amount == null ? '' : Number(l.amount)), { fmt: M });
          cell(W, rr, 7, f('IF(Rates!L' + k + '="","",Rates!L' + k + ')'), { fmt: M, fill: INT }); cell(W, rr, 8, f('IF(Rates!F' + k + '="","",Rates!F' + k + ')', l.conf || ''), { fill: INT }); cell(W, rr, 9, l.src || '', { fill: INT });
          rr++;
        });
        cell(W, rr, 2, 'Carried to Summary', { bold: true, fill: GREY }); [1, 3, 4, 5, 8, 9].forEach(function (c) { cell(W, rr, c, null, { fill: GREY }); });
        cell(W, rr, 6, f('SUM(F6:F' + (rr - 1) + ')', Number(b.amount) || 0), { fmt: M, bold: true, fill: GREY }); cell(W, rr, 7, f('SUM(G6:G' + (rr - 1) + ')'), { fmt: M, bold: true, fill: GREY });
        billTot.push({ sheet: W.name, row: rr, bill: b.bill });
      });
      // prelims
      title(P, 'PRELIMINARIES / GENERAL ITEMS - net cost', d.prelims_mode === 'spread' ? 'Spread over the cost-based rates as GA% (see Rates column H).' : 'Priced in the client’s prelims bill; this list is the cost check.', [8, 42, 9, 8, 12, 14, 30]);
      head(P, 5, ['Item', 'Description', 'Unit', 'Qty', 'Net rate', 'Net cost (B$)', 'Note']);
      var pr = 6; (d.prelims || []).forEach(function (x) {
        cell(P, pr, 1, x.item); cell(P, pr, 2, x.description); cell(P, pr, 3, x.unit); cell(P, pr, 4, x.qty == null ? null : Number(x.qty), { fmt: '#,##0.00' });
        cell(P, pr, 5, x.rate == null ? null : Number(x.rate), { fmt: M }); cell(P, pr, 6, f('D' + pr + '*E' + pr, Number(x.amount) || 0), { fmt: M }); cell(P, pr, 7, x.note); pr++;
      });
      if (pr === 6) pr = 7;   // v5.42.0: no prelims: the total must not add itself
      cell(P, pr, 2, 'Total net cost', { bold: true, fill: GREY }); cell(P, pr, 6, f('SUM(F6:F' + Math.max(pr - 1, 6) + ')', Number(d.prelims_net) || 0), { fmt: M, bold: true, fill: GREY }); var pTot = pr;
      cell(P, pr + 2, 2, 'GA % = prelims net cost / net cost of the cost-based lines'); cell(P, pr + 2, 6, Number(d.ga) || 0, { fmt: PCT, fill: INT });
      /* ---------- v5.4.1: Resources, Production, QS Schedules, Programme (ARZA priced BQ standard v3) ---------- */
      var SEC = [['Material', 'MATERIALS'], ['Labour', 'LABOUR'], ['Plant', 'PLANT'], ['Sub-contract', 'SUB-CONTRACT'], ['Allowance', 'ALLOWANCES IN BUILD-UPS'], ['Other', 'OTHER COST BASES (past build-ups, typed net costs)']];
      var res = RS.resources || [], resRow = {};
      function section(ws, r, text, n) { for (var c = 1; c <= n; c++) cell(ws, r, c, c === 1 ? text : null, { bold: true, fill: GREY }); ws.getCell('A' + r).alignment = { horizontal: 'left', vertical: 'middle' }; }
      function xdate(v) { var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; }
      // Resources: every price used, with Conf. and source
      title(RE, 'RESOURCES - PRICES USED', 'Every price used in the rates, with its confidence and source. A = 3 quotes / site cost, B = 1-2 quotes, C = built up or over 12 months.', [12, 42, 12, 8, 12, 7, 34, 12]);
      head(RE, 5, ['Code', 'Resource', 'Type', 'Unit', 'Price (B$)', 'Conf.', 'Source', 'Price date']);
      var rr0 = 6; SEC.forEach(function (sx) {
        var xs = res.filter(function (x) { return x.type === sx[0]; }); if (!xs.length) return;
        section(RE, rr0, sx[1], 8); rr0++;
        xs.forEach(function (x) { resRow[x.key] = rr0;
          cell(RE, rr0, 1, x.code || (x.kind === 'other' ? x.ref : x.kind === 'sub' ? x.ref : '')); cell(RE, rr0, 2, x.name); cell(RE, rr0, 3, x.type); cell(RE, rr0, 4, x.unit);
          cell(RE, rr0, 5, x.price == null ? null : Number(x.price), { fmt: M, fill: x.price == null ? RED : null }); cell(RE, rr0, 6, x.conf);
          cell(RE, rr0, 7, x.source + (x.quote ? ' | best valid quote: ' + x.quote.basis + (x.quote.quote_id ? ' (' + x.quote.quote_id + ')' : '') : ''));
          cell(RE, rr0, 8, xdate(x.price_date), { fmt: 'd mmm yyyy' }); rr0++; });
      });
      if (!res.length) { RE.getCell('B6').value = 'No cost-based lines yet: price lines from build-ups or resources on the Estimate page.'; rr0 = 7; }
      RE.addConditionalFormatting({ ref: 'H6:H' + Math.max(rr0, 6), rules: [{ type: 'expression', formulae: ['AND(ISNUMBER(H6),TODAY()-H6>365)'], style: { font: { bold: true, color: { argb: 'FFC00000' } } } }] });
      RE.getCell('B' + (rr0 + 1)).value = 'Red date = price over 12 months old (counts as Conf. C). Prices come from the QS CRM rate library (Arza Schedule of Rates).'; RE.getCell('B' + (rr0 + 1)).font = { italic: true, size: 9 };
      // Production: the Outputs keys the build-ups use
      title(PD, 'PRODUCTION - QUANTITIES & OUTPUTS', 'Take-off parameters and crew outputs the rates use. Amber = assumed: confirm or query.', [14, 42, 10, 12, 40, 12, 24]);
      head(PD, 5, ['Key', 'Parameter', 'Unit', 'Value', 'Source / basis', 'Status', 'Used in build-ups']);
      var pdr = 6; (RS.outputs || []).forEach(function (o) {
        cell(PD, pdr, 1, o.key); cell(PD, pdr, 2, o.parameter); cell(PD, pdr, 3, o.unit); cell(PD, pdr, 4, o.value == null ? null : Number(o.value), { fmt: '#,##0.0000' });
        cell(PD, pdr, 5, [o.note, o.expr && String(o.expr) !== String(o.value) ? 'formula: ' + o.expr : '', o.err ? 'ERROR: ' + o.err : ''].filter(Boolean).join(' | '));
        cell(PD, pdr, 6, o.err ? 'Assumed' : 'Standard'); PD.getCell('F' + pdr).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Confirmed,Assumed,Standard"'] };
        cell(PD, pdr, 7, o.used_in || ''); pdr++;
      });
      if (pdr === 6) { PD.getCell('B6').value = 'No Outputs keys used: the build-ups in this estimate use fixed quantities.'; pdr = 7; }
      PD.addConditionalFormatting({ ref: 'F6:F' + pdr, rules: [{ type: 'cellIs', operator: 'equal', formulae: ['"Assumed"'], style: { fill: sfill(AMB), font: { bold: true } } }] });
      // QS Schedules: the buying list, ranked by value
      title(QS, 'QS SCHEDULES - RESOURCE QUANTITIES & PROCUREMENT', 'Total quantity of every resource for the whole job, ranked by value: the buying list.', [7, 46, 8, 12, 12, 12, 7, 14, 9, 34, 12, 12]);
      head(QS, 5, ['Rank', 'Resource', 'Unit', 'Total qty', 'Order qty', 'Price (B$)', 'Conf.', 'Value (B$)', '% of cost', 'Supplier / quote ref', 'Needed by', 'Status']);
      var rank = {}; res.slice().sort(function (a, b) { return Number(b.value) - Number(a.value); }).forEach(function (x, i) { rank[x.key] = i + 1; });
      var qr = 6, subs = [], qTot; SEC.forEach(function (sx) {
        var xs = res.filter(function (x) { return x.type === sx[0]; }); if (!xs.length) return;
        section(QS, qr, sx[1], 12); qr++; var q1 = qr;
        xs.forEach(function (x) { var k = resRow[x.key], buy = x.type === 'Material' || x.type === 'Plant';
          cell(QS, qr, 1, rank[x.key], { al: 'center' }); cell(QS, qr, 2, f('Resources!A' + k + '&"  "&Resources!B' + k, (x.code ? x.code + '  ' : '') + x.name)); cell(QS, qr, 3, x.unit);
          cell(QS, qr, 4, Number(x.qty), { fmt: '#,##0.00' }); cell(QS, qr, 5, f(buy ? 'ROUNDUP(D' + qr + ',0)' : 'D' + qr), { fmt: '#,##0.00' });
          cell(QS, qr, 6, f('Resources!E' + k, x.price == null ? '' : Number(x.price)), { fmt: M }); cell(QS, qr, 7, f('Resources!F' + k, x.conf), { al: 'center' });
          cell(QS, qr, 8, f('D' + qr + '*F' + qr, Number(x.value)), { fmt: M }); cell(QS, qr, 9, null, { fmt: PCT });
          cell(QS, qr, 10, x.quote ? (x.quote.supplier || '') + (x.quote.quote_id ? ' ' + x.quote.quote_id : '') + ' (' + x.quote.basis + ')' : x.kind === 'res' ? (x.conf === 'C' ? 'Get 3 quotes' : 'No valid quote: get quotes') : '');
          cell(QS, qr, 11, null); cell(QS, qr, 12, x.quote ? 'Quoted' : x.kind === 'res' ? 'To quote' : ''); QS.getCell('L' + qr).dataValidation = { type: 'list', allowBlank: true, formulae: ['"To quote,Quoted,Ordered,Delivered"'] };
          qr++; });
        cell(QS, qr, 2, 'Subtotal ' + sx[1].toLowerCase().replace(/ \(.*$/, ''), { bold: true }); cell(QS, qr, 8, f('SUM(H' + q1 + ':H' + (qr - 1) + ')'), { fmt: M, bold: true }); subs.push(qr); qr++;
      });
      qr++; qTot = qr;
      cell(QS, qr, 2, 'TOTAL RESOURCES', { bold: true, fill: GREY }); cell(QS, qr, 8, f(subs.length ? subs.map(function (x) { return 'H' + x; }).join('+') : '0', Number(RS.total) || 0), { fmt: M, bold: true, fill: GREY }); qr++;
      cell(QS, qr, 2, 'Check: = net cost of the measured work on Rates (prelims not included)'); cell(QS, qr, 8, f('IF(ABS(H' + qTot + '-SUM(Rates!L6:L' + rEnd + '))<0.5,"OK","CHECK")'), { bold: true });
      for (var qi = 7; qi < qTot; qi++) if (QS.getCell('A' + qi).value != null && typeof QS.getCell('A' + qi).value === 'number') QS.getCell('I' + qi).value = f('IF($H$' + qTot + '=0,0,H' + qi + '/$H$' + qTot + ')');
      QS.addConditionalFormatting({ ref: 'H' + qr, rules: [{ type: 'cellIs', operator: 'equal', formulae: ['"CHECK"'], style: { fill: sfill(ST_CRIT), font: { bold: true, color: { argb: 'FFFFFFFF' } } } },
        { type: 'cellIs', operator: 'equal', formulae: ['"OK"'], style: { fill: sfill(ST_OK), font: { bold: true } } }] });
      var qsCheck = qr;
      // Programme: draft from the BQ (one activity per bill heading), durations from the labour days in the build-ups
      var WEEK = '0000101', ld = {}; (RS.lines || []).forEach(function (x) { ld[x.id] = { l: Number(x.labour_days) || 0, p: Number(x.plant_days) || 0 }; });
      var acts = [{ id: 'M100', name: 'Site possession / letter of award', days: 0, md: null, ms: 'start', sec: 'PRELIMINARIES & MOBILISATION' },
        { id: 'A110', name: 'Mobilise, site office, signboard, set-out', days: 3, md: null }, { id: 'A120', name: 'Joint measurement with O.I.C.', days: 1, md: null }];
      var an = 190; bl.forEach(function (b) {
        var groups = [], gx = {};
        lines.filter(function (l) { return l.bill === b.bill; }).forEach(function (l) { var h = l.heading || ('Bill ' + b.bill); if (!gx[h]) { gx[h] = { name: h, md: 0, pd: 0, n: 0 }; groups.push(gx[h]); } var z = ld[l.id] || { l: 0, p: 0 }; gx[h].md += z.l; gx[h].pd += z.p; gx[h].n++; });
        groups.forEach(function (g, i) { an += 10; acts.push({ id: 'A' + an, name: g.name === g.name.toUpperCase() ? g.name.charAt(0) + g.name.slice(1).toLowerCase() : g.name, md: Math.round(g.md * 100) / 100, pd: g.pd, sec: i === 0 ? 'BILL ' + b.bill : null }); });
      });
      acts.push({ id: 'A' + Math.max(900, an + 10), name: 'Clean, snag, joint inspection', days: 2, md: null, sec: 'COMPLETION' }, { id: 'M990', name: 'Practical completion (CPC)', days: 0, md: null, ms: 'finish' });
      acts.forEach(function (a, i) { a.pred = i ? acts[i - 1].id : ''; });
      var totDays = acts.reduce(function (s0, a) { return s0 + (a.days != null ? a.days : Math.max(1, Math.ceil((a.md || 0) / 4))); }, 0), NW = Math.min(52, Math.max(8, Math.ceil(totDays / 5) + 2));
      title(PG, 'PROGRAMME OF WORKS & METHOD STATEMENT', 'Working week Mon-Thu, Sat (Brunei: Friday and Sunday off). Change the start date in C6 or the crew size in C9: every date and bar moves. DRAFT from the BQ: check the activities and logic.',
        [9, 40, 10, 9, 15, 15, 9, 24].concat(Array(NW).fill(4.6)));
      var ps = xdate(t.closing_date) || new Date(); ps = new Date(Date.UTC(ps.getUTCFullYear(), ps.getUTCMonth(), ps.getUTCDate() + 28)); while (ps.getUTCDay() !== 1) ps.setUTCDate(ps.getUTCDate() + 1);
      [['Project', t.title + ' (' + t.arza_no + ')'], ['Site possession', ps], ['Completion', null], ['Contract period', null], ['Crew size (workers per activity)', 4]].forEach(function (kv, i) {
        var rw = 5 + i; PG.getCell('A' + rw).value = kv[0]; PG.getCell('A' + rw).font = { bold: true }; if (kv[1] != null) PG.getCell('C' + rw).value = kv[1]; });
      PG.getCell('C6').numFmt = 'd mmm yyyy'; PG.getCell('C6').fill = sfill(AMB); PG.getCell('C9').fill = sfill(AMB); PG.getCell('D6').value = 'assumed: closing + 4 weeks, a Monday'; PG.getCell('D6').font = { italic: true, size: 9 };
      var h0 = 11, ar = h0 + 1, aRow = {}, aFirst, aLast;
      head(PG, h0, ['ID', 'Activity', 'Man-days', 'Days', 'Start', 'Finish', 'Pred.', 'Crew / plant'].concat(Array(NW).fill(null)));
      for (var w = 0; w < NW; w++) { var wc = PG.getRow(h0).getCell(9 + w); wc.value = f('$C$6-WEEKDAY($C$6,3)+' + w + '*7'); wc.numFmt = 'dd mmm'; wc.alignment = { textRotation: 90, horizontal: 'center', vertical: 'middle' }; }
      PG.getRow(h0).height = 42;
      acts.forEach(function (a) {
        if (a.sec) { section(PG, ar, a.sec, 8 + NW); ar++; }
        aRow[a.id] = ar; if (aFirst == null) aFirst = ar; aLast = ar;
        cell(PG, ar, 1, a.id); cell(PG, ar, 2, a.name); cell(PG, ar, 3, a.md == null ? null : a.md, { fmt: '#,##0.00' });
        if (a.days != null) cell(PG, ar, 4, a.days); else cell(PG, ar, 4, f('IF(C' + ar + '>0,MAX(1,ROUNDUP(C' + ar + '/$C$9,0)),1)'), { fill: a.md > 0 ? null : AMB });
        cell(PG, ar, 5, a.pred ? f('WORKDAY.INTL(INDEX($F$' + h0 + ':$F$400,MATCH(G' + ar + ',$A$' + h0 + ':$A$400,0)),' + (a.ms === 'finish' ? 0 : 1) + ',"' + WEEK + '")') : f('$C$6'), { fmt: 'd mmm yy' });
        cell(PG, ar, 6, f('IF(D' + ar + '=0,E' + ar + ',WORKDAY.INTL(E' + ar + ',D' + ar + '-1,"' + WEEK + '"))'), { fmt: 'd mmm yy' });
        cell(PG, ar, 7, a.pred); cell(PG, ar, 8, a.ms ? 'Milestone' : a.md == null ? 'Supervisor + 2 GW' : (a.md > 0 ? 'Crew of C9' : 'Set days: no labour in build-ups') + (a.pd > 0 ? ', plant ' + (Math.round(a.pd * 10) / 10) + ' days' : ''));
        for (var w2 = 0; w2 < NW; w2++) PG.getRow(ar).getCell(9 + w2).border = BOX;
        ar++;
      });
      var gRef = PG.getRow(h0).getCell(9).address + ':' + PG.getRow(aLast).getCell(8 + NW).address, ws0 = '$C$6-WEEKDAY($C$6,3)+(COLUMN()-9)*7';
      PG.addConditionalFormatting({ ref: 'I' + aFirst + ':' + PG.getRow(aLast).getCell(8 + NW).address, rules: [
        { type: 'expression', formulae: ['AND($A' + aFirst + '<>"",$D' + aFirst + '=0,$E' + aFirst + '>=(' + ws0 + '),$E' + aFirst + '<(' + ws0 + ')+7)'], style: { fill: sfill('FFC00000') } },
        { type: 'expression', formulae: ['AND($A' + aFirst + '<>"",$D' + aFirst + '>0,$E' + aFirst + '<(' + ws0 + ')+7,$F' + aFirst + '>=(' + ws0 + '))'], style: { fill: sfill('FF00808C') } }] });
      void gRef;
      PG.getCell('C7').value = f('MAX(F' + aFirst + ':F' + aLast + ')'); PG.getCell('C7').numFmt = 'd mmm yyyy';
      PG.getCell('C8').value = f('NETWORKDAYS.INTL(C6,C7,"' + WEEK + '")&" working days ("&ROUND((C7-C6+1)/7,1)&" weeks)"');
      // method statement (to write) and the P6 import tables
      ar += 1; section(PG, ar, 'METHOD STATEMENT (write one line per main activity before submission)', 8); ar++;
      head(PG, ar, ['Ref', 'Method / sequence', '', '', 'Plant & labour', '', 'Quality & safety (SHENA)', '']); PG.views = [{ showGridLines: false, state: 'frozen', xSplit: 2, ySplit: h0 }]; ar++;
      acts.filter(function (a) { return !a.ms; }).forEach(function (a) { cell(PG, ar, 1, a.id); PG.mergeCells('B' + ar + ':D' + ar); cell(PG, ar, 2, null, { fill: AMB }); PG.mergeCells('E' + ar + ':F' + ar); cell(PG, ar, 5, null, { fill: AMB }); PG.mergeCells('G' + ar + ':H' + ar); cell(PG, ar, 7, null, { fill: AMB }); ar++; });
      ar += 1; section(PG, ar, 'PRIMAVERA P6 IMPORT (TASK + TASKPRED)', 8); ar++;
      PG.getCell('A' + ar).value = 'Copy each table below to its own sheet named TASK and TASKPRED, then in P6: File > Import > Spreadsheet (XLSX).'; PG.getCell('A' + ar).font = { italic: true, size: 9 }; ar++;
      head(PG, ar, ['task_code', 'task_name', 'target_drtn_hr_cnt', 'wbs_id', 'status_code', 'task_type']); PG.views = [{ showGridLines: false, state: 'frozen', xSplit: 2, ySplit: h0 }]; ar++;
      acts.forEach(function (a) { cell(PG, ar, 1, a.id); cell(PG, ar, 2, f('B' + aRow[a.id], a.name)); cell(PG, ar, 3, f('D' + aRow[a.id] + '*8'), { al: 'center' }); cell(PG, ar, 4, t.arza_no + '.1'); cell(PG, ar, 5, 'Not Started');
        cell(PG, ar, 6, a.ms === 'start' ? 'Start Milestone' : a.ms === 'finish' ? 'Finish Milestone' : 'Task Dependent'); ar++; });
      ar++; head(PG, ar, ['pred_task_id', 'task_id', 'pred_type', 'lag_hr_cnt']); PG.views = [{ showGridLines: false, state: 'frozen', xSplit: 2, ySplit: h0 }]; ar++;
      acts.forEach(function (a) { if (!a.pred) return; cell(PG, ar, 1, a.pred); cell(PG, ar, 2, a.id); cell(PG, ar, 3, 'PR_FS'); cell(PG, ar, 4, 0); ar++; });
      // summary
      title(Sm, 'PRICED BQ - SUMMARY', 'What we tender, what it costs us, and whether it is ready to submit.', [36, 30, 18, 16]);
      [['Project', t.title], ['Client', t.client + (t.client_group ? ' (' + t.client_group + ')' : '')], ['ARZA tender no.', t.arza_no], ['Status', t.status || ''], ['Closing', (t.closing_date || '').slice(0, 10)], ['Blank BQ file', d.file || ''], ['Programme', f('Programme!C8')]]
        .forEach(function (kv, i) { Sm.getCell('A' + (5 + i)).value = kv[0]; Sm.getCell('A' + (5 + i)).font = { bold: true }; Sm.getCell('B' + (5 + i)).value = kv[1]; });
      var sr = 12; Sm.getCell('A' + sr).value = 'A.  TENDER SUM (goes to the client)'; Sm.getCell('A' + sr).font = { bold: true, color: { argb: NAVY } }; sr++;
      head(Sm, sr, ['Bill', 'Sheet', 'Amount (B$)']); Sm.views = [{ showGridLines: false }]; sr++; var s1 = sr;
      billTot.forEach(function (b) { cell(Sm, sr, 1, b.bill); cell(Sm, sr, 2, b.sheet); cell(Sm, sr, 3, f("'" + b.sheet.replace(/'/g, "''") + "'!F" + b.row), { fmt: M }); sr++; });
      cell(Sm, sr, 1, 'TOTAL TENDER SUM', { bold: true, fill: GREY }); cell(Sm, sr, 2, null, { fill: GREY }); cell(Sm, sr, 3, f('SUM(C' + s1 + ':C' + Math.max(sr - 1, s1) + ')', Number(d.total) || 0), { fmt: M, bold: true, fill: GREY }); var sTot = sr;
      sr += 2; Sm.getCell('A' + sr).value = 'B.  OUR NUMBERS (internal - never sent)'; Sm.getCell('A' + sr).font = { bold: true, color: { argb: NAVY } }; sr++;
      var k0 = sr;
      [['Net cost (priced lines + prelims)', f('SUM(Rates!L6:L' + rEnd + ')+Prelims!F' + pTot), M], ['Tender sum', f('C' + sTot), M], ['Margin (B$)', f('B' + (k0 + 1) + '-B' + k0), M],
        ['Margin %', f('IF(B' + (k0 + 1) + '=0,0,B' + (k0 + 2) + '/B' + (k0 + 1) + ')'), PCT], ['Prelims (GA%)', f('Prelims!F' + (pTot + 2)), PCT],
        ['Lines priced', f('COUNT(Rates!K6:K' + rEnd + ')&" of ' + lines.length + '"'), null], ['Conf. A / B / C lines', f('COUNTIF(Rates!F6:F' + rEnd + ',"A")&" / "&COUNTIF(Rates!F6:F' + rEnd + ',"B")&" / "&COUNTIF(Rates!F6:F' + rEnd + ',"C")'), null],
        ['Tender sum without the SOR uplift', null, M], ['Open checks + open queries', null, null]].forEach(function (x) { cell(Sm, sr, 1, x[0]); cell(Sm, sr, 2, x[1], { fmt: x[2], fill: INT }); sr++; });
      var openRow = sr - 1, plainRow = sr - 2; sr++;
      cell(Sm, sr, 1, 'CHECK  STATUS >>>', { bold: true, al: 'right' }); [2, 3, 4].forEach(function (c) { cell(Sm, sr, c, null); });
      Sm.mergeCells('B' + sr + ':D' + sr); Sm.getCell('B' + sr).value = f('IF(B' + openRow + '=0,"READY TO SUBMIT",B' + openRow + '&" item(s) to clear - see Queries & checks")'); Sm.getCell('B' + sr).font = { bold: true, size: 12 };
      Sm.getCell('B' + sr).alignment = { horizontal: 'center', vertical: 'middle' };
      Sm.addConditionalFormatting({ ref: 'B' + sr, rules: [{ type: 'expression', formulae: ['$B$' + openRow + '=0'], style: { fill: sfill(GRN), font: { bold: true, color: { argb: 'FF375623' } } } },
        { type: 'expression', formulae: ['$B$' + openRow + '>0'], style: { fill: sfill(AMB), font: { bold: true, color: { argb: 'FFFF0000' } } } }] });
      // queries & checks: one status column
      title(Q, 'QUERIES & CHECKS', 'ONE status column: Open / Critical / Closed. A line is done only when Status = Closed. The checks in part A update by themselves.', [6, 12, 44, 30, 30, 13, 11, 26]);
      Q.getCell('A5').value = 'A.  AUTOMATIC CHECKS'; Q.getCell('A5').font = { bold: true, color: { argb: HEADC.qs } };
      head(Q, 6, ['#', '', 'Check', 'Result', 'What to do', '', 'Status', '']); Q.views = [{ showGridLines: false }];
      [['Unpriced lines', 'COUNTIF(Rates!N6:N' + rEnd + ',"NOT PRICED")', 'Price them on the QS CRM Estimate page', 1],
        ['Lines below our cost', 'COUNTIF(Rates!N6:N' + rEnd + ',"BELOW COST")', 'Raise the rate or note why the loss is accepted', 1],
        ['Conf. C lines (no quote, built up or over 12 months)', 'COUNTIF(Rates!F6:F' + rEnd + ',"C")', 'Get quotes for the biggest ones (sort Rates by net cost)', 0],
        ['Excel total = QS CRM estimate total (B$' + money(d.total) + ')', 'IF(ABS(Summary!C' + sTot + '-' + (Number(d.total) || 0) + ')<0.01,0,1)', 'Should be 0. If not, a rate or quantity was changed here: re-price it on the Estimate page', 1],
        ['QS Schedules total = net cost on Rates', 'IF(\'QS Schedules\'!H' + qsCheck + '="OK",0,1)', 'Should be 0. If not, a price or quantity on Rates was changed by hand', 1]].forEach(function (c, i) {
        var rr = 7 + i; cell(Q, rr, 1, i + 1); cell(Q, rr, 3, c[0]); cell(Q, rr, 4, f(c[1])); cell(Q, rr, 5, c[2]);
        cell(Q, rr, 7, f('IF(D' + rr + '=0,"OK","' + (c[3] ? 'CHECK' : 'INFO') + '")'));
      });
      var qh = 13; Q.getCell('A' + (qh - 1)).value = 'B.  QUERIES TO THE CLIENT / ASSUMPTIONS'; Q.getCell('A' + (qh - 1)).font = { bold: true, color: { argb: HEADC.qs } };
      head(Q, qh, ['#', 'Item', 'Issue (what the document says)', 'How it is priced now', 'Ask the client', 'Risk (B$)', 'Status', 'Closed: date / by / result']); Q.views = [{ showGridLines: false }];
      var qa = qh + 1, qb = qh + 25, qn = 0;
      lines.filter(function (l) { return l.note && !/^\[S?SOR/.test(l.note); }).slice(0, 25).forEach(function (l) {
        var rr = qa + qn++; cell(Q, rr, 1, qn); cell(Q, rr, 2, l.item_id); cell(Q, rr, 3, l.note); cell(Q, rr, 4, (KIND[l.skind || l.ckind] || '') + (l.rate != null ? ' B$' + money(l.rate) : '')); cell(Q, rr, 7, 'Open');
      });
      for (var rr = qa; rr <= qb; rr++) { for (var c = 1; c <= 8; c++) Q.getRow(rr).getCell(c).border = BOX; Q.getCell('G' + rr).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Open,Critical,Closed"'] }; Q.getCell('F' + rr).numFmt = M; }
      Q.addConditionalFormatting({ ref: 'G7:G' + qb, rules: [['"Closed"', ST_OK, 'FF000000'], ['"OK"', ST_OK, 'FF000000'], ['"Open"', ST_OPEN, 'FF000000'], ['"INFO"', ST_OPEN, 'FF000000'],
        ['"Critical"', ST_CRIT, 'FFFFFFFF'], ['"CHECK"', ST_CRIT, 'FFFFFFFF']].map(function (x) { return { type: 'cellIs', operator: 'equal', formulae: [x[0]], style: { fill: sfill(x[1]), font: { bold: true, color: { argb: x[2] } } } }; }) });
      cell(Q, qb + 2, 3, 'Open items (checks + queries)', { bold: true }); cell(Q, qb + 2, 4, f('COUNTIF(G7:G11,"CHECK")+COUNTIF(G' + qa + ':G' + qb + ',"Open")+COUNTIF(G' + qa + ':G' + qb + ',"Critical")'), { bold: true, fill: INT });
      // v5.42.0: the lines at a SOR rate, with our own rate beside it
      var up = lines.filter(function (l) { return isSor(l.skind); }), u0 = qb + 5, u1 = u0 + 1;
      Q.getCell('A' + (u0 - 1)).value = 'C.  LINES AT A SOR RATE (class rule: Conf. C lower than the SOR, or no ASOR rate)'; Q.getCell('A' + (u0 - 1)).font = { bold: true, color: { argb: HEADC.qs } };
      head(Q, u0, ['#', 'Item', 'Description', 'Source', 'Reason for the uplift', 'Without uplift (B$)', 'Rate (B$)', 'Effect on the total (B$)']); Q.views = [{ showGridLines: false }];
      up.forEach(function (l, i) { var x = u1 + i; cell(Q, x, 1, i + 1); cell(Q, x, 2, l.item_id); cell(Q, x, 3, l.description); cell(Q, x, 4, l.src); cell(Q, x, 5, l.swhy || (Number(l.sup) > 0.1 ? d.sor_why : ''));
        cell(Q, x, 6, l.plain == null ? null : Number(l.plain), { fmt: M }); cell(Q, x, 7, f('Rates!K' + at[l.id], Number(l.rate)), { fmt: M });
        var qy = l.qty == null ? '1' : 'Rates!D' + at[l.id]; cell(Q, x, 8, f('ROUND(' + qy + '*G' + x + ',2)-ROUND(' + qy + '*F' + x + ',2)', Math.round((Number(l.amount) - Math.round((l.qty == null ? 1 : Number(l.qty)) * Number(l.plain) * 100) / 100) * 100) / 100), { fmt: M }); });
      var u2 = u1 + Math.max(up.length, 1); if (!up.length) cell(Q, u1, 3, 'None');
      cell(Q, u2, 3, 'Total effect of the uplift', { bold: true }); cell(Q, u2, 8, f('SUM(H' + u1 + ':H' + (u2 - 1) + ')', Number(d.total) - Number(d.total_plain) || 0), { fmt: M, bold: true });
      Sm.getCell('B' + plainRow).value = f('C' + sTot + "-'Queries & checks'!H" + u2, Number(d.total_plain) || 0);
      Sm.getCell('B' + openRow).value = f("'Queries & checks'!D" + (qb + 2));
      // house style: Calibri everywhere, codes / units / conf. / status centred, totals 12 pt bold
      wb.eachSheet(function (ws) {
        ws.eachRow(function (row, rn) {
          row.eachCell(function (x, cn) {
            var ft = x.font || {}, al = x.alignment || {}, v = x.value, h = al.horizontal;
            if (rn > 4 && h == null && typeof v === 'string' && v.length <= 9 && v.trim().indexOf(' ') < 0 && !(cn === 2 && /^(Programme|Resources|Production|QS Schedules)$/.test(ws.name))) h = 'center';
            if (rn > 4 && ws.name === 'Queries & checks' && (cn === 4 || cn === 7) && v != null && !/^[A-Z]\.  /.test(String(v))) h = 'center';
            x.alignment = { wrapText: al.wrapText, vertical: 'middle', horizontal: h, textRotation: al.textRotation };
            var big = x.fill && x.fill.fgColor && x.fill.fgColor.argb === GREY && v != null && rn > 5;
            x.font = { name: 'Calibri', bold: ft.bold || big, italic: ft.italic, size: big ? 12 : ft.size, color: ft.color };
          });
        });
      });
      Q.getCell('A5').alignment = { horizontal: 'left', vertical: 'middle' }; Q.getCell('A' + (qh - 1)).alignment = { horizontal: 'left', vertical: 'middle' }; Q.getCell('A' + (u0 - 1)).alignment = { horizontal: 'left', vertical: 'middle' };
      wb.calcProperties.fullCalcOnLoad = true;
      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      var a = document.createElement('a'), url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.href = url; a.download = 'Priced BQ Estimate - ' + S.d.tender.arza_no + ' - ' + new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) + '.xlsx';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('Priced BQ downloaded');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  /* ---------- v5.44.0: files for outside: rates and amounts only (src/bq-client.js) ---------- */
  function saveFile(buf, name, macro) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([buf], { type: macro ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function today() { return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); }
  function clientDlg() {
    var un = lines().filter(function (l) { return l.rate == null; }).length;
    openDlg('<h2>Client file · ' + esc(S.d.tender.arza_no) + '</h2><p class="s">These files hold our rates and amounts only. Net cost, build-ups, suppliers and margin are not in them.</p>' +
      (un ? '<div class="note w">' + un + ' line(s) have no rate yet. They stay blank.</div>' : '') +
      '<h3>1. Fill the client’s own Excel file</h3><p class="s">Their layout, logo and print set-up stay as they are; only the rate and amount cells are filled. You see the result first.</p><button class="btn pri" id="cFill" type="button">Choose the client’s file…</button>' +
      '<h3>2. Clean client copy</h3><p class="s">For a BQ that came as a PDF: the same bills, pages and items in a plain layout, with page totals and a summary, ready to print or to copy from.</p><button class="btn" id="cClean" type="button">Download clean copy</button>' +
      '<h3>3. Flat list for CostX</h3><p class="s">One table: code, item ID, description, quantity, unit. Match the columns when you import it.</p><label class="chkrow"><input type="checkbox" id="cRates" checked> With our rates and amounts</label> <button class="btn" id="cFlat" type="button">Download list</button>');
    $('cFill').onclick = function () { needXlsx().catch(function () {}); $('clFile').value = ''; $('clFile').click(); };
    $('cClean').onclick = cleanCopy;
    $('cFlat').onclick = function () { var w = $('cRates').checked; needXlsx().then(function (X) {
      var ws = X.utils.aoa_to_sheet(window.BQClient.flat(lines(), w)), wb = X.utils.book_new(); ws['!cols'] = [{ wch: 9 }, { wch: 12 }, { wch: 80 }, { wch: 11 }, { wch: 7 }, { wch: 12 }, { wch: 14 }];
      X.utils.book_append_sheet(wb, ws, 'BQ'); saveFile(X.write(wb, { type: 'array', bookType: 'xlsx' }), 'BQ list - ' + S.d.tender.arza_no + ' - ' + today() + '.xlsx'); toast('List downloaded');
    }).catch(function (e) { toast(errMsg(e), true); }); };
  }
  function clientChosen() {
    var f = $('clFile').files[0]; if (!f) return; if (f.size > 20 * 1024 * 1024) { toast('File is larger than 20 MB.', true); return; }
    if (/\.xls$/i.test(f.name)) { toast('This is an old .xls file. Open it in Excel, use Save As > Excel Workbook (.xlsx), and choose that file.', true); return; }
    needXlsx().then(function (X) { return f.arrayBuffer().then(function (buf) { fillDlg(X, new Uint8Array(buf), f.name, true); }); }).catch(function (e) { toast(errMsg(e), true); });
  }
  function fillDlg(X, bytes, name, totals) {
    var P = window.BQClient.plan(X.read(bytes, { type: 'array', cellDates: false, sheetStubs: true }), lines(), { XLSX: X, scheme: S.d.tender.id_scheme || undefined, totals: totals });
    var list = function (t, xs, fn, open) { return xs.length ? '<details class="cdt"' + (open ? ' open' : '') + '><summary>' + t + ': ' + xs.length + '</summary><div class="s">' + xs.slice(0, 60).map(fn).join('<br>') + (xs.length > 60 ? '<br>… and ' + (xs.length - 60) + ' more' : '') + '</div></details>' : ''; };
    var our = Number(S.d.total) || 0, gap = window.BQClient.r2(P.sum - our), ok = P.done > 0;
    openDlg('<h2>' + esc(name) + '</h2>' +
      (P.norate.length ? '<div class="note w">No Rate and Amount columns found on: ' + P.norate.map(esc).join(', ') + '. Those lines cannot be filled.</div>' : '') +
      '<div class="tiles">' + tile(P.done + ' / ' + lines().length, 'lines filled', P.done === lines().length ? 'ok' : 'amb') + tile('B$' + money(P.sum), 'amounts in the file', '') + tile('B$' + money(our), 'our estimate', '') + tile('B$' + money(gap), 'difference', gap ? 'red' : 'ok') + '</div>' +
      (!ok ? '<div class="note w">No line of the estimate was found in this file. Is it the same tender and the same BQ issue?</div>' : '') +
      list('Not in the client’s file', P.missing, function (l) { return esc(l.item_id) + ' ' + esc(String(l.description || '').slice(0, 90)); }, true) +
      list('In the client’s file but not in our estimate, left blank', P.extra, function (x) { return esc(x.id) + ' (' + esc(x.at) + ') ' + esc(String(x.description || '').slice(0, 90)); }, true) +
      list('Different quantity, unit or description', P.diff, function (x) { return esc(x.id) + ' (' + esc(x.at) + '): ' + esc(x.why); }, true) +
      list('No rate in our estimate, left blank', P.blank, function (l) { return esc(l.item_id) + ' ' + esc(String(l.description || '').slice(0, 90)); }) +
      list('Rate cells that hold a formula of the client, not touched', P.held, esc, true) +
      list('Totals filled with a formula', P.totals, function (t) { return esc(t.at) + ' ' + esc(t.text.slice(0, 70)) + ': B$' + money(t.v); }) +
      list('Totals to fill by hand', P.hand, function (t) { return esc(t.at) + ' ' + esc(t.text.slice(0, 90)); }, true) +
      '<label class="chkrow"><input type="checkbox" id="cTot"' + (totals ? ' checked' : '') + '> Fill the empty page, bill and summary totals too</label>' +
      '<p class="s">Amounts use the quantity in the client’s file. Look through the file in Excel before it goes out.</p>' +
      '<div class="acts"><button class="btn" id="cBack" type="button">Back</button><button class="btn pri" id="cGo" type="button"' + (ok ? '' : ' disabled') + '>Download the filled file</button></div>');
    $('cBack').onclick = clientDlg; $('cTot').onchange = function () { fillDlg(X, bytes, name, this.checked); };
    $('cGo').onclick = function () { try { saveFile(window.BQClient.write(bytes, P.edits, X.CFB), name.replace(/(\.xls[xm])$/i, ' - priced$1'), /\.xlsm$/i.test(name)); toast('Filled file downloaded'); } catch (e) { toast(errMsg(e), true); } };
  }
  function cleanCopy() {
    var t = S.d.tender; toast('Preparing the Excel file…');
    needExcelJS().then(function (EJ) {
      var wb = new EJ.Workbook(); wb.creator = 'ARZA SDN BHD'; var NAVY = 'FF1F3864', M = '#,##0.00', bd = { style: 'thin', color: { argb: 'FFBFC5D2' } }, BOX = { top: bd, left: bd, bottom: bd, right: bd }, used = {}, sums = [];
      var cell = function (ws, r, i, v, o) { var x = ws.getRow(r).getCell(i); x.value = v; x.font = { name: 'Calibri', size: 10.5, bold: !!(o && o.b), color: o && o.w ? { argb: 'FFFFFFFF' } : undefined }; if (o && o.box) x.border = BOX; if (o && o.w) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; x.alignment = { vertical: 'top', wrapText: true, horizontal: o && o.h }; if (o && o.f) x.numFmt = o.f; return x; };
      var top = function (ws, n) { ws.mergeCells(1, 1, 1, n); ws.mergeCells(2, 1, 2, n); cell(ws, 1, 1, t.title || '', { b: 1 }); cell(ws, 2, 1, t.client || ''); ws.getRow(1).height = 15 * Math.max(1, Math.ceil(String(t.title || '').length / 85)); ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } }; ws.headerFooter = { oddFooter: '&L&8ARZA SDN BHD&R&8&A, page &P of &N' }; };
      var SM = wb.addWorksheet('Summary'); used.summary = 1;
      bills().forEach(function (b) {
        var L = lines().filter(function (l) { return l.bill === b; }), ws = wb.addWorksheet(sheetName(b, used)), W = [9, 8, 56, 10, 8, 13, 15], r = 5, hd = null, pg = null, from = 0, pt = [], ps = 0, bs = 0, paged = L.some(function (l) { return l.page && l.page !== L[0].page; });
        W.forEach(function (w, i) { ws.getColumn(i + 1).width = w; }); top(ws, 7); ['Page', 'Item', 'Description', 'Qty', 'Unit', 'Rate (B$)', 'Amount (B$)'].forEach(function (h, i) { cell(ws, 4, i + 1, h, { b: 1, w: 1, box: 1, h: 'center' }); }); ws.views = [{ state: 'frozen', ySplit: 4 }]; ws.pageSetup.printTitlesRow = '4:4';
        var close = function () { if (!from) return; for (var i = 1; i < 7; i++) cell(ws, r, i, i === 3 ? 'Page ' + pg + ' total' : '', { b: 1, box: 1 }); cell(ws, r, 7, { formula: 'SUM(G' + from + ':G' + (r - 1) + ')', result: window.BQClient.r2(ps) }, { b: 1, box: 1, f: M }); pt.push('G' + r); r++; from = 0; ps = 0; };
        L.forEach(function (l) {
          if (paged && pg !== l.page) { close(); pg = l.page; hd = null; } if (!from) from = r;
          if (l.heading && l.heading !== hd) { hd = l.heading; for (var i = 1; i < 8; i++) cell(ws, r, i, i === 3 ? hd : '', { b: 1, box: 1 }); r++; }
          [l.page || '', l.item || l.item_id, l.description || '', l.qty == null ? 1 : Number(l.qty), l.unit || '', l.rate == null ? null : Number(l.rate)].forEach(function (v, i) { cell(ws, r, i + 1, v, { box: 1, h: i === 2 ? 'left' : i === 3 || i === 5 ? 'right' : 'center', f: i === 3 ? '#,##0.###' : i === 5 ? M : null }); });
          var am = l.rate == null ? 0 : window.BQClient.r2((l.qty == null ? 1 : Number(l.qty)) * Number(l.rate)); ps += am; bs += am;
          cell(ws, r, 7, l.rate == null ? null : { formula: 'ROUND(D' + r + '*F' + r + ',2)', result: am }, { box: 1, f: M }); r++;
        });
        if (paged) close();
        for (var i = 1; i < 7; i++) cell(ws, r, i, i === 3 ? 'Bill ' + String(b).replace(/^B(?=\d)/, '') + ' total, carried to Summary' : '', { b: 1, w: 1, box: 1 });
        cell(ws, r, 7, { formula: pt.length ? pt.join('+') : 'SUM(G' + from + ':G' + (r - 1) + ')', result: window.BQClient.r2(bs) }, { b: 1, w: 1, box: 1, f: M }); sums.push({ b: b, v: window.BQClient.r2(bs), ref: "'" + ws.name.replace(/'/g, "''") + "'!G" + r });
      });
      [12, 60, 20].forEach(function (w, i) { SM.getColumn(i + 1).width = w; }); top(SM, 3); ['Bill', 'Description', 'Amount (B$)'].forEach(function (h, i) { cell(SM, 4, i + 1, h, { b: 1, w: 1, box: 1, h: 'center' }); });
      sums.forEach(function (x, i) { cell(SM, 5 + i, 1, String(x.b).replace(/^B(?=\d)/, ''), { box: 1, h: 'center' }); cell(SM, 5 + i, 2, 'Bill ' + String(x.b).replace(/^B(?=\d)/, ''), { box: 1 }); cell(SM, 5 + i, 3, { formula: x.ref, result: x.v }, { box: 1, f: M }); });
      var e = 5 + sums.length; cell(SM, e, 1, '', { w: 1, box: 1 }); cell(SM, e, 2, 'TENDER SUM', { b: 1, w: 1, box: 1 }); cell(SM, e, 3, { formula: 'SUM(C5:C' + (e - 1) + ')', result: window.BQClient.r2(sums.reduce(function (a, x) { return a + x.v; }, 0)) }, { b: 1, w: 1, box: 1, f: M });
      ['Signature of tenderer', 'Name', 'Company stamp', 'Date'].forEach(function (x, i) { cell(SM, e + 3 + i * 2, 2, x + ': ______________________________'); });
      wb.calcProperties.fullCalcOnLoad = true; return wb.xlsx.writeBuffer();
    }).then(function (buf) { saveFile(buf, 'BQ - ' + t.arza_no + ' - client copy - ' + today() + '.xlsx'); toast('Clean copy downloaded'); }).catch(function (e) { toast(errMsg(e), true); });
  }

  /* ---------- v5.18.0: what to look at before the estimate goes out ---------- */
  function checkHtml(r) {
    var L = r.lines || [], P = r.prices || [], t = r.typed || {}, share = function (v) { return Number(r.net) > 0 ? ' (' + Math.round(v / r.net * 100) + '% of net cost)' : ''; };
    if (!L.length && !P.length && !Number(t.n) && !(r.block || []).length) return '<div class="note ok">Costs and prices: no line or price raised a warning.</div>';
    var badge = function (w) { return '<span class="b ' + (/^(below cost|unit differs|no cost|build-up error|no qty)$/.test(w) ? 'red' : 'amb') + '">' + esc(w) + '</span>'; };
    return (Number(r.red) ? '<div class="note bad"><b>' + r.red + ' line(s) must be looked at:</b> below cost, in another unit, without a cost or quantity, or from a build-up with an error.</div>' : '') +
      ((r.block || []).length ? '<div class="note bad"><b>Before this can go out:</b> ' + r.block.map(esc).join('; ') + '.</div>' : '') +
      (Number(t.n) ? '<div class="note w">' + t.n + ' line(s) use a typed net cost, B$' + money(t.value) + share(Number(t.value)) + '. They do not follow ASOR prices, and the price checks below cannot see inside them.</div>' : '') +
      (L.length ? '<h3>Lines (' + L.length + ')</h3><div class="tbl chk"><table data-c="k=Item;t=Description;v=Rate B$;m=Check"><thead><tr><th>Item</th><th>Description</th><th class="r">Rate B$</th><th class="r">Amount B$</th><th>Check</th></tr></thead><tbody>' + L.slice(0, 40).map(function (x) {
        return '<tr class="click" data-chk="' + x.id + '"><td data-l="Item"><b>' + esc(x.item_id) + '</b></td><td data-l="Description">' + esc(x.description) + '</td><td class="r" data-l="Rate B$">' + money(x.rate) + '</td><td class="r" data-l="Amount B$">' + money(x.amount) + '</td><td data-l="Check">' + x.why.map(badge).join(' ') +
          (x.loss ? '<div class="s">loss B$' + money(x.loss) + '</div>' : '') + (x.past != null ? '<div class="s">' + (x.past_pct > 0 ? x.past_pct + '% above' : -x.past_pct + '% below') + ' our B$' + money(x.past) + ' in ' + esc(x.past_from) + '</div>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' + (L.length > 40 ? '<p class="s">The 40 biggest of ' + L.length + ' are shown.</p>' : '') : '') +
      (P.length ? '<h3>Prices behind the estimate (' + P.length + ')</h3><p class="s">B$' + money(r.prices_value) + share(Number(r.prices_value)) + ' rests on these prices, biggest first. Labour is left out.</p><div class="tbl chk"><table data-c="k=Code;t=Resource;v=Value here B$;m=Check"><thead><tr><th>Code</th><th>Resource</th><th class="r">Price B$</th><th class="r">Value here B$</th><th>Check</th></tr></thead><tbody>' + P.slice(0, 15).map(function (x) {
        return '<tr><td data-l="Code"><b>' + esc(x.code) + '</b></td><td data-l="Resource">' + esc(x.name) + '</td><td class="r" data-l="Price B$">' + money(x.price) + '<div class="s">per ' + esc(x.unit) + '</div></td><td class="r" data-l="Value here B$">' + money(x.value) + (x.share != null ? '<div class="s">' + esc(x.share) + '%</div>' : '') + '</td><td data-l="Check">' + x.why.map(badge).join(' ') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' + (P.length > 15 ? '<p class="s">The 15 biggest of ' + P.length + ' are shown.</p>' : '') : '');
  }
  function bindCheck() { document.querySelectorAll('#dlgBody [data-chk]').forEach(function (tr) { tr.onclick = function () { pick(Number(tr.dataset.chk)); }; }); }
  /* v5.47.0: the BQ itself, by the rules of src/bqcheck.js: what the client left out, and rates that do not hold together */
  function bqHtml(R) {
    var one = function (g) {
      return '<details class="bqg"' + (g.rows.length <= 5 ? ' open' : '') + '><summary><b>' + esc(g.title) + '</b> (' + g.rows.length + ')</summary>' + g.rows.slice(0, 60).map(function (r) {
        return '<div class="bql" data-chk="' + r.id + '"><b>' + esc(r.item_id) + '</b> ' + esc(String(r.description).slice(0, 110)) + ' <span class="s">' + esc([r.qty == null ? '' : r.qty, r.unit].join(' ').trim()) + (r.amount ? ' · B$' + money(r.amount) : '') + '</span>' + (r.msg ? '<div class="s">' + esc(r.msg) + '</div>' : '') + '</div>'; }).join('') + (g.rows.length > 60 ? '<div class="s">The first 60 are shown.</div>' : '') + '</details>'; };
    var A = R.groups.filter(function (g) { return g.ask; }), B = R.groups.filter(function (g) { return !g.ask; });
    return '<h3>The client’s BQ' + (A.length ? ' (' + R.ask + ' to ask)' : '') + '</h3>' + (A.length ? '<p class="s">Found by fixed rules on the wording, units and quantities. Read each one against the preamble and the drawings before you ask the client.</p>' + A.map(one).join('') + '<div class="acts" style="justify-content:flex-start"><button class="btn" id="bqCopy" type="button">Copy as questions</button></div>' : '<p class="s">Units, quantities and descriptions look complete.</p>') +
      (B.length ? '<h3>Rates against each other</h3>' + B.map(one).join('') : '');
  }
  function checkDlg() {
    var R = window.BQCheck.run(lines());
    openDlg('<h2>Check before sending — ' + esc(S.d.tender.arza_no) + '</h2><div id="chkBox" class="s">Checking…</div><div id="chkBq">' + bqHtml(R) + '</div>'); bindCheck();
    if ($('bqCopy')) $('bqCopy').onclick = function () { var t = window.BQCheck.questions(R); navigator.clipboard.writeText(t).then(function () { toast(t.split('\n').length + ' question(s) copied'); }, function () { toast('This browser did not allow the copy', true); }); };
    rpc('crm_estcheck', { arza_no: S.d.tender.arza_no }).then(function (r) { if (!$('chkBox')) return; $('chkBox').className = ''; $('chkBox').innerHTML = checkHtml(r); bindCheck(); })
      .catch(function (e) { if ($('chkBox')) $('chkBox').textContent = errMsg(e); });
  }

  /* ---------- send to the tendered BQ ---------- */
  function sendDlg() {
    var d = S.d, un = lines().filter(function (l) { return l.rate == null; }).length;
    var below = lines().filter(function (l) { return (l.flags || []).indexOf('below cost') >= 0; }).length;
    openDlg('<h2>Send to tendered BQ — ' + esc(d.tender.arza_no) + '</h2>' +
      '<p>Writes the ' + lines().length + ' lines into the tender’s Tendered BQ in QS CRM (replacing what is there) and sets our tender sum to <b>B$' + money(d.total) + '</b>' +
      (d.tender.our_sum != null ? ' (now B$' + money(d.tender.our_sum) + ')' : '') + '. You can send again until the tender is submitted.</p>' +
      (un ? '<div class="note w">' + un + ' line(s) are not priced.<label class="chk"><input type="checkbox" id="sAllow"> Send anyway (unpriced lines go in with no rate)</label></div>' : '') +
      (below ? '<div class="note bad">' + below + ' line(s) are priced below our cost.</div>' : '') +
      '<div id="chkBox" class="s">Checking the rates and prices…</div>' +
      '<div class="acts"><button class="btn" id="sCancel" type="button">Cancel</button><button class="btn pri" id="sGo" type="button" disabled>Send</button></div>');
    $('sCancel').onclick = closeDlg;
    rpc('crm_estcheck', { arza_no: d.tender.arza_no }).then(function (r) {
      if (!$('chkBox') || !$('sGo')) return;
      $('chkBox').className = ''; $('chkBox').innerHTML = checkHtml(r) + (Number(r.red) ? '<label class="chk"><input type="checkbox" id="sRed"> I have looked at the ' + r.red + ' red line(s)</label>' : '') +
        ((r.block || []).length ? '<div><label for="sWhy">Reason to send it as it is (kept in the log)</label><input id="sWhy" maxlength="500" placeholder="e.g. rate-only items, no quantity asked"></div>' : ''); bindCheck();
      var ready = function () { $('sGo').disabled = !!($('sRed') && !$('sRed').checked) || !!($('sWhy') && !$('sWhy').value.trim()); };
      if ($('sRed')) $('sRed').onchange = ready; if ($('sWhy')) $('sWhy').oninput = ready; ready();
    }).catch(function (e) { if ($('chkBox')) $('chkBox').textContent = 'The check did not run: ' + errMsg(e); if ($('sGo')) $('sGo').disabled = false; });
    $('sGo').onclick = function () {
      act('crm_estsend', { allow_unpriced: !!($('sAllow') && $('sAllow').checked), reason: $('sWhy') ? $('sWhy').value.trim() : '' }, function (r) { return r.lines + ' lines sent, our sum B$' + money(r.our_sum); }, true);
    };
  }

  /* ---------- start ---------- */
  $('lgForm').onsubmit = signIn;
  $('btnOut').onclick = signOut;
  $('dlgX').onclick = closeDlg;
  $('dlg').onclick = function (ev) { if (ev.target === $('dlg')) closeDlg(); };
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('dlg').hidden) closeDlg(); });
  $('bqFile').onchange = fileChosen; $('clFile').onchange = clientChosen;
  window.addEventListener('hashchange', function () { closeDlg(); S.q = ''; S.bill = ''; S.view = ''; load(); });
  try {
    PageHead.auth(client).then(function (msg) { return client().auth.getSession().then(function (r) { if (r.data && r.data.session) load(); else showLogin(msg); }); });
  } catch (e) { showLogin(errMsg(e)); }
})();
