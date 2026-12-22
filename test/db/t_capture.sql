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
-- set-up check
reset role;
insert into public.tenders (arza_no, title, status, closing_date) values ('T972', 'Past closing', 'Pricing', now() - interval '3 days');
select pg_temp.as_user(1);
create temp table hc as select x ->> 'title' t, x ->> 'level' l, x -> 'items' i, x ->> 'detail' d from jsonb_array_elements(public.crm_health('{}') -> 'checks') x;
select pg_temp.ok((select l = 'warn' and i ? 'T972' from hc where t = 'Open tenders past their closing date') and (select i ? 'T972' from hc where t = 'Tenders without a client group'), 'set-up check lists the tenders to fix');
select pg_temp.ok((select count(*) >= 14 and bool_and(l in ('ok', 'info', 'warn')) and bool_and(d is not null) from hc), 'every check has a level and a detail');
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_health(''{}''::jsonb)', 'Only the admin', 'only the admin runs it');
