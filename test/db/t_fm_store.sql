-- v4.6.3 FM store - purchases by receipt / petty cash into the FM contract's store (v4.4.1 engine), weighted average cost, issues to work orders,
-- month figures (bought by how paid, issued per work order, stock value), remove a purchase, undo an issue, who may read / change, RLS.
-- Runs after t_fm_week.sql on the term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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
select public.crm_today()::text as td \gset
select (select coalesce(sum(qty), 0) from public.stock_moves where store = :'tc')::text as base \gset

select pg_temp.as_user(2);
select public.crm_fmstore(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'purchases') = 0 and (:'r'::jsonb #>> '{sum,bought}')::numeric = 0 and (:'r'::jsonb #>> '{can,write}')::boolean
  and jsonb_array_length(:'r'::jsonb -> 'paid_by') = 5, 'qs: FM store opens, nothing bought this month, 5 ways to pay');
select public.crm_fmstore(jsonb_build_object('arza_no', :'tc', 'month', '')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'month') = to_char(public.crm_today(), 'YYYY-MM'), 'v5.4.0: an empty month opens the current month (was: invalid date "-01")');

-- ---------- purchases ----------
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', '', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"1","unit_cost":"1"}]'::jsonb)), 'shop / supplier', 'supplier needed');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Sample hardware', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"0","unit_cost":"1"}]'::jsonb)), 'more than 0', 'quantity checked');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Sample hardware', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"2"}]'::jsonb)), 'unit price', 'unit price needed');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', (public.crm_today() + 1)::text, 'supplier', 'Sample hardware', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"2","unit_cost":"1"}]'::jsonb)), 'future', 'no future date');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Sample hardware', 'paid_by', 'Cheque', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"2","unit_cost":"1"}]'::jsonb)), 'Paid by', 'how paid checked');
select public.crm_fmbuy(jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Sample hardware', 'ref_no', 'R-001', 'paid_by', 'Petty cash', 'receipt_url', 'https://example.com/r1',
  'rows', '[{"description":"LED bulb 18W","unit":"pcs","qty":"10","unit_cost":"3.50"},{"description":"Silicone sealant","unit":"tube","qty":"4","unit_cost":"6.25"}]'::jsonb)) as r \gset
select (:'r'::jsonb -> 'purchases' -> 0 ->> 'id') as b1 \gset
select pg_temp.ok((:'r'::jsonb -> 'purchases' -> 0 ->> 'total')::numeric = 60 and jsonb_array_length(:'r'::jsonb -> 'purchases' -> 0 -> 'lines') = 2, 'petty-cash receipt R-001: 10 x 3.50 + 4 x 6.25 = B$60');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'sample HARDWARE', 'ref_no', 'r-001', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"2","unit_cost":"1"}]'::jsonb)), 'already recorded', 'same receipt twice refused');
select public.crm_fmbuy(jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Other shop', 'paid_by', 'Company card',
  'rows', '[{"description":"led bulb  18w","unit":"PCS","qty":"10","unit_cost":"4"}]'::jsonb)) as r \gset
select (:'r'::jsonb -> 'purchases' -> 0 ->> 'id') as b2 \gset
select pg_temp.ok((select (x ->> 'balance')::numeric = 20 and (x ->> 'avg_cost')::numeric = 3.75 and (x ->> 'value')::numeric = 75 and x ->> 'description' = 'LED bulb 18W'
  from jsonb_array_elements(:'r'::jsonb -> 'stock') x where x ->> 'unit' = 'pcs'), 'same item (case / spaces ignored): 20 pcs, average B$3.75, value B$75, first name kept');
