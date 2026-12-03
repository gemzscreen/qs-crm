-- v4.5.1 Cost budget, actual cost & final account: budget from the contract BQ and an OHP %, workbook import, cost lines (typed, imported,
-- duplicates skipped), earned vs actual for the bell, final account statement (remeasurement, VOs, other adjustments, LADs, certified),
-- submit / agree, automatic final payment when agreed and fully paid, RLS (no amounts for Project engineers).
-- Runs after t_val.sql on P04 "Sample RC drain": contract sum 100 000; contract BQ B2.1.A 100 m3 @20, B2.1.B 50 m2 @15, B2.2.A 40 m @300 (14 750);
-- VO-001 approved 1 600; VO-003 a site draft; V01 Part paid (certified 5 300, paid 3 000; B2.1.A 50%, B2.2.A 25%; work 4 000); V02 a draft. Synthetic data only.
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
select arza_no as pj from public.tenders where title = 'Sample RC drain' \gset
create or replace function pg_temp.act() returns numeric language sql as $$ select coalesce(sum(amount), 0) from public.crm_cost_actual(current_setting('t.pj')) $$;
select set_config('t.pj', :'pj', false);

-- ---------- access ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_cost(%L)', jsonb_build_object('arza_no', :'pj')), 'cannot see or change amounts', 'site: no cost tab');
select pg_temp.err(format('select public.crm_fa(%L)', jsonb_build_object('arza_no', :'pj')), 'cannot see or change amounts', 'site: no final account');
select pg_temp.as_user(4);
select public.crm_cost(jsonb_build_object('arza_no', :'pj')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{can,budget}')::boolean and (:'r'::jsonb #>> '{can,lines}')::boolean and jsonb_array_length(:'r'::jsonb -> 'items') = 3,
  'pm: reads the cost of his project, records cost lines, does not set the budget');
