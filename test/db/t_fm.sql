-- v4.6.0 FM module - OCCM register: who may read / change it, ref and amount checks, value after the client deduction, margin,
-- the steps Draft -> Submitted -> Approved (work order created) -> In progress -> Practical completion -> CPC (WO certified) -> Closed,
-- reject / reopen / supersede / cancel (WO cancelled), amounts locked after approval, final total follows into the WO, delete, bell, RLS.
-- Runs after t_cost.sql on the term contract from t_term.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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
create or replace function pg_temp.d(n int) returns text language sql as $$ select (public.crm_today() + n)::text $$;
select arza_no as tc from public.tenders where title = 'Sample FM term contract (5 years)' \gset

-- ---------- access ----------
select pg_temp.as_user(2);
select public.crm_fm('{}') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'arza_no' is not null and jsonb_array_length(:'r'::jsonb -> 'contracts') >= 1, 'qs: FM page opens on the first term contract');
select public.crm_fm(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'arza_no' = :'tc' and (:'r'::jsonb #>> '{can,write}')::boolean and jsonb_array_length(:'r'::jsonb -> 'occm') = 0
  and jsonb_array_length(:'r'::jsonb -> 'categories') = 8, 'qs: the sample FM contract, may write, empty register, 8 categories');
select pg_temp.as_user(4);
select public.crm_fm(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{can,write}')::boolean, 'pm reads the register, cannot change it');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0001","scope":"Fence"}'::jsonb)), 'only QS and admin', 'pm cannot add an OCCM');
select pg_temp.as_user(5);
-- v5.13.0: the Works page of an FM contract is merged into FM; Project engineers open it without OCCMs or amounts
select public.crm_fm(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'arza_no' = :'tc' and not (:'r'::jsonb #>> '{can,money}')::boolean and not (:'r'::jsonb #>> '{can,write}')::boolean
  and :'r'::jsonb -> 'occm' = '[]'::jsonb and :'r'::jsonb #>> '{contracts,0,occm}' is null, 'site: opens FM on its own contract, no OCCMs, no amounts');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'contracts') x where not exists (select 1 from public.project_members m
  where m.arza_no = x ->> 'arza_no' and m.user_id = '00000000-0000-0000-0000-000000000005')), 'site: only the FM contracts it is on');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_tc(jsonb_build_object('arza_no', :'tc')) -> 'wos') w where w -> 'money' <> 'null'::jsonb), 'site: work orders carry no amounts');
select pg_temp.err(format('select public.crm_fmclaims(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot see amounts', 'site cannot read FM claims');
select pg_temp.err(format('select public.crm_fmcollect(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot see amounts', 'site cannot read FM collections');
select pg_temp.err(format('select public.crm_fmstore(%L)', jsonb_build_object('arza_no', :'tc')), 'cannot see amounts', 'site cannot read the FM store with costs');
select pg_temp.as_user(6);
select pg_temp.err($q$select public.crm_fm('{}')$q$, 'cannot', 'procurement cannot open FM');
select pg_temp.as_user(2);
select pg_temp.err($q$select public.crm_fm('{"arza_no":"T902"}')$q$, 'not a term contract', 'a lump-sum project has no OCCM register');
-- v5.13.0: FM contract or other term contract (is_fm)
select public.crm_addproject('{"ptype":"Term contract","is_fm":false,"fields":{"title":"Sample supply term contract","client":"Sample client"}}') as r \gset
select :'r'::jsonb ->> 'arza_no' as oth \gset
select pg_temp.ok(not (:'r'::jsonb ->> 'is_fm')::boolean and not exists (select 1 from jsonb_array_elements(public.crm_fm('{}') -> 'contracts') x where x ->> 'arza_no' = :'oth'), 'a term contract that is not FM is not on the FM page');
select pg_temp.err(format('select public.crm_fm(%L)', jsonb_build_object('arza_no', :'oth')), 'not an FM contract', 'FM refuses it by number');
select pg_temp.ok((public.crm_tc(jsonb_build_object('arza_no', :'oth')) -> 'project') is not null, 'its work-order page still opens (Works)');
select pg_temp.ok((public.crm_saveproject(jsonb_build_object('arza_no', :'oth', 'is_fm', true)) ->> 'is_fm')::boolean
  and exists (select 1 from jsonb_array_elements(public.crm_fm('{}') -> 'contracts') x where x ->> 'arza_no' = :'oth'), 'QS moves it to the FM page');
select pg_temp.ok(not (public.crm_saveproject(jsonb_build_object('arza_no', :'oth', 'is_fm', false)) ->> 'is_fm')::boolean, 'and back while it has no FM records');
select pg_temp.ok((select is_fm from public.projects where arza_no = :'tc'), 'existing term contracts are FM contracts by default');

-- ---------- add, checks ----------
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"scope":"Fence"}'::jsonb)), 'ref no', 'ref no. required');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0001"}'::jsonb)), 'scope', 'scope required');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0001","scope":"Fence","total":"12.345"}'::jsonb)), 'amount', 'amounts checked');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0001","scope":"Fence","deduct_pct":"120"}'::jsonb)), 'Deduction', 'deduction 0-100');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0001","scope":"Fence","target_submit":"1/2/2026"}'::jsonb)), 'YYYY-MM-DD', 'dates checked');
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', jsonb_build_object('ref_no', 'FM-OCCM-0001', 'label', 'TENDER FM 1', 'rev', '2', 'building', 'Sample school block A',
  'category', 'Safety', 'scope', 'Fencing and gates', 'total', '10,000.00', 'net_cost', '6500', 'target_submit', pg_temp.d(5), 'file_url', 'https://example.com/occm1.xlsx'))) as r \gset
