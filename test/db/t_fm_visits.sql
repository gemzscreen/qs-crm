-- v5.29.0 FM visit record (fm_visits, crm_fmvisits, crm_fmvisitsave, crm_fmvisitset) and what the claim check makes of it. Synthetic data only.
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
create or replace function pg_temp.f(id text, c text) returns jsonb language sql as $$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.crm_fmcheck(jsonb_build_object('id', id)) -> 'findings') x where x ->> 'code' = c $$;
create or replace function pg_temp.v(no text, kind text, d text, ids bigint[], o jsonb default '{}', done text default '', req text default '') returns jsonb language sql as
$$ select public.crm_fmvisitsave(jsonb_build_object('arza_no', no, 'kind', kind, 'on_date', d, 'items', (select jsonb_agg(jsonb_build_object('item_id', i, 'done', done, 'req', req)) from unnest(ids) i)) || o) $$;
create or replace function pg_temp.st(no text, m text, i bigint) returns jsonb language sql as $$ select x from jsonb_array_elements(public.crm_fmvisits(jsonb_build_object('arza_no', no, 'month', m)) -> 'items') x where (x ->> 'id')::bigint = i $$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Visit sample', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/VS/1',
  'commencement_date', '2025-01-01', 'completion_due', '2029-12-31'))) ->> 'arza_no' as vs \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'vs', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'vs', 'rows', '[
  {"bill":"C1","ref":"C1/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Toilets","unit":"Mth","rate":"80","qty":"60"},
  {"bill":"C2","ref":"C2/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Grass","unit":"Mth","rate":"30","qty":"60"},
  {"bill":"C2","ref":"C2/1 B","letter":"B","bldg_no":"2","bldg":"Annex","description":"Grass","unit":"Mth","rate":"45","qty":"60"},
  {"bill":"C4","ref":"C4/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Boards (Quarterly)","unit":"Lot","rate":"90","qty":"20"}]'::jsonb, 'bills', '{"C1":"Cleaning","C2":"Grass","C4":"Boards"}'::jsonb));
select pg_temp.it(:'vs', 'C1/1 A') as t, pg_temp.it(:'vs', 'C2/1 A') as g, pg_temp.it(:'vs', 'C2/1 B') as h, pg_temp.it(:'vs', 'C4/1 A') as b \gset
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'vs', 'claim_no', '1', 'period', '2025-03')) ->> 'id' as k \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'lines', jsonb_build_array(jsonb_build_object('item_id', :b, 'qty', '1'))));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'novisit')) = 0, 'nothing on record and no bill followed: the claim check says nothing about visits');

-- ---------- the page, and recording by the engineer (no amounts) ----------
select pg_temp.as_user(5);
select public.crm_fmvisits(jsonb_build_object('arza_no', :'vs', 'month', '2025-03')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'items') = 4 and :'r' !~ '"(rate|amount|gross|claim)"' and (:'r'::jsonb #>> '{can,write}')::boolean and not (:'r'::jsonb #>> '{can,manage}')::boolean, 'the engineer sees the items without any amount and may record');
select pg_temp.v(:'vs', 'Job sheet', '2025-03-05', array[:g, :h]::bigint[], '{"ref":"JS-1","by_name":"Team 1","file_url":"https://files.test/1"}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'items')::int = 2 and (pg_temp.st(:'vs', '2025-03', :g) ->> 'done')::numeric = 1 and (pg_temp.st(:'vs', '2025-04', :g) ->> 'n')::int = 0, 'one job sheet for two places, in its own month only');
select :'r'::jsonb ->> 'id' as v1 \gset
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[], %L)', :'vs', 'Job sheet', '2025-03-05', :g, '{"ref":"js-1"}'), 'already recorded', 'the same sheet twice');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[])', :'vs', 'Attendance', '2025-03-31', :t), 'attendance needs done and required', 'attendance without figures');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[], %L, %L, %L)', :'vs', 'Attendance', '2025-03-31', :t, '{}', '27', '26'), 'more than required', 'more than required');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[])', :'vs', 'Job sheet', '2099-01-01', :t), 'in the future', 'a future date');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[], %L)', :'vs', 'Job sheet', '2025-03-06', :t, '{"file_url":"javascript:alert(1)"}'), 'must start with https', 'a link that is not a web address');
select pg_temp.err(format('select public.crm_fmvisitsave(%L)', jsonb_build_object('arza_no', :'vs', 'kind', 'Job sheet', 'on_date', '2025-03-06', 'items', '[]'::jsonb)), 'at least one BQ item', 'no item');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[])', :'vs', 'Job sheet', '2025-03-06', (select min(id) from public.fm_items where arza_no <> :'vs')), 'not in this FM BQ', 'an item of another contract');
select pg_temp.v(:'vs', 'Attendance', '2025-03-31', array[:t]::bigint[], '{}', '25', '26');

