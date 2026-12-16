-- v5.0.0 Rate library (schema pricing): who may read / write, the masterlist load, best quote (median / higher / one, expired and
-- rejected quotes left out), price age and confidence, adopting a price with its log line, quotes, suppliers, resources, the backup job,
-- and no direct access to the pricing tables. Runs after t_jira.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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
$$ select set_config('request.uid', case when n = 0 then '' else '00000000-0000-0000-0000-00000000000' || n end, false) $$;

-- a Pricing viewer (7)
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000007', 'prv@test', '{"full_name":"Admin Staff"}') on conflict do nothing;
select pg_temp.as_user(1);
select public.crm_setuser('{"id":"00000000-0000-0000-0000-000000000007","role":"prv"}');
select pg_temp.ok((select role from public.profiles where email = 'prv@test') = 'prv', 'admin sets the Pricing viewer role');
select pg_temp.ok(public.crm_role_label('prv') = 'Pricing viewer' and public.crm_area_label('pricing') = 'the rate library', 'labels');
select pg_temp.ok(public.crm_perms_of('prv') = '["pricing.read"]', 'Pricing viewer: rate library look-up only');
select pg_temp.ok(not public.crm_can('site', 'pricing', 'read'), 'Project engineer has no rate library');

-- dates and numbers from the sheet
select pg_temp.ok(public.crm_prdate('Oct 2026') = '2026-10-01' and public.crm_prdate('2026-12-07') = '2026-12-07' and public.crm_prdate('07/12/2026') = '2026-12-07'
  and public.crm_prdate('7 Dec 2026') = '2026-12-07' and public.crm_prdate('not in doc') is null and public.crm_prdate('') is null, 'price dates read from the masterlist');
select pg_temp.ok(public.crm_prnum('"1,452.00"') = 1452 and public.crm_prnum('"B$ 3.10"') = 3.10 and public.crm_prnum('3.5') = 3.5 and public.crm_prnum('"n/a"') is null, 'numbers read');

-- the load (dates relative to today so the test does not age)
select (public.crm_today() - 10)::text as d10, (public.crm_today() + 20)::text as f20, (public.crm_today() - 5)::text as d5,
       (public.crm_today() - 40)::text as d40, (public.crm_today() - 200)::text as d200, (public.crm_today() - 400)::text as d400 \gset
select jsonb_build_object('file', 'Masterlist v4 export.xlsx', 'headers', '{"resources":["Code","Resource","Unit","Price (B$)"]}'::jsonb, 'tabs', jsonb_build_object(
  'resources', jsonb_build_array(
    jsonb_build_object('code', 'M01', 'grp', 'MATERIALS', 'name', 'Concrete G35', 'unit', 'm3', 'price', '129.60', 'conf', 'B', 'price_date', :'d10', 'source', 'test', 'data', '{"Code":"M01"}'::jsonb),
    jsonb_build_object('code', 'M02', 'grp', 'MATERIALS', 'name', 'Rebar', 'unit', 'kg', 'price', 1.10, 'conf', 'A', 'price_date', :'d200', 'source', 'test'),
    jsonb_build_object('code', 'M03', 'grp', 'MATERIALS', 'name', 'Binding wire', 'unit', 'kg', 'price', 2.5, 'conf', 'A', 'price_date', :'d400', 'source', 'test'),
    jsonb_build_object('code', 'M212', 'grp', 'MATERIALS', 'name', 'AAC block', 'unit', 'pc', 'price', 1.45, 'conf', 'x', 'price_date', 'Oct 2026'),
    jsonb_build_object('code', 'L01', 'grp', 'LABOUR', 'name', 'Skilled', 'unit', 'day', 'price', 41.13, 'conf', 'B')),
  'suppliers', jsonb_build_array(jsonb_build_object('id', 'SUP-0001', 'name', 'Alpha Trading', 'country', 'Brunei', 'email', 'a@example.com'),
    jsonb_build_object('id', 'SUP-0002', 'name', 'Beta Supplies', 'country', 'Malaysia')),
  'quotes', jsonb_build_array(
    jsonb_build_object('id', 'Q-00001', 'supplier_id', 'SUP-0001', 'supplier', 'Alpha Trading', 'code', 'M212', 'item', 'AAC', 'unit', 'pc', 'price', 3.10, 'quote_date', :'d10', 'valid_until', :'f20', 'status', 'Adopted'),
    jsonb_build_object('id', 'Q-00002', 'supplier_id', 'SUP-0002', 'supplier', 'Beta Supplies', 'code', 'M212', 'item', 'AAC', 'unit', 'pc', 'price', 2.63, 'quote_date', :'d40', 'valid_until', :'d10', 'status', 'Logged'),
    jsonb_build_object('id', 'Q-00003', 'supplier_id', 'SUP-0002', 'supplier', 'Beta Supplies', 'code', 'M02', 'item', 'Rebar', 'unit', 'kg', 'price', 1.00, 'quote_date', :'d5', 'valid_until', 'not in doc'),
    jsonb_build_object('id', 'Q-00004', 'supplier_id', 'SUP-0001', 'supplier', 'Alpha Trading', 'code', 'M02', 'item', 'Rebar', 'unit', 'kg', 'price', 1.20, 'quote_date', :'d5', 'valid_until', :'f20'),
    jsonb_build_object('id', 'Q-00005', 'supplier_id', 'SUP-0001', 'supplier', 'Alpha Trading', 'code', 'M01', 'item', 'G35', 'unit', 'm3', 'price', 120, 'quote_date', :'d40', 'valid_until', ''),
    jsonb_build_object('id', 'Q-00006', 'supplier_id', 'SUP-0002', 'supplier', 'Beta Supplies', 'code', '', 'item', 'Container', 'unit', 'nos', 'price', 5000, 'quote_date', :'d5', 'valid_until', :'f20')),
  'sor', jsonb_build_array(jsonb_build_object('code', 'DM-001', 'trade', 'Demolition', 'description', 'Dismantle', 'unit', 'L.S', 'net_cost', '5,135.40', 'all_in', '5,661.78', 'ssor_ref', '')),
  'lp', jsonb_build_array(jsonb_build_array('Key', 'Working-time parameter'), jsonb_build_array('WDW', 'Working days per week')),
  'log', jsonb_build_array(jsonb_build_object('on', 'Dec 2025', 'code', 'M09', 'item', 'Cement', 'unit', 'bag', 'new', '8.50', 'source', 'JPES survey', 'by', 'Claude')))) as load \gset

