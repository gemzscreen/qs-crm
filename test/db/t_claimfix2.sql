-- v5.54.2: the errors a second outside review found in the FM claims, the claim workbook and the OCCM pricing, each with the case that showed it. Synthetic amounts only; everything is rolled back at the end.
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
create or replace function pg_temp.as_user(n int) returns void language sql as $$ select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || n, false) $$;
create or replace function pg_temp.i(p_ref text) returns bigint language sql as $$ select id from public.fm_items where ref = p_ref $$;
create or replace function pg_temp.cl(p_id text, p_ref text, p_month text) returns numeric language sql as
$$ select (public.crm_fmline(i, l)).claim from public.fm_claim_lines l join public.fm_items i on i.id = l.item_id where l.claim_id = p_id::bigint and i.ref = p_ref and l.period = (p_month || '-01')::date $$;
create or replace function pg_temp.save(p_id text, p_ref text, p_month text, x jsonb) returns text language sql as
$$ select format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', p_id, 'lines', jsonb_build_array(x || jsonb_build_object('item_id', pg_temp.i(p_ref), 'label', p_ref, 'period', p_month)))) $$;
create or replace function pg_temp.does(q text) returns boolean language plpgsql as $$ begin execute q; return true; end $$;
create or replace function pg_temp.f(p_id text, p_code text) returns jsonb language sql as
$$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.crm_fmcheckcalc(p_id::bigint) -> 'findings') x where x ->> 'code' = p_code $$;
create or replace function pg_temp.hist(p_no text) returns text language sql as
$$ select string_agg(k.claim_no || ' ' || z.bill || ' ' || z.a, ', ' order by k.claim_no, z.bill) from public.fm_claims k join lateral (select i.bill, sum(h.amt) a from public.fm_hist_lines h join public.fm_items i on i.id = h.item_id where h.claim_id = k.id group by 1) z on true where k.arza_no = p_no $$;
select pg_temp.as_user(2);
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
delete from public.fm_visits where arza_no = :'tc'; delete from public.fm_claims where arza_no = :'tc'; delete from public.fm_items where arza_no = :'tc'; delete from public.claims where arza_no = :'tc' and source = 'fm';
update public.fm_terms set months = 60, lad_from = 'month', lad_pct = 15 where arza_no = :'tc';
insert into public.fm_items (arza_no, seq, bill, ref, description, unit, basis, rate, qty, amount, inst, inst_prev_n, inst_prev_amt, bldg_no, bldg) values
  (:'tc', 1, 'A1', 'FY-I', 'Bond in instalments', 'LS', 'Instalment', 0, 1, 12000, 200, 58, 11600, null, null), (:'tc', 2, 'C1', 'FY-M', 'Toilets', 'Mth', 'Monthly', 1000, 60, 60000, null, 0, 0, null, null),
  (:'tc', 3, 'C2', 'FY-G', 'Grass', 'Mth', 'Monthly', 500, 60, 30000, null, 0, 0, null, null), (:'tc', 4, 'C5', 'FY-Q', 'Service', 'Nos', 'Quantity', 500, 20, 10000, null, 0, 0, null, null),
  (:'tc', 5, 'C7', 'FY-X', 'Repairs', 'Mth', 'Monthly', 500, 60, 30000, null, 0, 0, '42', 'Block X'), (:'tc', 6, 'C7', 'FY-Y', 'Repairs', 'Mth', 'Monthly', 1000, 60, 60000, null, 0, 0, '43', 'Block Y');

