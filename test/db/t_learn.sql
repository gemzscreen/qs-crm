-- v5.18.0 ASOR learning: picks remembered per wording + unit, offered in the next tender at today's price, never for other numbers; warnings before an
-- estimate is sent; bidders with rank; duplicate resources merged and undone. Synthetic data only. Runs last (users 2 qs, 3 viewer, 7 Pricing viewer).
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
create or replace function pg_temp.lid(t text, itm text) returns bigint language sql as $$ select id from public.est_lines where arza_no = t and item_id = itm $$;
create or replace function pg_temp.hint(t text, itm text) returns jsonb language sql as $$ select hint -> 'learn' from public.est_lines where arza_no = t and item_id = itm $$;
create or replace function pg_temp.bq(t text) returns jsonb language sql as $$ select public.crm_estload(jsonb_build_object('arza_no', t, 'file', 'x.xlsx', 'items', jsonb_build_array(
  jsonb_build_object('item_id', 'A1', 'bill', 'B1', 'description', 'Learnt widget fence panel 100mm high galvanised', 'unit', 'm2', 'qty', 10),
  jsonb_build_object('item_id', 'A2', 'bill', 'B1', 'description', 'Learnt widget fence panel 150 mm high galvanised', 'unit', 'm2', 'qty', 10),
  jsonb_build_object('item_id', 'A3', 'bill', 'B1', 'description', 'Learnt widget fence panel 100mm high galvanised', 'unit', 'm', 'qty', 10),
  jsonb_build_object('item_id', 'A4', 'bill', 'B1', 'description', 'Remove learnt widget fence panel 100mm high galvanised', 'unit', 'm2', 'qty', 10),
  jsonb_build_object('item_id', 'A5', 'bill', 'B1', 'description', 'Learnt widget fence panel, 100mm high, galvanised, green', 'unit', 'sqm', 'qty', 10)))) $$;
reset role;
insert into public.tenders (arza_no, title, client, client_group, status, our_sum) values ('T981', 'Learn one', 'Sample', 'JKR', 'Pricing', 1000), ('T982', 'Learn two', 'Sample', 'JKR', 'Pricing', null);
insert into pricing.resources (code, name, unit, price, conf, price_date, grp) values ('M9801', 'Zzq keep item', 'nos', 10, 'B', current_date, 'Materials'), ('M9802', 'Zzq gone item', 'nos', 12, 'C', current_date - 400, 'Materials'), ('M9803', 'Zzq other', 'kg', 1, 'C', null, 'Materials');
select code as bu from pricing.bu where used > 0 and err = '' and public.crm_estunit(unit) = 'm2' and code not in (select res from pricing.bu_lines) order by code limit 1 \gset
select pg_temp.as_user(2);
select pg_temp.bq('T981'); select pg_temp.bq('T982');
select pg_temp.ok(pg_temp.hint('T982', 'A1') is null, 'nothing remembered yet');
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A1'), 'ckind', 'bu', 'cref', :'bu'));
select public.crm_esthints('{"arza_no":"T982"}');
select pg_temp.ok(pg_temp.hint('T982', 'A1') ->> 'ref' = :'bu' and (pg_temp.hint('T982', 'A1') ->> 'score')::numeric = 1 and pg_temp.hint('T982', 'A1') ->> 'last' = 'T981'
  and (pg_temp.hint('T982', 'A1') ->> 'value')::numeric = (select round(used, 2) from pricing.bu where code = :'bu'), 'the pick of T981 is offered in T982 at today''s cost');
