-- v5.1.0 Rate library build-ups: the spreadsheet formula evaluator (keys, ROUNDUP, PI, ^, no integer division, nothing else runs),
-- Outputs keys that use other keys, Labour & Plant man-day / plant / staff rates feeding the L / P resources, build-ups (sub-analyses at
-- their direct cost used, sub-contract override, overhead / profit default and override, fixed one-off lines, a bad formula keeping the
-- imported quantity, circular build-ups), the load check against the sheet's rates, recalculation when a price / output / labour input /
-- the mark-up changes, the 15% moved flag and its check, ARZA SOR following the build-ups, editing build-ups, past tender build-ups and
-- promoting one, roles, the backup. Runs after t_pricing.sql (users 1 admin, 2 qs, 3 viewer, 7 Pricing viewer). Synthetic data only.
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
create or replace function pg_temp.rate(c text) returns numeric language sql as $$ select rate from pricing.bu where code = c $$;

-- the evaluator
select pg_temp.ok(public.crm_prxl('1/8', '{}') = 0.125 and public.crm_prxl('=1/k_X', '{"X":8}') = 0.125, '1/8 is 0.125 (no integer division), k_ prefix read');
select pg_temp.ok(public.crm_prxl('(ROUNDUP(BN_L/WALL_SP,0)+1)*0.6', '{"BN_L":2.5,"WALL_SP":1.2}') = 2.4, 'ROUNDUP as in the sheet');
select pg_temp.ok(public.crm_prxl('ROUNDDOWN(2.79,1)+ROUND(1.005,2)', '{}') = 3.71 and public.crm_prxl('MAX(1,2,3)-MIN(4,5)', '{}') = -1, 'ROUNDDOWN, ROUND, MAX, MIN');
select pg_temp.ok(round(public.crm_prxl('PI()/4*(D^2)', '{"D":10}'), 4) = 78.5398 and public.crm_prxl('2^3', '{}') = 8, 'PI() and powers');
select pg_temp.ok(public.crm_prxl('k_A*(1+k_W)', '{"A":10,"W":0.05}') = 10.5 and public.crm_prxl('A_LAB*(1/B_OUT+2/C_OUT)', '{"A_LAB":0.5,"B_OUT":4,"C_OUT":8}') = 0.25, 'keys with underscores and brackets');
select pg_temp.ok(public.crm_prxl('X', '{"X":-2}') * 3 = -6 and public.crm_prxl('1-X', '{"X":-2}') = 3, 'negative key values keep their sign');
select pg_temp.err('select public.crm_prxl(''FOO*2'', ''{}'')', 'unknown key FOO', 'unknown key refused');
select pg_temp.err('select public.crm_prxl(''1); select pg_sleep(1); --'', ''{}'')', 'not a formula|unknown key', 'SQL injection refused');
select pg_temp.err('select public.crm_prxl(''pg_sleep(1)'', ''{}'')', 'not a formula', 'other functions refused');
select pg_temp.err('select public.crm_prxl(''Resources!D7*2'', ''{}'')', 'not a formula|unknown key', 'cell references refused');
select pg_temp.err('select public.crm_prxl(''1/X'', ''{"X":0}'')', 'division by zero', 'division by zero reported');

