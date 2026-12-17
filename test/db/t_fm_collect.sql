-- v5.6.0 FM Claims & collections (management page): benchmark, claimed / LADs / certified / paid for the contract year and to date,
-- where the money sits (one bucket per unpaid claim), ageing from first submission, held-up list with reason / next action / owner,
-- alert days per contract (set-up, bell), next action override, cycle times, who may read / change.
-- Runs after t_fm_claim_track.sql on the same term contract (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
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
create or replace function pg_temp.stage(r jsonb, k text) returns jsonb language sql as $$ select x from jsonb_array_elements(r -> 'stages') x where x ->> 'key' = k $$;
create or replace function pg_temp.held(r jsonb, n int) returns jsonb language sql as $$ select x from jsonb_array_elements(r -> 'held') x where (x ->> 'claim_no')::int = n $$;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
select (public.crm_today() - 100)::text as d100, (public.crm_today() - 70)::text as d70, (public.crm_today() - 45)::text as d45, (public.crm_today() - 20)::text as d20,
  (public.crm_today() - 10)::text as d10, public.crm_today()::text as d0, to_char(public.crm_today() - 120, 'YYYY-MM') as m4, to_char(public.crm_today() - 90, 'YYYY-MM') as m3 \gset

select pg_temp.as_user(2);
select public.crm_fmcollect(jsonb_build_object('arza_no', :'tc')) as b \gset
select pg_temp.ok((:'b'::jsonb #>> '{can,write}')::boolean and (:'b'::jsonb ->> 'monthly_benchmark')::numeric = round(((:'b'::jsonb ->> 'contract_sum')::numeric - (:'b'::jsonb ->> 'pc_sums')::numeric) / 60, 2)
  and (:'b'::jsonb #>> '{td,benchmark}')::numeric = (:'b'::jsonb ->> 'monthly_benchmark')::numeric * (:'b'::jsonb ->> 'months_done')::int
  and (:'b'::jsonb #>> '{cy,benchmark}')::numeric = (:'b'::jsonb ->> 'monthly_benchmark')::numeric * (:'b'::jsonb #>> '{year,months_done}')::int
  and (:'b'::jsonb #>> '{year,months_done}')::int between 1 and 12 and jsonb_array_length(:'b'::jsonb -> 'stages') = 5 and jsonb_array_length(:'b'::jsonb -> 'ageing') = 4,
  'qs: page opens; benchmark = (contract less B1) / 60 x months, to date and this contract year');
select pg_temp.ok((:'b'::jsonb ->> 'outstanding')::numeric = (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(:'b'::jsonb -> 'ageing') x)
  and (:'b'::jsonb #>> '{td,claimed}')::numeric = (select coalesce(sum((public.crm_fmclaim_tot(id) ->> 'gross')::numeric), 0) from public.fm_claims where arza_no = :'tc' and status <> 'Draft'),
  'outstanding = sum of the ageing buckets; claimed = gross of every claim sent');

-- ---------- a paid claim, a certified one not invoiced, one invoiced and part paid ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '61', 'period', :'m4', 'history', jsonb_build_object(
  'gross', '1,000.00', 'lad', '50', 'certified', '950', 'submitted_on', :'d100', 'certified_on', :'d70', 'cert_ref', 'CERT 61'))) as r \gset
select :'r'::jsonb ->> 'id' as k61, :'r'::jsonb ->> 'claim_id' as c61 \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c61', 'action', 'tafis', 'date', :'d70')) as x \gset
select net as n61 from public.claims where id = :'c61'::bigint \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c61', 'action', 'pay', 'amount', :'n61', 'date', :'d45', 'ref', 'EFT 61')) as x \gset
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '62', 'period', :'m3', 'history', jsonb_build_object(
  'gross', '2,000.00', 'certified', '2000', 'submitted_on', :'d70', 'certified_on', :'d20', 'bills', 'C1, C7'))) as r \gset
select :'r'::jsonb ->> 'id' as k62 \gset
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '63', 'period', :'m3', 'history', jsonb_build_object(
  'gross', '3,000.00', 'certified', '3000', 'submitted_on', :'d100', 'certified_on', :'d70'))) as r \gset