-- ---------- the claim check ----------
select pg_temp.as_user(2);
select pg_temp.ok(pg_temp.f(:'k', 'visitless') #>> '{0,what}' ~ 'C1/1 A \(claims 100%, attended 25 of 26\)' and pg_temp.f(:'k', 'visitless') #>> '{0,sev}' = 'error', 'full month claimed, 25 of 26 days attended: error');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'novisit')) = 0, 'boards without a visit: said only for the bills that are followed');
select public.crm_fmvisitset(jsonb_build_object('arza_no', :'vs', 'bills', '["C2","C4"]'::jsonb, 'visits', jsonb_build_object(:'g', '3')));
select pg_temp.ok(pg_temp.f(:'k', 'novisit') #>> '{0,what}' ~ '1 claimed item has no visit on record: C4/1 A' and jsonb_array_length(pg_temp.f(:'k', 'novisit')) = 1, 'C4 followed: the boards are claimed without a visit');
select pg_temp.ok(jsonb_path_exists(pg_temp.f(:'k', 'visitless'), '$[*].what ? (@ like_regex "C2/1 A \\(claims 3, on record 1\\)")') and not jsonb_path_exists(pg_temp.f(:'k', 'visitless'), '$[*].what ? (@ like_regex "C2/1 B")'), 'three cuts needed, one on record; the annex needs one and has it');
select public.crm_fmvisits(jsonb_build_object('claim_id', :'k')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb) = 3 and jsonb_path_exists(:'r'::jsonb, '$[*] ? (@.need == 3 && @.done == 1)'), 'the record per claim line, for Use the visit record');
select public.crm_fmclaimsave(jsonb_build_object('id', :'k', 'lines', jsonb_build_array(jsonb_build_object('item_id', :t, 'req', '26', 'act', '25'), jsonb_build_object('item_id', :g, 'req', '3', 'act', '1'))));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'visitless')) = 0, 'lines claimed as recorded: nothing to say');
-- a quarterly item is served once in the three months up to the claim month
select pg_temp.v(:'vs', 'Job sheet', '2025-01-20', array[:b]::bigint[], '{"ref":"E-1"}') ->> 'id' as v2 \gset
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'novisit')) = 0 and (pg_temp.st(:'vs', '2025-03', :b) ->> 'every')::int = 3 and (pg_temp.st(:'vs', '2025-04', :b) ->> 'n')::int = 0, 'a quarterly visit in January covers the March claim, not April');
-- failed, made good, passed again
select pg_temp.v(:'vs', 'Inspection', '2025-03-12', array[:h]::bigint[], '{"ref":"INS-1","result":"Fail"}') ->> 'id' as v3 \gset
select pg_temp.ok(pg_temp.f(:'k', 'visitfail') #>> '{0,what}' ~ 'C2/1 B \(12 Mar, INS-1\)' and (pg_temp.f(:'k', 'visitfail') #>> '{0,amount}')::numeric = 45, 'a failed inspection after the job sheet: error with the amount at stake');
select pg_temp.v(:'vs', 'Inspection', '2025-03-12', array[:h]::bigint[], jsonb_build_object('id', :'v3', 'ref', 'INS-1', 'result', 'Fail', 'fixed_on', '2025-03-14'));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'visitfail')) = 0, 'made good: no longer reported');
select pg_temp.v(:'vs', 'Inspection', '2025-03-12', array[:h]::bigint[], jsonb_build_object('id', :'v3', 'ref', 'INS-1', 'result', 'Fail'));
select pg_temp.v(:'vs', 'Job sheet', '2025-03-15', array[:h]::bigint[], '{"ref":"JS-2"}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k', 'visitfail')) = 0 and (pg_temp.st(:'vs', '2025-03', :h) ->> 'done')::numeric = 2, 'or passed on a later visit');