-- a second load with build-ups, Outputs, Labour & Plant and settings (replace)
select jsonb_build_object('file', 'Masterlist v4 export.xlsx', 'replace', true, 'tabs', jsonb_build_object(
  'resources', jsonb_build_array(
    jsonb_build_object('code', 'M10', 'grp', 'MATERIALS', 'name', 'Primer', 'unit', 'litre', 'price', 10, 'conf', 'B', 'price_date', public.crm_today()::text),
    jsonb_build_object('code', 'M11', 'grp', 'MATERIALS', 'name', 'Gloss', 'unit', 'litre', 'price', 12, 'conf', 'B', 'price_date', public.crm_today()::text),
    jsonb_build_object('code', 'M20', 'grp', 'MATERIALS', 'name', 'Brick', 'unit', 'nr', 'price', 0.5, 'conf', 'C', 'price_date', public.crm_today()::text),
    jsonb_build_object('code', 'L01', 'grp', 'LABOUR', 'name', 'Skilled tradesman', 'unit', 'day', 'price', 36.21, 'conf', 'B', 'price_date', public.crm_today()::text),
    jsonb_build_object('code', 'P01', 'grp', 'PLANT', 'name', 'Breaker', 'unit', 'day', 'price', 1, 'conf', 'B', 'price_date', public.crm_today()::text)),
  'sor', jsonb_build_array(jsonb_build_object('code', 'SUB-PG', 'trade', 'Sub-analyses', 'description', 'Gloss system', 'unit', 'm2', 'net_cost', 1, 'all_in', 1),
    jsonb_build_object('code', 'WL-001', 'trade', 'Walls', 'description', 'Wall', 'unit', 'm2', 'net_cost', 1, 'all_in', 1)),
  'outputs', jsonb_build_array(
    jsonb_build_object('key', 'PRIMER_L', 'grp', 'PAINT', 'parameter', 'Primer per m2', 'unit', 'litre', 'expr', '0.1'),
    jsonb_build_object('key', 'RATIO', 'grp', 'PAINT', 'parameter', 'Gloss per m2', 'unit', 'litre', 'expr', 'COATS*L_COAT'),
    jsonb_build_object('key', 'COATS', 'grp', 'PAINT', 'parameter', 'Coats', 'unit', 'nr', 'expr', '2'),
    jsonb_build_object('key', 'L_COAT', 'grp', 'PAINT', 'parameter', 'Litres per coat', 'unit', 'litre', 'expr', '0.08'),
    jsonb_build_object('key', 'PAINT_OUT', 'grp', 'PAINT', 'parameter', 'Painter output', 'unit', 'm2/day', 'expr', '15'),
    jsonb_build_object('key', 'BN_L', 'grp', 'BENCH', 'parameter', 'Bench length', 'unit', 'm', 'expr', '2.5'),
    jsonb_build_object('key', 'WALL_SP', 'grp', 'BENCH', 'parameter', 'Wall spacing', 'unit', 'm', 'expr', '1.2'),
    jsonb_build_object('key', 'AREA', 'grp', 'BENCH', 'parameter', 'Wall area', 'unit', 'm2', 'expr', '(ROUNDUP(k_BN_L/k_WALL_SP,0)+1)*0.6'),
    jsonb_build_object('key', 'LOOP_A', 'grp', 'BAD', 'parameter', 'circular', 'unit', '', 'expr', 'LOOP_B+1'),
    jsonb_build_object('key', 'LOOP_B', 'grp', 'BAD', 'parameter', 'circular', 'unit', '', 'expr', 'LOOP_A+1')),
  'lp_params', jsonb_build_array(
    jsonb_build_object('key', 'WDW', 'section', 'A', 'label', 'Working days per week', 'unit', 'days', 'value', 5),
    jsonb_build_object('key', 'HPD', 'section', 'A', 'label', 'Hours per day', 'unit', 'hours', 'value', 8.8),
    jsonb_build_object('key', 'PHD', 'section', 'A', 'label', 'Public holidays', 'unit', 'days', 'value', 15),
    jsonb_build_object('key', 'ALD', 'section', 'A', 'label', 'Annual leave', 'unit', 'days', 'value', 7),
    jsonb_build_object('key', 'SKD', 'section', 'A', 'label', 'Sick leave', 'unit', 'days', 'value', 3),
    jsonb_build_object('key', 'MDH', 'section', 'A', 'label', 'Hours in a man-day', 'unit', 'hours', 'value', 8),
    jsonb_build_object('key', 'ACC', 'section', 'B', 'label', 'Accommodation', 'unit', 'B$/month', 'value', 50),
    jsonb_build_object('key', 'TRN', 'section', 'B', 'label', 'Transport', 'unit', 'B$/month', 'value', 30),
    jsonb_build_object('key', 'DSL', 'section', 'E', 'label', 'Diesel', 'unit', 'B$/litre', 'value', 0.30)),
  'lp_items', jsonb_build_array(
    jsonb_build_object('code', 'L01', 'kind', 'L', 'name', 'Skilled tradesman', 'a', 700, 'c', 0, 'rate', 36.21),
    jsonb_build_object('code', 'ST1', 'kind', 'ST', 'name', 'Site supervisor', 'a', 1500, 'b', 100, 'c', 0.105, 'rate', 1757.5),
    jsonb_build_object('code', 'P01', 'kind', 'P', 'name', 'Breaker', 'a', 60, 'fuel', 'DSL', 'litres', 20, 'wear', 2, 'rate', 68)),
  'settings', jsonb_build_object('oh', 0.05, 'pr', 0.05, 'price_base', 'Test 2026'),
  'bu', jsonb_build_array(
    jsonb_build_object('code', 'SUB-PG', 'trade', 'Sub-analyses', 'description', 'Gloss system', 'unit', 'm2', 'rate', 5.88, 'lines', jsonb_build_array(
      jsonb_build_object('res', 'M10', 'kind', 'Material', 'description', 'Primer', 'qty_expr', 'k_PRIMER_L', 'qty', 0.1, 'unit', 'litre', 'price', 10),
      jsonb_build_object('res', 'M11', 'kind', 'Material', 'description', 'Gloss', 'qty_expr', 'k_RATIO', 'qty', 0.16, 'unit', 'litre', 'price', 12),
      jsonb_build_object('res', 'L01', 'kind', 'Labour', 'description', 'Painter', 'qty_expr', '1/k_PAINT_OUT', 'qty', 0.0667, 'unit', 'day', 'price', 36.21))),
    jsonb_build_object('code', 'WL-001', 'trade', 'Walls', 'description', 'Wall', 'unit', 'm2', 'oh', 0.10, 'rate', 32.17, 'lines', jsonb_build_array(
      jsonb_build_object('res', 'SUB-PG', 'kind', 'Sub-analysis', 'description', 'Gloss', 'qty_expr', 'AREA', 'qty', 2.4, 'unit', 'm2'),
      jsonb_build_object('res', 'M20', 'kind', 'Material', 'description', 'Bricks', 'qty_expr', '10*(1+0.05)', 'qty', 10.5, 'unit', 'nr'),
      jsonb_build_object('res', 'P01', 'kind', 'Plant', 'description', 'Breaker', 'qty_expr', '0.1', 'unit', 'day'),
      jsonb_build_object('res', '', 'kind', 'Allowance', 'description', 'Sundries', 'qty_expr', '1', 'unit', 'item', 'price', 3))),
    jsonb_build_object('code', 'TI-001', 'trade', 'Tiling', 'description', 'Tiling by sub-contractor', 'unit', 'm2', 'subcon', 50, 'rate', 55.13, 'lines', jsonb_build_array(
      jsonb_build_object('res', 'M20', 'kind', 'Material', 'qty_expr', '1'))),
    jsonb_build_object('code', 'BAD-001', 'trade', 'Test', 'description', 'Bad formula', 'unit', 'm', 'rate', 9.99, 'lines', jsonb_build_array(
      jsonb_build_object('res', 'M20', 'kind', 'Material', 'qty_expr', 'FOO*2', 'qty', 3))),
    jsonb_build_object('code', 'CY-001', 'description', 'Circular 1', 'unit', 'm', 'lines', jsonb_build_array(jsonb_build_object('res', 'CY-002', 'qty_expr', '1'))),
    jsonb_build_object('code', 'CY-002', 'description', 'Circular 2', 'unit', 'm', 'lines', jsonb_build_array(jsonb_build_object('res', 'CY-001', 'qty_expr', '1')))))
)::text as load2 \gset
select pg_temp.as_user(2);
select public.crm_primport(:'load2'::jsonb) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'build_ups')::int = 6 and (:'r'::jsonb ->> 'outputs')::int = 10 and (:'r'::jsonb ->> 'lp_items')::int = 3, 'load: 6 build-ups, 10 Outputs keys, 3 Labour & Plant items');

