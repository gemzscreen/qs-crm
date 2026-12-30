-- v5.48.0 site records: the switch, who may, numbers, statuses, revisions, the diary with its signature, a draft variation, the bell. Synthetic data only.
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
select pg_temp.as_user(1);
select pg_temp.err($$select public.crm_site('{"arza_no":"P04"}')$$, 'turned off', 'off until the admin turns it on');
select pg_temp.ok(public.crm_sitealerts('{}') = '[]' and not (public.crm_project('{"arza_no":"P04"}') ->> 'site_on')::boolean, 'off: no bell, no tab');
select pg_temp.as_user(2);
select pg_temp.err($$select public.crm_siteswitch('{"on":true}')$$, 'admin', 'only the admin has the switch');
select pg_temp.as_user(1);
select pg_temp.ok((public.crm_siteswitch('{"on":true}') ->> 'on')::boolean and (public.crm_project('{"arza_no":"P04"}') ->> 'site_on')::boolean, 'turned on');
select pg_temp.as_user(6);
select pg_temp.err($$select public.crm_site('{"arza_no":"P04"}')$$, 'No access|cannot', 'Procurement stays out');
select pg_temp.as_user(3);
select pg_temp.err($$select public.crm_sitesave('{"arza_no":"P04","kind":"RFI","title":"Level of drain"}')$$, 'Read-only', 'Management reads only');
select pg_temp.as_user(5);
select pg_temp.err($$select public.crm_sitesave('{"arza_no":"P04","kind":"XYZ","title":"Level of drain"}')$$, 'Unknown register', 'known registers only');
select pg_temp.err($$select public.crm_sitesave('{"arza_no":"P04","kind":"RFI","title":"Le"}')$$, 'title', 'a title is needed');
select pg_temp.err($$select public.crm_sitesave('{"arza_no":"P04","kind":"RFI","title":"Level of drain","data":{"links":[{"url":"javascript:x"}]}}')$$, 'https', 'https links only');
select pg_temp.err(format('select public.crm_sitesave(%L)', jsonb_build_object('arza_no', 'P04', 'kind', 'RFI', 'title', 'Level of drain', 'due', '2020-01-01')), 'before the date', 'due before the date');
select public.crm_sitesave(jsonb_build_object('arza_no', 'P04', 'kind', 'RFI', 'title', 'Level of drain', 'party', 'Sample consultant', 'date', crm_today() - 10, 'due', crm_today() - 3, 'data', jsonb_build_object('text', 'Which invert level applies?'))) as r \gset
select (:'r')::jsonb ->> 'id' as rfi \gset
select pg_temp.ok((:'r')::jsonb ->> 'no' = 'RFI-001' and ((:'r')::jsonb ->> 'late')::int = 3 and (:'r')::jsonb ->> 'status' = 'Open', 'the first RFI, three days late');
select pg_temp.ok(public.crm_sitesave('{"arza_no":"P04","kind":"RFI","title":"Second question"}') ->> 'no' = 'RFI-002', 'the next number');
select pg_temp.ok(jsonb_array_length(public.crm_sitealerts('{}')) = 1 and public.crm_sitealerts('{}') -> 0 ->> 'first' ~ 'RFI-001' and public.crm_bell() -> 'site' -> 0 ->> 'n' = '1', 'the late one is in the bell');
select pg_temp.err(format('select public.crm_siteset(%L)', jsonb_build_object('id', :rfi, 'do', 'status', 'to', 'Answered')), 'what was said', 'an answer needs its words');
select public.crm_siteset(jsonb_build_object('id', :rfi, 'do', 'status', 'to', 'Answered', 'note', 'Use the lower level', 'data', jsonb_build_object('impact', 'Yes'))) as r \gset
select pg_temp.ok((:'r')::jsonb ->> 'done' is not null and (:'r')::jsonb -> 'data' ->> 'impact' = 'Yes' and (:'r')::jsonb -> 'data' ->> 'text' is not null and jsonb_array_length((:'r')::jsonb -> 'events') = 2 and public.crm_sitealerts('{}') = '[]', 'answered: closed, history kept, bell clear');
select pg_temp.err(format('select public.crm_sitesave(%L)', jsonb_build_object('id', :rfi, 'title', 'Changed later')), 'Open it again', 'a closed record is not changed');
select pg_temp.err(format('select public.crm_siteset(%L)', jsonb_build_object('id', :rfi, 'do', 'reopen')), 'Only the project manager', 'an engineer does not open it again');
select public.crm_siteset(jsonb_build_object('id', :rfi, 'do', 'vo')) as r \gset
select pg_temp.ok((select status = 'Draft' and title = 'Level of drain' and instr_ref = 'RFI-001' from variations where id = ((:'r')::jsonb ->> 'vo_id')::bigint), 'the answer becomes a draft variation');
select pg_temp.err(format('select public.crm_siteset(%L)', jsonb_build_object('id', :rfi, 'do', 'vo')), 'already has', 'once only');
select (public.crm_sitesave('{"arza_no":"P04","kind":"SUB","title":"Floor tile sample","status":"Submitted","data":{"type":"Sample"}}') ->> 'id') as sub \gset
select pg_temp.ok(public.crm_siteset(jsonb_build_object('id', :sub, 'do', 'status', 'to', 'Revise and resubmit', 'note', 'Other colour')) ->> 'open' = 'true' and public.crm_siteset(jsonb_build_object('id', :sub, 'do', 'rev', 'due', crm_today() + 14)) ->> 'no' = 'SUB-001 R1', 'sent again as revision 1');
select pg_temp.ok(public.crm_siteset(jsonb_build_object('id', :sub, 'do', 'status', 'to', 'Approved')) ->> 'open' = 'false', 'approved');
select (public.crm_sitesave('{"arza_no":"P04","kind":"NCR","title":"Honeycomb in wall"}') ->> 'id') as ncr \gset
select public.crm_siteset(jsonb_build_object('id', :ncr, 'do', 'status', 'to', 'Corrected', 'note', 'Patched')) \gset x_
select pg_temp.err(format('select public.crm_siteset(%L)', jsonb_build_object('id', :ncr, 'do', 'status', 'to', 'Closed')), 'Only the project manager', 'an engineer cannot close an NCR');
select pg_temp.as_user(4);
select pg_temp.ok(public.crm_siteset(jsonb_build_object('id', :ncr, 'do', 'status', 'to', 'Closed')) ->> 'status' = 'Closed' and public.crm_siteset(jsonb_build_object('id', :ncr, 'do', 'reopen')) ->> 'status' = 'Open' and public.crm_siteset(jsonb_build_object('id', :ncr, 'do', 'void')) ->> 'status' = 'Void', 'the project manager closes, opens again, voids');
select pg_temp.as_user(5);
insert into manpower_entries (arza_no, entry_date, code, trade, workers, hours) values ('P04', crm_today() - 5, 'LB01', 'Mason', 5, 8);
select pg_temp.err(format('select public.crm_sitedaysave(%L)', jsonb_build_object('arza_no', 'P04', 'day', crm_today() + 1)), 'not come yet', 'no diary for tomorrow');
select pg_temp.err(format('select public.crm_sitedaysave(%L)', jsonb_build_object('arza_no', 'P04', 'day', crm_today(), 'rain', 30)), 'between 0 and 24', 'rain hours');
select pg_temp.err(format('select public.crm_sitedaysave(%L)', jsonb_build_object('arza_no', 'P04', 'day', crm_today(), 'data', '{"delays":[{"h":2}]}'::jsonb)), 'cause', 'a delay has a cause');
select public.crm_sitedaysave(jsonb_build_object('arza_no', 'P04', 'day', crm_today() - 5, 'am', 'Rain', 'pm', 'Fair', 'rain', 2.5, 'data', '{"work":"Laid blocks","plant":[{"n":"Excavator","q":1,"h":4}],"delays":[{"cause":"Rain","h":2.5,"men":5}]}'::jsonb)) as r \gset
select pg_temp.ok((:'r')::jsonb -> 'men' -> 0 ->> 'n' = '5' and ((:'r')::jsonb ->> 'rain')::numeric = 2.5 and public.crm_siteday(jsonb_build_object('arza_no', 'P04')) -> 'plant_before' -> 0 ->> 'n' = 'Excavator', 'the day takes the manpower; the next day offers the same plant');
select pg_temp.err(format('select public.crm_sitedaysave(%L)', jsonb_build_object('arza_no', 'P04', 'day', crm_today() - 5, 'do', 'sign')), 'ask the project manager', 'an engineer does not sign');
select pg_temp.as_user(4);
select pg_temp.ok(public.crm_sitedaysave(jsonb_build_object('arza_no', 'P04', 'day', crm_today() - 5, 'do', 'sign')) ->> 'signed_by' is not null, 'signed by the project manager');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_sitedaysave(%L)', jsonb_build_object('arza_no', 'P04', 'day', crm_today() - 5, 'am', 'Fair')), 'is signed by', 'a signed day is closed');
select public.crm_sitesave(jsonb_build_object('arza_no', 'P04', 'kind', 'INC', 'title', 'Cut hand', 'date', crm_today() - 6, 'data', '{"type":"Lost time injury"}'::jsonb)) \gset x_
select pg_temp.ok((select (s ->> 'days')::int = 6 and (s ->> 'hours')::numeric = 40 and (s ->> 'ltifr')::numeric > 0 from (select public.crm_site('{"arza_no":"P04"}') -> 'safe' s) z), 'days and man-hours since the last lost time injury');
select pg_temp.ok((select jsonb_array_length(x -> 'recs') = 5 and jsonb_array_length(x -> 'days') = 1 and (x -> 'can' ->> 'write')::boolean and not (x -> 'can' ->> 'manage')::boolean from (select public.crm_site('{"arza_no":"P04"}') x) z), 'the page of an engineer');
rollback;
