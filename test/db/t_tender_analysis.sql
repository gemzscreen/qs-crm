-- v5.2.0 Rate library tender analysis: past BQ lines loaded with the build-ups, tender results read from QS CRM (T number match),
-- winning rates per BQ line (kept on reload), BQ search, top-50 refresh list, rate library health, roles, the backup.
-- Runs after t_buildups.sql (users 1 admin, 2 qs, 3 viewer, 7 Pricing viewer). Synthetic data only.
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

select pg_temp.as_user(2);
-- a past tender workbook: build-ups (with the net amount for the bill) and its priced bill lines
select public.crm_prpastload(jsonb_build_object('tender', 'T98', 'file', 'Priced BQ T98 rev1.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('item', 'i', 'description', 'Sample screed', 'unit', 'm2', 'rate', 8, 'data', jsonb_build_object('bill_qty', 100), 'lines', jsonb_build_array(
    jsonb_build_object('res', 'M10', 'description', 'Sample primer', 'qty', 0.5, 'price', 10, 'amount', 5, 'bill_amount', 500),
    jsonb_build_object('res', 'm20', 'description', 'Sample brick', 'qty', 4, 'price', 0.5, 'amount', 2),
    jsonb_build_object('res', 'Z99', 'description', 'Not in the library', 'qty', 1, 'price', 99, 'amount', 99, 'bill_amount', 9900))),
  jsonb_build_object('item', 'ii', 'description', 'Sample gloss', 'unit', 'm2', 'rate', 3, 'lines', jsonb_build_array(
    jsonb_build_object('res', 'M11', 'description', 'Sample gloss', 'qty', 1, 'price', 12, 'amount', 12, 'bill_amount', 50)))),
  'bq', jsonb_build_array(
    jsonb_build_object('bill', 'B1', 'page', '1', 'item', 'A', 'heading', 'PRELIMINARIES', 'description', 'Sample prelims', 'unit', 'Lump', 'rate', 500, 'amount', 500),
    jsonb_build_object('bill', 'B1', 'page', '1', 'item', 'i', 'heading', 'SAMPLE WORKS', 'description', 'Sample screed 13mm', 'qty', 100, 'unit', 'm2', 'rate', 8, 'amount', 800),
    jsonb_build_object('bill', 'B2', 'page', '2', 'item', 'ii', 'heading', 'SAMPLE WORKS', 'description', 'Sample screed 25mm', 'qty', 10, 'unit', 'm2', 'rate', 9.5, 'amount', 95))));
