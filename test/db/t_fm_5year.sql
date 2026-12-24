-- v5.22.0 FM 5-year claim view: item amounts of past claims (load, clear), what they change in AttachmentA, the claim check and new claims, crm_fm5, roles.
-- Runs after t_fm_check.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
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
create or replace function pg_temp.it(no text, lab text) returns bigint language sql as $$ select id from public.fm_items i where arza_no = no and public.crm_fmitem_label(i) = lab $$;
create or replace function pg_temp.f(id text, c text, s text default null) returns jsonb language sql as
$$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.crm_fmcheck(jsonb_build_object('id', id)) -> 'findings') x where x ->> 'code' = c and (s is null or x ->> 'sev' = s) $$;
create or replace function pg_temp.hist(no text, cells jsonb) returns jsonb language sql as $$ select public.crm_fmhist(jsonb_build_object('arza_no', no, 'file', 'sample.xlsx', 'cells', cells)) $$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Five-year sample', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/5Y/1',
  'commencement_date', '2025-01-01', 'completion_due', '2029-12-31'))) ->> 'arza_no' as fy \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'fy', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'fy', 'rows', '[
  {"bill":"A1","ref":"A1/1 A","letter":"A","description":"Manager","unit":"Mth","rate":"100","qty":"60"},
  {"bill":"A1","ref":"A1/1 B","letter":"B","description":"Bond","unit":"LS","rate":"1200","qty":"1"},
  {"bill":"C1","ref":"C1/1 A","bldg":"Office","letter":"A","description":"Toilets","unit":"Mth","rate":"50","qty":"60"},
  {"bill":"C1","ref":"C1/1 B","bldg":"Office","letter":"B","description":"Roof (Y)","unit":"Lot","rate":"300","qty":"5"}]'::jsonb, 'bills', '{"A1":"General","C1":"Cleaning"}'::jsonb));
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fy', 'claim_no', '1', 'period', '2025-01', 'history', '{"gross":"470","status":"Submitted","bills":"A1, C1"}'::jsonb)) ->> 'id' as h1 \gset
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fy', 'claim_no', '2', 'period', '2025-02', 'history', '{"gross":"150","status":"Submitted","bills":"A1, C1"}'::jsonb)) ->> 'id' as h2 \gset
select pg_temp.it(:'fy', 'A1/1 A') as a, pg_temp.it(:'fy', 'A1/1 B') as b, pg_temp.it(:'fy', 'C1/1 A') as c, pg_temp.it(:'fy', 'C1/1 B') as d \gset

-- ---------- the view before anything is loaded ----------
select public.crm_fm5(jsonb_build_object('arza_no', :'fy')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'start' = '2025-01' and (:'r'::jsonb ->> 'months')::int = 60 and jsonb_array_length(:'r'::jsonb -> 'items') = 4 and jsonb_array_length(:'r'::jsonb -> 'cells') = 0
  and (select sum((x ->> 'gross')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'claims') x) = 620 and :'r'::jsonb #> '{claims,0,items}' = 'null'::jsonb, 'items and claims listed; past claims have no item amounts');

-- ---------- load ----------
select pg_temp.err(format('select pg_temp.hist(%L, %L)', :'fy', '[]'), 'No item amounts', 'empty list refused');
select pg_temp.err(format('select pg_temp.hist(%L, %L)', :'fy', jsonb_build_array(jsonb_build_array(1, :a, '2025-13', 10))), 'not understood', 'wrong month refused');
select pg_temp.err(format('select pg_temp.hist(%L, %L)', :'fy', jsonb_build_array(jsonb_build_array(1, :a, '2025-01', '10x'))), 'not understood', 'wrong amount refused');
select pg_temp.err(format('select pg_temp.hist(%L, %L)', :'fy', jsonb_build_array(jsonb_build_array(9, :a, '2025-01', 10))), 'Claim No\. 9 is not a past claim', 'unknown claim refused');
select pg_temp.err(format('select pg_temp.hist(%L, %L)', :'fy', jsonb_build_array(jsonb_build_array(1, 99999999, '2025-01', 10))), 'not in this FM BQ', 'unknown item refused');
select pg_temp.hist(:'fy', jsonb_build_array(jsonb_build_array(1, :a, '2025-01', 100), jsonb_build_array(1, :b, '2025-01', 20), jsonb_build_array(1, :c, '2025-01', 50), jsonb_build_array(1, :d, '2025-01', 300),
  jsonb_build_array(2, :a, '2025-02', 90), jsonb_build_array(2, :c, '2025-02', 30), jsonb_build_array(2, :c, '2025-02', 20))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'n')::int = 6 and (:'r'::jsonb #>> '{claims,0,items}')::numeric = 470 and (:'r'::jsonb #>> '{claims,1,items}')::numeric = 140 and (:'r'::jsonb #>> '{claims,1,gross}')::numeric = 150,
  '6 amounts kept (same item and month added up); claim 1 agrees, claim 2 is 10.00 apart');
select pg_temp.ok((select h_gross from public.fm_claims where id = :'h1'::bigint) = 470 and (select h_gross from public.fm_claims where id = :'h2'::bigint) = 150, 'the claim totals did not change');
select pg_temp.hist(:'fy', jsonb_build_array(jsonb_build_array(1, :a, '2025-01', 100), jsonb_build_array(1, :b, '2025-01', 20), jsonb_build_array(1, :c, '2025-01', 50), jsonb_build_array(1, :d, '2025-01', 300),
  jsonb_build_array(2, :a, '2025-02', 90), jsonb_build_array(2, :c, '2025-02', 50)));
select pg_temp.ok((select count(*) from public.fm_hist_lines h join public.fm_claims k on k.id = h.claim_id where k.arza_no = :'fy') = 6, 'loading again replaces, nothing doubled');
select public.crm_fm5(jsonb_build_object('arza_no', :'fy')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'cells') = 6 and :'r'::jsonb -> 'cells' @> jsonb_build_array(jsonb_build_array(:a, '2025-02', 90.00, 2)), 'cells: item, month, amount, claim no.');

