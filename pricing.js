/*
 * QS CRM v5.0.0 — Rate library page (pricing.html). Its own sign-in page for the rate library: QS / admin adopt prices, add quotes and
 * suppliers and load the masterlist; Management, project managers, Procurement and Pricing viewers (ARZA admin staff) look prices up.
 * v5.1.0: Build-ups (rate analysis that recalculates when a price, an Outputs key, a labour / plant input or the mark-up changes; rates that
 * move more than 15% are flagged until QS checks them), live ARZA SOR, Outputs, Labour & Plant and past tender build-ups.
 * Same Supabase sign-in as QS CRM (a user signed in there is signed in here). All data through the crm_pr* functions.
 */
(function () {
  'use strict';
  var S = { sb: null, me: null, lib: null, tab: 'res', q: '', grp: '', age: '', conf: '', quotes: null, sor: null, qq: '', qvalid: false, sq: '',
    bus: null, bq: '', bt: '', bf: '', oq: '', kq: '', past: null, pitems: null, pt: '', pq: '' };
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function money(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
  function today() { var d = new Date(Date.now() + 8 * 3600e3); return d.toISOString().slice(0, 10); }   // Brunei time
  function fdate(d) { if (!d) return ''; var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return esc(d);
    return '<span class="nw">' + Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1] + '</span>'; }
  function can(p) { return !!(S.me && S.me.perms && S.me.perms.indexOf(p) >= 0); }
  function writer() { return can('pricing.write'); }
  function toast(msg, bad) { var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 7000 : 3500); }
  function errMsg(e) { var m = (e && (e.message || e.error_description)) || String(e); return m.replace(/^AUTH: /, ''); }
  function words(s) { return String(s || '').toLowerCase().split(/\s+/).filter(Boolean); }
  function hit(text, w) { var t = String(text || '').toLowerCase(); return w.every(function (x) { return t.indexOf(x) >= 0; }); }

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
  function signOut() { client().auth.signOut().then(function () { S.me = null; S.lib = null; showLogin(''); }); }

  /* ---------- load ---------- */
  function load() {
    return rpc('crm_prlist').then(function (d) {
      S.lib = d; S.me = d.me; S.quotes = null; S.sor = null; S.bus = null; S.past = null;
      $('login').hidden = true; $('app').hidden = false;
      $('who').textContent = (S.me.full_name || S.me.email || '') + ' · ' + roleName(S.me.role);
      $('toCrm').hidden = S.me.role === 'prv';
      document.querySelectorAll('[data-w]').forEach(function (e) { e.hidden = !writer(); });
      draw();
    }).catch(function (e) {
      var m = errMsg(e);
      if (/Not signed in|JWT|session/i.test(m)) return showLogin('');
      showLogin(m);
    });
  }
  function roleName(r) { return { admin: 'Admin', qs: 'QS', viewer: 'Management', pm: 'Project manager', proc: 'Procurement', prv: 'Pricing viewer' }[r] || r; }
  function setTab(t) { S.tab = t; document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); }); draw(); }
  function draw() {
    var m = { res: drawRes, bu: drawBu, out: drawOut, lp: drawLp, past: drawPast, quo: drawQuotes, sup: drawSup, sor: drawSor, log: drawLog, imp: drawImport }[S.tab] || drawRes;
    m();
  }

  /* ---------- Resources ---------- */
  function ageBadge(a) { return a === 'red' ? '<span class="b red" title="Price over 12 months old: counts as Conf. C">12 m+</span>'
    : a === 'amber' ? '<span class="b amb" title="Price over 6 months old">6 m+</span>' : a === 'nodate' ? '<span class="b grey">no date</span>' : ''; }
  function confBadge(r) { return '<span class="c c' + esc(r.eff_conf) + '" title="' + (r.eff_conf !== r.conf ? 'Conf. ' + esc(r.conf) + ' as recorded, C because the price is over 12 months old' : 'Confidence') + '">' + esc(r.eff_conf) + '</span>'; }
  function filtered() {
    var w = words(S.q);
    return (S.lib.resources || []).filter(function (r) {
      if (S.grp && r.grp !== S.grp) return false;
      if (S.age === 'best') { if (!r.best) return false; }
      else if (S.age === 'ok') { if (r.age !== '') return false; }
      else if (S.age && r.age !== S.age) return false;
      if (S.conf && r.eff_conf !== S.conf) return false;
      return !w.length || hit(r.code + ' ' + r.name + ' ' + r.unit + ' ' + r.source + ' ' + r.grp, w);
    });
  }
  function drawRes() {
    var all = S.lib.resources || [], cnt = function (f) { return all.filter(f).length; };
    var grps = []; all.forEach(function (r) { if (r.grp && grps.indexOf(r.grp) < 0) grps.push(r.grp); });
    var imp = S.lib.meta && S.lib.meta['import'];
    var rows = filtered(), shown = rows.slice(0, 400);
    $('main').innerHTML =
      '<div class="tiles">' +
      tile(all.length, 'resources', '') + tile(cnt(function (r) { return r.age === ''; }), 'fresh (under 6 months)', 'ok') +
      tile(cnt(function (r) { return r.age === 'amber'; }), 'over 6 months', 'amb') + tile(cnt(function (r) { return r.age === 'red'; }), 'over 12 months', 'red') +
      tile(cnt(function (r) { return r.age === 'nodate'; }), 'no price date', '') +
      tile(cnt(function (r) { return r.eff_conf === 'A'; }) + ' / ' + cnt(function (r) { return r.eff_conf === 'B'; }) + ' / ' + cnt(function (r) { return r.eff_conf === 'C'; }), 'Conf. A / B / C', '') +
      tile(S.lib.counts.valid_quotes + ' of ' + S.lib.counts.quotes, 'quotes still valid', '') + '</div>' +
      (all.length ? '' : '<div class="note w">The rate library is empty.' + (writer() ? ' Load masterlist v4 on the <b>Load</b> tab.' : ' Ask QS to load it.') + '</div>') +
      '<div class="bar"><input id="fQ" type="search" placeholder="Search code, description, source…" value="' + esc(S.q) + '">' +
      '<select id="fG"><option value="">All groups</option>' + grps.map(function (g) { return '<option' + (g === S.grp ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select>' +
      '<select id="fA">' + [['', 'Any price age'], ['ok', 'Fresh'], ['amber', 'Over 6 months'], ['red', 'Over 12 months'], ['nodate', 'No price date'], ['best', 'Has a valid quote']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.age ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select id="fC">' + [['', 'Any confidence'], ['A', 'Conf. A'], ['B', 'Conf. B'], ['C', 'Conf. C']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.conf ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      (writer() ? '<button class="btn" id="newRes">+ Resource</button>' : '') + '</div>' +
      '<div class="tbl"><table><thead><tr><th>Code</th><th>Description</th><th>Unit</th><th class="r">Price B$</th><th>Conf.</th><th>Price date</th><th class="r">Best valid quote</th><th class="r">Quotes</th></tr></thead><tbody>' +
      shown.map(function (r) {
        return '<tr class="click" data-code="' + esc(r.code) + '"><td data-l="Code"><b>' + esc(r.code) + '</b></td><td data-l="Description">' + esc(r.name) +
          (r.source ? '<div class="s">' + esc(r.source) + '</div>' : '') + '</td><td data-l="Unit">' + esc(r.unit) + '</td><td class="r" data-l="Price B$"><b>' + money(r.price) + '</b></td>' +
          '<td data-l="Conf.">' + confBadge(r) + '</td><td data-l="Price date">' + fdate(r.price_date) + ' ' + ageBadge(r.age) + '</td>' +
          '<td class="r" data-l="Best valid quote">' + (r.best ? money(r.best.price) + '<div class="s">' + esc(r.best.basis) + '</div>' : '<span class="s">—</span>') + '</td>' +
          '<td class="r" data-l="Quotes">' + (r.quotes || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="s">Showing ' + shown.length + ' of ' + rows.length + (rows.length > shown.length ? ' (narrow the search to see the rest)' : '') + '.' +
      (imp ? ' Loaded ' + esc(imp.at) + ' by ' + esc(imp.by) + (imp.file ? ' from ' + esc(imp.file) : '') + '.' : '') +
      ' Best valid quote: 3+ quotes = median, 2 = the higher, 1 = that quote; expired, rejected and non-compliant quotes are left out (no validity = 30 days).</p>';
    $('fQ').oninput = function () { S.q = this.value; redrawRows(); };
    $('fG').onchange = function () { S.grp = this.value; drawRes(); };
    $('fA').onchange = function () { S.age = this.value; drawRes(); };
    $('fC').onchange = function () { S.conf = this.value; drawRes(); };
    if ($('newRes')) $('newRes').onclick = newResource;
  }
  var redrawT;
  function redrawRows() { clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('fQ').selectionStart; drawRes(); var f = $('fQ'); f.focus(); try { f.setSelectionRange(p, p); } catch (e) {} }, 180); }
  function tile(n, l, cls) { return '<div class="tile ' + cls + '"><b>' + esc(n) + '</b><span>' + esc(l) + '</span></div>'; }

  /* ---------- one resource ---------- */
  function openItem(code) {
    rpc('crm_pritem', { code: code }).then(function (d) {
      var r = d.resource, b = r.best;
      var data = r.data || {}, extra = Object.keys(data).filter(function (k) { return ['Code', 'Resource', 'Unit', 'Price (B$)', 'Conf.', 'Price date', 'Source / basis'].indexOf(k) < 0; });
      var html = '<h2>' + esc(r.code) + ' · ' + esc(r.name) + '</h2>' +
        '<div class="kv"><div><span>Price</span><b>B$ ' + money(r.price) + ' / ' + esc(r.unit) + '</b></div><div><span>Confidence</span>' + confBadge(r) + '</div>' +
        '<div><span>Price date</span>' + (fdate(r.price_date) || '—') + ' ' + ageBadge(r.age) + '</div><div><span>Source</span>' + esc(r.source || '—') + '</div>' +
        '<div><span>Best valid quote</span>' + (b ? 'B$ ' + money(b.price) + ' (' + esc(b.basis) + ', ' + esc(b.supplier) + ' ' + esc(b.quote_id) + ') → Conf. ' + esc(b.conf) : 'none valid') + '</div>' +
        '<div><span>Last change</span>' + esc(r.updated_by || '—') + ' · ' + esc(r.updated_at) + '</div>' +
        (r.grp ? '<div><span>Group</span>' + esc(r.grp) + '</div>' : '') +
        extra.map(function (k) { return '<div><span>' + esc(k) + '</span>' + linkOrText(data[k]) + '</div>'; }).join('') + '</div>';
      if (writer()) html += adoptForm(r, d.quotes);
      html += '<h3>Quotes (' + d.quotes.length + ')</h3>' + quoteTable(d.quotes, false) +
        (writer() ? '<button class="btn" id="addQ">+ Quote for ' + esc(r.code) + '</button> <button class="btn" id="editRes">Edit description / unit</button>' : '') +
        '<h3>Price log</h3>' + logTable(d.log);
      dialog(html, function () {
        if ($('adBtn')) $('adBtn').onclick = function () { adopt(r.code); };
        if ($('adQuote')) $('adQuote').onchange = function () { var q = d.quotes.filter(function (x) { return x.id === this.value; }, this)[0];
          if (q) { $('adPrice').value = q.price; $('adSrc').value = q.id + ' ' + q.supplier; $('adDate').value = q.quote_date || today(); } };
        if ($('addQ')) $('addQ').onclick = function () { quoteForm({ code: r.code, unit: r.unit, item: r.name }); };
        if ($('editRes')) $('editRes').onclick = function () { editResource(r); };
        bindQuoteRows(d.quotes);
      });
    }).catch(function (e) { toast(errMsg(e), true); });
  }
  function linkOrText(v) { var u = safeUrl(v); return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(v) + '</a>' : esc(v); }
  function adoptForm(r, quotes) {
    var b = r.best, valid = quotes.filter(function (q) { return q.valid; });
    return '<div class="card2"><h3>Adopt a price</h3><div class="grid">' +
      '<div><label for="adQuote">From a quote</label><select id="adQuote"><option value="">— not from a quote —</option>' +
        quotes.filter(function (q) { return q.status !== 'Rejected'; }).map(function (q) { return '<option value="' + esc(q.id) + '"' + (b && b.quote_id === q.id ? ' selected' : '') + '>' + esc(q.id + ' ' + q.supplier + ' B$' + money(q.price) + (q.valid ? '' : ' (expired)')) + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="adPrice">Price B$ / ' + esc(r.unit) + '</label><input id="adPrice" class="p" inputmode="decimal" value="' + esc(b ? b.price : (r.price == null ? '' : r.price)) + '"></div>' +
      '<div><label for="adConf">Confidence</label><select id="adConf">' + ['A', 'B', 'C'].map(function (c) { return '<option' + ((b ? b.conf : 'C') === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="adDate">Price date</label><input id="adDate" type="date" max="' + today() + '" value="' + esc(today()) + '"></div>' +
      '<div class="full"><label for="adSrc">Source (quote, invoice, site cost or build-up)</label><input id="adSrc" value="' + esc(b ? b.quote_id + ' ' + b.supplier : '') + '"></div>' +
      '<div class="full"><label for="adNote">Note</label><input id="adNote" placeholder="e.g. median of 3 quotes, delivered to site"></div></div>' +
      '<p class="s">' + valid.length + ' valid quote(s). Rule: 3+ quotes median (A), 2 the higher (B, ask a third), 1 that quote (B), none = build-up or indexed invoice (C).</p>' +
      '<button class="btn pri" id="adBtn">Adopt price</button></div>';
  }
  function adopt(code) {
    var p = { code: code, price: $('adPrice').value, conf: $('adConf').value, price_date: $('adDate').value, source: $('adSrc').value, note: $('adNote').value, quote_id: $('adQuote').value };
    rpc('crm_pradopt', p).then(function (r) { toast(code + ' now B$ ' + money(r.price) + ' (Conf. ' + r.conf + ')' + calcNote(r.calc, r.used_in)); closeDialog(); return load(); }).catch(function (e) { toast(errMsg(e), true); });
  }
  function newResource() {
    dialog('<h2>New resource</h2><div class="grid"><div><label for="nrCode">Code</label><input id="nrCode" placeholder="e.g. M490"></div>' +
      '<div class="full"><label for="nrName">Description</label><input id="nrName"></div><div><label for="nrUnit">Unit</label><input id="nrUnit" placeholder="m2, kg, nos…"></div>' +
      '<div><label for="nrGrp">Group</label><input id="nrGrp" list="grpList"></div></div><datalist id="grpList">' +
      uniq((S.lib.resources || []).map(function (r) { return r.grp; })).map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>' +
      '<p class="s">The resource starts with no price (Conf. C). Adopt its first price from a quote, invoice or build-up.</p><button class="btn pri" id="nrSave">Add</button>', function () {
      $('nrSave').onclick = function () {
        rpc('crm_prresource', { code: $('nrCode').value, 'new': true, name: $('nrName').value, unit: $('nrUnit').value, grp: $('nrGrp').value })
          .then(function (r) { toast(r.code + ' added'); closeDialog(); return load().then(function () { openItem(r.code); }); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function editResource(r) {
    dialog('<h2>' + esc(r.code) + ': description and unit</h2><div class="grid"><div class="full"><label for="erName">Description</label><input id="erName" value="' + esc(r.name) + '"></div>' +
      '<div><label for="erUnit">Unit</label><input id="erUnit" value="' + esc(r.unit) + '"></div><div><label for="erGrp">Group</label><input id="erGrp" value="' + esc(r.grp) + '"></div></div>' +
      '<p class="s">A unit change is logged: check the price is for the new unit.</p><button class="btn pri" id="erSave">Save</button>', function () {
      $('erSave').onclick = function () {
        rpc('crm_prresource', { code: r.code, name: $('erName').value, unit: $('erUnit').value, grp: $('erGrp').value })
          .then(function () { toast(r.code + ' saved'); closeDialog(); return load().then(function () { openItem(r.code); }); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function uniq(a) { var o = []; a.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; }

  /* ---------- quotes ---------- */
  function quoteTable(list, withCode) {
    if (!list.length) return '<p class="s">No quotes.</p>';
    return '<div class="tbl"><table><thead><tr><th>Quote</th>' + (withCode ? '<th>Res code</th>' : '') + '<th>Supplier</th><th>Item</th><th class="r">Quoted</th><th class="r">B$ / unit</th><th>Quote date</th><th>Valid until</th><th>Status</th></tr></thead><tbody>' +
      list.map(function (q) {
        var vu = q.valid_until ? fdate(q.valid_until) : '<span class="s">' + esc((q.data && q.data['Valid until']) || '—') + '</span>';
        return '<tr' + (writer() ? ' class="click" data-q="' + esc(q.id) + '"' : '') + '><td data-l="Quote"><b>' + esc(q.id) + '</b></td>' + (withCode ? '<td data-l="Res code">' + esc(q.code || '—') + '</td>' : '') +
          '<td data-l="Supplier">' + esc(q.supplier) + '</td><td data-l="Item">' + esc(q.item) + (q.data && q.data['Model / spec'] ? '<div class="s">' + esc(String(q.data['Model / spec']).slice(0, 140)) + '</div>' : '') + '</td>' +
          '<td class="r" data-l="Quoted">' + (q.currency && q.currency !== 'BND' ? esc(q.currency) + ' ' + money(q.price_quoted) : '') + '</td><td class="r" data-l="B$ / unit"><b>' + money(q.price) + '</b> / ' + esc(q.unit) + '</td>' +
          '<td data-l="Quote date">' + fdate(q.quote_date) + '</td><td data-l="Valid until">' + vu + '</td>' +
          '<td data-l="Status">' + esc(q.status) + ' ' + (q.valid ? '<span class="b ok">valid</span>' : '<span class="b grey">not valid</span>') + (q.compliant ? '' : ' <span class="b red">non-compliant</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function bindQuoteRows(list) {
    document.querySelectorAll('tr[data-q]').forEach(function (tr) { tr.onclick = function () { var q = list.filter(function (x) { return x.id === tr.dataset.q; })[0]; if (q) quoteForm(q); }; });
  }
  function drawQuotes() {
    if (!S.quotes) { $('main').innerHTML = '<p class="s">Loading quotes…</p>'; rpc('crm_prquotes').then(function (d) { S.quotes = d; drawQuotes(); }).catch(function (e) { toast(errMsg(e), true); }); return; }
    var w = words(S.qq), list = S.quotes.filter(function (q) { return (!S.qvalid || q.valid) && (!w.length || hit([q.id, q.code, q.supplier, q.item, q.status, JSON.stringify(q.data)].join(' '), w)); });
    $('main').innerHTML = '<div class="bar"><input id="qQ" type="search" placeholder="Search quote, supplier, item, code…" value="' + esc(S.qq) + '">' +
      '<label class="chk"><input type="checkbox" id="qV"' + (S.qvalid ? ' checked' : '') + '> valid only</label>' + (writer() ? '<button class="btn" id="qNew">+ Quote</button>' : '') + '</div>' +
      quoteTable(list.slice(0, 400), true) + '<p class="s">' + Math.min(list.length, 400) + ' of ' + list.length + ' quotes.</p>';
    $('qQ').oninput = function () { S.qq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('qQ').selectionStart; drawQuotes(); $('qQ').focus(); try { $('qQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
    $('qV').onchange = function () { S.qvalid = this.checked; drawQuotes(); };
    if ($('qNew')) $('qNew').onclick = function () { quoteForm({}); };
    bindQuoteRows(list);
  }
  function quoteForm(q) {
    var isNew = !q.id, sups = S.lib.suppliers || [];
    var f = function (id, label, v, extra) { return '<div' + (extra || '') + '><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + esc(v == null ? '' : v) + '"></div>'; };
    dialog('<h2>' + (isNew ? 'New quote' : 'Quote ' + esc(q.id)) + '</h2><div class="grid">' +
      '<div class="full"><label for="qfSup">Supplier</label><select id="qfSup"><option value="">— pick —</option>' + sups.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === q.supplier_id ? ' selected' : '') + '>' + esc(s.id + ' ' + s.name) + '</option>'; }).join('') + '</select></div>' +
      f('qfCode', 'Resource code', q.code) + f('qfItem', 'Item (as written)', q.item, ' class="full"') + f('qfUnit', 'Unit', q.unit) +
      f('qfCur', 'Currency', q.currency || 'BND') + f('qfPq', 'Unit price (quoted)', q.price_quoted) + f('qfFx', 'FX to B$', q.fx || 1) + f('qfPr', 'Unit price B$ (blank = quoted x FX)', isNew ? '' : q.price) +
      '<div><label for="qfDate">Quote date</label><input id="qfDate" type="date" value="' + esc(q.quote_date || today()) + '"></div>' +
      '<div><label for="qfVal">Valid until</label><input id="qfVal" type="date" value="' + esc(q.valid_until || '') + '"></div>' +
      '<div><label for="qfSt">Status</label><select id="qfSt">' + ['Logged', 'Adopted', 'Rejected', 'Superseded'].map(function (s) { return '<option' + ((q.status || 'Logged') === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="chk"><input type="checkbox" id="qfOk"' + (q.compliant === false ? '' : ' checked') + '> meets the spec (compliant)</label></div>' +
      f('qfRef', 'Doc ref no.', q.data && q.data['Doc ref no.'], ' class="full"') + f('qfLink', 'Source file / link', q.data && q.data['Source file / link'], ' class="full"') +
      f('qfNote', 'Notes (delivery, terms, exclusions)', q.data && q.data.Notes, ' class="full"') + '</div>' +
      '<p class="s">No "valid until" = valid 30 days from the quote date. Compare quotes delivered to site in B$.</p>' +
      '<button class="btn pri" id="qfSave">Save quote</button> ' + (isNew ? '' : '<button class="btn" id="qfDel">Delete</button>') +
      (isNew ? ' <button class="btn" id="qfSupNew">+ New supplier</button>' : ''), function () {
      $('qfSave').onclick = function () {
        var p = { id: q.id || '', supplier_id: $('qfSup').value, code: $('qfCode').value.trim().toUpperCase(), item: $('qfItem').value, unit: $('qfUnit').value, currency: $('qfCur').value,
          price_quoted: $('qfPq').value, fx: $('qfFx').value, price: $('qfPr').value, quote_date: $('qfDate').value, valid_until: $('qfVal').value, status: $('qfSt').value,
          compliant: $('qfOk').checked, data: { 'Doc ref no.': $('qfRef').value, 'Source file / link': $('qfLink').value, Notes: $('qfNote').value } };
        rpc('crm_prquote', p).then(function (r) { toast('Quote ' + r.id + ' saved'); closeDialog(); S.quotes = null; return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
      if ($('qfDel')) $('qfDel').onclick = function () {
        if (!window.confirm('Delete quote ' + q.id + '?')) return;
        rpc('crm_prquote', { id: q.id, 'delete': true }).then(function () { toast('Quote ' + q.id + ' deleted'); closeDialog(); S.quotes = null; return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
      if ($('qfSupNew')) $('qfSupNew').onclick = function () { supplierForm({}); };
    });
  }

  /* ---------- suppliers ---------- */
  function drawSup() {
    var w = words(S.sq), list = (S.lib.suppliers || []).filter(function (s) { return !w.length || hit([s.id, s.name, s.country, s.specialty, s.contact, s.email, s.phone].join(' '), w); });
    $('main').innerHTML = '<div class="bar"><input id="sQ" type="search" placeholder="Search supplier, country, specialty…" value="' + esc(S.sq) + '">' + (writer() ? '<button class="btn" id="sNew">+ Supplier</button>' : '') + '</div>' +
      '<div class="tbl"><table><thead><tr><th>ID</th><th>Supplier</th><th>Country</th><th>Specialty</th><th>Contact</th><th>Email</th><th>Phone / WhatsApp</th><th class="r">Quotes</th></tr></thead><tbody>' +
      list.map(function (s) { return '<tr' + (writer() ? ' class="click" data-s="' + esc(s.id) + '"' : '') + '><td data-l="ID"><b>' + esc(s.id) + '</b></td><td data-l="Supplier">' + esc(s.name) + '</td><td data-l="Country">' + esc(s.country) + '</td>' +
        '<td data-l="Specialty">' + esc(s.specialty) + '</td><td data-l="Contact">' + esc(s.contact) + '</td><td data-l="Email">' + esc(s.email) + '</td><td data-l="Phone / WhatsApp">' + esc(s.phone) + '</td><td class="r" data-l="Quotes">' + (s.quotes || '') + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
    $('sQ').oninput = function () { S.sq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('sQ').selectionStart; drawSup(); $('sQ').focus(); try { $('sQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
    if ($('sNew')) $('sNew').onclick = function () { supplierForm({}); };
    document.querySelectorAll('tr[data-s]').forEach(function (tr) { tr.onclick = function () { supplierForm(list.filter(function (s) { return s.id === tr.dataset.s; })[0] || {}); }; });
  }
  function supplierForm(s) {
    var f = function (id, label, v, full) { return '<div' + (full ? ' class="full"' : '') + '><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + esc(v || '') + '"></div>'; };
    dialog('<h2>' + (s.id ? esc(s.id) + ' ' + esc(s.name) : 'New supplier') + '</h2><div class="grid">' + f('sfName', 'Supplier', s.name, true) + f('sfCountry', 'Country', s.country) +
      f('sfSpec', 'Specialty', s.specialty, true) + f('sfContact', 'Contact', s.contact) + f('sfEmail', 'Email', s.email) + f('sfPhone', 'Phone / WhatsApp', s.phone) + '</div>' +
      '<p class="s">Contacts only as printed on the supplier\'s documents or given by QS.</p><button class="btn pri" id="sfSave">Save supplier</button>', function () {
      $('sfSave').onclick = function () {
        rpc('crm_prsupplier', { id: s.id || '', name: $('sfName').value, country: $('sfCountry').value, specialty: $('sfSpec').value, contact: $('sfContact').value, email: $('sfEmail').value, phone: $('sfPhone').value })
          .then(function (r) { toast(r.id + ' saved'); closeDialog(); return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }

  /* ---------- ARZA SOR (live from the build-ups), log ---------- */
  function needSor(then) { if (S.sor) return then(); $('main').innerHTML = '<p class="s">Loading…</p>'; rpc('crm_prsor').then(function (d) { S.sor = d; then(); }).catch(function (e) { toast(errMsg(e), true); }); }
  function drawSor() {
    needSor(function () {
      needBus(function () {
        var bu = {}; (S.bus.bu || []).forEach(function (b) { bu[b.code] = b; });
        var w = words(S.oq), list = S.sor.sor.filter(function (r) { return !w.length || hit([r.code, r.trade, r.description, r.ssor_ref].join(' '), w); });
        $('main').innerHTML = '<div class="bar"><input id="oQ" type="search" placeholder="Search code, trade, description, SSOR ref…" value="' + esc(S.oq || '') + '"></div>' +
          '<div class="tbl"><table><thead><tr><th>Code</th><th>Trade</th><th>Description</th><th>Unit</th><th class="r">Net cost B$</th><th class="r">All-in B$</th><th>SSOR ref</th></tr></thead><tbody>' +
          list.slice(0, 500).map(function (r) { var b = bu[r.code];
            return '<tr' + (b ? ' class="click" data-bu="' + esc(r.code) + '"' : '') + '><td data-l="Code"><b>' + esc(r.code) + '</b></td><td data-l="Trade">' + esc(r.trade) + '</td><td data-l="Description">' + esc(r.description) +
              (b ? '' : '<div class="s">no build-up: fixed as loaded</div>') + '</td><td data-l="Unit">' + esc(r.unit) + '</td>' +
              '<td class="r" data-l="Net cost B$">' + money(r.net_cost) + '</td><td class="r" data-l="All-in B$"><b>' + money(r.all_in) + '</b>' + (b ? buFlags(b) : '') + '</td><td data-l="SSOR ref">' + esc(r.ssor_ref) + '</td></tr>'; }).join('') +
          '</tbody></table></div><p class="s">' + Math.min(list.length, 500) + ' of ' + list.length + ' rates. Rates with a build-up follow it: net cost = direct cost used, all-in = with the library overhead and profit. Click one to see its build-up.</p>';
        $('oQ').oninput = function () { S.oq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('oQ').selectionStart; drawSor(); $('oQ').focus(); try { $('oQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
        document.querySelectorAll('tr[data-bu]').forEach(function (tr) { tr.onclick = function () { openBu(tr.dataset.bu); }; });
      });
    });
  }
  function logTable(list) {
    if (!list.length) return '<p class="s">No price changes recorded.</p>';
    return '<div class="tbl"><table><thead><tr><th>Date</th><th>Code</th><th>Item</th><th class="r">Old B$</th><th class="r">New B$</th><th>Source</th><th>By</th><th>Note</th></tr></thead><tbody>' +
      list.map(function (l) { return '<tr><td data-l="Date">' + esc(l.on_text || String(l.at).slice(0, 10)) + '</td><td data-l="Code">' + esc(l.code) + '</td><td data-l="Item">' + esc(l.item) + (l.unit ? ' (' + esc(l.unit) + ')' : '') + '</td>' +
        '<td class="r" data-l="Old B$">' + money(l.old_price) + '</td><td class="r" data-l="New B$"><b>' + money(l.new_price) + '</b></td><td data-l="Source">' + esc(l.source) + (safeUrl(l.link) ? ' <a href="' + esc(safeUrl(l.link)) + '" target="_blank" rel="noopener noreferrer">link</a>' : '') + '</td>' +
        '<td data-l="By">' + esc(l.by_name) + '</td><td data-l="Note">' + esc(l.note) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function drawLog() { needSor(function () { $('main').innerHTML = '<h3>Price log (latest 300)</h3>' + logTable(S.sor.log); }); }

  /* ---------- v5.1.0: build-ups ---------- */
  function needBus(then) { if (S.bus) return then(); $('main').innerHTML = '<p class="s">Loading…</p>'; rpc('crm_prbus').then(function (d) { S.bus = d; then(); }).catch(function (e) { toast(errMsg(e), true); }); }
  function pct(f) { return f === null || f === undefined || f === '' ? '' : String(Math.round(Number(f) * 10000) / 100); }
  function frac(v) { v = String(v == null ? '' : v).replace('%', '').trim(); return v === '' ? '' : Number(v) / 100; }
  function movePct(b) { if (!b.moved_from || b.rate == null) return ''; var d = (b.rate - b.moved_from) / b.moved_from * 100; return (d > 0 ? '+' : '') + d.toFixed(1) + '%'; }
  function buFlags(b) {
    var o = '';
    if (b.err) o += ' <span class="b red" title="' + esc(b.err) + '">error</span>';
    if (b.moved_from !== null && b.moved_from !== undefined) o += ' <span class="b amb" title="Was B$ ' + money(b.moved_from) + ' when last checked">moved ' + esc(movePct(b)) + '</span>';
    if (b.weak) o += ' <span class="b grey" title="' + b.weak + ' line(s) use a price that is missing, over 12 months old or Conf. C">' + b.weak + ' weak</span>';
    return o;
  }
  function calcNote(c, used) {
    if (!c) return '';
    var n = Array.isArray(used) ? used.length : Number(used || 0), s = '';
    if (n) s += '; used in ' + n + ' build-up(s)';
    if (c.moved) s += '; ' + c.moved + ' rate(s) moved more than 15%: check them on Build-ups';
    if (c.errors) s += '; ' + c.errors + ' build-up(s) with errors';
    return s;
  }
  function afterCalc(msg, c, then) { toast(msg + calcNote(c), !!(c && c.errors)); S.bus = null; S.sor = null; closeDialog(); return load().then(then || function () {}); }
  function markup() { var st = (S.bus && S.bus.settings) || { oh: 0.05, pr: 0.05 }; return 'Overhead ' + pct(st.oh) + '% · profit ' + pct(st.pr) + '%'; }
  function drawBu() {
    needBus(function () {
      var all = S.bus.bu || [], w = words(S.bq), trades = uniq(all.map(function (b) { return b.trade; }));
      var moved = all.filter(function (b) { return b.moved_from !== null && b.moved_from !== undefined; }).length, errs = all.filter(function (b) { return b.err; }).length;
      var list = all.filter(function (b) {
        if (S.bt && b.trade !== S.bt) return false;
        if (S.bf === 'moved' && (b.moved_from === null || b.moved_from === undefined)) return false;
        if (S.bf === 'err' && !b.err) return false;
        if (S.bf === 'weak' && !b.weak) return false;
        if (S.bf === 'subcon' && !(Number(b.subcon) > 0)) return false;
        return !w.length || hit([b.code, b.trade, b.description, b.unit, b.source].join(' '), w);
      });
      var c = S.bus.calc;
      $('main').innerHTML = '<div class="tiles">' + tile(all.length, 'build-ups', '') + tile(moved, 'moved more than 15%, not checked', moved ? 'amb' : 'ok') +
        tile(errs, 'with errors', errs ? 'red' : 'ok') + tile(all.filter(function (b) { return b.weak; }).length, 'use a weak price', '') + '</div>' +
        (all.length ? '' : '<div class="note w">No build-ups yet.' + (writer() ? ' Load masterlist v4 again on the <b>Load</b> tab (tick "Replace everything") to bring the Build-ups, Outputs and Labour &amp; Plant tabs in.' : '') + '</div>') +
        '<div class="bar"><input id="bQ" type="search" placeholder="Search code, description, source…" value="' + esc(S.bq) + '">' +
        '<select id="bT"><option value="">All trades</option>' + trades.map(function (t) { return '<option' + (t === S.bt ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>' +
        '<select id="bF">' + [['', 'All'], ['moved', 'Moved > 15%'], ['err', 'With errors'], ['weak', 'Weak price'], ['subcon', 'Sub-contract quote']]
          .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.bf ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
        (writer() ? '<button class="pill" id="bMk" type="button">' + esc(markup()) + ' ✎</button><button class="btn" id="bNew">+ Build-up</button>' +
          (moved ? '<button class="btn" id="bAck">All moved rates checked</button>' : '') + '<button class="btn" id="bRe">Recalculate</button>'
          : '<span class="pill">' + esc(markup()) + '</span>') + '</div>' +
        '<div class="tbl"><table><thead><tr><th>Code</th><th>Trade</th><th>Description</th><th>Unit</th><th class="r">Lines</th><th class="r">Direct cost used B$</th><th class="r">All-in B$</th><th>Check</th></tr></thead><tbody>' +
        list.slice(0, 500).map(function (b) {
          return '<tr class="click" data-bu="' + esc(b.code) + '"><td data-l="Code"><b>' + esc(b.code) + '</b></td><td data-l="Trade">' + esc(b.trade) + '</td>' +
            '<td data-l="Description">' + esc(b.description) + (b.source ? '<div class="s">' + esc(b.source) + '</div>' : '') + '</td><td data-l="Unit">' + esc(b.unit) + '</td>' +
            '<td class="r" data-l="Lines">' + esc(b.lines) + '</td><td class="r" data-l="Direct cost used B$">' + money(b.used) + (Number(b.subcon) > 0 ? '<div class="s">sub-contract quote</div>' : '') + '</td>' +
            '<td class="r" data-l="All-in B$"><b>' + money(b.rate) + '</b></td><td data-l="Check">' + buFlags(b) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="s">' + Math.min(list.length, 500) + ' of ' + list.length + ' build-ups. All-in = direct cost used + overhead + profit (library mark-up unless the build-up has its own).' +
        (c ? ' Last recalculated ' + esc(c.at) + (c.why ? ' (' + esc(c.why) + ')' : '') + '.' : '') + '</p>';
      $('bQ').oninput = function () { S.bq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('bQ').selectionStart; drawBu(); $('bQ').focus(); try { $('bQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
      $('bT').onchange = function () { S.bt = this.value; drawBu(); };
      $('bF').onchange = function () { S.bf = this.value; drawBu(); };
      if ($('bMk')) $('bMk').onclick = settingsForm;
      if ($('bNew')) $('bNew').onclick = function () { buEditor(null); };
      if ($('bAck')) $('bAck').onclick = function () {
        if (!window.confirm('Mark all ' + moved + ' moved rates as checked? Each one\'s current rate becomes its new base for the 15% check.')) return;
        rpc('crm_prack', { all: true }).then(function (r) { toast(r.checked + ' rate(s) checked'); S.bus = null; return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
      if ($('bRe')) $('bRe').onclick = function () { this.disabled = true; rpc('crm_prrecalc').then(function (r) { afterCalc('Recalculated ' + r.build_ups + ' build-ups', r); }).catch(function (e) { toast(errMsg(e), true); }); };
      document.querySelectorAll('tr[data-bu]').forEach(function (tr) { tr.onclick = function () { openBu(tr.dataset.bu); }; });
    });
  }
  function settingsForm() {
    var st = S.bus.settings || {};
    dialog('<h2>Library mark-up</h2><div class="grid"><div><label for="stOh">Overhead (head office) %</label><input id="stOh" class="p" inputmode="decimal" value="' + esc(pct(st.oh)) + '"></div>' +
      '<div><label for="stPr">Profit %</label><input id="stPr" class="p" inputmode="decimal" value="' + esc(pct(st.pr)) + '"></div></div>' +
      '<p class="s">Applies to every build-up without its own mark-up: all-in = direct cost used x (1 + overhead) x (1 + profit). Rates that move more than 15% are flagged.</p>' +
      '<button class="btn pri" id="stSave">Save and recalculate</button>', function () {
      $('stSave').onclick = function () {
        rpc('crm_prsettings', { oh: frac($('stOh').value), pr: frac($('stPr').value) }).then(function (r) { afterCalc('Mark-up saved', r.calc); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function openBu(code) {
    rpc('crm_prbu', { code: code }).then(function (d) {
      var b = d.bu, st = d.settings || {}, oh = b.oh == null ? st.oh : b.oh, pr = b.pr == null ? st.pr : b.pr;
      var html = '<h2>' + esc(b.code) + ' · ' + esc(b.description) + '</h2>' +
        (b.err ? '<div class="note bad">' + esc(b.err) + '</div>' : '') +
        (b.moved_from != null ? '<div class="note w">Rate moved ' + esc(movePct(b)) + ': B$ ' + money(b.moved_from) + ' when last checked, now B$ ' + money(b.rate) + (b.moved_at ? ' (since ' + esc(b.moved_at) + ')' : '') + '.' +
          (writer() ? ' <button class="btn" id="buAck">Checked: keep the new rate</button>' : '') + '</div>' : '') +
        '<div class="kv"><div><span>All-in rate</span><b>B$ ' + money(b.rate) + ' / ' + esc(b.unit) + '</b></div><div><span>Trade</span>' + esc(b.trade || '—') + '</div>' +
        '<div><span>Source</span>' + esc(b.source || '—') + '</div><div><span>Mark-up</span>OH ' + pct(oh) + '%' + (b.oh == null ? ' (library)' : ' (own)') + ' · profit ' + pct(pr) + '%' + (b.pr == null ? ' (library)' : ' (own)') + '</div>' +
        '<div><span>Last change</span>' + esc(b.updated_by || '—') + ' · ' + esc(b.updated_at) + '</div>' +
        (d.used_in.length ? '<div><span>Used in</span>' + d.used_in.map(function (c) { return '<a href="#" data-go="' + esc(c) + '">' + esc(c) + '</a>'; }).join(', ') + '</div>' : '') + '</div>' +
        '<div class="tbl"><table class="lp"><thead><tr><th>Code</th><th>Type</th><th>Resource / description</th><th class="r">Qty / unit</th><th>Unit</th><th class="r">Price B$</th><th class="r">Amount B$</th><th>Basis</th></tr></thead><tbody>' +
        d.lines.map(function (l) {
          var tag = l.src === 'build-up' ? ' <span class="b grey">build-up</span>' : l.src === 'resource' ? ' ' + (l.conf ? '<span class="c c' + esc(l.conf) + '">' + esc(l.conf) + '</span>' : '') + ageBadge(l.age) : ' <span class="b grey">fixed</span>';
          var plain = /^-?\d+(\.\d+)?$/.test(String(l.qty_expr).replace(/^=/, ''));
          return '<tr' + (l.res && l.src !== 'fixed' ? ' class="click" data-line="' + esc(l.res) + '" data-src="' + esc(l.src) + '"' : '') + '><td><b>' + esc(l.res) + '</b></td><td>' + esc(l.kind) + '</td>' +
            '<td style="white-space:normal">' + esc(l.name || l.description) + tag + (l.err ? '<div class="e">' + esc(l.err) + '</div>' : '') + '</td>' +
            '<td class="r">' + (l.qty == null ? '—' : esc(+Number(l.qty).toFixed(6))) + (plain ? '' : '<div class="f">' + esc(l.qty_expr) + '</div>') + '</td><td>' + esc(l.unit) + '</td>' +
            '<td class="r">' + money(l.price) + '</td><td class="r">' + money(l.amount) + '</td><td class="s" style="white-space:normal">' + esc(l.basis) + '</td></tr>';
        }).join('') +
        '<tr class="tot"><td colspan="6">Direct cost (built up)</td><td class="r">' + money(b.direct) + '</td><td></td></tr>' +
        (Number(b.subcon) > 0 ? '<tr><td colspan="6">Sub-contract quote per ' + esc(b.unit) + ' (used instead of the build-up)</td><td class="r">' + money(b.subcon) + '</td><td></td></tr>' : '') +
        '<tr class="tot"><td colspan="6">Direct cost used</td><td class="r">' + money(b.used) + '</td><td></td></tr>' +
        '<tr><td colspan="6">Add overhead ' + pct(oh) + '%</td><td class="r">' + money(b.oh_amt) + '</td><td></td></tr>' +
        '<tr><td colspan="6">Add profit ' + pct(pr) + '%</td><td class="r">' + money(b.pr_amt) + '</td><td></td></tr>' +
        '<tr class="all"><td colspan="6">ALL-IN RATE per ' + esc(b.unit) + '</td><td class="r">' + money(b.rate) + '</td><td></td></tr></tbody></table></div>' +
        (b.weak ? '<p class="s">' + b.weak + ' line(s) use a price that is missing, over 12 months old or Conf. C: refresh those first for a firmer rate.</p>' : '') +
        (writer() ? '<button class="btn pri" id="buEdit">Edit build-up</button>' : '') +
        '<h3>Rate log</h3>' + logTable(d.log);
      dialog(html, function () {
        if ($('buAck')) $('buAck').onclick = function () { rpc('crm_prack', { code: b.code }).then(function () { toast(b.code + ' checked'); S.bus = null; closeDialog(); return load().then(function () { openBu(b.code); }); }).catch(function (e) { toast(errMsg(e), true); }); };
        if ($('buEdit')) $('buEdit').onclick = function () { buEditor(d); };
        document.querySelectorAll('#dlgBody a[data-go]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); openBu(a.dataset.go); }; });
        document.querySelectorAll('#dlgBody tr[data-line]').forEach(function (tr) { tr.onclick = function () { if (tr.dataset.src === 'build-up') openBu(tr.dataset.line); else openItem(tr.dataset.line); }; });
      });
    }).catch(function (e) { toast(errMsg(e), true); });
  }
  function lineRow(l, i) {
    var v = function (x) { return esc(x == null ? '' : x); };
    return '<tr data-i="' + i + '"><td class="n">' + (i + 1) + '</td><td><input class="lr" list="buCodes" value="' + v(l.res) + '" style="width:80px" aria-label="Code"></td>' +
      '<td><select class="lk" aria-label="Type">' + ['', 'Labour', 'Material', 'Plant', 'Sub-analysis', 'Subcontract', 'Allowance', 'Other'].map(function (k) { return '<option' + (k === (l.kind || '') ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></td>' +
      '<td><input class="ld" value="' + v(l.description || l.name) + '" style="min-width:180px" aria-label="Description"></td>' +
      '<td><input class="lq" value="' + v(l.qty_expr) + '" style="width:150px" aria-label="Qty per unit" placeholder="1/PAINT_OUT"></td>' +
      '<td><input class="lu" value="' + v(l.unit) + '" style="width:56px" aria-label="Unit"></td>' +
      '<td><input class="lf" inputmode="decimal" value="' + v(l.fixed_price) + '" style="width:80px" aria-label="Fixed price" placeholder="library"></td>' +
      '<td><input class="lb" value="' + v(l.basis) + '" style="min-width:120px" aria-label="Basis"></td><td><button type="button" class="x" title="Remove line">×</button></td></tr>';
  }
  function buEditor(d) {
    var b = d ? d.bu : { code: '', trade: S.bt || '', description: '', unit: '', source: '', subcon: 0, oh: null, pr: null };
    var lines = d ? d.lines.map(function (l) { return { res: l.res, kind: l.kind, description: l.description, qty_expr: l.qty_expr, unit: l.unit, fixed_price: l.fixed_price, basis: l.basis }; }) : [{}, {}, {}];
    var res = S.lib.resources || [], bus = (S.bus && S.bus.bu) || [], keys = (S.bus && S.bus.outputs) || [];
    var byCode = {}; res.forEach(function (r) { byCode[r.code] = { name: r.name, unit: r.unit }; }); bus.forEach(function (x) { byCode[x.code] = { name: x.description, unit: x.unit, bu: true }; });
    dialog('<h2>' + (d ? 'Edit ' + esc(b.code) : 'New build-up') + '</h2><div class="grid">' +
      '<div><label for="beCode">Code</label><input id="beCode" value="' + esc(b.code) + '"' + (d ? ' readonly' : ' placeholder="e.g. TI-012"') + '></div>' +
      '<div><label for="beTrade">Trade</label><input id="beTrade" list="beTrades" value="' + esc(b.trade) + '"></div>' +
      '<div class="full"><label for="beDesc">Description</label><input id="beDesc" value="' + esc(b.description) + '"></div>' +
      '<div><label for="beUnit">Unit</label><input id="beUnit" value="' + esc(b.unit) + '"></div>' +
      '<div><label for="beSub">Sub-contract quote per unit (0 = use the build-up)</label><input id="beSub" class="p" inputmode="decimal" value="' + esc(b.subcon || 0) + '"></div>' +
      '<div><label for="beOh">Own overhead % (blank = library ' + pct(S.bus.settings.oh) + '%)</label><input id="beOh" class="p" inputmode="decimal" value="' + esc(pct(b.oh)) + '"></div>' +
      '<div><label for="bePr">Own profit % (blank = library ' + pct(S.bus.settings.pr) + '%)</label><input id="bePr" class="p" inputmode="decimal" value="' + esc(pct(b.pr)) + '"></div>' +
      '<div class="full"><label for="beSrc">Source</label><input id="beSrc" value="' + esc(b.source) + '" placeholder="e.g. T19 Rate Analysis, site output study"></div></div>' +
      '<datalist id="beTrades">' + uniq(bus.map(function (x) { return x.trade; })).map(function (t) { return '<option value="' + esc(t) + '">'; }).join('') + '</datalist>' +
      '<datalist id="buCodes">' + res.map(function (r) { return '<option value="' + esc(r.code) + '">' + esc(r.name) + '</option>'; }).join('') +
        bus.filter(function (x) { return x.code !== b.code; }).map(function (x) { return '<option value="' + esc(x.code) + '">' + esc(x.description) + ' (build-up)</option>'; }).join('') + '</datalist>' +
      '<h3>Lines per ' + esc(b.unit || 'unit') + '</h3><div class="tbl"><table class="lp ed"><thead><tr><th></th><th>Code</th><th>Type</th><th>Resource / description</th><th>Qty / unit</th><th>Unit</th><th>Fixed price</th><th>Basis</th><th></th></tr></thead>' +
      '<tbody id="beLines">' + lines.map(lineRow).join('') + '</tbody></table></div><button type="button" class="btn" id="beAdd">+ Line</button>' +
      '<p class="s">Code: a resource, or another build-up (its direct cost used is taken). Leave the fixed price blank to use the library price; give one only for a one-off item without a code. ' +
      'Qty / unit: a number or a formula over the Outputs keys, e.g. <span class="f">1/PAINT_OUT</span>, <span class="f">BRICKS*(1+BWASTE)</span>' +
      (keys.length ? ' (' + keys.length + ' keys on the Outputs tab)' : '') + '. Saving recalculates the rate and every build-up that uses it.</p>' +
      '<button class="btn pri" id="beSave">Save build-up</button>' + (d ? ' <button class="btn" id="beDel">Delete</button>' : ''), function () {
      var tb = $('beLines');
      function bindRows() {
        tb.querySelectorAll('tr').forEach(function (tr, i) {
          tr.querySelector('.n').textContent = i + 1;
          tr.querySelector('.x').onclick = function () { tr.remove(); bindRows(); };
          tr.querySelector('.lr').onchange = function () { var c = this.value.trim().toUpperCase(), r = byCode[c]; this.value = c; if (!r) return;
            if (!tr.querySelector('.ld').value) tr.querySelector('.ld').value = r.name; if (!tr.querySelector('.lu').value) tr.querySelector('.lu').value = r.unit;
            if (r.bu && !tr.querySelector('.lk').value) tr.querySelector('.lk').value = 'Sub-analysis'; };
        });
      }
      bindRows();
      $('beAdd').onclick = function () { tb.insertAdjacentHTML('beforeend', lineRow({}, tb.children.length)); bindRows(); };
      $('beSave').onclick = function () {
        var ls = [];
        tb.querySelectorAll('tr').forEach(function (tr) {
          var l = { res: tr.querySelector('.lr').value.trim().toUpperCase(), kind: tr.querySelector('.lk').value, description: tr.querySelector('.ld').value.trim(),
            qty_expr: tr.querySelector('.lq').value.trim(), unit: tr.querySelector('.lu').value.trim(), fixed_price: tr.querySelector('.lf').value.trim(), basis: tr.querySelector('.lb').value.trim() };
          if (l.res || l.description || l.qty_expr || l.fixed_price) ls.push(l);
        });
        var code = $('beCode').value.trim().toUpperCase();
        rpc('crm_prbusave', { code: code, 'new': !d, trade: $('beTrade').value, description: $('beDesc').value, unit: $('beUnit').value, source: $('beSrc').value,
          subcon: $('beSub').value || 0, oh: frac($('beOh').value), pr: frac($('bePr').value), lines: ls })
          .then(function (r) { afterCalc(r.code + ' saved: B$ ' + money(r.rate) + ' / ' + r.unit, r.calc, function () { openBu(r.code); }); })
          .catch(function (e) { toast(errMsg(e), true); });
      };
      if ($('beDel')) $('beDel').onclick = function () {
        if (!window.confirm('Delete build-up ' + b.code + ' and its ARZA SOR rate?')) return;
        rpc('crm_prbusave', { code: b.code, 'delete': true }).then(function () { toast(b.code + ' deleted'); S.bus = null; S.sor = null; closeDialog(); return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }

  /* ---------- v5.1.0: Outputs ---------- */
  function drawOut() {
    needBus(function () {
      var all = S.bus.outputs || [], w = words(S.kq), grp = '', list = all.filter(function (o) { return !w.length || hit([o.key, o.parameter, o.unit, o.grp, o.used_in, o.note].join(' '), w); });
      var errs = all.filter(function (o) { return o.err; }).length;
      $('main').innerHTML = (errs ? '<div class="note bad">' + errs + ' key(s) cannot be worked out: see the red lines.</div>' : '') +
        '<div class="bar"><input id="kQ" type="search" placeholder="Search key, parameter, used in…" value="' + esc(S.kq) + '">' + (writer() ? '<button class="btn" id="kNew">+ Key</button>' : '') + '</div>' +
        '<div class="tbl"><table><thead><tr><th>Key</th><th>Parameter</th><th class="r">Value</th><th>Unit</th><th>Formula</th><th>Used in</th></tr></thead><tbody>' +
        list.map(function (o) {
          var head = o.grp && o.grp !== grp ? '<tr class="tot"><td colspan="6">' + esc(o.grp) + '</td></tr>' : ''; grp = o.grp || grp;
          var plain = /^-?\d+(\.\d+)?$/.test(String(o.expr).trim());
          return head + '<tr' + (writer() ? ' class="click" data-k="' + esc(o.key) + '"' : '') + '><td data-l="Key"><b>' + esc(o.key) + '</b></td><td data-l="Parameter">' + esc(o.parameter) + (o.note ? '<div class="s">' + esc(o.note) + '</div>' : '') + '</td>' +
            '<td class="r" data-l="Value"><b>' + (o.value == null ? '—' : esc(+Number(o.value).toFixed(6))) + '</b></td><td data-l="Unit">' + esc(o.unit) + '</td>' +
            '<td data-l="Formula">' + (plain ? '' : '<span class="f">' + esc(o.expr) + '</span>') + (o.err ? '<div class="e">' + esc(o.err) + '</div>' : '') + '</td><td data-l="Used in" class="s">' + esc(o.used_in) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="s">' + list.length + ' of ' + all.length + ' keys. Outputs are the production and consumption figures the build-ups divide or multiply by (e.g. m2 painted per litre). Changing one recalculates every build-up that uses it.</p>';
      $('kQ').oninput = function () { S.kq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('kQ').selectionStart; drawOut(); $('kQ').focus(); try { $('kQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
      if ($('kNew')) $('kNew').onclick = function () { outForm(null); };
      document.querySelectorAll('tr[data-k]').forEach(function (tr) { tr.onclick = function () { outForm(all.filter(function (o) { return o.key === tr.dataset.k; })[0]); }; });
    });
  }
  function outForm(o) {
    var n = !o; o = o || { key: '', parameter: '', unit: '', grp: '', expr: '', note: '' };
    dialog('<h2>' + (n ? 'New Outputs key' : 'Key ' + esc(o.key)) + '</h2><div class="grid">' +
      '<div><label for="okKey">Key</label><input id="okKey" value="' + esc(o.key) + '"' + (n ? ' placeholder="e.g. TILE_OUT"' : ' readonly') + '></div>' +
      '<div><label for="okGrp">Group</label><input id="okGrp" list="okGrps" value="' + esc(o.grp) + '"></div>' +
      '<div class="full"><label for="okPar">Parameter</label><input id="okPar" value="' + esc(o.parameter) + '" placeholder="e.g. Floor tiling output per tiler-day"></div>' +
      '<div><label for="okUnit">Unit</label><input id="okUnit" value="' + esc(o.unit) + '"></div>' +
      '<div><label for="okExpr">Value (number or formula)</label><input id="okExpr" value="' + esc(o.expr) + '" placeholder="12 or WALL_H*2"></div>' +
      '<div class="full"><label for="okNote">Note / basis</label><input id="okNote" value="' + esc(o.note) + '"></div></div>' +
      '<datalist id="okGrps">' + uniq((S.bus.outputs || []).map(function (x) { return x.grp; })).map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>' +
      (o.value != null ? '<p class="s">Now ' + esc(+Number(o.value).toFixed(6)) + ' ' + esc(o.unit) + '. Used in: ' + esc(o.used_in || '—') + '.</p>' : '') +
      '<p class="s">A formula may use other keys (without k_), + - * / ^, brackets and ROUND, ROUNDUP, ROUNDDOWN, MAX, MIN, ABS, SQRT, INT, PI().</p>' +
      '<button class="btn pri" id="okSave">Save and recalculate</button>' + (n ? '' : ' <button class="btn" id="okDel">Delete</button>'), function () {
      $('okSave').onclick = function () {
        rpc('crm_proutput', { key: $('okKey').value, 'new': n, expr: $('okExpr').value, parameter: $('okPar').value, unit: $('okUnit').value, grp: $('okGrp').value, note: $('okNote').value })
          .then(function (r) { afterCalc(r.key + ' = ' + (+Number(r.value).toFixed(6)), r.calc); }).catch(function (e) { toast(errMsg(e), true); });
      };
      if ($('okDel')) $('okDel').onclick = function () {
        if (!window.confirm('Delete key ' + o.key + '?')) return;
        rpc('crm_proutput', { key: o.key, 'delete': true }).then(function () { toast(o.key + ' deleted'); S.bus = null; closeDialog(); return load(); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }

  /* ---------- v5.1.0: Labour & Plant ---------- */
  var LPSEC = { A: 'A. Working time', B: 'B. On-costs per worker per month (B$)', C: 'C. Labour', D: 'D. Site staff', E: 'E. Fuel (B$ per litre)', F: 'F. Plant' };
  function num(v, d) { return v == null || v === '' ? '—' : esc(+Number(v).toFixed(d == null ? 4 : d)); }
  function drawLp() {
    needBus(function () {
      var P = S.bus.lp_params || [], I = S.bus.lp_items || [], k = S.bus.lp_calc || {}, w = writer();
      var secs = uniq(P.map(function (x) { return x.section; }));
      var prow = function (x) { return '<tr' + (w ? ' class="click" data-p="' + esc(x.key) + '"' : '') + '><td><b>' + esc(x.key) + '</b></td><td style="white-space:normal">' + esc(x.label) + '</td><td class="r"><b>' + num(x.value) + '</b></td><td>' + esc(x.unit) + '</td><td class="s" style="white-space:normal">' + esc(x.basis) + '</td></tr>'; };
      var irow = function (x, cols) { return '<tr' + (w ? ' class="click" data-it="' + esc(x.code) + '"' : '') + '><td><b>' + esc(x.code) + '</b></td><td style="white-space:normal">' + esc(x.name) + '</td>' +
        cols.map(function (c) { return '<td class="r">' + (c === 'fuel' ? esc(x.fuel) : c === 'b' && x.kind === 'L' && x.b == null ? '<span class="s">' + num(k.oncost, 2) + ' (B)</span>' : num(x[c], c === 'c' && x.kind === 'ST' ? 4 : 2)) + '</td>'; }).join('') +
        '<td class="r"><b>' + money(x.rate) + '</b></td><td class="s" style="white-space:normal">' + esc(x.basis) + '</td></tr>'; };
      var it = function (kind, title, heads, cols, unit) { var l = I.filter(function (x) { return x.kind === kind; }); if (!l.length) return '';
        return '<h3>' + title + '</h3><div class="tbl"><table class="lp"><thead><tr><th>Code</th><th>Description</th>' + heads.map(function (h) { return '<th class="r">' + h + '</th>'; }).join('') +
          '<th class="r">' + unit + '</th><th>Basis</th></tr></thead><tbody>' + l.map(function (x) { return irow(x, cols); }).join('') + '</tbody></table></div>'; };
      $('main').innerHTML = (P.length || I.length ? '' : '<div class="note w">Labour &amp; Plant is empty.' + (w ? ' Load masterlist v4 again (Replace everything) to bring it in.' : '') + '</div>') +
        '<div class="tiles">' + tile(num(k.pdy, 1), 'productive days a year', '') + tile(num(k.pdy != null && k.hpd != null ? k.pdy * k.hpd : null, 1), 'productive hours a year', '') +
        tile(num(k.oncost, 2), 'on-costs B$ / month', '') + tile(num(k.mdh, 1), 'hours in a man-day', '') + '</div>' +
        secs.map(function (s) { return '<h3>' + esc(LPSEC[s] || ('Section ' + s)) + '</h3><div class="tbl"><table class="lp"><thead><tr><th>Key</th><th>Item</th><th class="r">Value</th><th>Unit</th><th>Basis</th></tr></thead><tbody>' +
          P.filter(function (x) { return x.section === s; }).map(prow).join('') + '</tbody></table></div>'; }).join('') +
        it('L', 'Labour: man-day rate = (basic + on-costs + statutory) x 12 / productive hours x hours in a man-day', ['Basic / month', 'On-costs / month', 'Statutory / month'], ['a', 'b', 'c'], 'B$ / man-day') +
        it('ST', 'Site staff: monthly = basic + other + basic x SPK rate', ['Basic / month', 'Other / month', 'SPK rate'], ['a', 'b', 'c'], 'B$ / month') +
        it('P', 'Plant: daily = hire + litres x fuel price + wear', ['Hire / day', 'Fuel', 'Litres / day', 'Wear / day'], ['a', 'fuel', 'litres', 'wear'], 'B$ / day') +
        (w ? '<button class="btn" id="lpNew">+ Labour, staff or plant item</button>' : '') +
        '<p class="s">Labour (L) and plant (P) rates set the price of the resource with the same code; every build-up using it is recalculated.</p>';
      document.querySelectorAll('tr[data-p]').forEach(function (tr) { tr.onclick = function () { lpParamForm(P.filter(function (x) { return x.key === tr.dataset.p; })[0]); }; });
      document.querySelectorAll('tr[data-it]').forEach(function (tr) { tr.onclick = function () { lpItemForm(I.filter(function (x) { return x.code === tr.dataset.it; })[0]); }; });
      if ($('lpNew')) $('lpNew').onclick = function () { lpItemForm(null); };
    });
  }
  function lpParamForm(x) {
    dialog('<h2>' + esc(x.key) + ' · ' + esc(x.label) + '</h2><div class="grid"><div><label for="lpV">Value' + (x.unit ? ' (' + esc(x.unit) + ')' : '') + '</label><input id="lpV" class="p" inputmode="decimal" value="' + esc(x.value) + '"></div>' +
      '<div class="full"><label for="lpB">Basis</label><input id="lpB" value="' + esc(x.basis) + '"></div></div><button class="btn pri" id="lpSave">Save and recalculate</button>', function () {
      $('lpSave').onclick = function () {
        rpc('crm_prlpsave', { param: { key: x.key, value: $('lpV').value, basis: $('lpB').value } }).then(function (r) { afterCalc(x.key + ' = ' + r.value, r.calc); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function lpItemForm(x) {
    var n = !x; x = x || { code: '', kind: 'L', name: '', basis: '' };
    var fuels = (S.bus.lp_params || []).filter(function (p) { return p.section === 'E'; });
    dialog('<h2>' + (n ? 'New labour, staff or plant item' : esc(x.code) + ' · ' + esc(x.name)) + '</h2><div class="grid">' +
      '<div><label for="liCode">Code (L.., ST.. or P..)</label><input id="liCode" value="' + esc(x.code) + '"' + (n ? '' : ' readonly') + '></div>' +
      '<div class="full"><label for="liName">Description</label><input id="liName" value="' + esc(x.name) + '"></div>' +
      '<div><label for="liA" id="liAl">Basic / month or hire / day</label><input id="liA" class="p" inputmode="decimal" value="' + esc(x.a == null ? '' : x.a) + '"></div>' +
      '<div class="lpLS"><label for="liB" id="liBl">On-costs / month (blank = section B)</label><input id="liB" class="p" inputmode="decimal" value="' + esc(x.b == null ? '' : x.b) + '"></div>' +
      '<div class="lpLS"><label for="liC" id="liCl">Statutory / month</label><input id="liC" class="p" inputmode="decimal" value="' + esc(x.c == null ? '' : x.c) + '"></div>' +
      '<div class="lpP"><label for="liFuel">Fuel</label><select id="liFuel"><option value="">— none —</option>' + fuels.map(function (p) { return '<option value="' + esc(p.key) + '"' + (p.key === x.fuel ? ' selected' : '') + '>' + esc(p.key + ' ' + p.label) + '</option>'; }).join('') + '</select></div>' +
      '<div class="lpP"><label for="liL">Litres / day</label><input id="liL" class="p" inputmode="decimal" value="' + esc(x.litres == null ? '' : x.litres) + '"></div>' +
      '<div class="lpP"><label for="liW">Wear / day</label><input id="liW" class="p" inputmode="decimal" value="' + esc(x.wear == null ? '' : x.wear) + '"></div>' +
      '<div class="full"><label for="liBasis">Basis</label><input id="liBasis" value="' + esc(x.basis) + '"></div></div>' +
      (x.rate != null ? '<p class="s">Rate now B$ ' + money(x.rate) + '.</p>' : '') + '<button class="btn pri" id="liSave">Save and recalculate</button>', function () {
      function kind() { var c = $('liCode').value.trim().toUpperCase(); return /^ST/.test(c) ? 'ST' : /^P/.test(c) ? 'P' : 'L'; }
      function show() { var k = kind();
        document.querySelectorAll('#dlgBody .lpLS').forEach(function (e) { e.hidden = k === 'P'; });
        document.querySelectorAll('#dlgBody .lpP').forEach(function (e) { e.hidden = k !== 'P'; });
        $('liAl').textContent = k === 'P' ? 'Hire / day (B$)' : 'Basic / month (B$)';
        $('liBl').textContent = k === 'ST' ? 'Other / month (B$)' : 'On-costs / month (blank = section B total)';
        $('liCl').textContent = k === 'ST' ? 'SPK rate (fraction of basic, e.g. 0.085)' : 'Statutory / month (B$)'; }
      show(); $('liCode').oninput = show;
      $('liSave').onclick = function () {
        var k = kind(), it = { code: $('liCode').value, 'new': n, name: $('liName').value, a: $('liA').value, basis: $('liBasis').value };
        if (k === 'P') { it.fuel = $('liFuel').value; it.litres = $('liL').value; it.wear = $('liW').value; } else { it.b = $('liB').value; it.c = $('liC').value; }
        rpc('crm_prlpsave', { item: it }).then(function (r) { afterCalc(r.code + ' = B$ ' + money(r.rate), r.calc); }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }

  /* ---------- v5.1.0: past tender build-ups (reference, Conf. C) ---------- */
  function drawPast() {
    if (!S.past) { $('main').innerHTML = '<p class="s">Loading…</p>'; rpc('crm_prpast').then(function (d) { S.past = d; S.pitems = null; drawPast(); }).catch(function (e) { toast(errMsg(e), true); }); return; }
    var nat = function (a, b) { return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' }); };
    var T = (S.past.tenders || []).slice().sort(function (a, b) { return nat(a.tender, b.tender); });
    if ((S.pt || S.pq) && !S.pitems) {
      rpc('crm_prpast', { tender: S.pt, q: S.pq }).then(function (d) { S.pitems = d.items; drawPast(); }).catch(function (e) { toast(errMsg(e), true); });
    }
    var items = S.pitems || [];
    $('main').innerHTML = (writer() ? '<details class="card2"' + (T.length ? '' : ' open') + '><summary><b>Load a past tender workbook</b></summary><ol class="s">' +
        '<li>Take the priced workbook from the tender folder in Dropbox (the one with the "Rate Analysis" sheet; FM OCCM files: the FMOCCM sheet).</li>' +
        '<li>If it was made by a script, open it in Excel and save it once, so the formula results are stored.</li><li>Pick it here, check the tender name and the counts, then Load. Loading the same tender again replaces it.</li></ol>' +
        '<input type="file" id="paFile" accept=".xlsx,.xlsm,.xls"><div id="paOut"></div></details>' : '') +
      '<div class="tiles">' + tile(T.length, 'tenders loaded', '') + tile(T.reduce(function (a, t) { return a + Number(t.items); }, 0), 'past items', '') +
        tile(T.reduce(function (a, t) { return a + Number(t.promoted); }, 0), 'promoted to build-ups', '') + '</div>' +
      (T.length ? '<div class="tbl"><table><thead><tr><th>Tender</th><th>Kind</th><th class="r">Items</th><th class="r">Promoted</th><th>File</th><th>Loaded</th></tr></thead><tbody>' +
        T.map(function (t) { return '<tr class="click" data-t="' + esc(t.tender) + '"' + (t.tender === S.pt ? ' style="outline:2px solid var(--pri)"' : '') + '><td data-l="Tender"><b>' + esc(t.tender) + '</b></td><td data-l="Kind">' + esc(t.kind) + '</td>' +
          '<td class="r" data-l="Items">' + esc(t.items) + '</td><td class="r" data-l="Promoted">' + esc(t.promoted || '') + '</td><td data-l="File" class="s">' + esc(t.file) + '</td><td data-l="Loaded" class="s">' + esc(t.loaded_at) + ' · ' + esc(t.loaded_by) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="s">No past tenders loaded yet.</p>') +
      '<div class="bar"><input id="pQ" type="search" placeholder="Search all past items: description, resource, tender…" value="' + esc(S.pq) + '">' +
        (S.pt ? '<span class="pill">' + esc(S.pt) + ' <a href="#" id="pClr" title="Show all tenders">×</a></span>' : '') + '</div>' +
      (S.pt || S.pq ? (S.pitems ? '<div class="tbl"><table><thead><tr><th>Tender</th><th>Item</th><th>Description</th><th>Unit</th><th class="r">Direct cost B$</th><th class="r">Rate B$</th><th class="r">Lines</th><th>Promoted</th></tr></thead><tbody>' +
        items.map(function (a) { return '<tr class="click" data-pa="' + esc(a.id) + '"><td data-l="Tender">' + esc(a.tender) + '</td><td data-l="Item">' + esc(a.item) + '</td><td data-l="Description">' + esc(a.description) + '</td>' +
          '<td data-l="Unit">' + esc(a.unit) + '</td><td class="r" data-l="Direct cost B$">' + money(a.used != null ? a.used : a.direct) + '</td><td class="r" data-l="Rate B$"><b>' + money(a.rate) + '</b></td>' +
          '<td class="r" data-l="Lines">' + (a.lines || []).length + '</td><td data-l="Promoted">' + (a.promoted_to ? '<span class="b ok">' + esc(a.promoted_to) + '</span>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="s">' + items.length + ' item(s)' + (items.length >= 200 ? ' (first 200: narrow the search)' : '') + '. Past rates are reference only (Conf. C, dated by the tender) until promoted to a library build-up.</p>'
        : '<p class="s">Loading…</p>') : '<p class="s">Pick a tender or search to see its items.</p>');
    document.querySelectorAll('tr[data-t]').forEach(function (tr) { tr.onclick = function () { S.pt = tr.dataset.t === S.pt ? '' : tr.dataset.t; S.pq = ''; S.pitems = null; drawPast(); }; });
    if ($('pClr')) $('pClr').onclick = function (e) { e.preventDefault(); S.pt = ''; S.pitems = null; drawPast(); };
    $('pQ').oninput = function () { S.pq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { S.pitems = null; var p = $('pQ').selectionStart; drawPast(); $('pQ').focus(); try { $('pQ').setSelectionRange(p, p); } catch (e) {} }, 350); };
    document.querySelectorAll('tr[data-pa]').forEach(function (tr) { tr.onclick = function () { pastItem(items.filter(function (a) { return String(a.id) === tr.dataset.pa; })[0]); }; });
    if ($('paFile')) $('paFile').onchange = function () { pastLoad(this.files[0]); };
  }
  function pastLoad(f) {
    if (!f) return;
    $('paOut').innerHTML = '<p class="s">Reading ' + esc(f.name) + '…</p>';
    needXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
      var wb = window.XLSX.read(buf, { type: 'array', cellDates: false, cellFormula: true, sheetStubs: true });
      var r = window.PricingRead.readPast(window.PricingRead.workbookCells(window.XLSX, wb), f.name);
      var nl = r.rows.reduce(function (a, x) { return a + (x.lines || []).length; }, 0);
      $('paOut').innerHTML = '<div class="grid"><div><label for="paT">Tender</label><input id="paT" value="' + esc(r.tender) + '" placeholder="e.g. T19, FM 3"></div>' +
        '<div><label>Read as</label><div>' + esc(r.kind || '—') + '</div></div></div>' +
        '<table class="mini"><tbody><tr><td>Priced items</td><td class="r"><b>' + r.rows.length + '</b></td></tr><tr><td>Resource lines</td><td class="r"><b>' + nl + '</b></td></tr></tbody></table>' +
        (r.errors.length ? '<div class="note bad">' + r.errors.map(esc).join('<br>') + '</div>' : '') +
        (r.warnings.length ? '<details class="note w"><summary>' + r.warnings.length + ' warning(s)</summary>' + r.warnings.map(esc).join('<br>') + '</details>' : '') +
        (r.errors.length || !r.rows.length ? '' : '<button class="btn pri" id="paGo">Load ' + r.rows.length + ' items</button>');
      if ($('paGo')) $('paGo').onclick = function () {
        var t = $('paT').value.trim(), was = (S.past.tenders || []).filter(function (x) { return x.tender === t; })[0];
        if (was && !window.confirm(t + ' is already loaded (' + was.items + ' items). Replace it?')) return;
        this.disabled = true;
        rpc('crm_prpastload', { tender: t, file: f.name, kind: r.kind, rows: r.rows }).then(function (d) {
          toast(d.tender + ': ' + d.items + ' past items loaded' + (d.replaced ? ' (replaced ' + d.replaced + ')' : '')); S.past = null; S.pt = d.tender; S.pq = ''; drawPast();
        }).catch(function (e) { toast(errMsg(e), true); if ($('paGo')) $('paGo').disabled = false; });
      };
    }).catch(function (e) { $('paOut').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; });
  }
  function pastItem(a) {
    if (!a) return;
    var L = a.lines || [], dt = a.data || {};
    var html = '<h2>' + esc(a.tender) + ' item ' + esc(a.item) + '</h2><p>' + esc(a.description) + '</p>' +
      '<div class="kv"><div><span>Rate</span><b>B$ ' + money(a.rate) + ' / ' + esc(a.unit) + '</b></div><div><span>Direct cost used</span>' + money(a.used != null ? a.used : a.direct) + '</div>' +
      '<div><span>File</span>' + esc(a.file) + '</div><div><span>Confidence</span><span class="c cC">C</span> past tender rate</div>' +
      Object.keys(dt).map(function (k) { return '<div><span>' + esc(k) + '</span>' + esc(dt[k]) + '</div>'; }).join('') + '</div>' +
      (L.length ? '<div class="tbl"><table class="lp"><thead><tr><th>Code</th><th>Type</th><th>Resource</th><th class="r">Qty / unit</th><th>Unit</th><th class="r">Price B$</th><th class="r">Amount B$</th><th>Basis</th></tr></thead><tbody>' +
        L.map(function (l) { return '<tr><td><b>' + esc(l.res) + '</b></td><td>' + esc(l.kind) + '</td><td style="white-space:normal">' + esc(l.description) + '</td><td class="r">' + num(l.qty) + '</td><td>' + esc(l.unit) + '</td>' +
          '<td class="r">' + money(l.price) + '</td><td class="r">' + money(l.amount) + '</td><td class="s" style="white-space:normal">' + esc(l.basis) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="s">Rate only (no resource lines in the file).</p>');
    if (writer() && L.length) html += '<div class="card2"><h3>' + (a.promoted_to ? 'Promoted to ' + esc(a.promoted_to) + ': promote again' : 'Promote to a library build-up') + '</h3><div class="grid">' +
      '<div><label for="prCode">New build-up code</label><input id="prCode" value="' + esc(a.promoted_to) + '" placeholder="e.g. TI-012"></div>' +
      '<div><label for="prTrade">Trade</label><input id="prTrade" list="prTrades"></div></div><datalist id="prTrades">' +
      uniq(((S.bus && S.bus.bu) || []).map(function (b) { return b.trade; })).map(function (t) { return '<option value="' + esc(t) + '">'; }).join('') + '</datalist>' +
      (a.promoted_to ? '<label class="chk"><input type="checkbox" id="prRep"> Replace ' + esc(a.promoted_to) + ' if it still exists</label>' : '') +
      '<p class="s">Quantities are copied as fixed numbers. Lines whose code is in the library take today\'s library price; other lines keep the past price as a fixed price. Edit the build-up afterwards to link Outputs keys.</p>' +
      '<button class="btn pri" id="prGo">Promote</button></div>';
    dialog(html, function () {
      if ($('prGo')) $('prGo').onclick = function () {
        rpc('crm_prpromote', { id: a.id, code: $('prCode').value, trade: $('prTrade').value, replace: $('prRep') ? $('prRep').checked : false })
          .then(function (r) { S.past = null; afterCalc(r.code + ' created from ' + a.tender + ' item ' + a.item + ': B$ ' + money(r.rate) + ' / ' + r.unit, r.calc, function () { setTab('bu'); openBu(r.code); }); })
          .catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }

  /* ---------- load masterlist v4 (QS / admin) ---------- */
  function drawImport() {
    if (!writer()) { setTab('res'); return; }
    var n = (S.lib.resources || []).length;
    $('main').innerHTML = '<div class="card2"><h3>Load masterlist v4</h3><ol class="s"><li>Open "ARZA Tender Pricing Masterlist - Dec 2026 v4" › File › Download › Microsoft Excel (.xlsx).</li>' +
      '<li>Pick the file here. Tabs read: Resources, Quotes, Suppliers, ARZA SOR, Build-ups, Outputs, Labour &amp; Plant, Settings, Log (by header name, header row 4).</li>' +
      '<li>Check the counts and warnings, then Load. Formula columns (best quote, stock, SSOR look-ups) are worked out here instead.</li></ol>' +
      '<input type="file" id="imFile" accept=".xlsx,.xls"><div id="imOut"></div></div>' +
      (n ? '<div class="note w">The library already holds ' + n + ' resources. Loading again replaces resources, quotes, suppliers, ARZA SOR, build-ups, Outputs and Labour &amp; Plant with the file (changes made here since are lost); the price log and past tenders are kept.</div>' : '');
    $('imFile').onchange = function () {
      var f = this.files[0]; if (!f) return;
      $('imOut').innerHTML = '<p class="s">Reading ' + esc(f.name) + '…</p>';
      needXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
        var wb = window.XLSX.read(buf, { type: 'array', cellDates: false, cellFormula: true, sheetStubs: true }), r = window.PricingRead.read(window.PricingRead.sheetsOf(window.XLSX, wb));
        var m = window.PricingRead.readModel(window.PricingRead.workbookCells(window.XLSX, wb), r.warnings);
        r.tabs.bu = m.bu; r.tabs.outputs = m.outputs; r.tabs.lp_params = m.lp_params; r.tabs.lp_items = m.lp_items; r.tabs.settings = m.settings;
        r.counts.bu = m.bu.length; r.counts.outputs = m.outputs.length; r.counts.lp_items = m.lp_items.length;
        $('imOut').innerHTML = '<table class="mini"><tbody>' + Object.keys(r.counts).map(function (k) { return '<tr><td>' + esc({ resources: 'Resources', quotes: 'Quotes', suppliers: 'Suppliers', sor: 'ARZA SOR rates', log: 'Log lines', lp: 'Labour & Plant rows', bu: 'Build-ups', outputs: 'Outputs keys', lp_items: 'Labour & Plant rates' }[k] || k) + '</td><td class="r"><b>' + r.counts[k] + '</b></td></tr>'; }).join('') + '</tbody></table>' +
          (r.errors.length ? '<div class="note bad"><b>Fix in the sheet first:</b><br>' + r.errors.map(esc).join('<br>') + '</div>' : '') +
          (r.warnings.length ? '<details class="note w"><summary>' + r.warnings.length + ' warning(s)</summary>' + r.warnings.map(esc).join('<br>') + '</details>' : '') +
          (r.errors.length ? '' : (n ? '<label class="chk"><input type="checkbox" id="imRep"> Replace everything (' + n + ' resources now)</label>' : '') + '<button class="btn pri" id="imGo">Load into the rate library</button>');
        if ($('imGo')) $('imGo').onclick = function () {
          this.disabled = true;
          rpc('crm_primport', { tabs: r.tabs, headers: r.headers, file: f.name, replace: $('imRep') ? $('imRep').checked : false })
            .then(function (d) {
              toast('Loaded ' + d.resources + ' resources, ' + d.quotes + ' quotes, ' + d.suppliers + ' suppliers, ' + d.sor + ' ARZA SOR rates' + (d.build_ups ? ', ' + d.build_ups + ' build-ups' : ''));
              var c = d.check;
              S.bus = null; S.sor = null;
              if (!(c && c.checked)) return load().then(function () { setTab('res'); });
              return load().then(function () {
                if (!$('imOut')) return;
                $('imOut').innerHTML = '<div class="note' + (c.differ.length ? ' w' : '') + '"><b>Check against the sheet:</b> ' + c.same + ' of ' + c.checked + ' build-up rates worked out here match the sheet\'s ALL-IN rate' +
                  (c.lp_checked ? '; Labour &amp; Plant ' + (c.lp_checked - c.lp_differ.length) + ' of ' + c.lp_checked + ' match' : '') + '.' +
                  (c.differ.length || c.lp_differ.length ? '<br>Different: ' + c.differ.concat(c.lp_differ).slice(0, 60).map(function (x) { return esc(x.code + ' sheet ' + money(x.sheet) + ' / here ' + money(x.library) + (x.err ? ' (' + x.err + ')' : '')); }).join('; ') : '') + '</div>';
              });
            })
            .catch(function (e) { toast(errMsg(e), true); if ($('imGo')) $('imGo').disabled = false; });
        };
      }).catch(function (e) { $('imOut').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; });
    };
  }
  var XL = null;
  function needXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (XL) return XL;
    XL = new Promise(function (ok, no) { var e = document.createElement('script'); e.src = 'vendor/xlsx-0.20.3.full.min.js'; e.onload = function () { window.XLSX ? ok(window.XLSX) : no(new Error('The Excel tools did not load')); };
      e.onerror = function () { XL = null; no(new Error('The Excel tools did not load - check the internet connection and try again.')); }; document.head.appendChild(e); });
    return XL;
  }

  /* ---------- dialog ---------- */
  function dialog(html, bind) { $('dlgBody').innerHTML = html; $('dlg').hidden = false; document.body.classList.add('noscroll'); if (bind) bind(); $('dlg').scrollTop = 0; }
  function closeDialog() { $('dlg').hidden = true; document.body.classList.remove('noscroll'); }

  /* ---------- start ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $('lgForm').onsubmit = signIn;
    $('btnOut').onclick = signOut;
    $('dlgX').onclick = closeDialog;
    $('dlg').onclick = function (e) { if (e.target === this) closeDialog(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('dlg').hidden) closeDialog(); });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.onclick = function () { setTab(b.dataset.t); }; });
    if (location.hash === '#moved' || location.hash === '#bu') { S.tab = 'bu'; S.bf = location.hash === '#moved' ? 'moved' : ''; document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === 'bu'); }); }
    $('main').addEventListener('click', function (e) { var tr = e.target.closest && e.target.closest('tr[data-code]'); if (tr) openItem(tr.dataset.code); });
    document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href="#"]'); if (a) e.preventDefault(); }, true);
    try {
      client().auth.getSession().then(function (r) { if (r.data && r.data.session) load(); else showLogin(''); });
    } catch (e) { showLogin(errMsg(e)); }
  });
})();