select pg_temp.ok(pg_temp.hint('T982', 'A2') is null, 'not offered for 150 mm');
select pg_temp.ok(pg_temp.hint('T982', 'A3') is null, 'not offered for another unit');
select pg_temp.ok(pg_temp.hint('T982', 'A4') is null, 'not offered for a removal item');
select pg_temp.ok((pg_temp.hint('T982', 'A5') ->> 'score')::numeric between 0.85 and 0.99, 'near wording: offered with a lower match');
select pg_temp.ok((select x ->> 'kind' = 'learn' and x ->> 'use' = 'bu' from jsonb_array_elements(public.crm_estsuggest(jsonb_build_object('arza_no', 'T982', 'id', pg_temp.lid('T982', 'A1')))) with ordinality z(x, o) where o = 1),
  'the remembered pick comes first in the suggestions of a line');
select public.crm_estaccept('{"arza_no":"T982","kind":"learn"}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'applied')::int = 1
  and (select ckind = 'bu' and cref = :'bu' from public.est_lines where id = pg_temp.lid('T982', 'A1')) and (select ckind = '' from public.est_lines where id = pg_temp.lid('T982', 'A5')),
  'bulk accept takes only exactly the same wording');
reset role;
select pg_temp.ok((select count(*) from pricing.picks where arza_no = 'T982') = 0, 'a bulk accept is not remembered before the estimate is sent');
select pg_temp.as_user(2);
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A1'), 'ckind', 'res', 'cref', 'M9802'));
reset role;
select pg_temp.ok((select count(*) = 1 and max(ref) = 'M9802' from pricing.picks where arza_no = 'T981'), 'a changed pick replaces the old one of the same tender');
select pg_temp.as_user(2);
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A1'), 'ckind', 'net', 'cnet', 5));
reset role;
select pg_temp.ok((select count(*) from pricing.picks where arza_no = 'T981') = 0, 'a typed figure is not remembered');

-- warnings before sending
insert into pricing.past (tender, item, description, unit, rate, used) values ('T975', '1', 'Learnt widget fence panel 150mm high galvanised', 'm2', 100, 90), ('T976', '1', 'Learnt widget fence panel 100mm high galvanised', 'm2', 20, 18);
insert into pricing.quotes (id, supplier, code, item, unit, price, price_quoted, quote_date, status) values ('Q-98001', 'Zzq Trading', 'M9802', 'gone', 'nos', 12, 12, current_date - 90, 'Logged'), ('Q-98002', 'Zzq Trading', 'M9801', 'keep', 'nos', 10, 10, current_date - 5, 'Logged');
select pg_temp.as_user(2);
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A2'), 'ckind', 'net', 'cnet', 40));
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A1'), 'ckind', 'net', 'cnet', 18));
select public.crm_estline(jsonb_build_object('arza_no', 'T981', 'id', pg_temp.lid('T981', 'A4'), 'ckind', 'res', 'cref', 'M9802', 'skind', 'rate', 'srate', 2));
create temp table ck as select public.crm_estcheck('{"arza_no":"T981"}') j;
create or replace function pg_temp.w(itm text) returns jsonb language sql as $$ select x from ck, jsonb_array_elements(j -> 'lines') x where x ->> 'item_id' = itm $$;
select pg_temp.ok(pg_temp.w('A2') -> 'why' ? 'far from past' and (pg_temp.w('A2') ->> 'past')::numeric = 100 and pg_temp.w('A2') ->> 'past_from' = 'T975', 'a rate far below our past rate of the same item is shown with that rate');
select pg_temp.ok(pg_temp.w('A1') is null, 'a rate near our past rate gives no warning');
select pg_temp.ok(pg_temp.w('A4') -> 'why' ?& array['below cost', 'unit differs'] and (pg_temp.w('A4') ->> 'red')::boolean and (pg_temp.w('A4') ->> 'loss')::numeric = 100
  and (select (j ->> 'red')::int from ck) = 1, 'below cost in red with the loss: 10 x (12 - 2)');
select pg_temp.ok((select x -> 'why' ?& array['price over 12 months old', 'one supplier only', 'quotes expired'] and (x ->> 'value')::numeric = 120 from ck, jsonb_array_elements(j -> 'prices') x where x ->> 'code' = 'M9802'),
  'old price, one supplier and expired quote are shown for the resource with its value');
