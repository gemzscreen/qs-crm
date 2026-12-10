-- v4.6.1 FM claims - FM BQ import (basis from the unit), set-up (LAD %, items in / out), monthly claim lines (required / actual, quantity, lump-sum %),
-- totals per bill (work rate, deduction, gross, LADs, work done), LAD import (days late x round(rate x % / days in month, 2)),
-- steps Draft -> Submitted (gross) -> LADs agreed -> Certified (term-contract claim FM-nn, payments as v4.2) -> back to draft,
-- next claim copies the items in / out, past claims as totals, delete, who may read / change, RLS.
-- Runs after t_fm.sql on the term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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

-- ---------- empty, BQ import ----------
select pg_temp.as_user(2);
select public.crm_fmclaims(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{bq,items}')::int = 0 and (:'r'::jsonb ->> 'next_no')::int = 1 and (:'r'::jsonb #>> '{terms,lad_pct}')::numeric = 15
  and (:'r'::jsonb #>> '{can,write}')::boolean, 'qs: no FM BQ yet, next claim no. 1, LAD 15% by default, may write');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '12', 'period', '2026-03')), 'Import the FM BQ first', 'no claim before the FM BQ');
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'tc', 'rows', '[{"bill":"Bill 1","description":"x"}]'::jsonb)), 'Bill must look like', 'bill code checked');
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'tc', 'rows', '[{"bill":"A1","description":"x","rate":"abc"}]'::jsonb)), 'rate must be a number', 'rate checked');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'tc', 'rows', '[{"bill":"A1","description":"x"}]'::jsonb)), 'only QS and admin|cannot', 'pm cannot import the FM BQ');
select pg_temp.as_user(2);
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'tc', 'rows', '[
  {"bill":"A1","ref":"A1/1 A","page":"A1/1","letter":"A","description":"Site staff","unit":"Mth","rate":"2,000","qty":"60","amount":"120,000"},
  {"bill":"C1","page":"C1/3","bldg_no":"1","bldg":"Block A","letter":"A","description":"Monthly attendance","unit":"Mth","rate":"1000","qty":"60","amount":"60000"},
  {"bill":"C7","page":"C7/2","bldg_no":"2.4.5","bldg":"Block B","letter":"A","description":"Floor cleaning","unit":"Mth","rate":"3000","qty":"60","amount":"180000"},
  {"bill":"C7","page":"C7/2","bldg_no":"2.4.6","bldg":"Block C","letter":"A","description":"Floor cleaning","unit":"Mth","rate":"500","qty":"60","amount":"30000"},
  {"bill":"B1","page":"B1/1","letter":"A","description":"PC sum for corrective works","unit":"LS","amount":"100000"},
  {"bill":"C5","page":"C5/1","letter":"B","description":"Chiller service","unit":"Nos","rate":"200","qty":"10"}]'::jsonb, 'bills', '{"A1":"General","C7":"Corrective maintenance","x":"bad"}'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'items')::int = 6 and (:'r'::jsonb ->> 'total')::numeric = 492000, 'FM BQ imported: 6 items, B$492 000 (amount = rate x qty when blank)');
select public.crm_fmbq(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok((select string_agg(x ->> 'basis', ',' order by (x ->> 'seq')::int) from jsonb_array_elements(:'r'::jsonb) x) = 'Monthly,Monthly,Monthly,Monthly,Lump sum,Quantity'
  and (select x ->> 'label' from jsonb_array_elements(:'r'::jsonb) x where (x ->> 'seq')::int = 3) = 'C7 2.4.5 A'
  and (select x ->> 'label' from jsonb_array_elements(:'r'::jsonb) x where (x ->> 'seq')::int = 1) = 'A1/1 A', 'basis from the unit (Mth / LS / Nos); label = REF (A1/1 A) or bill + building + letter (C7 2.4.5 A)');
select id::text as i_a1 from public.fm_items where arza_no = :'tc' and seq = 1 \gset
select id::text as i_c1 from public.fm_items where arza_no = :'tc' and seq = 2 \gset
select id::text as i_c7 from public.fm_items where arza_no = :'tc' and seq = 3 \gset
select id::text as i_vac from public.fm_items where arza_no = :'tc' and seq = 4 \gset
select id::text as i_c5 from public.fm_items where arza_no = :'tc' and seq = 6 \gset

-- ---------- set-up ----------
select pg_temp.err(format('select public.crm_fmsetup(%L)', jsonb_build_object('arza_no', :'tc', 'terms', '{"lad_pct":"abc"}'::jsonb)), 'LAD % must be a number', 'LAD % checked');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'terms', '{"lad_pct":"15","invoice_to":"Client FM unit","signatory":"QS"}'::jsonb,
  'active', jsonb_build_object(:'i_vac', false))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{terms,invoice_to}') = 'Client FM unit' and (:'r'::jsonb #>> '{bq,monthly}')::numeric = 6000,
  'set-up saved; the vacant building is out: monthly rate B$6 000');
