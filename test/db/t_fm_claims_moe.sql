-- v4.6.4 / v4.6.5 FM claims measured as MOE does (Claims 11/12/19): attendance % rounded to 2 d.p. for C1 only, required 0 = nothing done,
-- vacant items keep their work rate with a full deduction, part-month by days, claims per bill set and per month (extra months, double-claim check),
-- A1 lump sums as monthly instalments (first one typed, the last one takes the balance), LADs tied to BQ items, AttachmentA previous / this claim / to date.
-- Runs last, on the term contract from t_term.sql (users 1 admin, 2 qs, 4 pm). Synthetic rates only (the hand checks are in the comments).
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
create or replace function pg_temp.ln(r jsonb, lab text, per text default null) returns jsonb language sql as
$$ select x from jsonb_array_elements(r -> 'lines') x where x ->> 'label' = lab and (per is null or x ->> 'period' = per) limit 1 $$;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
-- start clean: the earlier FM claim tests used this contract's BQ
delete from public.fm_claim_lines where claim_id in (select id from public.fm_claims where arza_no = :'tc');
delete from public.fm_claims where arza_no = :'tc';

select pg_temp.as_user(2);
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'tc', 'rows', '[
  {"bill":"A1","ref":"A1/1 A","letter":"A","description":"Facility manager","unit":"Mth","rate":"2000","qty":"60"},
  {"bill":"A1","ref":"A1/1 C","letter":"C","description":"Set-up help desk","unit":"LS","amount":"2000"},
  {"bill":"A1","ref":"A1/4 A","letter":"A","description":"Performance bond","unit":"LS","amount":"48000"},
  {"bill":"C1","page":"C1/3","bldg_no":"1","bldg":"HQ","letter":"A","description":"Toilets","unit":"Mth","rate":"600","qty":"60"},
  {"bill":"C1","page":"C1/9","bldg_no":"7","bldg":"Store","letter":"A","description":"Toilets","unit":"Mth","rate":"100","qty":"60"},
  {"bill":"C7","page":"C7/27","bldg_no":"2.4.5","bldg":"Block D 4th floor","letter":"A","description":"Concrete work","unit":"Mth","rate":"50","qty":"60"},
  {"bill":"C7","page":"C7/27","bldg_no":"2.4.5","bldg":"Block D 4th floor","letter":"B","description":"Brickwork","unit":"Mth","rate":"30","qty":"60"},
  {"bill":"C7","page":"C7/28","bldg_no":"2.4.6","bldg":"Block D 5th floor","letter":"J","description":"Plumbing","unit":"Mth","rate":"35","qty":"60"},
  {"bill":"C5","page":"C5/1","letter":"B","description":"Chiller service","unit":"Nos","rate":"200","qty":"10"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'items')::int = 9, 'BQ re-imported for the MOE-style checks: 9 items');
select id::text as i_fm from public.fm_items where arza_no = :'tc' and seq = 1 \gset
select id::text as i_hd from public.fm_items where arza_no = :'tc' and seq = 2 \gset
select id::text as i_pb from public.fm_items where arza_no = :'tc' and seq = 3 \gset
select id::text as i_hq from public.fm_items where arza_no = :'tc' and seq = 4 \gset
select id::text as i_st from public.fm_items where arza_no = :'tc' and seq = 5 \gset
select id::text as i_da from public.fm_items where arza_no = :'tc' and seq = 6 \gset
select id::text as i_db from public.fm_items where arza_no = :'tc' and seq = 7 \gset
select id::text as i_dj from public.fm_items where arza_no = :'tc' and seq = 8 \gset

-- ---------- set-up: contract months, rounded bills, instalments ----------
select public.crm_fmclaims(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{terms,months}')::int = 60 and (:'r'::jsonb #>> '{terms,round_bills}') = 'C1', 'defaults: 60 contract months, attendance % rounded for C1');
select pg_temp.err(format('select public.crm_fmsetup(%L)', jsonb_build_object('arza_no', :'tc', 'terms', '{"months":"abc"}'::jsonb)), 'Contract months must be a whole number', 'contract months checked');
select pg_temp.err(format('select public.crm_fmsetup(%L)', jsonb_build_object('arza_no', :'tc', 'items', jsonb_build_object(:'i_hd', '{"basis":"Weekly"}'::jsonb))), 'Basis must be', 'basis checked');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'items', jsonb_build_object(:'i_hd', '{"basis":"Instalment"}'::jsonb, :'i_pb', '{"basis":"Instalment","inst":"580.74"}'::jsonb))) as r \gset
select pg_temp.ok((select basis from public.fm_items where id = :'i_pb') = 'Instalment' and (select inst from public.fm_items where id = :'i_pb') = 580.74,
  'A1 lump sums set as monthly instalments (bond: B$580.74 a month)');

