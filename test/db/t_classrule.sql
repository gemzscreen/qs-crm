-- v5.42.0 Class rule for tenders (crm_estrule): Conf. A / B = ASOR rate; Conf. C lower than the SOR, or no ASOR rate = SOR + 10% to 20%; Conf. C not lower = ASOR rate; no SOR either = to build up and quote.
-- Firm matches only, doubtful SOR rates skipped, the client's own schedule first, totals with and without the uplift, prelims share, undo by itself, roles. Runs after t_client_sor.sql. Synthetic data only.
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
create or replace function pg_temp.ln(itm text) returns jsonb language sql as
$$ select x from jsonb_array_elements(public.crm_est('{"arza_no":"T960"}') -> 'lines') x where x ->> 'item_id' = itm $$;
create or replace function pg_temp.lid(itm text) returns bigint language sql as $$ select id from public.est_lines where arza_no = 'T960' and item_id = itm $$;
create or replace function pg_temp.set(itm text, p jsonb) returns void language sql as $$ select public.crm_estline(jsonb_build_object('arza_no', 'T960', 'id', pg_temp.lid(itm)) || p) $$;
create or replace function pg_temp.act(r jsonb, itm text) returns text language sql as $$ select x ->> 'act' from jsonb_array_elements(r -> 'lines') x where x ->> 'item_id' = itm $$;

reset role;
begin;
insert into public.tenders (arza_no, title, client, client_group, status) values ('P960', 'Sample schedule holder', 'Sample ministry', 'MOE', 'Won'), ('T960', 'Sample hall', 'Sample board', 'Other', 'Pricing');
update public.tenders set client_group = null where client_group = 'MOE' and arza_no <> 'P960';
insert into public.projects (arza_no) values ('P960');
insert into public.sor_items (arza_no, item_id, section, description, unit, rate) values
  ('P960', 'QA1', 'Q', 'Zinc gutter 150mm wide to eaves', 'm', 20), ('P960', 'QA2', 'Q', 'Timber batten 50mm to ceiling', 'm', 40), ('P960', 'QA3', 'Q', 'Vinyl skirting 100mm high coved', 'm', 30.5),
  ('P960', 'QA4', 'Q', 'Rubber doorstop screwed floor mounted', 'no', 5), ('P960', 'QA5', 'Q', 'Marble threshold polished 200mm wide', 'm', 60), ('P960', 'QA6', 'Q', 'Remove zinc gutter 150mm wide to eaves', 'm', 12.5),
  ('P960', 'QA7', 'Q', 'Copper flashing dressed 300mm girth', 'm', 25.5), ('P960', 'QA8', 'Q', 'Copper flashing dressed 300mm girth', 'm', 35.5), ('P960', 'QA9', 'Q', 'Granite kerb bullnosed 250mm', 'm', 45);
insert into public.client_sor (client, item_id, section, description, unit, rates, labels, sort) values
  ('MINDEF', 'ZM1', 'Z', 'Marble threshold polished 200mm wide', 'm', '[{"l":"Supplied and Fixed","r":70},{"l":"Fixing Only","r":15.5}]', 'Supplied and Fixed Fixing Only', 1),
  ('MINDEF', 'ZM2', 'Z', 'Bronze handrail bracket heavy pattern', 'No.', '[{"l":"Supplied and Fixed","r":50}]', 'Supplied and Fixed', 2);
select pg_temp.as_user(2);
select public.crm_estload(jsonb_build_object('arza_no', 'T960', 'file', 'x.xlsx', 'items', (select jsonb_agg(jsonb_build_object('item_id', i, 'bill', 'B1', 'description', d, 'unit', u, 'qty', q)) from (values
  ('1', 'Zinc gutter 150mm wide to eaves', 'm', 10), ('2', 'Zinc gutter 150mm wide to eaves', 'm', 10), ('3', 'Timber batten 50mm to ceiling', 'm', 10), ('4', 'Vinyl skirting 100mm high coved', 'm', 10),
  ('5', 'Rubber doorstop screwed floor mounted', 'nos', 10), ('6', 'Marble threshold polished 200mm wide', 'lm', 10), ('7', 'Vinyl skirting 75mm high coved', 'm', 10), ('8', 'Unheard contraption gizmo', 'nr', 10),
  ('9', 'Copper flashing dressed 300mm girth', 'm', 10), ('10', 'Bronze handrail bracket heavy pattern', 'no', 10), ('11', 'Granite kerb bullnosed 250mm', 'm', 10)) v(i, d, u, q))));
select public.crm_estset('{"arza_no":"T960","oh":0.05,"pr":0.10}');
select pg_temp.set('1', '{"ckind":"net","cnet":10}'); select pg_temp.set('2', '{"ckind":"net","cnet":10,"conf":"B"}'); select pg_temp.set('3', '{"ckind":"net","cnet":50}');
select pg_temp.set('7', '{"ckind":"net","cnet":8}'); select pg_temp.set('11', '{"ckind":"net","cnet":39}'); select pg_temp.set('5', '{"ckind":"net","cnet":2}');

