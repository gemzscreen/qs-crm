/*
 * QS CRM v5.0.0 — Rate library page (pricing.html). Its own sign-in page for the rate library: QS / admin adopt prices, add quotes and
 * suppliers and load the masterlist; Management, project managers, Procurement and Pricing viewers (ARZA admin staff) look prices up.
 * v5.1.0: Build-ups (rate analysis that recalculates when a price, an Outputs key, a labour / plant input or the mark-up changes; rates that
 * move more than 15% are flagged until QS checks them), live ARZA SOR, Outputs, Labour & Plant and past tender build-ups.
 * v5.2.0: tender analysis: past BQ lines with the QS CRM tender results and winning rates, and the top-50 refresh list.
 * Same Supabase sign-in as QS CRM (a user signed in there is signed in here). All data through the crm_pr* functions.
 */
/* global PageHead */
(function () {
  'use strict';
  var S = { sb: null, me: null, lib: null, tab: 'res', last: { p: 'res', r: 'sor', h: 'past' }, q: '', grp: '', age: '', conf: '', quotes: null, pkOpen: {}, sor: null, qq: '', qvalid: false, sq: '',
    bus: null, bq: '', bt: '', bf: '', oq: '', kq: '', cl: '', cq: '', csec: '', clr: null, past: null, pitems: null, pt: '', pq: '', pv: 'bu', pbq: null, top: null, tdue: false };
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function money(v) { if (v === null || v === undefined || v === '') return '—'; var n = Number(v); return isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
  function today() { var d = new Date(Date.now() + 8 * 3600e3); return d.toISOString().slice(0, 10); }   // Brunei time
  function fdate(d) { if (!d) return ''; var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return esc(d);
    return '<span class="nw">' + Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1] + '</span>'; }
  function can(p) { return !!(S.me && S.me.perms && S.me.perms.indexOf(p) >= 0); }
  function writer() { return can('pricing.write'); }
  function toast(msg, bad) { if (bad && window.BugReport) BugReport.note(msg); var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 7000 : 3500); }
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
  function signOut() { client().auth.signOut().then(function () { S.me = null; S.lib = null; showLogin(''); }); }

  /* ---------- load ---------- */
  function load() {
    return rpc('crm_prlist').then(function (d) {
      S.lib = d; S.me = d.me; S.quotes = null; S.sor = null; S.bus = null; S.past = null; S.top = null;
      $('login').hidden = true; $('app').hidden = false;
      PageHead.me(S.me);   // v5.4.0: "Welcome, <display name>" + role, page links
      document.querySelectorAll('[data-w]').forEach(function (e) { e.hidden = !writer(); });
      draw();
    }).catch(function (e) {
      var m = errMsg(e);
      if (/Not signed in|JWT|session/i.test(m)) return showLogin('');
      showLogin(m);
    });
  }
  function roleName(r) { return { admin: 'Admin', qs: 'QS', viewer: 'Management', pm: 'Project manager', proc: 'Procurement', prv: 'Pricing viewer' }[r] || r; }
  function markTab() {   // v5.12.0: the 12 tabs sit in three groups; the group of the open tab shows its row
    document.querySelectorAll('#tabs [data-t]').forEach(function (b) { b.classList.toggle('on', b.dataset.t === S.tab); });
    var g = document.querySelector('#tabs [data-t="' + S.tab + '"]').closest('.tg').dataset.g;
    document.querySelectorAll('#tabs .tg').forEach(function (d) { d.classList.toggle('on', d.dataset.g === g); });
    document.querySelectorAll('#tabs [data-tg]').forEach(function (b) { b.classList.toggle('on', b.dataset.tg === g); });
  }
  function setTab(t) { if (t !== 'past') S.pastOpen = false; S.tab = t; markTab(); draw(); }
  function draw() {
    if (S.cl) return drawClient();
    var m = { res: drawRes, bu: drawBu, out: drawOut, lp: drawLp, past: drawPast, top: drawTop, quo: drawQuotes, cap: drawCapture, sup: drawSup, sor: drawSor, log: drawLog, imp: drawImport }[S.tab] || drawRes;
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
      '<div class="bar top1"><input id="fQ" type="search" placeholder="Search code, description, source…" value="' + esc(S.q) + '">' +
      '<select id="fG"><option value="">All groups</option>' + grps.map(function (g) { return '<option' + (g === S.grp ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select>' +
      '<select id="fA">' + [['', 'Any price age'], ['ok', 'Fresh'], ['amber', 'Over 6 months'], ['red', 'Over 12 months'], ['nodate', 'No price date'], ['best', 'Has a valid quote']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.age ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select id="fC">' + [['', 'Any confidence'], ['A', 'Conf. A'], ['B', 'Conf. B'], ['C', 'Conf. C']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.conf ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      (writer() ? '<button class="btn" id="newRes">+ Resource</button>' : '') + '</div>' +
      '<div class="tbl"><table data-c="k=Code;t=Description;v=Price B$;m=Unit|Conf.|Price date"><thead><tr><th>Code</th><th>Description</th><th>Unit</th><th class="r">Price B$</th><th>Conf.</th><th>Price date</th><th class="r">Best valid quote</th><th class="r">Quotes</th></tr></thead><tbody>' +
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
  function tile(n, l, cls) { if (n === 0) cls = '';   // colour only when there is something to act on
    return '<div class="tile ' + cls + '"><b>' + esc(n) + '</b><span>' + esc(l) + '</span></div>'; }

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
        (writer() ? '<button class="btn" id="addQ">+ Quote for ' + esc(r.code) + '</button> <button class="btn" id="editRes">Edit description / unit</button> <button class="btn" id="mergeRes">Merge a duplicate…</button>' : '') +
        '<h3>Price log</h3>' + logTable(d.log);
      dialog(html, function () {
        if ($('adBtn')) $('adBtn').onclick = function () { adopt(r.code); };
        if ($('adQuote')) $('adQuote').onchange = function () { var q = d.quotes.filter(function (x) { return x.id === this.value; }, this)[0];
          if (q) { $('adPrice').value = q.price; $('adSrc').value = q.id + ' ' + q.supplier; $('adDate').value = q.quote_date || today(); } };
        if ($('addQ')) $('addQ').onclick = function () { quoteForm({ code: r.code, unit: r.unit, item: r.name }); };
        if ($('mergeRes')) $('mergeRes').onclick = function () { mergeForm(r); };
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
        quotes.filter(function (q) { return q.valid || q.why === 'expired'; }).map(function (q) { return '<option value="' + esc(q.id) + '"' + (b && b.quote_id === q.id ? ' selected' : '') + '>' + esc(q.id + ' ' + q.supplier + ' B$' + money(q.price) + (q.valid ? '' : ' (' + (q.why || 'not valid') + ')')) + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="adPrice">Price B$ / ' + esc(r.unit) + '</label><input id="adPrice" class="p" inputmode="decimal" value="' + esc(b ? b.price : (r.price == null ? '' : r.price)) + '"></div>' +
      '<div><label for="adConf">Confidence</label><select id="adConf">' + ['A', 'B', 'C'].map(function (c) { return '<option' + ((b ? b.conf : 'C') === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="adDate">Price date</label><input id="adDate" type="date" max="' + today() + '" value="' + esc(today()) + '"></div>' +
      '<div class="full"><label for="adSrc">Source (quote, invoice, site cost or build-up)</label><input id="adSrc" value="' + esc(b ? b.quote_id + ' ' + b.supplier : '') + '"></div>' +
      '<div class="full"><label for="adNote">Note</label><input id="adNote" placeholder="needed for an expired quote, or a grade the quotes do not support"></div></div>' +
      '<p class="s">' + valid.length + ' valid quote(s). Rule: 3+ suppliers median (A), 2 the higher (B, ask a third), 1 that quote (B), no quote (C). A price from a quote takes the date of the quote.</p>' +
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
  /* v5.18.0: merge a duplicate resource into this one, with undo */
  function mergeForm(r) {
    rpc('crm_prmerge', {}).then(function (d) {
      var M = d.merges || [];
      dialog('<h2>Merge a duplicate into ' + esc(r.code) + '</h2><p>' + esc(r.name) + ' stays, at B$ ' + money(r.price) + ' / ' + esc(r.unit) + '. The other code is removed: its quotes, build-up lines and estimate lines move here.</p>' +
        '<div class="grid"><div><label for="mgCode">Duplicate code</label><input id="mgCode" placeholder="e.g. M607"></div><div class="full"><label for="mgWhy">Why they are the same item</label><input id="mgWhy" placeholder="e.g. same model, size and pack"></div></div>' +
        '<div class="note" id="mgInfo">Only merge the same item: same size, grade and pack.</div><button class="btn pri" id="mgGo">Merge</button>' +
        (M.length ? '<h3>Merges so far</h3><div class="tbl"><table data-c="k=Removed;t=Item;v=;m=Into:|When"><thead><tr><th>Removed</th><th>Item</th><th>Into</th><th>Why</th><th>When</th><th></th></tr></thead><tbody>' + M.map(function (x) {
          return '<tr><td data-l="Removed"><b>' + esc(x.gone) + '</b></td><td data-l="Item">' + esc(x.name) + '</td><td data-l="Into">' + esc(x.keep) + '</td><td data-l="Why">' + esc(x.why) + '</td><td data-l="When">' + esc(x.at) + ' · ' + esc(x.by) + '</td><td data-l="">' + (x.undone ? '<span class="s">undone</span>' : '<button class="btn" data-undo="' + esc(x.id) + '">Undo</button>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : ''), function () {
        $('mgCode').oninput = function () { var c = this.value.trim().toUpperCase(), o = (S.lib.resources || []).filter(function (x) { return x.code === c; })[0];
          $('mgInfo').textContent = !c ? 'Only merge the same item: same size, grade and pack.' : o ? o.code + ': ' + o.name + ', B$ ' + money(o.price) + ' / ' + o.unit : 'No resource ' + c; };
        $('mgGo').onclick = function () { mergeRun({ keep: r.code, gone: $('mgCode').value, why: $('mgWhy').value }, r.code); };
        document.querySelectorAll('#dlgBody [data-undo]').forEach(function (b) { b.onclick = function () { mergeRun({ undo: b.dataset.undo }, r.code); }; });
      });
    }).catch(function (e) { toast(errMsg(e), true); });
  }
  function mergeRun(p, code) {
    rpc('crm_prmerge', p).then(function (x) { afterCalc(p.undo ? x.gone + ' is separate again' : x.gone + ' merged into ' + x.keep + ', ' + x.quotes + ' quote(s) moved', x.calc, function () { openItem(p.undo ? x.keep : code); }); }).catch(function (e) { toast(errMsg(e), true); });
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
  /* v5.15.0: the lines of a package show as one row; tap it for its parts */
  function pack(q) { return String((q.data && q.data.Package) || '').trim(); }
  function noCode(q) { return String((q.data && q.data['No code']) || '').trim(); }
  function quoteTable(list, withCode) {
    if (!list.length) return '<p class="s">No quotes.</p>';
    var groups = {}; if (withCode) list.forEach(function (q) { var k = pack(q); if (k) (groups[k] = groups[k] || []).push(q); });
    return '<div class="tbl"><table data-c="k=Quote;t=Item;v=B$ / unit;m=Supplier|Status"><thead><tr><th>Quote</th>' + (withCode ? '<th>Res code</th>' : '') + '<th>Supplier</th><th>Item</th><th class="r">Quoted</th><th class="r">B$ / unit</th><th>Quote date</th><th>Valid until</th><th>Status</th></tr></thead><tbody>' +
      list.map(function (q) {
        var k = pack(q), g = withCode && k ? groups[k] : null, head = '';
        if (g) {
          var open = S.pkOpen[k];
          if (g[0] === q) { var top = g.slice().sort(function (a, b) { return (b.price || 0) - (a.price || 0); })[0];
            head = '<tr class="click pk" data-pk="' + esc(k) + '" aria-expanded="' + !!open + '"><td data-l="Quote"><b>' + (open ? '▾ ' : '▸ ') + esc(g[0].id) + (g.length > 1 ? ' +' + (g.length - 1) : '') + '</b></td><td data-l="Res code">—</td><td data-l="Supplier">' + esc(q.supplier) + '</td>' +
              '<td data-l="Item"><b>Package: ' + esc(top.item) + (g.length > 1 ? ' and ' + (g.length - 1) + ' other line(s)' : '') + '</b><div class="s">' + esc(k) + '</div></td><td class="r" data-l="Quoted"></td><td class="r" data-l="B$ / unit">' + g.length + ' lines</td>' +
              '<td data-l="Quote date">' + fdate(q.quote_date) + '</td><td data-l="Valid until"></td><td data-l="Status"><span class="b grey">package, not a price reference</span></td></tr>'; }
          if (!open) return head;
        }
        var vu = q.valid_until ? fdate(q.valid_until) : '<span class="s">' + esc((q.data && q.data['Valid until']) || '—') + '</span>';
        return head + '<tr' + (writer() ? ' class="click' + (g ? ' pkl' : '') + '" data-q="' + esc(q.id) + '"' : '') + '><td data-l="Quote"><b>' + esc(q.id) + '</b></td>' + (withCode ? '<td data-l="Res code">' + esc(q.code || '—') + '</td>' : '') +
          '<td data-l="Supplier">' + esc(q.supplier) + '</td><td data-l="Item">' + esc(q.item) + (q.data && q.data['Model / spec'] ? '<div class="s">' + esc(String(q.data['Model / spec']).slice(0, 140)) + '</div>' : '') + '</td>' +
          '<td class="r" data-l="Quoted">' + (q.currency && q.currency !== 'BND' ? esc(q.currency) + ' ' + money(q.price_quoted) : '') + '</td><td class="r" data-l="B$ / unit"><b>' + money(q.price) + '</b> / ' + esc(q.unit) + '</td>' +
          '<td data-l="Quote date">' + fdate(q.quote_date) + '</td><td data-l="Valid until">' + vu + '</td>' +
          '<td data-l="Status">' + esc(q.status) + ' ' + (q.valid ? '<span class="b ok">valid</span>' : '<span class="b ' + (/^per |no resource/.test(q.why || '') ? 'amb' : 'grey') + '">' + esc(q.why || 'not valid') + '</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function bindQuoteRows(list) {
    document.querySelectorAll('tr[data-pk]').forEach(function (tr) { tr.onclick = function () { S.pkOpen[tr.dataset.pk] = !S.pkOpen[tr.dataset.pk]; drawQuotes(); }; });
    document.querySelectorAll('tr[data-q]').forEach(function (tr) { tr.onclick = function () { var q = list.filter(function (x) { return x.id === tr.dataset.q; })[0]; if (q) quoteForm(q); }; });
  }
  function drawQuotes() {
    if (!S.quotes) { $('main').innerHTML = '<p class="s">Loading quotes…</p>'; rpc('crm_prquotes').then(function (d) { S.quotes = d; drawQuotes(); }).catch(function (e) { toast(errMsg(e), true); }); return; }
    if (S.match) { S.match = false; drawMatch(); return; }
    var loose = S.quotes.filter(function (q) { return !q.code && q.status !== 'Rejected' && !pack(q) && !noCode(q); }).length;
    var w = words(S.qq), list = S.quotes.filter(function (q) { return (!S.qvalid || q.valid) && (!w.length || hit([q.id, q.code, q.supplier, q.item, q.status, JSON.stringify(q.data)].join(' '), w)); });
    $('main').innerHTML = '<div class="bar"><input id="qQ" type="search" placeholder="Search quote, supplier, item, code…" value="' + esc(S.qq) + '">' +
      '<label class="chk"><input type="checkbox" id="qV"' + (S.qvalid ? ' checked' : '') + '> valid only</label>' + (writer() ? '<button class="btn" id="qNew">+ Quote</button>' : '') + '</div>' +
      (writer() && loose ? '<div class="note w">' + loose + ' quote(s) still to sort, so no price or build-up can use them. Every line has a proposal. <button class="btn" id="qMatch" type="button">Sort quotes</button></div>' : '') +
      quoteTable(list.slice(0, 400), true) + '<p class="s">' + Math.min(list.length, 400) + ' of ' + list.length + ' quotes.</p>';
    $('qQ').oninput = function () { S.qq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { var p = $('qQ').selectionStart; drawQuotes(); $('qQ').focus(); try { $('qQ').setSelectionRange(p, p); } catch (e) {} }, 180); };
    $('qV').onchange = function () { S.qvalid = this.checked; drawQuotes(); };
    if ($('qNew')) $('qNew').onclick = function () { quoteForm({}); };
    if ($('qMatch')) $('qMatch').onclick = drawMatch;
    bindQuoteRows(list);
  }
  /* v5.11.0: quotes without a resource code, each with its closest resources; nothing is matched until QS presses a suggestion and saves */
  function sugBtns(list, key, cur) {
    return (list || []).map(function (x) { return '<button type="button" class="sug' + (x.code === cur ? ' on' : '') + '" data-sg="' + esc(key) + '" data-c="' + esc(x.code) + '" title="' + Math.round(x.score * 100) + '% of the words match' + (x.unit_ok ? '' : '; the unit differs') + '"><b>' +
      esc(x.code) + '</b> ' + esc(x.name) + ' · ' + money(x.price) + ' / ' + esc(x.unit) + (x.unit_ok ? '' : ' ⚠') + '</button>'; }).join('');
  }
  function bindSug() {
    document.querySelectorAll('[data-sg]').forEach(function (b) { b.onclick = function () { var i = document.querySelector('[data-ci="' + b.dataset.sg + '"]'); i.value = i.value === b.dataset.c ? '' : b.dataset.c; markSug(b.dataset.sg); if (i.onchange) i.onchange(); }; });
    document.querySelectorAll('[data-ci]').forEach(function (i) { i.oninput = function () { markSug(i.dataset.ci); }; });
  }
  function markSug(k) { var v = document.querySelector('[data-ci="' + k + '"]').value.trim().toUpperCase(); document.querySelectorAll('[data-sg="' + k + '"]').forEach(function (b) { b.classList.toggle('on', b.dataset.c.toUpperCase() === v); }); }
  function resList() { return '<datalist id="resDl">' + (S.lib.resources || []).map(function (r) { return '<option value="' + esc(r.code) + '">' + esc(r.name + ' / ' + r.unit) + '</option>'; }).join('') + '</datalist>'; }
  /* v5.15.0: Sort quotes. Every quote without a code has a proposal (existing resource, new resource, package or history only); one button approves the whole list */
  var ACTS = [['code', 'ASOR resource'], ['new', 'New resource'], ['package', 'Package'], ['history', 'History only'], ['', 'Leave for later']];
  function drawMatch() {
    $('main').innerHTML = '<p class="s">Working out a proposal for each quote…</p>';
    rpc('crm_prunlinked').then(function (L) {
      var by = {}, val = {};
      L.forEach(function (q) { var p = q.propose || { action: 'new', name: q.item }; by[q.id] = p.action; val[q.id] = { code: p.action === 'code' ? p.code : '', 'new': p.name || q.item, 'package': p['package'] || q.supplier, history: 'not a tender item' }; });
      var n = function (a) { return L.filter(function (q) { return by[q.id] === a; }).length; };
      $('main').innerHTML = '<div class="bar"><h2 style="margin:0;flex:1 1 220px">Sort quotes</h2><button class="btn" id="mBack" type="button">Back to quotes</button></div>' + resList() +
        (L.length ? '<div class="card2"><p style="margin:0 0 8px"><b>' + L.length + ' quote(s).</b> <span id="mSum"></span></p>' +
          '<label class="chk"><input type="checkbox" id="mStart"> Also give the new resources a first price from these quotes (3 or more = median, 2 = higher, 1 = used; low confidence when expired)</label>' +
          '<div class="bar" style="margin-top:10px"><button class="btn pri" id="mSave" type="button">Approve all</button></div>' +
          '<p class="s">Change only what looks wrong. A package is priced as one lot, so its parts are never used as a price reference. History only keeps the price on record. Prices already in ASOR do not change.</p></div>' +
          '<div class="tbl"><table data-c="k=Quote;t=Item;v=B$ / unit;m=Supplier;w=Becomes"><thead><tr><th>Quote</th><th>Supplier</th><th>Item</th><th class="r">B$ / unit</th><th>Becomes</th></tr></thead><tbody>' + L.map(function (q) {
            return '<tr><td data-l="Quote"><b>' + esc(q.id) + '</b></td><td data-l="Supplier">' + esc(q.supplier) + '</td><td data-l="Item">' + esc(q.item) + (q.data && q.data['Model / spec'] ? '<div class="s">' + esc(String(q.data['Model / spec']).slice(0, 140)) + '</div>' : '') + '</td>' +
              '<td class="r" data-l="B$ / unit"><b>' + money(q.price) + '</b> / ' + esc(q.unit) + '</td><td data-l="Becomes" class="srt"><select data-sa="' + esc(q.id) + '" aria-label="What ' + esc(q.id) + ' becomes">' +
              ACTS.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === by[q.id] ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select> <input data-ci="' + esc(q.id) + '" list="resDl" aria-label="Detail for ' + esc(q.id) + '">' +
              '<div class="s">' + esc((q.propose && q.propose.why) || '') + '</div>' + (sugBtns(q.suggest, q.id, '') ? '<details><summary class="s">Closest resources</summary>' + sugBtns(q.suggest, q.id, '') + '</details>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' :
          '<div class="note ok">Every quote is sorted.</div>');
      $('mBack').onclick = drawQuotes; if (!L.length) return;
      var show = function (id) { var i = document.querySelector('[data-ci="' + id + '"]'), a = by[id]; i.hidden = !a; i.value = a ? val[id][a] : ''; if (a === 'code') i.setAttribute('list', 'resDl'); else i.removeAttribute('list'); markSug(id); };
      var sum = function () { $('mSum').textContent = [n('code') + ' to ASOR resources', n('new') + ' to new resources', n('package') + ' in packages', n('history') + ' history only'].concat(n('') ? [n('') + ' left for later'] : []).join(', ') + '.'; };
      bindSug();
      document.querySelectorAll('[data-sg]').forEach(function (b) { b.onclick = function () { var id = b.dataset.sg; by[id] = 'code'; val[id].code = b.dataset.c; document.querySelector('[data-sa="' + id + '"]').value = 'code'; show(id); sum(); }; });
      document.querySelectorAll('[data-sa]').forEach(function (e) { e.onchange = function () { by[e.dataset.sa] = e.value; show(e.dataset.sa); sum(); }; });
      document.querySelectorAll('[data-ci]').forEach(function (i) { i.oninput = function () { val[i.dataset.ci][by[i.dataset.ci]] = i.value; markSug(i.dataset.ci); }; });
      L.forEach(function (q) { show(q.id); }); sum();
      $('mSave').onclick = function () {
        var rows = L.filter(function (q) { return by[q.id]; }).map(function (q) { var a = by[q.id], v = String(val[q.id][a] || '').trim(); return a === 'code' ? { id: q.id, action: a, code: v } : a === 'new' ? { id: q.id, action: a, name: v, unit: q.unit } : a === 'package' ? { id: q.id, action: a, 'package': v } : { id: q.id, action: a, reason: v }; });
        if (!rows.length) { toast('Nothing to approve', true); return; }
        var b = this; b.disabled = true;
        rpc('crm_prsort', { rows: rows, start: $('mStart').checked }).then(function (r) { toast(sortText(r)); return load(); }).catch(function (e) { toast(errMsg(e), true); b.disabled = false; });
      };
    }).catch(function (e) { toast(errMsg(e), true); drawQuotes(); });
  }
  function sortText(r) {
    return (r.coded + r.new_lines) + ' quote(s) given a resource' + (r.new_resources.length ? ' (' + r.new_resources.length + ' new)' : '') + (r['package'] ? ', ' + r['package'] + ' in packages' : '') + (r.history ? ', ' + r.history + ' kept as history' : '') +
      (r.started ? ', ' + r.started + ' first price(s)' : '') + (r.unit_differs ? ', ' + r.unit_differs + ' in another unit' : '');
  }

  /* ---------- v5.11.0: capture supplier prices from a sheet: read, check in the database, then save as Logged quotes ---------- */
  function drawCapture() {
    if (!writer()) { setTab('res'); return; }
    var f = function (id, l, type) { return '<div><label for="' + id + '">' + l + '</label><input id="' + id + '"' + (type ? ' type="' + type + '"' : '') + '></div>'; };
    $('main').innerHTML = '<div class="card2"><h2>Capture supplier prices</h2><p class="s">Excel or CSV with one row per priced item. Use the template, or a supplier’s own list with columns such as Description, Unit and Unit price. ' +
      'Every row is checked first: missing details, duplicates, units, exchange rate and the change against the ASOR price. Rows are saved as <b>Logged</b> quotes. Items bought before get their code by themselves, and several lines from one overseas supplier are kept together as one package. No ASOR price changes until you adopt it on the resource.</p>' +
      '<div class="grid">' + f('cpSup', 'Supplier (if not in the sheet)') + f('cpDate', 'Quote date (if not in the sheet)', 'date') + f('cpVal', 'Valid until (if not in the sheet)', 'date') + '</div>' +
      '<div class="bar" style="margin-top:10px"><input type="file" id="cpFile" accept=".xlsx,.xls,.csv" aria-label="Price sheet"><button class="btn" id="cpTpl" type="button">Download template</button></div></div><div id="cpOut"></div>';
    $('cpTpl').onclick = function () { needXlsx().then(function (X) {
      var ws = X.utils.aoa_to_sheet([window.CaptureRead.HEAD]); ws['!cols'] = window.CaptureRead.HEAD.map(function (h) { return { wch: Math.max(12, h.length + 2) }; });
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Prices'); X.writeFile(wb, 'ASOR price capture template.xlsx'); }).catch(function (e) { toast(errMsg(e), true); }); };
    $('cpFile').onchange = function () {
      var file = this.files[0]; if (!file) return;
      $('cpOut').innerHTML = '<p class="s">Reading ' + esc(file.name) + '…</p>';
      needXlsx().then(function () { return file.arrayBuffer(); }).then(function (buf) {
        var X = window.XLSX, wb = X.read(buf, { type: 'array', cellDates: false, raw: /\.csv$/i.test(file.name) }), extra = {}, best = null;
        if ($('cpSup').value.trim()) extra.supplier = $('cpSup').value.trim(); if ($('cpDate').value) extra.quote_date = $('cpDate').value; if ($('cpVal').value) extra.valid_until = $('cpVal').value;
        wb.SheetNames.forEach(function (n) { var r = window.CaptureRead.read(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }), extra); if (r.rows.length && (!best || r.rows.length > best.rows.length)) best = { rows: r.rows, missing: r.missing, sheet: n }; });
        if (!best) throw new Error('No price rows found. The sheet needs a header row with at least Description (or Item) and Unit price.');
        if (best.missing.length) throw new Error('Column(s) missing: ' + best.missing.join(', ') + '. Add them to the sheet, or type the supplier and quote date above, then pick the file again.');
        if (best.rows.length > 500) throw new Error(best.rows.length + ' rows: split the file, 500 at a time.');
        return check(best.rows, file.name);
      }).catch(function (e) { if ($('cpOut')) $('cpOut').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; if ($('cpFile')) $('cpFile').value = ''; });
    };
  }
  function check(rows, file) {
    $('cpOut').innerHTML = '<p class="s">Checking ' + rows.length + ' rows…</p>';
    return rpc('crm_prcapture', { rows: rows, file: file }).then(function (R) { if (!$('cpOut')) return;
      var B = { ok: 'ok', duplicate: 'grey', error: 'red' };
      R.rows.forEach(function (x, i) { if (x.suggest && !rows[i].code) rows[i].sug = x.suggest; });
      $('cpOut').innerHTML = resList() + '<div class="tiles">' + tile(R.ok, 'to save', 'ok') + tile(R.duplicates, 'already there', '') + tile(R.errors, 'with errors', R.errors ? 'red' : '') + tile(R.new_suppliers, 'new suppliers', R.new_suppliers ? 'amb' : '') + '</div>' +
        '<div class="bar"><span class="s" style="flex:1 1 260px">' + esc(file) + '. Rows without a code are sorted on save or wait on Sort quotes with a proposal. Codes can also be typed here: check again after.</span><button class="btn" id="cpAgain" type="button">Check again</button>' +
        '<button class="btn pri" id="cpSave" type="button"' + (R.ok ? '' : ' disabled') + '>Save ' + R.ok + ' quote(s)</button></div>' +
        (rows.some(function (r) { return r.new_res; }) ? '<label class="chk"><input type="checkbox" id="cpStart"> Also give the new resources a first price from these quotes</label>' : '') +
        '<div class="tbl"><table><thead><tr><th>Row</th><th>Supplier</th><th>Item</th><th class="r">B$ / unit</th><th>Resource</th><th class="r">ASOR price B$</th><th class="r">Change</th><th>Check</th></tr></thead><tbody>' +
        R.rows.map(function (x, i) { var r = rows[i];
          return '<tr><td data-l="Row">' + esc(r.at || x.row) + '</td><td data-l="Supplier">' + esc(x.supplier) + '</td><td data-l="Item">' + esc(r.item) + (r.spec ? '<div class="s">' + esc(r.spec) + '</div>' : '') + (r.sug && x.status !== 'duplicate' ? '<div>' + sugBtns(r.sug, 'r' + i, r.code) + '</div>' : '') + '</td>' +
            '<td class="r" data-l="B$ / unit">' + (x.price_bnd == null ? '—' : '<b>' + money(x.price_bnd) + '</b> / ' + esc(r.unit)) + '</td><td data-l="Resource"><input data-ci="r' + i + '" list="resDl" value="' + esc(r.code) + '" aria-label="Resource code, row ' + esc(r.at || x.row) + '" style="width:110px"' + (x.status === 'duplicate' ? ' disabled' : '') + '></td>' +
            '<td class="r" data-l="ASOR price B$">' + (x.res_price == null ? '—' : money(x.res_price) + ' / ' + esc(x.res_unit)) + '</td><td class="r" data-l="Change">' + (x.change == null ? '—' : (x.change > 0 ? '+' : '') + esc(x.change) + '%') + '</td>' +
            '<td data-l="Check"><span class="b ' + B[x.status] + '">' + esc(x.status === 'ok' ? 'to save' : x.status) + '</span><div class="s">' + x.notes.map(esc).join('<br>') + '</div>' + (x.act_text && !x.act && x.status === 'ok' ? '<div class="s">Proposal: ' + esc(x.act_text) + '</div>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
      var take = function () { document.querySelectorAll('#cpOut [data-ci]').forEach(function (i) { rows[Number(i.dataset.ci.slice(1))].code = i.value.trim(); }); };
      var bad = function (e) { toast(errMsg(e), true); document.querySelectorAll('#cpOut button').forEach(function (b) { b.disabled = false; }); };
      bindSug();
      $('cpAgain').onclick = function () { take(); check(rows, file).catch(bad); };
      $('cpSave').onclick = function () { take(); document.querySelectorAll('#cpOut button').forEach(function (b) { b.disabled = true; });
        rpc('crm_prcapture', { rows: rows, file: file, save: true, start: !!($('cpStart') && $('cpStart').checked) }).then(function (r) {
          S.saved = r.ok + ' quote(s) saved' + (r.new_suppliers ? ', ' + r.new_suppliers + ' new supplier(s)' : '') + (r.duplicates ? ', ' + r.duplicates + ' already there' : '') + (r.errors ? ', ' + r.errors + ' left out with errors' : '') + (r.sorted ? '. ' + r.sorted + ' sorted by themselves' : '');
          toast(S.saved, !!r.errors); S.quotes = null; return load().then(function () { setTab('quo'); }); }).catch(bad); };
    });
  }
  function quoteForm(q) {
    var isNew = !q.id, sups = S.lib.suppliers || [];
    var f = function (id, label, v, extra) { return '<div' + (extra || '') + '><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + esc(v == null ? '' : v) + '"></div>'; };
    dialog('<h2>' + (isNew ? 'New quote' : 'Quote ' + esc(q.id)) + '</h2><div class="grid">' +
      '<div class="full"><label for="qfSup">Supplier</label><select id="qfSup"><option value="">— pick —</option>' + sups.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === q.supplier_id ? ' selected' : '') + '>' + esc(s.id + ' ' + s.name) + '</option>'; }).join('') + '</select></div>' +
      f('qfCode', 'Resource code', q.code) + f('qfItem', 'Item (as written)', q.item, ' class="full"') + f('qfUnit', 'Unit', q.unit) +
      f('qfCur', 'Currency', q.currency || 'BND') + f('qfPq', 'Unit price (quoted)', q.price_quoted) + f('qfFx', 'FX to B$ (needed unless B$ or S$)', isNew ? '' : q.fx || 1) + f('qfPr', 'Unit price B$ (blank = quoted x FX)', isNew ? '' : q.price) +
      '<div><label for="qfDate">Quote date</label><input id="qfDate" type="date" value="' + esc(q.quote_date || today()) + '"></div>' +
      '<div><label for="qfVal">Valid until</label><input id="qfVal" type="date" value="' + esc(q.valid_until || '') + '"></div>' +
      '<div><label for="qfSt">Status</label><select id="qfSt">' + ['Logged', 'Adopted', 'Rejected', 'Superseded'].map(function (s) { return '<option' + ((q.status || 'Logged') === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="chk"><input type="checkbox" id="qfOk"' + (q.compliant === false ? '' : ' checked') + '> meets the spec (compliant)</label></div>' +
      f('qfRef', 'Doc ref no.', q.data && q.data['Doc ref no.'], ' class="full"') + f('qfLink', 'Source file / link', q.data && q.data['Source file / link'], ' class="full"') +
      f('qfNote', 'Notes (delivery, terms, exclusions)', q.data && q.data.Notes, ' class="full"') +
      f('qfPack', 'Package (its parts are not used as price references)', q.data && q.data.Package, ' class="full"') + f('qfNoc', 'History only, because', q.data && q.data['No code'], ' class="full"') + '</div>' +
      '<p class="s">No "valid until" = valid 30 days from the quote date. Compare quotes delivered to site in B$.</p>' +
      '<button class="btn pri" id="qfSave">Save quote</button> ' + (isNew ? '' : '<button class="btn" id="qfDel">Delete</button>') +
      (isNew ? ' <button class="btn" id="qfSupNew">+ New supplier</button>' : ''), function () {
      $('qfSave').onclick = function () {
        var p = { id: q.id || '', supplier_id: $('qfSup').value, code: $('qfCode').value.trim().toUpperCase(), item: $('qfItem').value, unit: $('qfUnit').value, currency: $('qfCur').value,
          price_quoted: $('qfPq').value, fx: $('qfFx').value, price: $('qfPr').value, quote_date: $('qfDate').value, valid_until: $('qfVal').value, status: $('qfSt').value,
          compliant: $('qfOk').checked, data: { 'Doc ref no.': $('qfRef').value, 'Source file / link': $('qfLink').value, Notes: $('qfNote').value, Package: $('qfPack').value.trim(), 'No code': $('qfNoc').value.trim() } };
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
      '<div class="tbl"><table data-c="k=ID;t=Supplier;v=Country;m=Specialty|Phone / WhatsApp"><thead><tr><th>ID</th><th>Supplier</th><th>Country</th><th>Specialty</th><th>Contact</th><th>Email</th><th>Phone / WhatsApp</th><th class="r">Quotes</th></tr></thead><tbody>' +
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
          '<div class="tbl"><table data-c="k=Code;t=Description;v=All-in B$;m=Unit|Trade"><thead><tr><th>Code</th><th>Trade</th><th>Description</th><th>Unit</th><th class="r">Net cost B$</th><th class="r">All-in B$</th><th>SSOR ref</th></tr></thead><tbody>' +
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
    return '<div class="tbl"><table data-c="k=Code;t=Item;v=New B$;m=Date|Old B$:"><thead><tr><th>Date</th><th>Code</th><th>Item</th><th class="r">Old B$</th><th class="r">New B$</th><th>Source</th><th>By</th><th>Note</th></tr></thead><tbody>' +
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
  /* v5.18.0: the outside figure beside our cost and rate: the winning rate of past tenders when there is one, else the SSOR comparable */
  function fig(code) { return ((S.bus && S.bus.figs) || {})[code] || {}; }
  function figCell(b) {
    var f = fig(b.code), low = function (v) { return b.used != null && Number(v) < Number(b.used) ? '<div class="s bad">below our cost</div>' : ''; };
    if (f.win != null) return money(f.win) + '<div class="s">winning, ' + esc(f.win_n) + ' line(s)</div>' + low(f.win);
    if (f.ssor != null) return money(f.ssor) + '<div class="s">SSOR' + (f.match && !/^(exact|close|good|full)/i.test(f.match) ? ', ' + esc(f.match.toLowerCase()) + ' match' : '') + '</div>' + low(f.ssor);
    return '<span class="s">—</span>';
  }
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
        '<div class="bar top1"><input id="bQ" type="search" placeholder="Search code, description, source…" value="' + esc(S.bq) + '">' +
        '<select id="bT"><option value="">All trades</option>' + trades.map(function (t) { return '<option' + (t === S.bt ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>' +
        '<select id="bF">' + [['', 'All'], ['moved', 'Moved > 15%'], ['err', 'With errors'], ['weak', 'Weak price'], ['subcon', 'Sub-contract quote']]
          .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === S.bf ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
        (writer() ? '<button class="pill" id="bMk" type="button">' + esc(markup()) + ' ✎</button><button class="btn" id="bNew">+ Build-up</button>' +
          (moved ? '<button class="btn" id="bAck">All moved rates checked</button>' : '') + '<button class="btn" id="bRe">Recalculate</button>'
          : '<span class="pill">' + esc(markup()) + '</span>') + '</div>' +
        '<div class="tbl"><table data-c="k=Code;t=Description;v=Usual rate B$;m=Unit|Net cost (floor) B$:|SSOR / winning B$:|Check"><thead><tr><th>Code</th><th>Trade</th><th>Description</th><th>Unit</th><th class="r">Lines</th><th class="r">Net cost (floor) B$</th><th class="r">Usual rate B$</th><th class="r">SSOR / winning B$</th><th>Check</th></tr></thead><tbody>' +
        list.slice(0, 500).map(function (b) {
          return '<tr class="click" data-bu="' + esc(b.code) + '"><td data-l="Code"><b>' + esc(b.code) + '</b></td><td data-l="Trade">' + esc(b.trade) + '</td>' +
            '<td data-l="Description">' + esc(b.description) + (b.source ? '<div class="s">' + esc(b.source) + '</div>' : '') + '</td><td data-l="Unit">' + esc(b.unit) + '</td>' +
            '<td class="r" data-l="Lines">' + esc(b.lines) + '</td><td class="r" data-l="Net cost (floor) B$">' + money(b.used) + (Number(b.subcon) > 0 ? '<div class="s">sub-contract quote</div>' : '') + '</td>' +
            '<td class="r" data-l="Usual rate B$"><b>' + money(b.rate) + '</b></td><td class="r" data-l="SSOR / winning B$">' + figCell(b) + '</td><td data-l="Check">' + buFlags(b) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="s">' + Math.min(list.length, 500) + ' of ' + list.length + ' build-ups. Net cost is our floor. Usual rate = net cost + overhead + profit (library mark-up unless the build-up has its own). SSOR = the comparable MOE rate; the winning rate takes its place once tender results are entered.' +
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
      var F = d.fig || {}, b = d.bu, st = d.settings || {}, oh = b.oh == null ? st.oh : b.oh, pr = b.pr == null ? st.pr : b.pr;
      var html = '<h2>' + esc(b.code) + ' · ' + esc(b.description) + '</h2>' +
        (b.err ? '<div class="note bad">' + esc(b.err) + '</div>' : '') +
        (b.moved_from != null ? '<div class="note w">Rate moved ' + esc(movePct(b)) + ': B$ ' + money(b.moved_from) + ' when last checked, now B$ ' + money(b.rate) + (b.moved_at ? ' (since ' + esc(b.moved_at) + ')' : '') + '.' +
          (writer() ? ' <button class="btn" id="buAck">Checked: keep the new rate</button>' : '') + '</div>' : '') +
        '<div class="kv figs"><div><span>Net cost (our floor)</span><b>B$ ' + money(b.used) + '</b></div><div><span>Usual tender rate</span><b>B$ ' + money(b.rate) + ' / ' + esc(b.unit) + '</b></div><div><span>SSOR comparable</span>' +
          (F.ssor != null ? '<b>B$ ' + money(F.ssor) + '</b> <span class="s">' + esc([F.ssor_ref, F.match ? F.match.toLowerCase() + ' match' : '', F.vs != null ? (F.vs > 0 ? '+' : '') + F.vs + '% today' : '', F.flag ? F.flag.toLowerCase() : ''].filter(Boolean).join(', ')) + '</span>' : '<span class="s">none</span>') + '</div><div><span>Winning rate</span>' +
          (F.win != null ? '<b>B$ ' + money(F.win) + '</b> <span class="s">' + esc(F.win_n) + ' line(s)</span>' : '<span class="s">no result yet</span>') + '</div></div>' +
        '<div class="kv"><div><span>Trade</span>' + esc(b.trade || '—') + '</div>' +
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
        '<div class="tbl"><table data-c="k=Key;t=Parameter;v=Value;m=Unit"><thead><tr><th>Key</th><th>Parameter</th><th class="r">Value</th><th>Unit</th><th>Formula</th><th>Used in</th></tr></thead><tbody>' +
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

  /* ---------- v5.1.0 / v5.2.0: past tenders (build-ups + BQ lines + QS CRM results; reference, Conf. C) ---------- */
  function nat(a, b) { return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' }); }
  function pctd(v) { return v == null || v === '' ? '' : (Number(v) > 0 ? '+' : '') + Number(v).toFixed(1) + '%'; }
  function drawPast() {
    if (!S.past) { $('main').innerHTML = '<p class="s">Loading…</p>'; rpc('crm_prpast').then(function (d) { S.past = d; S.pitems = null; S.pbq = null; drawPast(); }).catch(function (e) { toast(errMsg(e), true); }); return; }
    var full = S.past.full !== false, bqv = S.pv === 'bq';
    var T = (S.past.tenders || []).slice().sort(function (a, b) { return nat(a.tender, b.tender); });
    if ((S.pt || S.pq) && !bqv && !S.pitems) rpc('crm_prpast', { tender: S.pt, q: S.pq }).then(function (d) { S.pitems = d.items; drawPast(); }).catch(function (e) { toast(errMsg(e), true); });
    if ((S.pt || S.pq) && bqv && !S.pbq) rpc('crm_prbq', { tender: S.pt, q: S.pq }).then(function (d) { S.pbq = d; drawPast(); }).catch(function (e) { toast(errMsg(e), true); });
    var items = S.pitems || [], sum = function (k) { return T.reduce(function (a, t) { return a + Number(t[k] || 0); }, 0); };
    var R = function (t) { return t.result || {}; };
    $('main').innerHTML = (writer() ? '<details class="card2"' + (T.length && !S.pastOpen ? '' : ' open') + '><summary><b>Load past tender workbooks</b></summary><ol class="s">' +
        '<li>Take the priced workbooks from the tender folders in Dropbox (the ones with the "Rate Analysis" sheet and the bill sheets B1, B2 …; internal pricing: the "… Priced" sheet; FM OCCM files: the FMOCCM sheet).</li>' +
        '<li>If one was made by a script, open it in Excel and save it once, so the formula results are stored.</li>' +
        '<li>Pick one or several here (Ctrl / Shift to select more), check the tender names and the counts, then Load. Loading a tender again replaces it; winning rates already entered are kept.</li></ol>' +
        '<input type="file" id="paFile" accept=".xlsx,.xlsm,.xls" multiple><div id="paOut"></div></details>' : '') +
      '<div class="tiles">' + tile(T.length, 'tenders loaded', '') + tile(sum('items'), 'past build-ups', '') + tile(sum('bq'), 'past BQ lines', '') +
        tile(sum('promoted'), 'promoted to build-ups', '') + (full ? tile(sum('wins'), 'winning rates entered', '') : '') + '</div>' +
      (T.length ? '<div class="tbl"><table data-c="k=Tender;t=Title / client;v=BQ total B$;m=Status|Build-ups:|BQ lines:"><thead><tr><th>Tender</th><th>Title / client</th><th class="r">Build-ups</th><th class="r">BQ lines</th><th class="r">BQ total B$</th><th>Status</th>' +
        (full ? '<th class="r">Our sum B$</th><th>Winner</th><th class="r">Winning sum B$</th><th class="r">Diff</th>' : '') + '<th>Loaded</th></tr></thead><tbody>' +
        T.map(function (t) { var r = R(t); return '<tr class="click" data-t="' + esc(t.tender) + '"' + (t.tender === S.pt ? ' style="outline:2px solid var(--pri)"' : '') + '><td data-l="Tender"><b>' + esc(t.tender) + '</b></td>' +
          '<td data-l="Title / client">' + (r.arza_no ? esc(r.title) + '<div class="s">' + esc(r.client || '') + (r.closing_date ? ' · closed ' + fdate(r.closing_date) : '') + '</div>' : '<span class="s">' + esc(t.kind) + (/^T\d+$/i.test(t.tender) ? ' · not in QS CRM Tenders' : '') + '</span>') + '</td>' +
          '<td class="r" data-l="Build-ups">' + esc(t.items || '') + (Number(t.promoted) ? '<div class="s">' + esc(t.promoted) + ' promoted</div>' : '') + '</td><td class="r" data-l="BQ lines">' + esc(t.bq || '') + '</td>' +
          '<td class="r" data-l="BQ total B$">' + (t.bq_sum != null ? money(t.bq_sum) : '') + '</td><td data-l="Status">' + (r.status ? '<span class="b ' + (r.status === 'Won' ? 'ok' : r.status === 'Lost' ? 'red' : 'grey') + '">' + esc(r.status) + '</span>' : '') + '</td>' +
          (full ? '<td class="r" data-l="Our sum B$">' + (r.our_sum != null ? money(r.our_sum) : '') + '</td><td data-l="Winner">' + esc(r.winner || '') + '</td>' +
            '<td class="r" data-l="Winning sum B$">' + (r.winning_sum != null ? money(r.winning_sum) : '') + '</td><td class="r" data-l="Diff">' + pctd(r.diff_pct) + '</td>' : '') +
          '<td data-l="Loaded" class="s">' + esc(t.loaded_at) + ' · ' + esc(t.loaded_by) + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="s">Status, sums and winners come from QS CRM Tenders (enter the result there). Diff = our sum against the winning sum.</p>' : '<p class="s">No past tenders loaded yet.</p>') +
      '<div class="bar"><span class="seg"><button type="button" data-pv="bu"' + (bqv ? '' : ' class="on"') + '>Build-ups</button><button type="button" data-pv="bq"' + (bqv ? ' class="on"' : '') + '>BQ lines</button></span>' +
        '<input id="pQ" type="search" placeholder="' + (bqv ? 'Search all past BQ lines: description, heading, unit, tender…' : 'Search all past build-ups: description, resource, tender…') + '" value="' + esc(S.pq) + '">' +
        (S.pt ? '<span class="pill">' + esc(S.pt) + ' <a href="#" id="pClr" title="Show all tenders">×</a></span>' : '') + '</div>' +
      (!(S.pt || S.pq) ? '<p class="s">Pick a tender or search to see its ' + (bqv ? 'BQ lines' : 'build-ups') + '.</p>' : bqv ? bqTable(full) :
        (S.pitems ? '<div class="tbl"><table data-c="k=Item;t=Description;v=Rate B$;m=Unit|Tender|Promoted"><thead><tr><th>Tender</th><th>Item</th><th>Description</th><th>Unit</th><th class="r">Direct cost B$</th><th class="r">Rate B$</th><th class="r">Lines</th><th>Promoted</th></tr></thead><tbody>' +
        items.map(function (a) { return '<tr class="click" data-pa="' + esc(a.id) + '"><td data-l="Tender">' + esc(a.tender) + '</td><td data-l="Item">' + esc(a.item) + '</td><td data-l="Description">' + esc(a.description) + '</td>' +
          '<td data-l="Unit">' + esc(a.unit) + '</td><td class="r" data-l="Direct cost B$">' + money(a.used != null ? a.used : a.direct) + '</td><td class="r" data-l="Rate B$"><b>' + money(a.rate) + '</b></td>' +
          '<td class="r" data-l="Lines">' + (a.lines || []).length + '</td><td data-l="Promoted">' + (a.promoted_to ? '<span class="b ok">' + esc(a.promoted_to) + '</span>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="s">' + items.length + ' item(s)' + (items.length >= 200 ? ' (first 200: narrow the search)' : '') + '. Past rates are reference only (Conf. C, dated by the tender) until promoted to a library build-up.</p>'
        : '<p class="s">Loading…</p>'));
    document.querySelectorAll('tr[data-t]').forEach(function (tr) { tr.onclick = function () { S.pt = tr.dataset.t === S.pt ? '' : tr.dataset.t; S.pq = ''; S.pitems = null; S.pbq = null; drawPast(); }; });
    document.querySelectorAll('button[data-pv]').forEach(function (b) { b.onclick = function () { S.pv = b.dataset.pv; S.pitems = null; S.pbq = null; drawPast(); }; });
    if ($('pClr')) $('pClr').onclick = function (e) { e.preventDefault(); S.pt = ''; S.pitems = null; S.pbq = null; drawPast(); };
    $('pQ').oninput = function () { S.pq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { if (!$('pQ') || S.tab !== 'past') return; S.pitems = null; S.pbq = null; var p = $('pQ').selectionStart; drawPast(); $('pQ').focus(); try { $('pQ').setSelectionRange(p, p); } catch (e) {} }, 350); };
    document.querySelectorAll('tr[data-pa]').forEach(function (tr) { tr.onclick = function () { pastItem(items.filter(function (a) { return String(a.id) === tr.dataset.pa; })[0]); }; });
    document.querySelectorAll('tr[data-bq]').forEach(function (tr) { tr.onclick = function () { bqWin(((S.pbq && S.pbq.lines) || []).filter(function (l) { return String(l.id) === tr.dataset.bq; })[0]); }; });
    if ($('paFile')) $('paFile').onchange = function () { pastLoad(Array.prototype.slice.call(this.files)); };
  }
  function bqTable(full) {
    if (!S.pbq) return '<p class="s">Loading…</p>';
    var L = S.pbq.lines || [], w = writer() && full;
    return '<div class="tbl"><table data-c="k=Item;t=Description+;v=Rate B$;m=Unit|Tender|Bill|Qty:"><thead><tr><th>Tender</th><th>Bill</th><th>Item</th><th>Description</th><th class="r">Qty</th><th>Unit</th><th class="r">Rate B$</th><th class="r">Amount B$</th>' +
      (full ? '<th class="r">Winning rate B$</th><th class="r">Ours vs winner</th>' : '') + '</tr></thead><tbody>' +
      L.map(function (l) { return '<tr' + (w ? ' class="click" data-bq="' + esc(l.id) + '" title="Enter the winning rate"' : '') + '><td data-l="Tender">' + esc(l.tender) + '</td><td data-l="Bill">' + esc(l.bill) + (l.page ? '<div class="s">p. ' + esc(l.page) + '</div>' : '') + '</td>' +
        '<td data-l="Item"><b>' + esc(l.item) + '</b></td><td data-l="Description">' + (l.heading ? '<div class="s">' + esc(l.heading) + '</div>' : '') + esc(l.description) + (l.remarks ? '<div class="s">' + esc(l.remarks) + '</div>' : '') + '</td>' +
        '<td class="r" data-l="Qty">' + num(l.qty, 2) + '</td><td data-l="Unit">' + esc(l.unit) + '</td><td class="r" data-l="Rate B$"><b>' + money(l.rate) + '</b></td><td class="r" data-l="Amount B$">' + money(l.amount) + '</td>' +
        (full ? '<td class="r" data-l="Winning rate B$">' + (l.win_rate != null ? money(l.win_rate) : '') + (l.win_note ? '<div class="s">' + esc(l.win_note) + '</div>' : '') + '</td>' +
          '<td class="r" data-l="Ours vs winner">' + (l.win_diff != null ? '<span class="b ' + (Math.abs(l.win_diff) > 15 ? 'red' : Math.abs(l.win_diff) > 5 ? 'amb' : 'ok') + '">' + pctd(l.win_diff) + '</span>' : '') + '</td>' : '') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="s">' + L.length + ' of ' + esc(S.pbq.total) + ' line(s)' + (S.pbq.total > L.length ? ' (first 300: narrow the search)' : '') + '. Rates as tendered (our selling rates, OHP included).' +
      (w ? ' Click a line to enter the winning rate from the tender result.' : '') + '</p>';
  }
  function bqWin(l) {
    if (!l) return;
    dialog('<h2>' + esc(l.tender) + ' ' + esc(l.bill) + ' item ' + esc(l.item) + '</h2><p>' + (l.heading ? '<span class="s">' + esc(l.heading) + '</span><br>' : '') + esc(l.description) + '</p>' +
      '<div class="kv"><div><span>Our rate</span><b>B$ ' + money(l.rate) + (l.unit ? ' / ' + esc(l.unit) : '') + '</b></div><div><span>Qty</span>' + num(l.qty, 2) + '</div><div><span>Our amount</span>B$ ' + money(l.amount) + '</div></div>' +
      '<div class="grid"><div><label for="wR">Winning rate B$ (blank = none)</label><input id="wR" inputmode="decimal" value="' + (l.win_rate != null ? esc(l.win_rate) : '') + '"></div>' +
      '<div><label for="wN">Source / note</label><input id="wN" value="' + esc(l.win_note || '') + '" placeholder="e.g. tender opening 12 Jan, winner\'s priced BQ"></div></div>' +
      '<p class="s">Enter only a rate you have seen (the winner\'s priced BQ or the opening schedule). The tender result itself (winner, winning sum) is entered in QS CRM Tenders.</p>' +
      '<button class="btn pri" id="wGo">Save</button>', function () {
      $('wGo').onclick = function () {
        rpc('crm_prwin', { id: l.id, win_rate: $('wR').value.trim(), win_note: $('wN').value }).then(function (r) {
          l.win_rate = r.win_rate; l.win_note = r.win_note; l.win_diff = r.win_diff; closeDialog(); toast('Winning rate saved'); S.past = null; S.pbq = null; drawPast();
        }).catch(function (e) { toast(errMsg(e), true); });
      };
    });
  }
  function pastLoad(files) {
    if (!files || !files.length) return;
    $('paOut').innerHTML = '<p class="s">Reading ' + files.length + ' file(s)…</p>';
    needXlsx().then(function () {
      return Promise.all(files.map(function (f) { return f.arrayBuffer().then(function (buf) {
        try { var wb = window.XLSX.read(buf, { type: 'array', cellDates: false, cellFormula: true, sheetStubs: true });
          var r = window.PricingRead.readPast(window.PricingRead.workbookCells(window.XLSX, wb), f.name); r.file = f.name; return r; }
        catch (e) { return { file: f.name, tender: '', kind: '', rows: [], bq: [], warnings: [], errors: [errMsg(e)] }; }
      }); }));
    }).then(function (rs) {
      var ok = function (r) { return !r.errors.length && (r.rows.length || r.bq.length); };
      $('paOut').innerHTML = '<div class="tbl"><table class="mini"><thead><tr><th>File</th><th>Tender</th><th>Read as</th><th class="r">Build-ups</th><th class="r">Resource lines</th><th class="r">BQ lines</th><th class="r">BQ total B$</th><th>Check</th></tr></thead><tbody>' +
        rs.map(function (r, i) { var nl = r.rows.reduce(function (a, x) { return a + (x.lines || []).length; }, 0), bs = r.bq.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);
          return '<tr><td data-l="File" class="s">' + esc(r.file) + '</td><td data-l="Tender"><input class="paT" data-i="' + i + '" value="' + esc(r.tender) + '" placeholder="e.g. T19" style="width:90px"></td><td data-l="Read as">' + esc(r.kind || '—') + '</td>' +
            '<td class="r" data-l="Build-ups">' + r.rows.length + '</td><td class="r" data-l="Resource lines">' + nl + '</td><td class="r" data-l="BQ lines">' + r.bq.length + '</td><td class="r" data-l="BQ total B$">' + (r.bq.length ? money(bs) : '') + '</td>' +
            '<td data-l="Check">' + (r.errors.length ? '<span class="b red">' + r.errors.map(esc).join('<br>') + '</span>' : '<span class="b ok">OK</span>') +
              (r.warnings.length ? '<details class="s"><summary>' + r.warnings.length + ' warning(s)</summary>' + r.warnings.map(esc).join('<br>') + '</details>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="s">Check each BQ total against the Summary sheet of its workbook before loading.</p>' +
        (rs.filter(ok).length ? '<button class="btn pri" id="paGo">Load ' + rs.filter(ok).length + ' workbook(s)</button>' : '');
      if ($('paGo')) $('paGo').onclick = function () {
        var todo = rs.map(function (r, i) { r.tender = document.querySelector('.paT[data-i="' + i + '"]').value.trim(); return r; }).filter(ok);
        if (todo.some(function (r) { return !r.tender; })) return toast('Give every workbook its tender (e.g. T19, FM 3)', true);
        var have = todo.filter(function (r) { return (S.past.tenders || []).some(function (x) { return x.tender === r.tender; }); }).map(function (r) { return r.tender; });
        if (have.length && !window.confirm('Already loaded: ' + have.join(', ') + '. Replace ' + (have.length === 1 ? 'it' : 'them') + '? (Winning rates already entered are kept.)')) return;
        var b = this, done = [], fail = [];
        b.disabled = true;
        todo.reduce(function (p, r) { return p.then(function () { b.textContent = 'Loading ' + r.tender + '…';
          return rpc('crm_prpastload', { tender: r.tender, file: r.file, kind: r.kind, rows: r.rows, bq: r.bq })
            .then(function (d) { done.push(d.tender + ' (' + d.items + ' build-ups, ' + d.bq + ' BQ lines' + (d.wins_kept ? ', ' + d.wins_kept + ' winning rates kept' : '') + ')'); })
            .catch(function (e) { fail.push(r.tender + ': ' + errMsg(e)); }); }); }, Promise.resolve()).then(function () {
          toast((done.length ? 'Loaded ' + done.join('; ') : 'Nothing loaded') + (fail.length ? '. Failed: ' + fail.join('; ') : ''), !!fail.length);
          S.past = null; S.pt = todo.length === 1 ? todo[0].tender : ''; S.pq = ''; drawPast();
        });
      };
    }).catch(function (e) { $('paOut').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; });
  }

  /* ---------- v5.2.0: top-50 refresh list (resources that carry the most value across the past build-ups) ---------- */
  function checkCard(c) {   // v5.17.0: library prices the build-ups use against the last 6 months of captured prices
    var rs = c.rows || [];
    return '<h3>Price check</h3><p class="s">' + esc(c.used) + ' resources are used in build-ups; ' + esc(c.with_recent) + ' of them have a captured price from the last 6 months. Listed: those where that price differs by 5% or more. ' +
        '<b>Same code</b> = quoted under the same code. <b>Looks like</b> = a similar item under another code: check size, grade and brand before you use it. Nothing changes until you adopt a price on the resource.</p>' +
      (rs.length ? '<div class="tbl"><table data-c="k=Code;t=Resource;v=Recent price B$;m=Library price B$|Difference|Match"><thead><tr><th>Code</th><th>Resource</th><th>Unit</th><th class="r">Library price B$</th><th class="r">Recent price B$</th>' +
        '<th class="r">Difference</th><th>Suppliers</th><th class="r">Used in</th><th>Match</th></tr></thead><tbody>' +
        rs.map(function (r) {
          return '<tr class="click" data-code="' + esc(r.code) + '"><td data-l="Code"><b>' + esc(r.code) + '</b></td><td data-l="Resource">' + esc(r.name) + (r.other ? '<div class="s">like ' + esc(r.other) + ' ' + esc(r.other_name) + '</div>' : '') + '</td>' +
            '<td data-l="Unit">' + esc(r.unit) + '</td><td class="r" data-l="Library price B$">' + money(r.price) + '</td><td class="r" data-l="Recent price B$"><b>' + money(r.recent) + '</b><div class="s">' + fdate(r.last_date) + '</div></td>' +
            '<td class="r" data-l="Difference">' + (r.diff > 0 ? '+' : '') + esc(r.diff) + '%</td><td data-l="Suppliers">' + esc(r.who) + '</td><td class="r" data-l="Used in">' + esc(r.used_in) + ' build-up(s)</td>' +
            '<td data-l="Match">' + (r.kind === 'own' ? '<span class="b amb">Same code</span>' : '<span class="b grey">Looks like ' + esc(r.other) + '</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="s">No differences of 5% or more.</p>');
  }
  function drawTop() {
    if (!S.top) { $('main').innerHTML = '<p class="s">Loading…</p>'; Promise.all([rpc('crm_prtop', { n: 50 }), rpc('crm_prcheck', {})]).then(function (d) { S.top = d[0]; S.chk = d[1]; drawTop(); }).catch(function (e) { toast(errMsg(e), true); }); return; }
    var rows = (S.top.rows || []).filter(function (r) { return !S.tdue || r.refresh; }), due = (S.top.rows || []).filter(function (r) { return r.refresh; }).length;
    $('main').innerHTML = checkCard(S.chk || {}) + '<h3>Top ' + esc(S.top.n) + ' refresh list</h3><p class="s">Resources ranked by what they cost across the ' + esc(S.top.tenders) + ' past tender(s) with build-ups (net amount for the bill quantity). ' +
        'Refresh these monthly: get quotes for the ones marked <b>Refresh</b> (price over 6 months old, no date, Conf. C or no valid quote).' + (Number(S.top.other_items) ? ' B$ ' + money(S.top.other_items) + ' of past lines is left out: those workbooks used the same code for another item.' : '') + '</p>' +
      '<div class="tiles">' + tile((S.top.rows || []).length, 'resources on the list', '') + tile(due, 'due for refresh', due ? 'amb' : '') + tile('B$ ' + money(S.top.total), 'value in past build-ups', '') + '</div>' +
      '<div class="bar"><label class="chk"><input type="checkbox" id="tDue"' + (S.tdue ? ' checked' : '') + '> Only those due for refresh</label><button class="btn" id="tXl" type="button">Download Excel</button></div>' +
      (rows.length ? '<div class="tbl"><table data-c="k=Code;t=Resource;v=Library price B$;m=Unit|Conf.|Price date|Refresh"><thead><tr><th class="r">#</th><th>Code</th><th>Resource</th><th>Unit</th><th class="r">Library price B$</th><th>Conf.</th><th>Price date</th><th>Best valid quote</th>' +
        '<th class="r">Value B$</th><th class="r">Share</th><th class="r">Tenders</th><th>Refresh</th></tr></thead><tbody>' +
        rows.map(function (r) { var b = r.best;
          return '<tr class="click" data-code="' + esc(r.code) + '"><td class="r" data-l="#">' + esc(r.rank) + '</td><td data-l="Code"><b>' + esc(r.code) + '</b></td><td data-l="Resource">' + esc(r.name) +
            (r.past_name && r.past_name.toLowerCase() !== String(r.name).toLowerCase() ? '<div class="s" title="Description in the past workbooks: check the code means the same resource">past: ' + esc(r.past_name) + '</div>' : '') + '</td>' +
            '<td data-l="Unit">' + esc(r.unit) + '</td><td class="r" data-l="Library price B$"><b>' + money(r.price) + '</b></td><td data-l="Conf."><span class="c c' + esc(r.conf) + '">' + esc(r.conf) + '</span></td>' +
            '<td data-l="Price date">' + fdate(r.price_date) + ' ' + ageBadge(r.age) + '</td><td data-l="Best valid quote">' + (b ? money(b.price) + '<div class="s">' + esc(b.basis) + '</div>' : '<span class="s">none</span>') + '</td>' +
            '<td class="r" data-l="Value B$">' + money(r.value) + '</td><td class="r" data-l="Share">' + esc(r.share) + '%</td><td class="r" data-l="Tenders">' + esc(r.tenders) + '<div class="s">last ' + esc(r.last_tender) + '</div></td>' +
            '<td data-l="Refresh">' + (r.refresh ? '<span class="b amb">Refresh</span>' : '<span class="b ok">OK</span>') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="s">' + (S.top.rows && S.top.rows.length ? 'Nothing due for refresh.' : 'No past build-ups with library resource codes yet: load the past tender workbooks under Past tenders.') + '</p>');
    $('tDue').onchange = function () { S.tdue = this.checked; drawTop(); };
    $('tXl').onclick = function () {
      needXlsx().then(function (X) {
        var aoa = [['Rank', 'Code', 'Resource', 'Unit', 'Library price B$', 'Conf.', 'Price date', 'Age', 'Best valid quote B$', 'Quote basis', 'Value in past build-ups B$', 'Share %', 'Tenders', 'Last tender', 'Refresh', 'New quote B$', 'Supplier', 'Quote date', 'Notes']]
          .concat(rows.map(function (r) { return [r.rank, r.code, r.name, r.unit, r.price, r.conf, r.price_date || '', { red: 'over 12 months', amber: 'over 6 months', nodate: 'no date' }[r.age] || '',
            r.best ? r.best.price : '', r.best ? r.best.basis : '', r.value, r.share, r.tenders, r.last_tender, r.refresh ? 'Refresh' : 'OK', '', '', '', '']; }));
        var ws = X.utils.aoa_to_sheet(aoa), wb = X.utils.book_new();
        ws['!cols'] = [6, 9, 44, 8, 12, 6, 11, 14, 12, 26, 14, 8, 8, 10, 9, 12, 22, 11, 24].map(function (w) { return { wch: w }; });
        X.utils.book_append_sheet(wb, ws, 'Top ' + S.top.n);
        X.writeFile(wb, 'ARZA rate library top ' + S.top.n + ' refresh list ' + today() + '.xlsx');
      }).catch(function (e) { toast(errMsg(e), true); });
    };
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
      '<p class="s">Quantities are copied as fixed numbers. Lines whose code and wording are in the library take today\'s library price; other lines keep the past price as a fixed price. Edit the build-up afterwards to link Outputs keys.</p>' +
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
  function importRefused(file, kind) {   // v5.16.1: only the masterlist loads here; say where the file belongs
    $('imOut').innerHTML = '<div class="note bad"><b>' + (kind === 'priced' ? 'This is a priced workbook, not the masterlist.' : 'This is not the masterlist.') + '</b><br>' + esc(file) +
        ' was not read and nothing has changed. This page only takes the full masterlist (it has the tabs Suppliers and ARZA SOR), because a load here replaces the library.</div>' +
      (kind === 'priced' ? '<ul class="s"><li><b>To keep it as a past tender:</b> open Past tenders › Load past tender workbooks, and pick it there.</li>' +
          '<li><b>To price a tender:</b> open the tender in the Estimate Engine › Load blank BQ, and pick the client\'s BQ. The tender must be in QS CRM Tenders first.</li></ul>' +
          '<div class="bar"><button class="btn pri" id="imPast" type="button">Open Past tenders</button><a class="btn" href="estimate.html">Open Estimate Engine</a></div>'
        : '<ul class="s"><li><b>Supplier prices:</b> load them on the Capture tab.</li><li><b>Priced tenders:</b> load them on the Past tenders tab.</li></ul>');
    if ($('imPast')) $('imPast').onclick = function () { S.pastOpen = true; setTab('past'); };
  }
  function drawImport() {
    if (!writer()) { setTab('res'); return; }
    var n = (S.lib.resources || []).length;
    $('main').innerHTML = '<div class="card2"><h3>Load masterlist v4</h3><ol class="s"><li>Open "ARZA Tender Pricing Masterlist - Dec 2026 v4" › File › Download › Microsoft Excel (.xlsx).</li>' +
      '<li>Pick the file here. Tabs read: Resources, Quotes, Suppliers, ARZA SOR, Build-ups, Outputs, Labour &amp; Plant, Settings, Log (by header name, header row 4).</li>' +
      '<li>Check the counts and warnings, then Load. Formula columns (best quote, stock, SSOR look-ups) are worked out here instead.</li></ol>' +
      '<input type="file" id="imFile" accept=".xlsx,.xls"><div id="imOut"></div></div>' +
      (n ? '<div class="note w">The library already holds ' + n + ' resources. Loading again replaces resources, quotes, suppliers, ARZA SOR, build-ups, Outputs and Labour &amp; Plant with the file (changes made here since are lost); captured quotes (C-…), the price log and past tenders are kept.</div>' : '');
    $('imFile').onchange = function () {
      var f = this.files[0]; if (!f) return;
      $('imOut').innerHTML = '<p class="s">Reading ' + esc(f.name) + '…</p>';
      needXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
        var bad = window.PricingRead.wrongFile(window.XLSX.read(buf, { type: 'array', bookSheets: true }).SheetNames);
        if (bad) { importRefused(f.name, bad); return; }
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

  /* ---------- v5.40.0: client schedules of rates (MOE, MINDEF, JKR), read only. The rates are the ones stored under FM > Schedule of rates: one copy, two screens. v5.41.0: a schedule with no FM contract (MINDEF, JKR) is imported here ---------- */
  var CLIENTS = { moe: 'MOE', mindef: 'MINDEF', jkr: 'JKR' }, CSTEP = 200;
  function clientKey() { var k = location.hash.slice(1).toLowerCase(); return Object.prototype.hasOwnProperty.call(CLIENTS, k) ? k : ''; }
  function route() {   // the address decides: pricing.html#moe = the MOE schedule, no client = the Rate Library tabs
    var k = clientKey(); if (k === S.cl) return;
    S.cl = k; S.cq = ''; S.csec = ''; S.clr = null; markClient(); if (S.me) draw();
  }
  function markClient() {
    $('tabs').hidden = !!S.cl;
    document.querySelectorAll('.ph .seg a').forEach(function (a) {
      var h = a.getAttribute('href'), on = S.cl ? h === 'pricing.html#' + S.cl : h === 'pricing.html';
      a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function drawClient() {
    $('main').innerHTML = '<p class="s">Loading…</p>'; S.clr = null; clientGet(0);
  }
  function clientGet(off) {
    var n = S.cseq = (S.cseq || 0) + 1;
    return rpc('crm_prclient', { client: CLIENTS[S.cl], q: S.cq, section: S.csec, limit: CSTEP, offset: off }).then(function (d) {
      if (n !== S.cseq || !S.cl) return;   // a newer search or another page is open
      if (off && S.clr) d.items = S.clr.items.concat(d.items);
      S.clr = d; clientShow();
    }).catch(function (e) { if (n !== S.cseq || !S.cl) return; if (!$('cList')) $('main').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; else toast(errMsg(e), true); });
  }
  function clientShow() {
    var d = S.clr, nm = CLIENTS[S.cl];
    var imp = writer() && S.cl !== 'moe' && (d.own || !d.all);   // a schedule read from FM is changed under FM
    if (!d.all) {
      $('main').innerHTML = '<div class="card"><h2>' + nm + ' schedule of rates</h2><p class="s">No ' + nm + ' rates loaded yet. They will show here once the ' + nm + ' schedule is loaded.</p>' + (imp ? '<button class="btn pri" id="cImp" type="button">Import from Excel</button>' : '') + '</div>';
      if (imp) $('cImp').onclick = clientImport;
      return;
    }
    if (!$('cList')) {
      $('main').innerHTML = '<div class="bar top1"><input id="cQ" type="search" placeholder="Search item no., page or description…" aria-label="Search the ' + nm + ' schedule of rates" value="' + esc(S.cq) + '">' +
        '<select id="cS" aria-label="Section"><option value="">All sections</option>' + d.sections.map(function (x) { return '<option value="' + esc(x.section) + '"' + (x.section === S.csec ? ' selected' : '') + '>' + esc(x.section || 'No section') + ' (' + x.n + ')</option>'; }).join('') + '</select>' + (imp ? '<button class="btn" id="cImp" type="button">Import from Excel</button>' : '') + '</div>' +
        '<p class="s">' + nm + ' schedule of rates: ' + d.all.toLocaleString('en-GB') + ' items, loaded ' + fdate(d.loaded) + '. Client rates before any contract deduction.' +
        (d.own ? '' : ' Same rates as FM › Schedule of rates (' + esc(d.arza_no) + '): an import there updates this page.') + '</p><div id="cList"></div>';
      if (imp) $('cImp').onclick = clientImport;
      $('cQ').oninput = function () { S.cq = this.value; clearTimeout(redrawT); redrawT = setTimeout(function () { clientGet(0); }, 250); };
      $('cS').onchange = function () { S.csec = this.value; clientGet(0); };
    }
    var L = d.items;
    $('cList').innerHTML = !L.length ? '<p class="s">No item matches.</p>' :
      '<div class="tbl"><table data-c="k=Item no.;t=Description;v=Rate B$;m=Unit|Page"><thead><tr><th>Item no.</th><th>Page</th><th>Description</th><th>Unit</th><th class="r">Rate B$</th></tr></thead><tbody>' +
      L.map(function (r) { return '<tr><td data-l="Item no."><b>' + esc(r.item_id) + '</b></td><td data-l="Page" class="nw">' + esc(r.page) + '</td><td data-l="Description">' + esc(r.description) + (r.remarks ? '<div class="s">' + esc(r.remarks) + '</div>' : '') + clientRates(r) +
        '</td><td data-l="Unit">' + esc(r.unit) + '</td><td class="r" data-l="Rate B$">' + (r.rates && r.rates.length > 1 ? '<span class="nw">' + r.rates.length + ' rates</span>' : '<b>' + money(r.rates ? r.rates[0].r : r.rate) + '</b>') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="s">Showing ' + L.length.toLocaleString('en-GB') + ' of ' + d.total.toLocaleString('en-GB') + '.</p>' + (L.length < d.total ? '<button class="btn" id="cMore" type="button">Load ' + Math.min(CSTEP, d.total - L.length) + ' more</button>' : '');
    if ($('cMore')) $('cMore').onclick = function () { this.disabled = true; clientGet(L.length); };
  }

  function clientRates(r) {   // several rates: each with its column heading from the book; a single rate shows only its heading, if it has one
    var L = r.rates || []; if (!L.length || (L.length === 1 && !L[0].l)) return '';
    if (L.length === 1) return '<div class="s">' + esc(L[0].l) + '</div>';
    return '<div class="crl">' + L.map(function (x) { return '<div><span>' + esc(x.l || 'Rate') + '</span><b>' + money(x.r) + '</b></div>'; }).join('') + '</div>';
  }
  function clientImport() {
    var k = S.cl, nm = CLIENTS[k], had = S.clr ? S.clr.all : 0;
    dialog('<h3>Import the ' + nm + ' schedule of rates</h3><p class="s">Excel columns: Item, Rate column, Section, Page, Description, Unit, Rate (B$), Remarks. An item with several rates has one row for each, with the heading of the rate in "Rate column".' +
      (had ? ' The file replaces the ' + had.toLocaleString('en-GB') + ' items loaded now.' : '') + '</p><input type="file" id="ciFile" accept=".xlsx,.xls" aria-label="Excel file"><div id="ciOut"></div>', function () {
      $('ciFile').onchange = function () {
        var f = this.files[0]; if (!f) return;
        $('ciOut').innerHTML = '<p class="s">Reading ' + esc(f.name) + '…</p>';
        needXlsx().then(function (X) { return f.arrayBuffer().then(function (buf) {
          var wb = X.read(buf, { type: 'array' }), r = { found: false };
          wb.SheetNames.some(function (n) { r = window.ClientRead.read(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true })); return r.found; });
          if ($('ciOut')) clientCheck(k, f.name, r, had);
        }); }).catch(function (e) { if ($('ciOut')) $('ciOut').innerHTML = '<div class="note bad">' + esc(errMsg(e)) + '</div>'; });
      };
    });
  }
  function clientCheck(k, file, r, had) {   // what the file holds, before anything is loaded
    var nf = function (n) { return n.toLocaleString('en-GB'); }, E = r.errors || [];
    if (!r.found || (!r.items.length && !E.length)) { $('ciOut').innerHTML = '<div class="note bad">No schedule of rates in this file: a sheet with the columns Item, Description and Rate (B$) is needed. Nothing has changed.</div>'; return; }
    $('ciOut').innerHTML = '<p><b>' + nf(r.items.length) + ' items, ' + nf(r.rates) + ' rates</b>' + (r.blank ? ', ' + nf(r.blank) + ' without a rate' : '') + '</p>' +
      (E.length ? '<div class="note bad"><b>Fix in the file first (' + nf(E.length) + '):</b><br>' + E.slice(0, 20).map(esc).join('<br>') + (E.length > 20 ? '<br>…' : '') + '</div>' : '') +
      '<div class="tbl"><table data-c="t=Section;v=Rates;m=Items"><thead><tr><th>Section</th><th class="r">Items</th><th class="r">Rates</th></tr></thead><tbody>' + r.sections.map(function (x) { return '<tr><td data-l="Section">' + esc(x.section || 'No section') + '</td><td class="r" data-l="Items">' + nf(x.items) + ' items</td><td class="r" data-l="Rates">' + nf(x.rates) + ' rates</td></tr>'; }).join('') + '</tbody></table></div>' +
      (E.length ? '' : (had ? '<label class="chk"><input type="checkbox" id="ciRep"> Replace the ' + nf(had) + ' items loaded now</label>' : '') + '<div class="bar" style="margin-top:10px"><button class="btn pri" id="ciGo" type="button">Load ' + nf(r.items.length) + ' items into ' + CLIENTS[k] + '</button></div>');
    if ($('ciGo')) $('ciGo').onclick = function () {
      var b = this; if (had && !$('ciRep').checked) { toast('Tick Replace first', true); return; }
      b.disabled = true; b.textContent = 'Loading…';
      rpc('crm_prclientimport', { client: CLIENTS[k], file: file, replace: !!had, items: r.items }).then(function (d) {
        toast('Loaded ' + nf(d.items) + ' items, ' + nf(d.rates) + ' ' + d.client + ' rates'); closeDialog();
        if (S.cl === k) { S.cq = ''; S.csec = ''; drawClient(); }
      }).catch(function (e) { toast(errMsg(e), true); b.disabled = false; b.textContent = 'Load ' + nf(r.items.length) + ' items into ' + CLIENTS[k]; });
    };
  }

  /* ---------- start ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $('lgForm').onsubmit = signIn;
    $('btnOut').onclick = signOut;
    $('dlgX').onclick = closeDialog;
    $('dlg').onclick = function (e) { if (e.target === this) closeDialog(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('dlg').hidden) closeDialog(); });
    document.querySelectorAll('#tabs [data-t]').forEach(function (b) { b.onclick = function () { S.last[b.closest('.tg').dataset.g] = b.dataset.t; setTab(b.dataset.t); }; });
    document.querySelectorAll('#tabs [data-tg]').forEach(function (b) { b.onclick = function () { setTab(S.last[b.dataset.tg]); }; });
    if (location.hash === '#moved' || location.hash === '#bu') { S.tab = 'bu'; S.bf = location.hash === '#moved' ? 'moved' : ''; markTab(); }
    else if (/^#(top|past|quo|res|match|cap)$/.test(location.hash)) { S.tab = location.hash === '#match' ? 'quo' : location.hash.slice(1); S.match = location.hash === '#match'; markTab(); }
    else if (/^#q=/.test(location.hash)) { S.tab = 'res'; try { S.q = decodeURIComponent(location.hash.slice(3)); } catch (x) { S.q = ''; } markTab(); }   // v5.53.0: from the search box
    route(); window.addEventListener('hashchange', route);
    document.querySelector('.ph a[href="pricing.html"]').onclick = function (e) { if (!S.cl || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); history.pushState(null, '', 'pricing.html'); route(); };
    window.addEventListener('popstate', route);
    $('main').addEventListener('click', function (e) { var tr = e.target.closest && e.target.closest('tr[data-code]'); if (tr) openItem(tr.dataset.code); });
    document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href="#"]'); if (a) e.preventDefault(); }, true);
    try {
      PageHead.auth(client).then(function (msg) { return client().auth.getSession().then(function (r) { if (r.data && r.data.session) load(); else showLogin(msg); }); });
    } catch (e) { showLogin(errMsg(e)); }
  });
})();