select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_primport(%L::jsonb)', :'load'), 'Read-only account', 'Management cannot load the library');
select pg_temp.as_user(7);
select pg_temp.err(format('select public.crm_primport(%L::jsonb)', :'load'), 'Read-only account', 'Pricing viewer cannot load the library');
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_primport(''{"tabs":{"resources":[]}}''::jsonb)', 'No Resources rows', 'empty file refused');
select pg_temp.err('select public.crm_primport(''{"tabs":{"resources":[{"code":"M1"},{"code":"M1"}]}}''::jsonb)', 'used twice', 'duplicate code refused');
select public.crm_primport(:'load'::jsonb) -> 'resources' as n \gset
select pg_temp.ok(:'n' = '5', 'QS loads the masterlist: 5 resources');
select pg_temp.ok((select count(*) from pricing.quotes) = 6 and (select count(*) from pricing.suppliers) = 2 and (select count(*) from pricing.sor) = 1
  and (select count(*) from pricing.lp) = 2, 'quotes, suppliers, ARZA SOR and Labour & Plant rows loaded');
select pg_temp.ok((select conf from pricing.resources where code = 'M212') = 'C' and (select price_date from pricing.resources where code = 'M212') = '2026-10-01'
  and (select net_cost from pricing.sor where code = 'DM-001') = 5135.40, 'bad confidence -> C, month date read, ARZA SOR numbers read');
select pg_temp.ok((select count(*) from pricing.log where source = 'masterlist v4 Log tab') = 1, 'masterlist Log tab kept');
select pg_temp.err(format('select public.crm_primport(%L::jsonb)', :'load'), 'already holds 5 resources', 'second load needs replace');
select public.crm_primport((:'load'::jsonb) || '{"replace":true}') -> 'log' as n2 \gset
select pg_temp.ok(:'n2' = '0' and (select count(*) from pricing.log where source = 'masterlist v4 Log tab') = 1 and (select count(*) from pricing.resources) = 5,
  'replace load: same rows, old Log tab lines not repeated');

-- best quote, age, confidence
select pg_temp.as_user(7);
select public.crm_prlist() as lst \gset
select pg_temp.ok(jsonb_array_length((:'lst'::jsonb) -> 'resources') = 5 and jsonb_array_length((:'lst'::jsonb) -> 'suppliers') = 2
  and ((:'lst'::jsonb) -> 'me' ->> 'role') = 'prv', 'Pricing viewer reads the library');