-- Outputs and Labour & Plant
select pg_temp.ok((select value from pricing.outputs where key = 'RATIO') = 0.16 and (select value from pricing.outputs where key = 'AREA') = 2.4, 'Outputs keys that use other keys (listed before them)');
select pg_temp.ok((select err from pricing.outputs where key = 'LOOP_A') ~ 'circular', 'circular Outputs keys flagged');
select pg_temp.ok((select rate from pricing.lp_items where code = 'L01') = 36.21, 'man-day = (700 + on-costs 80 + 0) x 12 / (235 days x 8.8 h) x 8 h = 36.21');
select pg_temp.ok((select rate from pricing.lp_items where code = 'P01') = 68.00 and (select price from pricing.resources where code = 'P01') = 68.00,
  'plant all-in = 60 + 20 L x 0.30 + 2 = 68.00, written to resource P01');
select pg_temp.ok((select rate from pricing.lp_items where code = 'ST1') = 1757.50, 'site staff = 1,500 + 100 + 10.5% SPK = 1,757.50');
select pg_temp.ok(not exists (select 1 from pricing.log where code = 'P01'), 'a load writes no price-log lines for L / P prices');

-- build-ups
select pg_temp.ok(pg_temp.rate('SUB-PG') = 5.88 and (select round(used, 3) from pricing.bu where code = 'SUB-PG') = 5.334,
  'SUB-PG: 0.1 x 10 + 0.16 x 12 + 36.21 / 15 = 5.334, + 5% OH + 5% profit = 5.88');