select pg_temp.ok((:'r'::jsonb #>> '{terms,bill_names,C7}') = 'Corrective maintenance' and not (:'r'::jsonb #> '{terms,bill_names}') ? 'x', 'bill titles kept from the BQ import');

-- ---------- claim 12 ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '12', 'period', '2026-03')) as r \gset
select :'r'::jsonb ->> 'id' as k12 \gset
select pg_temp.ok((select count(*) from public.fm_claim_lines where claim_id = :'k12') = 6 and not (select inc from public.fm_claim_lines where claim_id = :'k12' and item_id = :'i_vac')
  and (:'r'::jsonb #>> '{tot,gross}')::numeric = 6000, 'Claim No. 12 started: 6 lines, vacant building left out, monthly items at 100% = B$6 000');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '12', 'period', '2026-04')), 'already recorded', 'claim no. once per contract');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k12', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_c1', 'req', '4', 'act', '5')))),
  'actual is more than required', 'actual cannot exceed required');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k12', 'lines', jsonb_build_array(
  jsonb_build_object('item_id', :'i_a1', 'req', '26', 'act', '24', 'note', '2 absence days'),
  jsonb_build_object('item_id', :'i_c1', 'req', '4', 'act', '3'),
  jsonb_build_object('item_id', :'i_c5', 'qty', '2')))) as r \gset