-- by hand, mark-up 1.05 x 1.10 = 1.155. Ours: 1 = 11.55, 2 = 11.55, 3 = 57.75, 5 = 2.31, 7 = 9.24, 11 = 45.05 (39 x 1.155 = 45.045)
-- 1: C, 11.55 < 20 -> 22.00. 2: B -> 11.55. 3: C, 57.75 >= 40 -> 57.75 (SOR below cost 50). 4: no ASOR -> 30.5 x 1.1 = 33.55. 5: SOR 5 whole dollar, doubtful -> 2.31. 6: MOE 60 before MINDEF 70 -> 66.00
-- 7: 75mm is not 100mm -> 9.24. 8: nothing -> unpriced. 9: two items, two rates -> unpriced. 10: MINDEF 50 -> 55.00. 11: C, 45.05 >= 45 -> 45.05
-- total = 10 x (22 + 11.55 + 57.75 + 33.55 + 2.31 + 66 + 9.24 + 55 + 45.05) = 3024.50; without the uplift 10 x (11.55 + 11.55 + 57.75 + 30.5 + 2.31 + 60 + 9.24 + 50 + 45.05) = 2779.50
select public.crm_estrule('{"arza_no":"T960"}') as r \gset
select pg_temp.ok((select string_agg(x ->> 'act', ',' order by o) from jsonb_array_elements(:'r'::jsonb -> 'lines') with ordinality e(x, o)) = 'lift,ab,keep,lift,loose,lift,loose,rfq,loose,lift,keep', 'what the rule does with each of the 11 lines');
select pg_temp.ok((:'r'::jsonb ->> 'total')::numeric = 3024.50 and (:'r'::jsonb ->> 'total_plain')::numeric = 2779.50 and (:'r'::jsonb ->> 'lifted')::int = 4, 'both totals equal the hand calculation');
select pg_temp.ok((public.crm_est('{"arza_no":"T960"}') ->> 'priced')::int = 6 and pg_temp.ln('1') ->> 'skind' = '', 'showing it saves nothing');
select public.crm_estrule('{"arza_no":"T960","apply":true}') as r \gset
select pg_temp.ok((public.crm_est('{"arza_no":"T960"}') ->> 'total')::numeric = 3024.50 and (public.crm_est('{"arza_no":"T960"}') ->> 'total_plain')::numeric = 2779.50, 'applied: the estimate has the same two totals');
select pg_temp.ok((pg_temp.ln('1') ->> 'rate')::numeric = 22 and pg_temp.ln('1') ->> 'src' = 'SOR MOE QA1 B$20.00 + 10%; our rate Typed net cost (C) B$11.55' and (pg_temp.ln('2') ->> 'rate')::numeric = 11.55, 'Conf. C at SOR + 10%, Conf. B at our rate; the source shows both rates');
select pg_temp.ok(pg_temp.ln('3') ->> 'note' ~ 'SOR MOE QA2 B\$40.00 below cost' and (pg_temp.ln('3') ->> 'rate')::numeric = 57.75, 'SOR below our cost: our rate kept and flagged');
select pg_temp.ok(pg_temp.ln('10') ->> 'sref' = 'MINDEF|ZM2|Supplied and Fixed' and (pg_temp.ln('10') ->> 'rate')::numeric = 55 and pg_temp.ln('10') ->> 'src' ~ 'no ASOR rate', 'MINDEF rate where MOE has none; the full rate, not a part of it');
select public.crm_estrule('{"arza_no":"T960","apply":true}') as r \gset
select pg_temp.ok((public.crm_est('{"arza_no":"T960"}') ->> 'total')::numeric = 3024.50 and pg_temp.ln('3') ->> 'note' !~ 'below cost.*below cost', 'applying it twice changes nothing');

-- the client's own schedule comes first
reset role; update public.tenders set client_group = 'MINDEF' where arza_no = 'T960'; select pg_temp.as_user(2);
select pg_temp.ok((select x ->> 'ref' from jsonb_array_elements(public.crm_estrule('{"arza_no":"T960"}') -> 'lines') x where x ->> 'item_id' = '6') = 'MINDEF ZM1, Supplied and Fixed', 'MINDEF tender: MINDEF before MOE');
reset role; update public.tenders set client_group = 'Other' where arza_no = 'T960'; select pg_temp.as_user(2);