select pg_temp.ok(pg_temp.rate('WL-001') = 32.17, 'WL-001: sub-analysis at its direct cost used (2.4 x 5.334) + bricks + plant + fixed sundries, OH 10% override = 32.17');
select pg_temp.ok((select fixed_price from pricing.bu_lines where code = 'WL-001' and line_no = 4) = 3 and (select fixed_price from pricing.bu_lines where code = 'SUB-PG' and line_no = 1) is null,
  'a line price is fixed only for a code outside the library');
select pg_temp.ok(pg_temp.rate('TI-001') = 55.13, 'sub-contract quote 50 replaces the build-up: 50 x 1.05 x 1.05 = 55.13');
select pg_temp.ok(pg_temp.rate('BAD-001') = 1.65 and (select err from pricing.bu where code = 'BAD-001') ~ 'unknown key FOO.*imported quantity kept',
  'a formula the library cannot work out keeps the imported quantity and is flagged');
select pg_temp.ok((select err from pricing.bu where code = 'CY-001') ~ '^circular' and pg_temp.rate('CY-001') is null, 'circular build-ups flagged, no rate');
select pg_temp.ok((select all_in from pricing.sor where code = 'SUB-PG') = 5.88 and (select net_cost from pricing.sor where code = 'SUB-PG') = 5.33
  and (select all_in from pricing.sor where code = 'WL-001') = 32.17, 'ARZA SOR follows the build-ups (net cost = direct cost used)');
select pg_temp.ok((:'r'::jsonb -> 'check' ->> 'checked')::int = 4 and (:'r'::jsonb -> 'check' ->> 'same')::int = 3
  and :'r'::jsonb -> 'check' -> 'differ' -> 0 ->> 'code' = 'BAD-001', 'load check: 3 of 4 sheet rates reproduced, the bad one listed');
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'check' -> 'lp_differ') = 0, 'load check: Labour & Plant rates match the sheet');
select pg_temp.ok(not exists (select 1 from pricing.bu where moved_from is not null), 'a load flags nothing');

-- reading
select pg_temp.as_user(7);
select pg_temp.ok(jsonb_array_length(public.crm_prbus() -> 'bu') = 6 and (public.crm_prbus() -> 'settings' ->> 'oh')::numeric = 0.05, 'Pricing viewer reads the build-ups');
select pg_temp.ok(jsonb_array_length(public.crm_prbu('{"code":"WL-001"}') -> 'lines') = 4 and public.crm_prbu('{"code":"SUB-PG"}') -> 'used_in' = '["WL-001"]',
  'one build-up: its lines and where it is used');
