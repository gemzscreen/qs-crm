-- v5.20.0 fixes of the independent review (23 Dec 2026): units with a raised figure, quotes that cannot become a price, Conf. by supplier, exchange rate,
-- prelims nobody carries, build-up errors, missing quantities, SSOR difference worked out live. Synthetic data only (users 2 qs).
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
create or replace function pg_temp.ln(t text, i text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.crm_est(jsonb_build_object('arza_no', t)) -> 'lines') x where x ->> 'item_id' = i $$;
create or replace function pg_temp.id(t text, i text) returns bigint language sql as $$ select id from public.est_lines where arza_no = t and item_id = i $$;
reset role;
insert into public.tenders (arza_no, title, client, client_group, status) values ('T961', 'Review one', 'Sample', 'JKR', 'Pricing'), ('T962', 'Review two', 'Sample', 'JKR', 'Pricing');
insert into pricing.suppliers (id, name, sort) values ('RV-1', 'Rvw One', 901), ('RV-2', 'Rvw Two', 902), ('RV-3', 'Rvw Three', 903);
insert into pricing.resources (code, name, unit, price, conf, price_date, grp) values ('RV1', 'Rvw sheet', 'm2', 5, 'C', current_date - 10, 'Materials'), ('RV2', 'Rvw pipe', 'm', 7, 'C', current_date - 10, 'Materials'),
  ('RV3', 'Rvw no price', 'nos', null, 'C', null, 'Materials');
insert into pricing.quotes (id, supplier, supplier_id, code, item, unit, price, price_quoted, quote_date, valid_until, status, compliant, data) values
  ('RQ-1', 'Rvw One', 'RV-1', 'RV1', 'a', 'm2', 4, 4, current_date - 100, current_date - 70, 'Logged', true, '{}'), ('RQ-2', 'Rvw One', 'RV-1', 'RV1', 'a', 'm2', 2, 2, current_date, current_date + 30, 'Rejected', true, '{}'),
  ('RQ-3', 'Rvw One', 'RV-1', 'RV1', 'a', 'm2', 2, 2, current_date, current_date + 30, 'Logged', true, '{"Price basis":"EXW Sample"}'), ('RQ-4', 'Rvw One', 'RV-1', 'RV1', 'a', 'm2', 2, 2, current_date, current_date + 30, 'Logged', false, '{}'),
  ('RQ-5', 'Rvw One', 'RV-1', 'RV2', 'a', 'm', 6, 6, current_date - 2, current_date + 30, 'Superseded', true, '{}'), ('RQ-6', 'Rvw One', 'RV-1', 'RV2', 'a', 'm', 9, 9, current_date - 1, current_date + 30, 'Logged', true, '{}'),
  ('RQ-7', ' rvw one', 'RV-1', 'RV2', 'a', 'm', 8, 8, current_date, current_date + 30, 'Logged', true, '{}');
insert into pricing.bu (code, trade, description, unit, sort) values ('RV-A', 'Test', 'Rvw panel fixed', 'm2', 9901), ('RV-B', 'Test', 'Rvw build-up with an unpriced part', 'nos', 9902), ('RV-C', 'Test', 'Rvw build-up on top of the broken one', 'nos', 9903);
insert into pricing.bu_lines (code, line_no, res, kind, description, qty_expr, qty, unit) values ('RV-A', 1, 'RV1', 'Material', 'sheet', '2', 2, 'm2'), ('RV-B', 1, 'RV2', 'Material', 'pipe', '1', 1, 'm'), ('RV-B', 2, 'RV3', 'Material', 'part', '1', 1, 'nos'),
  ('RV-C', 1, 'RV-B', 'Material', 'inner', '1', 1, 'nos');
insert into pricing.sor (code, description, unit, sort, data) values ('RV-A', 'Rvw panel fixed', 'm²', 9901, '{"SSOR comparable (B$)":"20.00","SSOR flag":"Check high","Match":"Direct"}');
select public.crm_prcalc(false, 'review test');

