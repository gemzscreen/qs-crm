-- v4.6.2 weekly QS FM report - week from any day (Monday to Sunday), OCCM steps and pipeline, FM claim steps, collections and outstanding with age,
-- QS text saved per week, issue / reopen, dashboard FM panels, who may read / change, RLS.
-- Runs after t_fm_claims.sql on the term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
select date_trunc('week', public.crm_today())::date::text as ws \gset

-- ---------- this week's events ----------
select pg_temp.as_user(2);
select (public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0099","building":"Sample block","scope":"Weekly test","total":"1000"}'::jsonb)) ->> 'id') as o9 \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o9', 'to', 'Submitted')) as r \gset
select id::text as c12 from public.claims where arza_no = :'tc' and claim_no = 'FM-12' \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c12', 'action', 'pay', 'amount', '1000', 'date', public.crm_today()::text, 'ref', 'EFT W')) as r \gset

-- ---------- the report ----------
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'week_start' = public.crm_fd(:'ws'::date) and :'r'::jsonb ->> 'week_end' = public.crm_fd(:'ws'::date + 6) and not (:'r'::jsonb #>> '{notes,saved}')::boolean
  and (:'r'::jsonb #>> '{can,write}')::boolean, 'this week by default: Monday to Sunday, nothing written yet, qs may write');
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', (:'ws'::date + 3)::text)) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'week_start' = public.crm_fd(:'ws'::date), 'any day picks its week (Thursday -> Monday)');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'occm_steps') x where x ->> 'ref_no' = 'FM-OCCM-0099' and x ->> 'to' = 'Submitted')
  and exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'occm_new') x where x ->> 'ref_no' = 'FM-OCCM-0099'), 'OCCM added and submitted this week');
select pg_temp.ok((:'r'::jsonb #>> '{occm,submitted}')::int >= 1 and (:'r'::jsonb #>> '{occm,submitted_value}')::numeric >= 790
  and exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'pending') x where x ->> 'ref_no' = 'FM-OCCM-0099' and (x ->> 'days')::int = 0), 'pipeline: submitted, B$790 after 21%, waiting 0 days');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'claim_steps') x where (x ->> 'claim_no')::int = 12 and x ->> 'step' = 'Certified' and (x ->> 'amount')::numeric = 5500)
  and exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'claims') x where (x ->> 'claim_no')::int = 12), 'FM Claim No. 12 certified this week (B$5 500)');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'collected') x where x ->> 'claim_no' = 'FM-12' and (x ->> 'amount')::numeric = 1000)
  and (:'r'::jsonb #>> '{money,collected_week}')::numeric >= 1000 and (:'r'::jsonb #>> '{money,collected_month}')::numeric >= 1000, 'collection B$1 000 on FM-12 this week and month');
select pg_temp.ok((select (x ->> 'owed')::numeric = (select net from public.claims where id = :'c12') - 1000 and (x ->> 'age')::int = 0
  from jsonb_array_elements(:'r'::jsonb #> '{money,owed_claims}') x where x ->> 'claim_no' = 'FM-12')
  and (:'r'::jsonb #>> '{money,owed}')::numeric = (:'r'::jsonb #>> '{money,owed_0_30}')::numeric + (:'r'::jsonb #>> '{money,owed_31_60}')::numeric + (:'r'::jsonb #>> '{money,owed_61_90}')::numeric + (:'r'::jsonb #>> '{money,owed_90}')::numeric,
  'outstanding on FM-12 = net - 1 000, aged 0 days; age buckets add up');
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'log') > 0, 'the contract''s activity log of the week');
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc', 'week', (:'ws'::date - 70)::text)) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'occm_steps') = 0 and not exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'collected') x where x ->> 'ref' = 'EFT W'),
  'an old week has none of this week''s events');
select pg_temp.err(format('select public.crm_fmweek(%L)', jsonb_build_object('arza_no', :'tc', 'week', '10/12/2026')), 'YYYY-MM-DD', 'week date checked');

-- ---------- QS text, issue, reopen ----------
select pg_temp.err(format('select public.crm_fmweeksave(%L)', jsonb_build_object('arza_no', :'tc', 'week', (:'ws'::date + 14)::text, 'activities', 'x')), 'not started', 'no report for a future week');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', (:'ws'::date + 2)::text, 'activities', '  Site walk with the OIC  ', 'issues', '', 'next_week', 'Submit Claim No. 13')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{notes,activities}') = 'Site walk with the OIC' and :'r'::jsonb #>> '{notes,issues}' is null and :'r'::jsonb #>> '{notes,status}' = 'Draft'
  and (select week_start from public.fm_weekly where arza_no = :'tc')::text = :'ws', 'saved on the Monday of the week, trimmed, blank = none');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'action', 'issue', 'activities', 'Site walk with the OIC', 'next_week', 'Submit Claim No. 13')) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{notes,status}' = 'Issued' and :'r'::jsonb #>> '{notes,issued_on}' = public.crm_fd(public.crm_today()), 'issued today');