select pg_temp.ok((select x -> 'best' ->> 'price' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M212') = '3.10'
  and (select x -> 'best' ->> 'n' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M212') = '1',
  'expired quote left out: AAC best = the one valid quote 3.10 (not the expired 2.63)');
select pg_temp.ok((select x -> 'best' ->> 'price' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M02') = '1.20'
  and (select x -> 'best' ->> 'conf' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M02') = 'B',
  '2 valid quotes (one with no validity = 30 days): the higher, Conf. B');
select pg_temp.ok((select x -> 'best' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M01') = 'null'::jsonb,
  'quote with no validity older than 30 days is not valid');
select pg_temp.ok((select x ->> 'age' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M02') = 'amber'
  and (select (x ->> 'age') || (x ->> 'eff_conf') from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M03') = 'redC'
  and (select x ->> 'age' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'L01') = 'nodate'
  and (select x ->> 'age' from jsonb_array_elements((:'lst'::jsonb) -> 'resources') x where x ->> 'code' = 'M01') = '',
  'price age: 200 days amber, 400 days red (counts as Conf. C), no date, fresh');
select pg_temp.ok(((:'lst'::jsonb) -> 'counts' ->> 'valid_quotes') = '3', 'valid quotes counted (expired, old undated and unlinked left out)');
select pg_temp.err('select public.crm_pradopt(''{"code":"M02","price":1.2,"conf":"B","source":"x"}'')', 'Read-only account', 'Pricing viewer cannot adopt');
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"SUP-0001","code":"M02","price":1,"quote_date":"2026-01-01"}'')', 'Read-only account', 'Pricing viewer cannot add quotes');
select pg_temp.as_user(5);
select pg_temp.err('select public.crm_prlist()', 'No access', 'Project engineer cannot open the rate library');
select pg_temp.as_user(6);
select pg_temp.ok(jsonb_array_length(public.crm_prlist() -> 'resources') = 5, 'Procurement looks prices up');

-- a third quote -> median, Conf. A; then adopt it
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"SUP-0009","code":"M02","price":1,"quote_date":"2026-01-01"}'')', 'Pick the supplier', 'unknown supplier refused');
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"SUP-0001","code":"ZZ9","price":1,"quote_date":"2026-01-01"}'')', 'Resource ZZ9 not found', 'unknown resource refused');
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"SUP-0001","code":"M02","quote_date":"2026-01-01"}'')', 'Enter the unit price', 'price needed');
select public.crm_prsupplier('{"name":"Gamma Hardware","country":"Brunei","phone":"+673 000 0000"}') ->> 'id' as sup3 \gset
select pg_temp.ok(:'sup3' = 'SUP-0003', 'new supplier numbered SUP-0003');
select pg_temp.err('select public.crm_prsupplier(''{"name":"gamma hardware"}'')', 'already exists', 'same supplier name refused');
select public.crm_prquote(jsonb_build_object('supplier_id', :'sup3', 'code', 'M02', 'item', 'Rebar Y12', 'unit', 'kg', 'currency', 'MYR', 'price_quoted', 3.5, 'fx', 0.3135,
  'quote_date', :'d5', 'valid_until', :'f20')) as q7 \gset
select pg_temp.ok(((:'q7'::jsonb) ->> 'id') = 'Q-00007' and ((:'q7'::jsonb) ->> 'price')::numeric = 1.0973 and ((:'q7'::jsonb) ->> 'currency') = 'MYR',
  'new quote Q-00007, B$ price = quoted x FX');
select public.crm_prbest('M02') as b \gset
select pg_temp.ok(((:'b'::jsonb) ->> 'n') = '3' and ((:'b'::jsonb) ->> 'price') = '1.10' and ((:'b'::jsonb) ->> 'conf') = 'A' and ((:'b'::jsonb) ->> 'quote_id') = 'Q-00007',
  '3 valid quotes: median 1.10 (nearest quote Q-00007), Conf. A');
