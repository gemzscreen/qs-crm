-- v5.10.0 Audit release: quote reasons and the unit check, best quotes in one pass, BQ matching in batches, one call for the bell.
-- Runs after t_estimate.sql (users 1 admin, 2 qs, 3 viewer, 7 Pricing viewer). Synthetic data only.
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
insert into pricing.resources (code, grp, name, unit, price, conf) values ('AU1', 'Test', 'Audit cable', 'm', 2, 'C'), ('AU2', 'Test', 'Audit bracket', 'nos', 3, 'C'), ('AU3', 'Test', 'Audit no quotes', 'm2', 4, 'C');
insert into pricing.quotes (id, supplier, code, item, unit, price, quote_date, status, compliant) values
  ('Q-90001', 'S1', 'AU1', 'cable 100 m roll', 'roll', 150, public.crm_today(), 'Logged', true),
  ('Q-90002', 'S1', 'AU1', 'cable', 'M', 1.6, public.crm_today(), 'Logged', true),
  ('Q-90003', 'S1', 'AU2', 'bracket', 'pc', 2.5, public.crm_today() - 5, 'Logged', true),
  ('Q-90004', 'S2', 'AU2', 'bracket', 'nos', 2.9, public.crm_today() - 4, 'Logged', true),
  ('Q-90005', 'S3', 'AU2', 'bracket', 'nos', 9, public.crm_today() - 40, 'Logged', true),
  ('Q-90006', 'S3', '', 'loose item', 'nos', 9, public.crm_today(), 'Logged', true),
  ('Q-90007', 'S3', 'AU2', 'bracket', 'nos', 9, public.crm_today(), 'Rejected', true),
  ('Q-90008', 'S3', 'AU2', 'bracket', 'nos', 9, public.crm_today(), 'Logged', false),
  ('Q-90009', 'S3', 'AU2', 'bracket', 'nos', 9, null, 'Logged', true);
select pg_temp.as_user(2);
create temp table qw as select x ->> 'id' id, x ->> 'why' why, (x ->> 'valid')::boolean v from jsonb_array_elements(public.crm_prquotes('{}')) x where x ->> 'id' like 'Q-9000%';
select pg_temp.ok((select why from qw where id = 'Q-90001') = 'per roll, resource is per m' and (select not v from qw where id = 'Q-90001'), 'a price per roll is not a valid quote for a resource per m');
select pg_temp.ok((select bool_and(v and why = '') from qw where id in ('Q-90002', 'Q-90003', 'Q-90004')), 'same unit written differently (M, pc, nos) stays valid');
select pg_temp.ok((select string_agg(why, '|' order by id) from qw where id > 'Q-90004') = 'expired|no resource code|rejected|non-compliant|no quote date', 'every other quote says why it is not valid');
select pg_temp.ok((public.crm_pritem('{"code":"AU1"}') #>> '{resource,best,price}')::numeric = 1.6, 'the best quote leaves the roll price out');
select pg_temp.err('select public.crm_pradopt(''{"code":"AU1","price":150,"conf":"B","quote_id":"Q-90001"}''::jsonb)', 'per roll', 'a quote in another unit cannot be adopted as the price');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_prlist('{}') -> 'resources') x
    where coalesce(x -> 'best', 'null') is distinct from coalesce(public.crm_pritem(jsonb_build_object('code', x ->> 'code')) #> '{resource,best}', 'null')
       or x -> 'quotes' is distinct from public.crm_pritem(jsonb_build_object('code', x ->> 'code')) #> '{resource,quotes}'), 'the list shows the same best quote and quote count as each resource');
select pg_temp.ok((select (x #>> '{best,price}')::numeric = 2.9 and x #>> '{best,n}' = '2' from jsonb_array_elements(public.crm_prlist('{}') -> 'resources') x where x ->> 'code' = 'AU2'), 'two valid quotes: the higher one');

-- BQ matching in batches gives the same suggestions as one call
reset role;
insert into public.tenders (arza_no, title, client_group, status) values ('T971', 'Audit sample', 'MOE', 'Pricing');
select pg_temp.as_user(2);
select pg_temp.ok(not (public.crm_estload(jsonb_build_object('arza_no', 'T971', 'match', false, 'items', (select jsonb_agg(jsonb_build_object('item_id', 'B1.' || g, 'bill', 'B1',
    'description', (array['Audit cable', 'Audit bracket', 'Audit no quotes', 'Nothing alike xyzzy'])[1 + g % 4], 'unit', (array['m', 'nos', 'm2', 'm'])[1 + g % 4], 'qty', 2)) from generate_series(1, 11) g))) ? 'with_hints'),
  'load without matching');
create temp table hb (r jsonb);
insert into hb select public.crm_esthints('{"arza_no":"T971","n":4}');
select pg_temp.ok((select (r ->> 'done')::int = 4 and (r ->> 'lines')::int = 11 from hb), 'the first batch does 4 of 11 lines');
insert into hb select public.crm_esthints(jsonb_build_object('arza_no', 'T971', 'n', 4, 'after', (select max((r ->> 'last')::bigint) from hb)));
insert into hb select public.crm_esthints(jsonb_build_object('arza_no', 'T971', 'n', 4, 'after', (select max((r ->> 'last')::bigint) from hb)));
select pg_temp.ok((select max((r ->> 'done')::int) from hb) = 11, 'three batches finish the BQ');
create temp table h1 as select id, hint from public.est_lines where arza_no = 'T971';
select pg_temp.ok((public.crm_esthints(jsonb_build_object('arza_no', 'T971', 'n', 4, 'after', (select max(id) from h1))) -> 'last') = 'null', 'nothing left after the last line');
select pg_temp.ok((public.crm_esthints('{"arza_no":"T971"}') ->> 'done')::int = 11 and not exists (select 1 from h1 join public.est_lines l using (id) where l.hint <> h1.hint)
  and exists (select 1 from h1 where hint #>> '{res,ref}' = 'AU1'), 'batches and one call give the same suggestions');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_esthints(''{"arza_no":"T971","n":4}''::jsonb)', 'cannot change', 'Management cannot run the matching');

-- the bell in one call: the same answers as the separate calls, by role
select pg_temp.as_user(2);
select pg_temp.ok(public.crm_bell('{}') = jsonb_build_object('tc', public.crm_tcalerts('{}'), 'prog', public.crm_progalerts('{}'), 'mp', public.crm_mpalerts('{}'), 'po', public.crm_poalerts('{}'),
  'val', public.crm_valalerts('{}'), 'cost', public.crm_costalerts('{}'), 'fm', public.crm_fmalerts('{}'), 'pj', public.crm_pjalerts('{}'), 'tn', public.crm_tnalerts('{}'), 'pr', public.crm_pralerts('{}'), 'doc', public.crm_docalerts('{}'), 'site', public.crm_sitealerts('{}'), 'ppm', public.crm_ppmalerts('{}'), 'failed', '[]'::jsonb), 'QS: one call = the ten calls');
select pg_temp.as_user(3);
select pg_temp.ok(not (public.crm_bell('{}') ? 'pr') and public.crm_bell('{}') ? 'tc', 'Management: no library alerts, project alerts yes');
select pg_temp.as_user(7);
select pg_temp.ok(public.crm_bell('{}') = '{"failed": []}', 'Pricing viewer: nothing');
select pg_temp.as_user(0);
select pg_temp.err('select public.crm_bell(''{}''::jsonb)', 'not signed in', 'signed out: refused');