-- 1 units
select pg_temp.ok((select bool_and(public.crm_estunit(a) = b) from (values ('m²', 'm2'), ('M²', 'm2'), ('m³', 'm3'), ('m2', 'm2'), ('m', 'm'), ('Lin.m', 'm'), ('ton', 't'), ('lots', 'ls'), ('sq.m', 'm2'), ('nos.', 'nr')) v(a, b)), 'm² and m³ are not read as m');
select pg_temp.ok(public.crm_unit('lin.m') = 'm' and public.crm_unit('Lots') = 'lot' and public.crm_unit('m²') = 'm2' and public.crm_unit('sets') = 'set', 'the library reads the same units');
select pg_temp.as_user(2);
select public.crm_estload('{"arza_no":"T961","match":"false","items":[{"item_id":"A1","bill":"B1","description":"Panel","unit":"m²","qty":10},{"item_id":"A2","bill":"B1","description":"Broken","unit":"nos","qty":1},{"item_id":"A3","bill":"B1","description":"Rate only","unit":"m2"}]}');
reset role;
select pg_temp.ok(public.crm_estfit(l, 'bu', 'RV-A') = '' and public.crm_estfit(l, 'res', 'RV2') = 'unit differs', 'a line per m² takes the rate per m2 and refuses the price per m') from public.est_lines l where id = pg_temp.id('T961', 'A1');

-- 2 adopting a quote
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_pradopt(''{"code":"RV1","quote_id":"RQ-2","price":2,"conf":"C","note":"x"}'')', 'cannot be used as a price: rejected', 'rejected quote not adopted');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV1","quote_id":"RQ-3","price":2,"conf":"C","note":"x"}'')', 'not landed on site', 'ex-works quote not adopted');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV1","quote_id":"RQ-4","price":2,"conf":"C","note":"x"}'')', 'non-compliant', 'non-compliant quote not adopted');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV2","quote_id":"RQ-5","price":6,"conf":"C","note":"x"}'')', 'superseded', 'superseded quote not adopted');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV1","quote_id":"RQ-1","price":4,"conf":"B"}'')', 'has expired', 'expired quote needs a note');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV1","quote_id":"","source":"x","price":4,"conf":"A"}'')', 'needs quotes from 3', 'Conf. A needs 3 suppliers');
select pg_temp.err('select public.crm_pradopt(''{"code":"RV3","source":"x","price":4,"conf":"B"}'')', 'needs quotes from 1', 'Conf. B needs a quote');
select pg_temp.ok((public.crm_pradopt('{"code":"RV1","quote_id":"RQ-1","price":5,"conf":"B","note":"supplier confirmed by phone"}') ->> 'price_date')::date = current_date - 100, 'the price is as old as its quote');

-- 3 confidence by supplier
reset role;
select pg_temp.ok(b ->> 'n' = '1' and b ->> 'conf' = 'B' and b ->> 'price' = '8.00' and b ->> 'quote_id' = 'RQ-7', 'several quotes of one supplier count once, the newest') from (select public.crm_prbest('RV2') b) z;
insert into pricing.quotes (id, supplier, supplier_id, code, item, unit, price, price_quoted, quote_date, valid_until, status, compliant) values
  ('RQ-8', 'Rvw Two', 'RV-2', 'RV2', 'a', 'm', 10, 10, current_date, current_date + 30, 'Logged', true), ('RQ-9', 'Rvw Three', 'RV-3', 'RV2', 'a', 'm', 12, 12, current_date, current_date + 30, 'Logged', true);
select pg_temp.ok(b ->> 'n' = '3' and b ->> 'conf' = 'A' and b ->> 'price' = '10.00', '3 suppliers: the median, Conf. A') from (select public.crm_prbest('RV2') b) z;
select pg_temp.ok((select bool_and(best = public.crm_prbest(code)) and sum(nq) = (select count(*) from pricing.quotes q where public.crm_prvalid(q)) from public.crm_prbestall()), 'list and single item agree; valid quotes counted');

-- 4 exchange rate
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"RV-1","code":"RV2","currency":"usd","price_quoted":100,"quote_date":"2026-12-01"}'')', 'exchange rate from USD', 'US$ without a rate refused');
select pg_temp.err('select public.crm_prquote(''{"supplier_id":"RV-1","code":"RV2","currency":"MYR","price_quoted":100,"fx":1,"quote_date":"2026-12-01"}'')', 'exchange rate from MYR', 'a rate of 1 refused for RM');
select pg_temp.ok((public.crm_prquote('{"supplier_id":"RV-1","currency":"USD","price_quoted":100,"fx":1.3,"quote_date":"2026-12-01"}') ->> 'price')::numeric = 130, 'with a rate it is converted');
select pg_temp.ok((public.crm_prquote('{"supplier_id":"RV-1","currency":"SGD","price_quoted":100,"quote_date":"2026-12-01"}') ->> 'price')::numeric = 100, 'S$ is 1 to 1');
select pg_temp.ok((public.crm_prquote('{"supplier_id":"RV-1","currency":"USD","price_quoted":100,"price":130,"quote_date":"2026-12-01"}') ->> 'fx')::numeric = 1.3, 'the rate is worked out when both prices are given');

