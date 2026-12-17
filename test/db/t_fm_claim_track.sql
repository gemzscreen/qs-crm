-- v5.5.0 FM claim tracking - OIC verified, returned (reason, count, new revision), resubmission (first submission kept), on hold,
-- days in stage, dated history of every step, evidence checklist (standard list per bill, required documents block Submit unless a reason is given),
-- past claims recorded with an open status, bell alerts, who may read / change, RLS.
-- Runs after t_fm_claims_moe.sql on the same term contract (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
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
select (public.crm_today() - 40)::text as d40, (public.crm_today() - 30)::text as d30, (public.crm_today() - 20)::text as d20, (public.crm_today() - 10)::text as d10,
  (public.crm_today() - 5)::text as d5, public.crm_today()::text as d0 \gset

-- ---------- a past claim that is still open (returned by JPPE) ----------
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('arza_no', :'tc', 'claim_no', '41', 'period', '2026-06',
  'history', jsonb_build_object('gross', '248.34', 'status', 'Paid'))), 'Unknown status', 'past claim: status checked');
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '41', 'period', '2026-06', 'history', jsonb_build_object(
  'gross', '1,248.34', 'status', 'Returned', 'bills', 'c5', 'submitted_on', :'d40', 'first_sub_on', :'d40', 'returned_n', '1', 'returned_on', :'d20', 'return_reason', 'No reason given'))) as r \gset
select :'r'::jsonb ->> 'id' as k41 \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Returned' and (:'r'::jsonb ->> 'returned_n')::int = 1 and :'r'::jsonb ->> 'stage_on' = :'d20'
  and (:'r'::jsonb ->> 'stage_days')::int = 20 and (:'r'::jsonb ->> 'wait_days')::int = 40 and :'r'::jsonb -> 'bills' = '["C5"]'::jsonb and (:'r'::jsonb #>> '{tot,gross}')::numeric = 1248.34,
  'past claim 41 recorded as Returned: 1 return, 20 days in stage, 40 days since first submission, bill C5');
select public.crm_fmclaim(jsonb_build_object('id', :'k41')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'events') = 1 and :'r'::jsonb #>> '{events,0,step}' = 'Recorded (past claim)', 'history: recording the past claim');

-- ---------- evidence checklist ----------
select public.crm_fmdocs(jsonb_build_object('id', :'k41', 'action', 'standard')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'n')::int = 9, 'standard list: 7 claim documents + C5 sheets (required) + C5 photos (optional)');
select public.crm_fmdocs(jsonb_build_object('id', :'k41', 'action', 'standard')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'n')::int = 0, 'standard list again adds nothing');
select public.crm_fmclaim(jsonb_build_object('id', :'k41')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{docs,req}')::int = 8 and (:'r'::jsonb #>> '{docs,missing}')::int = 8 and jsonb_array_length(:'r'::jsonb -> 'doc_list') = 9, 'docs: 8 required, 8 missing');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k41', 'to', 'Submitted', 'date', :'d10')), '8 required document', 'missing documents block the resubmission');
select public.crm_fmdocs(jsonb_build_object('id', :'k41', 'action', 'save', 'rows', (select jsonb_agg(jsonb_build_object('id', d.id, 'got', true, 'got_on', :'d10'))
  from public.fm_claim_docs d where d.claim_id = :'k41'::bigint and d.item not like 'EFT%'))) as r \gset
