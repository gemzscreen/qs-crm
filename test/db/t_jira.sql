-- v4.8.0 Jira work items in the weekly QS FM report - sync (QS from the app, hourly job with the secret key), validation, FM filter,
-- week buckets, links to OCCMs / FM claims, untick, freeze on issue, reopen, removal inside the JQL window, who may sync.
-- v4.8.1: FM items = Jira field OFFICE holds FM-WORKS (HQ-WORKS and no value stay out; a sync without the field shows nothing).
-- Runs after t_fm_week.sql / t_occm_price.sql on the term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
\set QUIET on
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', msg; end if; raise notice 'ok  %', msg; end $$;
create or replace function pg_temp.err(q text, want text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ~* want then raise notice 'ok  % (%)', msg, sqlerrm; return; end if;
    raise exception 'FAIL: % - wrong error: %', msg, sqlerrm;
  end;
  raise exception 'FAIL: % - no error', msg;
end $$;
create or replace function pg_temp.as_user(n int) returns void language sql as
$$ select set_config('request.uid', case when n = 0 then '' else '00000000-0000-0000-0000-00000000000' || n end, false) $$;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
select date_trunc('week', public.crm_today())::date::text as ws \gset
-- a week that is fully in the past, so the test does not depend on the weekday it runs
select (:'ws'::date - 7)::text as pw \gset

-- synthetic Jira items (times in Brunei time, as Jira sends them)
select jsonb_build_object('site', 'https://example.atlassian.net/', 'jql', 'project = KAN AND updated >= -120d', 'window_days', '120', 'office_field', 'customfield_10077', 'items', jsonb_build_array(
  jsonb_build_object('key', 'KAN-1', 'summary', 'Priced FM-OCCM-0099 sample block', 'status', 'Done', 'cat', 'done', 'labels', '["Tendering"]'::jsonb, 'office', '["FM-WORKS"]'::jsonb, 'type', 'Task',
    'created', (:'pw'::date - 2)::text || 'T09:00:00.000+0800', 'updated', (:'pw'::date + 2)::text || 'T17:00:00.000+0800', 'resolved', (:'pw'::date + 2)::text || 'T17:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-2', 'summary', 'Checking Claims No. 3 prior submission', 'status', 'In Progress', 'cat', 'indeterminate', 'labels', '["QS"]'::jsonb, 'office', '["fm-works "]'::jsonb,
    'updated', (:'pw'::date + 4)::text || 'T10:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-3', 'summary', 'Site visit for the toilet works', 'status', 'To Do', 'cat', 'new', 'labels', '["fm"]'::jsonb, 'office', '["FM-WORKS"]'::jsonb, 'due', (:'pw'::date + 9)::text,
    'parent', 'kan-9', 'parent_summary', 'FM site works', 'updated', (:'pw'::date + 1)::text || 'T08:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-4', 'summary', 'Set up Revit on the laptop', 'status', 'Done', 'cat', 'done', 'labels', '["DESIGN"]'::jsonb, 'office', '["HQ-WORKS"]'::jsonb,
    'updated', (:'pw'::date + 3)::text || 'T08:00:00.000+0800', 'resolved', (:'pw'::date + 3)::text || 'T08:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-5', 'summary', 'Refine report of FM claims', 'status', 'Done', 'cat', 'done', 'labels', '["Reporting"]'::jsonb, 'office', '["FM-WORKS"]'::jsonb,
    'updated', (:'pw'::date - 3)::text || 'T08:00:00.000+0800', 'resolved', (:'pw'::date - 3)::text || 'T08:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-6', 'summary', 'Review TENDER FM 9 drawings', 'status', 'In Progress', 'cat', 'indeterminate', 'labels', '[]'::jsonb, 'office', '["FM-WORKS"]'::jsonb,
    'updated', (:'pw'::date + 5)::text || 'T08:00:00.000+0800'),
  jsonb_build_object('key', 'KAN-7', 'summary', 'Old OCCM to be removed', 'status', 'To Do', 'cat', 'new', 'labels', '[]'::jsonb, 'office', '["FM-WORKS"]'::jsonb, 'updated', (now() - interval '2 days')::text),
  -- v4.8.1: FM words in the summary and the label "fm", but OFFICE = HQ-WORKS -> not FM
  jsonb_build_object('key', 'KAN-8', 'summary', 'FM claim check for the HQ tender', 'status', 'Done', 'cat', 'done', 'labels', '["fm"]'::jsonb, 'office', '["HQ-WORKS"]'::jsonb,
    'updated', (:'pw'::date + 2)::text || 'T09:00:00.000+0800', 'resolved', (:'pw'::date + 2)::text || 'T09:00:00.000+0800'),
  -- v4.8.1: no OFFICE value -> not FM
  jsonb_build_object('key', 'KAN-10', 'summary', 'OCCM FM 7 review', 'status', 'In Progress', 'cat', 'indeterminate', 'labels', '["fm"]'::jsonb, 'office', '[]'::jsonb,
    'updated', (:'pw'::date + 3)::text || 'T09:00:00.000+0800'))) as items \gset

-- ---------- who may sync ----------
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_jirasync(%L::jsonb)', :'items'), 'only QS and admin sync Jira', 'pm cannot sync Jira');
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_jirasync(%L::jsonb)', :'items'), 'only QS and admin sync Jira', 'viewer cannot sync Jira');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_jjob_sync(%L::jsonb)', :'items'), 'Jira job only', 'signed-in users cannot call the hourly job function');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.crm_jjob_sync(jsonb)', 'execute') and has_function_privilege('service_role', 'public.crm_jjob_sync(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.crm_jirasync(jsonb)', 'execute'), 'grants: job function only for the secret key, sync for signed-in users');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.jira_items', 'select') and not has_table_privilege('anon', 'public.jira_sync', 'select'), 'Jira tables not readable directly');