-- A1 2000 x 24/26 = 1846.15; C1 1000 x 3/4 = 750; C7 3000; C5 200 x 2 = 400
select pg_temp.ok((:'r'::jsonb #>> '{tot,work_rate}')::numeric = 6400 and (:'r'::jsonb #>> '{tot,deduction}')::numeric = 403.85 and (:'r'::jsonb #>> '{tot,gross}')::numeric = 5996.15,
  'claim lines: work rate 6 400, deduction 403.85, gross 5 996.15 (hand check)');
select public.crm_fmclaim(jsonb_build_object('id', :'k12')) as r \gset
select pg_temp.ok((select (x ->> 'claim')::numeric from jsonb_array_elements(:'r'::jsonb -> 'lines') x where x ->> 'item_id' = :'i_a1') = 1846.15
  and (select (x ->> 'deduction')::numeric from jsonb_array_elements(:'r'::jsonb -> 'lines') x where x ->> 'item_id' = :'i_a1') = 153.85
  and (:'r'::jsonb ->> 'days_in_month')::int = 31, 'A1: 2 000 x 24 / 26 = 1 846.15, deduction 153.85; March has 31 days');

-- ---------- LADs ----------
select pg_temp.err(format('select public.crm_fmladimport(%L)', jsonb_build_object('id', :'k12', 'rows', '[{"wr_no":"WR-1","submitted_on":"2026-03-01","days_given":"3","item":"C9 1 A"}]'::jsonb)),
  'BQ item C9 1 A not found', 'LAD row: BQ item must exist');
select pg_temp.err(format('select public.crm_fmladimport(%L)', jsonb_build_object('id', :'k12', 'rows', '[{"wr_no":"WR-1","submitted_on":"2026-03-01","days_given":"3"}]'::jsonb)),
  'CCM rate or the BQ item', 'LAD row: rate or item needed');
select public.crm_fmladimport(jsonb_build_object('id', :'k12', 'rows', '[
  {"wr_no":"WR-2512/0144","submitted_on":"2025-12-15","days_given":"30","completed_on":"2026-03-02","ccm_rate":"100","priority":"P3"},
  {"wr_no":"WR-2601/0302","submitted_on":"2026-01-26","days_given":"3","completed_on":"2026-03-15","item":"c7 2.4.5 a"},
  {"wr_no":"WR-2602/0455","submitted_on":"2026-02-07","priority":"1","ccm_rate":"80"},
  {"wr_no":"WR-2603/0010","submitted_on":"2026-03-01","days_given":"1","completed_on":"2026-03-20","ccm_rate":"500","waived":true}]'::jsonb)) as r \gset
select pg_temp.ok((select (x ->> 'days_late')::int = 47 and (x ->> 'per_day')::numeric = 0.48 and (x ->> 'amount')::numeric = 22.56 and x ->> 'last_day' = public.crm_fd('2026-01-14')
  from jsonb_array_elements(:'r'::jsonb -> 'lads') x where x ->> 'wr_no' = 'WR-2512/0144'), 'LAD as MOE Claim 12: last day 14 Jan (+ 31 days of Dec - 1), 100 x 15% / 31 = 0.48 a day x 47 days = 22.56');
select pg_temp.ok((select (x ->> 'days_late')::int = 18 and (x ->> 'per_day')::numeric = 14.52 and (x ->> 'amount')::numeric = 261.36 and x ->> 'item' = 'C7 2.4.5 A'
  from jsonb_array_elements(:'r'::jsonb -> 'lads') x where x ->> 'wr_no' = 'WR-2601/0302'), 'rate from the BQ item: last day 25 Feb, 3 000 x 15% / 31 = 14.52 x 18 days = 261.36');
select pg_temp.ok((select (x ->> 'days_given')::int = 2 and (x ->> 'days_late')::int = 25 and (x ->> 'amount')::numeric = 0 and (x ->> 'per_day')::numeric = 0.43
  from jsonb_array_elements(:'r'::jsonb -> 'lads') x where x ->> 'wr_no' = 'WR-2602/0455'), 'open WR: last day 6 Mar (28 days of Feb), 25 days late so far, LAD charged when completed');
select pg_temp.ok((select (x ->> 'amount')::numeric = 0 from jsonb_array_elements(:'r'::jsonb -> 'lads') x where x ->> 'wr_no' = 'WR-2603/0010')
  and (:'r'::jsonb #>> '{tot,lad}')::numeric = 283.92 and (:'r'::jsonb #>> '{tot,work_done}')::numeric = 5712.23, 'waived WR: no LAD; LADs 283.92, work done 5 712.23');
select pg_temp.ok((select (b ->> 'gross')::numeric = 3000 and (b ->> 'lad')::numeric = 283.92 and (b ->> 'work_done')::numeric = 2716.08
  from jsonb_array_elements(:'r'::jsonb #> '{tot,bills}') b where b ->> 'bill' = 'C7'), 'bill C7: gross 3 000, LADs 283.92, work done 2 716.08');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'terms', '{"lad_pct":"15","lad_from":"priority","invoice_to":"Client FM unit","signatory":"QS"}'::jsonb)) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k12')) as r \gset
select pg_temp.ok((select (x ->> 'days_late')::int = 48 and (x ->> 'amount')::numeric = 23.04 from jsonb_array_elements(:'r'::jsonb -> 'lads') x where x ->> 'wr_no' = 'WR-2512/0144')
  and (:'r'::jsonb #>> '{tot,lad}')::numeric = 690.96, 'by priority: last day = submitted + days given - 1 (48 days = 23.04; 46 x 14.52 = 667.92)');
select pg_temp.err(format('select public.crm_fmsetup(%L)', jsonb_build_object('arza_no', :'tc', 'terms', '{"lad_from":"week"}'::jsonb)), 'month or the priority', 'LAD start rule checked');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'terms', '{"lad_pct":"15","lad_from":"month","invoice_to":"Client FM unit","signatory":"QS"}'::jsonb)) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k12')) as r \gset

-- ---------- steps ----------
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k12', 'to', 'LADs agreed')), 'after the gross claim is submitted', 'LADs agreed only after submitting');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'Submitted', 'date', '2026-04-05')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted' and :'r'::jsonb ->> 'submitted_on' = public.crm_fd('2026-04-05'), 'gross claim submitted');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k12', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_c5', 'qty', '3')))), 'put it back to draft', 'submitted: lines locked');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'LADs agreed', 'amount', '400', 'date', '2026-04-20')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'LADs agreed' and (:'r'::jsonb ->> 'lad_agreed')::numeric = 400, 'client agreed LADs B$400');
select pg_temp.err(format('select public.crm_fmladimport(%L)', jsonb_build_object('id', :'k12', 'rows', '[]'::jsonb)), 'are agreed', 'LAD list locked once agreed');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k12', 'to', 'Certified', 'amount', '7000')), 'more than the gross', 'certified not above the gross');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'Certified', 'date', '2026-05-02', 'ref', 'CERT 12')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Certified' and (:'r'::jsonb ->> 'certified')::numeric = 5596.15 and :'r'::jsonb #>> '{pay,claim_no}' = 'FM-12'
  and (:'r'::jsonb #>> '{pay,status}') = 'Submitted', 'certified = gross - agreed LADs = 5 596.15; contract claim FM-12 created');
select id::text as c12 from public.claims where arza_no = :'tc' and claim_no = 'FM-12' \gset
select pg_temp.ok((select gross from public.claims where id = :'c12') = 5596.15 and (select source from public.claims where id = :'c12') = 'fm', 'FM-12 carries the certified amount (source fm)');
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"unsubmit"}')$q$, :'c12'), 'comes from FM', 'FM-12 is changed from FM › Claims only');
select public.crm_tcclaim(jsonb_build_object('id', :'c12', 'action', 'pay', 'amount', '1000', 'date', public.crm_today()::text)) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k12')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{pay,paid}')::numeric = 1000 and (:'r'::jsonb #>> '{pay,status}') = 'Part paid', 'payment on FM-12 shows on the FM claim');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k12', 'to', 'Draft')), 'has payments', 'no going back once paid');
select id::text as py from public.payments where claim_id = :'c12' \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c12', 'action', 'unpay', 'payment_id', :'py')) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'Draft')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Draft' and (:'r'::jsonb ->> 'rev')::int = 1 and :'r'::jsonb ->> 'claim_id' is null
  and not exists (select 1 from public.claims where arza_no = :'tc' and claim_no = 'FM-12'), 'back to draft as rev 1; FM-12 removed');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'Submitted')) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k12', 'to', 'Certified', 'amount', '5500')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'certified')::numeric = 5500 and (:'r'::jsonb ->> 'lad_agreed')::numeric = 496.15 and (select gross from public.claims where id = (:'r'::jsonb ->> 'claim_id')::bigint) = 5500,
  'certified straight from submitted: agreed LADs = gross - certified');

