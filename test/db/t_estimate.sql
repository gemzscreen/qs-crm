-- v5.3.0 Estimating engine: blank BQ loaded into an estimate, suggestions from the rate library and the SSOR, cost basis / selling rate per line,
-- tender mark-up with line override, the SSOR rule on Conf. C lines (never below our cost), reload keeps choices, send to the tendered BQ, freeze, roles.
-- Runs after t_tender_analysis.sql (users 1 admin, 2 qs, 3 viewer, 7 Pricing viewer; library oh 0.06 / pr 0.04; SSOR ZZ1 B$25, ZZ2 B$9). Synthetic data only.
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
create or replace function pg_temp.ln(itm text) returns jsonb language sql as
$$ select x from jsonb_array_elements(public.crm_est('{"arza_no":"T970"}') -> 'lines') x where x ->> 'item_id' = itm $$;
create or replace function pg_temp.lid(itm text) returns bigint language sql as
$$ select id from public.est_lines where arza_no = 'T970' and item_id = itm $$;

reset role;
insert into public.tenders (arza_no, title, client, client_group, status, closing_date) values ('T970', 'Sample school repairs', 'Sample ministry', 'MOE', 'Pricing', now() + interval '10 days');
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_est('{"arza_no":"T970"}') ->> 'exists')::boolean is false and (public.crm_est('{"arza_no":"T970"}') ->> 'ssor_rule')::boolean
  and (public.crm_est('{"arza_no":"T970"}') ->> 'oh')::numeric = 0.06, 'no estimate yet; SSOR rule on by default for MOE; library mark-up shown');
select pg_temp.err('select public.crm_estload(''{"arza_no":"T970","items":[]}''::jsonb)', 'No BQ lines', 'an empty BQ is refused');
select pg_temp.err('select public.crm_estload(''{"arza_no":"T970","items":[{"item_id":"B1.1.A"},{"item_id":"B1.1.A"}]}''::jsonb)', 'used twice', 'duplicate item IDs refused');

-- the blank BQ (as read by BQRead: item IDs, bill, page, item, heading, description, unit, qty)
select (public.crm_estload(jsonb_build_object('arza_no', 'T970', 'file', 'Blank BQ T970.xlsx', 'items', jsonb_build_array(
  jsonb_build_object('item_id', 'B1.1.A', 'bill', 'B1', 'page', '1', 'item', 'A', 'heading', 'WATERPROOFING', 'description', 'Sample waterproofing to floors', 'unit', 'm2', 'qty', 10),
  jsonb_build_object('item_id', 'B1.1.B', 'bill', 'B1', 'page', '1', 'item', 'B', 'heading', 'FINISHES', 'description', 'Sample plaster to walls 15mm', 'unit', 'm2', 'qty', 20),
  jsonb_build_object('item_id', 'B1.1.C', 'bill', 'B1', 'page', '1', 'item', 'C', 'heading', 'PAINTING', 'description', 'Gloss system to timber doors', 'unit', 'm2', 'qty', 5),
  jsonb_build_object('item_id', 'B1.1.D', 'bill', 'B1', 'page', '1', 'item', 'D', 'heading', 'PAINTING', 'description', 'Primer', 'unit', 'litre', 'qty', 2),
  jsonb_build_object('item_id', 'B2.1.A', 'bill', 'B2', 'page', '2', 'item', 'A', 'heading', 'PROVISIONAL', 'description', 'Allow for testing', 'unit', 'Sum'))))) ->> 'lines' as n \gset
select pg_temp.ok(:n = 5 and (public.crm_est('{"arza_no":"T970"}') ->> 'exists')::boolean and (public.crm_est('{"arza_no":"T970"}') ->> 'priced')::int = 0,
  'blank BQ loaded: 5 lines, none priced');
select pg_temp.ok(pg_temp.ln('B1.1.A') -> 'hint' -> 'ssor' ->> 'ref' = 'ZZ1' and pg_temp.ln('B1.1.B') -> 'hint' -> 'ssor' ->> 'ref' = 'ZZ2'
  and pg_temp.ln('B1.1.C') -> 'hint' -> 'bu' ->> 'ref' = 'SUB-PG', 'best matches stored as hints (SSOR by words, build-up by words)');
