-- v5.23.0 FM budget of a contract year: save, approve, open again; actual income, OCCM allowance, spending from the store and entered; roles. Runs after t_fm_5year.sql. Synthetic data only.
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

select pg_temp.as_user(2);
-- the contract started 13 months ago, so today is in contract year 2
select to_char(date_trunc('month', public.crm_today()) - interval '13 months', 'YYYY-MM-DD') as cs, to_char(date_trunc('month', public.crm_today()) - interval '1 month', 'YYYY-MM') as m1, to_char(public.crm_today(), 'YYYY-MM') as m2,
  to_char(date_trunc('month', public.crm_today()) - interval '2 months', 'YYYY-MM') as m0, public.crm_fd(public.crm_today()) as td \gset
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Budget sample', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/B/1', 'commencement_date', :'cs'))) ->> 'arza_no' as fb \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'fb', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'fb', 'rows', '[{"bill":"A1","ref":"A1/1 A","letter":"A","description":"Manager","unit":"Mth","rate":"100","qty":"60"},{"bill":"B1","ref":"B1/1 A","letter":"A","description":"Provisional sum","unit":"LS","rate":"9000","qty":"1"},
  {"bill":"C1","ref":"C1/1 A","letter":"A","description":"Toilets","unit":"Mth","rate":"50","qty":"60"}]'::jsonb, 'bills', '{"A1":"General"}'::jsonb));

select pg_temp.b(:'fb') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'cycle')::int = 2 and (:'r'::jsonb ->> 'cycles')::int = 5 and :'r'::jsonb ->> 'start' = :'m1' and :'r'::jsonb -> 'budget' = 'null'::jsonb and jsonb_array_length(:'r'::jsonb -> 'items') = 3, 'opens on the running contract year; no budget yet');
select pg_temp.err(format('select pg_temp.b(%L, %L)', :'fb', '{"cycle":6}'), 'has 5 contract years', 'no sixth year');

-- ---------- save ----------
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', '{"cycle":2,"status":"Approved"}'), 'no income yet', 'an empty budget is not approved');
select pg_temp.ok((select count(*) from public.fm_budgets where arza_no = :'fb') = 0, 'and nothing is kept from it');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', jsonb_build_object('cycle', 2, 'lines', jsonb_build_array(jsonb_build_array('income', 'Z9', :'m1', 10)))), 'Z9 is not a bill', 'bill checked');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', jsonb_build_object('cycle', 2, 'lines', jsonb_build_array(jsonb_build_array('spend', 'Gifts', :'m1', 10)))), 'Gifts is not', 'head checked');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', jsonb_build_object('cycle', 2, 'lines', jsonb_build_array(jsonb_build_array('income', 'A1', :'m0', 10)))), 'not in contract year 2', 'month checked');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', jsonb_build_object('cycle', 2, 'lines', jsonb_build_array(jsonb_build_array('income', 'A1', :'m1', '-5')))), 'not understood', 'amount checked');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', '{"cycle":2,"occm_allow":"lots"}'), 'an amount in B', 'allowance checked');
select pg_temp.save(:'fb', jsonb_build_object('cycle', 2, 'occm_allow', '5000', 'note', 'BQ rates', 'rounds', '{"Q":[2,5,8,11]}'::jsonb, 'lines', jsonb_build_array(jsonb_build_array('income', 'A1', :'m1', 100), jsonb_build_array('income', 'A1', :'m2', 100), jsonb_build_array('spend', 'Salary', :'m1', 60), jsonb_build_array('spend', 'Salary', :'m2', 0)))) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{budget,status}' = 'Draft' and (:'r'::jsonb #>> '{budget,occm_allow}')::numeric = 5000 and jsonb_array_length(:'r'::jsonb -> 'lines') = 3 and :'r'::jsonb #>> '{budget,rounds,Q,0}' = '2', 'saved as a draft; zero lines dropped');
select pg_temp.save(:'fb', '{"cycle":2,"status":"Approved","approved_by":"A. Person"}') as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{budget,status}' = 'Approved' and :'r'::jsonb #>> '{budget,approved_by}' = 'A. Person' and :'r'::jsonb #>> '{budget,approved_on}' = :'td' and jsonb_array_length(:'r'::jsonb -> 'lines') = 3, 'approved with name and date; the figures stay');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', '{"cycle":2,"note":"x"}'), 'open it again', 'an approved budget is locked');
select pg_temp.save(:'fb', '{"cycle":2,"status":"Draft"}') as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{budget,status}' = 'Draft' and :'r'::jsonb #>> '{budget,approved_by}' is null and jsonb_array_length(:'r'::jsonb -> 'lines') = 3, 'opened again');