select pg_temp.ok(public.crm_prbu('{"code":"WL-001"}') -> 'lines' -> 0 ->> 'src' = 'build-up' and public.crm_prbu('{"code":"WL-001"}') -> 'lines' -> 3 ->> 'src' = 'fixed', 'line sources');
select pg_temp.err('select public.crm_prbusave(''{"code":"XX-001"}''::jsonb)', 'Read-only account', 'Pricing viewer cannot edit build-ups');
select pg_temp.err('select public.crm_proutput(''{"key":"COATS","expr":"3"}''::jsonb)', 'Read-only account', 'Pricing viewer cannot change Outputs');
select pg_temp.err('select public.crm_pralerts()', 'Read-only account', 'the bell alerts are for QS / admin');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_prack(''{"all":true}''::jsonb)', 'Read-only account', 'Management cannot clear flags');

-- adopting a price recalculates; > 15% is flagged
select pg_temp.as_user(2);
select public.crm_pradopt('{"code":"M10","price":20,"conf":"A","source":"test quote","note":"test"}') as a \gset
select pg_temp.ok(pg_temp.rate('SUB-PG') = 6.98 and pg_temp.rate('WL-001') = 34.94, 'primer 10 -> 20: SUB-PG 5.88 -> 6.98, WL-001 32.17 -> 34.94');
select pg_temp.ok((:'a'::jsonb -> 'calc' ->> 'moved')::int = 1 and (select moved_from from pricing.bu where code = 'SUB-PG') = 5.88
  and (select moved_from from pricing.bu where code = 'WL-001') is null, 'SUB-PG +18.7% flagged (from 5.88), WL-001 +8.6% not');
select pg_temp.ok((public.crm_pralerts() ->> 'moved')::int = 1 and public.crm_pralerts() ->> 'first_moved' = 'SUB-PG' and (public.crm_pralerts() ->> 'errors')::int = 3, 'bell: 1 moved, 3 with errors');
select pg_temp.ok((select all_in from pricing.sor where code = 'SUB-PG') = 6.98, 'ARZA SOR updated');
select public.crm_prack('{"code":"SUB-PG"}');
select pg_temp.ok((select moved_from from pricing.bu where code = 'SUB-PG') is null and (select base_rate from pricing.bu where code = 'SUB-PG') = 6.98, 'checked: 6.98 is the new base');

-- an output change
select public.crm_proutput('{"key":"PAINT_OUT","expr":"10"}');
select pg_temp.ok(pg_temp.rate('SUB-PG') = 8.31 and (select moved_from from pricing.bu where code = 'SUB-PG') = 6.98, 'painter output 15 -> 10: SUB-PG 8.31, flagged from 6.98');
select pg_temp.ok(exists (select 1 from pricing.log where code = 'PAINT_OUT' and old_price = 15 and new_price = 10), 'output change logged');
select pg_temp.err('select public.crm_proutput(''{"key":"COATS","expr":"FOO+1"}''::jsonb)', 'unknown key FOO', 'an output formula must work out');
select pg_temp.err('select public.crm_proutput(''{"key":"COATS","expr":"RATIO*2"}''::jsonb)', 'circular|cannot be worked out|unknown key', 'an output cannot use itself through another key');
select pg_temp.ok((select value from pricing.outputs where key = 'COATS') = 2, 'refused change rolled back');
select pg_temp.err('select public.crm_proutput(''{"key":"PAINT_OUT","delete":true}''::jsonb)', 'still used', 'a key in use cannot be deleted');
select public.crm_proutput('{"key":"NEW_K","new":true,"expr":"COATS*3","parameter":"Test key"}');
select pg_temp.ok((select value from pricing.outputs where key = 'NEW_K') = 6, 'new key from another key');

-- Labour & Plant inputs
select public.crm_prlpsave('{"param":{"key":"ACC","value":70}}');
select pg_temp.ok((select price from pricing.resources where code = 'L01') = 37.14 and exists (select 1 from pricing.log where code = 'L01' and new_price = 37.14 and source = 'Labour & Plant build-up'),
  'on-cost 50 -> 70: L01 = 800 x 12 / 2,068 x 8 = 37.14, logged');