select pg_temp.ok((select (j -> 'typed' ->> 'n')::int = 2 and (j -> 'typed' ->> 'value')::numeric = 580 from ck), 'typed costs that do not follow ASOR are counted');
select pg_temp.as_user(3);
select pg_temp.ok(public.crm_estcheck('{"arza_no":"T981"}') ? 'lines', 'a viewer reads the warnings');
select pg_temp.as_user(7);
select pg_temp.err('select public.crm_estcheck(''{"arza_no":"T981"}''::jsonb)', 'permission|not allowed|cannot', 'a Pricing viewer does not');

-- merge and undo
select pg_temp.err('select public.crm_prmerge(''{"keep":"M9801","gone":"M9802","why":"x"}''::jsonb)', 'permission|not allowed|cannot', 'a Pricing viewer cannot merge');
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_prmerge(''{"keep":"M9801","gone":"M9803","why":"x"}''::jsonb)', 'cannot be merged', 'different units are refused');
select pg_temp.err('select public.crm_prmerge(''{"keep":"M9801","gone":"M9802"}''::jsonb)', 'Say why', 'a merge needs a reason');
select public.crm_prmerge('{"keep":"m9801","gone":"M9802","why":"same item"}') as r \gset
reset role;
select pg_temp.ok((:'r'::jsonb ->> 'quotes')::int = 1 and not exists (select 1 from pricing.resources where code = 'M9802') and (select count(*) from pricing.quotes where code = 'M9801') = 2
  and (select price from pricing.resources where code = 'M9801') = 10 and (select cref from public.est_lines where id = pg_temp.lid('T981', 'A4')) = 'M9801'
  and (select ref from pricing.picks where arza_no = 'T981') = 'M9801', 'merged: quotes, estimate line and memory moved, price unchanged');
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_prmerge('{}') -> 'merges' -> 0 ->> 'gone') = 'M9802', 'the merge is listed');
select public.crm_prmerge(jsonb_build_object('undo', :'r'::jsonb -> 'id'));
reset role;
select pg_temp.ok((select price = 12 and conf = 'C' and name = 'Zzq gone item' from pricing.resources where code = 'M9802') and (select code from pricing.quotes where id = 'Q-98001') = 'M9802'
  and (select code from pricing.quotes where id = 'Q-98002') = 'M9801' and (select cref from public.est_lines where id = pg_temp.lid('T981', 'A4')) = 'M9802'
  and (select ref from pricing.picks where arza_no = 'T981') = 'M9802', 'undone: everything is back as it was');
select pg_temp.as_user(2);
select pg_temp.err('select public.crm_prmerge(jsonb_build_object(''undo'', (select max((x ->> ''id'')::int) from jsonb_array_elements(public.crm_prmerge(''{}''::jsonb) -> ''merges'') x)))', 'already undone', 'a merge is undone once');

-- three figures: the winning rate counts only once it is entered for a line priced from the build-up
select public.crm_estline(jsonb_build_object('arza_no', 'T982', 'id', pg_temp.lid('T982', 'A1'), 'ckind', 'bu', 'cref', :'bu'));
reset role;
insert into pricing.past_bq (tender, description, unit, rate, win_rate) values ('T982', 'Learnt widget fence panel 100mm high galvanised', 'm2', 30, 26);
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_prbus() -> 'figs' -> :'bu' ->> 'win')::numeric = 26 and (public.crm_prbu(jsonb_build_object('code', :'bu')) -> 'fig' ->> 'win')::numeric = 26, 'winning rate shown beside our cost and rate');

