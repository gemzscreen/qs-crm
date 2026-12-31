-- v5.54.3: FM store and project stores - a receipt, delivery, adjustment or transfer is not taken out when later moves used its stock or its price; costs below 0; undoing a transfer checks both stores. Synthetic; rolled back at the end.
\set QUIET on
begin;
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
create or replace function pg_temp.as_user(n int) returns void language sql as $$ select set_config('request.uid', '00000000-0000-0000-0000-00000000000' || n, false) $$;
create or replace function pg_temp.does(q text) returns boolean language plpgsql as $$ begin execute q; return true; end $$;
create or replace function pg_temp.buy(p_no text, ref text, d text, q text, c text) returns void language plpgsql as $$ begin perform public.crm_fmbuy(jsonb_build_object('arza_no', p_no, 'date', public.crm_today()::text, 'supplier', 'Shop X', 'ref_no', ref, 'rows', jsonb_build_array(jsonb_build_object('description', d, 'unit', 'bag', 'qty', q, 'unit_cost', c)))); end $$;
create or replace function pg_temp.mv(st text, k text, d text, q text, x jsonb default '{}', y jsonb default '{}') returns bigint language plpgsql as $$ begin perform public.crm_stockmove(jsonb_build_object('store', st, 'kind', k, 'date', public.crm_today()::text, 'note', 'count', 'rows', jsonb_build_array(jsonb_build_object('ikey', 'X:' || lower(d) || '|bag', 'description', d, 'unit', 'bag', 'qty', q) || x)) || y);
  return (select max(id) from public.stock_moves where store = st and ikey = 'X:' || lower(d) || '|bag'); end $$;
create or replace function pg_temp.del(p_ref text) returns text language sql as $$ select format('select public.crm_fmbuydelete(%L)', jsonb_build_object('id', (select id from public.fm_purchases where ref_no = p_ref))) $$;
create or replace function pg_temp.undo(p_id bigint) returns text language sql as $$ select format('select public.crm_stockundo(%L)', jsonb_build_object('id', p_id)) $$;
create or replace function pg_temp.st(p_store text, d text) returns text language plpgsql as $$ declare k text := 'X:' || lower(d) || '|bag'; begin return trim_scale(public.crm_stbal(p_store, k)) || ' @ ' || trim_scale(public.crm_stavg(p_store, k)); end $$;   -- plpgsql: sees what the same statement changed
select pg_temp.as_user(2);
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset

-- ---------- a purchase taken out after issues ----------
select pg_temp.buy(:'tc', 'SF-1', 'Cement F', '10', '10'); select pg_temp.buy(:'tc', 'SF-2', 'Cement F', '10', '20');
select pg_temp.mv(:'tc', 'issue', 'Cement F', '19') as i1 \gset
select pg_temp.buy(:'tc', 'SF-3', 'Cement F', '10', '10');
select pg_temp.ok(pg_temp.st(:'tc', 'Cement F') = '11 @ 10.4545', '10 at 10 + 10 at 20, 19 issued at 15, 10 at 10: 11 bags left');
select pg_temp.err(pg_temp.del('SF-2'), 'Cannot remove this receipt: Cement F has already been issued.*Undo those first', 'receipt 2 stays: 19 bags were issued out of 20 (it was removed, and the average became -85.00)');
select pg_temp.ok(pg_temp.st(:'tc', 'Cement F') = '11 @ 10.4545', 'nothing changed');
select pg_temp.ok(pg_temp.does(pg_temp.del('SF-3')), 'the last receipt goes: nothing was issued after it');
select pg_temp.ok(pg_temp.does(pg_temp.undo(:i1)) and pg_temp.does(pg_temp.del('SF-2')) and pg_temp.st(:'tc', 'Cement F') = '10 @ 10', 'as the message says: undo the issue, then the receipt goes; 10 bags at 10.00');
select pg_temp.buy(:'tc', 'SG-1', 'Cement G', '10', '10'); select pg_temp.buy(:'tc', 'SG-2', 'Cement G', '10', '100');
select pg_temp.mv(:'tc', 'issue', 'Cement G', '5') as i2 \gset
select pg_temp.err(pg_temp.del('SG-2'), 'using its stock or its price', 'enough stock is left, but the 5 issued at 55.00 hold its price: without it the average would be -35.00');
select pg_temp.err(pg_temp.del('SG-1'), 'using its stock or its price', 'the first receipt stays for the same reason');
select pg_temp.buy(:'tc', 'SH-1', 'Cement H', '10', '12.50'); select pg_temp.buy(:'tc', 'SH-2', 'Cement H', '10', '12.50');
select pg_temp.mv(:'tc', 'issue', 'Cement H', '5') is not null as x \gset
select pg_temp.ok(pg_temp.does(pg_temp.del('SH-2')) and pg_temp.st(:'tc', 'Cement H') = '5 @ 12.5', 'the same receipt typed twice: one goes, because the issue had enough stock and the same average without it');
select pg_temp.mv(:'tc', 'issue', 'Cement H', '3') is not null as x \gset
select pg_temp.err(pg_temp.del('SH-1'), 'already been issued', 'the other one stays');
select pg_temp.buy(:'tc', 'SI-1', 'Cement I', '10', '10'); select pg_temp.buy(:'tc', 'SI-2', 'Cement I', '10', '30');
select pg_temp.mv(:'tc', 'adjust', 'Cement I', '1') as a1 \gset
select pg_temp.err(pg_temp.del('SI-2'), 'adjusted after it', 'one bag counted in at the average of 20.00: the receipt stays until that is undone');
select pg_temp.ok(pg_temp.does(pg_temp.undo(:a1)) and pg_temp.does(pg_temp.del('SI-2')) and pg_temp.st(:'tc', 'Cement I') = '10 @ 10', 'count undone, receipt removed');