select pg_temp.err(format('select public.crm_costbudget(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'ohp', 'ohp_pct', '10')), 'only QS and admin', 'pm cannot set the budget');
select pg_temp.as_user(3);
select pg_temp.ok((public.crm_cost(jsonb_build_object('arza_no', :'pj')) #>> '{can,lines}')::boolean is false, 'Management reads the cost (not on the team)');
select pg_temp.err(format('select public.crm_costline(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'head', 'Plant', 'description', 'Hire', 'amount', '10')), 'Read-only', 'Management cannot add cost lines');

-- ---------- budget ----------
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_costbudget(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'ohp', 'ohp_pct', '150')), '0 to 100', 'OHP % checked');
select public.crm_costbudget(jsonb_build_object('arza_no', :'pj', 'action', 'ohp', 'ohp_pct', '10')) is not null as x \gset
select pg_temp.ok((select sum(amount) from public.cost_budget where arza_no = :'pj') = 13409.09 and (select count(*) from public.cost_budget where arza_no = :'pj' and head = 'Unsplit') = 3
  and (select budget_source from public.project_money where arza_no = :'pj') = 'OHP', 'OHP budget: 2000/1.1 + 750/1.1 + 12000/1.1 = 1818.18 + 681.82 + 10909.09 = 13 409.09');
select pg_temp.err(format('select public.crm_costbudget(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'import', 'lines', '[{"label":"B2.1.A","item_id":"B2.1.A","head":"Wages","amount":1}]'::jsonb)),
  'Unknown cost head', 'unknown head refused');
select pg_temp.err(format('select public.crm_costbudget(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'import', 'lines', '[{"label":"B9.9","item_id":"B9.9.Z","head":"Labour","amount":1}]'::jsonb)),
  'not in the contract BQ', 'unknown item refused');
select public.crm_costbudget(jsonb_build_object('arza_no', :'pj', 'action', 'import', 'file', 'Sample workbook.xlsx', 'markup', '5', 'lines', '[
  {"label":"2.1 A","item_id":"B2.1.A","head":"Labour","code":"L02","description":"General worker","amount":800},
  {"label":"2.1 A","item_id":"B2.1.A","head":"Plant","code":"P05","description":"Excavator","amount":1000},
  {"label":"2.1 B","item_id":"B2.1.B","head":"Material","code":"M01","description":"Concrete","amount":600},
  {"label":"2.2 A","item_id":"B2.2.A","head":"Material","code":"M02","description":"Rebar & concrete","amount":6000},
  {"label":"2.2 A","item_id":"B2.2.A","head":"Labour","code":"L01","description":"Skilled","amount":4500},
  {"label":"1.A","item_id":"","head":"Preliminaries","description":"Site supervision","amount":1000}]'::jsonb)) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'budget') = 6 and (select sum(amount) from public.cost_budget where arza_no = :'pj') = 13900
  and (select budget_file from public.project_money where arza_no = :'pj') = 'Sample workbook.xlsx', 'workbook import replaces the budget: 6 lines, B$13 900');
-- earned = budget x % done of V01 (B2.1.A 50%, B2.2.A 25%); the prelims line (no item) at the overall % = work 4000 / 14750
select pg_temp.ok((public.crm_cost_status(:'pj') ->> 'earned')::numeric = 3796.19 and (public.crm_cost_status(:'pj') ->> 'budget')::numeric = 13900,
  'earned: 1800 x 50% + 600 x 0 + 10500 x 25% + 1000 x 4000/14750 = 900 + 2625 + 271.19 = 3 796.19');

-- ---------- actual cost ----------
select pg_temp.act() as a0 \gset
select pg_temp.ok(:'a0'::numeric > 0 and (select count(distinct src) from public.crm_cost_actual(:'pj')) = 2, 'actual so far: manpower (labour rate) and stock issues (average cost)');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_costline(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(1), 'head', 'Plant', 'description', 'Hire', 'amount', '10')), 'future', 'no future cost date');
select pg_temp.err(format('select public.crm_costline(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'head', 'Plant', 'description', 'Hire', 'amount', '0')), 'Give the amount', 'zero refused');
select pg_temp.err(format('select public.crm_costline(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'head', 'Fuel', 'description', 'Hire', 'amount', '5')), 'cost head', 'head checked');
select public.crm_costline(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-3), 'head', 'Subcontract', 'supplier', 'SAMPLE Waterproofing', 'ref', 'INV-7', 'description', 'Waterproofing progress 1',
  'item_id', 'B2.2.A', 'amount', '2,500')) as r \gset
select (:'r'::jsonb -> 'lines' -> 0 ->> 'id') as cl \gset
select public.crm_costline(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-2), 'head', 'Plant', 'supplier', 'SAMPLE Hire', 'ref', 'CN-1', 'description', 'Credit note - idle excavator', 'amount', '-500')) is not null as x \gset
select pg_temp.ok(pg_temp.act() = :'a0'::numeric + 2000, 'cost lines 2 500 and a credit of -500: actual + 2 000');
select public.crm_costline(jsonb_build_object('arza_no', :'pj', 'id', :'cl', 'date', pg_temp.d(-3), 'head', 'Subcontract', 'supplier', 'SAMPLE Waterproofing', 'ref', 'INV-7',
  'description', 'Waterproofing progress 1', 'item_id', 'B2.2.A', 'amount', '2600')) is not null as x \gset
select pg_temp.ok(pg_temp.act() = :'a0'::numeric + 2100, 'pm changes the line to 2 600');
select pg_temp.err(format('select public.crm_costimport(%L)', jsonb_build_object('arza_no', :'pj', 'rows', jsonb_build_array(jsonb_build_object('row', 4, 'date', pg_temp.d(0), 'head', 'Plant', 'description', 'x', 'amount', 5)))),
  'Fix row 4', 'import rows checked');
select public.crm_costimport(jsonb_build_object('arza_no', :'pj', 'file', 'ledger.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('row', 4, 'date', pg_temp.d(-3), 'head', 'Subcontract', 'supplier', 'sample waterproofing', 'ref', 'INV-7', 'description', 'Waterproofing progress 1', 'amount', 2600),
  jsonb_build_object('row', 5, 'date', pg_temp.d(-1), 'head', 'Other', 'supplier', 'SAMPLE Transport', 'ref', 'T-22', 'description', 'Lorry to dump', 'amount', 300, 'item_id', 'B9.9'),
  jsonb_build_object('row', 6, 'date', pg_temp.d(-1), 'head', 'Plant', 'supplier', 'SAMPLE Hire', 'ref', 'DO-3', 'description', 'Compactor 1 day', 'amount', 150)))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'imported')::int = 2 and (:'r'::jsonb ->> 'skipped')::int = 1 and pg_temp.act() = :'a0'::numeric + 2550
  and (select item_id from public.cost_lines where ref = 'T-22') is null, 'import: 2 added, 1 already there (same date, ref, supplier, amount); unknown item dropped');
select public.crm_costline(jsonb_build_object('arza_no', :'pj', 'id', (select id from public.cost_lines where ref = 'DO-3'), 'delete', true)) is not null as x \gset
select pg_temp.ok(pg_temp.act() = :'a0'::numeric + 2400, 'line removed');
select pg_temp.ok(public.crm_cost_committed(:'pj') >= 0 and (public.crm_cost(jsonb_build_object('arza_no', :'pj')) #>> '{valuation,ref}') = :'pj' || '-V01',
  'committed POs worked out; the report uses the latest valuation that is not a draft (V01)');

-- ---------- bell ----------
select pg_temp.as_user(2);
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_costalerts()) a where a ->> 'arza_no' = :'pj'), 'bell: no overrun while actual is below 110% of earned');
select public.crm_costline(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'head', 'Subcontract', 'supplier', 'SAMPLE Piling', 'ref', 'INV-9', 'description', 'Sheet piling', 'amount', '5000')) is not null as x \gset
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_costalerts()) a where a ->> 'arza_no' = :'pj' and (a #>> '{status,actual}')::numeric > 1.1 * (a #>> '{status,earned}')::numeric),
  'bell: after a B$5 000 invoice QS sees the overrun on P04 (actual above 110% of earned)');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_costalerts()) = 0, 'bell: Management gets none');