select pg_temp.err(format('select public.crm_fmdocs(%L)', jsonb_build_object('id', :'k41', 'action', 'save', 'rows', '[{"item":"x","got":true,"got_on":"2099-01-01"}]'::jsonb)), 'future', 'received date not in the future');
select pg_temp.err(format('select public.crm_fmdocs(%L)', jsonb_build_object('id', :'k41', 'action', 'save', 'rows', '[{"item":" "}]'::jsonb)), 'document name', 'new row needs a name');
select public.crm_fmdocs(jsonb_build_object('id', :'k41', 'action', 'save', 'rows', '[{"item":"MOD certificate renewal letter","bill":"","required":false}]'::jsonb)) as r \gset
select id as dx from public.fm_claim_docs where claim_id = :'k41'::bigint and item = 'MOD certificate renewal letter' \gset
select public.crm_fmdocs(jsonb_build_object('id', :'k41', 'action', 'delete', 'doc_id', :'dx')) as r \gset
select pg_temp.ok(not exists (select 1 from public.fm_claim_docs where id = :'dx'::bigint), 'extra row added, then deleted');

-- ---------- resubmit with one document missing (reason given) ----------
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'Submitted', 'date', :'d10', 'note', 'EFT form already with JPPE Finance')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted' and :'r'::jsonb ->> 'first_sub_on' = :'d40' and :'r'::jsonb ->> 'submitted_on' = :'d10'
  and :'r'::jsonb ->> 'doc_override' = 'EFT form already with JPPE Finance' and (:'r'::jsonb ->> 'stage_days')::int = 10 and (:'r'::jsonb #>> '{docs,missing}')::int = 1,
  'resubmitted: first submission kept, reason for the missing EFT form kept, 10 days in stage');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k41', 'to', 'OIC verified', 'date', :'d20')), 'before the claim was submitted', 'step date not before the submission');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'OIC verified', 'date', :'d5')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'OIC verified' and :'r'::jsonb ->> 'oic_on' = :'d5' and (:'r'::jsonb ->> 'stage_days')::int = 5, 'OIC verified, 5 days in stage');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k41', 'to', 'OIC verified')), 'verifies a submitted claim', 'OIC verified only from Submitted');

-- ---------- returned again: reason required, new revision ----------
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k41', 'to', 'Returned')), 'reason the client returned', 'a return needs the reason');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'Returned', 'note', 'Deduct AHU Block A 6F')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Returned' and (:'r'::jsonb ->> 'returned_n')::int = 2 and (:'r'::jsonb ->> 'rev')::int = 1
  and :'r'::jsonb ->> 'return_reason' = 'Deduct AHU Block A 6F' and :'r'::jsonb ->> 'oic_on' is null and (:'r'::jsonb ->> 'wait_days')::int = 40,
  'returned again: 2 returns, rev 1, reason kept, OIC verification cleared, still 40 days since first submission');

-- ---------- hold ----------
select pg_temp.err(format('select public.crm_fmhold(%L)', jsonb_build_object('id', :'k41')), 'reason the claim is on hold', 'hold needs a reason');
select public.crm_fmhold(jsonb_build_object('id', :'k41', 'reason', 'Waiting for JPPE written comments', 'date', :'d5')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'hold_reason' = 'Waiting for JPPE written comments' and (:'r'::jsonb ->> 'hold_days')::int = 5, 'on hold: reason and 5 days');
select public.crm_fmhold(jsonb_build_object('id', :'k41', 'reason', 'Waiting for JPPE comments (chased by phone)')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'hold_days')::int = 5, 'changing the hold reason keeps the hold date');
select public.crm_fmalerts() as r \gset
select pg_temp.ok((select (x ->> 'cl_hold')::int from jsonb_array_elements(:'r'::jsonb) x where x ->> 'arza_no' = :'tc') = 1, 'bell: 1 FM claim on hold');
update public.fm_claims set stage_on = public.crm_today() - 15 where id = :'k41'::bigint;
select public.crm_fmalerts() as r \gset
select pg_temp.ok((select (x ->> 'cl_returned14')::int from jsonb_array_elements(:'r'::jsonb) x where x ->> 'arza_no' = :'tc') = 1, 'bell: returned 14+ days, not resubmitted');
select public.crm_fmhold(jsonb_build_object('id', :'k41', 'clear', true)) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'hold_reason' is null, 'hold cleared');
select pg_temp.err(format('select public.crm_fmhold(%L)', jsonb_build_object('id', :'k41', 'clear', true)), 'not on hold', 'clear twice refused');

