/*
 * QS CRM v5.3.0 — Estimate page (estimate.html#T27). The client's blank BQ priced from the rate library:
 * load the blank BQ (B1..Bn bill sheets, read by BQRead), each line gets suggestions from the ARZA SOR build-ups, library resources,
 * past tender build-ups, past tendered rates and the MOE SSOR; QS picks a cost basis (or types a net cost) and the rate = cost x (1 + overhead)
 * x (1 + profit), or a selling rate (SSOR / past BQ rate / typed). SSOR rule (MOE / JKR, Gemz 16 Dec 2026): Conf. C lines take the SSOR rate,
 * never below our cost. "Send to tendered BQ" writes the priced BQ and our tender sum into QS CRM. Frozen once the tender is Submitted or its BQ locked.
 * Same Supabase sign-in as QS CRM. All data through the crm_est* functions.
 */
(function () {
  'use strict';
  var S = { sb: null, me: null, no: '', d: null, list: null, q: '', bill: '', view: '', pq: '' };
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
  function qtyf(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { maximumFractionDigits: 3 }) : esc(v); }
  function pctf(v) { if (v === null || v === undefined || v === '') return ''; return (Math.round(Number(v) * 10000) / 100) + '%'; }
  function fdate(d) { if (!d) return ''; var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return esc(d);
    return '<span class="nw">' + Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1] + '</span>'; }
  function toast(msg, bad) { var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 7000 : 3500); }
  function errMsg(e) { var m = (e && (e.message || e.error_description)) || String(e); return m.replace(/^AUTH: /, ''); }
  function words(s) { return String(s || '').toLowerCase().split(/\s+/).filter(Boolean); }
  function hit(text, w) { var t = String(text || '').toLowerCase(); return w.every(function (x) { return t.indexOf(x) >= 0; }); }
  function writer() { return !!(S.d && S.d.can_write && S.d.open); }
  var KIND = { bu: 'ARZA SOR build-up', res: 'Resource', past: 'Past build-up', net: 'Net cost typed', ssor: 'MOE SSOR', pastbq: 'Past tendered rate', rate: 'Rate typed' };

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
    $('app').hidden = true; $('login').hidden = false; $('who').textContent = '';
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
      $('who').textContent = (S.me.full_name || S.me.email || '') + ' · ' + roleName(S.me.role);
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
      '<div class="tbl"><table><thead><tr><th>Tender</th><th>Title</th><th>Client</th><th>Status</th><th>Closing</th><th>Estimate</th></tr></thead><tbody>' +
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
      if (S.view === 'ssor' && l.skind !== 'ssor') return false;
      return !w.length || hit(l.item_id + ' ' + l.heading + ' ' + l.description + ' ' + l.unit + ' ' + l.note + ' ' + (l.basis || '') + ' ' + l.cref + ' ' + l.sref, w);
    });
  }
  function confB(c) { return c ? '<span class="c c' + esc(c) + '" title="Confidence of the cost basis">' + esc(c) + '</span>' : ''; }
  function flagB(l) {
    var f = (l.flags || []).filter(function (x) { return x !== 'unpriced'; }).map(function (x) { return '<span class="b ' + (x === 'below cost' || x === 'no cost' ? 'red' : 'amb') + '">' + esc(x) + '</span>'; });
    if (/\[SSOR .*below cost\]/.test(l.note || '')) f.push('<span class="b amb" title="' + esc(l.note) + '">SSOR below cost</span>');
    return f.join(' ');
  }
  function basisCell(l) {
    var h = '';
    if (l.ckind) h += '<div><span class="k">' + esc(KIND[l.ckind]) + '</span> ' + (l.cref && l.ckind !== 'past' ? '<b>' + esc(l.cref) + '</b> ' : '') + confB(l.conf) +
      (l.basis ? '<div class="s">' + esc(l.basis) + '</div>' : '') + '</div>';
    if (l.skind) h += '<div><span class="k">' + esc(KIND[l.skind]) + '</span> ' + (l.sref && l.skind === 'ssor' ? '<b>' + esc(l.sref) + '</b>' : '') + '</div>';
    if (!h) {
      var hs = l.hint || {}, best = ['bu', 'res', 'past'].map(function (k) { return hs[k] ? { k: k, h: hs[k] } : null; }).filter(Boolean)
        .sort(function (a, b) { return b.h.score - a.h.score; }).slice(0, 2);
      if (hs.ssor) best.push({ k: 'ssor', h: hs.ssor });
      h = best.length ? best.map(function (x) {
        return '<button type="button" class="hint" data-hk="' + x.k + '" data-hr="' + esc(x.h.ref) + '" data-id="' + l.id + '" title="Use this ' + esc(KIND[x.k]) + ' (match ' + Math.round(x.h.score * 100) + '%)">' +
          '<em>' + esc(x.k === 'bu' ? 'SOR' : x.k === 'res' ? 'Res' : x.k === 'past' ? 'Past' : 'SSOR') + '</em> ' + esc(x.k === 'past' ? '' : x.h.ref) + ' B$' + money(x.h.value) + ' <em>' + Math.round(x.h.score * 100) + '%</em></button>';
      }).join('') : '<span class="s">no match — click the line</span>';
    }
    return h;
  }
  function tile(v, l, c) { return '<div class="tile ' + (c || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; }
  function drawEst() {
    var d = S.d, t = d.tender, all = lines(), rows = shown(), w = writer();
    var below = all.filter(function (l) { return (l.flags || []).indexOf('below cost') >= 0 || /below cost\]/.test(l.note || ''); }).length;
    var costed = all.filter(function (l) { return l.margin != null; });   // margin only where both a cost and a rate are known
    var margin = costed.reduce(function (s, l) { return s + Number(l.margin); }, 0), mAmt = costed.reduce(function (s, l) { return s + Number(l.amount); }, 0);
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
        'Each line is matched against the rate library and the MOE SSOR; nothing is priced until you choose.</p>' +
        (w ? '<button class="btn pri" id="bLoad" type="button">Load blank BQ…</button>' : '<p class="s">The QS loads it.</p>') + '</div>';
      $('main').innerHTML = html; wire(); return;
    }
    html += '<div class="tiles">' + tile(d.priced + ' / ' + all.length, 'lines priced', d.priced === all.length ? 'ok' : 'amb') + tile('B$' + money(d.total), 'estimate total', '') +
      tile('B$' + money(d.cost), 'net cost of priced lines', '') + tile('B$' + money(margin) + (mAmt ? ' <small>(' + pctf(margin / mAmt) + ')</small>' : ''), 'margin on ' + costed.length + ' costed lines', margin < 0 ? 'red' : 'ok') +
      tile(below, 'below cost / SSOR below cost', below ? 'red' : '') + tile(all.filter(function (l) { return l.skind === 'ssor'; }).length, 'lines at SSOR rate', '') + '</div>';
    html += '<div class="card2"><div class="set">' +
      '<div><label for="sOh">Overhead %</label><input id="sOh" class="p" type="number" step="0.1" min="0" max="100" value="' + esc(d.oh == null ? '' : Math.round(d.oh * 10000) / 100) + '"' + (w ? '' : ' disabled') + '></div>' +
      '<div><label for="sPr">Profit %</label><input id="sPr" class="p" type="number" step="0.1" min="0" max="100" value="' + esc(d.pr == null ? '' : Math.round(d.pr * 10000) / 100) + '"' + (w ? '' : ' disabled') + '></div>' +
      '<label class="chk"><input id="sSsor" type="checkbox"' + (d.ssor_rule ? ' checked' : '') + (w ? '' : ' disabled') + '> SSOR rule (MOE / JKR)</label>' +
      (w ? '<button class="btn" id="bSet" type="button">Save mark-up</button>' : '') +
      '<span class="s" style="flex:1 1 220px">Rate = net cost × (1 + overhead) × (1 + profit). Library default ' + pctf(d.oh_lib) + ' + ' + pctf(d.pr_lib) + '; a line can have its own.' +
      (d.ssor_rule ? ' SSOR rule: Conf. C lines take the matched SSOR rate unless it is below our cost.' : '') + '</span></div></div>';
    if (w) html += '<div class="acts" style="margin-bottom:12px"><button class="btn" id="bLoad" type="button">Reload blank BQ…</button>' +
      '<button class="btn" id="bAccBu" type="button" title="Unpriced lines take their best ARZA SOR build-up when the match is 60% or more">Accept build-up matches</button>' +
      '<button class="btn" id="bAccRes" type="button" title="Unpriced lines take their best library resource when the match is 60% or more">Accept resource matches</button>' +
      (d.ssor_rule ? '<button class="btn" id="bSsor" type="button" title="Conf. C lines take the matched SSOR rate (60%+ match), never below our cost">Apply SSOR rule</button>' : '') +
      '<span style="flex:1"></span><button class="btn pri" id="bSend" type="button">Send to tendered BQ…</button></div>';
    html += '<div class="bar"><input id="fQ" type="search" placeholder="Search item, description, basis…" value="' + esc(S.q) + '">' +
      '<select id="fB"><option value="">All bills</option>' + bills().map(function (b) { return '<option' + (b === S.bill ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>' +
      '<select id="fV">' + [['', 'All lines'], ['unpriced', 'Unpriced'], ['flag', 'Flagged'], ['c', 'Conf. C'], ['ssor', 'At SSOR rate']]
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
        '<td class="r" data-l="Rate B$"><b>' + money(l.rate) + '</b>' + (l.oh_own != null || l.pr_own != null ? '<div class="s">own ' + pctf(l.oh) + ' + ' + pctf(l.pr) + '</div>' : '') + '</td>' +
        '<td class="r" data-l="Amount B$">' + money(l.amount) + '</td><td data-l="Flags">' + flagB(l) + '</td></tr>';
    });
    body += subRow();
    html += '<div class="tbl"><table><thead><tr><th>Item</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th>Basis / suggestion</th><th class="r">Cost B$</th><th class="r">Net cost</th><th class="r">Rate B$</th><th class="r">Amount B$</th><th>Flags</th></tr></thead><tbody>' +
      (rows.length ? body : '<tr><td colspan="10" class="s">No line matches the filter.</td></tr>') + '</tbody></table></div>' +
      '<p class="s">Showing ' + rows.length + ' of ' + all.length + ' lines. Click a line to see all suggestions, type a net cost or rate, or set its own mark-up. Costs follow the rate library live until the estimate is sent and the tender submitted.</p>';
    $('main').innerHTML = html; wire();
  }
  function refocus(id, fn) { return function () { var p = this.selectionStart; fn.call(this); var e = $(id); if (e) { e.focus(); if (p != null && e.setSelectionRange) e.setSelectionRange(p, p); } }; }
  function wire() {
    $('toPick').onclick = function () { location.hash = ''; };
    if ($('bLoad')) $('bLoad').onclick = function () { needXlsx().catch(function () {}); $('bqFile').value = ''; $('bqFile').click(); };
    if (!S.d.exists) return;
    $('fQ').oninput = refocus('fQ', function () { S.q = this.value; drawEst(); });
    $('fB').onchange = function () { S.bill = this.value; drawEst(); };
    $('fV').onchange = function () { S.view = this.value; drawEst(); };
    if ($('bSet')) $('bSet').onclick = saveSet;
    if ($('bAccBu')) $('bAccBu').onclick = function () { accept({ kind: 'bu' }, 'build-up'); };
    if ($('bAccRes')) $('bAccRes').onclick = function () { accept({ kind: 'res' }, 'resource'); };
    if ($('bSsor')) $('bSsor').onclick = function () { accept({ ssor: true }, 'SSOR'); };
    if ($('bSend')) $('bSend').onclick = sendDlg;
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
    if (k === 'ssor' || k === 'pastbq') { p.skind = k; p.sref = ref; } else { p.ckind = k; p.cref = ref; }
    return act('crm_estline', p, 'Line priced', true);
  }
  function saveSet() {
    var oh = $('sOh').value.trim(), pr = $('sPr').value.trim();
    act('crm_estset', { oh: oh === '' ? null : Number(oh) / 100, pr: pr === '' ? null : Number(pr) / 100, ssor_rule: $('sSsor').checked }, 'Mark-up saved');
  }
  function accept(p, what) {
    act('crm_estaccept', p, function (r) {
      return p.ssor ? 'SSOR rule: ' + r.applied + ' line(s) at SSOR' + (r.below_cost ? ', ' + r.below_cost + ' kept (SSOR below our cost)' : '')
        : r.applied + ' line(s) priced from the suggested ' + what;
    });
  }

  /* ---------- one line: all suggestions, typed cost / rate, own mark-up ---------- */
  function openDlg(html) { $('dlgBody').innerHTML = html; $('dlg').hidden = false; document.body.classList.add('noscroll'); }
  function closeDlg() { $('dlg').hidden = true; $('dlgBody').innerHTML = ''; document.body.classList.remove('noscroll'); }
  function pick(id) {
    var l = lines().filter(function (x) { return x.id === id; })[0]; if (!l) return;
    var w = writer();
    openDlg('<h2>' + esc(l.item_id) + '</h2><p>' + (l.heading ? '<span class="s">' + esc(l.heading) + '</span><br>' : '') + esc(l.description) + '</p>' +
      '<div class="kv"><div><span>Qty / unit</span>' + qtyf(l.qty) + ' ' + esc(l.unit) + '</div><div><span>Now</span>' + (l.rate != null ? 'B$' + money(l.rate) + ' (amount B$' + money(l.amount) + ')' : 'not priced') + '</div>' +
      '<div><span>Cost basis</span>' + (l.ckind ? esc(KIND[l.ckind]) + ' ' + esc(l.cref) + ' ' + confB(l.conf) + ' — cost B$' + money(l.cost) : '—') + '</div>' +
      '<div><span>Selling rate</span>' + (l.skind ? esc(KIND[l.skind]) + ' ' + esc(l.sref) + ' B$' + money(l.srate) : '— (cost + mark-up)') + '</div></div>' +
      (w ? '<div class="card2"><div class="set">' +
        '<div><label for="dNet">Net cost B$</label><input id="dNet" class="p" type="number" step="0.01" min="0" value="' + esc(l.ckind === 'net' ? l.cnet : '') + '"></div><button class="btn" id="dNetGo" type="button">Use net cost</button>' +
        '<div><label for="dRate">Rate B$</label><input id="dRate" class="p" type="number" step="0.01" min="0" value="' + esc(l.skind === 'rate' ? l.srate : '') + '"></div><button class="btn" id="dRateGo" type="button">Use rate</button></div>' +
        '<div class="set" style="margin-top:8px"><div><label for="dOh">Own overhead %</label><input id="dOh" class="p" type="number" step="0.1" value="' + esc(l.oh_own == null ? '' : Math.round(l.oh_own * 10000) / 100) + '"></div>' +
        '<div><label for="dPr">Own profit %</label><input id="dPr" class="p" type="number" step="0.1" value="' + esc(l.pr_own == null ? '' : Math.round(l.pr_own * 10000) / 100) + '"></div>' +
        '<div><label for="dConf">Conf.</label><select id="dConf">' + [['', 'auto'], ['A', 'A'], ['B', 'B'], ['C', 'C']].map(function (o) {
          return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div style="flex:1 1 200px"><label for="dNote">Note</label><input id="dNote" type="text" maxlength="500" value="' + esc(l.note) + '"></div>' +
        '<button class="btn" id="dSave" type="button">Save</button></div>' +
        '<div class="acts" style="margin-top:8px">' + (l.ckind ? '<button class="btn" id="dClrC" type="button">Clear cost basis</button>' : '') +
        (l.skind ? '<button class="btn" id="dClrS" type="button">Clear selling rate (back to cost + mark-up)</button>' : '') + '</div></div>' : '') +
      '<h3>Suggestions</h3><div class="bar"><input id="dQ" type="search" placeholder="Other words to search for…"><button class="btn" id="dQGo" type="button">Search</button></div>' +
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
      if ($('dClrC')) $('dClrC').onclick = function () { act('crm_estline', { id: id, ckind: '' }, 'Cost basis cleared', true); };
      if ($('dClrS')) $('dClrS').onclick = function () { act('crm_estline', { id: id, skind: '' }, 'Selling rate cleared', true); };
    }
    function sugg(q) {
      $('dSug').textContent = 'Loading…';
      rpc('crm_estsuggest', { arza_no: S.d.tender.arza_no, id: id, q: q || '' }).then(function (r) {
        var groups = [['bu', 'ARZA SOR build-ups (cost)'], ['res', 'Library resources (cost)'], ['past', 'Past tender build-ups (cost, Conf. C)'], ['ssor', 'MOE SSOR (selling rate)'], ['pastbq', 'Past tendered rates (selling rate)']];
        $('dSug').innerHTML = !r.length ? 'No match. Try other words, or type a net cost or rate above.' : groups.map(function (g) {
          var xs = r.filter(function (x) { return x.kind === g[0]; }); if (!xs.length) return '';
          return '<h3>' + g[1] + '</h3><div class="tbl"><table><thead><tr><th class="r">Match</th><th>Ref</th><th>Description</th><th>Unit</th><th class="r">B$</th><th>Conf.</th><th></th></tr></thead><tbody>' +
            xs.map(function (x) {
              return '<tr><td class="r" data-l="Match"><span class="sc">' + Math.round(x.score * 100) + '%</span></td><td data-l="Ref"><b>' + esc(g[0] === 'past' || g[0] === 'pastbq' ? x.extra : x.ref) + '</b></td>' +
                '<td data-l="Description">' + esc(x.label) + '</td><td data-l="Unit">' + esc(x.unit) + (x.unit && l.unit && String(x.unit).toLowerCase() !== String(l.unit).toLowerCase() ? ' <span class="b amb" title="Unit differs from the BQ line">unit</span>' : '') +
                '</td><td class="r" data-l="B$">' + money(x.value) + '</td><td data-l="Conf.">' + confB(x.conf) + '</td><td data-l="">' +
                (w ? '<button class="btn" type="button" data-uk="' + g[0] + '" data-ur="' + esc(x.ref) + '">Use</button>' : '') + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }).join('');
        document.querySelectorAll('#dSug [data-uk]').forEach(function (b) { b.onclick = function () { use(id, b.dataset.uk, b.dataset.ur); }; });
      }).catch(function (e) { $('dSug').textContent = errMsg(e); });
    }
    $('dQGo').onclick = function () { sugg($('dQ').value); };
    $('dQ').onkeydown = function (ev) { if (ev.key === 'Enter') sugg(this.value); };
    sugg('');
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
        rpc('crm_estload', { arza_no: S.d.tender.arza_no, file: f.name, items: items }).then(function (r) {
          closeDlg(); toast(r.lines + ' lines loaded' + (r.kept ? ', ' + r.kept + ' priced lines kept' : '') + ', ' + r.with_hints + ' with suggestions'); return reload();
        }).catch(function (e) { busy(false); $('lGo').textContent = 'Load'; toast(errMsg(e), true); });
      };
    }).catch(function (e) { toast(errMsg(e), true); });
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
      '<div class="acts"><button class="btn" id="sCancel" type="button">Cancel</button><button class="btn pri" id="sGo" type="button">Send</button></div>');
    $('sCancel').onclick = closeDlg;
    $('sGo').onclick = function () {
      act('crm_estsend', { allow_unpriced: !!($('sAllow') && $('sAllow').checked) }, function (r) { return r.lines + ' lines sent, our sum B$' + money(r.our_sum); }, true);
    };
  }

  /* ---------- start ---------- */
  $('lgForm').onsubmit = signIn;
  $('btnOut').onclick = signOut;
  $('dlgX').onclick = closeDlg;
  $('dlg').onclick = function (ev) { if (ev.target === $('dlg')) closeDlg(); };
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !$('dlg').hidden) closeDlg(); });
  $('bqFile').onchange = fileChosen;
  window.addEventListener('hashchange', function () { closeDlg(); S.q = ''; S.bill = ''; S.view = ''; load(); });
  try {
    client().auth.getSession().then(function (r) { if (r.data && r.data.session) load(); else showLogin(''); });
  } catch (e) { showLogin(errMsg(e)); }
})();