-- bidders
select pg_temp.ok(jsonb_array_length(public.crm_tbids('{"arza_no":"T981"}') -> 'bids') = 1, 'only ARZA until bidders are entered');
select public.crm_tbids('{"arza_no":"T981","bids":[{"bidder":"Sample A","amount":900},{"bidder":"Sample B","amount":1200},{"bidder":"Sample C"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'our_rank')::int = 2 and (:'r'::jsonb ->> 'others')::int = 3 and (select (x ->> 'above_low')::numeric from jsonb_array_elements(:'r'::jsonb -> 'bids') x where (x ->> 'ours')::boolean) = 11.1
  and (select x ->> 'rank' is null from jsonb_array_elements(:'r'::jsonb -> 'bids') x where x ->> 'bidder' = 'Sample C'), 'ranked: ARZA 2nd, 11.1% above the lowest; no price = no rank');
select pg_temp.err('select public.crm_tbids(''{"arza_no":"T981","bids":[{"bidder":"A"},{"bidder":"a"}]}''::jsonb)', 'twice', 'a bidder listed twice is refused');
select pg_temp.as_user(3);
select pg_temp.err('select public.crm_tbids(''{"arza_no":"T981","bids":[]}''::jsonb)', 'permission|not allowed|cannot', 'a viewer cannot change the bidders');

-- a past workbook's own code is not our resource of the same code
reset role;
insert into pricing.past (tender, item, description, unit, rate, used, lines) values ('T977', '1', 'Zzq container', 'nos', 999, 999, '[{"res":"M9801","description":"Ocean freight per container","qty":1,"unit":"trip","price":999,"amount":999},{"res":"M9803","description":"Zzq other thing","qty":2,"unit":"kg","price":3,"amount":6}]');
select pg_temp.as_user(2);
select public.crm_prtop('{"n":500}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'other_items')::numeric >= 999 and not exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'rows') x where x ->> 'code' = 'M9801')
  and exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'rows') x where x ->> 'code' = 'M9803'), 'refresh list: same code with another wording is left out, the same item counts');
reset role; select id as pid from pricing.past where tender = 'T977' \gset
update pricing.resources set price = 4 where code = 'M9803';
select pg_temp.as_user(2);
select public.crm_prpromote(jsonb_build_object('id', :pid, 'code', 'ZZ-977', 'trade', 'Test'));
select pg_temp.ok((public.crm_prbu('{"code":"ZZ-977"}') -> 'bu' ->> 'used')::numeric = 1007, 'promote: the other item keeps its past price (999), the same item takes today''s (2 x 4)');

-- v5.18.1: a build-up labelled as a past job total is flagged and left out of the bulk accept
reset role;
insert into public.tenders (arza_no, title) values ('T978', 'Past job guard') on conflict do nothing;
select pg_temp.as_user(2);
select public.crm_prbusave('{"code":"ZZ-978","new":true,"trade":"Test","unit":"lump sum","description":"PAST JOB TOTAL (T2), sized for that job only: Zzrepaint zzwhole zzbuilding zzexternal zzsurfaces","lines":[{"qty_expr":"1","fixed_price":500,"description":"x"}]}');
select public.crm_estload('{"arza_no":"T978","file":"x","items":[{"item_id":"B1.1.A","bill":"B1","description":"Zzrepaint zzwhole zzbuilding zzexternal zzsurfaces past job total T2 sized","unit":"LS","qty":1}]}');
select public.crm_estaccept('{"arza_no":"T978","kind":"bu","min_score":0.3}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'applied')::int = 0 and (:'r'::jsonb ->> 'skipped')::int = 1, 'past job total: left out of the bulk accept');
select public.crm_estline(jsonb_build_object('arza_no', 'T978', 'id', (select x -> 'id' from jsonb_array_elements(public.crm_est('{"arza_no":"T978"}') -> 'lines') x limit 1), 'ckind', 'bu', 'cref', 'ZZ-978'));
select pg_temp.ok((select x -> 'flags' ? 'past job total' and (x ->> 'cost')::numeric = 500 from jsonb_array_elements(public.crm_est('{"arza_no":"T978"}') -> 'lines') x limit 1), 'past job total: the QS can still pick it, and it is flagged');