-- ---------- 7: one workbook on a past claim: only the bills ticked are replaced ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '60', 'period', '2025-11', 'history', '{"gross":"1500","certified":"1500","certified_on":"2025-12-20","submitted_on":"2025-12-10","status":"Certified"}'::jsonb)) ->> 'id' as h \gset
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '61', 'period', '2025-12', 'history', '{"gross":"1500","status":"Returned","submitted_on":"2026-01-10"}'::jsonb)) ->> 'id' as h2 \gset
select public.crm_fmhist(jsonb_build_object('arza_no', :'tc', 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-M'), '2025-11', 1000), jsonb_build_array(60, pg_temp.i('FY-G'), '2025-11', 500), jsonb_build_array(61, pg_temp.i('FY-M'), '2025-12', 900), jsonb_build_array(61, pg_temp.i('FY-G'), '2025-12', 400))));
select public.crm_fmhist(jsonb_build_object('arza_no', :'tc', 'only', true, 'bills', '["C1"]'::jsonb, 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-M'), '2025-11', 950))));
select pg_temp.ok(pg_temp.hist(:'tc') = '60 C1 950.00, 60 C2 500.00, 61 C1 900.00, 61 C2 400.00', '7: C1 of Claim 60 loaded again: C2 and Claim 61 stay');
select public.crm_fmhist(jsonb_build_object('arza_no', :'tc', 'only', true, 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-M'), '2025-11', 1000))));
select pg_temp.ok(pg_temp.hist(:'tc') = '60 C1 1000.00, 60 C2 500.00, 61 C1 900.00, 61 C2 400.00', '7: a page opened before the update sends no bills: the other bills stay too');
select public.crm_fmhist(jsonb_build_object('arza_no', :'tc', 'only', true, 'bills', '["C1","C2"]'::jsonb, 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-M'), '2025-11', 1000))));
select pg_temp.ok(pg_temp.hist(:'tc') = '60 C1 1000.00, 61 C1 900.00, 61 C2 400.00', '7: a bill sent with every item deducted in full has nothing claimed any more');
select pg_temp.err(format('select public.crm_fmhist(%L)', jsonb_build_object('arza_no', :'tc', 'only', true, 'bills', '["C2"]'::jsonb, 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-M'), '2025-11', 1)))), 'not in the bills picked', '7: an amount of a bill that is not sent is refused');
select public.crm_fmhist(jsonb_build_object('arza_no', :'tc', 'cells', jsonb_build_array(jsonb_build_array(60, pg_temp.i('FY-G'), '2025-11', 500))));
select pg_temp.ok(pg_temp.hist(:'tc') = '60 C2 500.00' and (select sum(h_gross) = 3000 from public.fm_claims where arza_no = :'tc'), '7: the 5-year workbook still replaces everything; the totals of the claims never change');
delete from public.fm_hist_lines where claim_id in (:'h'::bigint, :'h2'::bigint);

-- ---------- 10: the workbook check of a claim that went out is not replaced or cleared ----------
update public.fm_claims set book_check = '{"file":"sent.xlsx","at":"2025-12-10","by":"Q","gross":1500,"findings":[]}' where id = :'h'::bigint;
select pg_temp.err(format('select public.crm_fmcheckbook(%L)', jsonb_build_object('id', :'h', 'file', 'late.xlsx', 'findings', '[]'::jsonb)), 'Claim No. 60 is certified', '10: a check is not replaced on a certified claim');
select pg_temp.err(format('select public.crm_fmcheckbook(%L)', jsonb_build_object('id', :'h', 'clear', true)), 'Claim No. 60 is certified', '10: nor cleared');
select pg_temp.ok((select book_check ->> 'file' = 'sent.xlsx' from public.fm_claims where id = :'h'::bigint), '10: the one from before it went out is still there');
select public.crm_fmcheckbook(jsonb_build_object('id', :'h2', 'file', 'again.xlsx', 'findings', '[]'::jsonb));
select pg_temp.ok((select book_check ->> 'file' = 'again.xlsx' from public.fm_claims where id = :'h2'::bigint), '10: a returned claim is checked again as before');

-- ---------- 4: parts of an instalment: 58 before, then a part, the rest of it and the last one ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '70', 'period', '2026-01')) ->> 'id' as k \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'add_month', '2026-02', 'bills', '["A1"]'::jsonb)); select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'add_month', '2026-03', 'bills', '["A1"]'::jsonb));
select pg_temp.does(pg_temp.save(:'k', 'FY-I', '2026-01', '{"qty":"0.25","amt":"50"}'));
select pg_temp.ok(pg_temp.cl(:'k', 'FY-I', '2026-01') = 50 and pg_temp.cl(:'k', 'FY-I', '2026-02') = 200, '4: 0.25 of an instalment = 50.00, and the next month is not taken for the last one (it was 350.00)');
select pg_temp.ok((select (x ->> 'cur_qty')::numeric = 2.25 from jsonb_array_elements(public.crm_fmatt(jsonb_build_object('id', :'k')) -> 'items') x where x ->> 'label' = 'FY-I'), '4: AttachmentA shows 0.25 + 1 + 1 instalments');
select pg_temp.does(pg_temp.save(:'k', 'FY-I', '2026-01', '{"qty":"0.3333","amt":"66.67"}')); select pg_temp.does(pg_temp.save(:'k', 'FY-I', '2026-02', '{"qty":"0.3333","amt":"66.67"}'));
update public.fm_items set inst_prev_n = 59, inst_prev_amt = 11800 where ref = 'FY-I';
select pg_temp.does(pg_temp.save(:'k', 'FY-I', '2026-03', '{"qty":"0.3333"}'));
select pg_temp.ok(pg_temp.cl(:'k', 'FY-I', '2026-03') = 66.66, '4: three thirds make a whole one: the last third takes the balance, 12,000.00 in all');
delete from public.fm_claim_lines where claim_id = :'k'::bigint and period > '2026-01-01';

-- ---------- done with required left blank ----------
select pg_temp.err(pg_temp.save(:'k', 'FY-M', '2026-01', '{"act":"3"}'), 'FY-M: done is 3, but required is blank', 'done without required is refused (it claimed 100 %)');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FY-M', '2026-01', '{"act":"3","req":"4"}')) and pg_temp.cl(:'k', 'FY-M', '2026-01') = 750, 'both given: 3 of 4');
select pg_temp.err(pg_temp.save(:'k', 'FY-M', '2026-01', '{"req":""}'), 'required is blank', 'required cleared while done stays is refused too');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FY-M', '2026-01', '{"req":"","act":""}')) and pg_temp.cl(:'k', 'FY-M', '2026-01') = 1000, 'both cleared = a full month');
update public.fm_claim_lines set act = 3, req = null where claim_id = :'k'::bigint and item_id = pg_temp.i('FY-M');
select pg_temp.ok(pg_temp.does(pg_temp.save(:'k', 'FY-M', '2026-01', '{"note":"seen"}')) and pg_temp.does(pg_temp.save(:'k', 'FY-M', '2026-01', '{"req":"4"}')) and pg_temp.cl(:'k', 'FY-M', '2026-01') = 750, 'a line saved that way before can be opened, noted and corrected');
select pg_temp.does(pg_temp.save(:'k', 'FY-M', '2026-01', '{"req":"","act":""}'));

-- ---------- 9: the same work request twice on one claim ----------
select public.crm_fmladimport(jsonb_build_object('id', :'k', 'rows', '[{"wr_no":"WR-1","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"},{"wr_no":"wr-1 ","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"},{"wr_no":"WR-2","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"}]'::jsonb)) -> 'tot' ->> 'lad' as lad \gset
select pg_temp.ok(jsonb_array_length(z) = 1 and z -> 0 ->> 'sev' = 'error' and (z -> 0 ->> 'amount')::numeric = :'lad'::numeric / 3 and z -> 0 ->> 'what' ~ 'WR-1 \(2 times\)', '9: named as an error, with the LAD that is deducted too much') from pg_temp.f(:'k', 'ladtwice') z;
update public.fm_lads set item_id = case when wr_no = 'WR-1' then pg_temp.i('FY-X') else pg_temp.i('FY-Y') end, waived = false where claim_id = :'k'::bigint;
select pg_temp.ok(z -> 0 ->> 'sev' = 'warn' and z -> 0 ->> 'what' ~ 'different BQ items', '9: on two buildings it is something to check, no error') from pg_temp.f(:'k', 'ladtwice') z;
select public.crm_fmladimport(jsonb_build_object('id', :'k', 'rows', '[{"wr_no":"WR-1","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"},{"wr_no":"WR-1","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"},{"wr_no":"WR-1","submitted_on":"2025-12-01","completed_on":"2026-01-10","ccm_rate":"1000"}]'::jsonb));
select pg_temp.ok((select array_agg(i.ref order by d.id) = array['FY-X', 'FY-Y', null] from public.fm_lads d left join public.fm_items i on i.id = d.item_id where d.claim_id = :'k'::bigint), '9: imported again, each row keeps its own building; a new row starts without one');
update public.fm_lads set waived = true where claim_id = :'k'::bigint and id <> (select min(id) from public.fm_lads where claim_id = :'k'::bigint);
select pg_temp.ok(pg_temp.f(:'k', 'ladtwice') = '[]', '9: nothing to say when the others are waived');
-- 1: an LAD of a building that is not in the claim: the database gives its bill and building, which the Summary Bill needs
update public.fm_claim_lines set inc = false where claim_id = :'k'::bigint and item_id = pg_temp.i('FY-X');
select pg_temp.ok((select x ->> 'item_bill' = 'C7' and x ->> 'item_bldg' = 'Block X' from jsonb_array_elements(public.crm_fmclaim(jsonb_build_object('id', :'k')) -> 'lads') x where (x ->> 'amount')::numeric > 0), '1: bill and building come with the LAD');

-- ---------- 8: a quantity item with a typed amount only, against a visit record of 0 ----------
select public.crm_fmvisitsave(jsonb_build_object('arza_no', :'tc', 'kind', 'Attendance', 'on_date', '2026-01-10', 'items', jsonb_build_array(jsonb_build_object('item_id', pg_temp.i('FY-Q'), 'done', 0, 'req', 1))));
select pg_temp.does(pg_temp.save(:'k', 'FY-Q', '2026-01', '{"inc":true,"amt":"500"}'));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'visitless')) = 1, '8: 500.00 typed with no quantity is 1 service, and none is on record');
select pg_temp.does(pg_temp.save(:'k', 'FY-Q', '2026-01', '{"amt":"","qty":"1"}'));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'visitless')) = 1, '8: the same as quantity 1');
select pg_temp.does(pg_temp.save(:'k', 'FY-Q', '2026-01', '{"amt":"","qty":""}'));
select pg_temp.ok(pg_temp.f(:'k', 'visitless') = '[]', '8: nothing claimed, nothing said');

