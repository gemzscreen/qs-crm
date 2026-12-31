-- v5.54.3: OCCM register - daywork locks on approval, a daywork-only OCCM goes through every step, the proposal margin does not follow the final total. Synthetic; rolled back at the end.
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
create or replace function pg_temp.sv(p_id bigint, f jsonb) returns text language sql as $$ select format('select public.crm_occmsave(%L)', jsonb_build_object('id', p_id, 'fields', f)) $$;
create or replace function pg_temp.go(p_id bigint, p_to text, x jsonb default '{}') returns text language sql as $$ select format('select public.crm_occmstatus(%L)', jsonb_build_object('id', p_id, 'to', p_to) || x) $$;
-- plpgsql: they see what the same statement changed
create or replace function pg_temp.o(p_id bigint) returns jsonb language plpgsql as $$ begin return (select public.crm_occmj(o) from public.occm o where id = p_id); end $$;
create or replace function pg_temp.wo(p_id bigint) returns text language plpgsql as $$ begin return (select w.status || ' ' || v.approved_value from public.work_orders w join public.wo_values v on v.wo_id = w.id where w.id = (select wo_id from public.occm where id = p_id)); end $$;
select pg_temp.as_user(2);
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset

-- ---------- daywork after approval ----------
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-F01","scope":"lock test","total":"10000","net_cost":"6000","daywork":"500"}'::jsonb)) ->> 'id' as o1 \gset
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o1, '{"daywork":"600"}')), 'draft: a QS changes the daywork');
select pg_temp.ok(pg_temp.does(pg_temp.go(:o1, 'Submitted')) and pg_temp.does(pg_temp.sv(:o1, '{"daywork":"500"}')) and pg_temp.does(pg_temp.go(:o1, 'Approved', '{"client_occm_no":"F-1"}')), 'submitted (still open), approved');
select pg_temp.ok(pg_temp.wo(:o1) = 'Approved 8400.00', 'work order 10,000 less 21% + 500 = 8,400.00');
select pg_temp.err(pg_temp.sv(:o1, '{"daywork":"2000"}'), 'daywork and net cost are locked', 'approved: a QS cannot change the daywork');
select pg_temp.err(pg_temp.sv(:o1, '{"daywork":""}'), 'locked', 'nor clear it');
select pg_temp.err(pg_temp.sv(:o1, '{"total":"11000"}'), 'locked', 'the total stays locked');
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o1, '{"daywork":"500.0","notes":"note","lad_amount":"10"}')) and (pg_temp.o(:o1) ->> 'notes') = 'note', 'the same daywork sent along (an old open page) does not stop the other fields');
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o1, '{"final_total":"7000"}')) and (pg_temp.o(:o1) ->> 'value')::numeric = 6030 and (pg_temp.o(:o1) ->> 'after')::numeric = 8400, 'the final total stays open: value to claim 6,030.00, value of the proposal 8,400.00');
select pg_temp.ok((pg_temp.o(:o1) ->> 'margin')::numeric = 2400 and (pg_temp.o(:o1) ->> 'margin_pct')::numeric = 0.2857, 'the proposal margin stays 2,400.00 (28.6%) with a final total');
select pg_temp.as_user(1);
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o1, '{"daywork":"700","final_total":""}')) and pg_temp.wo(:o1) = 'Approved 8600.00', 'admin corrects the daywork, the work order follows: 8,600.00');
select pg_temp.as_user(2);

-- ---------- daywork only ----------
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-F02","scope":"daywork only","dlp_months":"6"}'::jsonb)) ->> 'id' as o2 \gset
select pg_temp.err(pg_temp.go(:o2, 'Submitted'), 'total or its daywork', 'nothing entered: not submitted');
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o2, '{"total":"0","daywork":"0"}')), 'zeros saved'); select pg_temp.err(pg_temp.go(:o2, 'Submitted'), 'total or its daywork', 'zeros: not submitted');
select pg_temp.ok(pg_temp.does(pg_temp.sv(:o2, '{"total":"","daywork":"5000","net_cost":"4000"}')) and pg_temp.does(pg_temp.go(:o2, 'Submitted')), 'daywork 5,000 and no measured total: submitted');
select pg_temp.ok(pg_temp.does(pg_temp.go(:o2, 'Approved', '{"client_occm_no":"F-2"}')) and pg_temp.wo(:o2) = 'Approved 5000.00', 'approved: work order of 5,000.00');
select pg_temp.ok(pg_temp.does(pg_temp.go(:o2, 'In progress')) and pg_temp.does(pg_temp.go(:o2, 'Practical completion')) and pg_temp.does(pg_temp.go(:o2, 'CPC')), 'started, completed, CPC');
select pg_temp.ok(pg_temp.wo(:o2) = 'Certified 5000.00' and (pg_temp.o(:o2) ->> 'value')::numeric = 5000 and (pg_temp.o(:o2) ->> 'margin')::numeric = 1000, 'work order certified, ready to claim; value 5,000.00, margin 1,000.00');
select pg_temp.ok(pg_temp.does(pg_temp.go(:o2, 'Closed')), 'closed');
-- priced in the CRM
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-F03","scope":"daywork priced"}'::jsonb)) ->> 'id' as o3 \gset
select public.crm_occmprice(jsonb_build_object('id', :o3, 'header', '{}'::jsonb, 'lines', '[{"description":"Labourer","unit":"hr","basis":"Daywork","qty":"8","rate":"12.50"}]'::jsonb)) is not null as x \gset
select pg_temp.ok(pg_temp.does(pg_temp.go(:o3, 'Submitted')), 'priced daywork only: submitted');
select pg_temp.ok((select total = 0 and daywork = 100 and after = 100 from public.occm_revs where occm_id = :o3), 'its revision is kept as sent: 100.00');
rollback;
