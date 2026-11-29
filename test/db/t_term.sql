-- v4.2.0 Term contracts & work orders: set-up, SLA dates, WO status flow per role, values (never Project engineers), SOR, recurring items,
-- monthly claims (retention with limit, TAFIS, part payments, release), aging, WO-list import (preview, duplicates, claims), alerts, RLS.
-- Runs after t_projects.sql on the same database (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site, 6 proc). Synthetic data only.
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
create or replace function pg_temp.m(n int) returns text language sql as $$ select to_char(date_trunc('month', public.crm_today()) + make_interval(months => n), 'YYYY-MM') $$;

-- set-up: a term contract with a team (pm 4, site 5, qs 2), ceiling 100 000, retention 5% limited to 5% of the ceiling
select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '100000', 'fields', jsonb_build_object('title', 'Sample FM term contract (5 years)', 'client', 'Sample ministry',
  'contract_no', 'SAMPLE/FM/2025', 'commencement_date', pg_temp.d(-400), 'completion_due', pg_temp.d(1400)))) ->> 'arza_no' as tc \gset
select set_config('t.tc', :'tc', false);
select public.crm_setteam(jsonb_build_object('arza_no', :'tc', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"},{"user_id":"00000000-0000-0000-0000-000000000002","proj_role":"qs"}]'::jsonb));
select public.crm_saveproject(jsonb_build_object('arza_no', :'tc', 'money', '{"ceiling":"100000","retention_pct":"5","retention_limit_pct":"5"}'::jsonb));
select pg_temp.ok(public.crm_can('qs', 'project', 'claim') and public.crm_can('admin', 'project', 'claim') and not public.crm_can('pm', 'project', 'claim')
  and not public.crm_can('site', 'project', 'claim') and not public.crm_can('viewer', 'project', 'claim'), 'matrix: project.claim = qs / admin');
select public.crm_tc(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'sla') = 4 and (:'r'::jsonb #>> '{terms,sor_basis}') = 'Client SOR' and (:'r'::jsonb #>> '{can,claim}')::boolean, 'crm_tc: default SLA table (4 priorities), terms, qs may claim');
select pg_temp.err($q$select public.crm_tc('{"arza_no":"T902"}')$q$, 'not a term contract', 'crm_tc refuses a lump-sum project');
select pg_temp.as_user(4);
select pg_temp.err(format($q$select public.crm_tcsetup('{"arza_no":"%s","sla":[{"priority":"P1","response_hours":"x"}]}')$q$, :'tc'), 'whole numbers', 'SLA values checked');
select public.crm_tcsetup(jsonb_build_object('arza_no', :'tc', 'terms', '{"sor_basis":"Client SOR","payment_days":"30","client_dept":"Facilities unit"}'::jsonb,
  'sla', '[{"priority":"P1 Emergency","response_hours":"4","complete_days":"1"},{"priority":"P2 Urgent","response_hours":"24","complete_days":"3"},{"priority":"P3 Normal","response_hours":"48","complete_days":"14"}]'::jsonb)) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'sla') = 3 and (:'r'::jsonb #>> '{terms,client_dept}') = 'Facilities unit', 'pm saves the terms and the SLA table');
select public.crm_tcsetup(jsonb_build_object('arza_no', :'tc', 'terms', '{"sor_adj_pct":"-5"}'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{terms,sor_adj_pct}')::numeric = -5, 'pm (amounts on his project) sets the SOR adjustment -5%');
select pg_temp.err(format($q$select public.crm_tcrecurring('{"arza_no":"%s","items":[]}')$q$, :'tc'), 'only QS and admin', 'pm cannot change recurring items');
select pg_temp.err(format($q$select public.crm_tcimportsor('{"arza_no":"%s","rows":[{"item_id":"A1","description":"x","rate":"1"}]}')$q$, :'tc'), 'only QS and admin', 'pm cannot import the SOR');
select pg_temp.as_user(5);
select pg_temp.err(format($q$select public.crm_tcsetup('{"arza_no":"%s","terms":{"payment_days":"45"}}')$q$, :'tc'), 'cannot change the contract set-up', 'site cannot change the set-up');
select pg_temp.ok((public.crm_tc(jsonb_build_object('arza_no', :'tc')) #>> '{terms,sor_adj_pct}') is null and jsonb_array_length(public.crm_tc(jsonb_build_object('arza_no', :'tc')) -> 'sor') = 0
  and not (public.crm_tc(jsonb_build_object('arza_no', :'tc')) #>> '{can,money}')::boolean, 'site: crm_tc without amounts');

-- schedule of rates (qs)
select pg_temp.as_user(2);
select pg_temp.err(format($q$select public.crm_tcimportsor('{"arza_no":"%s","rows":[{"item_id":"A1","description":"Paint","rate":"x"}]}')$q$, :'tc'), 'rate must be a number', 'SOR rate checked');
select pg_temp.err(format($q$select public.crm_tcimportsor('{"arza_no":"%s","rows":[{"item_id":"A1","description":"Paint","rate":"1"},{"item_id":"a1","description":"Paint","rate":"1"}]}')$q$, :'tc'), 'twice in the file', 'SOR duplicate item refused');
select public.crm_tcimportsor(jsonb_build_object('arza_no', :'tc', 'file', 'sample_sor.xlsx', 'rows', '[{"item_id":"A.1","section":"A Painting","description":"Emulsion paint to walls, 2 coats","unit":"m2","rate":"6.00"},
  {"item_id":"B.1","section":"B Plumbing","description":"Replace WC flush valve","unit":"no","rate":"85.00"},{"item_id":"B.2","section":"B Plumbing","description":"Clear blocked drain","unit":"no","rate":"120.00"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'new')::int = 3 and (:'r'::jsonb ->> 'total')::int = 3, 'SOR imported: 3 items');
select public.crm_tcimportsor(jsonb_build_object('arza_no', :'tc', 'mode', 'merge', 'rows', '[{"item_id":"b.2","description":"Clear blocked drain","unit":"no","rate":"110.00"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'updated')::int = 1 and (select rate from public.sor_items where arza_no = current_setting('t.tc') and item_id = 'B.2') = 110, 'SOR merge updates a rate (item no. not case sensitive)');

-- work orders: an engineer records and moves one
select pg_temp.as_user(5);
select pg_temp.err(format($q$select public.crm_savewo('{"arza_no":"%s","fields":{"description":"Leak","priority":"P9"}}')$q$, :'tc'), 'not in the SLA table', 'priority must be in the SLA table');
select public.crm_savewo(jsonb_build_object('arza_no', :'tc', 'fields', jsonb_build_object('client_wo_no', 'JPPE/WO/001', 'received_at', pg_temp.d(-10), 'location', 'Block A, house 12',
  'category', 'Corrective', 'priority', 'P3 Normal', 'description', 'Blocked drain at kitchen', 'engineer_id', '00000000-0000-0000-0000-000000000005'))) as r \gset
select (:'r'::jsonb ->> 'id') as w1 \gset
select pg_temp.ok((:'r'::jsonb ->> 'wo_no') = current_setting('t.tc') || '-WO-0001' and (:'r'::jsonb ->> 'status') = 'Received' and (:'r'::jsonb ->> 'complete_due') = pg_temp.d(4)
  and jsonb_typeof(:'r'::jsonb -> 'money') = 'null', 'site records WO-0001: SLA completion = received + 14 days, no amounts');
select pg_temp.ok((:'r'::jsonb ->> 'resp_late')::boolean and not (:'r'::jsonb ->> 'late')::boolean, 'response overdue (48 h passed, not inspected); completion not yet late');
select pg_temp.err(format($q$select public.crm_savewo('{"arza_no":"%s","fields":{"client_wo_no":"jppe/wo/001","description":"Again"}}')$q$, :'tc'), 'already on', 'duplicate client WO no. refused');
select pg_temp.err(format($q$select public.crm_savewo('{"id":"%s","value":{"basis":"SOR","lines":[{"item_id":"B.2","qty":"1"}]}}')$q$, :'w1'), 'cannot see or change amounts', 'site cannot enter the value');
select pg_temp.err(format($q$select public.crm_savewo('{"arza_no":"%s","fields":{"description":"Paint","engineer_id":"00000000-0000-0000-0000-000000000003"}}')$q$, :'tc'), 'on the project team', 'engineer must be on the team');
select public.crm_wostatus(jsonb_build_object('id', :'w1', 'to', 'Inspected', 'date', pg_temp.d(-9)));
select public.crm_wostatus(jsonb_build_object('id', :'w1', 'to', 'In progress', 'date', pg_temp.d(-8)));
select public.crm_wostatus(jsonb_build_object('id', :'w1', 'to', 'Completed', 'date', pg_temp.d(-7))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Completed' and (:'r'::jsonb ->> 'approved_on') = pg_temp.d(-8) and (:'r'::jsonb ->> 'inspected_on') = pg_temp.d(-9)
  and not (:'r'::jsonb ->> 'late')::boolean, 'site: Received -> Inspected -> In progress -> Completed (skipped steps get the date)');
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"Certified"}')$q$, :'w1'), 'only QS and admin|cannot see or change amounts', 'site cannot certify');
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"Paid"}')$q$, :'w1'), 'through the monthly claim', 'Paid only through the claim');
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"Cancelled","note":"duplicate job"}')$q$, :'w1'), 'project manager or QS', 'site cannot cancel');
select public.crm_wophoto(jsonb_build_object('id', :'w1', 'kind', 'After', 'url', 'https://drive.google.com/file/d/sample/view', 'name', 'after.jpg'));
select pg_temp.err(format($q$select public.crm_wophoto('{"id":"%s","url":"javascript:alert(1)"}')$q$, :'w1'), 'https://', 'photo links must be https');
select pg_temp.ok((public.crm_wo(jsonb_build_object('id', :'w1')) ->> 'photos')::int = 1 and jsonb_array_length(public.crm_wo(jsonb_build_object('id', :'w1')) -> 'log') = 4,
  'site adds a photo; status history kept');

-- qs: value and certification
select pg_temp.as_user(2);
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"Certified"}')$q$, :'w1'), 'Enter the value', 'no value -> cannot certify');
select pg_temp.err(format($q$select public.crm_savewo('{"id":"%s","value":{"basis":"SOR","lines":[{"item_id":"Z.9","qty":"1"}]}}')$q$, :'w1'), 'not found in the schedule', 'unknown SOR item refused');
select public.crm_savewo(jsonb_build_object('id', :'w1', 'value', '{"basis":"SOR","lines":[{"item_id":"B.2","qty":"2"},{"item_id":"A.1","qty":"10.5"}]}'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{money,lines_total}')::numeric = 283 and (:'r'::jsonb #>> '{money,value}')::numeric = 268.85, 'SOR value: (2 x 110 + 10.5 x 6) = 283.00 less 5% = 268.85');
select public.crm_wostatus(jsonb_build_object('id', :'w1', 'to', 'Certified', 'date', pg_temp.d(-5), 'ref', 'JCC-001')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Certified' and (:'r'::jsonb ->> 'cert_ref') = 'JCC-001', 'qs certifies (JCC ref)');
select pg_temp.err(format($q$select public.crm_savewo('{"id":"%s","value":{"basis":"Quotation","quote_amount":"999"}}')$q$, :'w1'), 'value is locked', 'certified value is locked');
-- a quotation WO (non-SOR), and one more certified later
select public.crm_savewo(jsonb_build_object('arza_no', :'tc', 'fields', jsonb_build_object('client_wo_no', 'JPPE/WO/002', 'received_at', pg_temp.d(-20), 'category', 'Additional works',
  'priority', 'P3 Normal', 'description', 'New handrail at staircase'), 'value', '{"basis":"Quotation","quote_amount":"1,500.00","approval_ref":"LPO 77"}'::jsonb)) as r \gset
select (:'r'::jsonb ->> 'id') as w2 \gset
select pg_temp.ok((:'r'::jsonb #>> '{money,value}')::numeric = 1500 and (:'r'::jsonb ->> 'late')::boolean and (:'r'::jsonb ->> 'days_late')::int = 6, 'quotation WO: value 1 500, 6 days past SLA');
select public.crm_wostatus(jsonb_build_object('id', :'w2', 'to', 'Completed', 'date', pg_temp.d(-3)));
select public.crm_wostatus(jsonb_build_object('id', :'w2', 'to', 'Certified', 'date', pg_temp.d(-2)));
select public.crm_savewo(jsonb_build_object('arza_no', :'tc', 'fields', jsonb_build_object('received_at', pg_temp.d(-1), 'priority', 'P1 Emergency', 'category', 'Emergency', 'description', 'Burst pipe, block C')));
-- on hold / resume / cancel (pm)
select pg_temp.as_user(4);
select max(id)::text as w3 from public.work_orders where arza_no = :'tc' \gset
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"On hold"}')$q$, :'w3'), 'why the work order is on hold', 'hold needs a note');
select public.crm_wostatus(jsonb_build_object('id', :'w3', 'to', 'Inspected'));
select public.crm_wostatus(jsonb_build_object('id', :'w3', 'to', 'On hold', 'note', 'Waiting for the client to isolate the water supply'));
select public.crm_wostatus(jsonb_build_object('id', :'w3', 'to', 'resume')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Inspected', 'pm: on hold and resume back to Inspected');

-- recurring monthly items (qs) and the claim
select pg_temp.as_user(2);
select pg_temp.err(format($q$select public.crm_tcrecurring('{"arza_no":"%s","items":[{"description":"PPM lump sum","amount":"5000","start_month":"2026-13"}]}')$q$, :'tc'), 'YYYY-MM', 'recurring months checked');
select public.crm_tcrecurring(jsonb_build_object('arza_no', :'tc', 'items', jsonb_build_array(jsonb_build_object('code', 'R1', 'description', 'Preventive maintenance (monthly lump sum)',
  'amount', '2,000', 'start_month', pg_temp.m(-12)), jsonb_build_object('code', 'R2', 'description', 'Manpower deployment', 'amount', '1000', 'start_month', pg_temp.m(-12), 'end_month', pg_temp.m(-6))))) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'recurring') = 2, 'two recurring items');
select pg_temp.err(format($q$select public.crm_tcclaim('{"arza_no":"%s","action":"create","period":"%s"}')$q$, :'tc', pg_temp.m(1)), 'cannot be in the future', 'claim month not in the future');
select public.crm_tcclaim(jsonb_build_object('arza_no', :'tc', 'action', 'create', 'period', pg_temp.m(0))) as r \gset
select (:'r'::jsonb ->> 'id') as c1 \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Draft' and (:'r'::jsonb ->> 'gross')::numeric = 3768.85 and (:'r'::jsonb ->> 'retention')::numeric = 188.44
  and (:'r'::jsonb ->> 'net')::numeric = 3580.41 and (:'r'::jsonb ->> 'wo_count')::int = 2, 'draft claim: R1 2 000 + WO 268.85 + WO 1 500 = 3 768.85; retention 5% = 188.44; net 3 580.41 (R2 ended)');
select pg_temp.err(format($q$select public.crm_tcclaim('{"arza_no":"%s","action":"create","period":"%s"}')$q$, :'tc', pg_temp.m(-1)), 'draft claim', 'one draft at a time');
select pg_temp.err(format($q$select public.crm_wostatus('{"id":"%s","to":"uncertify"}')$q$, :'w2'), 'remove it from the claim first', 'a WO on a draft claim cannot be uncertified');
-- remove the 1 500 WO, add an other line, then put it back
select id::text as l2 from public.claim_lines where claim_id = :'c1' and wo_id = :'w2' \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'lines', 'remove', jsonb_build_array(:'l2'), 'add', '[{"description":"Call-out charges","amount":"100"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'gross')::numeric = 2368.85 and (select claim_id from public.work_orders where id = :'w2') is null, 'line removed (WO freed), other line added');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'lines', 'add_wo', jsonb_build_array(:'w2'))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'gross')::numeric = 3868.85, 'WO added back');
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"tafis"}')$q$, :'c1'), 'Submit the claim first', 'TAFIS after submission');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'submit', 'claim_no', 'ARZA/FM/C01', 'date', pg_temp.d(-70))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Submitted' and (select status from public.work_orders where id = :'w1') = 'Claimed', 'submitted: the WOs become Claimed');
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"tafis","date":"%s"}')$q$, :'c1', pg_temp.d(-80)), 'before the claim was submitted', 'TAFIS date after submission');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'tafis', 'date', pg_temp.d(-65))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Uploaded to TAFIS' and (:'r'::jsonb ->> 'age_days')::int = 65 and (select status from public.work_orders where id = :'w2') = 'Uploaded to TAFIS',
  'uploaded to TAFIS; aging from the TAFIS date (65 days)');
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"pay","amount":"999999"}')$q$, :'c1'), 'More than the amount outstanding', 'overpayment refused');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'pay', 'amount', '2000', 'date', pg_temp.d(-10), 'ref', 'EFT 1')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Part paid' and (:'r'::jsonb ->> 'outstanding')::numeric = 1675.41, 'part payment 2 000: outstanding 3 675.41 - 2 000 = 1 675.41');
-- alerts while still unpaid > 60 days
select pg_temp.ok((select (a ->> 'unpaid60')::int from jsonb_array_elements(public.crm_tcalerts()) a where a ->> 'arza_no' = current_setting('t.tc')) = 1
  and (select (a ->> 'overdue')::int from jsonb_array_elements(public.crm_tcalerts()) a where a ->> 'arza_no' = current_setting('t.tc')) = 0, 'alerts: 1 claim unpaid > 60 days');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'pay', 'amount', '1675.41', 'date', pg_temp.d(-1))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Paid' and (:'r'::jsonb ->> 'paid_on') = pg_temp.d(-1) and (select status from public.work_orders where id = :'w1') = 'Paid', 'paid in full: claim and WOs Paid');
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"release","amount":"500"}')$q$, :'c1'), 'More than the retention held', 'release up to the retention held');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'release', 'amount', '193.44')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'released')::numeric = 193.44, 'retention released');
-- undo a payment
select id::text as py from public.payments where claim_id = :'c1' and kind = 'Payment' order by id desc limit 1 \gset
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'unpay', 'payment_id', :'py')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'status') = 'Part paid' and (select status from public.work_orders where id = :'w1') = 'Uploaded to TAFIS', 'payment removed: back to Part paid, WOs follow');
select public.crm_tcclaim(jsonb_build_object('id', :'c1', 'action', 'pay', 'amount', '1675.41', 'date', pg_temp.d(-1)));

