-- v5.45.0 rate compare: price index (index figures, yearly %), same work across tenders, adjusted rates, rights. Synthetic data only.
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
select pg_temp.as_user(3);
select pg_temp.err($$select public.crm_rateidxsave('{"name":"X","kind":"pct"}')$$, 'Read-only', 'Management reads only');
select pg_temp.ok((public.crm_rateidx() ->> 'can_write') = 'false', 'Management can open it');
select pg_temp.as_user(2);
select pg_temp.err($$select public.crm_rateidxsave('{"name":"X","kind":"pct","points":[{"period":"2025","value":"3"}]}')$$, 'where the figure', 'a source is needed');
select pg_temp.err($$select public.crm_rateidxsave('{"name":"X","kind":"pct","points":[{"period":"2025","value":"300","source":"sample"}]}')$$, 'looks wrong', 'a typing mistake is caught');
select pg_temp.err($$select public.crm_rateidxsave('{"name":"X","kind":"index","points":[{"period":"25","value":"3","source":"sample"}]}')$$, 'a year', 'period needs a year or month');
select (public.crm_rateidxsave('{"name":"Sample yearly","kind":"pct","is_default":true,"points":[{"period":"2025","value":"10","source":"sample a"},{"period":"2026","value":"0","source":"sample b"}]}') ->> 'id')::bigint as a \gset
select (public.crm_rateidxsave('{"name":"Sample index","kind":"index","points":[{"period":"2025","value":"100","source":"sample"},{"period":"2026-07","value":"125","source":"sample"}]}') ->> 'id')::bigint as b \gset
select pg_temp.err($$select public.crm_rateidxsave('{"name":"sample INDEX","kind":"index"}')$$, 'already', 'one name once');
select pg_temp.ok(public.crm_idxf(:a, '2025-01-01', '2026-06-30') = 1.1 and round(public.crm_idxf(:a, '2025-07-02', '2026-01-01'), 4) = round(power(1.1, 183.0 / 365), 4), 'yearly %: whole year and part of a year');
select pg_temp.ok(public.crm_idxf(:a, '2024-06-01', '2026-01-01') is null and public.crm_idxf(:a, '2026-03-01', '2026-02-01') = 1, 'a missing year gives no figure; nothing is taken back in time');
select pg_temp.ok(public.crm_idxf(:b, '2025-03-05', '2026-12-31') = 1.25 and public.crm_idxf(:b, '2024-03-05', '2026-12-31') is null, 'index: last figure on or before each date');
insert into public.tenders (arza_no, title, client, client_group, status, closing_date) values ('T8801', 'Sample one', 'C', 'JKR', 'Won', '2025-01-01'), ('T8802', 'Sample two', 'C', 'MOE', 'Lost', '2026-02-01'), ('T8803', 'Sample now', 'C', 'JKR', 'Pricing', '2026-12-31'), ('T8804', 'No BQ here', 'C', 'JKR', 'Submitted', '2026-05-01');
insert into public.bq_items (arza_no, bq_set, item_id, bill, heading, description, unit, qty, rate) values
  ('T8801', 'Tendered', 'B2.A', 'B2', '', 'Zinc widget cladding 25mm thick to external walls', 'm2', 10, 20), ('T8802', 'Tendered', 'B1.C', 'B1', '', 'Zinc widget cladding 25mm thick to external walls, painted', 'sqm', 10, 30),
  ('T8802', 'Tendered', 'B1.D', 'B1', '', 'Zinc widget cladding 50mm thick to external walls', 'm2', 10, 99), ('T8802', 'Tendered', 'B1.E', 'B1', '', 'Remove zinc widget cladding 25mm thick to external walls', 'm2', 10, 5),
  ('T8803', 'Tendered', 'B1.A', 'B1', '', 'Zinc widget cladding 25mm thick to external walls', 'm2', 4, 40), ('T8803', 'Tendered', 'B1.B', 'B1', '', 'Zinc widget cladding complete', 'LS', 1, 400);
select public.crm_bench(jsonb_build_object('arza_no', 'T8803', 'series', :a, 'to', '2026-12-31')) as r \gset
select pg_temp.ok((:'r'::jsonb -> 'lines' -> 0 ->> 'n')::int = 2 and (:'r'::jsonb -> 'lines' -> 0 ->> 'min')::numeric = 20 and (:'r'::jsonb -> 'lines' -> 0 ->> 'max')::numeric = 30 and (:'r'::jsonb -> 'lines' -> 0 ->> 'med')::numeric = 25, 'same work only: not the other thickness, not the removal, not our own tender');
select pg_temp.ok((:'r'::jsonb -> 'lines' -> 0 -> 'past' -> 0 ->> 'no') = 'T8802' and (:'r'::jsonb -> 'lines' -> 0 -> 'past' -> 1 ->> 'adj')::numeric = 22 and (:'r'::jsonb -> 'lines' -> 0 ->> 'adj')::numeric = 26, 'newest first; 20.00 of January 2025 is 22.00 today; median of 22 and 30');
select pg_temp.ok((:'r'::jsonb -> 'lines' -> 1 ->> 'n')::int = 0 and (:'r'::jsonb -> 'lines' -> 1 ->> 'ls')::boolean, 'lump sums are not compared');
select pg_temp.ok(:'r'::jsonb -> 'nobq' ? 'T8804' and not :'r'::jsonb -> 'nobq' ? 'T8801', 'submitted tenders without a priced BQ are named');
select pg_temp.ok((public.crm_bench('{"arza_no":"T8803","client":"JKR"}') -> 'lines' -> 0 ->> 'n')::int = 1 and (public.crm_bench('{"arza_no":"T8803","won":true}') -> 'lines' -> 0 ->> 'med')::numeric = 20, 'by client, and won tenders only');
select pg_temp.ok((public.crm_bench('{"arza_no":"T8803","series":0}') -> 'lines' -> 0 ->> 'adj')::numeric = 25 and (public.crm_bench('{"arza_no":"T8803"}') ->> 'series')::bigint = :a, 'no index chosen: rates as they were');
select pg_temp.ok((select rate from public.bq_items where arza_no = 'T8803' and item_id = 'B1.A') = 40, 'our rate is not changed');
select public.crm_rateidxsave(jsonb_build_object('id', :b, 'delete', true));
select pg_temp.ok(not exists (select 1 from public.rate_points where series_id = :b) and jsonb_array_length(public.crm_rateidx() -> 'series') = 1, 'deleted with its figures');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.rate_points', 'select') and not has_function_privilege('anon', 'public.crm_bench(jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.crm_benchpast(text)', 'execute'), 'grants');
rollback;
