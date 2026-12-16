/**
 * QS CRM — Google Drive file service (Apps Script), v5.2.0
 * From v2.1.0 the data lives in Supabase. This script only:
 *   - stores tender files in Google Drive (one sub-folder per tender) and returns the links;
 *   - optionally creates sign-in accounts for the Users page (needs the Supabase service key);
 *   - v2.2.0: reads the pricing masterlist (Google Sheet, Rates + Res tabs) for the Masterlist page — read only, signed-in users only.
 *   - v3.1.0: stores Procurement files in <tender files folder>/Procurement/<folder> (company logo now; RFQ PDFs and quotes later).
 *   - v3.1.3: ARZA's own values are filled in below (Gemz, 9 Nov 2026), so pasting a new version needs no re-typing.
 *     The secret key is the only value never written here: re-running setSupabase() keeps the one already saved.
 *   - v3.2.0: mlUpdate writes an accepted rate proposal into the masterlist Res tab (price, confidence A, source) and logs the
 *     old price in a "QS CRM updates" tab; setJobKey() (optional) lets the mailbox job store reply attachments in Drive.
 *   - v4.1.0: file uploads accept project numbers P01, P02 ... (projects added by hand) as well as T-numbers.
 *   - v4.2.0: woUpload - work-order photos and sign-off documents from the term-contract pages (Project engineers on the team too), into <project>/Work orders/<WO no.>.
 *   - v4.3.1: the masterlist link lives in ONE place (MASTERLIST_LINK below) and is used directly, so pasting this file and deploying
 *     a new version is enough to switch sheets (running setMasterlist() is only needed once, to allow Sheets access). Now the
 *     "ARZA Tender Pricing Masterlist - Dec 2026 v3". ping reports which sheet is read. mlUpdate refuses codes whose price is a
 *     formula (labour L.. and build-up plant P.. come from the LP tab) instead of overwriting the formula.
 *   - v4.5.2: masterlist v4 ("ARZA Tender Pricing Masterlist - Dec 2026 v4"): tabs renamed Rates -> "ARZA SOR", Res -> "Resources",
 *     LP -> "Labour & Plant". The script looks for the new name first and falls back to the old one, so it reads v3 and v4 alike.
 *   - v4.8.0: Jira work journal -> weekly QS FM report. setJira() saves the Jira site, your Atlassian email and an API token (Script
 *     Properties, never in this file) and installs an hourly trigger (jiraHourly, needs the secret key from setSupabase()); the app's
 *     "Sync Jira" button (action jiraSync) does the same at once with the user's own session. Read only - nothing is written to Jira.
 *   - v4.8.1: the sync also reads the Jira field OFFICE (FM-WORKS / HQ-WORKS, field id in JIRA_OFFICE_FIELD below, default
 *     customfield_10077); the weekly QS FM report shows only the items whose OFFICE is FM-WORKS.
 *   - v5.0.0: nightly backup of the rate library (Supabase schema "pricing") into the Google Sheet "ARZA Pricing Backup".
 *     setPricingBackup() creates the sheet (in the Drive of the account that runs it), runs a first backup and installs a daily
 *     trigger (pricingNightly, 1-2 am). Needs the secret key from setSupabase(). The sheet is overwritten each night: older days
 *     are in its File › Version history. The backup is one-way (Supabase -> sheet); prices typed into the sheet are NOT read back.
 *   - v5.1.0: the backup also writes the rate library build-ups: Build-ups (every line with its rate totals), Outputs, Labour & Plant
 *     (inputs and the worked-out man-day / staff / plant rates), Past tenders and Settings. Paste, save and deploy a new version.
 *   - v5.2.0: the backup also writes "Past BQ lines" (the priced bill lines of every past tender, with the winning rates entered).
 *   - v4.0.0: follows the role matrix that crm_me returns (me.perms): tender files = Tenders writers; Procurement files
 *     (quotes, the boss's award approval, value-log evidence, logo) = RFQ / QS Performance writers incl. Procurement;
 *     masterlist reading = BQ Library or RFQ readers (not Project engineers); masterlist changes = rate-proposal writers.
 * Every call carries the user's Supabase session token; the script asks Supabase who it is (crm_me) and
 * checks the role's permissions; only the admin may create users.
 *
 * Setup (once) — in a new Apps Script project (script.google.com › New project) or the old one (replace all code):
 *  1. setSupabase(): Project URL and publishable key are filled in. To add users from the app, paste the secret key
 *     (Supabase › Project Settings › API Keys › sb_secret_…) in place of PASTE-SERVICE-KEY, run it once, then put
 *     PASTE-SERVICE-KEY back and save. The key stays in Script Properties; running it again later keeps it.
 *  2. setDriveFolder(): the ARZA tender-files folder link is filled in. Run it.
 *     "An unknown error has occurred" = several Google accounts signed in -> use an Incognito window with one account.
 *  2b. setMasterlist(): MASTERLIST_LINK is filled in. Run it once (allow Sheets access); it checks the ARZA SOR / Resources tabs.
 *  2c. (optional, v4.8.0) setJira(): paste the Jira site, email and API token, run once, put the PASTE- placeholders back, save.
 *  2d. (v5.0.0) setPricingBackup(): run once (allow Sheets access). Logs the backup sheet link.
 *  3. Deploy › New deployment › Web app › Execute as: Me › Who has access: Anyone › Deploy.
 *     Copy the /exec URL into QS CRM › Admin Settings › Connections (saved in the database for every user).
 *  After editing this file: Deploy › Manage deployments › Edit › Version: New version.
 */

