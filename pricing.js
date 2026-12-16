/*
 * QS CRM v5.0.0 — Rate library page (pricing.html). Its own sign-in page for the rate library: QS / admin adopt prices, add quotes and
 * suppliers and load the masterlist; Management, project managers, Procurement and Pricing viewers (ARZA admin staff) look prices up.
 * Same Supabase sign-in as QS CRM (a user signed in there is signed in here). All data through the crm_pr* functions.
 */
(function () {
  'use strict';
  var S = { sb: null, me: null, lib: null, tab: 'res', q: '', grp: '', age: '', conf: '', quotes: null, sor: null, qq: '', qvalid: false, sq: '' };
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function money(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
  function today() { var d = new Date(Date.now() + 8 * 3600e3); return d.toISOString().slice(0, 10); }   // Brunei time
  function fdate(d) { if (!d) return ''; var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return esc(d);
    return Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1]; }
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
      S.lib = d; S.me = d.me; S.quotes = null; S.sor = null;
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
    var m = { res: drawRes, quo: drawQuotes, sup: drawSup, sor: drawSor, log: drawLog, imp: drawImport }[S.tab] || drawRes;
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
    rpc('crm_pradopt', p).then(function (r) { toast(code + ' now B$ ' + money(r.price) + ' (Conf. ' + r.conf + ')'); closeDialog(); return load(); }).catch(function (e) { toast(errMsg(e), true); });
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

  /* ---------- ARZA SOR snapshot, Labour & Plant, log ---------- */
  function needSor(then) { if (S.sor) return then(); $('main').innerHTML = '<p class="s">Loading…</p>'; rpc('crm_prsor').then(function (d) { S.sor = d; then(); }).catch(function (e) { toast(errMsg(e), true); }); }
  function drawSor() {
    needSor(function () {
      var w = words(S.oq), list = S.sor.sor.filter(function (r) { return !w.length || hit([r.code, r.trade, r.description, r.ssor_ref].join(' '), w); });
      $('main').innerHTML = '<div class="note w">ARZA SOR is a fixed copy of masterlist v4 (as loaded). The rates recalculate from the library once build-ups move in (v5.1).</div>' +
        '<div class="bar"><input id="oQ" type="search" placeholder="Search code, trade, description, SSOR ref…" value="' + esc(S.oq || '') + '"></div>' +
        '<div class="tbl"><table><thead><tr><th>Code</th><th>Trade</th><th>Description</th><th>Unit</th><th class="r">Net cost B$</th><th class="r">All-in B$</th><th>SSOR ref</th></tr></thead><tbody>' +
        list.slice(0, 500).map(function (r) { return '<tr><td data-l="Code"><b>' + esc(r.code) + '</b></td><td data-l="Trade">' + esc(r.trade) + '</td><td data-l="Description">' + esc(r.description) + '</td><td data-l="Unit">' + esc(r.unit) + '</td>' +
          '<td class="r" data-l="Net cost B$">' + money(r.net_cost) + '</td><td class="r" data-l="All-in B$"><b>' + money(r.all_in) + '</b></td><td data-l="SSOR ref">' + esc(r.ssor_ref) + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="s">' + Math.min(list.length, 500) + ' of ' + list.length + ' rates.</p>' +
        (S.sor.lp.length ? '<h3>Labour &amp; Plant (as loaded)</h3><div class="tbl"><table class="lp"><tbody>' + S.sor.lp.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '');
      $('oQ').oninput = function () { S.oq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('oQ').selectionStart; drawSor(); $('oQ').focus(); try { $('oQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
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

  /* ---------- load masterlist v4 (QS / admin) ---------- */
  function drawImport() {
    if (!writer()) { setTab('res'); return; }
    var n = (S.lib.resources || []).length;
    $('main').innerHTML = '<div class="card2"><h3>Load masterlist v4</h3><ol class="s"><li>Open "ARZA Tender Pricing Masterlist - Dec 2026 v4" › File › Download › Microsoft Excel (.xlsx).</li>' +
      '<li>Pick the file here. Tabs read: Resources, Quotes, Suppliers, ARZA SOR, Labour &amp; Plant, Log (by header name, header row 4).</li>' +
      '<li>Check the counts and warnings, then Load. Formula columns (best quote, stock, SSOR look-ups) are worked out here instead.</li></ol>' +
      '<input type="file" id="imFile" accept=".xlsx,.xls"><div id="imOut"></div></div>' +
      (n ? '<div class="note w">The library already holds ' + n + ' resources. Loading again replaces resources, quotes, suppliers and ARZA SOR with the file (price changes made here since are lost); the price log is kept.</div>' : '');
    $('imFile').onchange = function () {
      var f = this.files[0]; if (!f) return;
      $('imOut').innerHTML = '<p class="s">Reading ' + esc(f.name) + '…</p>';
      needXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
        var wb = window.XLSX.read(buf, { type: 'array', cellDates: false }), r = window.PricingRead.read(window.PricingRead.sheetsOf(window.XLSX, wb));
        $('imOut').innerHTML = '<table class="mini"><tbody>' + Object.keys(r.counts).map(function (k) { return '<tr><td>' + esc({ resources: 'Resources', quotes: 'Quotes', suppliers: 'Suppliers', sor: 'ARZA SOR rates', log: 'Log lines', lp: 'Labour & Plant rows' }[k] || k) + '</td><td class="r"><b>' + r.counts[k] + '</b></td></tr>'; }).join('') + '</tbody></table>' +
          (r.errors.length ? '<div class="note bad"><b>Fix in the sheet first:</b><br>' + r.errors.map(esc).join('<br>') + '</div>' : '') +
          (r.warnings.length ? '<details class="note w"><summary>' + r.warnings.length + ' warning(s)</summary>' + r.warnings.map(esc).join('<br>') + '</details>' : '') +
          (r.errors.length ? '' : (n ? '<label class="chk"><input type="checkbox" id="imRep"> Replace everything (' + n + ' resources now)</label>' : '') + '<button class="btn pri" id="imGo">Load into the rate library</button>');
        if ($('imGo')) $('imGo').onclick = function () {
          this.disabled = true;
          rpc('crm_primport', { tabs: r.tabs, headers: r.headers, file: f.name, replace: $('imRep') ? $('imRep').checked : false })
            .then(function (d) { toast('Loaded ' + d.resources + ' resources, ' + d.quotes + ' quotes, ' + d.suppliers + ' suppliers, ' + d.sor + ' ARZA SOR rates'); return load().then(function () { setTab('res'); }); })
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
    $('main').addEventListener('click', function (e) { var tr = e.target.closest && e.target.closest('tr[data-code]'); if (tr) openItem(tr.dataset.code); });
    document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href="#"]'); if (a) e.preventDefault(); }, true);
    try {
      client().auth.getSession().then(function (r) { if (r.data && r.data.session) load(); else showLogin(''); });
    } catch (e) { showLogin(errMsg(e)); }
  });
})();