select (:'r'::jsonb ->> 'id') as o1 \gset
select pg_temp.ok((:'r'::jsonb ->> 'deduct_pct')::numeric = 21 and (:'r'::jsonb ->> 'after')::numeric = 7900 and (:'r'::jsonb ->> 'margin')::numeric = 1400
  and (:'r'::jsonb ->> 'margin_pct')::numeric = 0.1772 and :'r'::jsonb ->> 'status' = 'Draft' and (:'r'::jsonb ->> 'rev')::int = 2,
  'OCCM 0001: total 10 000 less 21% = 7 900, net cost 6 500, margin 1 400 (17.72%)');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"fm-occm-0001","scope":"Again"}'::jsonb)), 'already in the register', 'ref no. unique per contract (any case)');
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', jsonb_build_object('ref_no', 'FM-OCCM-0002', 'scope', 'Carpet to SPC flooring', 'target_submit', pg_temp.d(-3)))) ->> 'id' as o2 \gset
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o2', 'to', 'Submitted')), 'total', 'no total, no submission');
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0024","scope":"Squat WC to seating WC","total":"1339.18","daywork":"696","net_cost":"1204.05"}'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'after')::numeric = 1753.95 and (:'r'::jsonb ->> 'margin')::numeric = 549.90 and (:'r'::jsonb ->> 'value')::numeric = 1753.95,
  'daywork carries no deduction: 1 339.18 less 21% = 1 057.95 + daywork 696 = 1 753.95, margin 549.90');
select public.crm_occmdelete(jsonb_build_object('id', :'r'::jsonb ->> 'id')) is not null as x \gset

-- ---------- bell ----------
select public.crm_fmalerts('{}') as r \gset
select pg_temp.ok((:'r'::jsonb -> 0 ->> 'late_submit')::int = 1 and (:'r'::jsonb -> 0 ->> 'waiting30')::int = 0, 'bell: one draft past its target submission date');
select pg_temp.as_user(5);
select pg_temp.ok(public.crm_fmalerts('{}') = '[]'::jsonb, 'bell: nothing for the site engineer');
select pg_temp.as_user(2);