update pricing.quotes set compliant = false where id = 'Q-00004';
select pg_temp.ok((public.crm_prbest('M02') ->> 'n') = '2', 'non-compliant quote left out');
update pricing.quotes set compliant = true where id = 'Q-00004';
select pg_temp.err('select public.crm_pradopt(''{"code":"M02","price":0,"conf":"A","source":"x"}'')', 'above 0', 'zero price refused');
select pg_temp.err('select public.crm_pradopt(''{"code":"M02","price":1.1,"conf":"D","source":"x"}'')', 'A, B or C', 'bad confidence refused');
select pg_temp.err('select public.crm_pradopt(''{"code":"M02","price":1.1,"conf":"A"}'')', 'Give the source', 'source needed');
select pg_temp.err('select public.crm_pradopt(''{"code":"M01","price":1.1,"conf":"A","quote_id":"Q-00007"}'')', 'is for M02', 'quote for another resource refused');
select pg_temp.err(format('select public.crm_pradopt(%L)', jsonb_build_object('code', 'M02', 'price', 1.1, 'conf', 'A', 'source', 'x', 'price_date', :'f20')), 'future', 'future date refused');
select public.crm_pradopt('{"code":"M02","price":1.1,"conf":"A","quote_id":"Q-00007","note":"median of 3"}') as ad \gset
select pg_temp.ok(((:'ad'::jsonb) ->> 'price') = '1.10' and ((:'ad'::jsonb) ->> 'conf') = 'A' and ((:'ad'::jsonb) ->> 'age') = ''
  and ((:'ad'::jsonb) ->> 'source') = 'Q-00007 Gamma Hardware' and (select status from pricing.quotes where id = 'Q-00007') = 'Adopted',
  'adopted: price, Conf. A, dated today, source = the quote, quote marked Adopted');
select pg_temp.ok(exists (select 1 from pricing.log where code = 'M02' and old_price = 1.10 and new_price = 1.10 and source = 'Q-00007 Gamma Hardware' and by_name <> '' and note like 'Conf. A%'),
  'price log line: old, new, source, who');
select pg_temp.ok(exists (select 1 from public.activity_log where action = 'pricing' and detail like 'M02 Rebar: B$1.10 -> B$1.10%'), 'activity log line');
select pg_temp.ok(jsonb_array_length(public.crm_pritem('{"code":"M02"}') -> 'quotes') = 3 and jsonb_array_length(public.crm_pritem('{"code":"M02"}') -> 'log') >= 1,
  'item view: its quotes and its log');
select pg_temp.err('select public.crm_prquote(''{"id":"Q-00007","delete":true}'')', 'Superseded instead', 'adopted quote cannot be deleted');
select public.crm_prquote('{"id":"Q-00006","delete":true}');
select pg_temp.ok(not exists (select 1 from pricing.quotes where id = 'Q-00006'), 'a logged quote can be deleted');
select public.crm_prquote(jsonb_build_object('id', 'Q-00004', 'supplier_id', 'SUP-0001', 'code', 'M02', 'item', 'Rebar', 'unit', 'kg', 'price', 1.20, 'quote_date', :'d5', 'valid_until', :'f20', 'status', 'Rejected'));
select pg_temp.ok((public.crm_prbest('M02') ->> 'n') = '2', 'rejected quote left out');

-- resources
select pg_temp.err('select public.crm_prresource(''{"code":"M02","new":true,"name":"x","unit":"kg"}'')', 'already exists', 'existing code refused');
select pg_temp.err('select public.crm_prresource(''{"code":"bad code!","new":true,"name":"x","unit":"kg"}'')', 'not a resource code', 'bad code refused');
select public.crm_prresource('{"code":"m213","new":true,"name":"Gypsum board 12mm","unit":"m2","grp":"MATERIALS"}');
select pg_temp.ok((select conf || coalesce(price::text, 'none') from pricing.resources where code = 'M213') = 'Cnone', 'new resource M213: no price yet, Conf. C');
select public.crm_prresource('{"code":"M213","unit":"sheet"}');
select pg_temp.ok(exists (select 1 from pricing.log where code = 'M213' and source = 'unit changed from m2'), 'unit change logged');

-- backup job and direct access
select pg_temp.err('select public.crm_prbackup()', 'Backup job only', 'signed-in users cannot call the backup');
select pg_temp.as_user(0);
select pg_temp.ok(jsonb_array_length(public.crm_prbackup() -> 'resources') = 6 and jsonb_array_length(public.crm_prbackup() -> 'log') >= 3, 'backup job reads everything');
select pg_temp.err('select public.crm_prlist()', 'Not signed in', 'not signed in: no library');
set role authenticated;
select pg_temp.err('select * from pricing.resources', 'permission denied', 'no direct reads of the pricing tables');
select pg_temp.err('select public.crm_prbest(''M02'')', 'permission denied', 'internal pricing functions not callable');
select pg_temp.err('select public.crm_prbackup()', 'permission denied', 'signed-in role cannot call the backup job');
reset role;