-- ---------- a delivery with two lines of the same item ----------
select po_no as po, store as st from public.purchase_orders where store <> 'MAIN' and status in ('Issued', 'Part delivered', 'Delivered') order by po_no limit 1 \gset
insert into public.deliveries (po_no, store, del_date, by_id) values (:'po', :'st', public.crm_today(), '00000000-0000-0000-0000-000000000002') returning id as dl \gset
insert into public.stock_moves (store, kind, move_date, ikey, description, unit, qty, delivery_id) select :'st', 'Receipt', public.crm_today(), 'X:two|bag', 'Two', 'bag', 10, :dl from generate_series(1, 2);
insert into public.stock_costs select id, 5 from public.stock_moves where delivery_id = :dl;
select pg_temp.mv(:'st', 'issue', 'Two', '8') as i3 \gset
select pg_temp.err(format('select public.crm_podeldelete(%L)', jsonb_build_object('id', :dl)), 'Cannot remove this delivery: Two has already been issued', 'two lines of 10 are 20 bags: with 8 issued the delivery stays (it left -8 bags)');
select pg_temp.ok(pg_temp.does(pg_temp.undo(:i3)) and pg_temp.does(format('select public.crm_podeldelete(%L)', jsonb_build_object('id', :dl))) and coalesce(pg_temp.st(:'st', 'Two'), '0') = '0', 'issue undone: the delivery goes');

-- ---------- unit cost of an adjustment ----------
select pg_temp.err(format('select pg_temp.mv(%L, ''adjust'', ''Paint F'', ''10'', ''{"unit_cost":"-50"}'')', :'tc'), 'Paint F: the unit cost must be an amount', 'a cost below 0 is refused (stock value was -500.00)');
select pg_temp.err(format('select pg_temp.mv(%L, ''adjust'', ''Paint F'', ''10'', ''{"unit_cost":"abc"}'')', :'tc'), 'must be an amount', 'words are refused with a message');
select pg_temp.mv(:'tc', 'adjust', 'Paint F', '10', '{"unit_cost":"1,250.50"}') is not null as x \gset
select pg_temp.mv(:'tc', 'adjust', 'Paint G', '10', '{"unit_cost":"0"}') is not null as x \gset
select pg_temp.ok(pg_temp.st(:'tc', 'Paint F') = '10 @ 1250.5' and pg_temp.st(:'tc', 'Paint G') = '10 @ 0', '1,250.50 and 0 are fine');
select pg_temp.err('insert into public.stock_costs values ((select max(id) from public.stock_moves) + 1, -1)', 'stock_costs_unit_cost_min', 'the table refuses a cost below 0 too');

