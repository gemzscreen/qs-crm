-- v5.16.0 BM Translator: shared team words (add, change, remove, who may) and the AI use limit. Synthetic data only.
-- Users from t_proc.sql / t_roles.sql: 1 admin, 2 qs, 3 viewer, 5 site.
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
delete from public.bm_words; delete from public.bm_usage; delete from public.settings where key = 'bm_ai';

select pg_temp.as_user(0);
select pg_temp.err($$select public.crm_bmlist('{}')$$, 'AUTH', 'not signed in: no list');
select pg_temp.err($$select public.crm_bmuse('{"text":"awas"}')$$, 'AUTH', 'not signed in: no AI use');
select pg_temp.as_user(5);
select public.crm_bmsave('{"ms":"  rasuk   lantai ","en":"floor beam","note":"site word"}') as w \gset
select pg_temp.ok(:'w'::jsonb ->> 'ms' = 'rasuk lantai' and (:'w'::jsonb ->> 'edit')::boolean, 'site user adds a word, spaces tidied');
select pg_temp.err($$select public.crm_bmsave('{"ms":"RASUK lantai","en":"Floor Beam"}')$$, 'already has', 'the same word twice is refused');
select pg_temp.err($$select public.crm_bmsave('{"ms":"tiang","en":" "}')$$, 'both', 'both languages are needed');
select pg_temp.as_user(3);
select pg_temp.ok((select not (x ->> 'edit')::boolean from jsonb_array_elements(public.crm_bmlist('{}') -> 'words') x), 'another person sees the word but cannot edit it');
select pg_temp.err(format($$select public.crm_bmsave('{"id":%s,"ms":"x","en":"y"}')$$, :'w'::jsonb ->> 'id'), 'Only the person', 'another person cannot change it');
select pg_temp.err(format($$select public.crm_bmdel('{"id":%s}')$$, :'w'::jsonb ->> 'id'), 'Only the person', 'another person cannot remove it');
select pg_temp.as_user(2);
select pg_temp.ok(public.crm_bmsave(jsonb_build_object('id', :'w'::jsonb ->> 'id', 'ms', 'rasuk lantai', 'en', 'floor beam', 'example', 'Periksa rasuk lantai.')) ->> 'example' = 'Periksa rasuk lantai.', 'QS corrects a word');
select pg_temp.ok(public.crm_bmlist('{}') -> 'words' -> 0 ->> 'by' <> 'Qs Person', 'the word keeps the name of who added it');

select pg_temp.as_user(3);
select pg_temp.ok(public.crm_bmuse('{"text":"Sila periksa Rasuk Lantai di blok B"}') -> 'words' -> 0 ->> 'en' = 'floor beam', 'team words found in the text go with the AI request');
insert into public.settings (key, value) values ('bm_ai', '{"per_day": 2, "per_month": 3, "max_chars": 50}');
select pg_temp.err($$select public.crm_bmuse(jsonb_build_object('text', repeat('a', 51)))$$, 'LIMIT: That text is too long', 'long text is refused');
select pg_temp.ok((public.crm_bmuse('{"text":"awas"}') ->> 'left')::int = 0, 'second use of two');
select pg_temp.err($$select public.crm_bmuse('{"text":"awas"}')$$, 'LIMIT: You have used', 'daily limit per person');
select pg_temp.ok((public.crm_bmlist('{}') -> 'ai' ->> 'used')::int = 2, 'a refused request is not counted');
select pg_temp.as_user(5);
select pg_temp.ok((public.crm_bmuse('{"text":"awas"}') ->> 'left')::int = 1, 'another person has their own daily limit');
select pg_temp.err($$select public.crm_bmuse('{"text":"awas"}')$$, 'LIMIT: The team', 'monthly limit for everyone together');
select pg_temp.ok((select sum(chars) = 43 from public.bm_usage), 'only counts are stored, not the text');

select pg_temp.ok(not has_table_privilege('authenticated', 'public.bm_words', 'select') and not has_table_privilege('authenticated', 'public.bm_usage', 'select, insert, update, delete'), 'tables closed to direct access');
select pg_temp.ok(not has_function_privilege('anon', 'public.crm_bmuse(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.crm_bmuse(jsonb)', 'execute'), 'functions only for signed-in users');
select pg_temp.as_user(5);
select pg_temp.ok(public.crm_bmdel(jsonb_build_object('id', :'w'::jsonb ->> 'id')) ? 'id', 'the person who added it removes it');
select pg_temp.ok(public.crm_bmlist('{}') -> 'words' = '[]', 'the team list is empty again');
delete from public.settings where key = 'bm_ai';
select pg_temp.as_user(0);
