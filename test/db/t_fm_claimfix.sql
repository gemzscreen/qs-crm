-- v5.54.1: the errors an outside review found in the FM claims, each with the case that showed it. Synthetic amounts only; everything is rolled back at the end.
\set QUIET on
begin;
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
create or replace function pg_temp.cl(p_id text, p_ref text, p_month text) returns numeric language sql as
$$ select (public.crm_fmline(i, l)).claim from public.fm_claim_lines l join public.fm_items i on i.id = l.item_id where l.claim_id = p_id::bigint and i.ref = p_ref and l.period = (p_month || '-01')::date $$;
create or replace function pg_temp.save(p_id text, p_ref text, p_month text, x jsonb) returns text language sql as
$$ select format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', p_id, 'lines', jsonb_build_array(x || jsonb_build_object('item_id', (select id from public.fm_items where ref = p_ref), 'label', p_ref, 'period', p_month)))) $$;
create or replace function pg_temp.does(q text) returns boolean language plpgsql as $$ begin execute q; return true; end $$;
create or replace function pg_temp.att(p_id text, p_ref text) returns jsonb language sql as
$$ select x from jsonb_array_elements(public.crm_fmatt(jsonb_build_object('id', p_id)) -> 'items') x where x ->> 'label' = p_ref $$;
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
delete from public.fm_visits where arza_no = :'tc'; delete from public.fm_claims where arza_no = :'tc'; delete from public.fm_items where arza_no = :'tc'; delete from public.claims where arza_no = :'tc' and source = 'fm';
update public.fm_terms set months = 60, lad_from = 'month', lad_pct = 15 where arza_no = :'tc';
insert into public.fm_items (arza_no, seq, bill, ref, description, unit, basis, rate, qty, amount, inst, inst_prev_n, inst_prev_amt) values
  (:'tc', 1, 'A1', 'FX-I', 'Bond in instalments', 'LS', 'Instalment', 0, 1, 1000, 16.67, 58, 966.86), (:'tc', 2, 'A1', 'FX-L', 'Set-up, lump sum', 'LS', 'Lump sum', 0, 1, 5000, null, 0, 0),
  (:'tc', 3, 'C1', 'FX-M', 'Toilets', 'Mth', 'Monthly', 1000, 60, 60000, null, 0, 0), (:'tc', 4, 'C4', 'FX-Q', 'Boards', 'Lot', 'Quantity', 200, 20, 4000, null, 0, 0);

-- 1: two months of an instalment item on one claim: the last one takes the balance (1,000.00 - 966.86 - 16.67 = 16.47)
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '70', 'period', '2026-01')) ->> 'id' as k \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'add_month', '2026-02', 'bills', '["A1"]'::jsonb));
select pg_temp.ok(pg_temp.cl(:'k', 'FX-I', '2026-01') = 16.67 and pg_temp.cl(:'k', 'FX-I', '2026-02') = 16.47, '1: months 59 and 60 on one claim = 16.67 + 16.47, B$1,000.00 in all');
-- 3: all instalments taken, a balance left, 0 this month
update public.fm_items set inst_prev_n = 60, inst_prev_amt = 900 where ref = 'FX-I';
select pg_temp.ok(pg_temp.cl(:'k', 'FX-I', '2026-01') = 100, '3: the balance of 100.00 is still claimed when an instalment is due');
update public.fm_claim_lines set qty = 0 where claim_id = :'k'::bigint and item_id = (select id from public.fm_items where ref = 'FX-I');
select pg_temp.ok(pg_temp.cl(:'k', 'FX-I', '2026-01') = 0 and pg_temp.cl(:'k', 'FX-I', '2026-02') = 0, '3: 0 instalments this month claims 0.00');
update public.fm_items set inst_prev_n = 10, inst_prev_amt = 166.70 where ref = 'FX-I';
update public.fm_claim_lines set qty = null where claim_id = :'k'::bigint;
update public.fm_claim_lines set inc = false where claim_id = :'k'::bigint and period = '2026-02-01';