-- ---------- actual income ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fb', 'claim_no', '1', 'period', :'m0', 'history', '{"gross":"400","status":"Submitted","bills":"A1"}'::jsonb));
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fb', 'claim_no', '2', 'period', :'m1', 'history', '{"gross":"300","status":"Submitted","bills":"A1, C1"}'::jsonb));
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fb', 'claim_no', '3', 'period', :'m1', 'bills', '["A1"]'::jsonb));
select pg_temp.b(:'fb') as r \gset
select pg_temp.ok(:'r'::jsonb -> 'income' @> jsonb_build_array(jsonb_build_array('A1', :'m0', 400.00, 0), jsonb_build_array('', :'m1', 300.00, 0), jsonb_build_array('A1', :'m1', 100.00, 100.00)) and jsonb_array_length(:'r'::jsonb -> 'income') = 3,
  'income by bill and month: a past claim of one bill, one of several bills, and the lines of a draft claim');
select pg_temp.ok(jsonb_array_length(pg_temp.b(:'fb', '{"cycle":1}') -> 'income') = 1, 'year 1 stops at its own end');

-- ---------- OCCM allowance ----------
select public.crm_occmsave(jsonb_build_object('arza_no', :'fb', 'fields', jsonb_build_object('ref_no', 'OC-1', 'scope', 'Sample works one', 'total', '1000', 'deduct_pct', '21', 'net_cost', '500')));
select id::text as o1 from public.occm where arza_no = :'fb' and ref_no = 'OC-1' \gset
select public.crm_occmsave(jsonb_build_object('arza_no', :'fb', 'fields', jsonb_build_object('ref_no', 'OC-2', 'scope', 'Sample works two', 'total', '2000', 'deduct_pct', '21', 'net_cost', '900')));
select pg_temp.ok((select jsonb_agg(x ->> 'group' order by x ->> 'ref_no') from jsonb_array_elements(pg_temp.b(:'fb') -> 'occm') x) = '["draft","draft"]'::jsonb, 'two drafts: nothing used');
update public.occm set status = 'Submitted', submitted_on = public.crm_today() where arza_no = :'fb'; update public.occm set status = 'Approved', approved_on = public.crm_today() where id = :'o1'::bigint;
select pg_temp.b(:'fb') as r \gset
select pg_temp.ok((select (x ->> 'value')::numeric = 790 and x ->> 'group' = 'used' from jsonb_array_elements(:'r'::jsonb -> 'occm') x where x ->> 'ref_no' = 'OC-1') and (select x ->> 'group' from jsonb_array_elements(:'r'::jsonb -> 'occm') x where x ->> 'ref_no' = 'OC-2') = 'waiting', 'approved = used, at 1,000 less 21%; submitted = waiting');
update public.occm set approved_on = public.crm_today() - 400 where id = :'o1'::bigint;
select pg_temp.ok((select count(*) from jsonb_array_elements(pg_temp.b(:'fb') -> 'occm') x where x ->> 'ref_no' = 'OC-1') = 0 and jsonb_array_length(pg_temp.b(:'fb', '{"cycle":1}') -> 'occm') = 1, 'an OCCM belongs to the year JPPE approved it');