select pg_temp.ok(pg_temp.ln('B1.1.A') -> 'flags' ? 'unpriced' and pg_temp.ln('B2.1.A') -> 'flags' ? 'no qty', 'unpriced and no-quantity lines flagged');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.crm_estsuggest(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.C')))) x where x ->> 'kind' = 'bu') between 1 and 5
  and (select x ->> 'ref' from jsonb_array_elements(public.crm_estsuggest(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.D'), 'q', 'brick'))) x where x ->> 'kind' = 'res' limit 1) = 'M20',
  'suggestions for one line, also for other words typed by the QS');

-- v5.17.0: bulk accept leaves a suggestion in another unit, or a material price on a supply-and-install line, for the QS
update public.est_lines set unit = 'nos' where arza_no = 'T970' and item_id = 'B1.1.C';
select public.crm_estaccept('{"arza_no":"T970","kind":"bu","min_score":0.3}') as r \gset
select pg_temp.ok(pg_temp.ln('B1.1.C') ->> 'ckind' = '' and (:'r'::jsonb ->> 'skipped')::int >= 1, 'a build-up per m2 is not taken for a line per nos');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.C'), 'ckind', 'bu', 'cref', 'SUB-PG'));
select pg_temp.ok(pg_temp.ln('B1.1.C') -> 'flags' ? 'unit differs', 'picked by hand: flagged unit differs');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.C'), 'ckind', ''));
update public.est_lines set unit = 'sqm' where arza_no = 'T970' and item_id = 'B1.1.C';
select public.crm_estaccept('{"arza_no":"T970","kind":"res","min_score":0.3}');
select pg_temp.ok(pg_temp.ln('B1.1.D') ->> 'ckind' = '', 'a material price is not taken in bulk (no labour in it)');
update public.est_lines set heading = 'PAINTING, supply only' where arza_no = 'T970' and item_id = 'B1.1.D';
select public.crm_estaccept('{"arza_no":"T970","kind":"res","min_score":0.3}');
select pg_temp.ok(pg_temp.ln('B1.1.D') ->> 'ckind' = 'res' and not pg_temp.ln('B1.1.D') -> 'flags' ? 'material only', 'supply only line: material price taken, not flagged');
update public.est_lines set heading = 'PAINTING' where arza_no = 'T970' and item_id = 'B1.1.D';
select pg_temp.ok(pg_temp.ln('B1.1.D') -> 'flags' ? 'material only', 'material price on an ordinary line: flagged material only');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.D'), 'ckind', ''));
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.A'), 'ckind', 'net', 'cnet', 1));
update public.est_lines set unit = 'nos' where arza_no = 'T970' and item_id = 'B1.1.A';
select public.crm_estaccept('{"arza_no":"T970","ssor":true,"min_score":0.5}') as r \gset
select pg_temp.ok(pg_temp.ln('B1.1.A') ->> 'skind' = '' and (:'r'::jsonb ->> 'skipped')::int = 1, 'SSOR rule: a rate per another unit is not used');
update public.est_lines set unit = 'm2' where arza_no = 'T970' and item_id = 'B1.1.A';
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.A'), 'ckind', ''));

-- cost basis and selling rate per line
select public.crm_estaccept('{"arza_no":"T970","kind":"bu","min_score":0.3}');
select pg_temp.ok(pg_temp.ln('B1.1.C') ->> 'ckind' = 'bu' and (pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.06 * 1.04, 2)
  and (pg_temp.ln('B1.1.C') ->> 'amount')::numeric = 5 * round(7.634 * 1.06 * 1.04, 2), 'accepted build-up: rate = live cost x (1 + 6%) x (1 + 4%)');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.D'), 'ckind', 'res', 'cref', 'm10'));
select pg_temp.ok((pg_temp.ln('B1.1.D') ->> 'rate')::numeric = 22.05 and pg_temp.ln('B1.1.D') ->> 'conf' = 'A', 'resource basis (code upper-cased): B$20 -> B$22.05, Conf. A');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.D'), 'oh', 0.10, 'pr', 0));
select pg_temp.ok((pg_temp.ln('B1.1.D') ->> 'rate')::numeric = 22.00, 'line mark-up overrides the tender mark-up');
select public.crm_estset('{"arza_no":"T970","oh":0.05,"pr":0.10}');
select pg_temp.ok((pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.05 * 1.10, 2) and (pg_temp.ln('B1.1.D') ->> 'rate')::numeric = 22.00,
  'tender mark-up 5% + 10% reprices lines without their own');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'ids', jsonb_build_array(pg_temp.lid('B1.1.A')), 'ckind', 'net', 'cnet', 30));
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.B'), 'ckind', 'net', 'cnet', 6));
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B2.1.A'), 'skind', 'rate', 'srate', 500, 'note', 'Provisional'));
select pg_temp.ok(pg_temp.ln('B1.1.A') ->> 'conf' = 'C' and (pg_temp.ln('B2.1.A') ->> 'amount')::numeric = 500, 'typed net cost = Conf. C; typed rate on a sum item (qty 1)');
select pg_temp.err('select public.crm_estline(jsonb_build_object(''arza_no'', ''T970'', ''id'', pg_temp.lid(''B1.1.A''), ''ckind'', ''bu'', ''cref'', ''NOPE''))', 'not found', 'unknown build-up refused');
select pg_temp.err('select public.crm_estline(jsonb_build_object(''arza_no'', ''T970'', ''id'', pg_temp.lid(''B1.1.A''), ''skind'', ''ssor'', ''sref'', ''ZZ9''))', 'not found', 'unknown SSOR item refused');
select pg_temp.err('select public.crm_estline(jsonb_build_object(''arza_no'', ''T970'', ''id'', pg_temp.lid(''B1.1.A''), ''oh'', 5))', 'fractions', 'mark-up over 100% refused');

-- SSOR rule: Conf. C lines take the SSOR rate, unless it is below our cost
select public.crm_estaccept('{"arza_no":"T970","ssor":true,"min_score":0.5}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'applied')::int = 1 and (:'r'::jsonb ->> 'below_cost')::int = 1, 'SSOR rule: 1 applied, 1 left (below cost)');
select pg_temp.ok(pg_temp.ln('B1.1.B') ->> 'skind' = 'ssor' and (pg_temp.ln('B1.1.B') ->> 'rate')::numeric = 9 and (pg_temp.ln('B1.1.B') ->> 'margin')::numeric = 60,
  'plaster: SSOR ZZ2 B$9 replaces our rate (cost B$6, margin B$60)');
select pg_temp.ok(pg_temp.ln('B1.1.A') ->> 'skind' = '' and (pg_temp.ln('B1.1.A') ->> 'rate')::numeric = round(30 * 1.05 * 1.10, 2)
  and pg_temp.ln('B1.1.A') ->> 'note' ~ 'SSOR ZZ1 B\$25.00 below cost', 'waterproofing: SSOR B$25 below our cost B$30 - our rate kept, flagged');
select public.crm_estaccept('{"arza_no":"T970","ssor":true,"min_score":0.5}');
select pg_temp.ok((select count(*) from regexp_matches(pg_temp.ln('B1.1.A') ->> 'note', 'below cost', 'g')) = 1, 'running the rule again does not repeat the flag');
select pg_temp.ok(pg_temp.ln('B1.1.D') ->> 'skind' = '', 'Conf. A line is never replaced by SSOR');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.C'), 'skind', 'rate', 'srate', 1));
select pg_temp.ok(pg_temp.ln('B1.1.C') -> 'flags' ? 'below cost', 'a typed rate below cost is flagged');
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B1.1.C'), 'skind', ''));

-- reload of a revised blank BQ keeps the choices of the same item IDs
select public.crm_estload(jsonb_build_object('arza_no', 'T970', 'file', 'Blank BQ T970 addendum 1.xlsx', 'items', jsonb_build_array(
  jsonb_build_object('item_id', 'B1.1.A', 'bill', 'B1', 'item', 'A', 'description', 'Sample waterproofing to floors', 'unit', 'm2', 'qty', 12),
  jsonb_build_object('item_id', 'B1.1.B', 'bill', 'B1', 'item', 'B', 'description', 'Sample plaster to walls 15mm', 'unit', 'm2', 'qty', 20),
  jsonb_build_object('item_id', 'B1.1.C', 'bill', 'B1', 'item', 'C', 'description', 'Gloss system to timber doors', 'unit', 'm2', 'qty', 5),
  jsonb_build_object('item_id', 'B1.1.D', 'bill', 'B1', 'item', 'D', 'description', 'Primer', 'unit', 'litre', 'qty', 2),
  jsonb_build_object('item_id', 'B2.1.A', 'bill', 'B2', 'item', 'A', 'description', 'Allow for testing', 'unit', 'Sum')))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'kept')::int = 5 and (pg_temp.ln('B1.1.A') ->> 'qty')::numeric = 12 and pg_temp.ln('B1.1.B') ->> 'skind' = 'ssor'
  and (pg_temp.ln('B1.1.D') ->> 'oh_own')::numeric = 0.10, 'reloaded BQ: new quantity, all 5 priced lines kept with their basis and mark-up');
select pg_temp.ok((public.crm_est('{"arza_no":"T970"}') ->> 'priced')::int = 5
  and (public.crm_est('{"arza_no":"T970"}') ->> 'total')::numeric = (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(public.crm_est('{"arza_no":"T970"}') -> 'lines') x),
  'estimate total = sum of line amounts');

-- roles: a viewer reads, cannot write; a Pricing viewer cannot open tender estimates
select pg_temp.as_user(3);
select pg_temp.ok((public.crm_est('{"arza_no":"T970"}') ->> 'can_write')::boolean is false, 'viewer reads the estimate, no write');
select pg_temp.err('select public.crm_estset(''{"arza_no":"T970","oh":0.1}''::jsonb)', 'permission|not allowed|cannot', 'viewer cannot change the mark-up');
select pg_temp.as_user(7);
select pg_temp.err('select public.crm_est(''{"arza_no":"T970"}''::jsonb)', 'permission|not allowed|cannot', 'Pricing viewer cannot open tender estimates');
select pg_temp.as_user(2);

-- send to the tendered BQ
select public.crm_estsend('{"arza_no":"T970","reason":"rate only line"}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'lines')::int = 5 and (select count(*) from public.bq_items where arza_no = 'T970' and bq_set = 'Tendered') = 5
  and (select our_sum from public.tenders where arza_no = 'T970') = (public.crm_est('{"arza_no":"T970"}') ->> 'total')::numeric
  and (select rate from public.bq_items where arza_no = 'T970' and bq_set = 'Tendered' and item_id = 'B1.1.B') = 9, 'sent: 5 tendered BQ lines, tender sum = estimate total');
select pg_temp.ok(public.crm_est('{"arza_no":"T970"}') ->> 'sent_at' is not null, 'send date shown');

-- frozen once submitted / locked
reset role;
update public.tenders set status = 'Submitted' where arza_no = 'T970';
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_est('{"arza_no":"T970"}') ->> 'open')::boolean is false, 'submitted estimate shows as frozen');
select pg_temp.err('select public.crm_estline(jsonb_build_object(''arza_no'', ''T970'', ''id'', pg_temp.lid(''B1.1.A''), ''note'', ''x''))', 'frozen', 'submitted estimate cannot be changed');
select pg_temp.err('select public.crm_estsend(''{"arza_no":"T970"}''::jsonb)', 'frozen', 'submitted estimate cannot be re-sent');
reset role;
update public.tenders set status = 'Pricing', locked = 'Y' where arza_no = 'T970';
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_estset(''{"arza_no":"T970","oh":0.1}''::jsonb)', 'locked', 'locked BQ freezes the estimate');
reset role;
update public.tenders set locked = 'N' where arza_no = 'T970';
select pg_temp.as_user(2);
-- unpriced lines block the send unless allowed
select public.crm_estline(jsonb_build_object('arza_no', 'T970', 'id', pg_temp.lid('B2.1.A'), 'skind', ''));
select pg_temp.err('select public.crm_estsend(''{"arza_no":"T970"}''::jsonb)', 'not priced', 'unpriced lines block the send');
select pg_temp.ok((public.crm_estsend('{"arza_no":"T970","allow_unpriced":true,"reason":"rate only line"}') ->> 'lines')::int = 5, 'send with unpriced lines when allowed');
-- the tender picker: tenders that can be estimated (and any with an estimate), with who is signed in
select pg_temp.ok((select count(*) from jsonb_array_elements(public.crm_est() -> 'tenders') x where x ->> 'arza_no' = 'T970' and (x ->> 'est')::boolean) = 1
  and public.crm_est() -> 'me' ->> 'role' = 'qs' and not exists (select 1 from jsonb_array_elements(public.crm_est() -> 'tenders') x where x ->> 'status' = 'Won'),
  'tender picker lists open tenders and those with an estimate, not won ones');

