-- v5.28.0 FM claim workbook -> claim lines (crm_fmclaimbook), one past claim at a time (crm_fmhist only), roles. Synthetic data only.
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
create or replace function pg_temp.it(no text, lab text) returns bigint language sql as $$ select id from public.fm_items i where arza_no = no and public.crm_fmitem_label(i) = lab $$;
create or replace function pg_temp.bk(no text, n text, per text, bills jsonb, lines jsonb) returns jsonb language sql as
$$ select public.crm_fmclaimbook(jsonb_build_object('arza_no', no, 'claim_no', n, 'period', per, 'bills', bills, 'lines', lines, 'file', 'Claim No. ' || n || '.xlsx')) $$;
create or replace function pg_temp.l(i bigint, per text, o jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('item_id', i, 'period', per) || o $$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Workbook sample', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/WB/1',
  'commencement_date', '2025-01-01', 'completion_due', '2029-12-31'))) ->> 'arza_no' as wb \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'wb', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'wb', 'rows', '[
  {"bill":"A1","ref":"A1/1 A","letter":"A","description":"Manager","unit":"Mth","rate":"100","qty":"60"},
  {"bill":"C1","ref":"C1/1 A","letter":"A","description":"Toilets","unit":"Mth","rate":"80","qty":"60"},
  {"bill":"C1","ref":"C1/1 B","letter":"B","description":"Supplies","unit":"Mth","rate":"25","qty":"60"},
  {"bill":"C1","ref":"C1/1 C","letter":"C","description":"Annex toilets","unit":"Mth","rate":"40","qty":"60"},
  {"bill":"C2","ref":"C2/1 A","letter":"A","description":"Grass","unit":"Mth","rate":"30","qty":"60"}]'::jsonb, 'bills', '{"A1":"General","C1":"Cleaning","C2":"Grass"}'::jsonb));
select pg_temp.it(:'wb', 'A1/1 A') as a, pg_temp.it(:'wb', 'C1/1 A') as t, pg_temp.it(:'wb', 'C1/1 B') as s, pg_temp.it(:'wb', 'C1/1 C') as x, pg_temp.it(:'wb', 'C2/1 A') as g \gset