-- ---------- Claim 1: March, bills C1 and C7 only ----------
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '1', 'period', '2026-03', 'bills', '["C9"]'::jsonb)), 'Bill C9 is not in the FM BQ', 'bills checked');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '1', 'period', '2026-03', 'bills', '["C1","c7"]'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k1 \gset
select pg_temp.ok((select count(*) from public.fm_claim_lines where claim_id = :'k1') = 5 and (:'r'::jsonb -> 'bills') = '["C1", "C7"]'::jsonb
  and (:'r'::jsonb -> 'periods') = '["2026-03"]'::jsonb, 'Claim 1 covers C1 and C7 only (5 lines), March');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k1', 'lines', jsonb_build_array(
  jsonb_build_object('item_id', :'i_hq', 'req', '3468', 'act', '2435'),
  jsonb_build_object('item_id', :'i_st', 'req', '0', 'act', '0'),
  jsonb_build_object('item_id', :'i_da', 'req', '31', 'act', '24'),
  jsonb_build_object('item_id', :'i_db', 'req', '31', 'act', '24'),
  jsonb_build_object('item_id', :'i_dj', 'vacant', true, 'note', 'Under renovation')))) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k1')) as r \gset
-- C1: 2435 / 3468 = 70.21% -> 600 x 0.7021 = 421.26 (unrounded % would give 421.28)
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'C1 1 A') ->> 'claim')::numeric = 421.26 and (pg_temp.ln(:'r'::jsonb, 'C1 1 A') ->> 'deduction')::numeric = 178.74,
  'C1 attendance: % rounded to 2 d.p. as MOE (600 x 70.21% = 421.26, deduction 178.74)');
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'C1 7 A') ->> 'work_rate')::numeric = 100 and (pg_temp.ln(:'r'::jsonb, 'C1 7 A') ->> 'claim')::numeric = 0,
  'required 0 visits = nothing claimed, B$100 deducted (not 100%)');
-- C7 part month, not rounded: 50 x 24/31 = 38.71, 30 x 24/31 = 23.23
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'C7 2.4.5 A') ->> 'claim')::numeric = 38.71 and (pg_temp.ln(:'r'::jsonb, 'C7 2.4.5 B') ->> 'claim')::numeric = 23.23,
  'C7 by days under FM: 50 x 24/31 = 38.71, 30 x 24/31 = 23.23');
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'C7 2.4.6 J') ->> 'work_rate')::numeric = 35 and (pg_temp.ln(:'r'::jsonb, 'C7 2.4.6 J') ->> 'deduction')::numeric = 35,
  'vacant floor keeps its work rate B$35 and is deducted in full');
-- totals: work rate 600+100+50+30+35 = 815; gross 421.26 + 38.71 + 23.23 = 483.20
select pg_temp.ok((:'r'::jsonb #>> '{tot,work_rate}')::numeric = 815 and (:'r'::jsonb #>> '{tot,gross}')::numeric = 483.20 and (:'r'::jsonb #>> '{tot,deduction}')::numeric = 331.80,
  'Claim 1 totals: work rate 815, deduction 331.80, gross 483.20 (hand check)');

-- ---------- Claim 2: same month, C1 again -> starts left out; double claims refused ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '2', 'period', '2026-03', 'bills', '["C1"]'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k2 \gset
select pg_temp.ok(not (select bool_or(inc) from public.fm_claim_lines where claim_id = :'k2'), 'Claim 2 (March, C1): items already on Claim 1 for March start left out');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k2', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_hq', 'inc', true)))) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k2')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'dups') = 1 and (:'r'::jsonb #>> '{dups,0,claim_no}')::int = 1, 'double claim shown: C1 1 A for March is on Claim No. 1');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k2', 'to', 'Submitted')), 'already in another claim', 'a double claim cannot be submitted');
-- an earlier month of C7 on the same claim (Claim 19 style), then the double is taken out
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k2', 'add_month', '2099-01')), 'has not started', 'no future month');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k2', 'add_month', '2026-02', 'bills', '["C7"]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb -> 'periods') = '["2026-02", "2026-03"]'::jsonb and (select count(*) from public.fm_claim_lines where claim_id = :'k2' and period = '2026-02-01') = 3,
  'February of C7 added to Claim 2 (3 lines)');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k2', 'add_month', '2026-02', 'bills', '["C7"]'::jsonb)), 'Nothing added', 'a month is added once');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k2', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_hq', 'inc', false),
  jsonb_build_object('item_id', :'i_da', 'period', '2026-02', 'req', '28', 'act', '14')))) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k2')) as r \gset