-- ---------- validation ----------
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":"x"}')$q$, 'No Jira items sent', 'items must be a list');
select pg_temp.err($q$select public.crm_jirasync('{"site":"http://evil.example.com","items":[]}')$q$, 'must look like https://<name>.atlassian.net', 'site must be an Atlassian cloud site');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":[{"key":"kan 1","summary":"x","cat":"new"}]}')$q$, 'Bad Jira key', 'bad key refused');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":[{"key":"KAN-1","summary":" ","cat":"new"}]}')$q$, 'has no summary', 'summary needed');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":[{"key":"KAN-1","summary":"x","cat":"blocked"}]}')$q$, 'unknown status category', 'status category new / indeterminate / done');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":[{"key":"KAN-1","summary":"x","cat":"new","due":"next week"}]}')$q$, 'did not send as a date', 'bad date refused');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","items":[{"key":"KAN-1","summary":"x","cat":"new","office":"FM-WORKS"}]}')$q$, 'office must be a list', 'office must be a list');
select pg_temp.err($q$select public.crm_jirasync('{"site":"https://example.atlassian.net","office_field":"OFFICE; drop","items":[]}')$q$, 'Bad office_field', 'office_field must be a customfield id');
select pg_temp.ok((select count(*) from public.jira_items) = 0, 'nothing stored by the refused calls');

-- ---------- sync ----------
select public.crm_jirasync(:'items'::jsonb) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'items')::int = 9 and (select count(*) from public.jira_items) = 9
  and (select site from public.jira_sync) = 'https://example.atlassian.net' and (select last_by from public.jira_sync) is not null, 'qs sync: 9 items stored, site without the trailing slash');
select pg_temp.ok((select office from public.jira_items where key = 'KAN-4') = '{HQ-WORKS}' and (select office from public.jira_items where key = 'KAN-10') = '{}'
  and (select office from public.jira_items where key = 'KAN-2') = '{fm-works}' and (select office_field from public.jira_sync) = 'customfield_10077', 'OFFICE values stored (trimmed), HQ items kept, field id recorded');
select pg_temp.ok((select parent_key from public.jira_items where key = 'KAN-3') = 'KAN-9' and (select labels from public.jira_items where key = 'KAN-3') = '{fm}'
  and (select resolved_at from public.jira_items where key = 'KAN-1') = ((:'pw'::date + 2)::text || ' 17:00:00+08')::timestamptz, 'parent upper-cased, labels kept, +0800 times read');
select pg_temp.as_user(0);
select public.crm_jjob_sync(:'items'::jsonb) as r \gset
select pg_temp.ok((select last_by from public.jira_sync) = 'hourly sync' and (select count(*) from public.jira_items) = 9, 'hourly job (no user) syncs the same items, no duplicates');
select pg_temp.as_user(2);