-- ---------- undoing a transfer ----------
select arza_no as pa from public.projects where status not in ('Archived', 'Cancelled') and arza_no <> :'tc' order by arza_no limit 1 \gset
select pg_temp.mv('MAIN', 'adjust', 'Moved F', '10', '{"unit_cost":"4"}') is not null as x \gset
select pg_temp.mv('MAIN', 'transfer', 'Moved F', '4', '{}', jsonb_build_object('to_store', :'pa')) as t1 \gset
select pg_temp.mv(:'pa', 'issue', 'Moved F', '1') as i4 \gset
select pg_temp.err(pg_temp.undo(:t1), 'Cannot undo this transfer: in store ' || :'pa' || ', Moved F has already been issued.*then undo it', 'the moved stock was used there');
select pg_temp.ok(pg_temp.does(pg_temp.undo(:i4)), 'that issue undone');
savepoint a; update public.projects set status = 'Archived' where arza_no = :'pa';
select pg_temp.err(pg_temp.undo(:t1), 'is archived', 'QS cannot take stock out of an archived project by undoing the transfer');
select pg_temp.as_user(1); select pg_temp.ok(pg_temp.does(pg_temp.undo(:t1)), 'admin can, as for a new transfer');
rollback to a; select pg_temp.as_user(2);
select pg_temp.ok(pg_temp.does(pg_temp.undo((select pair_id from public.stock_moves where id = :t1))) and pg_temp.st('MAIN', 'Moved F') = '10 @ 4' and coalesce(pg_temp.st(:'pa', 'Moved F'), '0') = '0', 'an open project: undone from either side, both stores right');

-- ---------- 900 made-up moves in any order: never less than nothing, never a cost below 0 ----------
create temp table bad (what text);
do $$
declare no text := (select arza_no from public.tenders where title = 'Sample FM term contract (5 years)'); i int; r numeric; id_ bigint; ok_ int := 0; no_ int := 0; b numeric; a numeric; lo numeric; hi numeric;
begin
  perform setseed(0.3);
  for i in 1..900 loop
    r := random();
    begin
      if r < 0.32 then perform pg_temp.buy(no, 'RND-' || i, 'Rnd', (1 + floor(random() * 20))::text, round((1 + random() * case when random() < 0.2 then 200 else 9 end)::numeric, 2)::text);
      elsif r < 0.62 then perform pg_temp.mv(no, 'issue', 'Rnd', (1 + floor(random() * 15))::text);
      elsif r < 0.70 then perform pg_temp.mv(no, 'adjust', 'Rnd', (floor(random() * 9) - 4)::text);
      elsif r < 0.85 then select id into id_ from public.fm_purchases where ref_no like 'RND-%' order by random() limit 1; perform public.crm_fmbuydelete(jsonb_build_object('id', id_));
      else select id into id_ from public.stock_moves where store = no and ikey = 'X:rnd|bag' and kind <> 'Receipt' order by id desc limit 1 offset floor(random() * 3); perform public.crm_stockundo(jsonb_build_object('id', id_)); end if;
      ok_ := ok_ + 1;
    exception when others then no_ := no_ + 1; if sqlstate <> 'P0001' then insert into bad values (i || ': ' || sqlerrm); end if; end;
    select min(z.run) into b from (select sum(qty) over (order by id) run from public.stock_moves where store = no and ikey = 'X:rnd|bag') z;
    a := public.crm_stavg(no, 'X:rnd|bag');
    select min(c.unit_cost), max(c.unit_cost) into lo, hi from public.stock_moves m join public.stock_costs c on c.move_id = m.id where m.store = no and m.ikey = 'X:rnd|bag' and m.kind = 'Receipt';
    if b < 0 or a < 0 then insert into bad values (i || ': balance ' || b || ', average ' || a); end if;
  end loop;
  if ok_ < 300 or no_ < 50 then insert into bad values ('too few moves: ' || ok_ || ' done, ' || no_ || ' refused'); end if;
end $$;
select pg_temp.ok(not exists (select 1 from bad), '900 made-up purchases, issues, counts, removals and undos: ' || coalesce((select string_agg(what, '; ') from (select * from bad limit 3) z), 'no balance or cost below 0'));
select pg_temp.ok(not has_function_privilege('anon', 'public.crm_stcut(text, bigint[], text)', 'execute') and not has_function_privilege('authenticated', 'public.crm_stcut(text, bigint[], text)', 'execute'), 'the new helper cannot be called through the API');
rollback;