-- ---------- 6: a workbook with a bill ticked that has no rows ----------
select public.crm_fmclaimbook(jsonb_build_object('arza_no', :'tc', 'claim_no', '70', 'period', '2026-01', 'file', 'x.xlsx', 'bills', '["C1","C2"]'::jsonb, 'lines', jsonb_build_array(jsonb_build_object('item_id', pg_temp.i('FY-M'), 'period', '2026-01', 'label', 'FY-M', 'amt', '800')))) as r \gset
select pg_temp.ok(:'r'::jsonb -> 'skipped' = '["C2"]' and pg_temp.cl(:'k', 'FY-M', '2026-01') = 800 and pg_temp.cl(:'k', 'FY-G', '2026-01') = 500, '6: C1 is loaded, C2 keeps its line of 500.00 and is named');
select pg_temp.ok((select note ~ 'bills C1 \(nothing to load for C2\)' from public.fm_claim_events where claim_id = :'k'::bigint and step = 'Lines from the workbook'), '6: the history of the claim says so');

-- ---------- 5: the OCCM register follows the pricing, and leaves alone what was typed by hand ----------
create or replace function pg_temp.reg(p_id text) returns text language sql as $$ select concat_ws(' / ', coalesce(total::text, '-'), coalesce(daywork::text, '-'), coalesce(net_cost::text, '-')) from public.occm where id = p_id::bigint $$;
create or replace function pg_temp.hd(p_id text) returns text language sql as $$ select concat_ws(' / ', deduct_pct, building, scope, priced) from public.occm where id = p_id::bigint $$;
create or replace function pg_temp.pr(p_id text, p_lines jsonb, p_head jsonb default '{}') returns text language sql as $$ select format('select public.crm_occmprice(%L)', jsonb_build_object('id', p_id, 'lines', p_lines, 'header', p_head)) $$;
\set plain '[{"description":"tile","basis":"SOR","qty":"10","rate":"100"}]'
\set full '[{"description":"tile","basis":"SOR","qty":"10","rate":"100","cost":"50"},{"description":"labour","basis":"Daywork","qty":"2","rate":"100","cost":"40"}]'
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-T900","scope":"test scope","total":"900","net_cost":"777"}'::jsonb)) ->> 'id' as o \gset
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', '[]', '{"deduct_pct":"15","building":"Block Z","scope":"new scope"}')) and pg_temp.reg(:'o') = '900.00 / - / 777.00' and pg_temp.hd(:'o') = '15.000 / Block Z / new scope / f', '5: the header is saved with no items yet; the typed total and net cost stay');
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', :'plain')) and pg_temp.reg(:'o') = '1000.00 / - / 777.00', '5: priced without costs: the net cost typed by hand stays');
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', '[]')) and pg_temp.reg(:'o') = '- / - / 777.00', '5: items deleted: the total goes, the net cost typed by hand stays');
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', :'full', '{"gen_cost":"30"}')) and pg_temp.reg(:'o') = '1000.00 / 200.00 / 610.00', '5: priced with costs: 500 + 80 + 30 general');
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', :'plain')) and pg_temp.reg(:'o') = '1000.00 / - / -', '5: every cost cleared: the net cost of the pricing is taken off (it stayed at 610.00)');
select pg_temp.does(pg_temp.pr(:'o', :'full')); select public.crm_occmsave(jsonb_build_object('id', :'o', 'fields', '{"net_cost":"600"}'::jsonb));
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', :'plain')) and pg_temp.reg(:'o') = '1000.00 / - / 600.00', '5: a net cost typed over the priced one stays');
select pg_temp.does(pg_temp.pr(:'o', :'full'));
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', '[]')) and pg_temp.reg(:'o') = '- / - / -' and pg_temp.hd(:'o') ~ '/ f$', '5: all items deleted: total, daywork and net cost of the pricing are taken off');
select pg_temp.err(pg_temp.pr(:'o', '[{"no":"1.1","description":"labour","basis":"Daywork","rate":"100","calc":[{"result":"-2"}]}]'), 'Line 1 \(1.1\): the quantity comes to -2.00', '5: a negative quantity is refused');
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', '[{"description":"paint","basis":"SOR","rate":"10","calc":[{"l":"5","h":"3"},{"label":"window","nos":"-1","l":"2","h":"1"}]}]')) and pg_temp.reg(:'o') = '130.00 / - / -', '5: an opening taken off in Qty Calc is fine: 15 - 2 = 13');
-- approved: locked for the QS; the work order follows what an admin changes
select pg_temp.does(pg_temp.pr(:'o', :'full', '{"deduct_pct":"21"}'));
select public.crm_occmstatus(jsonb_build_object('id', :'o', 'to', 'Submitted')); select public.crm_occmstatus(jsonb_build_object('id', :'o', 'to', 'Approved', 'client_occm_no', 'OCCM No. T900'));
create or replace function pg_temp.wo(p_id text) returns numeric language sql as $$ select v.approved_value from public.wo_values v join public.occm o on o.wo_id = v.wo_id where o.id = p_id::bigint $$;
select pg_temp.ok(pg_temp.wo(:'o') = 990, '5: work order = 1,000 less 21 % + daywork 200');
select pg_temp.err(pg_temp.pr(:'o', '[]'), 'locked', '5: approved: the QS cannot empty the pricing');
select pg_temp.err(pg_temp.pr(:'o', :'plain', '{"deduct_pct":"10"}'), 'locked', '5: nor change it');
select pg_temp.ok(pg_temp.reg(:'o') = '1000.00 / 200.00 / 580.00' and pg_temp.wo(:'o') = 990, '5: nothing moved');
select pg_temp.as_user(1);
select pg_temp.ok(pg_temp.does(pg_temp.pr(:'o', :'plain')) and pg_temp.reg(:'o') = '1000.00 / - / -' and pg_temp.wo(:'o') = 790, '5: an admin takes the daywork off: the work order follows, 790.00');
rollback;
select set_config('request.uid', '', false);
