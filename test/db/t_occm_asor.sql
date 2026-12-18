-- v5.8.0 OCCM pricing from ASOR: Rate Library search for a Non-SOR line (resources + quotes + build-ups at net cost), library quotes copied
-- into the OCCM keep their library id, duplicates refused, validity flagged on reload, rights. Runs after t_estimate.sql. Synthetic data only.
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

-- ---------- a library resource with 3 valid quotes and 1 expired ----------
insert into pricing.resources (code, grp, name, unit, price, conf, price_date, source) values
  ('ZQ-GRAB', 'Sanitary', 'Sample stainless grab bar 600mm', 'no', 45, 'A', public.crm_today() - 10, 'sample')
  on conflict (code) do update set price = 45, price_date = public.crm_today() - 10;
delete from pricing.quotes where code = 'ZQ-GRAB';
insert into pricing.quotes (id, supplier, code, item, unit, price, quote_date, valid_until, data) values
  ('ZQ-001', 'Sample Supplier A', 'ZQ-GRAB', 'grab bar', 'no', 40, public.crm_today() - 5, null, '{"Notes":"ex stock"}'),
  ('ZQ-002', 'Sample Supplier B', 'ZQ-GRAB', 'grab bar', 'no', 45, public.crm_today() - 5, null, '{}'),
  ('ZQ-003', 'Sample Supplier C', 'ZQ-GRAB', 'grab bar', 'no', 52, public.crm_today() - 5, null, '{}'),
  ('ZQ-004', 'Sample Supplier D', 'ZQ-GRAB', 'grab bar', 'no', 30, public.crm_today() - 90, public.crm_today() - 1, '{}');

select pg_temp.as_user(2);
select public.crm_occmlib('{"q":"grab sample"}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'resources') = 1 and :'r'::jsonb #>> '{resources,0,code}' = 'ZQ-GRAB'
  and (:'r'::jsonb #>> '{resources,0,best,price}')::numeric = 45 and :'r'::jsonb #>> '{resources,0,best,conf}' = 'A'
  and jsonb_array_length(:'r'::jsonb #> '{resources,0,quotes}') = 4, 'library search: every word, best = median of 3 valid quotes (B$45, Conf. A), all 4 quotes listed');
select pg_temp.ok((:'r'::jsonb #>> '{resources,0,quotes,3,valid}')::boolean = false and :'r'::jsonb #>> '{resources,0,quotes,3,id}' = 'ZQ-004'
  and :'r'::jsonb #>> '{resources,0,quotes,0,note}' = 'ex stock', 'expired quote listed last and flagged not valid; quote notes passed on');
select public.crm_occmlib('{"code":"ZQ-GRAB"}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'resources') = 1 and jsonb_array_length(:'r'::jsonb -> 'buildups') = 0, 'look-up by code');
select public.crm_occmlib('{"q":""}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'resources') = 0, 'empty search returns nothing');
select pg_temp.ok(jsonb_typeof(public.crm_occmlib('{"q":"a"}') -> 'buildups') = 'array', 'build-ups searched too (net cost, no OH&P)');

-- ---------- an OCCM Non-SOR line priced from the library ----------
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0901","scope":"Sample grab bars","building":"Sample block"}'::jsonb)) ->> 'id' as o \gset
select public.crm_occmpricing(jsonb_build_object('id', :'o')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'can_lib')::boolean, 'QS can use the Rate Library from the OCCM screen');
select jsonb_build_array(jsonb_build_object('no', '1.1', 'basis', 'Non-SOR', 'item_ref', 'Non-SOR', 'description', 'Sample grab bar 600mm', 'unit', 'no', 'qty', '4', 'rate', '57',
  'lib_code', 'ZQ-GRAB',
  'build', '[{"ref":"ZQ-GRAB","desc":"Sample stainless grab bar 600mm","unit":"no","qty":"1","rate":"45","lib":"ZQ-GRAB"}]'::jsonb,
  'quotes', '[{"supplier":"Sample Supplier A","ref":"ZQ-001","price":"40","unit":"no","lib_id":"ZQ-001"},
              {"supplier":"Sample Supplier B","ref":"ZQ-002","price":"45","unit":"no","lib_id":"ZQ-002"},
              {"supplier":"Sample Supplier D","ref":"ZQ-004","price":"30","unit":"no","lib_id":"ZQ-004"}]'::jsonb)) as lines \gset
select public.crm_occmprice(jsonb_build_object('id', :'o', 'lines', :'lines'::jsonb)) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{lines,0,lib_code}' = 'ZQ-GRAB' and :'r'::jsonb #>> '{lines,0,build,0,lib}' = 'ZQ-GRAB'
  and :'r'::jsonb #>> '{lines,0,quotes,0,lib_id}' = 'ZQ-001' and (:'r'::jsonb #>> '{tot,nonsor_short}')::int = 0,
  'saved: line linked to ZQ-GRAB, build-up row keeps its library code, quotes keep their library id; 3 quotes = no warning');
select pg_temp.ok((:'r'::jsonb #>> '{lines,0,quotes,0,lib_valid}')::boolean and not (:'r'::jsonb #>> '{lines,0,quotes,2,lib_valid}')::boolean,
  'reload flags the expired library quote (ZQ-004) as no longer valid');
select pg_temp.ok((:'r'::jsonb #>> '{tot,measured}')::numeric = 228, 'Non-SOR 4 no x B$57 = B$228 (the rate stays what QS chose)');
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', jsonb_set(:'lines'::jsonb, '{0,quotes,2,lib_id}', '"ZQ-001"'))),
  'same ASOR quote', 'the same library quote cannot be listed twice on a line');
update pricing.quotes set status = 'Rejected' where id = 'ZQ-002';
select public.crm_occmpricing(jsonb_build_object('id', :'o')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{lines,0,quotes,1,lib_valid}')::boolean and (:'r'::jsonb #>> '{lines,0,quotes,1,price}')::numeric = 45,
  'a quote rejected later in the library is flagged; the OCCM keeps its copy');
update pricing.quotes set status = 'Logged' where id = 'ZQ-002';

-- ---------- rights ----------
select pg_temp.as_user(5);
select pg_temp.err('select public.crm_occmlib(''{"q":"grab"}'')', 'cannot|rate library', 'site cannot search the Rate Library');
select pg_temp.as_user(4);
select pg_temp.ok(jsonb_array_length(public.crm_occmlib('{"q":"grab"}') -> 'resources') = 1, 'PM looks up the library (read)');
select set_config('request.uid', '', false);
delete from pricing.quotes where code = 'ZQ-GRAB'; delete from pricing.resources where code = 'ZQ-GRAB';
