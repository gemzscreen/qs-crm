-- v5.49.0 the faster rights check gives the answers of the permission matrix, also for unknown roles and empty values; the pages of the rate library stay quick. Synthetic data only.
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
select pg_temp.ok((select count(*) = 0 from unnest(array['admin', 'qs', 'viewer', 'pm', 'site', 'proc', 'prv', 'x', null]) r, unnest(array['dash', 'tender', 'library', 'rfq', 'rates', 'perf', 'project', 'config', 'log', 'users', 'pricing', 'zz', null]) a,
  unnest(array['read', 'write', 'manage', 'report', 'verify', 'readall', 'writeall', 'money', 'create', 'claim', null]) x
  where public.crm_can(r, a, x) is distinct from exists (select 1 from public.crm_perms() m where m.role = r and m.area = a and m.action = x)), 'every role, area and action as in the matrix');
select pg_temp.as_user(5);
select pg_temp.ok(public.crm_project_ok('P04', 'write') and not public.crm_project_ok('P04', 'money') and not public.crm_project_ok('P04', 'manage') and not public.crm_project_ok('NOPE', 'read'), 'a project engineer: own project, no amounts');
select pg_temp.as_user(3);
select pg_temp.ok(public.crm_project_ok('P04', 'read') and public.crm_project_ok('P04', 'money') and not public.crm_project_ok('P04', 'write'), 'Management: reads every project with its amounts');
select pg_temp.as_user(0);
select pg_temp.ok(not public.crm_project_ok('P04', 'read') and not public.crm_project_ok('P04', 'money'), 'nobody signed in: nothing');
select pg_temp.as_user(2);
insert into pricing.quotes (id, code, item, unit, price, quote_date, status, compliant, supplier, data) select 'QW' || g, (select code from pricing.resources where unit is not null order by code limit 1), 'sample', (select unit from pricing.resources where unit is not null order by code limit 1), 10 + g, crm_today(), 'Logged', true, 'Sample ' || g, '{}' from generate_series(1, 9) g;
update pricing.quotes set status = 'Rejected' where id = 'QW1'; update pricing.quotes set compliant = false where id = 'QW2'; update pricing.quotes set data = '{"Package":"Lot 1"}' where id = 'QW3'; update pricing.quotes set code = '', data = '{"No code":"one-off"}' where id = 'QW4';
update pricing.quotes set code = '' where id = 'QW5'; update pricing.quotes set price = 0 where id = 'QW6'; update pricing.quotes set unit = 'xyz' where id = 'QW7'; update pricing.quotes set data = '{"Price basis":"FOB Shanghai"}' where id = 'QW8'; update pricing.quotes set quote_date = crm_today() - 60 where id = 'QW9';
select pg_temp.ok((select string_agg(split_part(public.crm_prwhy(q), ' ', 1), ',' order by id) = 'rejected,non-compliant,part,history,no,no,per,price,expired' from pricing.quotes q where id ~ '^QW'), 'why a quote is not used: each reason as before');
rollback;
