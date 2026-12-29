/*
 * QS CRM v5.43.0 — problem reports, on index.html, pricing.html and estimate.html (admin only).
 * A small Report tab at the right edge opens a panel: Report (words, kind, screenshots; the page, version, device and last error messages go along
 * by themselves) and Open problems (copy the list for Claude, resolve, reopen, delete). Data: crm_buglist / crm_bugsave / crm_bugshot / crm_bugset.
 * BugReport.me(me, client) after sign-in, BugReport.me(null) after sign-out; BugReport.note(text) keeps an error message the page has shown.
 * Load it before the page's own scripts, so errors while the page starts are kept too.
 */
(function () {
  'use strict';
  var KINDS = ['Error', 'Wrong figure', 'Layout', 'Idea'], MAXSHOT = 4, MAXLEN = 690000;
  var errs = [], sb = null, root = null, R = { tab: 'new', kind: 'Error', shots: [], list: null, old: false, open: 0, resolved: 0 };
  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function two(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- the last error messages of this page ---------- */
  function note(m) {
    var d = new Date(); m = String(m || '').replace(/\s+/g, ' ').trim().slice(0, 400); if (!m) return;
    if (errs.length && errs[errs.length - 1].slice(9) === m) return;
    errs.push(two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + ' ' + m); if (errs.length > 8) errs.shift();
  }
  window.addEventListener('error', function (e) { if (e.message) note(e.message + (e.filename ? ' (' + e.filename.split('/').pop().split('?')[0] + ':' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; note('Unhandled: ' + ((r && r.message) || r)); });

  /* ---------- where the person is: menu, page heading, open tabs, open window ---------- */
  function seen(e) { return !!e && e.getClientRects().length > 0 && !(root && root.contains(e)); }
  function texts(sel, max) {
    var out = []; Array.prototype.forEach.call(document.querySelectorAll(sel), function (e) {
      var t = seen(e) ? e.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; if (t && out.indexOf(t) < 0 && out.length < max) out.push(t); });
    return out;
  }
  function where() {
    var p = texts('main h1,main h2,.ph h1', 1), own = location.pathname.split('/').pop();
    if (own === 'pricing.html') p = ['ASOR › Rate Library']; else if (own === 'estimate.html') p = ['ASOR › Estimate Engine'];
    p = p.concat(texts('main .tabs a.on,#tabs button.on,.ph .cls a.on', 4));
    var no = seen($('dNo')) ? [$('dNo').textContent.trim()].concat(texts('#dTabs a.on', 1)) : [];
    return p.concat(no, texts('.modal:not(.hidden) .mh h3,#dlg:not([hidden]) h2', 2)).filter(Boolean).join(' › ').slice(0, 300);
  }
  function version() { var s = document.querySelector('script[src*="report.js?v="]'); return s ? s.src.split('?v=')[1] : ''; }
  function device() {
    var u = navigator.userAgent, b = /Edg\//.test(u) ? 'Edge' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Browser',
      o = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'other';
    return b + ', ' + o + ', ' + window.innerWidth + ' x ' + window.innerHeight + ', ' + (document.documentElement.getAttribute('data-theme') === 'dark' ? 'night' : 'day');
  }

  /* ---------- data ---------- */
  function rpc(fn, p) {
    var c = sb && sb(); if (!c) return Promise.reject(new Error('Not signed in'));
    return c.rpc(fn, { p: p || {} }).then(function (r) { if (r.error) throw new Error(String(r.error.message || r.error).replace(/^AUTH:\s*/, '')); return r.data; },
      function (e) { throw new Error('Cannot reach the server: ' + ((e && e.message) || e)); });
  }
  function load() {
    return rpc('crm_buglist', { resolved: R.old }).then(function (d) { R.list = d.items; R.open = d.open; R.resolved = d.resolved; count(); if (R.tab === 'list') drawList(); });
  }
  function count() { if (!root) return; $('qrN').textContent = R.open || ''; $('qrN').hidden = !R.open; $('qrT2').textContent = 'Open problems' + (R.open ? ' (' + R.open + ')' : ''); }
  function say(t, bad) { $('qrMsg').textContent = t || ''; $('qrMsg').className = bad ? 'bad' : ''; }

  /* ---------- screenshots: made smaller in the browser, kept as JPG ---------- */
  function shrink(src, w, h) {
    var k = Math.min(1, 1600 / Math.max(w, h)), out = '', c, x;
    for (var i = 0; i < 6; i++) {
      c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', i ? 0.7 : 0.82); if (out.length <= MAXLEN) return out; k *= 0.8;
    }
    throw new Error('This picture is too large');
  }
  function add(data) { if (R.shots.length >= MAXSHOT) { say('At most ' + MAXSHOT + ' screenshots', true); return; } R.shots.push(data); drawShots(); say(''); }
  function addFile(f) {
    if (!f || !/^image\//.test(f.type)) { say('That is not a picture', true); return; }
    var u = URL.createObjectURL(f), im = new Image();
    im.onload = function () { try { add(shrink(im, im.naturalWidth, im.naturalHeight)); } catch (e) { say(e.message, true); } URL.revokeObjectURL(u); };
    im.onerror = function () { say('This picture cannot be opened here. Save it as JPG or PNG.', true); URL.revokeObjectURL(u); };
    im.src = u;
  }
  function capture() {
    var st = null, v = document.createElement('video'); say('');
    navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true }).then(function (s) {
      st = s; root.style.visibility = 'hidden'; v.muted = true; v.srcObject = s; return v.play();
    }).then(function () { return new Promise(function (ok) { setTimeout(ok, 450); }); })   // the panel and the browser's own question are gone by then
      .then(function () { add(shrink(v, v.videoWidth, v.videoHeight)); })
      .catch(function (e) { if (!e || e.name !== 'NotAllowedError') say('Could not take the picture: ' + ((e && e.message) || e), true); })
      .then(function () { if (st) st.getTracks().forEach(function (t) { t.stop(); }); root.style.visibility = ''; });
  }
  function drawShots() {
    $('qrShots').innerHTML = R.shots.map(function (d, i) { return '<span><img src="' + d + '" alt="Screenshot ' + (i + 1) + '"><button type="button" data-x="' + i + '" aria-label="Remove screenshot ' + (i + 1) + '">×</button></span>'; }).join('');
  }

  /* ---------- the text for Claude ---------- */
  function asText(b) {
    return ['#' + b.id + ' · ' + b.kind + (b.urgent ? ' · STOPS MY WORK' : '') + ' · ' + b.at + (b.version ? ' · v' + b.version : ''), 'Where: ' + (b.place || '?') + (b.page ? ' [' + b.page + ']' : ''), 'Problem: ' + b.detail]
      .concat(b.device ? ['Device: ' + b.device] : [], b.errors.length ? ['Error messages: ' + b.errors.join(' | ')] : [], b.shots.length ? ['Screenshots: ' + b.shots.length + ' (bug_shots id ' + b.shots.join(', ') + ')'] : []).join('\n');
  }
  function listText(L) {
    return 'QS CRM: ' + L.length + ' open problem report' + (L.length === 1 ? '' : 's') + '. Please fix ' + (L.length === 1 ? 'it' : 'them') + '. The reports and screenshots are in the QS CRM database (tables bug_reports, bug_shots). ' +
      'When a fix is live, close its report with crm_bugfixed(array[numbers], version, note).\n\n' + L.map(asText).join('\n\n');
  }
  function copy(t, b) {
    var ok = function () { var o = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = o; }, 1800); };
    var old = function () { var a = document.createElement('textarea'); a.value = t; root.appendChild(a); a.select(); var y = document.execCommand('copy'); a.remove(); if (y) ok(); else say('Could not copy', true); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(ok, old); else old();
  }

  /* ---------- screen ---------- */
  var CSS = '#qr{font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink)}#qr [hidden]{display:none!important}#qr *{box-sizing:border-box}' +
    '#qrTab{position:fixed;right:0;top:62%;z-index:64;writing-mode:vertical-rl;display:flex;align-items:center;gap:6px;padding:11px 5px;border:1px solid rgba(255,255,255,.35);border-right:0;border-radius:8px 0 0 8px;background:var(--bar);color:#fff;font:600 12px/1.2 inherit;font-family:inherit;cursor:pointer;opacity:.8;touch-action:none;user-select:none;-webkit-user-select:none}' +
    '#qrTab:hover,#qrTab:focus-visible{opacity:1}#qrN{writing-mode:horizontal-tb;min-width:17px;padding:1px 4px;border-radius:9px;background:#a8322d;font-size:11px;text-align:center}' +
    '#qrP{position:fixed;right:12px;bottom:12px;z-index:80;width:min(430px,calc(100vw - 24px));max-height:min(720px,calc(100vh - 24px));max-height:min(720px,calc(100dvh - 24px));display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.35)}' +
    '#qrH{display:flex;align-items:center;gap:2px;padding:6px 6px 0 10px;border-bottom:1px solid var(--line)}#qrH button{border:0;background:none;color:var(--ink2);font:inherit;font-weight:600;padding:10px;cursor:pointer;border-bottom:2px solid transparent}#qrH button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--accent,#c8762b)}#qrH #qrX{margin-left:auto;font-size:22px;line-height:1;min-width:40px}' +
    '#qrB{overflow:auto;padding:12px 14px;overscroll-behavior:contain}#qrF{padding:10px 14px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center;flex-wrap:wrap}#qrMsg{flex:1 1 100%;font-size:13px;color:var(--ok)}#qrMsg:empty{display:none}#qrMsg.bad{color:var(--bad)}' +
    '#qr textarea{display:block;width:100%;min-height:96px;resize:vertical;padding:8px 10px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink);font:inherit}#qr .qb{font:inherit;font-size:13px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:7px;padding:7px 11px;min-height:34px;cursor:pointer}#qr .qb:hover{background:var(--hover)}#qr .qb.pri{background:var(--bar);border-color:var(--bar);color:#fff}[data-theme=dark] #qr .qb.pri{background:#3f33c9;border-color:#3f33c9}#qr .qb:disabled{opacity:.5}' +
    '#qr .qk{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}#qr .qk .on{background:var(--sel);border-color:var(--bar);font-weight:600}[data-theme=dark] #qr .qk .on{border-color:#aeb3ff}#qr .qs{font-size:12.5px;color:var(--ink2);overflow-wrap:anywhere}#qr label.qc{display:flex;gap:7px;align-items:center;margin:10px 0;font-size:13.5px;color:var(--ink)}#qr label.qc input{width:18px;height:18px;margin:0}' +
    '#qrShots{display:flex;flex-wrap:wrap;gap:8px}#qrShots:not(:empty){margin-top:10px}#qrShots span{position:relative}#qrShots img{height:64px;max-width:120px;object-fit:cover;border:1px solid var(--line);border-radius:6px;display:block}#qrShots button{position:absolute;top:-7px;right:-7px;width:24px;height:24px;padding:0;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;line-height:1}' +
    '#qr .qi{padding:11px 0;border-bottom:1px solid var(--line)}#qr .qi:first-child{padding-top:0}#qr .qi:last-child{border:0}#qr .qi p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}#qr .qg{display:inline-block;font-size:11.5px;font-weight:600;border-radius:9px;padding:1px 7px;background:var(--mutebg);color:var(--ink2)}#qr .qg.u{background:var(--badbg);color:var(--bad)}#qr .qa{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}#qr .qi img{max-width:100%;border:1px solid var(--line);border-radius:6px;margin-top:8px;display:block}' +
    '@media (max-width:720px){#qrTab{padding:9px 3px;font-size:11px;opacity:.7}#qrP{right:0;left:0;bottom:0;width:auto;border-radius:12px 12px 0 0;max-height:88vh;max-height:88dvh}#qr textarea{font-size:16px}#qr .qb{min-height:40px}}@media print{#qr{display:none}}';
  function build() {
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    root = document.createElement('div'); root.id = 'qr';
    root.innerHTML = '<button id="qrTab" type="button" title="Report a problem (drag up or down to move this tab)">Report<b id="qrN" hidden></b></button>' +
      '<section id="qrP" role="dialog" aria-label="Problem reports" hidden><div id="qrH" role="tablist"><button type="button" role="tab" id="qrT1">Report</button><button type="button" role="tab" id="qrT2">Open problems</button><button type="button" id="qrX" aria-label="Close">×</button></div>' +
      '<div id="qrB"><div id="qrNew"><div class="qk" id="qrK"></div><textarea id="qrD" maxlength="4000" aria-label="What went wrong" placeholder="What went wrong? What did you expect?"></textarea>' +
      '<label class="qc"><input type="checkbox" id="qrU">It stops my work</label><div class="qa"><button type="button" class="qb" id="qrCap">Capture screen</button><button type="button" class="qb" id="qrAdd">Add picture</button><input type="file" id="qrFile" accept="image/*" multiple hidden></div>' +
      '<div id="qrShots"></div><p class="qs" id="qrW"></p></div><div id="qrList"></div></div><div id="qrF"><div id="qrMsg"></div></div></section>';
    document.body.appendChild(root);
    /* the page's own click and Escape rules must not see these: a menu or window stays open while you report it */
    root.addEventListener('click', function (e) { e.stopPropagation(); });
    root.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') show(false); });
    $('qrX').onclick = function () { show(false); };
    $('qrT1').onclick = function () { tab('new'); }; $('qrT2').onclick = function () { tab('list'); };
    $('qrK').onclick = function (e) { var b = e.target.closest('button'); if (b) { R.kind = b.textContent; drawKinds(); } };
    $('qrCap').hidden = !(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) || /Android|iPhone|iPad/.test(navigator.userAgent); $('qrCap').onclick = capture;
    $('qrAdd').onclick = function () { $('qrFile').click(); };
    $('qrFile').onchange = function () { Array.prototype.slice.call(this.files, 0, MAXSHOT).forEach(addFile); this.value = ''; };
    $('qrShots').onclick = function (e) { var b = e.target.closest('[data-x]'); if (b) { R.shots.splice(+b.dataset.x, 1); drawShots(); } };
    root.addEventListener('paste', function (e) {
      var f = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (x) { return /^image\//.test(x.type); });
      if (f.length && R.tab === 'new') { e.preventDefault(); f.forEach(addFile); }
    });
    $('qrList').onclick = act; dragTab(); drawKinds();
  }
  function dragTab() {
    var b = $('qrTab'), y0 = null, t0 = 0, moved = false, put = function (y) { b.style.top = Math.max(10, Math.min(88, y)) + '%'; };
    try { var s = parseFloat(localStorage.getItem('qscrm.reportTab')); if (s) put(s); } catch (e) { /* no storage */ }
    b.onpointerdown = function (e) { y0 = e.clientY; t0 = b.getBoundingClientRect().top; moved = false; b.setPointerCapture(e.pointerId); };
    b.onpointermove = function (e) { if (y0 == null) return; if (Math.abs(e.clientY - y0) > 6) moved = true; if (moved) put((t0 + e.clientY - y0) / window.innerHeight * 100); };
    b.onpointerup = b.onpointercancel = function () { y0 = null; if (moved) try { localStorage.setItem('qscrm.reportTab', String(parseFloat(b.style.top))); } catch (e) { /* no storage */ } };
    b.onclick = function () { if (moved) { moved = false; return; } show(true); };
  }
  function drawKinds() { $('qrK').innerHTML = KINDS.map(function (k) { return '<button type="button" class="qb' + (k === R.kind ? ' on' : '') + '" aria-pressed="' + (k === R.kind) + '">' + k + '</button>'; }).join(''); }
  function show(on) { $('qrP').hidden = !on; $('qrTab').hidden = on; if (on) tab('new'); else $('qrTab').focus(); }
  function tab(t) {
    R.tab = t; say(''); $('qrT1').setAttribute('aria-selected', t === 'new'); $('qrT2').setAttribute('aria-selected', t === 'list'); $('qrNew').hidden = t !== 'new'; $('qrList').hidden = t !== 'list';
    if (t === 'new') {
      $('qrW').textContent = 'Sent along: ' + where() + ', version ' + version() + ', your device' + (errs.length ? ' and the last ' + errs.length + ' error message' + (errs.length > 1 ? 's' : '') : '') + '. You can also paste a screenshot (Ctrl+V).';
      foot('<button type="button" class="qb pri" id="qrGo">Send report</button>'); $('qrGo').onclick = send; $('qrD').focus();
    } else { R.old = false; R.list = null; drawList(); reload(); }
  }
  function foot(h) { var m = $('qrMsg'), t = [m.textContent, m.className]; $('qrF').innerHTML = '<div id="qrMsg" role="status"></div>' + h; $('qrMsg').textContent = t[0]; $('qrMsg').className = t[1]; }
  function reload() { return load().catch(function (e) { say(e.message, true); }); }
  function send() {
    var d = $('qrD').value.trim(), b = $('qrGo'); if (!d) { say('Say in a few words what went wrong', true); $('qrD').focus(); return; }
    b.disabled = true; say('Sending…');
    rpc('crm_bugsave', { kind: R.kind, urgent: $('qrU').checked, detail: d, place: where(), page: (location.pathname.split('/').pop() || 'index.html') + location.hash.slice(0, 80), version: version(), device: device(), errors: errs, shots: R.shots }).then(function (r) {
      $('qrD').value = ''; $('qrU').checked = false; R.shots = []; R.kind = 'Error'; errs = []; drawShots(); drawKinds(); say('Saved as problem #' + r.id + '.');
      return load().catch(function () { /* saved; the count comes with the next load */ });
    }).catch(function (e) { say('Not sent: ' + e.message + ' Your text is still here.', true); }).then(function () { b.disabled = false; });
  }
  function drawList() {
    var L = R.list;
    $('qrList').innerHTML = !L ? '<p class="qs">Loading…</p>' : !L.length ? '<p class="qs">' + (R.old ? 'Nothing resolved yet.' : 'No open problems.') + '</p>' : L.map(function (b) {
      return '<div class="qi" data-id="' + esc(b.id) + '"><b>#' + esc(b.id) + '</b> <span class="qg">' + esc(b.kind) + '</span>' + (b.urgent ? ' <span class="qg u">Stops my work</span>' : '') + '<p>' + esc(b.detail) + '</p>' +
        '<div class="qs">' + esc([b.place, b.at, b.version && 'v' + b.version].filter(Boolean).join(' · ')) + '</div>' + (b.errors.length ? '<div class="qs">' + b.errors.map(esc).join('<br>') + '</div>' : '') +
        (R.old ? '<div class="qs">Resolved ' + esc(b.resolved_at) + (b.fixed_in ? ' in v' + esc(b.fixed_in) : '') + (b.fix_note ? ': ' + esc(b.fix_note) : '') + '</div>' : '') +
        '<div class="qa">' + (b.shots.length ? '<button type="button" class="qb" data-do="pics">Screenshots (' + b.shots.length + ')</button>' : '') +
        (R.old ? '<button type="button" class="qb" data-do="reopen">Reopen</button>' : '<button type="button" class="qb" data-do="copy">Copy</button><button type="button" class="qb" data-do="resolve">Mark resolved</button>') +
        '<button type="button" class="qb" data-do="delete">Delete</button></div></div>';
    }).join('');
    foot((R.old ? '' : '<button type="button" class="qb pri" id="qrCopy"' + (L && L.length ? '' : ' disabled') + '>Copy the list for Claude</button>') + '<button type="button" class="qb" id="qrOld">' + (R.old ? 'Back to open' : 'Resolved (' + R.resolved + ')') + '</button>');
    if ($('qrCopy')) $('qrCopy').onclick = function () { copy(listText(R.list), this); };
    $('qrOld').onclick = function () { R.old = !R.old; R.list = null; say(''); drawList(); reload(); };
  }
  function act(e) {
    var b = e.target.closest('[data-do]'); if (!b) return; var box = b.closest('.qi'), id = +box.dataset.id, k = b.dataset.do, x = R.list.filter(function (y) { return y.id === id; })[0]; if (!x) return;
    if (k === 'copy') { copy(listText([x]), b); return; }
    if (k === 'delete' && !confirm('Delete problem #' + id + ' and its screenshots? This cannot be undone.\nUse Mark resolved to keep it in the history.')) return;
    b.disabled = true; say('');
    if (k === 'pics') {
      Promise.all(x.shots.map(function (s) { return rpc('crm_bugshot', { id: s }); })).then(function (P) {
        b.remove(); P.forEach(function (p) { var i = new Image(); i.alt = 'Screenshot of problem #' + id; i.src = p.data; box.appendChild(i); });
      }).catch(function (y) { b.disabled = false; say(y.message, true); }); return;
    }
    rpc('crm_bugset', { id: id, do: k }).then(function () { say('#' + id + ({ resolve: ' resolved', reopen: ' is open again', 'delete': ' deleted' })[k]); return reload(); }).catch(function (y) { b.disabled = false; say(y.message, true); });
  }

  function me(m, client) {
    var on = !!(m && m.role === 'admin' && client); sb = on ? client : null;
    if (!on) { if (root) { root.remove(); root = null; } R = { tab: 'new', kind: 'Error', shots: [], list: null, old: false, open: 0, resolved: 0 }; errs = []; return; }
    if (root) return;
    build(); setTimeout(function () { if (root) load().catch(function () { /* the count is a bonus */ }); }, 2500);
  }
  window.BugReport = { me: me, note: note };
})();
