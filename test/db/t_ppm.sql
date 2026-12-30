-- v5.50.0 planned maintenance of the FM contract: rounds from the BQ, done by visit or claim, late, failed, own plan, who may, the bell. Synthetic data only.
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
begin;
select pg_temp.as_user(6);
select pg_temp.err($$select public.crm_bench('{}')$$, 'cannot open', 'Procurement cannot open it');
create or replace function pg_temp.r(no text, y int, i bigint) returns text language sql as $$ select string_agg((r ->> 'm') || ' ' || (r ->> 's'), ', ' order by r ->> 'm') from jsonb_array_elements(public.crm_fmppm(jsonb_build_object('arza_no', no, 'year', y)) -> 'items') x, jsonb_array_elements(x -> 'r') r where (x ->> 'id')::bigint = i $$;
select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Plan sample', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/PP/1',
  'commencement_date', (date_trunc('month', crm_today()) - interval '7 months')::date::text, 'completion_due', (date_trunc('month', crm_today()) + interval '53 months')::date::text))) ->> 'arza_no' as pp \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'pp', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'pp', 'rows', '[
  {"bill":"A1","ref":"A1/1 A","letter":"A","description":"Printer","unit":"No","rate":"10","qty":"20"},
  {"bill":"C2","ref":"C2/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Grass","unit":"Mth","rate":"30","qty":"60"},
  {"bill":"C4","ref":"C4/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Boards (Quarterly)","unit":"Lot","rate":"90","qty":"20"},
  {"bill":"C6","ref":"C6/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Pumps (Yearly)","unit":"Lot","rate":"90","qty":"5"}]'::jsonb, 'bills', '{"A1":"Prelims","C2":"Grass","C4":"Boards","C6":"Pumps"}'::jsonb));
select id as q from fm_items where arza_no = :'pp' and bill = 'C4' \gset
select id as g from fm_items where arza_no = :'pp' and bill = 'C2' \gset
select id as y from fm_items where arza_no = :'pp' and bill = 'C6' \gset
select to_char(crm_today() - interval '5 months', 'YYYY-MM') as m1, to_char(date_trunc('month', crm_today()) - interval '2 months', 'YYYY-MM') as m2, to_char(date_trunc('month', crm_today()) + interval '1 month', 'YYYY-MM') as m3, to_char(date_trunc('month', crm_today()) + interval '4 months', 'YYYY-MM') as m4 \gset
select to_char(date_trunc('month', crm_today()) - interval '5 months', 'YYYY-MM') as m1 \gset
select pg_temp.ok(jsonb_array_length(public.crm_fmppm(jsonb_build_object('arza_no', :'pp')) -> 'items') = 2 and pg_temp.r(:'pp', 1, :q) = :'m1' || ' late, ' || :'m2' || ' late, ' || :'m3' || ' plan, ' || :'m4' || ' plan', 'quarterly rounds from the BQ quantity; prelims and monthly work are not planned');
select pg_temp.ok(pg_temp.r(:'pp', 1, :y) = :'m4' || ' plan' and pg_temp.r(:'pp', 2, :y) ~ 'plan$', 'a yearly round');
select pg_temp.ok(public.crm_ppmalerts('{}') = '[]', 'the bell is quiet until somebody sets the plan');
select pg_temp.as_user(5);
select public.crm_fmvisitsave(jsonb_build_object('arza_no', :'pp', 'kind', 'Job sheet', 'on_date', :'m1' || '-10', 'ref', 'JS-9', 'items', jsonb_build_array(jsonb_build_object('item_id', :q)))) \gset x_
select public.crm_fmvisitsave(jsonb_build_object('arza_no', :'pp', 'kind', 'Inspection', 'on_date', :'m2' || '-10', 'result', 'Fail', 'ref', 'IN-1', 'items', jsonb_build_array(jsonb_build_object('item_id', :q)))) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :q) like :'m1' || ' done, ' || :'m2' || ' failed, %' and public.crm_fmppm(jsonb_build_object('arza_no', :'pp'))::text !~ '"(rate|amount)"', 'done by a job sheet, failed by an inspection, no amount shown');
select public.crm_fmvisitsave(jsonb_build_object('arza_no', :'pp', 'kind', 'Job sheet', 'on_date', crm_today(), 'ref', 'JS-10', 'items', jsonb_build_array(jsonb_build_object('item_id', :q)))) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :q) = :'m1' || ' done, ' || :'m2' || ' missed, ' || :'m3' || ' done, ' || :'m4' || ' plan', 'done again since: the old round is missed, no longer late or failed');
select pg_temp.as_user(2);
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'pp', 'claim_no', '1', 'period', :'m2')) ->> 'id' as k \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'lines', jsonb_build_array(jsonb_build_object('item_id', :q, 'qty', '1')))) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :q) like :'m1' || ' done, ' || :'m2' || ' done, %', 'a claimed round counts as done');
select pg_temp.err(format('select public.crm_fmppmsave(%L)', jsonb_build_object('arza_no', :'pp', 'items', '[]'::jsonb)), 'at least one', 'nothing ticked');
select pg_temp.err(format('select public.crm_fmppmsave(%L)', jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:q), 'every', 5)), 'Every 1, 2, 3', 'an odd frequency');
select pg_temp.err(format('select public.crm_fmppmsave(%L)', jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array((select min(id) from fm_items where arza_no <> :'pp')))), 'not in this FM BQ', 'an item of another contract');
select public.crm_fmppmsave(jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:g), 'every', 6, 'first', to_char(crm_today(), 'YYYY-MM'), 'team', 'Team 1')) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :g) = to_char(crm_today(), 'YYYY-MM') || ' due' and public.crm_ppmalerts('{}') -> 0 ->> 'due' = '1' and public.crm_bell() -> 'ppm' -> 0 ->> 'late' = '0', 'own plan for a monthly item: due this month, in the bell');
select public.crm_fmppmsave(jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:g), 'team', 'Team 2')) \gset x_
select pg_temp.ok((select every = 6 and team = 'Team 2' from fm_ppm where item_id = :g), 'only the field given changes');
select public.crm_fmppmsave(jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:q), 'off', true)) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :q) is null, 'left out of the plan');
select public.crm_fmppmsave(jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:q, :g), 'reset', true)) \gset x_
select pg_temp.ok(pg_temp.r(:'pp', 1, :q) is not null and pg_temp.r(:'pp', 1, :g) is null, 'back to the BQ');
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_fmppmsave(%L)', jsonb_build_object('arza_no', :'pp', 'items', jsonb_build_array(:q), 'every', 3)), 'Read-only|not allowed|only the team', 'Management reads only');
select pg_temp.as_user(6);
select pg_temp.err(format('select public.crm_fmppm(%L)', jsonb_build_object('arza_no', :'pp')), 'No access', 'Procurement stays out');
rollback;