-- ---------- a claim that is not in the CRM yet ----------
select pg_temp.bk(:'wb', '7', '2025-07', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-07', '{"amt":"76.5"}'), pg_temp.l(:s, '2025-07'), pg_temp.l(:x, '2025-07', '{"vacant":true}'))) as r \gset
select :'r'::jsonb ->> 'id' as k7 \gset
select pg_temp.ok((:'r'::jsonb ->> 'is_new')::boolean and :'r'::jsonb ->> 'status' = 'Draft' and (:'r'::jsonb #>> '{tot,gross}')::numeric = 101.50 and (:'r'::jsonb #>> '{tot,work_rate}')::numeric = 145 and (:'r'::jsonb #>> '{tot,deduction}')::numeric = 43.50, 'started as a draft: work rate 145.00, deduction 43.50, gross 101.50');
select pg_temp.ok(:'r'::jsonb -> 'bills' = '["C1"]' and :'r'::jsonb -> 'periods' = '["2025-07"]', 'only the bill and month of the file');
select pg_temp.ok((select note is null and amt = 76.5 and inc and not vacant from public.fm_claim_lines where claim_id = :'k7'::bigint and item_id = :t) and (select vacant and inc from public.fm_claim_lines where claim_id = :'k7'::bigint and item_id = :x), 'typed amount and full deduction kept on the lines');
select pg_temp.ok((select count(*) = 1 and max(amount) = 101.50 and max(note) ~ 'Claim No\. 7\.xlsx: bills C1' from public.fm_claim_events where claim_id = :'k7'::bigint and step = 'Lines from the workbook'), 'the history of the claim says where the lines come from');

-- ---------- again on the draft: the bills of the file are replaced, the others stay ----------
select public.crm_fmclaimsave(jsonb_build_object('id', :'k7', 'add_month', '2025-07', 'bills', '["A1"]'::jsonb));
select pg_temp.bk(:'wb', '7', '2025-07', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-07'), pg_temp.l(:s, '2025-07'))) as r \gset
select pg_temp.ok(not (:'r'::jsonb ->> 'is_new')::boolean and (:'r'::jsonb ->> 'gross_before')::numeric = 201.50 and (:'r'::jsonb #>> '{tot,gross}')::numeric = 205, 'A1 stays (100.00), C1 is replaced (105.00); the gross before is given back');
select pg_temp.ok((select not inc and not vacant from public.fm_claim_lines where claim_id = :'k7'::bigint and item_id = :x), 'an item the new file does not claim is left out');
-- several months of a bill
select pg_temp.bk(:'wb', '8', '2025-09', '["C2"]', jsonb_build_array(pg_temp.l(:g, '2025-06'), pg_temp.l(:g, '2025-07'), pg_temp.l(:g, '2025-09', '{"amt":"12"}'))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,gross}')::numeric = 72 and :'r'::jsonb -> 'periods' = '["2025-06", "2025-07", "2025-09"]', 'three months of one bill on one claim: 30 + 30 + 12');

-- ---------- quantity items (unit Lot): the full rate is the work rate, the part not done is a deduction, as on the submitted Summary Bills ----------
select pg_temp.ok(array[public.crm_fmqrate(240, 0.3333, 80, false), public.crm_fmqrate(50, null, null, true), public.crm_fmqrate(300, 1, null, false), public.crm_fmqrate(300, null, null, false), public.crm_fmqrate(45, 3, null, false), public.crm_fmqrate(80, null, 30, false)]
  = array[240, 50, 300, 0, 135, 80]::numeric[], 'work rate of a quantity item: part done, not done, done, not due, three, typed (same as test/t_fmbook.js)');
insert into public.fm_items (arza_no, seq, bill, page, letter, ref, description, unit, rate, qty, amount, basis) values (:'wb', 90, 'C4', 'C4/1', 'A', 'C4/1 A', 'Boards', 'Lot', 90, 20, 1800, 'Quantity'), (:'wb', 91, 'C4', 'C4/1', 'B', 'C4/1 B', 'House boards', 'Lot', 55, 20, 1100, 'Quantity'), (:'wb', 92, 'C4', 'C4/1', 'C', 'C4/1 C', 'Units', 'Lot', 210, 60, 12600, 'Quantity');
select pg_temp.bk(:'wb', '6', '2025-06', '["C4"]', jsonb_build_array(pg_temp.l(pg_temp.it(:'wb', 'C4/1 A'), '2025-06', '{"qty":"1"}'), pg_temp.l(pg_temp.it(:'wb', 'C4/1 B'), '2025-06', '{"vacant":true}'), pg_temp.l(pg_temp.it(:'wb', 'C4/1 C'), '2025-06', '{"qty":"0.3333","amt":"70"}'))) as r \gset
select pg_temp.ok(:'r'::jsonb #> '{tot,bills,0}' @> '{"work_rate":355,"deduction":195,"gross":160}', 'quarterly boards: work rate 355.00, deduction 195.00, gross 160.00');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'wb', 'claim_no', '10', 'period', '2025-10', 'bills', '["C4"]'::jsonb)) -> 'tot' as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'work_rate')::numeric = 0, 'the next claim does not carry a quarterly item over as vacant');

-- ---------- what is refused, and nothing is left half done ----------
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-08', '{"amt":"81"}'))), 'more than the monthly rate', 'an amount above the rate');
select pg_temp.ok(not exists (select 1 from public.fm_claims where arza_no = :'wb' and claim_no = 9), 'refused: no claim is left behind');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["C1"]', jsonb_build_array(pg_temp.l(:a, '2025-08'))), 'not in the bills picked', 'an item of another bill');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["Z9"]', jsonb_build_array(pg_temp.l(:a, '2025-08'))), 'not in the FM BQ', 'an unknown bill');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '[]', jsonb_build_array(pg_temp.l(:a, '2025-08'))), 'Pick at least one bill', 'no bill');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["C1"]', '[]'), 'No item amounts', 'no line');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2099-08', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2099-08'))), 'has not started', 'a month in the future');
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '7', '2025-08', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-08'))), 'is for Jul 2025, not Aug 2025', 'the month of the claim is another one');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k7', 'to', 'Submitted', 'date', '2025-08-05', 'note', 'sample', 'check_note', 'sample'));
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '7', '2025-07', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-07'))), 'put it back to draft', 'a claim that went out is not changed');
select pg_temp.ok((public.crm_fmclaim_tot(:'k7'::bigint) ->> 'gross')::numeric = 205, 'its amounts are as they were');

-- ---------- a past claim kept as a total: item amounts of one claim only ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'wb', 'claim_no', '1', 'period', '2025-01', 'history', '{"gross":"180","status":"Submitted","bills":"A1, C1"}'::jsonb));
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'wb', 'claim_no', '2', 'period', '2025-02', 'history', '{"gross":"100","status":"Submitted","bills":"A1"}'::jsonb));
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '1', '2025-01', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-01'))), 'recorded as totals only', 'a past claim gets no lines');
select public.crm_fmhist(jsonb_build_object('arza_no', :'wb', 'cells', jsonb_build_array(jsonb_build_array(1, :a, '2025-01', 100), jsonb_build_array(1, :t, '2025-01', 70), jsonb_build_array(2, :a, '2025-02', 100))));
select public.crm_fmhist(jsonb_build_object('arza_no', :'wb', 'only', true, 'cells', jsonb_build_array(jsonb_build_array(1, :a, '2025-01', 100), jsonb_build_array(1, :t, '2025-01', 80))));
select pg_temp.ok((select sum(h.amt) filter (where k.claim_no = 1) = 180 and sum(h.amt) filter (where k.claim_no = 2) = 100 from public.fm_hist_lines h join public.fm_claims k on k.id = h.claim_id where k.arza_no = :'wb'), 'one claim workbook replaces its own claim only');
select pg_temp.ok((select sum(h_gross) = 280 from public.fm_claims where arza_no = :'wb' and history), 'the recorded totals do not change');

-- ---------- roles ----------
select pg_temp.as_user(4);
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-08'))), 'cannot|only|Not allowed', 'pm cannot load a claim');
select pg_temp.as_user(3);
select pg_temp.err(format('select pg_temp.bk(%L,%L,%L,%L,%L)', :'wb', '9', '2025-08', '["C1"]', jsonb_build_array(pg_temp.l(:t, '2025-08'))), 'cannot|only|Not allowed', 'viewer cannot load a claim');