-- retention limit: 5% of the ceiling 100 000 = 5 000; a big claim is capped
select public.crm_tcclaim(jsonb_build_object('arza_no', :'tc', 'action', 'create', 'period', pg_temp.m(-1), 'claim_no', 'ARZA/FM/C02')) as r \gset
select (:'r'::jsonb ->> 'id') as c2 \gset
select pg_temp.ok((:'r'::jsonb ->> 'gross')::numeric = 2000, 'second claim: only the recurring item of the earlier month');
select public.crm_tcclaim(jsonb_build_object('id', :'c2', 'action', 'lines', 'add', '[{"description":"Major repair (sample)","amount":"200000"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'retention')::numeric = round(5000 - 193.44, 2), 'retention capped at the 5% limit (5 000 less 193.44 held on C01)');
select public.crm_tcclaim(jsonb_build_object('id', :'c2', 'action', 'adjust', 'retention', '100')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'retention')::numeric = 100 and (:'r'::jsonb ->> 'net')::numeric = 201900, 'retention set by hand');
select public.crm_tcclaim(jsonb_build_object('id', :'c2', 'action', 'adjust', 'auto', true));
select pg_temp.as_user(4);
select pg_temp.err(format($q$select public.crm_tcclaim('{"id":"%s","action":"delete"}')$q$, :'c2'), 'only QS and admin', 'pm cannot handle claims');
select pg_temp.as_user(2);
select public.crm_tcclaim(jsonb_build_object('id', :'c2', 'action', 'delete'));
select pg_temp.ok(not exists (select 1 from public.claims where id = (:'c2')::bigint), 'draft claim deleted');

-- WO list import
select pg_temp.as_user(2);
select public.crm_tcimportwo(jsonb_build_object('arza_no', :'tc', 'rows', '[
  {"row":2,"client_wo_no":"JPPE/WO/101","received_on":"2026-01-05","location":"Blk B","category":"corrective","priority":"P3 Normal","description":"Repair door lock","value":"250","status":"Paid","claim_no":"OLD/C05","claim_date":"2026-02-01","tafis_on":"2026-02-10","paid_on":"2026-04-01"},
  {"row":3,"client_wo_no":"JPPE/WO/102","received_on":"2026-01-08","description":"Replace ceiling board","value":"B$ 1,250.00","status":"awaiting payment","claim_no":"OLD/C05","claim_date":"2026-02-01","tafis_on":"2026-02-10"},
  {"row":4,"client_wo_no":"JPPE/WO/103","received_on":"2026-03-02","description":"Paint corridor","value":"800","status":"Certified","certified_on":"2026-03-20"},
  {"row":5,"client_wo_no":"JPPE/WO/001","received_on":"2026-03-02","description":"Duplicate of an app WO","status":"Completed"},
  {"row":6,"client_wo_no":"JPPE/WO/104","received_on":"2026-03-03","description":"Leaking tap","status":"Done"},
  {"row":7,"client_wo_no":"JPPE/WO/104","received_on":"2026-03-03","description":"Leaking tap again","status":"Received"},
  {"row":8,"client_wo_no":"JPPE/WO/105","received_on":"03/04/2026","description":"x","status":"Fixed"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'ok')::int = 4 and (:'r'::jsonb ->> 'skip')::int = 2 and (:'r'::jsonb ->> 'error')::int = 1 and not (:'r'::jsonb ->> 'committed')::boolean
  and not exists (select 1 from public.work_orders where client_wo_no = 'JPPE/WO/101'), 'preview: 4 ok, 2 duplicates (existing + twice in file), 1 error; nothing saved');
select pg_temp.ok((select r ->> 'msg' from jsonb_array_elements(:'r'::jsonb -> 'rows') r where (r ->> 'row')::int = 8) ~ 'unknown status' and
  (select r ->> 'status' from jsonb_array_elements(:'r'::jsonb -> 'rows') r where (r ->> 'row')::int = 3) = 'Uploaded to TAFIS', 'row messages; TAFIS date implies the status');
select pg_temp.err(format($q$select public.crm_tcimportwo('{"arza_no":"%s","commit":true,"rows":[{"client_wo_no":"Z1","received_on":"2026-01-01","description":"ok row"},{"client_wo_no":"Z2","received_on":"bad","description":"bad row"}]}')$q$, :'tc'),
  'Fix the 1 rows', 'import with errors is refused (nothing imported)');
select pg_temp.ok(not exists (select 1 from public.work_orders where client_wo_no = 'Z1'), 'refused import left nothing behind');
select public.crm_tcimportwo(jsonb_build_object('arza_no', :'tc', 'commit', true, 'file', 'sample_wo_list.xlsx', 'rows', '[
  {"client_wo_no":"JPPE/WO/101","received_on":"2026-01-05","location":"Blk B","category":"corrective","priority":"P3 Normal","description":"Repair door lock","value":"250","status":"Paid","claim_no":"OLD/C05","claim_date":"2026-02-01","tafis_on":"2026-02-10","paid_on":"2026-04-01"},
  {"client_wo_no":"JPPE/WO/102","received_on":"2026-01-08","description":"Replace ceiling board","value":"B$ 1,250.00","status":"awaiting payment","claim_no":"OLD/C05","claim_date":"2026-02-01","tafis_on":"2026-02-10"},
  {"client_wo_no":"JPPE/WO/103","received_on":"2026-03-02","description":"Paint corridor","value":"800","status":"Certified","certified_on":"2026-03-20"},
  {"client_wo_no":"JPPE/WO/001","received_on":"2026-03-02","description":"Duplicate of an app WO","status":"Completed"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'ok')::int = 3 and (:'r'::jsonb ->> 'claims')::int = 1, 'import: 3 WOs, duplicate skipped, 1 claim made');
select pg_temp.ok((select status = 'Part paid' and gross = 1500 and tafis_on = '2026-02-10' and source = 'import' from public.claims where arza_no = current_setting('t.tc') and claim_no = 'OLD/C05')
  and (select status from public.work_orders where client_wo_no = 'JPPE/WO/103') = 'Certified' and (select wo_no from public.work_orders where client_wo_no = 'JPPE/WO/103') = current_setting('t.tc') || '-WO-0006',
  'imported claim OLD/C05: gross 1 500, part paid (one WO paid), TAFIS date; next ARZA WO numbers');
select pg_temp.ok((select sum(amount) from public.payments y join public.claims c on c.id = y.claim_id where c.claim_no = 'OLD/C05') = round(250 * 0.95, 2), 'payment of the paid WO less its retention share');

-- site view: never amounts
select pg_temp.as_user(5);
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_tc(jsonb_build_object('arza_no', :'tc')) -> 'wos') w where jsonb_typeof(w -> 'money') <> 'null')
  and jsonb_array_length(public.crm_tc(jsonb_build_object('arza_no', :'tc')) -> 'claims') = 0 and jsonb_array_length(public.crm_tc(jsonb_build_object('arza_no', :'tc')) -> 'recurring') = 0,
  'site: WOs without amounts, no claims, no recurring items');