-- 5 build-up errors and missing quantities
reset role;
select pg_temp.ok((select err from pricing.bu where code = 'RV-B') ~ 'has no price' and (select err from pricing.bu where code = 'RV-C') ~ 'build-up RV-B has an error', 'an error shows on the build-ups that use it');
select pg_temp.ok(public.crm_estconf('bu', 'RV-C') = 'C' and public.crm_estconf('bu', 'RV-A') = 'B', 'a build-up inside another one counts with its own resources');
select pg_temp.as_user(2);
select public.crm_estline(jsonb_build_object('arza_no', 'T961', 'id', pg_temp.id('T961', 'A1'), 'ckind', 'bu', 'cref', 'RV-A'));
select public.crm_estline(jsonb_build_object('arza_no', 'T961', 'id', pg_temp.id('T961', 'A2'), 'ckind', 'bu', 'cref', 'RV-C'));
select public.crm_estline(jsonb_build_object('arza_no', 'T961', 'id', pg_temp.id('T961', 'A3'), 'ckind', 'net', 'cnet', 10));
select pg_temp.ok(pg_temp.ln('T961', 'A2') -> 'flags' ? 'build-up error' and not pg_temp.ln('T961', 'A1') -> 'flags' ? 'build-up error', 'the BQ line shows the build-up error');
select public.crm_estcheck('{"arza_no":"T961"}') as c \gset
select pg_temp.ok((:'c'::jsonb ->> 'red')::int = 2 and jsonb_array_length(:'c'::jsonb -> 'block') = 2, 'the check lists both as red');
select pg_temp.err('select public.crm_estsend(''{"arza_no":"T961"}'')', 'build-up with an error; 1 priced line.* no quantity', 'not sent without a reason');
select pg_temp.ok((public.crm_estsend('{"arza_no":"T961","reason":"rate only item, part priced by hand"}') ->> 'lines')::int = 3, 'sent with a reason');
reset role;
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = 'T961' and detail ~ 'Reason: rate only item'), 'the reason is in the log');

-- 6 prelims no line carries
select pg_temp.as_user(2);
select public.crm_estload('{"arza_no":"T962","match":"false","items":[{"item_id":"A1","bill":"B1","description":"Panel","unit":"m2","qty":10},{"item_id":"A2","bill":"B1","description":"Panel two","unit":"m2","qty":10}]}');
select public.crm_estline(jsonb_build_object('arza_no', 'T962', 'id', pg_temp.id('T962', i), 'ckind', 'net', 'cnet', 95, 'skind', 'rate', 'srate', 100)) from unnest(array['A1', 'A2']) i;
select public.crm_estprelims('{"arza_no":"T962","mode":"spread","items":[{"item":"P1","description":"Site","unit":"sum","qty":1,"rate":500}]}');
select public.crm_estcheck('{"arza_no":"T962"}') -> 'block' as b \gset
select pg_temp.ok(jsonb_array_length(:'b'::jsonb) = 2 and :'b' ~ 'not in any rate' and :'b' ~ 'below our cost', 'prelims in no rate and a price below cost are listed');
select pg_temp.err('select public.crm_estsend(''{"arza_no":"T962"}'')', 'not in any rate', 'not sent without a reason');
select public.crm_estline(jsonb_build_object('arza_no', 'T962', 'id', pg_temp.id('T962', 'A2'), 'skind', ''));
select pg_temp.ok(public.crm_estcheck('{"arza_no":"T962"}') -> 'block' = '[]' and (public.crm_estsend('{"arza_no":"T962"}') ->> 'lines')::int = 2, 'one cost-based line carries the prelims: nothing to stop it');

-- 7 SSOR difference today
reset role;
select pg_temp.ok(f ->> 'ssor' = '20.00' and (f ->> 'vs')::numeric = round((select rate from pricing.bu where code = 'RV-A') / 20 * 100 - 100, 1) and f ->> 'flag' = 'Verify low', 'SSOR difference and flag follow today''s rate, not the import')
  from (select public.crm_prfigs('RV-A') -> 'RV-A' f) z;
select pg_temp.err('set role authenticated; select public.crm_estblock(''T961'', ''[]'')', 'permission denied', 'crm_estblock is internal');
reset role;
