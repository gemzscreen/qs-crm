-- v5.24.0 projects dashboard (crm_pjdash), monthly report (crm_pjmonth), bell (crm_pjalerts), money received and cost in crm_perf; roles. Runs after t_fm_budget.sql. Synthetic data only.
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
create or replace function pg_temp.b(no text, x jsonb default '{}') returns jsonb language sql as $$ select public.crm_fmbudget(jsonb_build_object('arza_no', no) || x) $$;
create or replace function pg_temp.save(no text, x jsonb) returns jsonb language sql as $$ select public.crm_fmbudgetsave(jsonb_build_object('arza_no', no) || x) $$;
create or replace function pg_temp.spend(no text, x jsonb) returns jsonb language sql as $$ select public.crm_fmspend(jsonb_build_object('arza_no', no, 'cycle', 2) || x) $$;

create or replace function pg_temp.d(n int) returns text language sql as $$ select (public.crm_today() + n)::text $$;
create or replace function pg_temp.row(no text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.crm_pjdash('{}') -> 'projects') x where x ->> 'arza_no' = no $$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Project', 'contract_sum', '100000', 'fields', jsonb_build_object('title', 'Dash block', 'client', 'Sample ministry', 'contract_no', 'S/1', 'commencement_date', pg_temp.d(-100), 'completion_due', pg_temp.d(-3)))) ->> 'arza_no' as a \gset
select public.crm_addproject(jsonb_build_object('ptype', 'Project', 'contract_sum', '50000', 'fields', jsonb_build_object('title', 'Dash finished', 'client', 'Sample ministry'))) ->> 'arza_no' as b \gset
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '70000', 'fields', jsonb_build_object('title', 'Dash term', 'client', 'Sample ministry'))) ->> 'arza_no' as t \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'a', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
reset role;
update public.projects set status = 'Ongoing' where arza_no = :'a';
update public.projects set status = 'Completed', actual_completion = public.crm_today() - 340, dlp_end = public.crm_today() + 10 where arza_no = :'b';
insert into public.prog_activities (arza_no, code, name, dur, sort, bl_start, bl_finish, w, pct, act_start) values
  (:'a', 'A1', 'Dash groundwork', 50, 1, public.crm_today() - 100, public.crm_today() - 51, 0.5, 100, public.crm_today() - 100), (:'a', 'A2', 'Dash frame', 45, 2, public.crm_today() - 50, public.crm_today() - 5, 0.5, 40, public.crm_today() - 50),
  (:'a', 'A3', 'Dash handover', 0, 3, public.crm_today() + 20, public.crm_today() + 20, 0, 0, null);
insert into public.valuations (arza_no, val_no, ref, period_to, status, gross, retention, released, amount, certified, cert_date, paid, submitted_on) values
  (:'a', 1, 'V01', public.crm_today() - 95, 'Part paid', 20000, 1000, 0, 19000, 18500, public.crm_today() - 91, 8500, public.crm_today() - 94),
  (:'a', 2, 'V02', public.crm_today() - 60, 'Certified', 30000, 1500, 0, 9500, 9500, public.crm_today() - 40, 0, public.crm_today() - 59),
  (:'a', 3, 'V03', public.crm_today() - 35, 'Submitted', 45000, 2250, 250, 14500, null, null, 0, public.crm_today() - 34), (:'a', 4, 'V04', public.crm_today(), 'Draft', 99999, 9, 0, 9, null, null, 0, null);
insert into public.val_payments (valuation_id, paid_on, amount) select id, public.crm_today() - 80, 8500 from public.valuations where arza_no = :'a' and val_no = 1;
insert into public.variations (arza_no, seq, vo_no, title, status) values (:'a', 1, :'a' || '-VO-001', 'Dash extra', 'Approved'), (:'a', 2, :'a' || '-VO-002', 'Dash waiting', 'Submitted');
insert into public.vo_values (vo_id, approved_value) select id, 1234.5 from public.variations where vo_no = :'a' || '-VO-001';
insert into public.cost_budget (arza_no, label, head, amount) values (:'a', 'All', 'Unsplit', 80000);
insert into public.cost_lines (arza_no, cost_date, head, description, amount) values (:'a', public.crm_today() - 10, 'Plant', 'Dash hire', 12000);
insert into public.claims (arza_no, claim_no, period, status, submitted_on, tafis_on, gross, retention, net) values (:'t', 'C1', '2026-01-01', 'Part paid', public.crm_today() - 80, public.crm_today() - 70, 10000, 500, 9500), (:'t', 'C2', '2026-02-01', 'Draft', null, null, 777, 0, 777);
insert into public.payments (claim_id, kind, paid_on, amount) select id, k, public.crm_today() - 20, a from public.claims, (values ('Payment', 4000), ('Retention release', 200)) z(k, a) where arza_no = :'t' and claim_no = 'C1';
insert into public.work_orders (arza_no, seq, wo_no, description, status, complete_due) values (:'t', 1, 'DASH-1', 'x', 'In progress', public.crm_today() - 1), (:'t', 2, 'DASH-2', 'x', 'Completed', public.crm_today() - 9), (:'t', 3, 'DASH-3', 'x', 'Received', public.crm_today() + 3), (:'t', 4, 'DASH-4', 'x', 'Cancelled', public.crm_today() - 9);