-- ---------- what the loaded amounts change ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fy', 'claim_no', '3', 'period', '2025-02', 'bills', '["A1","C1"]'::jsonb)) ->> 'id' as k3 \gset
select pg_temp.ok((select string_agg(item_id::text, ',' order by item_id) from public.fm_claim_lines where claim_id = :'k3'::bigint and inc and item_id in (:a, :c)) is null, 'a new claim for February starts without the monthly items already on past Claim 2');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k3', 'lines', jsonb_build_array(jsonb_build_object('item_id', :a, 'inc', true))));
select pg_temp.ok(pg_temp.f(:'k3', 'dup', 'error') #>> '{0,what}' ~ 'already claimed for the same month on Claim No. 2', 'the check finds the double claim against a past claim');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k3', 'lines', jsonb_build_array(jsonb_build_object('item_id', :a, 'inc', false), jsonb_build_object('item_id', :d, 'qty', '1'))));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'dup')) = 0 and jsonb_array_length(pg_temp.f(:'k3', 'often')) = 1 and pg_temp.f(:'k3', 'often') #>> '{0,what}' ~ 'Claim (No\. )?1', 'yearly roof cleaning claimed again after past Claim 1: found');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'previous')) = 0, 'no totals-only claim left to warn about');
select public.crm_fmatt(jsonb_build_object('id', :'k3')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'history') = 0 and (select (x ->> 'prev_amt')::numeric = 190 and (x ->> 'prev_qty')::numeric = 1.9 from jsonb_array_elements(:'r'::jsonb -> 'items') x where (x ->> 'item_id')::bigint = :a)
  and (select (x ->> 'prev_amt')::numeric = 20 and (x ->> 'cur_amt')::numeric = 0 from jsonb_array_elements(:'r'::jsonb -> 'items') x where (x ->> 'item_id')::bigint = :b), 'AttachmentA: Previous column has the past amounts (100 + 90 = 190)');
select public.crm_fmbq(jsonb_build_object('arza_no', :'fy')) as r \gset
select public.crm_fm5(jsonb_build_object('arza_no', :'fy')) as r \gset
select pg_temp.ok((select sum((x ->> 2)::numeric) from jsonb_array_elements(:'r'::jsonb -> 'cells') x) = 470 + 140 + 300 and (:'r'::jsonb #>> '{claims,2,gross}')::numeric = 300, 'monthly claims and past claims together: 910.00');

-- ---------- BQ, clear, roles ----------
select public.crm_fmclaimdelete(jsonb_build_object('id', :'k3'));
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'fy', 'rows', '[{"bill":"A1","ref":"A1/1 A","letter":"A","description":"Manager","unit":"Mth","rate":"100","qty":"60"}]'::jsonb)), 'clear them first', 'the BQ is not replaced under loaded amounts');
select pg_temp.as_user(4);
select pg_temp.ok(jsonb_array_length(public.crm_fm5(jsonb_build_object('arza_no', :'fy')) -> 'cells') = 6 and not (public.crm_fm5(jsonb_build_object('arza_no', :'fy')) #>> '{can,write}')::boolean, 'pm reads the view');
select pg_temp.err(format('select public.crm_fmhist(%L)', jsonb_build_object('arza_no', :'fy', 'clear', true)), 'only QS and admin|cannot', 'pm cannot load or clear');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fm5(%L)', jsonb_build_object('arza_no', :'fy')), 'cannot see amounts|Not allowed', 'site cannot open the view');
select pg_temp.as_user(2);
select pg_temp.ok((public.crm_fmhist(jsonb_build_object('arza_no', :'fy', 'clear', true)) ->> 'cleared')::int = 6 and (select sum(h_gross) from public.fm_claims where arza_no = :'fy') = 620, 'cleared; the claims and their totals stay');
select pg_temp.ok((select count(*) from public.activity_log where arza_no = :'fy' and detail ~ 'FM past claims') >= 3, 'every load and clear is in the history');