// url = Project URL, anon = publishable key (meant to be public - it is in config.js too). service = secret key: paste it only
// in the Apps Script editor, never commit it (the repo is public).
function setSupabase() {
  var url = 'https://pasqkzohnecptbhzznxm.supabase.co';
  var anon = 'sb_publishable_i7DPeYESDvYNJMqzXoXqVg_PSUka53m';
  var service = 'PASTE-SERVICE-KEY';      // secret key (sb_secret_…): paste, run once, put PASTE-SERVICE-KEY back. Left as is = the saved key is kept
  var p = PropertiesService.getScriptProperties();
  url = String(url).trim().replace(/\/(rest|auth|storage)\/v1.*$/i, '').replace(/\/+$/, '');
  if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url)) throw new Error('Paste the Supabase Project URL first (https://….supabase.co).');
  if (anon.indexOf('PASTE') === 0 || anon.length < 30) throw new Error('Paste the publishable key first.');
  p.setProperty('SUPABASE_URL', url.replace(/\/$/, ''));
  p.setProperty('SUPABASE_ANON', anon);
  if (service === 'REMOVE') p.deleteProperty('SUPABASE_SERVICE');                       // only on purpose
  else if (service.indexOf('PASTE') !== 0 && service.length > 30) p.setProperty('SUPABASE_SERVICE', service);
  Logger.log('Saved. Users from the app: ' + (p.getProperty('SUPABASE_SERVICE') ? 'ON (secret key saved)' : 'OFF - paste the secret key (sb_secret_…) in setSupabase() and run it once') + '.' +
    (service.indexOf('PASTE') !== 0 && service !== 'REMOVE' ? ' Now put PASTE-SERVICE-KEY back and save.' : ''));
}

function setDriveFolder() {
  var link = 'https://drive.google.com/drive/u/0/folders/1VuFsJr1LDZDEjBxokCXu1ohNqa4sKLu0';
  var p = PropertiesService.getScriptProperties();
  Logger.log('Step 1/2: checking Drive access ... My Drive = ' + DriveApp.getRootFolder().getName());
  if (link === 'PASTE-FOLDER-LINK' || !link) {
    var f = rootFolder_();
    Logger.log('Step 2/2: no link given - tender files go to "' + f.getName() + '": ' + f.getUrl());
  } else {
    var m = String(link).match(/folders\/([\w-]+)/) || String(link).match(/^([\w-]{20,})$/) || String(link).match(/[?&]id=([\w-]+)/);
    if (!m) throw new Error('That is not a Drive folder link. Open the folder in Drive and copy the address bar.');
    var mine = DriveApp.getFolderById(m[1]);
    p.setProperty('DRIVE_ROOT_ID', m[1]);
    Logger.log('Step 2/2: tender files will go to "' + mine.getName() + '": ' + mine.getUrl());
  }
}
function authorizeDrive() { setDriveFolder(); }

/* v2.2.0: which Google Sheet is the pricing masterlist. v4.3.1: one link, used directly (no stale Script Property).
   To change sheets: paste the new link here, save, Deploy › Manage deployments › Edit › New version. */
var MASTERLIST_LINK = 'https://docs.google.com/spreadsheets/d/1na4xZhFtYjtcQY2WKh-0R4V-ZE1mwJxm8DmkuI5DXKo/edit';   // v4.5.2: masterlist v4

/* v4.5.2: tab names, new first, old (v3) as fallback */
var ML_TABS = { rates: ['ARZA SOR', 'Rates'], res: ['Resources', 'Res'] };
function mlTab_(ss, key) {
  var names = ML_TABS[key];
  for (var i = 0; i < names.length; i++) { var sh = ss.getSheetByName(names[i]); if (sh) return sh; }
  return null;
}
function mlId_() {
  var m = String(MASTERLIST_LINK || '').match(/\/d\/([\w-]{20,})/) || String(MASTERLIST_LINK || '').match(/^([\w-]{20,})$/);
  if (m) return m[1];
  var id = PropertiesService.getScriptProperties().getProperty('MASTERLIST_ID');   // older installs: link left blank above
  if (!id) throw new Error('Masterlist not set - paste the sheet link in MASTERLIST_LINK (Code.gs) and deploy a new version');
  return id;
}
function setMasterlist() {
  var id = mlId_(), ss = SpreadsheetApp.openById(id);
  ['rates', 'res'].forEach(function (k) { if (!mlTab_(ss, k)) throw new Error('Tab "' + ML_TABS[k][0] + '" (or "' + ML_TABS[k][1] + '") not found in ' + ss.getName()); });
  PropertiesService.getScriptProperties().setProperty('MASTERLIST_ID', id);
  Logger.log('Masterlist set: "' + ss.getName() + '". Now Deploy › Manage deployments › Edit › New version.');
}

