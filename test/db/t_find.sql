-- v5.53.0 search: what each account finds, the exact number first, no amounts. Synthetic data only.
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
begin;
select pg_temp.as_user(6);
select pg_temp.err($$select public.crm_bench('{}')$$, 'cannot open', 'Procurement cannot open it');
create or replace function pg_temp.f(q text) returns jsonb language sql as $$ select public.crm_find(jsonb_build_object('q', q)) $$;
create or replace function pg_temp.k(q text) returns text language sql as $$ select coalesce(string_agg(distinct x ->> 'k', ',' order by x ->> 'k'), '') from jsonb_array_elements(pg_temp.f(q)) x $$;
select pg_temp.as_user(2);
insert into docs (arza_no, kind, no, title, money) values ('P04', 'Letter', 'ZZF-1', 'Zzfind letter', false), ('P04', 'Letter', 'ZZF-2', 'Zzfind priced letter', true), (null, 'Certificate', 'ZZF-3', 'Zzfind company paper', false);
insert into pricing.resources (code, name, unit) values ('ZZ.01', 'Zzfind cement bag', 'bag'); insert into suppliers (supplier_id, name, country, specialty) values ('SUP-9901', 'Zzfind Trading', 'BN', 'cement');
select pg_temp.ok(pg_temp.f('z') = '[]' and pg_temp.f('') = '[]', 'two letters at least'); select pg_temp.ok(pg_temp.f('p04') #>> '{0,no}' = 'P04' and pg_temp.f('P06') #>> '{0,go}' = 'proj:P06' and pg_temp.f('P11') #>> '{0,go}' = 'fmt:P11:contract', 'a project by its number, first');
select pg_temp.ok(pg_temp.k('zzfind') = 'ASOR price,Document,Supplier' and jsonb_array_length(pg_temp.f('zzfind')) = 5, 'QS finds all kinds'); select pg_temp.ok(pg_temp.k('cement zzfind') = 'ASOR price,Supplier', 'every word must be there, in any order');
select pg_temp.ok(pg_temp.f('zzfind')::text !~* '"(price|rate|amount|total)"', 'no amounts'); select pg_temp.ok(pg_temp.f('claim') = '[]' or pg_temp.f('claim') #>> '{0,k}' = 'FM claim', 'claims by the word claim');
select pg_temp.as_user(5); select pg_temp.ok(pg_temp.k('zzfind') = 'Document' and jsonb_array_length(pg_temp.f('zzfind')) = 1, 'a project engineer: the document of the own project without amounts, no supplier, no price');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(pg_temp.f('claim')) x where x ->> 'k' = 'FM claim') and not exists (select 1 from jsonb_array_elements(pg_temp.f('t9')) x where x ->> 'k' = 'Tender'), 'and no claims or tenders');
select pg_temp.as_user(6); select pg_temp.ok(pg_temp.k('zzfind') = 'ASOR price,Supplier', 'Procurement: prices and suppliers');
select pg_temp.as_user(7); select pg_temp.ok(pg_temp.k('zzfind') = 'ASOR price', 'Pricing viewer: ASOR only'); select pg_temp.as_user(0); select pg_temp.err($q$select pg_temp.f('zzfind')$q$, 'sign', 'nobody signed in');
rollback;
