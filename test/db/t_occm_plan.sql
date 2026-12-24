-- v5.30.0 OCCM method statement and programme (occm.plan, crm_occmplan, crm_occmplansave). Synthetic data only.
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
create or replace function pg_temp.sv(id bigint, pl jsonb, o jsonb default '{}') returns jsonb language sql as $$ select public.crm_occmplansave(jsonb_build_object('id', id, 'plan', pl) || o) $$;

select pg_temp.as_user(2);
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0950","scope":"Sample tiling","building":"Sample block"}'::jsonb)) ->> 'id' as o \gset
select public.crm_occmprice(jsonb_build_object('id', :'o', 'header', '{"timeline":"7 Days","deduct_pct":"21"}'::jsonb, 'lines', '[{"kind":"head","no":"1.0","description":"FLOOR"},
  {"no":"1.1","basis":"SOR","item_ref":"ZZ1","description":"Hack off floor tiles","unit":"m2","qty":"45","rate":"4","cost":"2.5"},
  {"no":"1.2","basis":"Non-SOR","description":"New floor tiles","unit":"m2","qty":"45","rate":"30","cost":"21","build":[{"ref":"AB901","desc":"Tiler","unit":"hour","qty":"1","rate":"8"}],"quotes":[{"supplier":"Sample supplier A","price":"12"}]}]'::jsonb)) is not null as x \gset
insert into pricing.outputs (key, grp, parameter, unit, expr, value, sort) values ('ZZT_OUT', 'TEST', 'Test output', 'm2/man-day', '9', 9, 9999) on conflict (key) do update set value = 9;
select public.crm_occmplan(jsonb_build_object('id', :'o', 'keys', '["ZZT_OUT","NOPE"]'::jsonb)) as r \gset
select pg_temp.ok(:'r'::jsonb -> 'outputs' = '{"ZZT_OUT": 9}' and jsonb_array_length(:'r'::jsonb -> 'lines') = 3 and :'r'::jsonb -> 'plan' = 'null' and (:'r'::jsonb ->> 'can_edit')::boolean, 'the priced lines, the ASOR outputs asked for, no plan yet');
select pg_temp.ok(:'r' !~ '"(rate|cost|amount|margin|net_cost|gen_cost|supplier|quotes)"' and :'r'::jsonb -> 'lines' -> 2 -> 'build' -> 0 = '{"ref":"AB901","desc":"Tiler","unit":"hour","qty":1}', 'no rate, cost, margin or supplier in what the client document is made from');
select '{"start":"2027-01-04","weekend":"0000101","est":12,"acts":[{"code":"a010","k":"start","name":"Mobilise","dur":1,"teams":1,"after":"","refs":[],"basis":"Allowance","check":false},
  {"code":"A020","k":"tile","name":"Tiling","dur":6,"teams":2,"after":"A010","refs":["1.1","1.2"],"check":true}],"method":[{"key":"scope","title":"Scope","text":"  Tiling  "}]}'::jsonb as pl \gset

select pg_temp.as_user(4);
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'), 'only QS and admin', 'a project manager reads the programme but does not change it');
select pg_temp.ok(not (public.crm_occmplan(jsonb_build_object('id', :'o')) ->> 'can_edit')::boolean, 'read only for the project manager');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_occmplan(%L)', jsonb_build_object('id', :'o')), 'cannot', 'site has no OCCM pricing, so no programme here either');
select pg_temp.as_user(2);
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb - 'est'), 'estimated duration', 'no estimate, no save');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"start":"2027-02-30"}'), 'date', 'a real start date');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"weekend":"1111111"}'), 'rest days', 'rest days checked');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"acts":[]}'), '1 to 80', 'at least one activity');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"acts":[{"code":"A1","name":"x","dur":1},{"code":"a1","name":"y","dur":1}]}'), 'listed twice', 'a code once only');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"acts":[{"code":"A1","name":"x","dur":"1.5"}]}'), 'whole number', 'whole days');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"acts":[{"code":"A 1","name":"x","dur":1}]}'), 'letters and numbers', 'codes checked');
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'::jsonb || '{"method":[{"title":" ","text":"x"}]}'), 'no title', 'sections need a title');

select to_jsonb(x) - 'plan' - 'updated_at' - 'updated_by' as before from public.occm x where id = :'o' \gset
select pg_temp.sv(:'o', :'pl') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'timeline' = '7 Days' and (:'r'::jsonb -> 'plan' ->> 'timeline')::int = 30 and :'r'::jsonb -> 'plan' -> 'acts' -> 0 ->> 'code' = 'A010' and :'r'::jsonb -> 'plan' -> 'method' -> 0 ->> 'text' = 'Tiling', '12 days of work: the time for completion is 30; the timeline of the proposal stays until asked');
select pg_temp.ok((select to_jsonb(x) - 'plan' - 'updated_at' - 'updated_by' from public.occm x where id = :'o') = :'before'::jsonb, 'amounts, status and everything else of the OCCM stay as they were');
select pg_temp.sv(:'o', :'pl'::jsonb || '{"est":41}', '{"timeline":true}') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'timeline' = '41 Days' and (:'r'::jsonb -> 'plan' ->> 'timeline')::int = 41, 'longer than 30 days: the timeline is the estimate');
select public.crm_occmrev(jsonb_build_object('id', :'o', 'note', 'Client asked')) is not null as x \gset
select pg_temp.sv(:'o', :'pl', '{"timeline":true}') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'timeline' = '30 Days' and (public.crm_occmrevget(jsonb_build_object('id', :'o', 'rev', 0)) -> 'plan' ->> 'timeline')::int = 41, 'each revision keeps its own programme');
select pg_temp.ok((public.crm_occmpricing(jsonb_build_object('id', :'o')) -> 'tot' ->> 'measured')::numeric = 1530.00, 'the pricing is unchanged: 45 x 4 + 45 x 30');
select pg_temp.ok(public.crm_occmplansave(jsonb_build_object('id', :'o', 'plan', null)) -> 'plan' = 'null', 'the plan can be removed');
select pg_temp.sv(:'o', :'pl') is not null as x \gset
update public.occm set status = 'Approved' where id = :'o';
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'), 'locked', 'approved: locked for QS');
select pg_temp.as_user(1);
select pg_temp.ok(pg_temp.sv(:'o', :'pl') -> 'plan' is not null, 'admin can still correct it');
update public.occm set status = 'Closed' where id = :'o';
select pg_temp.err(format('select pg_temp.sv(%s, %L)', :'o', :'pl'), 'reopen it first', 'closed: nobody');
delete from public.occm where id = :'o'; delete from pricing.outputs where key = 'ZZT_OUT';