/* v3.2.0 (optional): key for the mailbox job (GitHub Actions) to store reply attachments in Drive. Run once, copy the key from the log
   into the GitHub secret DRIVE_JOB_KEY. Running it again makes a new key (the old one stops working). */
function setJobKey() {
  var k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('JOB_KEY', k);
  Logger.log('Mailbox job key - put it in GitHub › Settings › Secrets › Actions › DRIVE_JOB_KEY:\n' + k);
}

/* v4.8.0: the Jira work journal for the weekly QS FM report (read only).
   API token: id.atlassian.com › Security › Create and manage API tokens › Create API token (no scopes needed for a classic token).
   Paste the three values, run setJira() once (allow access), then put the PASTE- placeholders back and save - the saved values are kept,
   like the secret key in setSupabase(). It checks the connection and installs the hourly trigger. JQL: which items to read; the number of
   days in "updated >= -120d" is also the window in which items deleted in Jira are removed from the CRM. */
function setJira() {
  var site = 'PASTE-JIRA-SITE';     // e.g. https://yourname.atlassian.net
  var email = 'PASTE-JIRA-EMAIL';   // the Atlassian account email
  var token = 'PASTE-JIRA-TOKEN';   // the API token
  var jql = 'project = KAN AND updated >= -120d ORDER BY updated DESC';
  var p = PropertiesService.getScriptProperties();
  if (site.indexOf('PASTE') !== 0) {
    site = String(site).trim().replace(/\/+$/, '').replace(/^(https?:\/\/)?/, 'https://');
    if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(site)) throw new Error('The Jira site must look like https://yourname.atlassian.net');
    p.setProperty('JIRA_SITE', site);
  }
  if (email.indexOf('PASTE') !== 0) p.setProperty('JIRA_EMAIL', String(email).trim());
  if (token.indexOf('PASTE') !== 0) p.setProperty('JIRA_TOKEN', String(token).trim());
  p.setProperty('JIRA_JQL', jql);
  var d = jiraFetch_();
  Logger.log('Jira OK: ' + d.items.length + ' work items read from ' + d.site + ' (' + jql + ').');
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'jiraHourly'; })) {
    ScriptApp.newTrigger('jiraHourly').timeBased().everyHours(1).create();
    Logger.log('Hourly Jira sync installed.');
  }
  if (!p.getProperty('SUPABASE_SERVICE')) Logger.log('Note: the hourly sync needs the secret key (setSupabase). Without it, use "Sync Jira" in the weekly report.');
  if (site.indexOf('PASTE') !== 0 || email.indexOf('PASTE') !== 0 || token.indexOf('PASTE') !== 0) Logger.log('Now put the PASTE- placeholders back and save.');
}
/* the hourly trigger: Jira -> Supabase with the secret key (crm_jjob_sync accepts only that key) */
function jiraHourly() {
  var p = PropertiesService.getScriptProperties(), service = p.getProperty('SUPABASE_SERVICE');
  if (!service) { Logger.log('Jira hourly sync skipped: no secret key saved (setSupabase).'); return; }
  var res = UrlFetchApp.fetch(p.getProperty('SUPABASE_URL') + '/rest/v1/rpc/crm_jjob_sync', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: adminHeaders_(service), payload: JSON.stringify({ p: jiraFetch_() })
  });
  if (res.getResponseCode() >= 300) throw new Error('Supabase answered ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  Logger.log('Jira synced: ' + res.getContentText());
}
/* ---------- v5.0.0 rate library backup ---------- */
function setPricingBackup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SUPABASE_SERVICE')) throw new Error('Run setSupabase() with the secret key first: the backup reads the rate library with it.');
  var id = p.getProperty('PRICING_BACKUP_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create('ARZA Pricing Backup'); p.setProperty('PRICING_BACKUP_ID', ss.getId()); }
  pricingNightly();
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'pricingNightly'; })) {
    ScriptApp.newTrigger('pricingNightly').timeBased().everyDays(1).atHour(1).inTimezone('Asia/Brunei').create();
    Logger.log('Nightly rate library backup installed (about 1 am Brunei time).');
  }
  Logger.log('Backup sheet: ' + ss.getUrl());
}
/* the daily trigger: Supabase (crm_prbackup, secret key only) -> one tab per table, overwritten */
function pricingNightly() {
  var p = PropertiesService.getScriptProperties(), service = p.getProperty('SUPABASE_SERVICE'), id = p.getProperty('PRICING_BACKUP_ID');
  if (!service || !id) { Logger.log('Rate library backup skipped: run setPricingBackup() (needs the secret key from setSupabase()).'); return; }
  var res = UrlFetchApp.fetch(p.getProperty('SUPABASE_URL') + '/rest/v1/rpc/crm_prbackup', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: adminHeaders_(service), payload: JSON.stringify({ p: {} })
  });
  if (res.getResponseCode() >= 300) throw new Error('Supabase answered ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  var d = JSON.parse(res.getContentText()), ss = SpreadsheetApp.openById(id);
  var best = function (r, k) { return r.best ? r.best[k] : ''; };
  pricingTab_(ss, 'Resources', d.resources, [['Code', 'code'], ['Group', 'grp'], ['Resource', 'name'], ['Unit', 'unit'], ['Price (B$)', 'price'], ['Conf.', 'conf'],
    ['Price date', 'price_date'], ['Price age', 'age'], ['Source / basis', 'source'], ['Best valid quote (B$)', function (r) { return best(r, 'price'); }],
    ['Best quote basis', function (r) { return best(r, 'basis'); }], ['Best quote ID', function (r) { return best(r, 'quote_id'); }],
    ['Updated at', 'updated_at'], ['Updated by', 'updated_by']]);
  pricingTab_(ss, 'Quotes', d.quotes, [['Quote ID', 'id'], ['Supplier ID', 'supplier_id'], ['Supplier', 'supplier'], ['Res code', 'code'], ['Item (as written)', 'item'],
    ['Unit (as quoted)', 'unit'], ['Currency', 'currency'], ['Unit price (quoted)', 'price_quoted'], ['FX to B$', 'fx'], ['Unit price (B$)', 'price'],
    ['Quote date', 'quote_date'], ['Valid until', 'valid_until'], ['Status', 'status'], ['Compliant', 'compliant']]);
  pricingTab_(ss, 'Suppliers', d.suppliers, [['Supplier ID', 'id'], ['Supplier', 'name'], ['Country', 'country'], ['Specialty', 'specialty'], ['Contact', 'contact'],
    ['Email', 'email'], ['Phone/WhatsApp', 'phone']]);
  pricingTab_(ss, 'ARZA SOR', d.sor, [['Code', 'code'], ['Trade', 'trade'], ['Description', 'description'], ['Unit', 'unit'], ['Net cost now (B$)', 'net_cost'],
    ['All-in @ default mark-up (B$)', 'all_in'], ['SSOR ref', 'ssor_ref']]);
  pricingTab_(ss, 'Log', d.log, [['Logged at', 'at'], ['Date', 'on_text'], ['Code', 'code'], ['Resource / item', 'item'], ['Unit', 'unit'], ['Old price (B$)', 'old_price'],
    ['New price (B$)', 'new_price'], ['Source', 'source'], ['Link / reference', 'link'], ['Updated by', 'by_name'], ['Notes', 'note']]);
  // v5.1.0: build-ups (each line, then the build-up's totals), Outputs, Labour & Plant from its inputs, past tenders, settings
  var bl = {}, bu = d.bu || [], rows = [['Code', 'Type', 'Resource / description', 'Qty / unit formula', 'Qty / unit', 'Unit', 'Price (B$)', 'Amount (B$)', 'Basis']];
  (d.bu_lines || []).forEach(function (l) { (bl[l.code] = bl[l.code] || []).push(l); });
  bu.forEach(function (b) {
    rows.push([b.code, b.trade, b.description + ' (per ' + b.unit + ')', '', '', '', '', '', b.source]);
    (bl[b.code] || []).forEach(function (l) { rows.push([l.res, l.kind, l.description, l.qty_expr, l.qty, l.unit, l.price, l.amount, l.basis]); });
    rows.push(['', '', 'Direct cost (built up)', '', '', '', '', b.direct, '']);
    if (Number(b.subcon) > 0) rows.push(['', '', 'Sub-contract quote per unit', '', '', '', '', b.subcon, '']);
    rows.push(['', '', 'Direct cost used', '', '', '', '', b.used, '']);
    rows.push(['', '', 'ALL-IN RATE per ' + b.unit + (b.oh != null || b.pr != null ? ' (own mark-up OH ' + (b.oh == null ? '-' : b.oh) + ', profit ' + (b.pr == null ? '-' : b.pr) + ')' : ''), '', '', '', '', b.rate, b.err || '']);
    rows.push(['', '', '', '', '', '', '', '', '']);
  });
  pricingWrite_(ss, 'Build-ups', rows);
  pricingTab_(ss, 'Outputs', d.outputs, [['Key', 'key'], ['Group', 'grp'], ['Parameter', 'parameter'], ['Unit', 'unit'], ['Value', 'value'], ['Formula', 'expr'],
    ['Used in', 'used_in'], ['Note', 'note'], ['Error', 'err']]);
  var lpRows = [['Section / kind', 'Key / code', 'Item', 'Value / basic or hire', 'On-costs or other', 'Statutory or SPK', 'Fuel', 'Litres', 'Wear', 'Rate (B$)', 'Unit', 'Basis']];
  (d.lp_params || []).forEach(function (x) { lpRows.push([x.section, x.key, x.label, x.value, '', '', '', '', '', '', x.unit, x.basis]); });
  (d.lp_items || []).forEach(function (x) { lpRows.push([x.kind, x.code, x.name, x.a, x.b, x.c, x.fuel, x.litres, x.wear, x.rate, x.kind === 'L' ? 'man-day' : x.kind === 'ST' ? 'month' : 'day', x.basis]); });
  if (lpRows.length > 1) pricingWrite_(ss, 'Labour & Plant', lpRows);
  else { var lp = d.lp || [], w = lp.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
    pricingWrite_(ss, 'Labour & Plant', lp.map(function (r) { var a = r.slice(); while (a.length < w) a.push(''); return a; })); }
  pricingTab_(ss, 'Past tenders', d.past, [['Tender', 'tender'], ['Item', 'item'], ['Description', 'description'], ['Unit', 'unit'], ['Direct cost (B$)', 'direct'],
    ['Rate (B$)', 'rate'], ['Kind', 'kind'], ['File', 'file'], ['Promoted to', 'promoted_to']]);
  // v5.2.0: past BQ lines with the winning rates entered from the tender results
  pricingTab_(ss, 'Past BQ lines', d.past_bq, [['Tender', 'tender'], ['Bill', 'bill'], ['Page', 'page'], ['Item', 'item'], ['Heading', 'heading'], ['Description', 'description'],
    ['Qty', 'qty'], ['Unit', 'unit'], ['Rate (B$)', 'rate'], ['Amount (B$)', 'amount'], ['Remarks', 'remarks'], ['Winning rate (B$)', 'win_rate'], ['Winning rate note', 'win_note'], ['File', 'file']]);
  var st = d.settings || {};
  pricingWrite_(ss, 'Settings', [['Setting', 'Value'], ['Default overhead (head office)', st.oh], ['Default profit', st.pr], ['Price base of the library', st.price_base || '']]);
  pricingWrite_(ss, 'About', [['ARZA Pricing Backup - read only'], ['Copied from QS CRM (Supabase, schema pricing) at ' + d.at + ' by the nightly job.'],
    ['Change prices in QS CRM › Rate library, not here: this sheet is overwritten every night. Older days: File › Version history.'],
    ['Counts: ' + (d.resources || []).length + ' resources, ' + (d.quotes || []).length + ' quotes, ' + (d.suppliers || []).length + ' suppliers, ' +
      (d.sor || []).length + ' ARZA SOR rates, ' + bu.length + ' build-ups, ' + (d.outputs || []).length + ' Outputs keys, ' + (d.past || []).length + ' past tender items, ' + (d.past_bq || []).length + ' past BQ lines, ' +
      (d.log || []).length + ' log lines']]);
  var first = ss.getSheets()[0]; if (first.getName() === 'Sheet1' && first.getLastRow() === 0) ss.deleteSheet(first);
  Logger.log('Rate library backed up: ' + (d.resources || []).length + ' resources, ' + (d.quotes || []).length + ' quotes.');
}
/* rows (objects) -> key columns + every masterlist column kept in data (by header) */
function pricingTab_(ss, name, rows, cols) {
  rows = rows || [];
  var extra = [], have = cols.map(function (c) { return c[0]; });
  rows.forEach(function (r) { Object.keys(r.data || {}).forEach(function (k) { if (have.indexOf(k) < 0 && extra.indexOf(k) < 0) extra.push(k); }); });
  var head = have.concat(extra);
  var out = [head].concat(rows.map(function (r) {
    return cols.map(function (c) { var v = typeof c[1] === 'function' ? c[1](r) : r[c[1]]; return v == null ? '' : v; })
      .concat(extra.map(function (k) { var v = (r.data || {})[k]; return v == null ? '' : v; }));
  }));
  pricingWrite_(ss, name, out);
}
function pricingWrite_(ss, name, values) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  if (!values.length) return;
  var w = values.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
  values = values.map(function (r) { var a = r.map(function (v) { return typeof v === 'object' && v !== null ? JSON.stringify(v) : v; }); while (a.length < w) a.push(''); return a; });
  sh.getRange(1, 1, values.length, w).setNumberFormat('@').setValues(values);
  sh.setFrozenRows(1);
}
/* v4.8.1: the id of the Jira custom field OFFICE (a labels field holding FM-WORKS or HQ-WORKS). Jira › Settings › Work items › Fields
   shows the id; if the field is ever re-created, change it here, paste, save and deploy a new version. */
