-- v4.7.0 OCCM pricing: SOR with page refs, SOR search, priced lines (SOR / Non-SOR / Daywork), Qty Calc rows, quotes (Non-SOR needs 3 - warn only),
-- star-rate build-up kept, ARZA net cost + general costs, totals into the register, frozen revisions (new revision, on submit), locks, rights, bell, RLS.
-- Runs after t_fm_claims_moe.sql on the sample term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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

-- ---------- SOR with page refs + search ----------
select pg_temp.as_user(2);
select public.crm_tcimportsor(jsonb_build_object('arza_no', :'tc', 'mode', 'merge', 'rows', '[
  {"item_id":"ZZ1","section":"ZZ Sample trade","page":"SZZ/1","description":"Sample waterproofing to floors","unit":"m2","rate":"25.00"},
  {"item_id":"ZZ2","section":"ZZ Sample trade","page":"SZZ/2","description":"Sample plaster to walls","unit":"m2","rate":"9.00"},
  {"item_id":"AB901","section":"AB Daywork Schedule","page":"SAB/9","description":"Labour — Sample tool operator","unit":"hour","rate":"8.00"}]'::jsonb)) as r \gset
select pg_temp.ok((select page from public.sor_items where arza_no = :'tc' and item_id = 'ZZ1') = 'SZZ/1', 'SOR import keeps the page ref (SZZ/1)');
-- v5.14.0: the light load of FM > Claims leaves out the SOR items only
select pg_temp.ok((f ->> 'lite') = 'false' and jsonb_array_length(f -> 'sor') = (f ->> 'sor_n')::int and (f ->> 'sor_n')::int > 0
    and (l ->> 'lite') = 'true' and l -> 'sor' = '[]'::jsonb and l - 'sor' - 'lite' = f - 'sor' - 'lite', 'crm_tc lite: same data without the SOR items')
  from (select public.crm_tc(jsonb_build_object('arza_no', :'tc')) f, public.crm_tc(jsonb_build_object('arza_no', :'tc', 'lite', true)) l) z;
select public.crm_sorfind(jsonb_build_object('arza_no', :'tc', 'q', 'sample plaster')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb) = 1 and :'r'::jsonb -> 0 ->> 'item_id' = 'ZZ2' and :'r'::jsonb -> 0 ->> 'page' = 'SZZ/2', 'SOR search: every word must match (sample plaster -> ZZ2)');
select public.crm_sorfind(jsonb_build_object('arza_no', :'tc', 'q', 'zz1')) as r \gset
select pg_temp.ok(:'r'::jsonb -> 0 ->> 'item_id' = 'ZZ1', 'SOR search: exact item no. first');
select public.crm_sorfind(jsonb_build_object('arza_no', :'tc', 'q', 'sample', 'section', 'AB')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb) = 1 and :'r'::jsonb -> 0 ->> 'item_id' = 'AB901', 'SOR search by section AB = daywork only');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_sorfind(%L)', jsonb_build_object('arza_no', :'tc', 'q', 'sample')), 'cannot', 'site (no amounts) cannot search the SOR rates');

-- ---------- an OCCM priced line by line ----------
select pg_temp.as_user(2);
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0900","scope":"Sample toilet upgrade","building":"Sample block"}'::jsonb)) ->> 'id' as o \gset
select (select id from public.sor_items where arza_no = :'tc' and item_id = 'ZZ1') as s1, (select id from public.sor_items where arza_no = :'tc' and item_id = 'ZZ2') as s2,
  (select id from public.sor_items where arza_no = :'tc' and item_id = 'AB901') as s3 \gset
select jsonb_build_array(
  jsonb_build_object('kind', 'head', 'no', '1.0', 'description', 'FLOOR AND WALL'),
  jsonb_build_object('no', '1.1', 'basis', 'SOR', 'sor_id', :s1, 'page', 'SZZ/1', 'item_ref', 'ZZ1', 'description', 'Sample waterproofing to floors', 'unit', 'm2', 'rate', '25', 'cost', '10.48',
    'calc', '[{"label":"2 toilets x platform","nos":"2","l":"0.875","w":"0.8"}]'::jsonb),
  jsonb_build_object('no', '1.2', 'basis', 'SOR', 'sor_id', :s2, 'page', 'SZZ/2', 'item_ref', 'ZZ2', 'description', 'Sample plaster to walls', 'unit', 'm2', 'qty', '1.98', 'rate', '9', 'cost', '7.25'),
  jsonb_build_object('no', '1.3', 'basis', 'Non-SOR', 'item_ref', 'Non-SOR', 'description', 'Sample lightweight block wall', 'unit', 'm2', 'qty', '10', 'rate', '50', 'cost', '39.83',
    'build', '[{"ref":"AB901","desc":"Tool operator","unit":"hour","qty":"0.5","rate":"8"},{"desc":"Blocks and adhesive (quotes)","unit":"m2","qty":"1","rate":"35.50"}]'::jsonb,
    'quotes', '[{"supplier":"Sample supplier A","ref":"Q-1","quote_on":"2026-11-19","price":"3.10","unit":"pc"},{"supplier":"Sample supplier B","price":"3.40","unit":"pc"}]'::jsonb),
  jsonb_build_object('kind', 'head', 'no', '2.0', 'description', 'DAYWORK (NO DEDUCTION)'),
  jsonb_build_object('no', '2.1', 'basis', 'Daywork', 'sor_id', :s3, 'page', 'SAB/9', 'item_ref', 'AB901', 'description', 'Tool operator: hack out', 'unit', 'hour', 'qty', '16', 'rate', '8', 'cost', '5.1413')) as lines \gset