-- v5.3.1: mark-up per bill (line > bill > tender), itemised prelims spread as GA% over the cost-based lines
select public.crm_estbill(jsonb_build_object('arza_no', 'T970', 'bill', 'B1', 'oh', 0.08, 'pr', 0.12));
select pg_temp.ok((pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.08 * 1.12, 2) and (pg_temp.ln('B1.1.D') ->> 'rate')::numeric = 22.00
  and (select (x ->> 'oh')::numeric from jsonb_array_elements(public.crm_est('{"arza_no":"T970"}') -> 'bills') x where x ->> 'bill' = 'B1') = 0.08,
  'bill B1 mark-up 8% + 12% reprices its lines; a line with its own mark-up keeps it');
select pg_temp.err('select public.crm_estbill(''{"arza_no":"T970","bill":"B9","oh":0.1}''::jsonb)', 'not found', 'unknown bill refused');
select public.crm_estbill('{"arza_no":"T970","bill":"B1","oh":null,"pr":null}');
select pg_temp.ok((pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.05 * 1.10, 2), 'blank bill mark-up falls back to the tender mark-up');
-- cost-based lines now: A net 30 x 12 = 360, C SUB-PG 7.634 x 5 = 38.17, D M10 20 x 2 = 40 (B selling rate SSOR, B2 typed rate: not carrying GA) = 438.17
select public.crm_estprelims('{"arza_no":"T970","items":[{"item":"P1","description":"Sample supervision","unit":"month","qty":1,"rate":40},{"item":"P2","description":"Sample insurance","unit":"item","qty":1,"rate":3.817},{"description":""}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'items')::int = 2 and round((:'r'::jsonb ->> 'ga')::numeric, 4) = round(43.817 / 438.17, 4), 'prelims saved (blank rows skipped); GA% = 43.82 / 438.17 = 10%');
select pg_temp.ok((pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.1 * 1.05 * 1.10, 2) and (pg_temp.ln('B1.1.B') ->> 'rate')::numeric = 9
  and (public.crm_est('{"arza_no":"T970"}') ->> 'prelims_net')::numeric = 43.82, 'GA% added to cost-based rates only; SSOR rate unchanged');
select pg_temp.ok((public.crm_est('{"arza_no":"T970"}') ->> 'cost')::numeric = round(360 + 5 * 7.63 + 40 + 6 * 20 + 43.817, 2), 'estimate cost (unit costs to the cent) includes the prelims net cost');
select public.crm_estprelims('{"arza_no":"T970","mode":"separate"}');
select pg_temp.ok((pg_temp.ln('B1.1.C') ->> 'rate')::numeric = round(7.634 * 1.05 * 1.10, 2) and jsonb_array_length(public.crm_est('{"arza_no":"T970"}') -> 'prelims') = 2,
  'separate prelims: rates without GA, list kept');
select pg_temp.err('select public.crm_estprelims(''{"arza_no":"T970","items":[{"description":"x","qty":-1}]}''::jsonb)', 'negative', 'negative prelims refused');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_estbill(''{"arza_no":"T970","bill":"B1","oh":0.1}''::jsonb)', 'Read-only', 'viewer cannot set a bill mark-up');
select pg_temp.as_user(2);

-- v5.4.1: resources behind the estimate (priced BQ Resources, Production, QS Schedules, Programme tabs)
select public.crm_estres('{"arza_no":"T970"}') as rs \gset
select pg_temp.ok((:'rs'::jsonb ->> 'total')::numeric = (select round(sum(coalesce((x ->> 'qty')::numeric, 1) * (x ->> 'cost_x')::numeric), 2)
    from jsonb_array_elements(public.crm_est('{"arza_no":"T970"}') -> 'lines') x where x ->> 'ckind' <> ''),
  'resources add up to the net cost of the cost-based lines');
select pg_temp.ok((select (x ->> 'qty')::numeric from jsonb_array_elements(:'rs'::jsonb -> 'resources') x where x ->> 'code' = 'M10')
    = round(5 * (select qty from pricing.bu_lines where code = 'SUB-PG' and res = 'M10') + 2, 4)
  and (select x ->> 'type' from jsonb_array_elements(:'rs'::jsonb -> 'resources') x where x ->> 'code' = 'L01') = 'Labour'
  and exists (select 1 from jsonb_array_elements(:'rs'::jsonb -> 'resources') x where x ->> 'kind' = 'other' and x ->> 'type' = 'Other'),
  'M10 = 5 m2 x primer per m2 (build-up) + 2 litres (resource line); L01 is labour; typed net costs listed as Other');
select pg_temp.ok((select (x ->> 'labour_days')::numeric from jsonb_array_elements(:'rs'::jsonb -> 'lines') x where (x ->> 'id')::bigint = pg_temp.lid('B1.1.C'))
    = round(5 * (select qty from pricing.bu_lines where code = 'SUB-PG' and res = 'L01'), 2)
  and exists (select 1 from jsonb_array_elements(:'rs'::jsonb -> 'outputs') x where x ->> 'key' = 'PAINT_OUT' and x ->> 'used_in' = 'SUB-PG'),
  'labour days per line for the programme; Outputs keys the build-ups use');
select pg_temp.as_user(7);
select pg_temp.err('select public.crm_estres(''{"arza_no":"T970"}''::jsonb)', 'not allowed|cannot|Pricing viewer', 'Pricing viewer cannot read an estimate');
select pg_temp.as_user(2);
