-- v5.7.0 FM cycle review (claims Phase 3): per contract year of first submission - days to certificate / payment (average, median),
-- returns, days with JPPE and with ARZA from the dated history, open claims; who may read.
-- Runs after t_fm_collect.sql on the same term contract (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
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
create or replace function pg_temp.cl(r jsonb, n int) returns jsonb language sql as $$ select x from jsonb_array_elements(r -> 'claims') x where (x ->> 'claim_no')::int = n $$;
create or replace function pg_temp.yr(r jsonb, n int) returns jsonb language sql as $$ select x from jsonb_array_elements(r -> 'years') x where (x ->> 'year')::int = n $$;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
select (public.crm_today() - 40)::text as d40, (public.crm_today() - 30)::text as d30, (public.crm_today() - 20)::text as d20, (public.crm_today() - 10)::text as d10,
  to_char(public.crm_today() - 60, 'YYYY-MM') as m2 \gset

select pg_temp.as_user(2);
select public.crm_fmcycle(jsonb_build_object('arza_no', :'tc')) as b \gset
select pg_temp.ok(jsonb_array_length(:'b'::jsonb -> 'years') >= 1 and (select sum((x ->> 'n')::int) from jsonb_array_elements(:'b'::jsonb -> 'years') x) = jsonb_array_length(:'b'::jsonb -> 'claims')
  and (select count(*) from public.fm_claims where arza_no = :'tc' and coalesce(first_sub_on, submitted_on) is not null) = jsonb_array_length(:'b'::jsonb -> 'claims'),
  'qs: every claim sent is counted once, in the contract year of its first submission');
select pg_temp.ok((pg_temp.cl(:'b'::jsonb, 61) ->> 'to_cert')::int = 30 and (pg_temp.cl(:'b'::jsonb, 61) ->> 'cert_paid')::int = 25 and (pg_temp.cl(:'b'::jsonb, 61) ->> 'to_paid')::int = 55
  and pg_temp.cl(:'b'::jsonb, 61) ->> 'status' = 'Paid' and pg_temp.cl(:'b'::jsonb, 62) ->> 'to_paid' is null and (pg_temp.cl(:'b'::jsonb, 62) ->> 'to_cert')::int = 50,
  'claim 61: 30 days to certificate, 25 to payment, 55 in all; claim 62 certified after 50 days, not paid');

-- ---------- a claim with its dated history: sent d40, returned d30, resubmitted d20, certified d10 ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '71', 'period', :'m2', 'history', jsonb_build_object(
  'gross', '1,500.00', 'status', 'Submitted', 'submitted_on', :'d40', 'first_sub_on', :'d40', 'bills', 'C2'))) as r \gset
select :'r'::jsonb ->> 'id' as k71 \gset
set role postgres;
insert into public.fm_claim_events (claim_id, on_date, step, rev) values (:'k71'::bigint, :'d40'::date, 'Submitted', 0);
select pg_temp.as_user(2);
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k71', 'to', 'Returned', 'date', :'d30', 'note', 'OIC sign-off missing')) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k71', 'to', 'Submitted', 'date', :'d20', 'note', 'Sign-off attached')) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k71', 'to', 'Certified', 'date', :'d10', 'amount', '1500')) as r \gset
select public.crm_fmcycle(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok((pg_temp.cl(:'r'::jsonb, 71) ->> 'to_cert')::int = 30 and (pg_temp.cl(:'r'::jsonb, 71) ->> 'd_jppe')::int = 20 and (pg_temp.cl(:'r'::jsonb, 71) ->> 'd_arza')::int = 10
  and (pg_temp.cl(:'r'::jsonb, 71) ->> 'returns')::int = 1 and pg_temp.cl(:'r'::jsonb, 71) ->> 'bills' = 'C2' and pg_temp.cl(:'r'::jsonb, 71) ->> 'age' is null,
  'claim 71: 30 days to certificate = 20 with JPPE + 10 with ARZA, 1 return');
select (pg_temp.cl(:'r'::jsonb, 71) ->> 'year')::int as y71 \gset
select pg_temp.ok((pg_temp.yr(:'r'::jsonb, :y71) ->> 'n')::int = (pg_temp.yr(:'b'::jsonb, :y71) ->> 'n')::int + 1
  and (pg_temp.yr(:'r'::jsonb, :y71) ->> 'n_cert')::int = (pg_temp.yr(:'b'::jsonb, :y71) ->> 'n_cert')::int + 1
  and (pg_temp.yr(:'r'::jsonb, :y71) ->> 'returns')::int = (pg_temp.yr(:'b'::jsonb, :y71) ->> 'returns')::int + 1
  and (pg_temp.yr(:'r'::jsonb, :y71) ->> 'cert_max')::int >= 30,
  'contract year of claim 71: one more claim, one more certified, one more return');
select pg_temp.ok((select (x ->> 'cert_avg')::numeric = (select round(avg((y ->> 'to_cert')::int)) from jsonb_array_elements(:'r'::jsonb -> 'claims') y where (y ->> 'year')::int = :y71 and y ->> 'to_cert' is not null)
  and (x ->> 'n_open')::int = (select count(*) from jsonb_array_elements(:'r'::jsonb -> 'claims') y where (y ->> 'year')::int = :y71 and y ->> 'age' is not null)
  from jsonb_array_elements(:'r'::jsonb -> 'years') x where (x ->> 'year')::int = :y71), 'year average = average of its claims; open claims counted with their age');

-- ---------- who may read ----------
select pg_temp.as_user(3);
select public.crm_fmcycle(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'claims') > 0, 'Management (viewer) reads the cycle review');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmcycle(%L)', jsonb_build_object('arza_no', :'tc')), 'not allowed|cannot|no access', 'site cannot see the cycle review');
select pg_temp.as_user(2);