select public.crm_prlpsave('{"item":{"code":"P01","a":70,"fuel":"DSL","litres":20,"wear":2}}');
select pg_temp.ok((select price from pricing.resources where code = 'P01') = 78.00, 'plant hire 60 -> 70: P01 78.00');
select pg_temp.err('select public.crm_prlpsave(''{"item":{"code":"P01","a":70,"fuel":"LPG"}}''::jsonb)', 'not on the fuel list', 'unknown fuel refused');

-- the mark-up
select public.crm_prsettings('{"oh":0.06,"pr":0.04}');
select pg_temp.ok((public.crm_prset() ->> 'oh')::numeric = 0.06 and pg_temp.rate('TI-001') = 55.12, 'mark-up 6% + 4%: TI-001 50 x 1.06 x 1.04 = 55.12');
select pg_temp.err('select public.crm_prsettings(''{"oh":6,"pr":4}''::jsonb)', 'fractions', 'percent typed as whole numbers refused');

-- editing build-ups
select pg_temp.err('select public.crm_prbusave(''{"code":"BW-009","new":true,"description":"x","unit":"m2","lines":[{"res":"M20","qty_expr":"FOO"}]}''::jsonb)', 'Line 1: unknown key FOO', 'bad formula refused with its line');
select pg_temp.err('select public.crm_prbusave(''{"code":"BW-009","new":true,"description":"x","unit":"m2","lines":[{"res":"Z99","qty_expr":"1"}]}''::jsonb)', 'not a resource or a build-up', 'unknown code without a fixed price refused');
select pg_temp.err('select public.crm_prbusave(''{"code":"bad code","new":true}''::jsonb)', 'not a build-up code', 'code format');
select pg_temp.err('select public.crm_prbusave(''{"code":"SUB-PG","new":true,"description":"x","unit":"m2","lines":[{"res":"M20","qty_expr":"1"}]}''::jsonb)', 'already exists', 'duplicate code refused');
select pg_temp.err('select public.crm_prbusave(''{"code":"BW-009","new":true,"description":"x","unit":"m2","oh":5,"lines":[{"res":"M20","qty_expr":"1"}]}''::jsonb)', 'fractions', 'overhead as a fraction');
select public.crm_prbusave('{"code":"BW-009","new":true,"trade":"Brickwork","description":"Half-brick wall","unit":"m2","lines":[{"res":"M20","kind":"Material","qty_expr":"NEW_K*10"},{"res":"SUB-PG","qty_expr":"2"}]}');
select pg_temp.ok(pg_temp.rate('BW-009') = round((60 * 0.5 + 2 * (select used from pricing.bu where code = 'SUB-PG')) * 1.06 * 1.04, 2)
  and exists (select 1 from pricing.sor where code = 'BW-009' and trade = 'Brickwork'), 'new build-up priced and added to ARZA SOR');
select pg_temp.err('select public.crm_prbusave(''{"code":"SUB-PG","description":"Gloss","unit":"m2","lines":[{"res":"BW-009","qty_expr":"1"}]}''::jsonb)', 'circular', 'a change that makes build-ups circular is refused');
select pg_temp.ok((select res from pricing.bu_lines where code = 'SUB-PG' and line_no = 1) = 'M10', 'refused change rolled back');
select pg_temp.err('select public.crm_prbusave(''{"code":"SUB-PG","delete":true}''::jsonb)', 'used in', 'a build-up in use cannot be deleted');
select public.crm_prbusave('{"code":"BW-009","delete":true}');
select pg_temp.ok(not exists (select 1 from pricing.bu where code = 'BW-009') and not exists (select 1 from pricing.sor where code = 'BW-009'), 'deleted with its ARZA SOR row');
select pg_temp.err('select public.crm_prresource(''{"code":"SUB-PG","new":true,"name":"x","unit":"m"}''::jsonb)', 'is a build-up', 'a resource cannot take a build-up code');

-- past tender build-ups
select public.crm_prpastload(jsonb_build_object('tender', 'T99', 'file', 'Priced BQ T99 rev2.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('item', '2.1', 'description', 'Clear site', 'unit', 'm2', 'rate', 4.4, 'direct', 3.5, 'lines', jsonb_build_array(
    jsonb_build_object('res', 'M10', 'kind', 'Material', 'description', 'Primer', 'qty', 0.1, 'unit', 'litre', 'price', 9),
    jsonb_build_object('res', 'Z99', 'kind', 'Subcontract', 'description', 'Survey', 'qty', 1, 'unit', 'item', 'price', 2.5))),
  jsonb_build_object('item', '3', 'description', 'Paint walls', 'unit', 'm2', 'rate', 7.1, 'lines', '[]'::jsonb))));