select pg_temp.ok(not (public.crm_wo(jsonb_build_object('id', :'w1')) #> '{lines,0}') ? 'rate' and (public.crm_wo(jsonb_build_object('id', :'w1')) #>> '{lines,0,qty}')::numeric = 2, 'site: WO lines show quantities, no rates');
select pg_temp.ok((select (a ->> 'money')::boolean = false and a ->> 'outstanding' is null and (a ->> 'not_certified') is not null from jsonb_array_elements(public.crm_tcalerts()) a where a ->> 'arza_no' = current_setting('t.tc')), 'site alerts: no amounts');
select pg_temp.err($q$select public.crm_tcwipe('{"arza_no":"P01","confirm":"P01"}')$q$, 'Only the admin', 'only the admin wipes');
-- RLS: site reads the WOs of his contract but no money tables
set role authenticated;
select pg_temp.ok((select count(*) from public.work_orders) >= 6 and (select count(*) from public.wo_photos) = 1 and (select count(*) from public.wo_values) = 0
  and (select count(*) from public.wo_lines) = 0 and (select count(*) from public.claims) = 0 and (select count(*) from public.sor_items) = 0 and (select count(*) from public.payments) = 0
  and (select count(*) from public.recurring_items) = 0, 'RLS site: work orders and photos yes; values, lines, claims, SOR, payments, recurring no');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.claims) >= 1 and (select count(*) from public.wo_values) >= 1, 'RLS Management reads claims and WO values');