-- 5 and 7: what the lines accept
select pg_temp.err(pg_temp.save(:'k', 'FX-L', '2026-01', '{"qty":"1.2"}'), 'FX-L: 120 % is more than the whole lump sum', '5: 120 % of a lump sum refused');
select pg_temp.err(pg_temp.save(:'k', 'FX-L', '2026-01', '{"amt":"5,000.01"}'), 'more than the BQ amount \(B\$5,000.00\)', '5: typed amount above the lump sum refused');
select pg_temp.err(pg_temp.save(:'k', 'FX-I', '2026-01', '{"amt":"1000.01"}'), 'more than the BQ amount', '5: typed amount above an instalment item refused');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FX-L', '2026-01', '{"qty":"1"}')) and pg_temp.cl(:'k', 'FX-L', '2026-01') = 5000, '5: exactly 100 % is accepted');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FX-M', '2026-01', '{"req":"4","act":"3"}')) and pg_temp.cl(:'k', 'FX-M', '2026-01') = 750, '7: 3 of 4 done = 750.00');
select pg_temp.err(pg_temp.save(:'k', 'FX-M', '2026-01', '{"act":"3o"}'), 'act must be a number', '7: text in done refused by the database');
select pg_temp.err(pg_temp.save(:'k', 'FX-L', '2026-01', '{"amt":"B$ 450"}'), 'amount must be in B\$', '7: text in the amount refused by the database');
select pg_temp.err(pg_temp.save(:'k', 'FX-M', '2026-01', '{"act":"5"}'), 'actual is more than required', '5: done 5 against the 4 saved before refused');
select pg_temp.err(pg_temp.save(:'k', 'FX-M', '2026-01', '{"req":"2"}'), 'actual is more than required', '5: required 2 under the 3 done before refused');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FX-M', '2026-01', '{"note":"checked"}')) and pg_temp.cl(:'k', 'FX-M', '2026-01') = 750, '5: a note alone saves as before');
select pg_temp.does(format('select public.crm_fmclaimbook(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '69', 'period', '2025-12', 'bills', '["A1"]'::jsonb, 'file', 'x.xlsx',
  'lines', jsonb_build_array(jsonb_build_object('item_id', (select id from public.fm_items where ref = 'FX-L'), 'label', 'FX-L', 'period', '2025-12', 'amt', '6000')))));
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_fmcheckcalc((select id from public.fm_claims where arza_no = :'tc' and claim_no = 69)) -> 'findings') x where x ->> 'code' = 'over' and x ->> 'sev' = 'error'),
  '5: a workbook above the BQ still loads, and the claim check stops it');
select public.crm_fmclaimdelete(jsonb_build_object('id', (select id from public.fm_claims where arza_no = :'tc' and claim_no = 69)));

-- 4: AttachmentA of the next claim. Previous of FX-M = 750, FX-L = 5,000, FX-I = 166.70 before the CRM + 16.67
select pg_temp.does(pg_temp.save(:'k', 'FX-Q', '2026-01', '{"amt":"100"}'));
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '71', 'period', '2026-03')) ->> 'id' as k2 \gset
select pg_temp.ok((pg_temp.att(:'k2', 'FX-M') ->> 'prev_amt')::numeric = 0 and (pg_temp.att(:'k2', 'FX-L') ->> 'prev_amt')::numeric = 0 and (pg_temp.att(:'k2', 'FX-I') ->> 'prev_amt')::numeric = 166.70, '4: Claim 70 is a draft: not in the previous amounts');
select pg_temp.ok((public.crm_fmatt(jsonb_build_object('id', :'k2')) -> 'drafts') = '[{"claim_no": 70, "gross": 5866.67, "first_sub_on": null}]'::jsonb
  and exists (select 1 from jsonb_array_elements(public.crm_fmcheckcalc(:'k2') -> 'findings') x where x ->> 'code' = 'prevdraft' and x ->> 'what' ~ 'Claim No. 70 is a draft'), '4: the draft left out is named on AttachmentA and by the claim check');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k', 'to', 'Submitted', 'date', '2026-02-05', 'note', 'x', 'check_note', 'x'));