select pg_temp.as_user(5);
select pg_temp.ok(jsonb_array_length(public.crm_costalerts()) = 0, 'bell: the engineer gets none');

-- ---------- final account ----------
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'lines', '[]'::jsonb)), 'only QS and admin', 'pm cannot prepare the final account');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'lines', '[{"kind":"Remeasure","item_id":"B2.1.A","final_qty":110},{"kind":"Remeasure","item_id":"B2.1.A","final_qty":100}]'::jsonb)),
  'listed twice', 'an item once only');
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'lines', '[{"kind":"Other","description":"x","amount":5}]'::jsonb)),
  'description', 'other adjustments need a description');
select public.crm_faact(jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'measure_set', 'Site', 'lines', '[{"kind":"Remeasure","item_id":"B2.1.A","final_qty":"110"},
  {"kind":"Other","description":"Contra charge - water","amount":"-150"}]'::jsonb)) -> 'statement' as s \gset
select pg_temp.ok((:'s'::jsonb ->> 'final_sum')::numeric = 101650 and (:'s'::jsonb ->> 'remeasure')::numeric = 200 and (:'s'::jsonb ->> 'vos')::numeric = 1600
  and (:'s'::jsonb ->> 'certified')::numeric = 5300 and (:'s'::jsonb ->> 'balance')::numeric = 96350 and (:'s'::jsonb ->> 'paid')::numeric = 3000,
  'statement: 100 000 + remeasure (110-100) x 20 = 200 + VO 1 600 - 150 = 101 650; less certified 5 300 = 96 350');
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'submit')), 'still draft / submitted', 'open variations block the submission');
select pg_temp.as_user(4);
select public.crm_vostatus(jsonb_build_object('id', (select id from public.variations where arza_no = :'pj' and status = 'Draft' limit 1), 'to', 'Withdrawn', 'note', 'Not needed')) is not null as x \gset
select pg_temp.as_user(2);
select public.crm_faact(jsonb_build_object('arza_no', :'pj', 'action', 'submit', 'date', pg_temp.d(-1))) is not null as x \gset
select pg_temp.ok((select status from public.final_accounts where arza_no = :'pj') = 'Submitted', 'final account submitted');
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'lines', '[]'::jsonb)), 'back to draft', 'submitted final account is frozen');
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'agree')), 'client', 'agreement needs the client''s ref');
select public.crm_faact(jsonb_build_object('arza_no', :'pj', 'action', 'agree', 'client_ref', 'JKR/FA/1', 'date', pg_temp.d(0))) is not null as x \gset
select pg_temp.ok((select agreed_sum from public.final_accounts where arza_no = :'pj') = 101650 and (select status from public.final_accounts where arza_no = :'pj') = 'Agreed',
  'agreed at the statement''s net final sum (101 650) by default');
select pg_temp.ok((select final_paid_on from public.projects where arza_no = :'pj') is null, 'not fully paid: no final payment yet');
-- completed project, agreed at what has been paid -> final payment recorded automatically
update public.projects set status = 'Completed' where arza_no = :'pj';
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_faact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'reopen')), 'only QS and admin', 'pm cannot take the agreement back');
select pg_temp.as_user(2);
select public.crm_faact(jsonb_build_object('arza_no', :'pj', 'action', 'reopen')) is not null as x \gset
select public.crm_faact(jsonb_build_object('arza_no', :'pj', 'action', 'agree', 'client_ref', 'JKR/FA/1 rev', 'agreed_sum', '3000', 'date', pg_temp.d(0))) is not null as x \gset
select pg_temp.ok((select final_paid_on from public.projects where arza_no = :'pj') = (select max(paid_on) from public.val_payments y join public.valuations v on v.id = y.valuation_id where v.arza_no = :'pj')
  and exists (select 1 from public.project_status_log where arza_no = :'pj' and note like 'Automatic: final account agreed%'),
  'agreed sum covered by the payments: final payment recorded automatically (archive follows after the DLP)');
select pg_temp.ok((select count(*) from public.activity_log where arza_no = :'pj' and action in ('cost', 'final account')) >= 10, 'cost and final-account steps logged');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.cost_budget) = 0 and (select count(*) from public.cost_lines) = 0 and (select count(*) from public.final_accounts) = 0
  and (select count(*) from public.fa_lines) = 0, 'RLS site: no budget, cost lines or final account');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.cost_budget) = 6 and (select count(*) from public.cost_lines) = 4 and (select count(*) from public.fa_lines) = 2, 'RLS Management: reads them');
reset role;
select set_config('request.uid', '', false);