reset role;
select pg_temp.as_user(6);
set role authenticated;
select pg_temp.ok((select count(*) from public.work_orders) = 0 and (select count(*) from public.claims) = 0, 'RLS proc: no work orders, no claims');
reset role;
select pg_temp.as_user(3);
select pg_temp.err(format($q$select public.crm_savewo('{"arza_no":"%s","fields":{"description":"Management WO"}}')$q$, :'tc'), 'only the team|Read-only|No access|Not allowed', 'Management cannot record WOs');
select pg_temp.as_user(6);
select pg_temp.err(format($q$select public.crm_tc('{"arza_no":"%s"}')$q$, :'tc'), 'No access', 'Procurement has no term-contract access');

-- admin clears the trial data
select pg_temp.as_user(1);
select pg_temp.err(format($q$select public.crm_tcwipe('{"arza_no":"%s","confirm":"x"}')$q$, :'tc'), 'to confirm', 'wipe needs the project no. typed');
select public.crm_tcwipe(jsonb_build_object('arza_no', :'tc', 'confirm', :'tc')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'wos')::int = 6 and (:'r'::jsonb ->> 'claims')::int = 2 and not exists (select 1 from public.work_orders where arza_no = current_setting('t.tc')), 'admin clears WOs, claims, recurring items, SOR');
select set_config('request.uid', '', false);
