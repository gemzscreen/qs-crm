/*
 * QS CRM v5.25.0 — Tender preparation: the Go/No-Go questions and what they add up to, the submission checklist, the dates still to come, reminders and the calendar file.
 * Pure functions: data of crm_tprep / crm_tndates in, rows out. Browser global TPrep, Node module.exports.
 */
(function (root) {
  'use strict';

  /* Go/No-Go: key, question, what to look at, must = a No here means we cannot bid */
  var GO = [
    ['eligible', 'Registration and class', 'ARZA\u2019s contractor class and category cover this tender; DES and passcard are valid', 1],
    ['licence', 'Licences and qualified persons', 'Electrical, mechanical or fire licences; QP or PE when design is included', 1],
    ['capacity', 'Crew, plant and live projects', 'Enough people and plant beside the projects already running'],
    ['cash', 'Cash flow', 'Bond, first months of cost and retention can be carried until the client pays'],
    ['scope', 'Scope we can do ourselves', 'Share done by our own trades, and reliable subcontractors for the rest'],
    ['site', 'Site and programme', 'Access, working hours, completion period, approvals and LAD exposure'],
    ['commercial', 'Commercial terms', 'Provisional sums, unclear specification, payment terms, price fluctuation'],
    ['competition', 'Chance to win', 'Our past results with this client and type of work, and who is likely to bid'],
    ['time', 'Time to price it', 'Days left for site visit, supplier quotes and checking']];
  var ANS = [['', 'not answered'], ['ok', 'OK'], ['concern', 'Concern'], ['no', 'No'], ['na', 'Does not apply']];
  var DECISIONS = ['Go', 'Go with conditions', 'No-go'];
  /* submission checklist: key, group, item, help */
  var SUB = [
    ['rates', 'Price', 'Every item priced, or left out on purpose'], ['sums', 'Price', 'Arithmetic and carry-forwards agree with the summary'], ['ps', 'Price', 'Provisional and PC sums exactly as in the client\u2019s BQ'],
    ['spec', 'Price', 'Specification gaps covered: testing, authority fees, approved equivalents'], ['asor', 'Price', 'Rates checked against ASOR; old and unusual prices looked at'], ['prelims', 'Price', 'Preliminaries fit the size and the programme'], ['markup', 'Price', 'Mark-up set for this tender, with the reason'],
    ['queries', 'Documents', 'Queries answered by the client, or priced as a risk'], ['addenda', 'Documents', 'Addenda received and acknowledged'], ['programme', 'Documents', 'Programme matches the completion period'], ['forms', 'Documents', 'Tender forms signed, stamped and dated'], ['bond', 'Documents', 'Tender bond or deposit, and the validity period'],
    ['check', 'Final', 'Checked by a second person or an independent review'], ['file', 'Final', 'Workbook has no errors or broken links; file named properly'], ['submit', 'Final', 'Place, closing time, method and number of copies confirmed']];

  function d10(x) { return x ? String(x).slice(0, 10) : ''; }
  function diff(a, b) { return Math.round((Date.parse(d10(b)) - Date.parse(d10(a))) / 864e5); }
  function pl(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function when(n) { return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? pl(-n, 'day', 'days') + ' ago' : 'in ' + n + ' days'; }

  /* what the answers add up to: {to: '' | Go | Go with conditions | No-go, open, concerns: [names], nos: [names]} - a suggestion, the decision is a person's */
  function suggest(go) {
    go = go || {}; var open = 0, C = [], N = [], must = false;
    GO.forEach(function (g) { var v = (go[g[0]] || {}).v || ''; if (!v) open++; else if (v === 'concern') C.push(g[1]); else if (v === 'no') { N.push(g[1]); if (g[3]) must = true; } });
    var to = must || N.length >= 2 ? 'No-go' : open ? '' : N.length || C.length ? 'Go with conditions' : 'Go';
    return { to: to, open: open, concerns: C, nos: N, must: must };
  }
  /* checklist progress */
  function progress(sub) { sub = sub || {}; var done = 0, na = 0; SUB.forEach(function (s) { var v = (sub[s[0]] || {}).s; if (v === 'done') done++; else if (v === 'na') na++; });
    return { done: done, na: na, of: SUB.length - na, open: SUB.length - na - done }; }
  /* facts the app can check by itself */
  function facts(D) {
    var L = [], t = D.tender || {}, q = D.bq || {}, sum = Number(t.our_sum) || 0, tot = Number(q.sum) || 0;
    L.push(sum > 0 ? { ok: true, text: 'Tender sum entered' } : { ok: false, text: 'Tender sum not entered yet' });
    if (!q.lines) L.push({ ok: false, text: 'No tendered BQ in QS CRM yet' });
    else { L.push(q.blank ? { ok: false, text: pl(q.blank, 'BQ line has', 'BQ lines have') + ' a quantity but no price' } : { ok: true, text: 'All ' + q.lines + ' BQ lines are priced' });
      if (sum > 0) L.push(Math.abs(tot - sum) < 0.01 ? { ok: true, text: 'The BQ adds up to the tender sum' } : { ok: false, text: 'The BQ and the tender sum differ by B$ ' + Math.abs(tot - sum).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }); }
    return L;
  }
  /* one line of our record with this client and type */
  function record(r) { if (!r || !r.decided) return 'no decided tender yet'; return pl(r.won, 'win', 'wins') + ' in ' + pl(r.decided, 'decided tender', 'decided tenders') + (r.gap != null ? '; on lost bids we were ' + (Math.abs(r.gap) < 0.0005 ? 'level with' : (Math.abs(r.gap) * 100).toFixed(1) + '% ' + (r.gap > 0 ? 'above' : 'below')) + ' the winner on average' : ''); }

  /* the dates of open tenders within n days (and past ones not cleared): [{no, title, kind, date, days, text}] */
  function dates(rows, today, n) {
    var L = [];
    (rows || []).forEach(function (r) { [['visit', r.site_visit, 'Site visit'], ['clarif', r.clarif, 'Last day for queries'], ['closing', r.closing, 'Closing'], ['next', r.next_date, r.next_action || 'Next action']].forEach(function (k) {
      if (!k[1]) return; var x = diff(today, k[1]); if (x > n || (x < 0 && k[0] !== 'next')) return;
      L.push({ no: r.arza_no, title: r.title, kind: k[0], date: d10(k[1]), time: k[0] === 'closing' ? String(k[1]).slice(11, 16) : '', days: x, text: k[2] }); }); });
    L.sort(function (a, b) { return a.date.localeCompare(b.date) || a.no.localeCompare(b.no); }); return L;
  }
  /* reminders for the bell: [{warn, no, title, text, sub}] (the closing itself within 7 days is announced by the bell already; here is what is still open for it) */
  function alerts(rows, today) {
    var L = [], add = function (r, warn, text, sub) { L.push({ no: r.arza_no, title: r.title, warn: warn, text: r.arza_no + ': ' + text, sub: sub }); };
    (rows || []).forEach(function (r) { var c = r.closing ? diff(today, r.closing) : null, v = r.site_visit ? diff(today, r.site_visit) : null, q = r.clarif ? diff(today, r.clarif) : null, x = r.next_date ? diff(today, r.next_date) : null, t = r.title || '';
      if (c != null && c < 0) return;
      if (r.decision === 'No-go') { add(r, false, 'decided No-go, but the tender is still open', 'Set the status to No bid \u2014 ' + t); return; }
      if (v != null && v >= 0 && v <= 2) add(r, v <= 1, 'site visit ' + when(v), t);
      if (q != null && q >= 0 && q <= 3) add(r, q <= 1, 'last day for queries is ' + when(q), 'Send the open queries to the client \u2014 ' + t);
      if (!r.decision && c != null && c <= 14) add(r, c <= 7, 'no Go/No-Go decision, closes ' + when(c), 'Tender \u203A Prepare \u2014 ' + t);
      if (r.decision && c != null && c <= 5 && r.open > 0) add(r, c <= 2, pl(r.open, 'checklist item is', 'checklist items are') + ' open, closes ' + when(c), 'Tender \u203A Prepare \u2014 ' + t);
      if (x != null && x <= 0) add(r, x < 0, (r.next_action || 'next action') + (x < 0 ? ' was due ' + when(x) : ' is due today'), t);
    });
    return L;
  }

  /* calendar file (.ics) with the dates of a tender and alarms: closing 7, 3 and 1 day before, the rest 1 day before. Brunei time (UTC+8, no summer time) */
  function esc(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(l) { var o = [], w = 0, c = ''; Array.from(l).forEach(function (ch) { var n = unescape(encodeURIComponent(ch)).length; if (w + n > 73) { o.push(c); c = ' '; w = 1; } c += ch; w += n; }); o.push(c); return o.join('\r\n'); }
  function utc(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function ics(r, now) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//QS CRM//Tender dates//EN', 'CALSCALE:GREGORIAN'], n = 0;
    var ev = function (kind, date, name, alarms) { if (!date) return; n++; var time = kind === 'closing' ? String(date).slice(11, 16) : ''; L.push('BEGIN:VEVENT', 'UID:' + r.arza_no + '-' + kind + '@qscrm', 'DTSTAMP:' + utc(now));
      if (time && time !== '00:00') { var s = Date.parse(d10(date) + 'T' + time + ':00+08:00'); L.push('DTSTART:' + utc(s), 'DTEND:' + utc(s + 18e5)); }
      else { var e = new Date(Date.parse(d10(date)) + 864e5).toISOString().slice(0, 10); L.push('DTSTART;VALUE=DATE:' + d10(date).replace(/-/g, ''), 'DTEND;VALUE=DATE:' + e.replace(/-/g, '')); }
      L.push('SUMMARY:' + esc(r.arza_no + ' ' + name + ': ' + (r.title || ''))); if (kind === 'closing' && r.submit_how) L.push('LOCATION:' + esc(r.submit_how));
      alarms.forEach(function (a) { L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(r.arza_no + ' ' + name), 'TRIGGER:-P' + a + 'D', 'END:VALARM'); }); L.push('END:VEVENT'); };
    ev('visit', r.site_visit, 'site visit', [1]); ev('clarif', r.clarif, 'last day for queries', [1]); ev('closing', r.closing, 'closing', [7, 3, 1]); if (r.next_action) ev('next', r.next_date, r.next_action, [1]);
    L.push('END:VCALENDAR'); return n ? L.map(fold).join('\r\n') + '\r\n' : '';
  }

  var api = { GO: GO, ANS: ANS, DECISIONS: DECISIONS, SUB: SUB, suggest: suggest, progress: progress, facts: facts, record: record, dates: dates, alerts: alerts, ics: ics, when: when, diff: diff };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPrep = api;
})(this);