select pg_temp.ok((pg_temp.att(:'k2', 'FX-M') ->> 'prev_amt')::numeric = 750 and (pg_temp.att(:'k2', 'FX-L') ->> 'prev_amt')::numeric = 5000 and (pg_temp.att(:'k2', 'FX-I') ->> 'prev_amt')::numeric = 183.37 and (pg_temp.att(:'k2', 'FX-I') ->> 'prev_qty')::numeric = 11
  and (pg_temp.att(:'k2', 'FX-I') ->> 'pre_amt')::numeric = 166.70, '4: sent: in the previous amounts, with the 10 instalments (166.70) claimed before the CRM');
select pg_temp.ok((pg_temp.att(:'k2', 'FX-Q') ->> 'prev_amt')::numeric = 100 and (pg_temp.att(:'k2', 'FX-Q') ->> 'prev_qty')::numeric = 0.5, '4: 100.00 typed at a rate of 200.00 shows quantity 0.5, not 0');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k', 'to', 'Returned', 'date', '2026-02-10', 'note', 'x'));
select pg_temp.ok((pg_temp.att(:'k2', 'FX-M') ->> 'prev_amt')::numeric = 750 and jsonb_array_length(public.crm_fmatt(jsonb_build_object('id', :'k2')) -> 'drafts') = 0, '4: returned: still in the previous amounts');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k', 'to', 'Draft'));
select pg_temp.ok((pg_temp.att(:'k2', 'FX-M') ->> 'prev_amt')::numeric = 0 and exists (select 1 from jsonb_array_elements(public.crm_fmcheckcalc(:'k2') -> 'findings') x where x ->> 'code' = 'prevdraft' and x ->> 'what' ~ 'sent 05 Feb 2026, then put back to draft'),
  '4: put back to draft after it was sent: left out, and the check says so');
select pg_temp.ok((pg_temp.att(:'k', 'FX-M') ->> 'cur_amt')::numeric = 750, '4: a draft still shows its own amounts as this claim');
insert into public.fm_hist_lines (claim_id, item_id, period, amt) select (public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '50', 'period', '2025-12', 'history', '{"gross":"166.70","status":"Submitted"}'::jsonb)) ->> 'id')::bigint, id, '2025-12-01', 166.70 from public.fm_items where ref = 'FX-I';
select pg_temp.ok((pg_temp.att(:'k2', 'FX-I') ->> 'prev_amt')::numeric = 166.70, '4: past claims loaded item by item: the instalments before the CRM are not counted twice');

-- 2: what a certified claim loses stays written down
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '60', 'period', '2026-01', 'history', '{"gross":"100","certified":"90","certified_on":"2026-02-20","submitted_on":"2026-02-10","cert_ref":"C-1","status":"Certified"}'::jsonb)) ->> 'id' as h \gset
select public.crm_tcclaim(jsonb_build_object('id', (select claim_id from public.fm_claims where id = :'h'::bigint), 'action', 'tafis', 'date', '2026-03-01'));
select public.crm_fmclaimstatus(jsonb_build_object('id', :'h', 'to', 'Returned', 'date', '2026-03-05', 'note', 'Wrong amount')) as r \gset
select pg_temp.ok((select return_reason = 'Wrong amount' and cert_ref is null and claim_id is null and status = 'Returned' from public.fm_claims where id = :'h'::bigint), '2: returned: certificate no. cleared, the reason of the client as given');
select pg_temp.ok((select note ~ '^Wrong amount \| Taken off the claim: certified B\$90.00 on 20 Feb 2026, cert. C-1; payment record FM-60, net B\$[0-9.,]+, uploaded to TAFIS on 01 Mar 2026$' from public.fm_claim_events where claim_id = :'h'::bigint and step = 'Returned'), '2: the history keeps the certificate, the amount and the TAFIS date');
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail ~ 'Claim No. 60.*uploaded to TAFIS on 01 Mar 2026'), '2: and the activity log');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '61', 'period', '2026-01', 'history', '{"gross":"100","certified":"90","certified_on":"2026-02-20","submitted_on":"2026-02-10","status":"Certified"}'::jsonb)) ->> 'id' as h \gset
select public.crm_tcclaim(jsonb_build_object('id', (select claim_id from public.fm_claims where id = :'h'::bigint), 'action', 'tafis', 'date', '2026-03-02'));
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', false);
select public.crm_fmclaimdelete(jsonb_build_object('id', :'h'));
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail ~ 'Claim No. 61 deleted. Taken off: .*uploaded to TAFIS on 02 Mar 2026'), '2: a deleted past claim: the TAFIS date is in the activity log');
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);