-- ---------- the dashboard rows ----------
select pg_temp.as_user(2);
select pg_temp.row(:'a') as r, pg_temp.row(:'b') as rb, pg_temp.row(:'t') as rt \gset
select pg_temp.ok((:'r'::jsonb ->> 'days_left')::int = -3 and :'r'::jsonb ->> 'pm' is not null and (:'r'::jsonb #>> '{prog,planned}')::numeric = 1 and (:'r'::jsonb #>> '{prog,actual}')::numeric = 0.7, 'dates, PM and programme: planned 100%, actual 50 + 40 x 0.5 = 70%');
select :'r'::jsonb -> 'money' as m, :'rt'::jsonb -> 'money' as mt \gset
select pg_temp.ok((:'m'::jsonb ->> 'claimed')::numeric = 45000 and (:'m'::jsonb ->> 'certified')::numeric = 28000 and (:'m'::jsonb ->> 'paid')::numeric = 8500 and (:'m'::jsonb ->> 'retention')::numeric = 2000, 'valued 45 000 (the draft is left out), certified 18 500 + 9 500, received 8 500, retention 2 250 - 250');
select pg_temp.ok((:'m'::jsonb ->> 'owed')::numeric = 19500 and (:'m'::jsonb ->> 'over90')::numeric = 10000 and (:'m'::jsonb ->> 'd60')::numeric = 9500 and (:'m'::jsonb ->> 'd30')::numeric = 0 and (:'m'::jsonb ->> 'd90')::numeric = 0 and (:'m'::jsonb ->> 'owed_days')::int = 91, 'owed by age from the certificate date');
select pg_temp.ok((:'m'::jsonb ->> 'waiting')::numeric = 14500 and (:'m'::jsonb ->> 'waiting_n')::int = 1 and (:'m'::jsonb ->> 'waiting_days')::int = 34, 'sent to the client, no certificate yet');
select pg_temp.ok((:'m'::jsonb ->> 'vo_approved')::numeric = 1234.5 and (:'m'::jsonb ->> 'vo_waiting')::int = 1 and (:'m'::jsonb ->> 'contract')::numeric = 100000, 'contract sum and variations');
select pg_temp.ok(:'m'::jsonb -> 'cost' = public.crm_cost_status(:'a') and (:'m'::jsonb #>> '{cost,actual}')::numeric = 12000, 'cost as on the Cost tab');
select pg_temp.ok((:'mt'::jsonb ->> 'claimed')::numeric = 10000 and (:'mt'::jsonb ->> 'certified')::numeric = 9500 and (:'mt'::jsonb ->> 'paid')::numeric = 4200 and (:'mt'::jsonb ->> 'retention')::numeric = 300 and (:'mt'::jsonb ->> 'owed')::numeric = 5500 and (:'mt'::jsonb ->> 'd90')::numeric = 5500, 'term contract: from the claims, drafts left out, aged from TAFIS');
select pg_temp.ok((:'rt'::jsonb ->> 'wo_open')::int = 2 and (:'rt'::jsonb ->> 'wo_overdue')::int = 1 and (:'rt'::jsonb ->> 'is_fm')::boolean, 'work orders: 2 open, 1 past the due date');
select pg_temp.ok(:'rb'::jsonb -> 'days_left' = 'null'::jsonb and :'rb'::jsonb ->> 'dlp_end' = pg_temp.d(10) and :'rb'::jsonb -> 'prog' = 'null'::jsonb and :'rb'::jsonb #> '{money,cost}' = 'null'::jsonb, 'completed project: warranty date, no programme, no budget');
select pg_temp.ok(jsonb_array_length(public.crm_pjdash(jsonb_build_object('arza_no', :'a')) -> 'projects') = 1, 'one project');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_pjdash('{}') -> 'projects') x where x ->> 'status' in ('Archived', 'Cancelled')), 'archived and cancelled projects are left out');

-- ---------- roles ----------
select pg_temp.as_user(5);
select pg_temp.ok(pg_temp.row(:'a') -> 'money' = 'null'::jsonb and pg_temp.row(:'a') #>> '{prog,actual}' = '0.7000' and pg_temp.row(:'t') is null, 'engineer: his project without amounts, no other project');
select pg_temp.err(format('select public.crm_pjdash(%L)', jsonb_build_object('arza_no', :'t')), 'not on|not allowed', 'engineer: another project is refused');
select pg_temp.ok(public.crm_pjmonth(jsonb_build_object('arza_no', :'a', 'month', to_char(public.crm_today(), 'YYYY-MM'))) -> 'valuations' = 'null'::jsonb and (public.crm_pjmonth(jsonb_build_object('arza_no', :'a', 'month', to_char(public.crm_today(), 'YYYY-MM'))) #> '{row,money}') = 'null'::jsonb
  and not exists (select 1 from jsonb_array_elements(public.crm_pjmonth(jsonb_build_object('arza_no', :'a', 'month', to_char(public.crm_today() - 20, 'YYYY-MM'))) -> 'variations') v where v -> 'value' <> 'null'::jsonb), 'engineer: monthly report without amounts');
select pg_temp.as_user(3);
select pg_temp.ok((pg_temp.row(:'a') #>> '{money,owed}')::numeric = 19500, 'Management: every project with amounts');

-- ---------- monthly report ----------
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_pjmonth(%L)', jsonb_build_object('arza_no', :'a', 'month', '2026-13')), 'YYYY-MM', 'month checked');
select public.crm_pjmonth(jsonb_build_object('arza_no', :'a', 'month', to_char(public.crm_today() - 95, 'YYYY-MM'))) as pm \gset
select pg_temp.ok(jsonb_path_exists(:'pm', '$.activities[*] ? (@.name == "Dash groundwork")') and not jsonb_path_exists(:'pm', '$.activities[*] ? (@.name == "Dash handover")'), 'activities of the month');
select public.crm_pjmonth(jsonb_build_object('arza_no', :'a', 'month', to_char(public.crm_today(), 'YYYY-MM'))) as pm \gset
select pg_temp.ok(jsonb_array_length(:'pm'::jsonb -> 'late') = 1 and :'pm'::jsonb #>> '{late,0,name}' = 'Dash frame' and jsonb_array_length(:'pm'::jsonb -> 'variations') >= 1, 'late activities and open variations');
select pg_temp.ok(jsonb_array_length(:'pm'::jsonb -> 'valuations') >= 3, 'valuations up to the month');

-- ---------- bell ----------
select pg_temp.ok((select (x ->> 'days')::int from jsonb_array_elements(public.crm_pjalerts('{}')) x where x ->> 'arza_no' = :'b') = 10 and not exists (select 1 from jsonb_array_elements(public.crm_pjalerts('{}')) x where x ->> 'arza_no' = :'a'), 'warranty ending in 10 days');
select pg_temp.as_user(3);
select pg_temp.ok(public.crm_pjalerts('{}') = '[]'::jsonb, 'read-only accounts get no warranty reminder');
reset role; update public.projects set final_paid_on = public.crm_today() where arza_no = :'b'; select pg_temp.as_user(2);
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_pjalerts('{}')) x where x ->> 'arza_no' = :'b'), 'final payment recorded: the reminder stops');

-- ---------- QS Performance ----------
select public.crm_perf('{}') as pf \gset
select pg_temp.ok(jsonb_path_exists(:'pf', format('$.payments[*] ? (@.arza_no == "%s" && @.amount == 8500)', :'a')::jsonpath) and jsonb_path_exists(:'pf', format('$.payments[*] ? (@.arza_no == "%s" && @.amount == 4200)', :'t')::jsonpath), 'money received on valuations and claims');
select pg_temp.ok(jsonb_path_exists(:'pf', format('$.costs[*] ? (@.arza_no == "%s" && @.actual == 12000)', :'a')::jsonpath), 'cost of the live projects with a budget');
reset role; delete from public.projects where arza_no in (:'a', :'b', :'t'); delete from public.tenders where arza_no in (:'a', :'b', :'t');