select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', '[{"no":"1.1","basis":"Other","description":"x"}]'::jsonb)), 'basis must be', 'basis SOR / Non-SOR / Daywork');
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', '[{"no":"1.1","description":"x","rate":"1.234"}]'::jsonb)), '2 decimals', 'rate takes 2 decimals');
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', '[{"no":"1.1","description":""}]'::jsonb)), 'description is missing', 'description required');
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', '[{"no":"1.1","description":"x","quotes":[{"supplier":"A"}]}]'::jsonb)), 'needs a price', 'a quote needs a price');
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', '[{"no":"1.1","description":"x","calc":[{"l":"abc"}]}]'::jsonb)), 'Qty Calc L must be a number', 'Qty Calc numbers checked');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', :'lines'::jsonb)), 'only QS and admin', 'pm cannot price an OCCM');
select pg_temp.as_user(2);
select public.crm_occmprice(jsonb_build_object('id', :'o', 'header', jsonb_build_object('timeline', '7 Days', 'complaint', 'Damaged WC', 'gen_cost', '50', 'gen_cost_note', 'van trips',
  'nq_queries', 'Q1 sample query'), 'lines', :'lines'::jsonb)) as r \gset
select pg_temp.ok((select (x ->> 'qty')::numeric from jsonb_array_elements(:'r'::jsonb -> 'lines') x where x ->> 'no' = '1.1') = 1.40
  and (select (x ->> 'amount')::numeric from jsonb_array_elements(:'r'::jsonb -> 'lines') x where x ->> 'no' = '1.1') = 35.00,
  'Qty Calc: 2 x 0.875 x 0.8 = 1.40 m2 x B$25 = 35.00');