-- 9: the work request list imported again
select public.crm_fmladimport(jsonb_build_object('id', :'k', 'rows', '[{"wr_no":"WR-1","submitted_on":"2026-01-01","completed_on":"2026-02-10","ccm_rate":"1000"},{"wr_no":"WR-2","submitted_on":"2026-01-01","ccm_rate":"1000","waived":true},{"wr_no":"WR-3","submitted_on":"2026-01-01","ccm_rate":"1000"}]'::jsonb));
update public.fm_lads set item_id = (select id from public.fm_items where ref = 'FX-M'), note = 'agreed' where claim_id = :'k'::bigint and wr_no in ('WR-1', 'WR-3');
select public.crm_fmladimport(jsonb_build_object('id', :'k', 'rows', '[{"wr_no":"wr-1","submitted_on":"2026-01-01","completed_on":"2026-02-11","ccm_rate":"1000"},{"wr_no":"WR-2","submitted_on":"2026-01-01","ccm_rate":"1000"},{"wr_no":"WR-3","submitted_on":"2026-01-01","ccm_rate":"1000","item":"FX-Q","note":"new"},{"wr_no":"WR-4","submitted_on":"2026-01-02","ccm_rate":"1000"}]'::jsonb)) as r \gset
select pg_temp.ok((select i.ref = 'FX-M' and d.note = 'agreed' and d.completed_on = '2026-02-11' from public.fm_lads d join public.fm_items i on i.id = d.item_id where d.claim_id = :'k'::bigint and d.wr_no = 'wr-1'), '9: imported again: the building and the note stay, the new date is taken');
select pg_temp.ok((select waived from public.fm_lads where claim_id = :'k'::bigint and wr_no = 'WR-2') and (select i.ref = 'FX-Q' and d.note = 'new' from public.fm_lads d join public.fm_items i on i.id = d.item_id where d.claim_id = :'k'::bigint and d.wr_no = 'WR-3'), '9: a waiver stays; an item or a note given by the new list wins');
select pg_temp.ok((:'r'::jsonb ->> 'kept')::int = 2 and (select count(*) = 4 and count(*) filter (where wr_no = 'WR-4' and item_id is null) = 1 from public.fm_lads where claim_id = :'k'::bigint), '9: 2 kept, a new work request starts without a building');

-- 10: LAD by priority with 0 days given
select pg_temp.ok((select z.last_day = '2026-01-10' and z.days_late = 0 and z.amount = 0 from public.crm_fmlad(jsonb_populate_record(null::public.fm_lads, '{"submitted_on":"2026-01-10","days_given":0,"completed_on":"2026-01-10","waived":false}'), '2026-01-01', 15, 1000, 'priority') z), '10: 0 days given, done the same day: no LAD');
select pg_temp.ok((select z.days_late = 1 and z.amount = 4.84 from public.crm_fmlad(jsonb_populate_record(null::public.fm_lads, '{"submitted_on":"2026-01-10","days_given":2,"completed_on":"2026-01-12","waived":false}'), '2026-01-01', 15, 1000, 'priority') z), '10: 2 days given, done on the third: 1 day, 1,000 x 15 % / 31 = 4.84 as before');
rollback;
select set_config('request.uid', '', false);