-- ---------- resubmit, certify, return a certified claim ----------
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'Submitted', 'note', 'EFT form with JPPE Finance')) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'Certified', 'amount', '1,000.34', 'ref', 'CERT 41')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Certified' and exists (select 1 from public.claims where arza_no = :'tc' and claim_no = 'FM-41' and gross = 1000.34), 'certified: FM-41 on the contract claims');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k41', 'to', 'Returned', 'note', 'Certified in error by OSC')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Returned' and (:'r'::jsonb ->> 'returned_n')::int = 3 and not exists (select 1 from public.claims where arza_no = :'tc' and claim_no = 'FM-41'),
  'certified claim returned (nothing paid): FM-41 taken off, 3 returns');
select public.crm_fmclaim(jsonb_build_object('id', :'k41')) as r \gset
select pg_temp.ok((select string_agg(step, ',' order by id) from public.fm_claim_events where claim_id = :'k41'::bigint)
  = 'Recorded (past claim),Submitted,OIC verified,Returned,On hold,On hold,Hold cleared,Submitted,Certified,Returned'
  and :'r'::jsonb #>> '{events,0,on}' = :'d10'
  and (select x ->> 'amount' from jsonb_array_elements(:'r'::jsonb -> 'events') x where x ->> 'step' = 'Certified')::numeric = 1000.34,
  'history: every step in order, certified amount on its row');
select pg_temp.ok(exists (select 1 from public.activity_log where arza_no = :'tc' and detail like 'FM Claim No. 41%Returned%Certified in error%'), 'return reason in the activity log');

-- ---------- live claim: returned lines can be edited ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'tc', 'claim_no', '42', 'period', '2026-06', 'bills', '["C5"]'::jsonb)) as r \gset
select :'r'::jsonb ->> 'id' as k42 \gset
select public.crm_fmclaim(jsonb_build_object('id', :'k42')) as r \gset
select (:'r'::jsonb #>> '{lines,0,item_id}') as li \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k42', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'li', 'qty', '2')))) as r \gset
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k42', 'to', 'Submitted')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted', 'live claim without a checklist submits as before');
select pg_temp.err(format('select public.crm_fmclaimsave(%L)', jsonb_build_object('id', :'k42', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'li', 'qty', '1')))), 'put it back to draft', 'submitted lines locked');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k42', 'to', 'Returned', 'note', 'Quantity')) as r \gset
select public.crm_fmclaimsave(jsonb_build_object('id', :'k42', 'lines', jsonb_build_array(jsonb_build_object('item_id', :'li', 'qty', '1')))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,gross}')::numeric = 200, 'returned claim: lines editable (1 chiller service = B$200)');

-- ---------- who ----------
select pg_temp.as_user(3);
select public.crm_fmclaim(jsonb_build_object('id', :'k41')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'events') = 10 and jsonb_array_length(:'r'::jsonb -> 'doc_list') = 9, 'Management reads the history and the checklist');
select pg_temp.err(format('select public.crm_fmhold(%L)', jsonb_build_object('id', :'k41', 'reason', 'x')), 'only QS and admin|cannot', 'Management cannot put a claim on hold');
select pg_temp.err(format('select public.crm_fmdocs(%L)', jsonb_build_object('id', :'k41', 'action', 'standard')), 'only QS and admin|cannot', 'Management cannot change the checklist');
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_claim_events where claim_id = :'k41'::bigint) = 10 and (select count(*) from public.fm_claim_docs where claim_id = :'k41'::bigint) = 9, 'RLS Management: reads events and documents');
reset role;
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k41', 'to', 'Submitted', 'note', 'x')), 'only QS and admin|cannot', 'pm cannot move a claim');
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_claim_events) = 0 and (select count(*) from public.fm_claim_docs) = 0, 'RLS site: no claim history or documents');
reset role;
select set_config('request.uid', '', false);