select pg_temp.ok((select count(*) from pricing.past_bq where tender = 'T98') = 3 and (select count(*) from pricing.past where tender = 'T98') = 2, 'build-ups and BQ lines loaded together');
select pg_temp.ok((select x ->> 'bq' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = '3'
  and (select (x ->> 'bq_sum')::numeric from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 1395, 'tender list shows BQ lines and their sum');
-- a workbook with BQ lines only (internal pricing) loads; one with nothing is refused
select public.crm_prpastload('{"tender":"IP97","file":"IP97.xlsx","kind":"BQ lines","bq":[{"bill":"Page 5","item":"J1","description":"Sample tank","qty":1,"unit":"nr","rate":1000,"amount":1000}]}');
select pg_temp.ok((select x ->> 'kind' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'IP97') = 'BQ lines'
  and (select x ->> 'items' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'IP97') = '0', 'a tender with BQ lines only is listed');
select pg_temp.err('select public.crm_prpastload(''{"tender":"T96","rows":[],"bq":[]}''::jsonb)', 'No priced items', 'a file with nothing priced is refused');

-- the result is entered in QS CRM (Tenders); the rate library reads it by the T number (T098 = T98)
reset role;
insert into public.tenders (arza_no, title, client, status, closing_date, our_sum, winner, winning_sum, diff_pct)
values ('T098', 'Sample toilet upgrade', 'Sample client', 'Lost', now() - interval '20 days', 1395, 'Sample Sdn Bhd', 1200, 16.25);
select pg_temp.as_user(2);
select pg_temp.ok((select x -> 'result' ->> 'winner' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 'Sample Sdn Bhd'
  and (select (x -> 'result' ->> 'winning_sum')::numeric from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 1200
  and (select x -> 'result' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'IP97') = 'null', 'QS CRM result shown on the past tender (T number match, none for IP)');

-- BQ search and winning rates
select pg_temp.ok((public.crm_prbq('{"q":"screed"}') ->> 'total')::int = 2 and (public.crm_prbq('{"q":"screed 25mm"}') ->> 'total')::int = 1
  and (public.crm_prbq('{"tender":"T98"}') ->> 'total')::int = 3 and (public.crm_prbq('{"q":"works t98"}') ->> 'total')::int = 2
  and jsonb_array_length(public.crm_prbq() -> 'lines') = 0, 'BQ lines: by tender, word search over heading and description, nothing without a filter');
select (select id from pricing.past_bq where tender = 'T98' and item = 'i') as bid \gset
select pg_temp.ok((public.crm_prwin(jsonb_build_object('id', :bid, 'win_rate', '6.40', 'win_note', 'from the tender opening')) ->> 'win_diff')::numeric = 25,
  'winning rate saved, our rate 25% above it');
select pg_temp.err('select public.crm_prwin(''{"id":' || :bid || ',"win_rate":-1}''::jsonb)', 'cannot be negative', 'negative winning rate refused');
select pg_temp.ok((select (x ->> 'wins')::int from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 1, 'tender list counts winning rates');
select public.crm_prpastload('{"tender":"T98","file":"rev2.xlsx","rows":[],"bq":[{"bill":"B1","item":"i","description":"Sample screed 13mm","qty":100,"unit":"m2","rate":7.5,"amount":750},{"bill":"B1","item":"A","description":"Sample prelims changed","rate":400,"amount":400}]}');
select pg_temp.ok((select win_rate from pricing.past_bq where tender = 'T98' and item = 'i') = 6.40
  and (select win_note from pricing.past_bq where tender = 'T98' and item = 'i') = 'from the tender opening'
  and (select (x ->> 'win_diff')::numeric from jsonb_array_elements(public.crm_prbq('{"tender":"T98"}') -> 'lines') x where x ->> 'item' = 'i') = 17.2,
  'reloading the tender keeps the winning rate on the same line');
select (select id from pricing.past_bq where tender = 'T98' and item = 'i') as bid \gset
select pg_temp.ok(public.crm_prwin(jsonb_build_object('id', :bid, 'win_rate', '')) -> 'win_rate' = 'null', 'winning rate cleared');
select public.crm_prwin(jsonb_build_object('id', :bid, 'win_rate', 6.4));
-- reload the full T98 again for the refresh list
select public.crm_prpastload(jsonb_build_object('tender', 'T98', 'rows', jsonb_build_array(
  jsonb_build_object('item', 'i', 'data', jsonb_build_object('bill_qty', 100), 'lines', jsonb_build_array(
    jsonb_build_object('res', 'M10', 'description', 'Sample primer', 'amount', 5, 'bill_amount', 500), jsonb_build_object('res', 'm20', 'description', 'Sample brick', 'amount', 2),
    jsonb_build_object('res', 'Z99', 'amount', 99, 'bill_amount', 9900))),
  jsonb_build_object('item', 'ii', 'lines', jsonb_build_array(jsonb_build_object('res', 'M11', 'description', 'Sample gloss', 'amount', 12, 'bill_amount', 50)))),
  'bq', jsonb_build_array(jsonb_build_object('bill', 'B1', 'item', 'i', 'description', 'Sample screed 13mm', 'rate', 8, 'amount', 800))));

-- top-50 refresh list: ranked by the net amount for the bill (else amount x bill qty); codes not in the library left out
select pg_temp.ok((select string_agg(x ->> 'code', ',' order by (x ->> 'rank')::int) from jsonb_array_elements(public.crm_prtop() -> 'rows') x) = 'M10,M20,M11',
  'refresh list ranked by value: M10 500, M20 2 x 100 = 200, M11 50 (Z99 not in the library)');
select pg_temp.ok((select (x ->> 'share')::numeric from jsonb_array_elements(public.crm_prtop() -> 'rows') x where x ->> 'code' = 'M10') = 66.7
  and (public.crm_prtop() ->> 'total')::numeric = 750 and jsonb_array_length(public.crm_prtop('{"n":2}') -> 'rows') = 2, 'share of the total, top N');
select pg_temp.ok((select (x ->> 'refresh')::boolean from jsonb_array_elements(public.crm_prtop() -> 'rows') x where x ->> 'code' = 'M20') is true
  and (select bool_and((x ->> 'refresh')::boolean = (public.crm_prage(r.price_date) <> '' or r.conf = 'C' or public.crm_prbest(r.code) is null))
       from jsonb_array_elements(public.crm_prtop() -> 'rows') x join pricing.resources r on r.code = x ->> 'code'), 'refresh due when stale, Conf. C or no valid quote');

-- health box
select pg_temp.ok((public.crm_prhealth() ->> 'resources')::int = (select count(*) from pricing.resources) and (public.crm_prhealth() ->> 'top')::int = 3
  and (public.crm_prhealth() ->> 'refresh_due')::int = (select count(*) from jsonb_array_elements(public.crm_prtop() -> 'rows') x where (x ->> 'refresh')::boolean)
  and (public.crm_prhealth() ->> 'past_tenders')::int = (select count(*) from (select tender from pricing.past union select tender from pricing.past_bq) k)
  and (public.crm_prhealth() -> 'conf' ->> 'C')::int = (select count(*) from pricing.resources where conf = 'C'), 'health: resources, Conf., refresh due, past tenders');

-- roles
select pg_temp.as_user(3);
select pg_temp.ok((public.crm_prhealth() ->> 'top')::int = 3 and (select x -> 'result' ->> 'winner' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 'Sample Sdn Bhd',
  'Management viewer sees health and results');
select pg_temp.err('select public.crm_prwin(''{"id":1,"win_rate":1}''::jsonb)', 'Read-only account', 'viewer cannot enter winning rates');
select pg_temp.as_user(7);
select pg_temp.ok((public.crm_prbq('{"tender":"T98"}') -> 'lines' -> 0) ? 'rate' and not ((public.crm_prbq('{"tender":"T98"}') -> 'lines' -> 0) ? 'win_rate')
  and (select x -> 'result' ? 'winning_sum' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') is false
  and (select x -> 'result' ->> 'title' from jsonb_array_elements(public.crm_prpast() -> 'tenders') x where x ->> 'tender' = 'T98') = 'Sample toilet upgrade',
  'Pricing viewer sees BQ rates but no tender sums, winners or winning rates');
select pg_temp.err('select public.crm_prpastload(''{"tender":"T1","bq":[{"item":"1","rate":1}]}''::jsonb)', 'Read-only account', 'Pricing viewer cannot load BQ lines');

-- backup, no direct access
select pg_temp.as_user(0);
select pg_temp.ok(jsonb_array_length(public.crm_prbackup() -> 'past_bq') = (select count(*) from pricing.past_bq)
  and (select x ->> 'win_rate' from jsonb_array_elements(public.crm_prbackup() -> 'past_bq') x where x ->> 'tender' = 'T98') = '6.4', 'backup includes past BQ lines with winning rates');
set role authenticated;
select pg_temp.err('select * from pricing.past_bq', 'permission denied', 'no direct reads of BQ lines');
select pg_temp.err('select public.crm_prtender(''T98'')', 'permission denied', 'tender lookup is internal');
reset role;