-- ---------- Draft -> Submitted -> Approved: work order ----------
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o1', 'to', 'Approved')), 'Only a submitted', 'a draft cannot be approved');
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'Submitted', 'date', pg_temp.d(-40))) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted' and (:'r'::jsonb ->> 'waiting_days')::int = 40, 'submitted 40 days ago');
select pg_temp.ok((public.crm_fmalerts('{}') -> 0 ->> 'waiting30')::int = 1, 'bell: submitted 30+ days without a decision');
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o1', 'to', 'Approved')), 'approved OCCM no', 'approval needs the client OCCM no.');
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o1', 'to', 'Approved', 'client_occm_no', 'OCCM No. 2', 'date', pg_temp.d(-50))), 'before the submission', 'approval date after the submission');
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'Approved', 'client_occm_no', 'OCCM No. 2', 'date', pg_temp.d(-30))) as r \gset
select (:'r'::jsonb ->> 'wo_id') as w1 \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Approved' and :'r'::jsonb ->> 'wo_status' = 'Approved' and :'r'::jsonb ->> 'wo_no' like :'tc' || '-WO-%'
  and (select category from public.work_orders where id = :'w1'::bigint) = 'Additional works' and (select client_wo_no from public.work_orders where id = :'w1'::bigint) = 'OCCM No. 2'
  and public.crm_wo_value(:'w1'::bigint) = 7900 and (select basis from public.wo_values where wo_id = :'w1'::bigint) = 'Quotation',
  'approved: work order created (Additional works, client no. OCCM No. 2, quotation B$7 900)');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('id', :'o1', 'fields', '{"total":"11000"}'::jsonb)), 'locked', 'approved: the OCCM total is locked for QS');
select public.crm_occmsave(jsonb_build_object('id', :'o1', 'fields', '{"total":"10000","notes":"same total typed again"}'::jsonb)) ->> 'notes' as x \gset
select pg_temp.ok(:'x' = 'same total typed again', 'the same total typed again is not a change');
select public.crm_occmsave(jsonb_build_object('id', :'o1', 'fields', '{"final_total":"10500","lad_amount":"50"}'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'value')::numeric = 8295 and public.crm_wo_value(:'w1'::bigint) = 8295 and (:'r'::jsonb ->> 'after')::numeric = 7900,
  'final total 10 500 less 21% = 8 295, and the work order follows');

-- ---------- In progress -> PC -> CPC -> Closed ----------
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'In progress', 'date', pg_temp.d(-25))) ->> 'wo_status' as x \gset
select pg_temp.ok(:'x' = 'In progress', 'started: work order in progress');
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o1', 'to', 'CPC')), 'follows practical completion', 'CPC only after PC');
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'Practical completion', 'date', pg_temp.d(-10))) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'wo_status' = 'Completed' and (:'r'::jsonb ->> 'cpc_wait')::int = 10, 'practical completion: work order completed; waiting 10 days for CPC');
select public.crm_occmsave(jsonb_build_object('id', :'o1', 'fields', '{"dlp_months":"12"}'::jsonb)) is not null as x \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'CPC', 'date', pg_temp.d(-2), 'inspection_on', pg_temp.d(-5))) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'wo_status' = 'Certified' and :'r'::jsonb ->> 'inspection_on' = pg_temp.d(-5)
  and :'r'::jsonb ->> 'dlp_end' = ((public.crm_today() - 2) + interval '12 months')::date::text
  and (select cert_ref from public.work_orders where id = :'w1'::bigint) = 'CPC OCCM No. 2' and public.crm_wo_value(:'w1'::bigint) = 8295,
  'CPC: work order certified at B$8 295 (ready for the monthly claim), DLP end = CPC + 12 months');
select pg_temp.err(format('select public.crm_occmsave(%L)', jsonb_build_object('id', :'o1', 'fields', '{"final_total":"11000"}'::jsonb)), 'certified', 'certified WO: the final total is locked');
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o1', 'to', 'Cancelled', 'note', 'no')), 'cannot be cancelled', 'no cancelling after PC');
select public.crm_occmstatus(jsonb_build_object('id', :'o1', 'to', 'Closed')) ->> 'status' as x \gset
select pg_temp.ok(:'x' = 'Closed', 'closed at the end of the DLP');
select pg_temp.err(format('select public.crm_occmdelete(%L)', jsonb_build_object('id', :'o1')), 'cancel the OCCM instead', 'an OCCM with a work order cannot be deleted');