var JIRA_OFFICE_FIELD = 'customfield_10077';
/* the OFFICE values of an item: a labels field (list of text); a select / multi-select field ({value}) is read too */
function jiraOffice_(v) {
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v]).map(function (x) { return String(x && typeof x === 'object' ? (x.value || x.name || '') : x).trim(); })
    .filter(function (x) { return x; });
}
/* read the work items (max 2 000) with the new search API; only the fields the report uses */
function jiraFetch_() {
  var p = PropertiesService.getScriptProperties(), site = p.getProperty('JIRA_SITE'), email = p.getProperty('JIRA_EMAIL'), token = p.getProperty('JIRA_TOKEN');
  var jql = p.getProperty('JIRA_JQL') || 'project = KAN AND updated >= -120d ORDER BY updated DESC';
  var of = JIRA_OFFICE_FIELD;
  if (!site || !email || !token) throw new Error('Jira is not set up - run setJira() in Apps Script (site, email, API token)');
  var auth = 'Basic ' + Utilities.base64Encode(email + ':' + token), items = [], next = null, guard = 0;
  do {
    var body = { jql: jql, maxResults: 100, fields: ['summary', 'status', 'labels', 'issuetype', 'parent', 'priority', 'created', 'updated', 'resolutiondate', 'duedate', of] };
    if (next) body.nextPageToken = next;
    var res = UrlFetchApp.fetch(site + '/rest/api/3/search/jql', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: auth, Accept: 'application/json' }, payload: JSON.stringify(body) });
    var code = res.getResponseCode(), j = JSON.parse(res.getContentText() || '{}');
    if (code === 401 || code === 403) throw new Error('Jira refused the sign-in (' + code + ') - check the email and API token in setJira()');
    if (code >= 300) throw new Error('Jira answered ' + code + ': ' + ((j.errorMessages || []).join(' ') || res.getContentText().slice(0, 200)));
    (j.issues || []).forEach(function (i) {
      var f = i.fields || {}, st = f.status || {}, cat = (st.statusCategory || {}).key, par = f.parent || {};
      items.push({ key: i.key, summary: f.summary || '', status: st.name || '', cat: cat === 'done' || cat === 'indeterminate' ? cat : 'new', labels: f.labels || [],
        type: (f.issuetype || {}).name || '', parent: par.key || '', parent_summary: (par.fields || {}).summary || '', priority: (f.priority || {}).name || '',
        created: f.created || '', updated: f.updated || '', resolved: f.resolutiondate || '', due: f.duedate || '', office: jiraOffice_(f[of]) });
    });
    next = j.isLast === false || (j.nextPageToken && j.isLast !== true) ? j.nextPageToken : null;
  } while (next && items.length < 2000 && ++guard < 25);
  var m = jql.match(/updated\s*>=\s*-(\d+)d/i);
  return { site: site, jql: jql, window_days: m && !next ? m[1] : '', office_field: of, items: items.slice(0, 2000) };
}