select pg_temp.err(format('select public.crm_fmweeksave(%L)', jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'activities', 'changed')), 'reopen it', 'issued report locked');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'action', 'reopen')) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{notes,status}' = 'Draft' and (:'r'::jsonb #>> '{notes,activities}') = 'Site walk with the OIC', 'reopened as draft, text kept');
select public.crm_fmweeksave(jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'action', 'issue', 'activities', 'Site walk with the OIC; JPPE inspection', 'next_week', 'Submit Claim No. 13')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'weeks') = 1 and :'r'::jsonb -> 'weeks' -> 0 ->> 'status' = 'Issued', 'weeks list: 1 issued report');
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail like 'Weekly QS FM report % issued'), 'report steps in the activity log');

-- ---------- dashboard ----------
select public.crm_fmdash() as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'contracts')::int >= 1 and (:'r'::jsonb #>> '{occm,submitted}')::int >= 1 and (:'r'::jsonb #>> '{occm,submitted_week}')::int >= 1
  and (:'r'::jsonb ->> 'owed')::numeric >= (select net from public.claims where id = :'c12') - 1000 and (:'r'::jsonb ->> 'collected_month')::numeric >= 1000
  and exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'claims') x where x ->> 'arza_no' = :'tc' and (x ->> 'claim_no')::int = 12 and x ->> 'status' = 'Certified'),
  'dashboard: FM contracts, OCCM pipeline, latest claim, collected and outstanding');
-- ---------- v4.9.0: term contracts are not tendered projects; FM valuation ----------
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_dashboard() -> 'won_projects') x where x ->> 'arza_no' = :'tc')
  and (public.crm_dashboard() #>> '{kpi,won}')::int = (select count(*) from public.tenders t where t.status = 'Won' and not public.crm_is_term(t.arza_no, t.tender_type)),
  'dashboard: the FM term contract is not a won project and not in Won / Win rate');
select public.crm_fmval(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'plan_month')::numeric = round(((select sum(amount) from public.fm_items where arza_no = :'tc' and active)
    - (select coalesce(sum(amount), 0) from public.fm_items where arza_no = :'tc' and active and bill = 'B1')) / (:'r'::jsonb ->> 'months_n')::int, 2),
  'valuation: plan per month = (contract sum - B1 provisional) / contract months');
select pg_temp.ok((select round(sum((x ->> 'work_done')::numeric), 2) from jsonb_array_elements(:'r'::jsonb -> 'months') x)
    = (select round(sum((public.crm_fmclaim_tot(id) ->> 'work_done')::numeric), 2) from public.fm_claims where arza_no = :'tc'),
  'valuation: work done per month adds up to the claims (gross less LADs)');
select pg_temp.ok((select round(sum((x ->> 'certified')::numeric), 2) from jsonb_array_elements(:'r'::jsonb -> 'months') x)
    = (select coalesce(sum(certified), 0) from public.fm_claims where arza_no = :'tc' and status = 'Certified')
  and (select sum((x ->> 'paid')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'months') x) >= 1000,
  'valuation: certified by claim month, payments by month paid');
select pg_temp.ok((:'r'::jsonb #>> '{occm,submitted}')::int >= 1 and jsonb_array_length(:'r'::jsonb -> 'bills') >= 1 and (:'r'::jsonb #>> '{owed,total}')::numeric >= 0,
  'valuation: OCCM pipeline, bills and ageing for the KPI reports');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmval(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot', 'site cannot open the valuation');
select pg_temp.as_user(2);
select pg_temp.as_user(5);
select pg_temp.ok(public.crm_fmdash() is null, 'dashboard: site account (no amounts) gets no FM panels');
select pg_temp.err(format('select public.crm_fmweek(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot', 'site cannot open the weekly report');
select pg_temp.as_user(6);
select pg_temp.ok(public.crm_fmdash() is null, 'dashboard: procurement gets no FM panels');
select pg_temp.as_user(3);
select public.crm_fmweek(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{notes,status}' = 'Issued' and not (:'r'::jsonb #>> '{can,write}')::boolean and public.crm_fmdash() is not null, 'Management reads the report and the panels, read-only');
select pg_temp.err(format('select public.crm_fmweeksave(%L)', jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'action', 'reopen')), 'only QS and admin|cannot', 'Management cannot change the report');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_fmweeksave(%L)', jsonb_build_object('arza_no', :'tc', 'week', :'ws', 'action', 'reopen')), 'only QS and admin|cannot', 'pm cannot change the report');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_weekly) = 0, 'RLS site: no weekly reports');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_weekly) = 1, 'RLS Management: reads the weekly report');
reset role;
select set_config('request.uid', '', false);