-- ---------- a list from Excel ----------
select public.crm_fmvisitsave(jsonb_build_object('arza_no', :'vs', 'file', 'jobs.xlsx', 'rows', jsonb_build_array(
  jsonb_build_object('kind', 'Job sheet', 'on_date', '2025-03-05', 'ref', 'JS-1', 'items', jsonb_build_array(jsonb_build_object('item_id', :g))),
  jsonb_build_object('kind', 'Job sheet', 'on_date', '2025-03-18', 'ref', 'JS-3', 'items', jsonb_build_array(jsonb_build_object('item_id', :g)))))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'n')::int = 1 and (:'r'::jsonb ->> 'skipped')::int = 1 and (pg_temp.st(:'vs', '2025-03', :g) ->> 'done')::numeric = 2, 'a sheet that is already there is not counted twice');
select pg_temp.err(format('select public.crm_fmvisitsave(%L)', jsonb_build_object('arza_no', :'vs', 'rows', jsonb_build_array(jsonb_build_object('kind', 'Job sheet', 'on_date', '2025-03-19', 'items', jsonb_build_array(jsonb_build_object('item_id', :g))), jsonb_build_object('kind', 'Job sheet', 'on_date', 'soon', 'items', '[]'::jsonb)))), 'Record 2: give the date', 'one wrong record: the whole list is refused');
select pg_temp.ok((pg_temp.st(:'vs', '2025-03', :g) ->> 'done')::numeric = 2, 'and nothing of it was kept');

-- ---------- who may change what ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmvisitsave(%L)', jsonb_build_object('arza_no', :'vs', 'id', :'v2', 'delete', true)), 'Only .* can change this record', 'the engineer does not delete the record of someone else');
select pg_temp.ok((public.crm_fmvisitsave(jsonb_build_object('arza_no', :'vs', 'id', :'v1', 'delete', true)) ->> 'deleted') = :'v1', 'but may delete their own');
select pg_temp.err(format('select public.crm_fmvisitset(%L)', jsonb_build_object('arza_no', :'vs', 'bills', '["C1"]'::jsonb)), 'Not allowed|only|cannot', 'the engineer does not set what is needed');
select pg_temp.err(format('select public.crm_fmvisits(%L)', jsonb_build_object('claim_id', :'k')), 'cannot see amounts|Not allowed', 'nor opens the claim side');
select pg_temp.as_user(3);
select pg_temp.ok(not (public.crm_fmvisits(jsonb_build_object('arza_no', :'vs')) #>> '{can,write}')::boolean, 'management reads');
select pg_temp.err(format('select pg_temp.v(%L, %L, %L, array[%s]::bigint[])', :'vs', 'Job sheet', '2025-03-06', :t), 'Read-only|cannot|only', 'management does not record');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_fmvisitset(%L)', jsonb_build_object('arza_no', :'vs', 'visits', jsonb_build_object(:'g', '0'))), 'above 0', 'visits needed must be above 0');
select public.crm_fmclaimdelete(jsonb_build_object('id', :'k'));
select pg_temp.err(format('select public.crm_fmbqimport(%L)', jsonb_build_object('arza_no', :'vs', 'rows', '[{"bill":"C1","ref":"C1/1 A","letter":"A","description":"Toilets","unit":"Mth","rate":"80","qty":"60"}]'::jsonb)), 'visit record uses', 'the BQ is not replaced under the visits');
