-- v5.11.0 Price capture into ASOR, quotes matched to resources, ASOR suppliers for the RFQ queue, set-up check.
-- Runs after t_audit.sql and t_occm_asor.sql (users 1 admin, 2 qs, 3 viewer, 5 / 6 see t_roles.sql, 7 Pricing viewer; resources AU1 cable m B$2, AU2 bracket nos B$3). Synthetic data only.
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

reset role;
insert into public.settings (key, value) values ('fx', '{"USD":{"rate":1.3,"date":"2026-11-06"}}') on conflict (key) do update set value = excluded.value;
create temp table cap (j jsonb);
insert into cap select jsonb_build_object('file', 'sample quote.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('supplier', 'Sample  Cables', 'country', 'Brunei', 'email', 'a@example.com', 'code', 'au1', 'item', 'Cable per metre', 'unit', 'm', 'price', '2.10', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'SAMPLE CABLES', 'code', 'AU1', 'item', 'Cable 100 m', 'unit', 'roll', 'price', 180, 'quote_date', public.crm_today()::text, 'valid_until', (public.crm_today() + 14)::text),
  jsonb_build_object('supplier', 'Sample Cables', 'item', 'Audit bracket heavy', 'unit', 'pcs', 'price', 5, 'currency', 'USD', 'basis', 'FOB Shenzhen', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Sample Cables', 'item', 'Cable per metre', 'code', 'AU1', 'unit', 'M', 'price', 2.1, 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Other Sample', 'code', 'AU2', 'item', 'Bracket', 'unit', 'nos', 'price', 4.5, 'quote_date', (public.crm_today() - 90)::text),
  jsonb_build_object('supplier', '', 'item', '', 'unit', '', 'price', 'abc', 'quote_date', ''),
  jsonb_build_object('supplier', 'Other Sample', 'item', 'Thing', 'unit', 'nos', 'price', 5, 'currency', 'THB', 'code', 'NOPE', 'quote_date', public.crm_today()::text)));
