/*
 * QS CRM v5.12.0 — shared header of the own pages (pricing.html = Arza Schedule of Rates, estimate.html = Estimate Engine).
 * v5.12.0: the same top bar as QS CRM: every menu (by permission), the bell, the theme button and the account menu. The menus open
 * index.html#view=<page>; keep NAV in step with the menu in index.html.
 * v5.19.0: PageHead.auth(client) adds Forgot password? to the sign-in card, Change password to the account menu and the reset-link dialog.
 * PageHead.me(me) after sign-in, PageHead.me(null) after sign-out. The version is read from the VERSION file of the site.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var HON = /^(hj|hjh|haji|hajah|awg|awang|dk|dayang|pg|pengiran|dr|ir|mr|mrs|ms|dato|datin|datuk|tuan|puan|en|encik|cik)\.?$/i;
  function words(n) { return String(n || '').replace(/\([^)]*\)/g, ' ').split(/\s+/).filter(function (w) { return /^[A-Za-z\u00C0-\u024F]/.test(w); }); }
  /* the name people see, as in QS CRM: display name, else the full name (short ones) or first name, else the email name */
  function dispName(m) {
    var d = String(m.display_name || '').trim(); if (d) return d;
    var w = words(m.full_name); if (w.length) { var f = w.join(' '); if (f.length <= 22) return f; var g = w.filter(function (x) { return !HON.test(x); }); return g[0] || w[0]; }
    var e = String(m.email || '').split('@')[0]; return e.charAt(0).toUpperCase() + e.slice(1);
  }
  function initials(m) { var w = words(m.full_name), g = w.filter(function (x) { return !HON.test(x); }); if (!g.length) g = w; if (!g.length) g = words(dispName(m));
    return ((g[0] || '?').charAt(0) + (g.length > 1 ? g[g.length - 1].charAt(0) : '')).toUpperCase(); }
  function roleName(r) { return { admin: 'Admin', qs: 'QS', viewer: 'Management', pm: 'Project manager', site: 'Project engineer', proc: 'Procurement', prv: 'Pricing viewer' }[r] || r || ''; }
  function perm(m, p) { return !!(m && m.perms && m.perms.indexOf(p) >= 0); }
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  /* [page, label, permission, description]; a menu = [label, [items]]. "!x.html" = one of the own pages */
  var NAV = [['dash', 'Dashboard', 'dash.read'], ['tenders', 'Tenders', 'tender.read'],
    ['Contract', [['rev', 'Rationalized BQ', 'tender.read', 'Revisions of the contract BQ, approvals'], ['asbuilt', 'As-built', 'tender.read', 'Measured quantities vs contract']]],
    ['projects', 'Works', 'project.read'], ['fm', 'FM', 'project.read'], ['docs', 'Documents', 'project.read'],
    ['ASOR', [['!pricing.html', 'Rate Library', 'pricing.read', 'Resource prices, build-ups, quotes and suppliers'], ['!estimate.html', 'Estimate Engine', 'pricing.read tender.read', 'Price a client’s blank BQ from the rate library']]],
    ['RFQ', [['rfqs', 'RFQs', 'rfq.read', 'New RFQ, send list, chase today'], ['suppliers', 'Suppliers', 'rfq.read', 'Contacts, categories, zones, verification'], ['queue', 'Review queue', 'rfq.read', 'AI-found suppliers waiting for approval'],
      ['qprices', 'Quote prices', 'rates.read', 'Price history per material from supplier quotes'], ['rateprops', 'Rate proposals', 'rates.read', 'Awarded prices to update the masterlist']]],
    ['Reports', [['reports', 'Tender reports', 'tender.read', 'By type, client group, status; win rate and values'], ['rfqreports', 'RFQ reports', 'rfq.report', 'Reply rate, quotes, response time'], ['perf', 'QS Performance', 'perf.read', 'Contract KPIs, savings, value log'],
      ['fmreports', 'FM reports', 'project.money', 'OCCM, claims, collections, LADs']]]];
  function link(x, m) {
    if (!x[2].split(' ').every(function (k) { return perm(m, k); })) return '';
    var own = x[0].charAt(0) === '!', href = own ? x[0].slice(1) : 'index.html#view=' + x[0], here = own && location.pathname.split('/').pop() === href;
    return '<a href="' + href + '"' + (x[0] === 'fm' ? ' class="navfm"' : here ? ' class="on" aria-current="page"' : '') + '>' + (x[3] ? '<b>' + esc(x[1]) + '</b><span>' + esc(x[3]) + '</span>' : esc(x[1])) + '</a>';
  }
  function navHtml(m) {
    return NAV.map(function (x) {
      if (!Array.isArray(x[1])) return link(x, m);
      var h = x[1].map(function (y) { return link(y, m); }).join('');
      return h ? '<div class="dd' + (x[0] === 'ASOR' ? ' on' : '') + '"><button class="ddb" type="button" aria-haspopup="true" aria-expanded="false">' + x[0] + CHEV + '</button><div class="ddm">' + h + '</div></div>' : '';
    }).join('');
  }
  function avatar(m) { return m.avatar && /^data:image\//.test(m.avatar) ? '<span class="av pic"><img src="' + esc(m.avatar) + '" alt=""></span>' : '<span class="av">' + esc(initials(m)) + '</span>'; }
  var CL = null;   // the page's Supabase client, given to auth()
  function me(m) {
    if (window.BugReport) BugReport.me(m, CL);   // v5.43.0: Report tab (admin)
    $('top').classList.toggle('out', !m); $('brandNm').textContent = m ? 'QS CRM' : 'ARZA SCHEDULE OF RATES (ASOR)';   // v5.19.1: the sign-in page carries the name of ASOR
    document.querySelectorAll('[data-in]').forEach(function (e) { e.hidden = !m; });
    if (!m) { closeAll(); return; }
    $('nav').innerHTML = navHtml(m);
    $('hello').innerHTML = avatar(m) + '<span class="hi">Welcome, <b>' + esc(dispName(m)) + '</b></span><i class="rolechip">' + esc(roleName(m.role)) + '</i>' + CHEV;
    $('meHead').innerHTML = '<b>' + esc(m.full_name || dispName(m)) + '</b><span>' + esc(roleName(m.role)) + '</span>';
    $('btnBell').hidden = $('btnFind').hidden = m.role === 'prv'; $('lnkProf').hidden = m.role === 'prv';   // Pricing viewers have no QS CRM pages
    var e = document.querySelector('.ph a[href="estimate.html"]'), l = document.querySelector('.ph a[href="pricing.html"]');
    if (e) e.hidden = !(perm(m, 'pricing.read') && perm(m, 'tender.read')); if (l) l.hidden = !perm(m, 'pricing.read');
    var c = document.querySelector('.ph .cls'); if (c) c.hidden = !perm(m, 'pricing.read');   // v5.40.0: MOE / MINDEF / JKR schedules of rates
  }
  function closeAll(but) { document.querySelectorAll('.top .open').forEach(function (d) { if (d !== but) { d.classList.remove('open'); var b = d.querySelector('[aria-expanded]'); if (b) b.setAttribute('aria-expanded', 'false'); } }); }
  function menu(on) { $('top').classList.toggle('mnav', on); $('btnMenu').setAttribute('aria-expanded', String(on)); }
  function build() {
    $('top').insertAdjacentHTML('beforeend', '<button class="ibtn burger" id="btnMenu" type="button" aria-label="Menu" aria-expanded="false" data-in hidden>' + svg('<path d="M4 6h16M4 12h16M4 18h16"/>') + '</button>' +
      '<nav class="nav" id="nav" aria-label="QS CRM" data-in hidden></nav><span class="sp"></span>' +
      '<a class="ibtn" id="btnFind" href="index.html#view=find" aria-label="Search" title="Search everything (opens in QS CRM)" data-in hidden>' + svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>') + '</a>' +
      '<a class="ibtn" id="btnBell" href="index.html#view=bell" aria-label="Notifications" title="Notifications (opens in QS CRM)" data-in hidden>' + svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>') + '</a>' +
      '<button class="ibtn" id="btnTheme" type="button"></button>' +
      '<div class="me" data-in hidden><button class="mebtn" id="hello" type="button" aria-haspopup="true" aria-expanded="false" title="My account"></button><div class="ddm right"><div class="mehead" id="meHead"></div>' +
      '<a href="index.html#view=profile" id="lnkProf">My profile</a><button id="btnPw" type="button">Change password</button><a href="index.html#view=whatsnew" id="lnkVer">What’s new<code id="ver"></code></a><button id="btnOut" type="button">Sign out</button></div></div>');
    $('btnMenu').onclick = function (e) { e.stopPropagation(); closeAll(); menu(!$('top').classList.contains('mnav')); };
    $('top').addEventListener('click', function (e) {
      var b = e.target.closest('.ddb,.mebtn'); if (!b) return; e.stopPropagation();
      var d = b.parentNode, on = !d.classList.contains('open'); closeAll(d); d.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on));
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.dd,.me')) closeAll(); if (!e.target.closest('#nav,#btnMenu')) menu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeAll(); menu(false); } });
  }
  function version() {
    var v = $('ver'); if (!v || !window.fetch) return;
    fetch('VERSION', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      t = String(t || '').trim(); if (/^\d+\.\d+\.\d+$/.test(t)) { v.textContent = 'v' + t; v.title = 'QS CRM version ' + t; }
    }).catch(function () {});
  }
  /* v5.10.0: Auto / Day / Night, the same setting as the theme button of QS CRM */
  var NEXT = { auto: 'day', day: 'night', night: 'auto' }, ICON = { auto: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>'),
    day: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'), night: svg('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>') }, TNAME = { auto: 'Auto (follows the device)', day: 'Day', night: 'Night' };
  function mode() { var m = 'auto'; try { m = localStorage.getItem('qscrm.theme') || 'auto'; } catch (e) { /* no storage */ } return NEXT[m] ? m : 'auto'; }
  function theme(m) {
    m = m || mode();
    var dark = m === 'night' || (m === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var b = $('btnTheme'); if (b) { b.innerHTML = ICON[m]; b.title = 'Theme: ' + TNAME[m] + ' — click for ' + TNAME[NEXT[m]].split(' (')[0]; b.setAttribute('aria-label', b.title); }
  }
  function themeButton() {
    var b = $('btnTheme');
    b.onclick = function () { var m = NEXT[mode()]; try { localStorage.setItem('qscrm.theme', m); } catch (e) { /* no storage */ } theme(m); };
    theme();
    if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { if (mode() === 'auto') theme('auto'); }); }
  }
  /* v5.19.0: forgot / change password. Both ASOR pages have #lgForm, #lgEmail, #lgMsg (sign-in card), #dlg, #dlgBody (dialog) and #toast.
     The reset link always comes back to pricing.html, because estimate.html reads its address hash as a tender number. */
  var HASH = location.hash, RESET = /[#&]type=recovery(&|$)/.test(HASH) || HASH === '#newpw', BADLINK = /[#&]error_code=/.test(HASH);
  function loginMsg(t, cls) { $('lgMsg').textContent = t; $('lgMsg').className = 'note' + (cls ? ' ' + cls : ''); }
  function pwErr(e) {
    var c = (e && e.code) || '', m = String((e && e.message) || e);
    if (c === 'same_password') return 'That is already your password. Choose a different one.';
    if (c === 'reauthentication_needed') return 'You signed in more than a day ago. Sign out, sign in again (or use Forgot password? there), then change it.';
    if (c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') return 'Too many reset emails were asked for. Wait an hour, then try again.';
    if (c === 'email_address_not_authorized') return 'The system cannot send email to this address yet. Ask the admin to help you with the password.';
    return /fetch|network/i.test(m) ? 'Cannot reach the server. Check the internet connection, then try again.' : m;
  }
  function pwDialog(client, title) {
    $('dlgBody').innerHTML = '<form id="pwForm"><h2>' + esc(title) + '</h2><p class="s">The same password is used for QS CRM and ASOR.</p>' +
      '<label for="pwA">New password (at least 8 characters)</label><input id="pwA" type="password" autocomplete="new-password" minlength="8" required>' +
      '<label for="pwB" style="margin-top:10px">Repeat new password</label><input id="pwB" type="password" autocomplete="new-password" required>' +
      '<p><button class="btn pri" id="pwGo" type="submit">Save password</button></p><div id="pwMsg" class="note" role="alert"></div></form>';
    $('dlg').hidden = false; document.body.classList.add('noscroll'); $('pwA').focus();
    var say = function (t) { if ($('pwMsg')) { $('pwMsg').textContent = t; $('pwMsg').className = 'note' + (t ? ' bad' : ''); } };
    $('pwForm').onsubmit = function (e) {
      e.preventDefault(); var a = $('pwA').value;
      if (a.length < 8) return say('Use at least 8 characters.');
      if (a !== $('pwB').value) return say('The two passwords differ.');
      say(''); $('pwGo').disabled = true;
      client().auth.updateUser({ password: a }).then(function (r) {
        if (r.error) throw r.error;
        $('dlgX').click(); var t = $('toast'); t.textContent = 'Password changed'; t.className = 'toast show'; setTimeout(function () { t.className = 'toast'; }, 3500);
      }).catch(function (x) { say(pwErr(x)); if ($('pwGo')) $('pwGo').disabled = false; });
    };
  }
  function forgot(client) {
    var em = $('lgEmail').value.trim();
    if (!/^[^@\s]+@[^@\s]+$/.test(em)) { loginMsg('Type your email above first, then click Forgot password?', 'bad'); $('lgEmail').focus(); return; }
    var b = $('lgForgot'); b.disabled = true; loginMsg('Sending…');
    client().auth.resetPasswordForEmail(em, { redirectTo: new URL('pricing.html', location.href).href }).then(function (r) {
      if (r.error) throw r.error; loginMsg('If ' + em + ' has an account, a reset link is on its way. Open it on this device. Check the spam folder too.', 'ok');
    }).catch(function (x) { loginMsg(pwErr(x), 'bad'); }).then(function () { b.disabled = false; });
  }
  /* call once at the start; the page looks for a session after it and shows the sign-in card with the message it resolves to */
  function auth(client) {
    CL = client;
    $('lgForm').insertAdjacentHTML('beforeend', '<p style="margin-bottom:0"><button class="lgf" id="lgForgot" type="button">Forgot password?</button></p>');
    $('lgForgot').onclick = function () { forgot(client); };
    $('btnPw').onclick = function () { closeAll(); pwDialog(client, 'Change password'); };
    if (!RESET && !BADLINK) return Promise.resolve('');
    return client().auth.getSession().then(function (r) {
      history.replaceState(null, '', location.pathname + location.search);
      if (!(r.data && r.data.session)) return 'This reset link has expired or was already used. Type your email and click Forgot password? for a new one.';
      if (RESET) pwDialog(client, 'Set a new password');
      return '';
    });
  }
  window.PageHead = { auth: auth, me: me, dispName: dispName, roleName: roleName };
  /* v5.19.1: date and time in the footer, always Brunei time */
  function clock() {
    var d = new Date(), z = 'Asia/Brunei';
    $('fclock').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: z }) + ' · ' +
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: z }) + ' (Brunei)';
  }
  document.addEventListener('DOMContentLoaded', function () { clock(); setInterval(clock, 10000); });
  build(); themeButton(); version();
})();
