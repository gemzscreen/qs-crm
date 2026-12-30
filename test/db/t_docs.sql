-- v5.46.0 document vault: who may, checks, revisions, void / delete, expiry in the bell. Synthetic data only.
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
select pg_temp.as_user(6);
select pg_temp.err($$select public.crm_docs('{}')$$, 'cannot open', 'Procurement cannot open it');
select pg_temp.as_user(2);
select pg_temp.err($$select public.crm_docsave('{"arza_no":"P04","kind":"Drawing","title":"Layout"}')$$, 'link of the file', 'a link is needed');
select pg_temp.err($$select public.crm_docsave('{"arza_no":"P04","kind":"Drawing","title":"Layout","rev":{"url":"javascript:alert(1)"}}')$$, 'https', 'https links only');
select pg_temp.err($$select public.crm_docsave('{"arza_no":"P04","kind":"Sketch","title":"Layout","rev":{"url":"https://x.test/a"}}')$$, 'kind of document', 'known kinds only');
select pg_temp.err($$select public.crm_docsave('{"arza_no":"NOPE","kind":"Drawing","title":"Layout","rev":{"url":"https://x.test/a"}}')$$, 'not found', 'an unknown tender');
select (public.crm_docsave('{"arza_no":"P04","kind":"Drawing","no":"A-101","title":"Ground floor plan","rev":{"rev":"0","date":"2026-01-05","url":"https://x.test/a0"}}') ->> 'id')::bigint as a \gset
select pg_temp.err($$select public.crm_docsave('{"arza_no":"P04","kind":"Drawing","no":"a-101","title":"Again","rev":{"url":"https://x.test/a"}}')$$, 'already in the register', 'the same number twice');
select public.crm_docsave(jsonb_build_object('id', :a, 'rev', jsonb_build_object('rev', '1', 'date', '2026-02-05', 'url', 'https://x.test/a1', 'note', 'door moved')));
select pg_temp.err(format($$select public.crm_docsave(jsonb_build_object('id', %s, 'rev', jsonb_build_object('rev', '1', 'url', 'https://x.test/a1')))$$, :a), 'already there', 'the same revision twice');
select pg_temp.ok(public.crm_docs('{"arza_no":"P04"}') -> 'docs' -> 0 -> 'revs' -> 0 ->> 'rev' = '1' and jsonb_array_length(public.crm_docs('{"arza_no":"P04"}') -> 'docs' -> 0 -> 'revs') = 2, 'newest revision first, the old one stays');
select (public.crm_docsave(jsonb_build_object('arza_no', 'P04', 'kind', 'Bond / guarantee', 'title', 'Performance bond', 'money', true, 'expires', (crm_today() + 10)::text, 'rev', jsonb_build_object('url', 'https://x.test/b'))) ->> 'id')::bigint as b \gset
select (public.crm_docsave(jsonb_build_object('kind', 'Licence / registration', 'title', 'Sample registration', 'expires', (crm_today() - 1)::text, 'rev', jsonb_build_object('url', 'https://x.test/c'))) ->> 'id')::bigint as c \gset
select pg_temp.ok(jsonb_array_length(public.crm_docalerts()) = 2 and (public.crm_docalerts() -> 0 ->> 'days')::int = -1 and public.crm_bell() ? 'doc', 'bell: run out first, then within 30 days');
select pg_temp.as_user(5);
select pg_temp.ok(jsonb_array_length(public.crm_docs('{}') -> 'docs') = 1 and not (public.crm_docs('{}') ->> 'company')::boolean, 'an engineer sees the drawing of the project, not the bond and not the company papers');
select pg_temp.err(format($$select public.crm_docset('{"id":%s,"do":"void"}')$$, :b), 'not found', 'nor can change the bond');
select pg_temp.err($$select public.crm_docsave('{"arza_no":"P04","kind":"Photos","title":"Site photos","money":true,"rev":{"url":"https://x.test/d"}}')$$, 'cannot add|amounts', 'nor add one with amounts');
select pg_temp.ok((public.crm_docsave('{"arza_no":"P04","kind":"Photos","title":"Site photos","rev":{"url":"https://x.test/d"}}') ->> 'mine')::boolean, 'an engineer adds photos to the project');
select pg_temp.err(format($$select public.crm_docset('{"id":%s,"do":"delete"}')$$, :a), 'Only the admin', 'but cannot delete what others added');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_docs('{"arza_no":"company"}') -> 'docs') = 1 and jsonb_array_length(public.crm_docs('{"q":"plan ground"}') -> 'docs') = 1 and jsonb_array_length(public.crm_docalerts()) = 0, 'Management reads all, search works, no reminders');
select pg_temp.err($$select public.crm_docsave('{"kind":"Other","title":"abc","rev":{"url":"https://x.test/d"}}')$$, 'Read-only', 'Management cannot add');
select pg_temp.as_user(2);
select public.crm_docset(jsonb_build_object('id', :a, 'do', 'void'));
select pg_temp.ok(jsonb_array_length(public.crm_docs('{"kinds":["Drawing"]}') -> 'docs') = 0 and jsonb_array_length(public.crm_docs('{"kinds":["Drawing"],"void":true}') -> 'docs') = 1, 'void: out of the list, still in the register');
select pg_temp.err(format($$select public.crm_docsave('{"id":%s,"rev":{"url":"https://x.test/z"}}')$$, :a), 'void', 'no new revision on a void document');
select pg_temp.as_user(1);
select public.crm_docset(jsonb_build_object('id', :a, 'do', 'delete'));
select pg_temp.ok(not exists (select 1 from public.doc_revs where doc_id = :a), 'deleted by the admin with its revisions');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.docs', 'select') and not has_function_privilege('anon', 'public.crm_docs(jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.crm_docrow(jsonb, boolean)', 'execute'), 'grants');
rollback;
