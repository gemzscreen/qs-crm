-- v5.40.0 ASOR client schedules of rates (crm_prclient): the MOE tab reads the SOR of the MOE term contract (no copy), search, sections, order, paging,
-- MINDEF / JKR empty until loaded, an ARZA-priced SOR is never shown, rights. Runs after t_review.sql. Synthetic data only.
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
reset role;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset
begin;
update public.tenders set client_group = null where client_group in ('MOE', 'MINDEF', 'JKR');
update public.tenders set client_group = 'MOE' where arza_no = :'tc';
update public.tc_terms set sor_basis = 'Client SOR' where arza_no = :'tc';
delete from public.occm_lines where sor_id in (select id from public.sor_items where arza_no = :'tc');
delete from public.sor_items where arza_no = :'tc';
insert into public.sor_items (arza_no, item_id, section, page, description, unit, rate) values
  (:'tc', 'AB1', 'AB Daywork Schedule', 'SAB/1', 'Labour', 'hour', 8), (:'tc', 'B10', 'B Concretor', 'SB/2', 'Concrete slab', 'm3', 210), (:'tc', 'B2', 'B Concretor', 'SB/1', 'Concrete blinding', 'm3', 180.5),
  (:'tc', 'B2-2', 'B Concretor', 'SB/1', 'Concrete kerb', 'm', null);
select pg_temp.as_user(7);
select public.crm_prclient('{"client":"MOE"}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'all')::int = 4 and :'r'::jsonb ->> 'arza_no' = :'tc', 'Pricing viewer reads the MOE schedule from the MOE term contract');
select pg_temp.ok((select string_agg(x ->> 'item_id', ',' order by o) from jsonb_array_elements(:'r'::jsonb -> 'items') with ordinality e(x, o)) = 'B2,B2-2,B10,AB1', 'natural order: B2, B2-2, B10, then AB');
select pg_temp.ok((select string_agg((x ->> 'section') || '=' || (x ->> 'n'), ',' order by o) from jsonb_array_elements(:'r'::jsonb -> 'sections') with ordinality e(x, o)) = 'B Concretor=3,AB Daywork Schedule=1', 'sections with their item counts');
select pg_temp.ok((:'r'::jsonb -> 'items' -> 0 ->> 'rate')::numeric = 180.5 and :'r'::jsonb -> 'items' -> 1 ->> 'rate' is null, 'rates as stored, no rate stays blank');
select public.crm_prclient('{"client":"moe","q":"concrete sb/1","limit":1,"offset":1}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'total')::int = 2 and jsonb_array_length(:'r'::jsonb -> 'items') = 1 and :'r'::jsonb -> 'items' -> 0 ->> 'item_id' = 'B2-2', 'every word must match; second page');
select public.crm_prclient('{"client":"MOE","q":"b10"}') as r \gset
select pg_temp.ok(:'r'::jsonb -> 'items' -> 0 ->> 'item_id' = 'B10', 'item no. found');
select pg_temp.ok((public.crm_prclient('{"client":"MOE","section":"AB Daywork Schedule"}') ->> 'total')::int = 1, 'one section');
select pg_temp.ok((public.crm_prclient('{"client":"JKR"}') ->> 'all')::int = 0 and (public.crm_prclient('{"client":"MINDEF"}') ->> 'all')::int = 0, 'JKR and MINDEF are empty, never the MOE rates');
select pg_temp.err('select public.crm_prclient(''{"client":"MOH"}'')', 'must be MOE, MINDEF or JKR', 'unknown client refused');
reset role;
update public.sor_items set rate = 185 where arza_no = :'tc' and item_id = 'B2';
select pg_temp.as_user(7);
select pg_temp.ok((public.crm_prclient('{"client":"MOE","q":"b2"}') -> 'items' -> 0 ->> 'rate')::numeric = 185, 'a change under FM shows at once (one copy)');
reset role;
insert into public.tc_terms (arza_no, sor_basis) values (:'tc', 'ARZA-priced SOR') on conflict (arza_no) do update set sor_basis = 'ARZA-priced SOR';
select pg_temp.as_user(7);
select pg_temp.ok((public.crm_prclient('{"client":"MOE"}') ->> 'all')::int = 0, 'an ARZA-priced SOR is not shown as the client''s');
select pg_temp.as_user(5);
select pg_temp.err('select public.crm_prclient(''{"client":"MOE"}'')', 'No access', 'Project engineer has no access');
reset role;
rollback;
select pg_temp.ok(not exists (select 1 from public.sor_items where arza_no = :'tc' and item_id = 'B2-2'), 'test data rolled back');