function doGet() {
  var p = PropertiesService.getScriptProperties();
  return json_({ ok: true, app: 'QS CRM file service', version: '5.2.0', supabase: !!p.getProperty('SUPABASE_URL'), drive: !!p.getProperty('DRIVE_ROOT_ID'),
    users: !!p.getProperty('SUPABASE_SERVICE'), masterlist: !!mlIdSafe_(), jira: !!p.getProperty('JIRA_TOKEN') });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  try {
    var me = req.jobKey ? jobWho_(req.jobKey, req.action) : whoIs_(req.token);
    var fn = ACTIONS[req.action];
    if (!fn) throw new Error('Unknown action ' + req.action);
    return json_({ ok: true, data: fn(req, me) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* v4.0.0: the role matrix from crm_me (me.perms = ["tender.write", ...]); without it (mailbox job, older database): admin / qs only */
function can_(me, area, action) {
  if (me && me.perms && me.perms.indexOf) return me.perms.indexOf(area + '.' + action) >= 0;
  return !!me && (['admin', 'qs'].indexOf(me.role) >= 0 || action === 'read');
}

var ACTIONS = {
  ping: function (req, me) {
    var p = PropertiesService.getScriptProperties(), ml = '', mlid = mlIdSafe_();
    if (mlid) { try { ml = SpreadsheetApp.openById(mlid).getName(); } catch (e) { ml = 'cannot open (' + String(e.message || e).slice(0, 80) + ')'; } }
    return { email: me.email, role: me.role, drive: !!p.getProperty('DRIVE_ROOT_ID'), masterlist: !!mlid, ml_name: ml, users: !!p.getProperty('SUPABASE_SERVICE'), jira: !!p.getProperty('JIRA_TOKEN'), version: '5.2.0' };
  },

  /* v4.8.0: "Sync Jira" in the weekly report - read Jira now, store it with the user's own session (QS / admin) */
  jiraSync: function (req, me) {
    if (!can_(me, 'project', 'claim')) throw new Error('Not allowed: only QS and admin sync Jira');
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try { return rpc_(req.token, 'crm_jirasync', jiraFetch_()); } finally { lock.releaseLock(); }
  },

  /* v2.2.0: pricing masterlist, read only (any active signed-in user). Tabs ARZA SOR + Resources (v3: Rates + Res), header row = the row starting with "Code" */
  masterlist: function (req, me) {
    if (!can_(me, 'library', 'read') && !can_(me, 'rfq', 'read')) throw new Error('No access - this account cannot open the masterlist');
    var id = mlId_();
    var ss = SpreadsheetApp.openById(id), tz = Session.getScriptTimeZone();
    function tab(key) {
      var sh = mlTab_(ss, key); if (!sh) return { head: [], rows: [] };
      var v = sh.getDataRange().getValues(), h = -1;
      for (var i = 0; i < Math.min(v.length, 15); i++) if (String(v[i][0]).trim() === 'Code') { h = i; break; }
      if (h < 0) return { head: [], rows: [] };
      var head = v[h].map(function (x) { return String(x).trim(); }), n = head.length; while (n && !head[n - 1]) n--;
      var rows = [];
      for (var r = h + 1; r < v.length; r++) {
        var row = v[r].slice(0, n).map(function (x) { return x instanceof Date ? Utilities.formatDate(x, tz, 'yyyy-MM-dd') : x; });
        if (row.every(function (x) { return x === '' || x == null; })) continue;
        rows.push(row);
      }
      return { head: head.slice(0, n), rows: rows };
    }
    return { name: ss.getName(), url: ss.getUrl(), updated: Utilities.formatDate(DriveApp.getFileById(id).getLastUpdated(), tz, 'yyyy-MM-dd HH:mm'),
      rates: tab('rates'), res: tab('res') };
  },

  /* store one file in the tender's folder: req.arza_no, req.tender_ref, req.folder_link (existing), req.file {name, type, data(base64)} */
  upload: function (req, me) {
    if (!can_(me, 'tender', 'write')) throw new Error('Read-only account - only QS and admin users can store tender files');
    if (!req.file || !req.file.data) throw new Error('No file');
    if (!/^[TP]\d+$/.test(String(req.arza_no || ''))) throw new Error('Tender / project number missing');   // v4.1.0: P-numbers too
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var folder = tenderFolder_(req.arza_no, req.tender_ref, req.folder_link);
      var blob = Utilities.newBlob(Utilities.base64Decode(req.file.data), req.file.type || 'application/octet-stream', req.file.name);
      var f = folder.createFile(blob);
      return { folder_link: folder.getUrl(), url: f.getUrl(), name: f.getName() };
    } finally { lock.releaseLock(); }
  },

  /* v4.2.0: a work-order photo / sign-off: req.wo_id, req.file {name, type, data(base64)} -> <project folder>/Work orders/<WO no.>
     crm_wofolder (called with the user's own token) checks that the user is on the project team and may change it */
  woUpload: function (req, me) {
    if (!can_(me, 'project', 'write')) throw new Error('Read-only account - this account cannot add work-order files');
    if (!req.file || !req.file.data) throw new Error('No file');
    var w = rpc_(req.token, 'crm_wofolder', { id: req.wo_id });
    if (!w || !/^[TP]\d+$/.test(String(w.arza_no || ''))) throw new Error('Work order not found');
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var folder = subFolder_(subFolder_(tenderFolder_(w.arza_no, w.tender_ref, w.folder_link), 'Work orders'), String(w.wo_no).replace(/[\/\\:*?"<>|]+/g, '-'));
      var blob = Utilities.newBlob(Utilities.base64Decode(req.file.data), req.file.type || 'application/octet-stream', req.file.name);
      var f = folder.createFile(blob);
      return { url: f.getUrl(), name: f.getName() };
    } finally { lock.releaseLock(); }
  },

  /* v3.1.0: one Procurement file: req.folder (e.g. "Company", later "RFQ-2611-003 - SS304 railing tubes"), req.file {name, type, data(base64)} */
  procUpload: function (req, me) {
    if (!can_(me, 'rfq', 'write') && !can_(me, 'perf', 'write')) throw new Error('Read-only account - only QS, Procurement and admin users can store files');
    if (!req.file || !req.file.data) throw new Error('No file');
    var name = String(req.folder || '').replace(/[\/\\:*?"<>|]+/g, '-').trim().slice(0, 120);
    if (!name) throw new Error('Folder name missing');
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var root;
      try { root = rootFolder_(); } catch (e) { throw new Error('Google Drive is not set up yet (' + e.message + '). In Apps Script run setDriveFolder(), then deploy a New version.'); }
      var folder = subFolder_(subFolder_(root, 'Procurement'), name);
      var blob = Utilities.newBlob(Utilities.base64Decode(req.file.data), req.file.type || 'application/octet-stream', req.file.name);
      var f = folder.createFile(blob);
      return { folder_link: folder.getUrl(), url: f.getUrl(), name: f.getName() };
    } finally { lock.releaseLock(); }
  },

  /* v3.2.0: accepted rate proposal -> masterlist Res tab. req: code, price (B$ per unit), source, unit. Returns {code, old, price}. */
  mlUpdate: function (req, me) {
    if (!can_(me, 'rates', 'write')) throw new Error('Read-only account - only QS and admin users can change the masterlist');
    var id = mlId_();
    var code = String(req.code || '').trim(), price = Number(req.price);
    if (!/^[A-Z]{1,3}\d{1,4}[a-z]?$/.test(code)) throw new Error('Bad masterlist code ' + code);
    if (!(price > 0) || price > 1e7) throw new Error('Bad price ' + req.price);
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var ss = SpreadsheetApp.openById(id), sh = mlTab_(ss, 'res'); if (!sh) throw new Error('Tab "Resources" not found in the masterlist');
      var v = sh.getDataRange().getValues(), h = -1;
      for (var i = 0; i < Math.min(v.length, 15); i++) if (String(v[i][0]).trim() === 'Code') { h = i; break; }
      if (h < 0) throw new Error('Header row starting with "Code" not found in the Resources tab');
      var head = v[h].map(function (x) { return String(x).trim().toLowerCase(); }), col = function (re) { for (var j = 0; j < head.length; j++) if (re.test(head[j])) return j; return -1; };
      var cP = col(/^price/), cN = col(/^resource/), cU = col(/^unit/), cF = col(/^conf/), cS = col(/^(source|remarks?|basis)/), cD = col(/(date|updated)/);
      if (cP < 0) throw new Error('No "Price" column in the Resources tab');
      var r = -1; for (var k = h + 1; k < v.length; k++) if (String(v[k][0]).trim() === code) { r = k; break; }
      if (r < 0) throw new Error(code + ' not found in the Resources tab');
      if (sh.getRange(r + 1, cP + 1).getFormula())   // v4.3.1: labour / build-up plant prices are formulas from the LP tab
        throw new Error(code + ' is calculated in the masterlist (Labour & Plant tab: wages, hire, fuel). Change it there - the QS CRM does not overwrite formulas.');
      var old = v[r][cP], when = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      sh.getRange(r + 1, cP + 1).setValue(Math.round(price * 100) / 100);
      if (cF >= 0) sh.getRange(r + 1, cF + 1).setValue('A');
      if (cS >= 0) sh.getRange(r + 1, cS + 1).setValue('Quote ' + String(req.source || '').slice(0, 120) + ' (' + when + ')');
      if (cD >= 0) sh.getRange(r + 1, cD + 1).setValue(when);
      var lg = ss.getSheetByName('QS CRM updates') || ss.insertSheet('QS CRM updates');
      if (lg.getLastRow() === 0) lg.appendRow(['Date', 'Code', 'Resource', 'Unit (masterlist)', 'Old price', 'New price', 'Unit (RFQ)', 'Source', 'By']);
      lg.appendRow([when, code, cN >= 0 ? v[r][cN] : '', cU >= 0 ? v[r][cU] : '', old, Math.round(price * 100) / 100, req.unit || '', req.source || '', me.email]);
      return { code: code, old: old, price: Math.round(price * 100) / 100 };
    } finally { lock.releaseLock(); }
  },

  /* admin: create a sign-in account (email confirmed), then give it a role */
  createUser: function (req, me) {
    if (me.role !== 'admin') throw new Error('Only the admin can add users');
    var p = PropertiesService.getScriptProperties(), service = p.getProperty('SUPABASE_SERVICE');
    if (!service) throw new Error('Adding users from the app is off. Add the user in Supabase › Authentication › Users › Add user, or run setSupabase() with the service key.');
    var u = req.user || {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(u.email || ''))) throw new Error('Give a valid email');
    if (String(u.password || '').length < 8) throw new Error('Password must have at least 8 characters');
    var res = UrlFetchApp.fetch(p.getProperty('SUPABASE_URL') + '/auth/v1/admin/users', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: adminHeaders_(service),
      payload: JSON.stringify({ email: u.email, password: u.password, email_confirm: true, user_metadata: { full_name: u.full_name || '' } })
    });
    var body = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() >= 300) throw new Error(body.msg || body.message || body.error_description || ('Supabase answered ' + res.getResponseCode()));
    var role = u.role || 'viewer';
    rpc_(req.token, 'crm_setuser', { id: body.id, role: role, full_name: u.full_name || '' });
    return { id: body.id, email: body.email, role: role };
  }
};

/* ---------- Supabase ---------- */
/* new secret keys (sb_secret_…) go only in the apikey header; legacy service_role JWTs also as Bearer */
function adminHeaders_(key) { var h = { apikey: key }; if (/^eyJ/.test(key)) h.Authorization = 'Bearer ' + key; return h; }
/* the mailbox job may only store files (procUpload) */
function jobWho_(key, action) {
  var k = PropertiesService.getScriptProperties().getProperty('JOB_KEY');
  if (!k || String(key) !== k) throw new Error('AUTH: bad job key');
  if (action !== 'procUpload' && action !== 'ping') throw new Error('The mailbox job may only store files');
  return { email: 'mailbox job', role: 'qs' };
}
function whoIs_(token) {
  if (!token) throw new Error('AUTH: Not signed in');
  return rpc_(token, 'crm_me', {});
}
function rpc_(token, fn, p) {
  var pr = PropertiesService.getScriptProperties(), url = pr.getProperty('SUPABASE_URL'), anon = pr.getProperty('SUPABASE_ANON');
  if (!url || !anon) throw new Error('File service not set up - run setSupabase() in Apps Script');
  var res = UrlFetchApp.fetch(url + '/rest/v1/rpc/' + fn, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: anon, Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ p: p || {} })
  });
  var txt = res.getContentText(), body = txt ? JSON.parse(txt) : null;
  if (res.getResponseCode() >= 300) throw new Error((body && (body.message || body.msg)) || ('Supabase answered ' + res.getResponseCode()));
  return body;
}

/* ---------- Google Drive ---------- */
function rootFolder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('DRIVE_ROOT_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('QS CRM - Tenders');
  p.setProperty('DRIVE_ROOT_ID', f.getId());
  return f;
}
function tenderFolder_(no, ref, link) {
  var m = String(link || '').match(/folders\/([\w-]+)/);
  if (m) { try { return DriveApp.getFolderById(m[1]); } catch (e) {} }
  var name = no + (ref ? ' - ' + String(ref).replace(/[\/\\:*?"<>|]+/g, '-') : '');
  var root;
  try { root = rootFolder_(); } catch (e) { throw new Error('Google Drive is not set up yet (' + e.message + '). In Apps Script run setDriveFolder(), then deploy a New version.'); }
  var same = root.getFoldersByName(name);
  return same.hasNext() ? same.next() : root.createFolder(name);
}
function subFolder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function mlIdSafe_() { try { return mlId_(); } catch (e) { return ''; } }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
