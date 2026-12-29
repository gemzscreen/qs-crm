-- v5.43.0 problem reports: who may, checks, order of the list, screenshots, resolve / reopen / delete, clean-up. Synthetic data only.
-- Users from t_proc.sql / t_roles.sql: 1 admin, 2 qs, 3 viewer.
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
select pg_temp.as_user(0);
select pg_temp.err($$select public.crm_buglist('{}')$$, 'AUTH', 'not signed in: no list');
select pg_temp.as_user(2);
select pg_temp.err($$select public.crm_buglist('{}')$$, 'admin', 'QS cannot open the list');
select pg_temp.err($$select public.crm_bugsave('{"detail":"x"}')$$, 'admin', 'QS cannot report');
select pg_temp.err($$select public.crm_bugset('{"id":1,"do":"delete"}')$$, 'admin', 'QS cannot delete');
select pg_temp.err($$select public.crm_bugshot('{"id":1}')$$, 'admin', 'QS cannot open a screenshot');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.bug_reports', 'select') and not has_table_privilege('authenticated', 'public.bug_shots', 'select')
  and not has_function_privilege('authenticated', 'public.crm_bugfixed(bigint[],text,text)', 'execute') and not has_function_privilege('anon', 'public.crm_buglist(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.crm_bugsave(jsonb)', 'execute'), 'grants');
select pg_temp.as_user(1);
select pg_temp.err($$select public.crm_bugsave('{"detail":"  "}')$$, 'few words', 'a text is needed');
select pg_temp.err($$select public.crm_bugsave('{"detail":"x","kind":"Other"}')$$, 'Kind must', 'known kinds only');
select pg_temp.err($$select public.crm_bugsave('{"detail":"x","shots":["data:text/html;base64,AAAA"]}')$$, 'JPG', 'pictures only');
select pg_temp.err($$select public.crm_bugsave('{"detail":"x","shots":["data:image/jpeg;base64,AA\"onerror=1"]}')$$, 'JPG', 'nothing but base64 in a picture');
select pg_temp.err($$select public.crm_bugsave('{"detail":"x","shots":["a","a","a","a","a"]}')$$, 'At most 4', 'at most 4 pictures');
select pg_temp.err($$select public.crm_bugsave(jsonb_build_object('detail', 'x', 'shots', jsonb_build_array('data:image/jpeg;base64,' || repeat('A', 700000))))$$, 'too large', 'large picture refused');
select public.crm_bugsave('{"detail":"Total is wrong","kind":"Wrong figure","place":"FM","version":"5.43.0","errors":["12:00 boom"],"shots":["data:image/jpeg;base64,AAAA","data:image/jpeg;base64,BBBB"]}') ->> 'id' as a \gset
select public.crm_bugsave('{"detail":"Cannot save","urgent":true}') ->> 'id' as b \gset
select public.crm_buglist('{}') as l \gset
select pg_temp.ok((:'l'::jsonb ->> 'open')::int = 2 and :'l'::jsonb -> 'items' -> 0 ->> 'id' = :'b' and :'l'::jsonb -> 'items' -> 1 -> 'errors' ->> 0 = '12:00 boom', 'open list: the one that stops the work comes first');
select pg_temp.ok(jsonb_array_length(:'l'::jsonb -> 'items' -> 1 -> 'shots') = 2 and public.crm_bugshot(jsonb_build_object('id', :'l'::jsonb -> 'items' -> 1 -> 'shots' ->> 1)) ->> 'data' like '%BBBB', 'screenshots in order');
select public.crm_bugset(jsonb_build_object('id', :'b', 'do', 'resolve'));
select pg_temp.ok((public.crm_buglist('{}') ->> 'open')::int = 1 and public.crm_buglist('{"resolved":true}') -> 'items' -> 0 ->> 'id' = :'b', 'resolved: gone from the open list, kept under Resolved');
select public.crm_bugset(jsonb_build_object('id', :'b', 'do', 'reopen'));
select pg_temp.ok((public.crm_buglist('{}') ->> 'open')::int = 2, 'reopened');
select pg_temp.ok((select array_agg(x) from public.crm_bugfixed(array[:a, 999999]::bigint[], '5.43.1', 'sum corrected') x) = array[:a]::bigint[], 'closed after a release, unknown numbers ignored');
select pg_temp.ok(public.crm_buglist('{"resolved":true}') -> 'items' -> 0 ->> 'fixed_in' = '5.43.1', 'the version that fixed it is shown');
update public.bug_reports set resolved_at = now() - interval '31 days' where id = :a;
select public.crm_bugsave('{"detail":"another"}');
select pg_temp.ok(not exists (select 1 from public.bug_shots where report_id = :a) and exists (select 1 from public.bug_reports where id = :a), 'pictures go 30 days after resolving, the report stays');
select public.crm_bugset(jsonb_build_object('id', :'b', 'do', 'delete'));
select pg_temp.ok(not exists (select 1 from public.bug_reports where id = :b), 'deleted');
select pg_temp.err(format($$select public.crm_bugset('{"id":%s,"do":"resolve"}')$$, :b), 'not found', 'gone');
rollback;
