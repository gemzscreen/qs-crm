-- v5.47.0 measuring on a phone: many rows in one go, each saved once; the check before sending against other tendered BQs. Synthetic data only.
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
select pg_temp.as_user(6);
select pg_temp.err($$select public.crm_bench('{}')$$, 'cannot open', 'Procurement cannot open it');
begin;
select pg_temp.as_user(1);
select arza_no as pj from bq_items where bq_set = 'Tendered' and unit is not null and arza_no in (select arza_no from projects where status not in ('Archived', 'Cancelled')) group by 1 order by count(*) desc limit 1 \gset
select item_id as it from bq_items where arza_no = :'pj' and bq_set = coalesce((crm_current(:'pj')).rev, 'Tendered') and unit is not null and item_id is not null order by id limit 1 \gset
select count(*) as n0 from asbuilt_items where arza_no = :'pj' \gset
select public.crm_qtybatch(jsonb_build_object('arza_no', :'pj', 'rows', jsonb_build_array(
  jsonb_build_object('uid', 'u-1', 'item_id', :'it', 'location', 'Room 1', 'nos', '2', 'l', '3', 'w', '1.5'), jsonb_build_object('uid', 'u-2', 'item_id', :'it', 'nos', '-1', 'l', '1', 'w', '0.5'),
  jsonb_build_object('uid', 'u-3', 'item_id', 'B9.9.Z', 'qty', '1'), jsonb_build_object('uid', 'u-4', 'vo', true, 'description', 'Extra grating', 'unit', 'm', 'qty', '4'), jsonb_build_object('item_id', :'it', 'qty', '1')))) as r \gset
select pg_temp.ok((select count(*) from jsonb_array_elements((:'r')::jsonb -> 'results') x where x ? 'id') = 3 and (select count(*) from asbuilt_items where arza_no = :'pj') = :n0 + 3, 'three rows go in, the wrong ones do not stop them');
select pg_temp.ok((:'r')::jsonb -> 'results' -> 2 ->> 'error' ~ 'not in the contract BQ' and (:'r')::jsonb -> 'results' -> 4 ->> 'error' ~ 'no number', 'each wrong row says why');
select pg_temp.ok((select sum(qty) from asbuilt_items where uid in ('u-1', 'u-2')) = 8.5, 'dimensions multiplied, the deduction taken off');
select public.crm_qtybatch(jsonb_build_object('arza_no', :'pj', 'rows', jsonb_build_array(jsonb_build_object('uid', 'u-1', 'item_id', :'it', 'nos', '2', 'l', '3', 'w', '1.5')))) as r2 \gset
select pg_temp.ok((select count(*) from asbuilt_items where arza_no = :'pj') = :n0 + 3 and (:'r2')::jsonb -> 'results' -> 0 ->> 'id' = (:'r')::jsonb -> 'results' -> 0 ->> 'id', 'a row sent twice is saved once');
select pg_temp.ok(not ((:'r')::jsonb -> 'rows' -> 0 ? 'uid') and (:'r')::jsonb ? 'items', 'the answer is the quantities page, without the inner number');
select pg_temp.err(format('select public.crm_qtybatch(%L)', jsonb_build_object('arza_no', :'pj', 'rows', '[]'::jsonb)), '1 to 200', 'an empty list');
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_qtybatch(%L)', jsonb_build_object('arza_no', :'pj', 'rows', jsonb_build_array(jsonb_build_object('uid', 'u-9', 'item_id', :'it', 'qty', '1')))), 'Read-only', 'Management cannot measure');
select pg_temp.as_user(2);
insert into tenders (arza_no, title, status) values ('P97', 'Check A', 'Preparing'), ('P98', 'Check B', 'Submitted');
insert into bq_items (arza_no, bq_set, item_id, bill, description, unit, qty, rate) values ('P98', 'Tendered', 'B1.1.A', 'B1', 'Supply and install galvanised drain grating 300 x 25 mm', 'm', 10, 50);
insert into est (arza_no) values ('P97');
insert into est_lines (arza_no, sort, item_id, bill, page, item, description, unit, qty, ckind, cnet) values ('P97', 1, 'B1.1.A', 'B1', '1/1', 'A', 'Supply and install galvanised drain grating 300 x 25 mm', 'm', 4, 'net', 100);
select pg_temp.ok((select x -> 'why' ? 'far from past' and (x ->> 'past')::numeric = 50 and x ->> 'past_from' = 'P98' from jsonb_array_elements(public.crm_estcheck('{"arza_no":"P97"}') -> 'lines') x limit 1), 'the check before sending also looks at tendered BQs in the CRM');
rollback;