-- Feb C7: A 50 x 14/28 = 25, B 30, J vacant copied from March? no - Feb comes before March, so J starts as in the BQ: 35
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'dups') = 0 and (pg_temp.ln(:'r'::jsonb, 'C7 2.4.5 A', '2026-02') ->> 'claim')::numeric = 25
  and (:'r'::jsonb #>> '{tot,gross}')::numeric = 90, 'Claim 2: no double; Feb C7 = 25 + 30 + 35 = B$90');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k2', 'drop_month', '2026-03')), 'claim month itself', 'the claim month stays');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k2', 'to', 'Submitted')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted', 'Claim 2 submitted once the double is out');

-- ---------- Claim 3: April, A1 - staff absence not rounded, instalments ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '3', 'period', '2026-04', 'bills', '["A1"]'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k3 \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k3', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_fm', 'req', '26', 'act', '24'),
  jsonb_build_object('item_id', :'i_pb', 'amt', '13735.80', 'note', 'first instalment')))) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k3')) as r \gset
-- 2000 x 24/26 = 1846.15 (A1 not rounded); help desk 2000/60 = 33.33; bond typed 13 735.80
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'A1/1 A') ->> 'claim')::numeric = 1846.15 and (pg_temp.ln(:'r'::jsonb, 'A1/1 C') ->> 'claim')::numeric = 33.33
  and (pg_temp.ln(:'r'::jsonb, 'A1/4 A') ->> 'claim')::numeric = 13735.80, 'A1: absence 2 000 x 24/26 = 1 846.15; help desk 2 000 / 60 = 33.33; bond first instalment as typed');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k3', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'i_fm', 'amt', '2500')))), 'more than the monthly rate', 'typed amount of a monthly item not above its rate');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '4', 'period', '2026-05', 'bills', '["A1"]'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k4 \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k4')) as r \gset
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'A1/4 A') ->> 'claim')::numeric = 580.74, 'bond: next month B$580.74');
-- last instalment takes the balance: 58 claimed before the app (1 933.14) + April = 59 -> May is the 60th: 2 000 - 1 933.14 - 33.33 = 33.53
select public.crm_fmsetup(jsonb_build_object('arza_no', :'tc', 'items', jsonb_build_object(:'i_hd', '{"inst_prev_n":"58","inst_prev_amt":"1933.14"}'::jsonb))) as r \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k4')) as r \gset
select pg_temp.ok((pg_temp.ln(:'r'::jsonb, 'A1/1 C') ->> 'claim')::numeric = 33.53, 'help desk: the 60th instalment takes the balance (33.53)');

-- ---------- LADs tied to BQ items; AttachmentA ----------
select public.crm_fmladimport(jsonb_build_object('id', :'k1', 'rows', '[{"wr_no":"WR-1","submitted_on":"2026-02-26","completed_on":"2026-03-26","ccm_rate":"35"}]'::jsonb)) as r \gset
select :'r'::jsonb #>> '{lads,0,id}' as l1 \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,lad}')::numeric = 0.19, 'LAD: 35 x 15% / 28 = 0.19 x 1 day');
select public.crm_fmladset(jsonb_build_object('id', :'k1', 'lads', jsonb_build_array(jsonb_build_object('lad_id', :'l1', 'item_id', :'i_dj')))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{lads,0,item_bldg_no}') = '2.4.6' and (:'r'::jsonb #>> '{tot,lad}')::numeric = 0.19, 'WR tied to C7 2.4.6 J (LAD per building), LAD unchanged');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_fmladset(%L)', jsonb_build_object('id', :'k1', 'lads', '[]'::jsonb)), 'only QS and admin|cannot', 'pm cannot tie WRs');
select public.crm_fmatt(jsonb_build_object('id', :'k2')) as r \gset
select pg_temp.ok((select (x ->> 'prev_amt')::numeric from jsonb_array_elements(:'r'::jsonb -> 'items') x where x ->> 'label' = 'C7 2.4.5 A') = 0
  and :'r'::jsonb #>> '{drafts,0,claim_no}' = '1' and jsonb_array_length(:'r'::jsonb -> 'drafts') = 1, 'AttachmentA: Claim 1 is still a draft, so it is not in the previous amounts, and it is named');
select pg_temp.as_user(2);
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k1', 'to', 'Submitted', 'note', 'test', 'check_note', 'test')) as r \gset
select pg_temp.as_user(4);
select public.crm_fmatt(jsonb_build_object('id', :'k2')) as r \gset
select pg_temp.ok((select (x ->> 'cur_amt')::numeric from jsonb_array_elements(:'r'::jsonb -> 'items') x where x ->> 'label' = 'C7 2.4.5 A') = 25
  and (select (x ->> 'prev_amt')::numeric from jsonb_array_elements(:'r'::jsonb -> 'items') x where x ->> 'label' = 'C7 2.4.5 A') = 38.71
  and (select (x ->> 'prev_qty')::numeric from jsonb_array_elements(:'r'::jsonb -> 'items') x where x ->> 'label' = 'C7 2.4.5 A') = 0.7742,
  'AttachmentA (pm may read): C7 2.4.5 A previous 38.71 (0.7742 month), this claim 25');
select pg_temp.as_user(2);
select set_config('request.uid', '', false);