select pg_temp.ok((public.crm_prpast() -> 'tenders' -> 0 ->> 'items')::int = 2 and jsonb_array_length(public.crm_prpast('{"tender":"T99"}') -> 'items') = 2
  and jsonb_array_length(public.crm_prpast('{"q":"paint"}') -> 'items') = 1, 'past build-ups: tenders, items, search');
select public.crm_prpastload('{"tender":"T99","file":"rev3.xlsx","rows":[{"item":"2.1","description":"Clear site","unit":"m2","rate":4.5,"lines":[{"res":"M10","qty":0.1,"price":9},{"res":"Z99","qty":1,"price":2.5}]}]}');
select pg_temp.ok((select count(*) from pricing.past where tender = 'T99') = 1, 'loading a tender again replaces it');
-- v5.1.1: tenders in natural order (T2 before T10, FM 2 before FM 10)
select public.crm_prpastload('{"tender":"T10","rows":[{"item":"1","rate":1}]}'), public.crm_prpastload('{"tender":"T2","rows":[{"item":"1","rate":1}]}'),
  public.crm_prpastload('{"tender":"FM 10","rows":[{"item":"1","rate":1}]}'), public.crm_prpastload('{"tender":"FM 2","rows":[{"item":"1","rate":1}]}');
select pg_temp.ok((select string_agg(x ->> 'tender', ',' order by o) from jsonb_array_elements(public.crm_prpast() -> 'tenders') with ordinality e(x, o)) = 'FM 2,FM 10,T2,T10,T99',
  'tenders listed in natural order');
delete from pricing.past where tender in ('T10', 'T2', 'FM 10', 'FM 2');
select (select id from pricing.past where tender = 'T99' and item = '2.1') as pid \gset
select public.crm_prpromote(jsonb_build_object('id', :pid, 'code', 'EX-001', 'trade', 'Site works'));
select pg_temp.ok(pg_temp.rate('EX-001') = round((0.1 * 20 + 2.5) * 1.06 * 1.04, 2) and (select source from pricing.bu where code = 'EX-001') ~ 'T99 item 2.1'
  and (select promoted_to from pricing.past where id = :pid) = 'EX-001', 'promoted: library price for M10, fixed price for the one-off line');
select pg_temp.err(format('select public.crm_prpromote(%L::jsonb)', jsonb_build_object('id', :pid, 'code', 'EX-001')), 'already exists', 'promote will not overwrite');
select pg_temp.as_user(7);
select pg_temp.err('select public.crm_prpastload(''{"tender":"T1","rows":[{"item":"1"}]}''::jsonb)', 'Read-only account', 'Pricing viewer cannot load past build-ups');
select pg_temp.ok(jsonb_array_length(public.crm_prpast('{"tender":"T99"}') -> 'items') = 1, 'Pricing viewer reads past build-ups');

-- recalculate, backup, no direct access
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_prrecalc() ->> 'build_ups')::int = 7, 'recalculate on request');
select pg_temp.as_user(0);
select pg_temp.ok(jsonb_array_length(public.crm_prbackup() -> 'bu') = 7 and jsonb_array_length(public.crm_prbackup() -> 'outputs') = 11
  and jsonb_array_length(public.crm_prbackup() -> 'lp_items') = 3 and jsonb_array_length(public.crm_prbackup() -> 'past') = 1, 'backup includes build-ups, outputs, Labour & Plant, past');
set role authenticated;
select pg_temp.err('select * from pricing.bu', 'permission denied', 'no direct reads of the build-ups');
select pg_temp.err('select public.crm_prcalc()', 'permission denied', 'recalculation is internal');
select pg_temp.err('select public.crm_prxl(''1'', ''{}'')', 'permission denied', 'the evaluator is internal');
reset role;