select :'r'::jsonb ->> 'id' as k63, :'r'::jsonb ->> 'claim_id' as c63 \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c63', 'action', 'tafis', 'date', :'d70')) as x \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c63', 'action', 'pay', 'amount', '1000', 'date', :'d10', 'ref', 'EFT 63')) as x \gset
select net as n63 from public.claims where id = :'c63'::bigint \gset

select public.crm_fmcollect(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(pg_temp.held(:'r'::jsonb, 61) is null and (:'r'::jsonb ->> 'paid_n')::int = (:'b'::jsonb ->> 'paid_n')::int + 1
  and (:'r'::jsonb #>> '{td,paid}')::numeric = (:'b'::jsonb #>> '{td,paid}')::numeric + :'n61'::numeric + 1000,
  'paid claim 61 leaves the held-up list; paid to date + claim 61 net + B$1,000 part payment on 63');
select pg_temp.ok((:'r'::jsonb #>> '{td,certified}')::numeric = (:'b'::jsonb #>> '{td,certified}')::numeric + 5950
  and (:'r'::jsonb #>> '{td,lads}')::numeric = (:'b'::jsonb #>> '{td,lads}')::numeric + 50
  and (:'r'::jsonb #>> '{td,claimed}')::numeric = (:'b'::jsonb #>> '{td,claimed}')::numeric + 6000, 'to date: claimed + 6,000 gross, LADs + 50, certified + 5,950');
select pg_temp.ok((pg_temp.stage(:'r'::jsonb, 'cert') ->> 'n')::int = (pg_temp.stage(:'b'::jsonb, 'cert') ->> 'n')::int + 1
  and (pg_temp.stage(:'r'::jsonb, 'cert') ->> 'amount')::numeric = (pg_temp.stage(:'b'::jsonb, 'cert') ->> 'amount')::numeric + 2000
  and pg_temp.held(:'r'::jsonb, 62) ->> 'stage' = 'Certified, not invoiced' and (pg_temp.held(:'r'::jsonb, 62) ->> 'days')::int = 20
  and (pg_temp.held(:'r'::jsonb, 62) ->> 'late')::boolean and pg_temp.held(:'r'::jsonb, 62) ->> 'next' = 'Upload the net invoice to TAFIS'
  and pg_temp.held(:'r'::jsonb, 62) ->> 'owner' = 'ARZA QS' and pg_temp.held(:'r'::jsonb, 62) ->> 'bills' = 'C1, C7',
  'claim 62 certified 20 days ago, not uploaded: certified-not-invoiced B$2,000, late (14 days), next action upload, owner ARZA QS');
select pg_temp.ok((pg_temp.stage(:'r'::jsonb, 'inv') ->> 'amount')::numeric = (pg_temp.stage(:'b'::jsonb, 'inv') ->> 'amount')::numeric + :'n63'::numeric - 1000
  and pg_temp.held(:'r'::jsonb, 63) ->> 'stage' = 'Part paid' and (pg_temp.held(:'r'::jsonb, 63) ->> 'days')::int = 70 and (pg_temp.held(:'r'::jsonb, 63) ->> 'late')::boolean
  and pg_temp.held(:'r'::jsonb, 63) ->> 'reason' like 'Waiting for payment (B$ 1,000.00 paid)' and pg_temp.held(:'r'::jsonb, 63) ->> 'owner' = 'MOE finance'
  and (pg_temp.held(:'r'::jsonb, 63) ->> 'age')::int = 100,
  'claim 63 in TAFIS 70 days, part paid: invoiced-unpaid = net less paid, late (60 days), owner MOE finance, 100 days since submission');
select pg_temp.ok((:'r'::jsonb -> 'ageing' -> 3 ->> 'amount')::numeric = (:'b'::jsonb -> 'ageing' -> 3 ->> 'amount')::numeric + :'n63'::numeric - 1000
  and (:'r'::jsonb -> 'ageing' -> 2 ->> 'amount')::numeric = (:'b'::jsonb -> 'ageing' -> 2 ->> 'amount')::numeric + 2000
  and (:'r'::jsonb ->> 'outstanding')::numeric = (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'ageing') x),
  'ageing from first submission: 63 over 90 days, 62 at 70 days in 61-90; outstanding = ageing total');
select pg_temp.ok((:'r'::jsonb #>> '{cycle,to_cert_n}')::int >= 3 and (:'r'::jsonb #>> '{cycle,to_pay_n}')::int >= 1 and (:'r'::jsonb #>> '{cycle,to_pay_days}') is not null,
  'cycle times: submission to certificate and certificate to payment counted');
select pg_temp.ok((select bool_and((x ->> 'late')::boolean) from (select x, row_number() over () i from jsonb_array_elements(:'r'::jsonb -> 'held') x) q where i <= 2), 'late claims listed first');

-- ---------- next action and owner set by the QS ----------
select public.crm_fmclaimnext(jsonb_build_object('id', :'k62', 'next_action', 'Invoice sent to finance for TAFIS upload on Monday', 'action_by', 'ARZA Finance')) as r \gset
select pg_temp.ok(pg_temp.held(:'r'::jsonb, 62) ->> 'next' = 'Invoice sent to finance for TAFIS upload on Monday' and pg_temp.held(:'r'::jsonb, 62) ->> 'owner' = 'ARZA Finance'
  and (pg_temp.held(:'r'::jsonb, 62) ->> 'next_set')::boolean, 'next action and owner set by the QS show on the page');
select public.crm_fmclaimnext(jsonb_build_object('id', :'k62', 'next_action', '', 'action_by', ' ')) as r \gset
select pg_temp.ok(pg_temp.held(:'r'::jsonb, 62) ->> 'next' = 'Upload the net invoice to TAFIS' and not (pg_temp.held(:'r'::jsonb, 62) ->> 'next_set')::boolean, 'blank = back to the default for the stage');
select pg_temp.err(format('select public.crm_fmclaimnext(%L)', jsonb_build_object('id', :'k62', 'next_action', repeat('x', 301))), 'up to 300', 'next action length checked');
select pg_temp.err('select public.crm_fmclaimnext(''{"id":"999999"}'')', 'not found', 'unknown claim refused');

-- ---------- alert days ----------
select pg_temp.err(format('select public.crm_fmsetup(%L)', jsonb_build_object('arza_no', :'tc', 'terms', jsonb_build_object('alert_invoice', '0'))), 'whole number from 1', 'alert days checked');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'terms', jsonb_build_object('lad_pct', '15', 'alert_invoice', '30', 'alert_pay', '90'))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{terms,alert_invoice}')::int = 30 and (:'r'::jsonb #>> '{terms,alert_pay}')::int = 90 and (:'r'::jsonb #>> '{terms,alert_returned}')::int = 14, 'set-up saves the alert days (blank keeps the old value)');
select public.crm_fmcollect(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(not (pg_temp.held(:'r'::jsonb, 62) ->> 'late')::boolean and not (pg_temp.held(:'r'::jsonb, 63) ->> 'late')::boolean and (:'r'::jsonb #>> '{alerts,invoice}')::int = 30,
  'with 30 / 90 alert days claims 62 and 63 are no longer late');
select public.crm_fmalerts() as r \gset
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(:'r'::jsonb) x where x ->> 'arza_no' = :'tc' and ((x ->> 'cl_invoice')::int > 0 or (x ->> 'd_invoice')::int <> 30)), 'bell: certified-not-invoiced counts with the contract''s days (none at 30)');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'terms', jsonb_build_object('lad_pct', '15', 'alert_invoice', '14', 'alert_pay', '60'))) as r \gset
select public.crm_fmalerts() as r \gset
select pg_temp.ok((select (x ->> 'cl_invoice')::int = 1 from jsonb_array_elements(:'r'::jsonb) x where x ->> 'arza_no' = :'tc'), 'bell: claim 62 certified 20 days ago, not invoiced (14 days)');

-- ---------- who may read / change ----------
select pg_temp.as_user(3);
select public.crm_fmcollect(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{can,write}')::boolean and jsonb_array_length(:'r'::jsonb -> 'held') >= 2, 'Management (viewer) reads the page, cannot change it');
select pg_temp.err(format('select public.crm_fmclaimnext(%L)', jsonb_build_object('id', :'k62', 'next_action', 'x')), 'read-only|not allowed|cannot', 'Management cannot set the next action');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmcollect(%L)', jsonb_build_object('arza_no', :'tc')), 'not allowed|cannot|no access', 'site cannot see the collections page');
select pg_temp.as_user(2);