grant select on cap to public;
select pg_temp.as_user(2);
select count(*) q0 from pricing.quotes \gset
create temp table pv as select public.crm_prcapture(j) r from cap;
select pg_temp.ok((select (r ->> 'ok')::int = 4 and (r ->> 'duplicates')::int = 1 and (r ->> 'errors')::int = 2 and (r ->> 'new_suppliers')::int = 2 and not (r ->> 'saved')::boolean from pv), 'preview: 4 to save, 1 repeated row, 2 errors, 2 new suppliers');
select pg_temp.ok((select count(*) from pricing.quotes) = :q0 and not exists (select 1 from pricing.suppliers where name ilike 'sample%cables'), 'the preview saves nothing');
select pg_temp.ok((select r #>> '{rows,1,notes}' like '%priced per roll, AU1 is per m%' and (r #> '{rows,1,change}') = 'null' from pv), 'a price per roll is flagged and not compared with the price per m');
select pg_temp.ok((select (r #>> '{rows,2,price_bnd}')::numeric = 6.5 and r #>> '{rows,2,notes}' like '%from Admin Settings (2026-11-06)%' and r #>> '{rows,2,notes}' like '%not landed%' and r #>> '{rows,2,suggest,0,code}' = 'AU2' from pv), 'USD at the settings rate; FOB flagged; closest resource suggested');
select pg_temp.ok((select (r #>> '{rows,4,change}')::numeric = 50 and r #>> '{rows,4,notes}' like '%big change: +50.0%' and r #>> '{rows,4,notes}' like '%already expired%' from pv), 'price change against ASOR and expired quotes flagged');
select pg_temp.ok((select r #>> '{rows,5,notes}' like '%no supplier name%no item description%no unit%no unit price%no quote date%' and r #>> '{rows,6,notes}' like '%no exchange rate for THB%NOPE is not in ASOR%' from pv), 'errors say what is missing');
create temp table sv as select public.crm_prcapture(j || '{"save":true}') r from cap;
select pg_temp.ok((select (r ->> 'ok')::int = 4 and r #>> '{rows,0,quote_id}' ~ '^C-\d{5}$' from sv) and (select count(*) from pricing.quotes) = :q0 + 4 and (select count(*) from pricing.suppliers where id like 'CS-%') = 2, 'saved: 4 quotes and 2 suppliers with their own numbers');
select pg_temp.ok((select price from pricing.resources where code = 'AU1') = 2 and not exists (select 1 from pricing.quotes where id like 'C-%' and status <> 'Logged'), 'no price is adopted by a capture');
select pg_temp.ok((public.crm_prcapture((select j from cap) || '{"save":true}') ->> 'ok')::int = 0 and (select count(*) from pricing.quotes) = :q0 + 4, 'the same file again saves nothing');
select pg_temp.ok((select string_agg(public.crm_prwhy(q), '|' order by id) from pricing.quotes q where id like 'C-%') like '|per roll, resource is per m|no resource code|expired', 'only the comparable quote is valid');
-- v5.14.1: a full sheet (500 rows without codes, 400 more resources) is checked well inside the 8-second limit, and each row keeps its own suggestions
select pg_temp.ok((select r #> '{rows,0,suggest}' = 'null' and (r #> '{rows,2,suggest,0,unit_ok}') = 'true' and jsonb_array_length(r -> 'rows') = 7 from pv), 'suggestions only on rows without a code, rows stay in order');
begin;
reset role;
insert into pricing.resources (code, name, unit, sort) select 'ZZ' || g, 'Synthetic part number' || g || ' galvanised steel bracket for ceiling board', 'nos', 9000 + g from generate_series(1, 400) g;
select set_config('statement_timeout', '4s', true) is not null as x \gset
create temp table big as select public.crm_prcapture(jsonb_build_object('rows', (select jsonb_agg(jsonb_build_object('supplier', 'Big Sample', 'item', 'number' || g || ' galvanised bracket', 'spec', 'size ' || g, 'unit', 'pcs', 'price', g, 'quote_date', public.crm_today()::text) order by g) from generate_series(1, 500) g))) r;
select pg_temp.ok((select (r ->> 'ok')::int = 500 and r #>> '{rows,41,suggest,0,code}' = 'ZZ42' and r #>> '{rows,399,suggest,0,code}' = 'ZZ400' and jsonb_array_length(r #> '{rows,0,suggest}') = 3 from big), '500 rows checked in one go, each with its closest resources');
rollback;
-- match to resources
select pg_temp.ok((select jsonb_agg(x ->> 'id') @> jsonb_build_array((select r #>> '{rows,2,quote_id}' from sv)) from jsonb_array_elements(public.crm_prunlinked('{}')) x), 'unmatched quotes listed');
select pg_temp.ok((public.crm_prlink(jsonb_build_object('links', jsonb_build_array(jsonb_build_object('id', (select r #>> '{rows,2,quote_id}' from sv), 'code', 'au2')))) ->> 'linked')::int = 1, 'quote matched to a resource');
select pg_temp.ok((select code = 'AU2' and public.crm_prwhy(q) = 'price is FOB Shenzhen, not landed on site' from pricing.quotes q where id = (select r #>> '{rows,2,quote_id}' from sv)), 'a FOB price is still not a price to site');
select pg_temp.err('select public.crm_prlink(''{"links":[{"id":"C-00001","code":"NOPE"}]}''::jsonb)', 'Resource NOPE not found', 'unknown resource refused');
select pg_temp.ok((select jsonb_array_length(public.crm_prsups('{}'))) = (select count(*) from pricing.suppliers), 'ASOR suppliers for the RFQ queue');
select pg_temp.ok((select bool_and(jsonb_array_length(x -> 'items') = (select count(distinct coalesce(nullif(btrim(r.name), ''), btrim(q.item))) from pricing.quotes q left join pricing.resources r on r.code = q.code where q.supplier_id = x ->> 'id'))
  and sum(jsonb_array_length(x -> 'items')) > 0 from jsonb_array_elements(public.crm_prsups('{}')) x), 'each ASOR supplier comes with the items it quoted');
select pg_temp.ok(public.crm_prsups('{}')::text !~ '"(price|amount)"', 'no prices go to the RFQ queue');
select pg_temp.ok((select sum(jsonb_array_length(x -> 'items')) = (select count(distinct (q.supplier_id, btrim(q.item), coalesce(r.name, ''), q.code)) from pricing.quotes q join pricing.suppliers s on s.id = q.supplier_id left join pricing.resources r on r.code = q.code where coalesce(btrim(q.item), '') || coalesce(r.name, '') <> '')
  from jsonb_array_elements(public.crm_supquoted() -> 'asor') x) and public.crm_supquoted()::text !~ '"(price|amount)"', 'v5.36.0: the items each ASOR supplier quoted, for Add suppliers, without prices');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_prcapture((select j from cap))', 'cannot change', 'Management cannot capture');
select pg_temp.err('select public.crm_prlink(''{"links":[{"id":"C-00001","code":""}]}''::jsonb)', 'cannot change', 'Management cannot match quotes');
select pg_temp.err('select public.crm_prsups(''{}''::jsonb)', 'cannot change', 'supplier transfer needs RFQ write');
-- a reload of the masterlist keeps what was captured here
select pg_temp.as_user(1);
begin;
select public.crm_primport('{"replace":true,"tabs":{"resources":[{"code":"M1","name":"x","unit":"m"}],"quotes":[{"id":"Q-1","item":"a"}],"suppliers":[{"id":"SUP-1","name":"b"}]}}') is not null as x \gset
select pg_temp.ok((select count(*) from pricing.quotes where id like 'C-%') = 4 and (select count(*) from pricing.quotes) = 5 and (select count(*) from pricing.suppliers) = 3, 'Replace everything keeps captured quotes and suppliers');
rollback;
-- v5.15.0: sort quotes: package, same item as before, new resource, history only, first price
begin;
reset role;
select pg_temp.as_user(2);
create temp table so as select public.crm_prcapture(jsonb_build_object('save', true, 'file', 'sort.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('supplier', 'Far Prefab Sample', 'country', 'China', 'item', 'Site cabin', 'unit', 'nos', 'price', 4000, 'ref', 'PI-1', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Far Prefab Sample', 'country', 'China', 'item', 'Door for cabin', 'unit', 'nos', 'price', 300, 'ref', 'PI-1', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Far Single Sample', 'country', 'China', 'item', 'One pump 7kW', 'unit', 'nos', 'price', 900, 'ref', 'S-9', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Near Sample', 'country', 'Malaysia', 'item', 'Tie A', 'unit', 'pc', 'price', 1, 'ref', 'N-1', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Near Sample', 'country', 'Malaysia', 'item', 'Tie B', 'unit', 'pc', 'price', 2, 'ref', 'N-1', 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Third Sample', 'item', 'Cable per metre', 'unit', 'm', 'price', 2.4, 'quote_date', public.crm_today()::text),
  jsonb_build_object('supplier', 'Third Sample', 'item', 'Copper coil 1/4"', 'unit', 'roll', 'price', 36, 'new_res', 'Copper coil 6.35mm', 'quote_date', (public.crm_today() - 60)::text),
  jsonb_build_object('supplier', 'Third Sample', 'item', 'Copper coil quarter', 'unit', 'roll', 'price', 38, 'new_res', 'Copper  coil 6.35MM', 'quote_date', (public.crm_today() - 50)::text),
  jsonb_build_object('supplier', 'Third Sample', 'item', 'Spare board', 'unit', 'nos', 'price', 250, 'no_code', 'spare part', 'quote_date', public.crm_today()::text)), 'start', true)) r;
create function pg_temp.sq(t text) returns pricing.quotes language sql as $$ select * from pricing.quotes where item = t and id like 'C-%' order by sort desc limit 1 $$;
select pg_temp.ok((pg_temp.sq('Door for cabin')).data ->> 'Package' = 'Far Prefab Sample PI-1' and public.crm_prwhy(pg_temp.sq('Site cabin')) like 'part of a package%', 'lines of one overseas quotation become a package by themselves');
select pg_temp.ok(public.crm_prloose(pg_temp.sq('One pump 7kW')) and public.crm_prloose(pg_temp.sq('Tie A')), 'one overseas line, or a Malaysian supplier, is not a package');
select pg_temp.ok((pg_temp.sq('Cable per metre')).code = 'AU1', 'an item coded before gets the same code');
select pg_temp.ok((select count(*) from pricing.resources where name ilike 'copper%coil 6.35mm') = 1 and (pg_temp.sq('Copper coil 1/4"')).code = (pg_temp.sq('Copper coil quarter')).code, 'two quotes for the same new resource make it once');
select pg_temp.ok((select price = 38 and conf = 'C' and source like 'higher of 2 quotes (expired)%' and price_date = public.crm_today() - 50 from pricing.resources where name ilike 'copper%coil 6.35mm'), 'first price: higher of 2, one grade lower when expired');
select pg_temp.ok(public.crm_prwhy(pg_temp.sq('Spare board')) = 'history only: spare part' and (select (r ->> 'sorted')::int = 6 and (r #>> '{sort,started}')::int = 1 from so), 'history only; the save says how many were sorted');
select pg_temp.ok((select bool_and(x ->> 'item' not in ('Site cabin', 'Spare board') and x #>> '{propose,action}' is not null) from jsonb_array_elements(public.crm_prunlinked('{}')) x), 'Sort quotes lists only what is left, each with a proposal');
select pg_temp.ok((public.crm_prsort(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('id', (pg_temp.sq('One pump 7kW')).id, 'action', 'new', 'name', 'Pump 7kW', 'per', 2)))) ->> 'new_lines')::int = 1, 'new resource without a first price');
select pg_temp.ok((pg_temp.sq('One pump 7kW')).price = 450 and (pg_temp.sq('One pump 7kW')).data ->> 'Quoted price' = '900' and (select price is null from pricing.resources where name = 'Pump 7kW'), 'a price for several units is converted, no first price unless asked');
select pg_temp.ok((public.crm_prcapture(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('supplier', 'Far Single Sample', 'country', 'China', 'item', 'One pump 7kW', 'unit', 'nos', 'price', 900, 'quote_date', public.crm_today()::text)))) ->> 'duplicates')::int = 1, 'a converted quote is still found as a duplicate');
select pg_temp.ok((public.crm_prsort(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('id', (pg_temp.sq('Site cabin')).id, 'action', 'clear')))) ->> 'cleared')::int = 1, 'cleared');
select pg_temp.ok(public.crm_prloose(pg_temp.sq('Site cabin')), 'a decision can be taken back');
select pg_temp.err('select public.crm_prsort(''{"rows":[{"id":"C-00001","action":"code","code":"NOPE"}]}''::jsonb)', 'NOPE not found', 'unknown resource refused on Sort quotes');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_prsort(''{"rows":[{"id":"C-00001","action":"history"}]}''::jsonb)', 'cannot change', 'Management cannot sort quotes');
select pg_temp.as_user(1);
select public.crm_primport('{"replace":true,"tabs":{"resources":[{"code":"M1","name":"x","unit":"m"}],"quotes":[{"id":"Q-1","item":"a"}],"suppliers":[]}}') is not null as x \gset
select pg_temp.ok((select count(*) from pricing.resources where data ? 'Added from quotes') = 2 and (pg_temp.sq('Door for cabin')).data ? 'Package', 'Replace everything keeps the sorted resources and packages');
rollback;
-- v5.17.0 price check: latest price per supplier in the last 6 months, expired or not, never overseas, package or old prices
begin;
reset role;
delete from pricing.quotes;
insert into pricing.resources (code, name, unit, price, conf) values ('CK1', 'Sample pan suite washdown', 'nos', 100, 'C'), ('CK2', 'Sample pan suite washdown R1', 'nos', 60, 'C'), ('CK3', 'Zinc hinge', 'nos', 10, 'C');
insert into pricing.bu_lines (code, line_no, res, qty) select (select min(code) from pricing.bu), 900 + n, 'CK' || case n when 1 then 1 else 3 end, 1 from generate_series(1, 2) n;
insert into pricing.quotes (id, code, supplier, item, unit, price, quote_date, compliant, status, data) values
  ('CK-1', 'CK3', 'One', 'hinge', 'nos', 4, public.crm_today() - 100, true, 'Logged', '{}'), ('CK-2', 'CK3', 'One', 'hinge', 'nos', 6, public.crm_today() - 50, true, 'Logged', '{}'),
  ('CK-3', 'CK3', 'Two', 'hinge', 'nos', 7, public.crm_today() - 60, true, 'Logged', '{}'), ('CK-4', 'CK3', 'Three', 'hinge', 'nos', 9, public.crm_today() - 300, true, 'Logged', '{}'),
  ('CK-5', 'CK3', 'Four', 'hinge', 'nos', 1, public.crm_today() - 10, true, 'Logged', '{"Price basis":"FOB"}'), ('CK-6', 'CK3', 'Five', 'hinge', 'nos', 1, public.crm_today() - 10, true, 'Logged', '{"Package":"P"}'),
  ('CK-7', 'CK2', 'Two', 'pan', 'nos', 60, public.crm_today() - 40, true, 'Logged', '{}');
select pg_temp.as_user(2);
create temp table ck as select x from jsonb_array_elements(public.crm_prcheck() -> 'rows') x;
select pg_temp.ok((select x ->> 'kind' = 'own' and (x ->> 'recent')::numeric = 7 and (x ->> 'n')::int = 2 and (x ->> 'diff')::numeric = -30 from ck where x ->> 'code' = 'CK3'),
  'same code: One 6 (latest) and Two 7 = higher 7, -30%; old, FOB and package prices left out');
select pg_temp.ok((select x ->> 'kind' = 'alike' and x ->> 'other' = 'CK2' and (x ->> 'recent')::numeric = 60 and (x ->> 'diff')::numeric = -40 from ck where x ->> 'code' = 'CK1'),
  'a similar item under another code is listed to be checked');
select pg_temp.ok((select price from pricing.resources where code = 'CK3') = 10, 'the price check changes no price');
select pg_temp.as_user(0);
select pg_temp.err('select public.crm_prcheck()', 'signed in|permission|not allowed', 'the price check needs a sign-in');
rollback;
-- set-up check
reset role;
insert into public.tenders (arza_no, title, status, closing_date) values ('T972', 'Past closing', 'Pricing', now() - interval '3 days');
select pg_temp.as_user(1);
create temp table hc as select x ->> 'title' t, x ->> 'level' l, x -> 'items' i, x ->> 'detail' d from jsonb_array_elements(public.crm_health('{}') -> 'checks') x;
select pg_temp.ok((select l = 'warn' and i ? 'T972' from hc where t = 'Open tenders past their closing date') and (select i ? 'T972' from hc where t = 'Tenders without a client group'), 'set-up check lists the tenders to fix');
select pg_temp.ok((select count(*) >= 14 and bool_and(l in ('ok', 'info', 'warn')) and bool_and(d is not null) from hc), 'every check has a level and a detail');
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_health(''{}''::jsonb)', 'Only the admin', 'only the admin runs it');

-- v5.35.0: one price sheet to the RFQ and ASOR (crm_rfqsheet)
reset role; select pg_temp.as_user(2);
insert into pricing.resources (code, grp, name, unit, price, conf, price_date) values ('ZS1', 'Test', 'Sheet pipe 25mm', 'm', 4, 'C', '2026-01-05');
select public.crm_saverfq('{"header":{"title":"Sheet test"},"items":[{"description":"UPVC pipe 25mm","qty":"100","unit":"m","res_code":"ZS1"},{"description":"UPVC elbow 25mm","qty":"20","unit":"nos"},{"description":"Solvent cement","qty":"5","unit":"tin"}]}') ->> 'rfq_no' as rno \gset
select public.crm_savesupplier('{"fields":{"name":"Sheet One Trading","country":"BN","zone":1},"categories":[{"code":"PL"}],"contacts":[{"email":"one@example.com"}],"keys":["name:sheet one trading|BN"]}') #>> '{supplier,supplier_id}' as s1 \gset
create temp table sh as select jsonb_build_object('rfq_no', :'rno', 'file', 'sheet.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', '1', 'item', 'PVC pipe 25 mm class D', 'unit', 'm', 'price', 3.5, 'currency', 'B$', 'quote_date', '2026-12-01', 'valid_until', '2027-06-30', 'ref', 'SO-1', 'basis', 'Delivered site'),
  jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', '2', 'item', 'Elbow 25 mm', 'unit', 'pcs', 'price', 0.8, 'quote_date', '2026-12-01', 'valid_until', '2027-06-30', 'ref', 'SO-1', 'no_code', 'test'),
  jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', '3', 'item', 'Solvent cement 1L', 'unit', 'litre', 'price', 6, 'quote_date', '2026-12-01', 'ref', 'SO-1', 'no_code', 'test'),
  jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', 'delivery', 'item', 'Delivery to site', 'unit', 'trip', 'price', 35, 'quote_date', '2026-12-01', 'ref', 'SO-1'),
  jsonb_build_object('supplier', 'Sheet Two Plastics', 'sup', 'new', 'line', '1', 'country', 'Malaysia', 'item', 'uPVC pipe 25mm', 'unit', 'm', 'price', 10, 'currency', 'RM', 'fx', 0.31, 'quote_date', '2026-12-02', 'ref', 'T-9', 'basis', 'Ex-Works'),
  jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', '', 'item', 'Ball valve 25mm', 'unit', 'nos', 'price', 9, 'quote_date', '2026-12-01', 'ref', 'SO-1', 'no_code', 'test'))) j;
grant select on sh to public;
create temp table shp as select public.crm_rfqsheet(j) r from sh;
select pg_temp.ok((select (r ->> 'saved') = 'false' and (r ->> 'errors')::int = 1 and (r ->> 'ok')::int = 4 from shp), 'sheet check: 4 rows for the RFQ, 1 to fix');
select pg_temp.ok((select r #>> '{rows,2,rfq,notes,0}' from shp) ~ 'priced per litre, the RFQ line is per tin', 'another unit: the price per RFQ unit is asked for');
select pg_temp.ok((select r #>> '{rows,0,code}' = 'ZS1' and r #>> '{rows,5,rfq,status}' = 'asor' from shp), 'the RFQ line gives its ASOR code; a row on no line goes to ASOR only');
select pg_temp.ok(not exists (select 1 from public.quotes where rfq_no = :'rno') and not exists (select 1 from pricing.quotes where item = 'PVC pipe 25 mm class D'), 'checking writes nothing');
select pg_temp.ok((select public.crm_rfqsheet(jsonb_set(j, '{rows,4,country}', '""')) #>> '{rows,4,rfq,notes,0}' from sh) = 'choose the country of the new supplier', 'a new supplier needs a country');
select pg_temp.err(format('select public.crm_rfqsheet(%L)', (select j || '{"save":true}' from sh)), '1 row\(s\) still need attention', 'no half save');
update sh set j = jsonb_set(j, '{rows,2,rfq_price}', '"5.50"') || jsonb_build_object('save', true, 'new_suppliers', jsonb_build_object('Sheet Two Plastics', '{"fields":{"name":"Sheet Two Plastics","country":"MY","zone":3},"categories":[{"code":"PL"}],"contacts":[],"keys":["name:sheet two plastics|MY"]}'::jsonb));
create temp table shs as select public.crm_rfqsheet(j) r from sh;
select pg_temp.ok((select (r ->> 'saved') = 'true' and (r ->> 'ok')::int = 5 and (r #>> '{asor,ok}')::int = 6 from shs), 'saved to the RFQ and to ASOR in one go');
select pg_temp.ok((select count(*) = 1 and max(q.quote_ref) = 'SO-1' and max(q.validity) = '2027-06-30' and max(q.delivery_bnd) = 35 and max(q.incoterm) = 'Delivered site' and max(q.file_name) = 'sheet.xlsx' from public.quotes q where rfq_no = :'rno' and supplier_id = :'s1'), 'one quote for the supplier, with its number, validity and delivery cost');
select pg_temp.ok((select jsonb_object_agg(l.line, l.unit_price) = '{"1": 3.5, "2": 0.8, "3": 5.50}'::jsonb from public.quote_lines l join public.quotes q on q.id = l.quote_id where q.rfq_no = :'rno' and q.supplier_id = :'s1'), 'its three lines, the third per tin');
select pg_temp.ok((select count(*) from public.rfq_recipients where rfq_no = :'rno' and status = 'Quoted') = 2 and (select currency = 'MYR' and incoterm = 'Ex-Works' from public.quotes q join public.suppliers s using (supplier_id) where q.rfq_no = :'rno' and s.name = 'Sheet Two Plastics'), 'suppliers land on the send list as Quoted; the new one is in the register');
select pg_temp.ok((select country = 'Brunei' from pricing.suppliers where name = 'Sheet One Trading') and not exists (select 1 from pricing.quotes where data ->> 'RFQ' = :'rno' and data ? 'Package') and public.crm_unit('Bags') = 'bag', 'ASOR gets the country name of the register, so a Brunei quotation is not taken for an overseas package');
select pg_temp.ok((select code = 'ZS1' and price = 3.5 and data ->> 'RFQ' = :'rno' and data ->> 'RFQ supplier' = :'s1' from pricing.quotes where item = 'PVC pipe 25 mm class D'), 'the ASOR quote knows its RFQ');
select pricing_n.n as pq0 from (select count(*) n from pricing.quotes) pricing_n \gset
select pg_temp.err(format('select public.crm_rfqsheet(%L)', (select j from sh)), 'looks like SUP-', 'a new supplier who is in the register already is named, not added twice');
update sh set j = jsonb_set(j, '{rows,4,sup}', to_jsonb((select supplier_id from public.suppliers where name = 'Sheet Two Plastics')));
select public.crm_rfqsheet(j) as r from sh \gset
select pg_temp.ok((:'r'::jsonb #>> '{asor,duplicates}')::int = 6 and (select count(*) from pricing.quotes) = :pq0 and (select count(*) from public.quotes where rfq_no = :'rno') = 2, 'the same sheet again: nothing twice');
update sh set j = jsonb_build_object('rfq_no', :'rno', 'file', 'rev.xlsx', 'save', true, 'rows', jsonb_build_array(jsonb_build_object('supplier', 'Sheet One Trading', 'sup', :'s1', 'line', '1', 'item', 'PVC pipe 25 mm class D', 'unit', 'm', 'price', 3.2, 'quote_date', '2026-12-10', 'valid_until', '2027-06-30', 'ref', 'SO-2', 'basis', 'Delivered site')));
select pg_temp.ok((select public.crm_rfqsheet(j) #>> array['suppliers', :'s1', 'ref'] from sh) = :'rno' || '/' || :'s1' || '/2', 'a new quotation of the same supplier is revision 2');
-- Use this price + Accept takes the ASOR quotes that came with the sheet
select public.crm_rfqdecide(jsonb_build_object('rfq_no', :'rno', 'action', 'use', 'supplier_id', :'s1', 'note', 'lowest', 'proposals', jsonb_build_array(jsonb_build_object('line', 1, 'res_code', 'ZS1', 'new_price', '3.20')))) as r \gset
select count(*) as pq1 from pricing.quotes \gset
select public.crm_ratedecide(jsonb_build_object('id', id, 'decision', 'Accepted')) as r from public.rate_proposals where rfq_no = :'rno' \gset
select pg_temp.ok((select price from pricing.resources where code = 'ZS1') = 3.20
  and (select count(*) from pricing.quotes) = :pq1 and (select status = 'Adopted' and item = 'PVC pipe 25 mm class D' from pricing.quotes where data ->> 'Doc ref no.' = 'SO-2'), 'Accept adopts the quote of the sheet, no second copy');
select pg_temp.err(format('select public.crm_rfqsheet(%L)', (select j from sh)), 'priced', 'a priced RFQ takes no sheet');
select pg_temp.as_user(6);
select pg_temp.err(format('select public.crm_rfqsheet(%L)', (select j from sh)), 'cannot change|Not allowed|Read-only', 'only accounts that may change ASOR load a sheet');
select pg_temp.as_user(2);
delete from public.rate_proposals where rfq_no = :'rno'; delete from pricing.quotes where data ->> 'RFQ' = :'rno' or data ->> 'Doc ref no.' in ('SO-1', 'SO-2', 'T-9'); delete from pricing.log where code = 'ZS1'; delete from pricing.resources where code = 'ZS1';
delete from pricing.suppliers where name like 'Sheet %'; delete from public.rfqs where rfq_no = :'rno'; delete from public.suppliers where name like 'Sheet %';