-- uplift: 10% to 20%, above 10% with a reason; for the tender or for one line
select pg_temp.err('select public.crm_estrule(''{"arza_no":"T960","up":0.25,"why":"x","apply":true}'')', '10% to 20%', 'over 20% refused');
select pg_temp.err('select public.crm_estrule(''{"arza_no":"T960","up":0.05,"apply":true}'')', '10% to 20%', '5% refused');
select pg_temp.err('select public.crm_estrule(''{"arza_no":"T960","up":0.15,"apply":true}'')', 'market reason', 'above 10% without a reason refused');
select public.crm_estrule('{"arza_no":"T960","up":0.15,"why":"Sample price rise","apply":true}');
select pg_temp.ok((pg_temp.ln('1') ->> 'rate')::numeric = 23 and public.crm_est('{"arza_no":"T960"}') ->> 'sor_why' = 'Sample price rise', '15% with a reason: 20 -> 23');
select pg_temp.set('4', '{"sup":0.2,"swhy":"Import only"}');
select public.crm_estrule('{"arza_no":"T960","up":0.1,"apply":true}');
select pg_temp.ok((pg_temp.ln('4') ->> 'rate')::numeric = 36.60 and (pg_temp.ln('1') ->> 'rate')::numeric = 22, 'one line keeps its own 20% when the tender goes back to 10%');
select pg_temp.set('4', '{"sup":null}');
select pg_temp.ok((pg_temp.ln('4') ->> 'rate')::numeric = 33.55, 'blank: back to the uplift of the tender');
select pg_temp.err('select pg_temp.set(''2'', ''{"sup":0.1}'')', 'only for a line at a SOR rate', 'no uplift on an ASOR rate');

-- a class that improves takes the line back to the ASOR rate; a rate typed by the QS is never touched
select pg_temp.set('1', '{"conf":"B"}');
select pg_temp.ok(pg_temp.ln('1') -> 'flags' ? 'now Conf. A/B', 'flagged when the class is now A or B');
select pg_temp.set('6', '{"skind":"rate","srate":61}');
select public.crm_estrule('{"arza_no":"T960","apply":true}');
select pg_temp.ok(pg_temp.ln('1') ->> 'skind' = '' and (pg_temp.ln('1') ->> 'rate')::numeric = 11.55 and (pg_temp.ln('6') ->> 'rate')::numeric = 61, 'back to our rate; the typed rate stays');
select pg_temp.set('1', '{"conf":""}'); select pg_temp.set('6', '{"skind":""}');

-- a SOR item marked doubtful is not used
select public.crm_sordoubt('{"kind":"ssor","ref":"QA3","note":"looks wrong"}');
select public.crm_esthints('{"arza_no":"T960"}');
select pg_temp.ok(pg_temp.act(public.crm_estrule('{"arza_no":"T960"}'), '4') = 'loose', 'doubtful SOR rate: listed, not used');
select public.crm_sordoubt('{"kind":"ssor","ref":"QA3","clear":true}');
select public.crm_esthints('{"arza_no":"T960"}');
select pg_temp.ok(pg_temp.act(public.crm_estrule('{"arza_no":"T960"}'), '4') = 'lift', 'mark removed: used again');

-- prelims: the lifted lines keep their share, so the other rates do not move. Net 10 x (10 + 10 + 50 + 2 + 8 + 39) = 1190, prelims 119 = GA 10%
select public.crm_estprelims('{"arza_no":"T960","items":[{"description":"Sample supervision","qty":1,"rate":119}]}');
select public.crm_estrule('{"arza_no":"T960","apply":true}');
select pg_temp.ok(pg_temp.ln('1') ->> 'skind' = 'ssor' and (pg_temp.ln('1') ->> 'ours')::numeric = 12.71 and (pg_temp.ln('2') ->> 'rate')::numeric = 12.71, 'GA stays 10% after the lift: 10 x 1.1 x 1.155 = 12.71 (12.705)');

-- the choice survives a reload of the BQ; the rule's lines are not remembered as picks of the QS
select pg_temp.ok((select count(*) from public.est_lines where arza_no = 'T960' and srule and sup = 0.1 and sbase is not null) = 4, 'four lines set by the rule');
select public.crm_estload(jsonb_build_object('arza_no', 'T960', 'file', 'y.xlsx', 'items', jsonb_build_array(jsonb_build_object('item_id', '1', 'bill', 'B1', 'description', 'Zinc gutter 150mm wide to eaves', 'unit', 'm', 'qty', 12))));
select pg_temp.ok((pg_temp.ln('1') ->> 'srule')::boolean and (pg_temp.ln('1') ->> 'amount')::numeric = 264, 'reloaded: still SOR + 10%, new quantity 12 x 22');
reset role;
select pg_temp.ok(not exists (select 1 from pricing.picks where arza_no = 'T960' and side = 'sell'), 'not remembered as a pick');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_estrule(''{"arza_no":"T960"}'')', 'permission|not allowed|cannot|Read-only', 'viewer cannot run the rule');
select pg_temp.err('select public.crm_sordoubt(''{"kind":"ssor","ref":"QA3"}'')', 'permission|not allowed|cannot|Read-only', 'viewer cannot mark a SOR item');
reset role;
rollback;
select pg_temp.ok(not exists (select 1 from public.sor_items where arza_no = 'P960'), 'test data rolled back');