select pg_temp.ok((:'r'::jsonb #>> '{sum,bought}')::numeric = 100 and (:'r'::jsonb #>> '{sum,bought_by,Petty cash}')::numeric = 60 and (:'r'::jsonb #>> '{sum,bought_by,Company card}')::numeric = 40,
  'bought this month B$100: petty cash 60, company card 40');

-- ---------- issues ----------
select id::text as wo, wo_no from public.work_orders where arza_no = :'tc' and status not in ('Cancelled', 'Paid') order by id limit 1 \gset
select ikey as k_b from public.stock_moves where store = :'tc' and description = 'LED bulb 18W' limit 1 \gset
select ikey as k_s from public.stock_moves where store = :'tc' and description = 'Silicone sealant' limit 1 \gset
select pg_temp.err(format('select public.crm_fmissue(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_b', 'qty', '1')))), 'work order, or say where', 'issue needs a work order or a note');
select pg_temp.err(format('select public.crm_fmissue(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'wo_id', :'wo', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_b', 'qty', '25')))), 'only 20', 'cannot issue more than the balance');
select public.crm_fmissue(jsonb_build_object('arza_no', :'tc', 'date', :'td', 'wo_id', :'wo', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_b', 'qty', '6')))) as r \gset
select public.crm_fmissue(jsonb_build_object('arza_no', :'tc', 'date', :'td', 'note', 'Store room light', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_s', 'qty', '2')))) as r \gset
select pg_temp.ok((select (x ->> 'amount')::numeric = 22.50 and x ->> 'wo_no' = :'wo_no' from jsonb_array_elements(:'r'::jsonb -> 'issues') x where x ->> 'description' = 'LED bulb 18W')
  and (:'r'::jsonb #>> '{sum,issued}')::numeric = 35, 'issued: 6 bulbs x 3.75 = 22.50 to the work order + 2 sealant x 6.25 = 12.50; B$35 this month');
select pg_temp.ok((select (x ->> 'amount')::numeric from jsonb_array_elements(:'r'::jsonb #> '{sum,issued_wo}') x where x ->> 'wo_no' = '(no work order)') = 12.50
  and (select (x ->> 'amount')::numeric from jsonb_array_elements(:'r'::jsonb #> '{sum,issued_wo}') x where x ->> 'wo_no' = :'wo_no') = 22.50, 'issued per work order');
select pg_temp.ok((:'r'::jsonb #>> '{sum,value}')::numeric = 65 and jsonb_array_length(:'r'::jsonb -> 'wos') >= 1, 'stock value B$65 (100 - 35); work orders to pick from');
select public.crm_mat(jsonb_build_object('store', :'tc')) as r \gset
select pg_temp.ok((select (x ->> 'balance')::numeric from jsonb_array_elements(:'r'::jsonb -> 'stock') x where x ->> 'ikey' = :'k_b') = 14, 'one engine: the contract''s Materials tab shows the same 14 bulbs');

-- ---------- remove / undo ----------
select pg_temp.err(format('select public.crm_fmbuydelete(%L)', jsonb_build_object('id', :'b1')), 'already been issued', 'a receipt whose stock was issued stays');
select pg_temp.err(format('select public.crm_fmbuydelete(%L)', jsonb_build_object('id', :'b2')), 'using its stock or its price', 'v5.54.3: the card purchase stays too, because the 6 bulbs were issued at an average that holds its price');
select public.crm_stockundo(jsonb_build_object('id', (select id from public.stock_moves where store = :'tc' and kind = 'Issue' and ikey = :'k_b' order by id desc limit 1))) is not null as u \gset
select public.crm_fmbuydelete(jsonb_build_object('id', :'b2')) as r \gset
select pg_temp.ok((select (x ->> 'balance')::numeric = 10 and (x ->> 'value')::numeric = 35 from jsonb_array_elements(:'r'::jsonb -> 'stock') x where x ->> 'ikey' = :'k_b')
  and (:'r'::jsonb #>> '{sum,bought}')::numeric = 60, 'issue undone, card purchase removed: 10 bulbs left at the price paid, value 35.00, bought B$60');
select public.crm_fmissue(jsonb_build_object('arza_no', :'tc', 'date', :'td', 'wo_id', :'wo', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_b', 'qty', '6')))) as r \gset
select pg_temp.ok((select (x ->> 'balance')::numeric = 4 and (x ->> 'avg_cost')::numeric = 3.50 and (x ->> 'value')::numeric = 14 from jsonb_array_elements(:'r'::jsonb -> 'stock') x where x ->> 'ikey' = :'k_b'), 'issued again: 4 bulbs left at 3.50, value 14.00 (before v5.54.3: 3.125, a price nobody paid)');
select id::text as iss from public.stock_moves where store = :'tc' and kind = 'Issue' and ikey = :'k_s' order by id desc limit 1 \gset
select public.crm_stockundo(jsonb_build_object('id', :'iss')) as r \gset
select pg_temp.ok(public.crm_stbal(:'tc', :'k_s') = 4, 'issue undone: 4 tubes back');
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail like 'FM store: bought from Sample hardware (R-001), Petty cash%'), 'purchases in the activity log');

-- ---------- who ----------
select pg_temp.as_user(4);
select public.crm_fmstore(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'purchases') = 1 and not (:'r'::jsonb #>> '{can,write}')::boolean, 'pm reads the FM store');
select pg_temp.err(format('select public.crm_fmbuy(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'supplier', 'Sample hardware', 'rows', '[{"description":"Bulb","unit":"pcs","qty":"2","unit_cost":"1"}]'::jsonb)), 'only QS and admin|cannot', 'pm cannot record a purchase');
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_fmissue(%L)', jsonb_build_object('arza_no', :'tc', 'date', :'td', 'note', 'xyz', 'rows', jsonb_build_array(jsonb_build_object('ikey', :'k_b', 'qty', '1')))), 'only QS and admin|cannot', 'Management cannot issue');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmstore(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot', 'site cannot open the FM store page');
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_purchases) = 0, 'RLS site: no FM purchases');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_purchases) = 1, 'RLS Management: reads the purchases');
reset role;
select set_config('request.uid', '', false);
