-- v4.3.0 Programme & schedules: import (scheduled by the app), baseline, weights (cost / duration), daily progress per role,
-- planned vs actual, late flags, bell, re-import rules, RLS (no budgets for Project engineers). Runs after t_term.sql. Synthetic data only.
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
$$ select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || n, false) $$;
create or replace function pg_temp.d(n int) returns text language sql as $$ select (public.crm_today() + n)::text $$;
-- a programme as the app sends it after scheduling: day 0 = 20 days ago; A (done), B (running, 0 to +9), C (late start), D (future), LOE, milestones
create or replace function pg_temp.prog(no text, budget boolean default true) returns jsonb language sql as $$
  select jsonb_build_object('arza_no', no, 'settings', jsonb_build_object('day0', pg_temp.d(-20), 'weekend', '0000101', 'file', 'sample programme.xlsx', 'source', 'TASK / TASKPRED + Programme'),
    'activities', jsonb_build_array(
      jsonb_build_object('code', 'M1000', 'name', 'Commencement', 'type', 'Start MS', 'dur', 0, 'start', pg_temp.d(-20), 'finish', pg_temp.d(-20), 'es', 0, 'ef', 0, 'tf', 0, 'critical', true),
      jsonb_build_object('code', 'A0900', 'name', 'Preliminaries', 'type', 'LOE', 'dur', 40, 'start', pg_temp.d(-20), 'finish', pg_temp.d(19)) || case when budget then '{"budget":"20000"}'::jsonb else '{}' end,
      jsonb_build_object('code', 'A1000', 'name', 'Site clearance', 'type', 'Task', 'dur', 10, 'start', pg_temp.d(-20), 'finish', pg_temp.d(-11), 'wbs', 'X.1', 'bq_items', 'B2.1 A') || case when budget then '{"budget":"10,000"}'::jsonb else '{}' end,
      jsonb_build_object('code', 'A2000', 'name', 'Drain excavation', 'type', 'Task', 'dur', 10, 'start', pg_temp.d(0), 'finish', pg_temp.d(9)) || case when budget then '{"budget":"30000"}'::jsonb else '{}' end,
      jsonb_build_object('code', 'A3000', 'name', 'Blinding', 'type', 'Task', 'dur', 5, 'start', pg_temp.d(-5), 'finish', pg_temp.d(4)) || case when budget then '{"budget":"20000"}'::jsonb else '{}' end,
      jsonb_build_object('code', 'A4000', 'name', 'RC drain walls', 'type', 'Task', 'dur', 15, 'start', pg_temp.d(10), 'finish', pg_temp.d(19)) || case when budget then '{"budget":"20000"}'::jsonb else '{}' end,
      jsonb_build_object('code', 'M9000', 'name', 'Practical completion', 'type', 'Finish MS', 'dur', 0, 'start', pg_temp.d(19), 'finish', pg_temp.d(19))),
    'links', '[{"pred":"M1000","succ":"A1000","type":"SS"},{"pred":"A1000","succ":"A2000","type":"FS","lag":"5"},{"pred":"A2000","succ":"A4000","type":"FS"},{"pred":"A4000","succ":"M9000"}]'::jsonb)
$$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Project', 'contract_sum', '100000', 'fields', jsonb_build_object('title', 'Sample RC drain', 'client', 'Sample client',
  'commencement_date', pg_temp.d(-20), 'completion_due', pg_temp.d(30)))) ->> 'arza_no' as pj \gset
select set_config('t.pj', :'pj', false);
select public.crm_setteam(jsonb_build_object('arza_no', :'pj', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select pg_temp.ok((public.crm_prog(jsonb_build_object('arza_no', :'pj')) -> 'settings') = 'null'::jsonb and jsonb_array_length(public.crm_prog(jsonb_build_object('arza_no', :'pj')) -> 'activities') = 0, 'no programme yet');

-- import checks (pm on his project manages the programme)
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_progimport(%L)', pg_temp.prog(:'pj')), 'cannot change the programme', 'site cannot import');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_progimport(%L)', pg_temp.prog(:'pj') - 'settings'), 'day-0 date', 'day 0 required');
select pg_temp.err(format('select public.crm_progimport(%L)', jsonb_set(pg_temp.prog(:'pj'), '{links}', '[{"pred":"A1000","succ":"ZZ"}]')), 'not in the programme', 'unknown link refused');
select pg_temp.err(format('select public.crm_progimport(%L)', jsonb_set(pg_temp.prog(:'pj'), '{activities,3,code}', '"A1000"')), 'appears twice', 'duplicate activity ID refused');
select pg_temp.err(format('select public.crm_progimport(%L)', jsonb_set(pg_temp.prog(:'pj'), '{activities,2,finish}', to_jsonb(pg_temp.d(-30)))), 'finish before start', 'finish before start refused');
select public.crm_progimport(pg_temp.prog(:'pj')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'activities') = 7 and (:'r'::jsonb #>> '{settings,baseline_no}')::int = 1 and (:'r'::jsonb #>> '{settings,weights}') = 'cost'
  and jsonb_array_length(:'r'::jsonb -> 'links') = 4, 'pm imports: 7 activities, 4 links, baseline 1, cost-weighted');
