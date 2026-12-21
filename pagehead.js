/*
 * QS CRM v5.10.0 — shared header of the own pages (pricing.html = Arza Schedule of Rates, estimate.html = Estimate Engine).
 * Same look as the QS CRM top bar: sticky, logo, page links, version, "Welcome, <display name>" with the role.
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
  function me(m) {
    var w = $('who'); if (!w) return;
    w.innerHTML = m ? ((m.avatar && /^data:image\//.test(m.avatar) ? '<span class="av pic"><img src="' + esc(m.avatar) + '" alt=""></span>' : '<span class="av">' + esc(initials(m)) + '</span>') +
      '<span class="hi">Welcome, <b>' + esc(dispName(m)) + '</b></span><i class="rolechip">' + esc(roleName(m.role)) + '</i>') : '';
    /* page links: QS CRM for everyone but Pricing viewers; Estimate Engine needs pricing + tender read; the rate library needs pricing read */
    var show = function (id, on) { var a = $(id); if (a) a.hidden = !on; };
    show('toCrm', m && m.role !== 'prv');
    show('toEst', m && perm(m, 'pricing.read') && perm(m, 'tender.read'));
    show('toLib', m && perm(m, 'pricing.read'));
    var o = $('btnOut'); if (o) o.hidden = !m;
  }
  function version() {
    var v = $('ver'); if (!v || !window.fetch) return;
    fetch('VERSION', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      t = String(t || '').trim(); if (/^\d+\.\d+\.\d+$/.test(t)) { v.textContent = 'v' + t; v.title = 'QS CRM version ' + t; v.hidden = false; }
    }).catch(function () {});
  }
  /* v5.10.0: Auto / Day / Night, the same setting as the theme button of QS CRM */
  var NEXT = { auto: 'day', day: 'night', night: 'auto' }, ICON = { auto: 'Auto', day: 'Day', night: 'Night' }, TNAME = { auto: 'Auto (follows the device)', day: 'Day', night: 'Night' };
  function mode() { var m = 'auto'; try { m = localStorage.getItem('qscrm.theme') || 'auto'; } catch (e) { /* no storage */ } return NEXT[m] ? m : 'auto'; }
  function theme(m) {
    m = m || mode();
    var dark = m === 'night' || (m === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var b = $('btnTheme'); if (b) { b.textContent = ICON[m]; b.title = 'Theme: ' + TNAME[m] + ' — click for ' + TNAME[NEXT[m]].split(' (')[0]; b.setAttribute('aria-label', b.title); }
  }
  function themeButton() {
    var o = $('btnOut'); if (!o || $('btnTheme')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'btnTheme'; o.parentNode.insertBefore(b, o);
    b.onclick = function () { var m = NEXT[mode()]; try { localStorage.setItem('qscrm.theme', m); } catch (e) { /* no storage */ } theme(m); };
    theme();
    if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { if (mode() === 'auto') theme('auto'); }); }
  }
  window.PageHead = { me: me, dispName: dispName, roleName: roleName };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { themeButton(); version(); }); else { themeButton(); version(); }
})();