-- ---------- the week ----------
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', :'pw')) as r \gset
select pg_temp.ok((select array_agg(x ->> 'key' order by x ->> 'key') from jsonb_array_elements(:'r'::jsonb #> '{jira,done}') x) = '{KAN-1}', 'done: KAN-1 resolved that week (KAN-4 and KAN-8 OFFICE HQ-WORKS, KAN-5 the week before)');
select pg_temp.ok((select array_agg(x ->> 'key' order by x ->> 'key') from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x) = '{KAN-2,KAN-6}', 'in progress: KAN-2 and KAN-6 (FM-WORKS) updated that week; KAN-10 has no OFFICE value');
select pg_temp.ok((select array_agg(x ->> 'key') from jsonb_array_elements(:'r'::jsonb #> '{jira,next}') x) = '{KAN-3}', 'next week: KAN-3 (FM-WORKS) due the week after');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'r'::jsonb #> '{jira,done}') x, jsonb_array_elements(x -> 'links') l where l ->> 'kind' = 'occm' and l ->> 'ref' = 'FM-OCCM-0099'), 'KAN-1 links to OCCM FM-OCCM-0099');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x, jsonb_array_elements(x -> 'links') l where x ->> 'key' = 'KAN-2' and l ->> 'kind' = 'claim' and l ->> 'ref' = 'Claim No. 3')
  and (select jsonb_array_length(x -> 'links') from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x where x ->> 'key' = 'KAN-6') = 0, 'KAN-2 links to FM Claim No. 3; TENDER FM 9 matches no OCCM');
select pg_temp.ok((:'r'::jsonb #>> '{jira,done,0,url}') = 'https://example.atlassian.net/browse/KAN-1' and (:'r'::jsonb #>> '{jira,done,0,pick}')::boolean
  and not (:'r'::jsonb #>> '{jira,frozen}')::boolean and (:'r'::jsonb #>> '{jira_sync,items}')::int = 9 and (:'r'::jsonb #>> '{jira_sync,office}')::boolean
  and (:'r'::jsonb #> '{jira,done,0,office}') = '["FM-WORKS"]', 'Jira link, ticked by default, live, sync info with OFFICE, OFFICE shown');

-- ---------- untick, issue (freeze), reopen ----------
select pg_temp.err(format('select public.crm_fmweeksave(%L::jsonb)', jsonb_build_object('arza_no', :'tc', 'week', :'pw', 'jira_off', '["KAN 2"]'::jsonb)), 'list of Jira keys', 'bad untick list refused');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'pw', 'activities', 'Week text', 'jira_off', '["KAN-6"]'::jsonb)) as r \gset
select pg_temp.ok(not (select (x ->> 'pick')::boolean from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x where x ->> 'key' = 'KAN-6')
  and (select (x ->> 'pick')::boolean from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x where x ->> 'key' = 'KAN-2'), 'KAN-6 unticked, KAN-2 still ticked');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'pw', 'activities', 'Week text 2')) as r \gset
select pg_temp.ok(not (select (x ->> 'pick')::boolean from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x where x ->> 'key' = 'KAN-6'), 'a save without jira_off keeps the unticks');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'pw', 'activities', 'Week text 2', 'action', 'issue')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{jira,frozen}')::boolean and (select array_agg(x ->> 'key') from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x) = '{KAN-2}'
  and jsonb_array_length(:'r'::jsonb #> '{jira,done}') = 1, 'issued: only the ticked items are frozen into the report');
update public.jira_items set summary = 'Changed in Jira', status_cat = 'done', resolved_at = now() where key = 'KAN-2';
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', :'pw')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{jira,doing,0,summary}') = 'Checking Claims No. 3 prior submission', 'a later Jira change does not touch the issued report');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'pw', 'action', 'reopen')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{jira,frozen}')::boolean and not exists (select 1 from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x where x ->> 'key' = 'KAN-2')
  and (select jira_snap from public.fm_weekly where arza_no = :'tc' and week_start = :'pw'::date) is null, 'reopened: live again (KAN-2 now done in this week, not that one)');
update public.jira_items set summary = 'Checking Claims No. 3 prior submission', status_cat = 'indeterminate', resolved_at = null where key = 'KAN-2';

-- ---------- removal inside the JQL window ----------
select public.crm_jirasync(jsonb_set(:'items'::jsonb, '{items}', (select jsonb_agg(x) from jsonb_array_elements(:'items'::jsonb -> 'items') x where x ->> 'key' <> 'KAN-7'))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'removed')::int = 1 and not exists (select 1 from public.jira_items where key = 'KAN-7') and exists (select 1 from public.jira_items where key = 'KAN-5'),
  'an item Jira no longer returns inside the 120-day window is removed; the rest stay');
select public.crm_jirasync(jsonb_build_object('site', 'https://example.atlassian.net', 'items', '[]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'removed')::int = 0 and (select count(*) from public.jira_items) = 8, 'no window given: nothing removed');

-- ---------- read access ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmweek(%L::jsonb)', jsonb_build_object('arza_no', :'tc', 'week', :'pw')), 'cannot see amounts', 'site account cannot open the report (and its Jira items)');
select pg_temp.as_user(3);
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', :'pw')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb #> '{jira,done}') = 1 and not (:'r'::jsonb #>> '{can,write}')::boolean, 'viewer reads the Jira items, cannot change');

-- ---------- v4.8.1: a sync from a Code.gs older than v4.8.1 (no OFFICE) ----------
select pg_temp.as_user(2);
select public.crm_jirasync(jsonb_build_object('site', 'https://example.atlassian.net', 'items',
  (select jsonb_agg(x - 'office') from jsonb_array_elements(:'items'::jsonb -> 'items') x where x ->> 'key' <> 'KAN-7'))) as r \gset
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', :'pw')) as r \gset
select pg_temp.ok((select office from public.jira_items where key = 'KAN-1') is null and (select office_field from public.jira_sync) is null
  and not (:'r'::jsonb #>> '{jira_sync,office}')::boolean and jsonb_array_length(:'r'::jsonb #> '{jira,doing}') = 0 and jsonb_array_length(:'r'::jsonb #> '{jira,next}') = 0,
  'sync without OFFICE: nothing listed live, the report knows the field is missing');
select public.crm_jirasync(:'items'::jsonb) as r \gset
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', :'pw')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{jira_sync,office}')::boolean and (select array_agg(x ->> 'key' order by x ->> 'key') from jsonb_array_elements(:'r'::jsonb #> '{jira,doing}') x) = '{KAN-2,KAN-6}',
  'the next sync with OFFICE brings the FM items back');