-- ---------- next claim, past claims ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '13', 'period', '2026-04')) as r \gset
select :'r'::jsonb ->> 'id' as k13 \gset
select pg_temp.ok(not (select inc from public.fm_claim_lines where claim_id = :'k13' and item_id = :'i_vac') and (:'r'::jsonb #>> '{tot,gross}')::numeric = 6000,
  'Claim No. 13 starts like No. 12: same items in / out, monthly at 100%');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '11', 'period', '2026-02', 'history', '{"deduction":"1"}'::jsonb)), 'gross amount', 'past claim needs the gross');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '11', 'period', '2026-02',
  'history', '{"gross":"43,334.11","deduction":"6727.89","lad":"92.63","certified":"43241.48","certified_on":"2026-03-28","cert_ref":"CERT 11"}'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k11 \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Certified' and (:'r'::jsonb #>> '{tot,work_rate}')::numeric = 50062 and (:'r'::jsonb #>> '{tot,work_done}')::numeric = 43241.48
  and exists (select 1 from public.claims where arza_no = :'tc' and claim_no = 'FM-11' and gross = 43241.48), 'past Claim No. 11 as totals: work rate 50 062, work done 43 241.48, FM-11 on the contract claims');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k11', 'lines', '[]'::jsonb)), 'put it back to draft|totals only', 'past claim has no lines');
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'tc', 'rows', '[{"bill":"A1","description":"x"}]'::jsonb)), 'used by monthly claims', 'FM BQ cannot be replaced once claimed');
select public.crm_fmclaims(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'claims') = 3 and (:'r'::jsonb ->> 'next_no')::int = 14 and (:'r'::jsonb -> 'claims' -> 0 ->> 'claim_no')::int = 13,
  'claims list: 3 claims, newest first, next no. 14');

-- ---------- delete ----------
select pg_temp.err(format('select public.crm_fmclaimdelete(%L)', jsonb_build_object('id', :'k12')), 'Only a draft', 'certified claim cannot be deleted');
select pg_temp.err(format('select public.crm_fmclaimdelete(%L)', jsonb_build_object('id', :'k11')), 'Only a draft', 'qs cannot delete a past claim');
select public.crm_fmclaimdelete(jsonb_build_object('id', :'k13')) as r \gset
select pg_temp.ok(not exists (select 1 from public.fm_claims where id = :'k13'), 'draft Claim No. 13 deleted');
select pg_temp.as_user(1);
select public.crm_fmclaimdelete(jsonb_build_object('id', :'k11')) as r \gset
select pg_temp.ok(not exists (select 1 from public.claims where arza_no = :'tc' and claim_no = 'FM-11'), 'admin deletes the past claim and its FM-11');
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail like 'FM Claim No. 12%Certified%'), 'FM claim steps in the activity log');

-- ---------- who ----------
select pg_temp.as_user(3);
select public.crm_fmclaims(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'claims') = 1 and not (:'r'::jsonb #>> '{can,write}')::boolean, 'Management reads the FM claims, read-only');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k12', 'to', 'Draft')), 'only QS and admin|cannot', 'Management cannot move a claim');
select pg_temp.as_user(4);
select public.crm_fmclaim(jsonb_build_object('id', :'k12')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'lines') = 6, 'pm reads a claim');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '20', 'period', '2026-05')), 'only QS and admin|cannot', 'pm cannot start a claim');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmclaims(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot', 'site cannot open FM claims');
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_claims) = 0 and (select count(*) from public.fm_items) = 0 and (select count(*) from public.fm_lads) = 0, 'RLS site: no FM claim rows');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_claims) = 1 and (select count(*) from public.fm_claim_lines) = 6 and (select count(*) from public.fm_lads) = 4, 'RLS Management: reads claims, lines, LADs');
reset role;
select set_config('request.uid', '', false);