-- ---------- reject / reopen / supersede / cancel / delete ----------
select public.crm_occmsave(jsonb_build_object('id', :'o2', 'fields', '{"total":"800"}'::jsonb)) is not null as x \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o2', 'to', 'Submitted')) is not null as x \gset
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o2', 'to', 'Rejected')), 'reason', 'rejection needs the reason');
select public.crm_occmstatus(jsonb_build_object('id', :'o2', 'to', 'Rejected', 'note', 'Client wants vinyl instead')) ->> 'status' as x \gset
select pg_temp.ok(:'x' = 'Rejected', 'rejected with the reason');
select public.crm_occmstatus(jsonb_build_object('id', :'o2', 'to', 'reopen')) ->> 'status' as x \gset
select pg_temp.ok(:'x' = 'Draft', 'reopened as a draft');
select public.crm_occmstatus(jsonb_build_object('id', :'o2', 'to', 'Superseded', 'note', 'Replaced by FM-OCCM-0002 R1')) ->> 'status' as x \gset
select pg_temp.ok(:'x' = 'Superseded', 'superseded by a new revision');
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0003","scope":"Feeder pillar","total":"3000"}'::jsonb)) ->> 'id' as o3 \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'Submitted')) is not null as x \gset
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o3', 'to', 'Approved', 'client_occm_no', 'occm no. 2')), 'already on work order', 'client OCCM no. used once per contract');
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'Approved', 'client_occm_no', 'OCCM No. 9')) ->> 'wo_id' as w3 \gset
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o3', 'to', 'Cancelled')), 'reason', 'cancelling needs the reason');
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'Cancelled', 'note', 'Budget withdrawn by the client')) ->> 'status' as x \gset
select pg_temp.ok(:'x' = 'Cancelled' and (select status from public.work_orders where id = :'w3'::bigint) = 'Cancelled', 'approved OCCM cancelled: its work order is cancelled too');
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'reopen')) is not null as x \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'Submitted')) is not null as x \gset
select public.crm_occmstatus(jsonb_build_object('id', :'o3', 'to', 'Approved')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'wo_id') = :'w3' and (select status from public.work_orders where id = :'w3'::bigint) = 'Approved' and :'r'::jsonb ->> 'client_occm_no' = 'OCCM No. 9',
  'approved again: the same work order comes back (client no. kept)');
select public.crm_occmsave(jsonb_build_object('arza_no', :'tc', 'fields', '{"ref_no":"FM-OCCM-0099","scope":"Typed by mistake"}'::jsonb)) ->> 'id' as o4 \gset
select public.crm_occmdelete(jsonb_build_object('id', :'o4')) ->> 'deleted' as x \gset
select pg_temp.ok(:'x' = 'FM-OCCM-0099' and not exists (select 1 from public.occm where id = :'o4'::bigint), 'a draft typed by mistake is deleted');
select public.crm_occmget(jsonb_build_object('id', :'o1')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'log') = 7 and :'r'::jsonb -> 'log' -> 0 ->> 'to' = 'Closed' and :'r'::jsonb -> 'log' -> 0 ->> 'from' = 'CPC',
  'history: 7 steps, newest first (CPC -> Closed)');
select pg_temp.ok((select count(*) from public.activity_log where arza_no = :'tc' and detail like 'OCCM %') >= 15, 'OCCM changes in the activity log');
select pg_temp.as_user(3);
select public.crm_fm(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'occm') = 3 and not (:'r'::jsonb #>> '{can,write}')::boolean and (select (c ->> 'occm')::int from jsonb_array_elements(:'r'::jsonb -> 'contracts') c where c ->> 'arza_no' = :'tc') = 3,
  'Management reads the 3 OCCMs with amounts, read-only');
select pg_temp.err(format('select public.crm_occmstatus(%L)', jsonb_build_object('id', :'o2', 'to', 'reopen')), 'only QS and admin|cannot', 'Management cannot move an OCCM');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.occm) = 0 and (select count(*) from public.occm_log) = 0, 'RLS site: no OCCM rows');
reset role;
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_saveproject(%L)', jsonb_build_object('arza_no', :'tc', 'is_fm', false)), 'stays on the FM page', 'an FM contract with OCCMs cannot be moved to Works');
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.occm) = 3 and (select count(*) from public.occm_log) > 0, 'RLS Management: reads the register');
reset role;
select set_config('request.uid', '', false);