select pg_temp.ok((select w from public.prog_activities where arza_no = current_setting('t.pj') and code = 'A2000') = 0.3
  and (select w from public.prog_activities where arza_no = current_setting('t.pj') and code = 'M1000') = 0
  and (select sum(w) from public.prog_activities where arza_no = current_setting('t.pj')) = 1, 'weights: A2000 = 30 000 / 100 000; milestones 0; total 1');
select pg_temp.ok((select bl_start = pl_start and bl_finish = pl_finish from public.prog_activities where arza_no = current_setting('t.pj') and code = 'A1000'), 'baseline = imported dates');
-- status today: planned = LOE 0.2 x 21/40 + A1000 0.1 + A2000 0.3 x 1/10 + A3000 0.2 x 6/10 = 0.105 + 0.1 + 0.03 + 0.12 = 0.355; actual = LOE 0.105 only
select pg_temp.ok((:'r'::jsonb #>> '{status,planned}')::numeric = 0.355 and (:'r'::jsonb #>> '{status,actual}')::numeric = 0.105
  and (:'r'::jsonb #>> '{status,late_start}')::int = 2 and (:'r'::jsonb #>> '{status,late_finish}')::int = 1, 'planned 35.5%, actual 10.5% (LOE by time); late start A1000 + A3000, late finish A1000');

-- daily progress by the engineer
select pg_temp.as_user(5);
select id::text as a1 from public.prog_activities where arza_no = :'pj' and code = 'A1000' \gset
select id::text as a3 from public.prog_activities where arza_no = :'pj' and code = 'A3000' \gset
select id::text as a0 from public.prog_activities where arza_no = :'pj' and code = 'A0900' \gset
select id::text as m9 from public.prog_activities where arza_no = :'pj' and code = 'M9000' \gset
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(1), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a1', 'pct', '10')))), 'future date', 'no future progress');
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a1', 'pct', '120')))), 'percentage 0-100', '% checked');
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a0', 'pct', '50')))), 'level-of-effort', 'LOE progress refused');
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'m9', 'pct', '50')))), 'milestone', 'milestone 0 or 100 only');
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0))), 'Nothing to save', 'empty entry refused');
select public.crm_progentry(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-15), 'manpower', '8', 'note', 'Clearance started', 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a1', 'pct', '40', 'manpower', '6'))));
select public.crm_progentry(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-9), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a1', 'pct', '100')))) as r \gset
select pg_temp.ok((select pct = 100 and act_start = (public.crm_today() - 15) and act_finish = (public.crm_today() - 9) from public.prog_activities where id = (:'a1')::bigint),
  'A1000: 40% then 100% -> actual start and finish dates');
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a1', 'pct', '90')))), 'add a note', 'lower % needs a note');
select public.crm_progentry(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'photo_url', 'https://drive.google.com/x', 'note', 'Blinding pour', 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a3', 'pct', '50')))) as r \gset
-- actual = LOE 0.105 + A1000 0.1 + A3000 0.2 x 0.5 = 0.305
select pg_temp.ok((:'r'::jsonb #>> '{status,actual}')::numeric = 0.305 and (:'r'::jsonb #>> '{status,late_start}')::int = 0 and (:'r'::jsonb #>> '{status,late_finish}')::int = 0
  and jsonb_array_length(:'r'::jsonb -> 'days') = 2 and (:'r'::jsonb #>> '{days,0,photo_url}') = 'https://drive.google.com/x', 'actual 30.5%; no late activities; diary days kept');
select pg_temp.ok((select (a ->> 'actual')::numeric = 0.305 and (a ->> 'planned')::numeric = 0.355 from jsonb_array_elements(public.crm_progalerts()) a where a ->> 'arza_no' = current_setting('t.pj')), 'bell: planned vs actual for the engineer''s project');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_prog(jsonb_build_object('arza_no', :'pj')) -> 'activities') a where a ->> 'budget' is not null), 'site: no budgets in crm_prog');
-- removing entries: own yes, others no
select id::text as e3 from public.progress_entries where activity_id = (:'a3')::bigint \gset
select pg_temp.as_user(4);
select public.crm_progentry(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-1), 'entries', jsonb_build_array(jsonb_build_object('activity_id', :'a3', 'pct', '20'))));
select id::text as e4 from public.progress_entries where activity_id = (:'a3')::bigint and entry_date = public.crm_today() - 1 \gset
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_progdelete(%L)', jsonb_build_object('id', :'e4')), 'Only the person who entered it', 'site cannot remove the pm''s entry');
select public.crm_progdelete(jsonb_build_object('id', :'e3'));
select pg_temp.ok((select pct = 20 and act_start = public.crm_today() - 1 from public.prog_activities where id = (:'a3')::bigint), 'own entry removed: A3000 back to 20% (yesterday)');
-- re-import: activities with progress must stay; re-baseline
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_progimport(%L)', jsonb_set(pg_temp.prog(:'pj'), '{activities}', (pg_temp.prog(:'pj') -> 'activities') - 4)), 'progress recorded', 'activity with progress cannot be dropped');
select public.crm_progimport(jsonb_set(jsonb_set(pg_temp.prog(:'pj'), '{activities,5,finish}', to_jsonb(pg_temp.d(25))), '{activities,6}',
  jsonb_build_object('code', 'M9000', 'name', 'Practical completion', 'type', 'Finish MS', 'dur', 0, 'start', pg_temp.d(25), 'finish', pg_temp.d(25)))) as r \gset