select pg_temp.ok((:'r'::jsonb #>> '{tot,measured}')::numeric = 552.82 and (:'r'::jsonb #>> '{tot,after_measured}')::numeric = 436.73 and (:'r'::jsonb #>> '{tot,deduction}')::numeric = 116.09
  and (:'r'::jsonb #>> '{tot,daywork}')::numeric = 128 and (:'r'::jsonb #>> '{tot,total}')::numeric = 564.73,
  'totals: measured 35 + 17.82 + 500 = 552.82 less 21% = 436.73, + daywork 128 (no deduction) = 564.73 (hand check)');
select pg_temp.ok((:'r'::jsonb #>> '{tot,net_cost}')::numeric = 559.59 and (:'r'::jsonb #>> '{tot,margin}')::numeric = 5.14,
  'net cost 1.4x10.48 + 1.98x7.25 + 10x39.83 + 16x5.1413 + general 50 = 559.59, margin 5.14');
select pg_temp.ok((:'r'::jsonb #>> '{tot,nonsor_short}')::int = 1 and (:'r'::jsonb ->> 'timeline') = '7 Days' and :'r'::jsonb ->> 'gen_cost_note' = 'van trips'
  and jsonb_array_length((select x -> 'build' from jsonb_array_elements(:'r'::jsonb -> 'lines') x where x ->> 'no' = '1.3')) = 2,
  'Non-SOR 1.3 has 2 quotes (short of 3); header and star-rate build-up kept');
select public.crm_occmget(jsonb_build_object('id', :'o')) as g \gset
select pg_temp.ok((:'g'::jsonb ->> 'total')::numeric = 552.82 and (:'g'::jsonb ->> 'daywork')::numeric = 128 and (:'g'::jsonb ->> 'net_cost')::numeric = 559.59
  and (:'g'::jsonb ->> 'after')::numeric = 564.73 and (:'g'::jsonb ->> 'priced')::boolean and (:'g'::jsonb ->> 'nonsor_short')::int = 1,
  'the register follows the pricing: total 552.82, daywork 128, net cost 559.59, value 564.73');
select public.crm_fmalerts('{}') as r \gset
select pg_temp.ok((select (x ->> 'nonsor')::int from jsonb_array_elements(:'r'::jsonb) x where x ->> 'arza_no' = :'tc') >= 1, 'bell: an OCCM with a Non-SOR item short of 3 quotes');

-- ---------- revisions ----------
select public.crm_occmrev(jsonb_build_object('id', :'o', 'note', 'client asked for a second toilet')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'rev')::int = 1 and jsonb_array_length(:'r'::jsonb -> 'revs') = 1 and (:'r'::jsonb -> 'revs' -> 0 ->> 'rev')::int = 0
  and (:'r'::jsonb -> 'revs' -> 0 ->> 'after')::numeric = 564.73, 'new revision: rev0 frozen (B$564.73), now rev1');
select pg_temp.err(format('select public.crm_occmrevget(%L)', jsonb_build_object('id', :'o', 'rev', 1)), 'not frozen', 'rev1 is not frozen yet');
select jsonb_set(:'lines'::jsonb, '{3,quotes}', '[{"supplier":"A","price":"3.1"},{"supplier":"B","price":"3.4"},{"supplier":"C","price":"3.2"}]'::jsonb) as lines2 \gset
select jsonb_set(:'lines2'::jsonb, '{2,qty}', '"3.96"') as lines2 \gset
select public.crm_occmprice(jsonb_build_object('id', :'o', 'header', '{"gen_cost":"50"}'::jsonb, 'lines', :'lines2'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,measured}')::numeric = 570.64 and (:'r'::jsonb #>> '{tot,nonsor_short}')::int = 0,
  'rev1: plaster 3.96 m2 -> measured 570.64; 3 quotes on the Non-SOR item clear the warning');
select public.crm_occmrevget(jsonb_build_object('id', :'o', 'rev', 0)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,measured}')::numeric = 552.82 and :'r'::jsonb ->> 'note' = 'client asked for a second toilet', 'rev0 stays as frozen (552.82)');
select public.crm_occmstatus(jsonb_build_object('id', :'o', 'to', 'Submitted')) as r \gset
select public.crm_occmpricing(jsonb_build_object('id', :'o')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'revs') = 2 and (:'r'::jsonb -> 'revs' -> 0 ->> 'rev')::int = 1 and (:'r'::jsonb -> 'revs' -> 0 ->> 'total')::numeric = 570.64,
  'submitting freezes rev1 as sent');

-- ---------- reading, locks ----------
select pg_temp.as_user(4);
select public.crm_occmpricing(jsonb_build_object('id', :'o')) as r \gset
select pg_temp.ok(not (:'r'::jsonb ->> 'can_edit')::boolean and jsonb_array_length(:'r'::jsonb -> 'lines') = 6, 'pm reads the pricing, cannot edit');
set role authenticated;
select pg_temp.ok((select count(*) from public.occm_lines where occm_id = :'o'::bigint) = 6 and (select count(*) from public.occm_quotes q join public.occm_lines l on l.id = q.line_id where l.occm_id = :'o'::bigint) = 3
  and (select count(*) from public.occm_revs where occm_id = :'o'::bigint) = 2, 'RLS pm: reads the lines, quotes and revisions');
reset role;
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.occm_lines) = 0 and (select count(*) from public.occm_qty) = 0 and (select count(*) from public.occm_quotes) = 0 and (select count(*) from public.occm_revs) = 0,
  'RLS site: no pricing rows');
reset role;
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_occmpricing(%L)', jsonb_build_object('id', :'o')), 'cannot', 'site cannot open the pricing');
select pg_temp.as_user(2);
select public.crm_occmstatus(jsonb_build_object('id', :'o', 'to', 'Approved', 'client_occm_no', 'OCCM No. 900')) is not null as x \gset
select pg_temp.err(format('select public.crm_occmprice(%L)', jsonb_build_object('id', :'o', 'lines', :'lines'::jsonb)), 'locked', 'approved: pricing locked for QS');
select pg_temp.err(format('select public.crm_occmrev(%L)', jsonb_build_object('id', :'o')), 'locked', 'approved: no new revision for QS');
select public.crm_occmget(jsonb_build_object('id', :'o')) as g \gset
select pg_temp.ok((select approved_value from public.wo_values where wo_id = (:'g'::jsonb ->> 'wo_id')::bigint) = 578.81,
  'approved: work order value = 570.64 less 21% (450.81) + daywork 128 = 578.81');
select set_config('request.uid', '', false);