-- ---------- spending ----------
select public.crm_fmbuy(jsonb_build_object('arza_no', :'fb', 'date', :'td', 'supplier', 'Sample shop', 'ref_no', 'R1', 'paid_by', 'Petty cash', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"10","unit_cost":"1.5"}]'::jsonb));
select public.crm_fmbuy(jsonb_build_object('arza_no', :'fb', 'date', :'td', 'supplier', 'Sample shop', 'ref_no', 'R2', 'paid_by', 'Company card', 'rows', '[{"description":"Capacitor","unit":"pcs","qty":"2","unit_cost":"20"}]'::jsonb));
select public.crm_fmbuy(jsonb_build_object('arza_no', :'fb', 'date', :'td', 'supplier', 'Sample shop', 'ref_no', 'R3', 'paid_by', 'Cash', 'head', 'AC parts', 'rows', '[{"description":"Gas","unit":"kg","qty":"1","unit_cost":"30"}]'::jsonb));
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'fb', 'date', :'td', 'supplier', 'Sample shop', 'head', 'Gifts', 'rows', '[{"description":"Gas","unit":"kg","qty":"1","unit_cost":"30"}]'::jsonb)), 'Unknown spending head', 'head of a receipt checked');
select pg_temp.b(:'fb') as r \gset
select pg_temp.ok((select jsonb_object_agg(x ->> 'ref', coalesce(x ->> 'head', '?')) from jsonb_array_elements(:'r'::jsonb -> 'spend') x) = '{"R1":"Petty cash","R2":"?","R3":"AC parts"}'::jsonb and (select sum((x ->> 'amt')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'spend') x) = 85, 'receipts: petty cash by itself, a card receipt still to sort, one with its head');
select x ->> 'id' as s2 from jsonb_array_elements(:'r'::jsonb -> 'spend') x where x ->> 'ref' = 'R2' \gset
select pg_temp.spend(:'fb', jsonb_build_object('sort', jsonb_build_array(jsonb_build_object('src', 'receipt', 'id', :'s2', 'head', 'AC parts')))) as r \gset
select pg_temp.ok((select x ->> 'head' from jsonb_array_elements(:'r'::jsonb -> 'spend') x where x ->> 'ref' = 'R2') = 'AC parts', 'sorted');
select pg_temp.err(format('select pg_temp.spend(%L, %L)', :'fb', '{"sort":[{"src":"receipt","id":"99999","head":"AC parts"}]}'), 'not found', 'a receipt of another contract is not touched');
select pg_temp.err(format('select pg_temp.spend(%L, %L)', :'fb', jsonb_build_object('add', jsonb_build_object('date', '2999-01-01', 'head', 'Salary', 'descr', 'Pay', 'amt', '5'))), 'future', 'no future date');
select pg_temp.err(format('select pg_temp.spend(%L, %L)', :'fb', jsonb_build_object('add', jsonb_build_object('date', :'td', 'head', 'Salary', 'descr', 'Pay', 'amt', '0'))), 'more than 0', 'no zero');
select pg_temp.spend(:'fb', jsonb_build_object('add', jsonb_build_object('date', :'td', 'head', 'Salary', 'descr', 'Salaries of the month', 'amt', '1,250.50'))) as r \gset
select x ->> 'id' as e1 from jsonb_array_elements(:'r'::jsonb -> 'spend') x where x ->> 'src' = 'entry' \gset
select pg_temp.ok((select (x ->> 'amt')::numeric from jsonb_array_elements(:'r'::jsonb -> 'spend') x where x ->> 'src' = 'entry') = 1250.5, 'salary entered');
select pg_temp.ok((select count(*) from jsonb_array_elements(pg_temp.spend(:'fb', jsonb_build_object('delete', :'e1')) -> 'spend') x where x ->> 'src' = 'entry') = 0, 'and removed');
-- a PO delivered to the FM store
insert into public.purchase_orders (po_no, store, seq, supplier_name, status, po_date) values (:'fb' || '-PO-001', :'fb', 1, 'Sample supplier', 'Issued', public.crm_today());
insert into public.po_lines (po_no, line, description, unit, qty, unit_price) values (:'fb' || '-PO-001', 1, 'Filter', 'pcs', 10, 4);
select public.crm_podeliver(jsonb_build_object('po_no', :'fb' || '-PO-001', 'date', :'td', 'lines', '[{"line":1,"qty":"6"}]'::jsonb));
select pg_temp.spend(:'fb', jsonb_build_object('sort', jsonb_build_array(jsonb_build_object('src', 'po', 'id', :'fb' || '-PO-001', 'head', 'Consumables')))) as r \gset
select pg_temp.ok((select (x ->> 'amt')::numeric = 24 and x ->> 'head' = 'Consumables' from jsonb_array_elements(:'r'::jsonb -> 'spend') x where x ->> 'src' = 'po'), 'PO: only what is delivered, 6 x 4.00');

-- ---------- roles ----------
select pg_temp.as_user(4);
select pg_temp.b(:'fb') as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{can,write}')::boolean and :'r'::jsonb -> 'items' = 'null'::jsonb and jsonb_array_length(:'r'::jsonb -> 'lines') = 3, 'pm reads the budget');
select pg_temp.err(format('select pg_temp.save(%L, %L)', :'fb', '{"cycle":2,"note":"x"}'), 'only QS and admin|cannot', 'pm cannot change it');
select pg_temp.err(format('select pg_temp.spend(%L, %L)', :'fb', '{"delete":"1"}'), 'only QS and admin|cannot', 'nor the spending');
select pg_temp.as_user(5);
select pg_temp.err(format('select pg_temp.b(%L)', :'fb'), 'cannot see amounts|Not allowed', 'site cannot open the budget');
select pg_temp.as_user(2);
select pg_temp.ok((select count(*) from public.activity_log where arza_no = :'fb' and detail ~ '^FM (budget|spending)') >= 7, 'every step is in the history');