select pg_temp.ok((select pl_finish = public.crm_today() + 25 and bl_finish = public.crm_today() + 19 from public.prog_activities where arza_no = current_setting('t.pj') and code = 'A4000')
  and (:'r'::jsonb #>> '{settings,baseline_no}')::int = 1 and (select pct from public.prog_activities where id = (:'a1')::bigint) = 100, 're-import keeps the baseline and the progress');
select public.crm_progimport(jsonb_set(pg_temp.prog(:'pj'), '{baseline}', 'true') || '{"reschedule":true}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{settings,baseline_no}')::int = 2, 'new baseline on request');
-- cost vs duration weights
select public.crm_progimport(pg_temp.prog(:'pj', false)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{settings,weights}') = 'cost', 'budgets kept when the new file has none (key absent)');
select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Project', 'fields', jsonb_build_object('title', 'Sample programme without budgets', 'client', 'Sample client'))) ->> 'arza_no' as pj2 \gset
select public.crm_progimport(pg_temp.prog(:'pj2', false)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{settings,weights}') = 'duration' and (select w from public.prog_activities where arza_no = :'pj2' and code = 'A1000') = round(10::numeric / 80, 9),
  'no budgets -> duration weights (A1000 10 of 80 working days)');
-- Management reads, cannot write; RLS
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_progentry(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'note', 'x')), 'Read-only|only the team|No access|Not allowed', 'Management cannot enter progress');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_prog(jsonb_build_object('arza_no', :'pj')) -> 'activities') a where (a ->> 'budget')::numeric = 30000), 'Management sees budgets');
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.prog_activities) = 7 and (select count(*) from public.prog_budget) = 0 and (select count(*) from public.progress_entries) >= 3, 'RLS site: his programme, no budgets');
reset role;
select pg_temp.as_user(6);
set role authenticated;
select pg_temp.ok((select count(*) from public.prog_activities) = 0, 'RLS proc: no programmes');
reset role;
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_progclear(%L)', jsonb_build_object('arza_no', :'pj2', 'confirm', :'pj2')), 'Only the admin', 'only the admin clears a programme');
select pg_temp.as_user(1);
select public.crm_progclear(jsonb_build_object('arza_no', :'pj2', 'confirm', :'pj2')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'removed')::int = 7 and not exists (select 1 from public.prog_settings where arza_no = :'pj2'), 'admin clears a programme');
select set_config('request.uid', '', false);
