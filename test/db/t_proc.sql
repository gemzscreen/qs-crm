-- v3.1.0 Procurement functions on a local database (after sb_stub.sql + schema.sql). Synthetic data only.
-- Every check raises an exception when it fails, so psql -v ON_ERROR_STOP=1 stops at the first failure.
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

-- users: admin (first account), qs, viewer
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'admin@test', '{"full_name":"Admin Person"}'),
  ('00000000-0000-0000-0000-000000000002', 'qs@test', '{"full_name":"Qs Person"}'),
  ('00000000-0000-0000-0000-000000000003', 'viewer@test', '{}');
update public.profiles set role = 'qs' where email = 'qs@test';
select pg_temp.ok((select role from public.profiles where email = 'admin@test') = 'admin', 'first account is admin');

-- viewer: can read, cannot write
select set_config('request.uid', '00000000-0000-0000-0000-000000000003', false);
select pg_temp.ok(jsonb_array_length(public.crm_procdata() -> 'categories') = 23, 'viewer reads 23 categories');
select pg_temp.ok(jsonb_array_length(public.crm_procdata() #> '{lists,urgency}') = 5, '5 urgency classes');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"X","country":"BN","zone":1},"categories":[{"code":"CS"}]}')$q$, 'Read-only', 'viewer cannot add a supplier');
select pg_temp.err($q$select public.crm_setsettings('{"key":"company","value":{"name":"X"}}')$q$, 'Only the admin', 'viewer cannot change settings');

-- qs: manual supplier, validation, duplicates
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"","country":"BN","zone":1},"categories":[{"code":"CS"}]}')$q$, 'supplier name', 'name required');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"A","country":"Brunei","zone":1},"categories":[{"code":"CS"}]}')$q$, 'not known', 'country must be ISO2');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"A","country":"BN","zone":1},"categories":[]}')$q$, 'at least one material category', 'category required');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"A","country":"BN","zone":1},"categories":[{"code":"ZZ"}]}')$q$, 'Unknown category', 'category must exist');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"A","country":"BN","zone":1},"categories":[{"code":"CS"}],"contacts":[{"whatsapp":"8765432"}]}')$q$, 'international form', 'WhatsApp in E.164');
select pg_temp.err($q$select public.crm_savesupplier('{"fields":{"name":"A","country":"BN","zone":1},"categories":[{"code":"CS"}],"contacts":[{"email":"not-an-email"}]}')$q$, 'not valid', 'email checked');
select public.crm_savesupplier($j${"fields":{"name":"Beta Hardware Sdn Bhd","country":"BN","city":"Gadong","zone":1,"type":"Stockist","found_by":"Walk-in","found_on":"2026-11-09"},
  "categories":[{"code":"HW","specialty":"anchors, bolts"},{"code":"CS"}],
  "contacts":[{"name":"Ali","email":"Sales@BetaHW.com.bn","phone":"+6732223333","whatsapp":"+6738765432","preferred":"whatsapp"},{"email":"info@betahw.com.bn","preferred":"email"}],
  "keys":["email:sales@betahw.com.bn","dom:betahw.com.bn","tel:+6732223333","tel:+6738765432","name:beta hardware|BN"]}$j$) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{supplier,supplier_id}') = 'SUP-0001', 'first supplier = SUP-0001');
select pg_temp.ok(jsonb_array_length(:'r'::jsonb #> '{supplier,contacts}') = 2 and (:'r'::jsonb #>> '{supplier,contacts,0,email}') = 'sales@betahw.com.bn', '2 contacts, email lower case');
select pg_temp.ok((:'r'::jsonb #>> '{supplier,verification}') = 'Unverified' and (:'r'::jsonb #>> '{supplier,status}') = 'Active', 'new = Unverified, Active');
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> '_log') = 1, 'log line returned');
-- same email domain -> not saved, duplicates returned; force saves it
select public.crm_savesupplier('{"fields":{"name":"Beta HW (Kiulap)","country":"BN","zone":1},"categories":[{"code":"HW"}],"keys":["dom:betahw.com.bn","name:beta hw|BN"]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'saved') = 'false' and (:'r'::jsonb #>> '{dups,0,supplier_id}') = 'SUP-0001' and (:'r'::jsonb #>> '{dups,0,keys,0}') = 'dom:betahw.com.bn', 'duplicate by domain found');
select public.crm_savesupplier('{"force":true,"fields":{"name":"Beta HW (Kiulap)","country":"BN","zone":1},"categories":[{"code":"HW"}],"keys":["dom:betahw.com.bn"]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{supplier,supplier_id}') = 'SUP-0002', 'forced save = SUP-0002');
-- update
select public.crm_savesupplier('{"supplier_id":"sup-0002","fields":{"name":"Beta HW Kiulap Branch","country":"BN","zone":1,"notes":"branch"},"categories":[{"code":"HW"}],"keys":["dom:betahw.com.bn"]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{supplier,name}') = 'Beta HW Kiulap Branch' and (:'r'::jsonb #>> '{_log,0,detail}') ~ 'name: Beta HW \(Kiulap\) -> Beta HW Kiulap Branch', 'update logs the changed fields');

-- verification and status rules
select pg_temp.err($q$select public.crm_setsupplierstate('{"supplier_id":"SUP-0001","verification":"Verified"}')$q$, 'Say how it was verified', 'Verified needs a note');
select public.crm_setsupplierstate('{"supplier_id":"SUP-0001","verification":"Verified","note":"call OK 9 Nov"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{supplier,verification}') = 'Verified' and (:'r'::jsonb #>> '{supplier,verified_at}') is not null, 'Verified with note');
select pg_temp.err($q$select public.crm_setsupplierstate('{"supplier_id":"SUP-0002","status":"Blacklisted"}')$q$, 'reason for blacklisting', 'Blacklisted needs a reason');
select public.crm_setsupplierstate('{"supplier_id":"SUP-0002","status":"Inactive","note":"same as SUP-0001"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{supplier,status}') = 'Inactive', 'Inactive');
select pg_temp.ok(jsonb_array_length(public.crm_supplier('{"supplier_id":"SUP-0001"}') -> 'log') = 2, 'supplier log: created + verified');

-- review queue: add, skip identical, DNS, approve / duplicate / merge / reject / reopen
select public.crm_queueadd($j${"source_file":"test.xlsx","rows":[
  {"row_no":2,"data":{"company_name":"Gamma Metal Co., Ltd.","country":"China","category":"MW"},"checks":{"ok":true,"issues":[]},"keys":["email:sales@gammametal.com","dom:gammametal.com","name:gamma metal|CN"]},
  {"row_no":3,"data":{"company_name":"Beta Hardware","country":"Brunei","category":"HW"},"checks":{"ok":true,"issues":[]},"keys":["email:ali@betahw.com.bn","dom:betahw.com.bn","name:beta hardware|BN"]},
  {"row_no":4,"data":{"company_name":"Delta Tiles","country":"Malaysia","category":"TI"},"checks":{"ok":false,"issues":["unknown city"]},"keys":["name:delta tiles|MY"]}]}$j$) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'added') = '3', '3 rows added to the queue');
select public.crm_queueadd('{"source_file":"test.xlsx","rows":[{"row_no":2,"data":{"company_name":"Gamma Metal Co., Ltd."},"keys":["name:gamma metal|CN","dom:gammametal.com","email:sales@gammametal.com"]}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'added') = '0' and (:'r'::jsonb ->> 'skipped') = '1', 'same row again = skipped');
select public.crm_queue() as q \gset
select pg_temp.ok(jsonb_array_length(:'q'::jsonb -> 'rows') = 3 and (:'q'::jsonb #>> '{counts,Pending}') = '3', 'queue: 3 pending');
select pg_temp.ok((select jsonb_array_length(x -> 'dups') from jsonb_array_elements(:'q'::jsonb -> 'rows') x where x #>> '{data,company_name}' = 'Beta Hardware') = 2, 'Beta Hardware matches SUP-0001 and SUP-0002');
select id as gid from public.discovery_candidates where data ->> 'company_name' = 'Gamma Metal Co., Ltd.' \gset
select id as bid from public.discovery_candidates where data ->> 'company_name' = 'Beta Hardware' \gset
select id as did from public.discovery_candidates where data ->> 'company_name' = 'Delta Tiles' \gset
select public.crm_queuedns(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('id', :gid, 'dns', '{"mx":true,"a":true,"mx_domain":"gammametal.com"}'::jsonb)))) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'updated') = '1', 'DNS result stored');
select public.crm_queuedecide(jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('id', :gid, 'action', 'approve', 'verification', 'Checked',
    'fields', '{"name":"Gamma Metal Co., Ltd.","country":"CN","city":"Foshan","zone":4,"found_by":"Claude","found_on":"2026-11-08"}'::jsonb,
    'categories', '[{"code":"MW","specialty":"SS tubes"}]'::jsonb, 'contacts', '[{"email":"sales@gammametal.com","preferred":"email"}]'::jsonb),
  jsonb_build_object('id', :bid, 'action', 'approve', 'fields', '{"name":"Beta Hardware","country":"BN","zone":1}'::jsonb, 'categories', '[{"code":"HW"}]'::jsonb),
  jsonb_build_object('id', :did, 'action', 'approve', 'fields', '{"name":"Delta Tiles","country":"MY","zone":7}'::jsonb, 'categories', '[{"code":"TI"}]'::jsonb)))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{results,0,supplier_id}') = 'SUP-0003' and (select verification from public.suppliers where supplier_id = 'SUP-0003') = 'Checked'
  and (select dns ->> 'mx' from public.suppliers where supplier_id = 'SUP-0003') = 'true', 'approve -> SUP-0003, Checked, DNS kept');
select pg_temp.ok((:'r'::jsonb #>> '{results,1,ok}') = 'false' and (:'r'::jsonb #>> '{results,1,error}') ~ 'Possible duplicate of SUP-0001', 'approve of a duplicate is held back');
select pg_temp.ok((:'r'::jsonb #>> '{results,2,ok}') = 'false' and (:'r'::jsonb #>> '{results,2,error}') ~ 'zone must be 1 to 5', 'bad row -> error for that row only');
select pg_temp.ok((:'r'::jsonb ->> 'pending') = '2', '2 still pending');
select public.crm_queuedecide(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', :bid, 'action', 'merge', 'supplier_id', 'SUP-0001',
  'fields', '{"name":"Beta Hardware","country":"BN","zone":1,"address":"Unit 5, Gadong","notes":"from test.xlsx"}'::jsonb,
  'categories', '[{"code":"HW"},{"code":"PL","specialty":"taps"}]'::jsonb,
  'contacts', '[{"email":"ali@betahw.com.bn","preferred":"email"},{"email":"SALES@betahw.com.bn"},{"phone":"+6738765432"}]'::jsonb)))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{results,0,status}') = 'Merged', 'merged into SUP-0001');
select pg_temp.ok((select count(*) from public.supplier_contacts where supplier_id = 'SUP-0001') = 3, 'merge adds only the new email (3 contacts)');
select pg_temp.ok((select count(*) from public.supplier_categories where supplier_id = 'SUP-0001') = 3, 'merge adds category PL');
select pg_temp.ok((select address from public.suppliers where supplier_id = 'SUP-0001') = 'Unit 5, Gadong' and (select notes from public.suppliers where supplier_id = 'SUP-0001') = 'from test.xlsx', 'merge fills blank fields, adds notes');
select pg_temp.ok((select 'email:ali@betahw.com.bn' = any (dedup_keys) from public.suppliers where supplier_id = 'SUP-0001'), 'merge adds the de-dup keys');
select public.crm_queuedecide(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', :did, 'action', 'reject', 'reason', 'not a tile supplier')))) as r \gset
select pg_temp.ok((select status from public.discovery_candidates where id = :did) = 'Rejected', 'reject');
select public.crm_queuedecide(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', :did, 'action', 'reopen')))) as r \gset
select pg_temp.ok((select status from public.discovery_candidates where id = :did) = 'Pending', 'reopen');
select public.crm_queuedecide(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', :gid, 'action', 'reject')))) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{results,0,error}') ~ 'already approved', 'decided rows stay decided');
select pg_temp.ok((public.crm_queue('{"status":"All"}') #>> '{counts,Approved}') = '1' and (public.crm_queue('{"status":"All"}') #>> '{counts,Merged}') = '1', 'queue counts');
select pg_temp.ok(jsonb_array_length(public.crm_supplier('{"supplier_id":"SUP-0003"}') -> 'sources') = 1, 'supplier knows its queue row');
select pg_temp.ok((public.crm_procdata() ->> 'pending') = '1' and jsonb_array_length(public.crm_procdata() -> 'suppliers') = 3, 'procdata: 3 suppliers, 1 pending');

-- settings (admin)
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', false);
select pg_temp.ok((public.crm_settings() #>> '{approval,email}') = 'qs@arzabrunei.com', 'default approval addressee');
select pg_temp.err($q$select public.crm_setsettings('{"key":"company","value":{"logo":"data:text/html;base64,AAAA"}}')$q$, 'PNG, JPG or WebP', 'logo must be an image');
select public.crm_setsettings('{"key":"company","value":{"name":"ARZA SDN BHD","address":"Bandar Seri Begawan","hack":"x","logo":"data:image/png;base64,iVBORw0KGgo="}}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{value,name}') = 'ARZA SDN BHD' and not (:'r'::jsonb -> 'value') ? 'hack', 'company saved, unknown keys dropped');
select pg_temp.ok((public.crm_settings() #>> '{company,logo}') like 'data:image/png;base64,%', 'logo stored');
select pg_temp.err($q$select public.crm_setholidays('{"add":[{"date":"2026-13-01"}]}')$q$, 'date|out of range', 'holiday date checked');
select public.crm_setholidays('{"add":[{"date":"2026-12-25","label":"Christmas Day"},{"date":"2027-01-01","label":"New Year"}]}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'holidays') = 2, '2 holidays');
select public.crm_setholidays('{"remove":["2027-01-01"]}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'holidays') = 1 and (:'r'::jsonb #>> '{holidays,0,label}') = 'Christmas Day', 'holiday removed');

-- v3.1.2: RFQs (as qs)
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select pg_temp.err($q$select public.crm_saverfq('{"header":{"title":""},"items":[{"description":"x"}]}')$q$, 'title', 'RFQ title required');
select pg_temp.err($q$select public.crm_saverfq('{"header":{"title":"T"},"items":[]}')$q$, 'at least one item', 'items required');
select pg_temp.err($q$select public.crm_saverfq('{"header":{"title":"T"},"items":[{"description":"x","qty":"ten"}]}')$q$, 'not a number', 'qty must be a number');
select pg_temp.err($q$select public.crm_saverfq('{"header":{"title":"T"},"items":[{"description":"x","category":"ZZ"}]}')$q$, 'Unknown category', 'item category checked');
-- import RFQ-2611-002 with its own number, then the first new RFQ of the month is RFQ-2611-003
select public.crm_saverfq('{"rfq_no":"RFQ-2611-002","new":true,"header":{"title":"SS304 railing tubes","rfq_date":"2026-11-08","deadline":"2026-11-12","urgency":"RESTOCK","qty_mode":"moq"},"items":[{"description":"SS304 tube 25.4mm","category":"MW"},{"description":"SS304 fittings","category":"MW"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'rfq_no') = 'RFQ-2611-002' and (:'r'::jsonb #>> '{rfq,status}') = 'Draft', 'imported RFQ keeps its number');
select pg_temp.err($q$select public.crm_saverfq('{"rfq_no":"RFQ-2611-002","new":true,"header":{"title":"again"},"items":[{"description":"x"}]}')$q$, 'already exists', 'imported number cannot be reused');
select public.crm_saverfq('{"header":{"title":"Cement and plywood","rfq_date":"2026-11-09","urgency":"URGENT","deadline":"2026-11-10","delivery_place":"Gadong"},"items":[{"description":"Cement OPC 50kg","qty":200,"unit":"bags","category":"CC","required_date":"2026-11-14"},{"description":"Plywood 18mm","qty":"40","unit":"sheets","category":"FW","required_date":"2026-11-12"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'rfq_no') = 'RFQ-2611-003', 'next number RFQ-2611-003');
select pg_temp.ok((:'r'::jsonb #>> '{rfq,required_date}') = '2026-11-12', 'required date = earliest item date');
select public.crm_saverfq('{"header":{"title":"December job","rfq_date":"2026-12-01"},"items":[{"description":"Paint"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'rfq_no') = 'RFQ-2612-001', 'numbering restarts each month');
-- v5.39.0: note to suppliers is saved, and kept when a save does not send it
select public.crm_saverfq('{"rfq_no":"RFQ-2612-001","header":{"title":"December job","rfq_date":"2026-12-01","arza_no":"T29","supplier_note":"Please also price 6 m and 12 m."},"items":[{"description":"Paint"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,supplier_note}') = 'Please also price 6 m and 12 m.', 'note to suppliers saved');
select public.crm_saverfq('{"rfq_no":"RFQ-2612-001","header":{"title":"December job","rfq_date":"2026-12-01"},"items":[{"description":"Paint"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,supplier_note}') = 'Please also price 6 m and 12 m.', 'note kept when not sent');
select public.crm_saverfq('{"rfq_no":"RFQ-2612-001","header":{"title":"December job","rfq_date":"2026-12-01","supplier_note":""},"items":[{"description":"Paint"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,supplier_note}') is null, 'note cleared with an empty value');
-- send list
select pg_temp.err($q$select public.crm_setrecipients('{"rfq_no":"RFQ-2611-003","add":[{"supplier_id":"SUP-0009"}]}')$q$, 'not found', 'unknown supplier');
select public.crm_setrecipients('{"rfq_no":"rfq-2611-003","add":[{"supplier_id":"SUP-0001","zone":1,"priority":1,"email":"sales@betahw.com.bn","whatsapp":"+6738765432"},{"supplier_id":"SUP-0003","zone":4,"priority":2,"email":"sales@gammametal.com"},{"supplier_id":"SUP-0002","zone":1,"priority":1}]}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'recipients') = 3 and (:'r'::jsonb #>> '{recipients,0,stats,rfqs}') = '1', '3 on the send list, with stats');
select public.crm_setrecipients('{"rfq_no":"RFQ-2611-003","remove":["SUP-0002"]}') as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'recipients') = 2, 'remove a not-contacted supplier');
-- clicks: Email then WhatsApp -> statuses + RFQ Sent
select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","action":"email"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,status}') = 'Emailed' and (:'r'::jsonb ->> 'rfq_status') = 'Sent', 'Email click -> Emailed, RFQ Sent');
select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","action":"whatsapp"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,status}') = 'WhatsApp sent' and (:'r'::jsonb #>> '{recipient,emailed_at}') is not null, 'WhatsApp click -> WhatsApp sent');
select pg_temp.err($q$select public.crm_setrecipients('{"rfq_no":"RFQ-2611-003","remove":["SUP-0001"]}')$q$, 'already contacted', 'contacted supplier cannot be removed');
select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","action":"email"}') as r \gset
select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","action":"reminder1"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,status}') = 'Reminder 1' and (:'r'::jsonb ->> 'rfq_status') = 'Chasing', 'reminder -> Chasing');
select pg_temp.ok((select count(*) from public.rfq_clicks where rfq_no = 'RFQ-2611-003') = 4, '4 clicks logged');
-- replies: Quoted -> supplier Verified; Bounced with no phone -> Failed
update public.suppliers set verification = 'Checked' where supplier_id = 'SUP-0001';
select public.crm_setrecipient('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","status":"Quoted","note":"B$ 7.20/bag"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,valid_quote}') = 'true' and (:'r'::jsonb #>> '{recipient,replied_at}') is not null, 'Quoted = valid by default, reply time set');
select pg_temp.ok((select verification from public.suppliers where supplier_id = 'SUP-0001') = 'Verified', 'reply -> supplier Verified');
select public.crm_setrecipient('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","status":"Bounced"}') as r \gset
select pg_temp.ok((select verification from public.suppliers where supplier_id = 'SUP-0003') = 'Failed', 'bounced + no phone -> supplier Failed');
select public.crm_setrecipient('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","status":"Quoted","valid_quote":false}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,valid_quote}') = 'false', 'valid tick can be removed');
select pg_temp.ok((select (x -> 'stats' ->> 'responded')::int from jsonb_array_elements(public.crm_procdata() -> 'suppliers') x where x ->> 'supplier_id' = 'SUP-0001') = 1, 'supplier stats: 1 response');
-- import with statuses and dates
select public.crm_setrecipients('{"rfq_no":"RFQ-2611-002","add":[{"supplier_id":"SUP-0003","status":"Quoted","emailed_at":"2026-11-08 10:00","replied_at":"2026-11-09 09:00","valid_quote":true}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,status}') = 'Quoted' and (:'r'::jsonb #>> '{rfq,status}') = 'Comparison' and (:'r'::jsonb #>> '{rfq,sent_at}') = '2026-11-08 10:00', 'import keeps status and dates; one valid quote and nobody left to answer = Comparison');
update public.rfqs set need3 = true where rfq_no = 'RFQ-2611-002'; select public.crm_rfqauto('RFQ-2611-002');
select pg_temp.ok((select status from public.rfqs where rfq_no = 'RFQ-2611-002') = 'Sent', 'OCCM Non-SOR: Comparison only at 3 valid quotes');
update public.rfqs set need3 = false where rfq_no = 'RFQ-2611-002'; select public.crm_rfqauto('RFQ-2611-002');
-- register, status by hand
select pg_temp.ok(jsonb_array_length(public.crm_rfqs() -> 'rfqs') = 3 and (public.crm_rfqs() #>> '{rfqs,0,rfq_no}') = 'RFQ-2612-001', 'register lists 3 RFQs, newest first');
select pg_temp.err($q$select public.crm_rfqstatus('{"rfq_no":"RFQ-2612-001","status":"Cancelled"}')$q$, 'reason', 'cancel needs a reason');
select public.crm_rfqstatus('{"rfq_no":"RFQ-2612-001","status":"Cancelled","note":"job postponed"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,status}') = 'Cancelled', 'cancelled');
select pg_temp.err($q$select public.crm_saverfq('{"rfq_no":"RFQ-2612-001","header":{"title":"x"},"items":[{"description":"y"}]}')$q$, 'cannot be changed', 'cancelled RFQ is locked');
select public.crm_rfqstatus('{"rfq_no":"RFQ-2612-001","status":"auto"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,status}') = 'Draft', 'back to automatic status');
select pg_temp.ok(jsonb_array_length(public.crm_rfq('{"rfq_no":"RFQ-2611-003"}') -> 'log') >= 4, 'RFQ history');
select set_config('request.uid', '00000000-0000-0000-0000-000000000003', false);
select pg_temp.err($q$select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","action":"email"}')$q$, 'Read-only', 'viewer cannot click-log');
select pg_temp.ok(jsonb_array_length(public.crm_rfq('{"rfq_no":"RFQ-2611-003"}') -> 'items') = 2, 'viewer reads an RFQ');

-- v3.1.3: quotes, FX, use this price (v5.34.0), connections (as qs, then admin)
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select pg_temp.err($q$select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0002","header":{},"lines":[{"line":1,"unit_price":"7"}]}')$q$, 'not on the send list', 'quote only from a send-list supplier');
select pg_temp.err($q$select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","header":{},"lines":[{"line":1,"unit_price":""}]}')$q$, 'at least one unit price', 'quote needs a price');
select pg_temp.err($q$select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","header":{"lead_days":"two"},"lines":[{"line":1,"unit_price":"7"}]}')$q$, 'must be a number', 'lead days numeric');
update public.rfq_recipients set status = 'Replied', valid_quote = null where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0001';
select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","header":{"currency":"BND","lead_days":"2","validity":"2026-12-31","payment_terms":"COD","quote_ref":"Q-881","file_link":"https://example.com/q881","file_name":"q881.pdf"},"lines":[{"line":1,"unit_price":"7.20","unit":"bags"},{"line":2,"unit_price":"31"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{quote,rev}') = '1' and jsonb_array_length(:'r'::jsonb #> '{quote,lines}') = 2 and (:'r'::jsonb #>> '{quote,ref}') = 'RFQ-2611-003/SUP-0001/1', 'quote saved, rev 1, 2 lines');
select pg_temp.ok((:'r'::jsonb #>> '{quote,file_name}') = 'q881.pdf', 'v5.34.0: the quotation file name is kept');
select pg_temp.ok((select status || ' ' || valid_quote from public.rfq_recipients where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0001') = 'Quoted true', 'quote -> recipient Quoted + valid');
select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","header":{"currency":"BND"},"lines":[{"line":1,"unit_price":"7.00"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{quote,rev}') = '1' and jsonb_array_length(:'r'::jsonb #> '{quote,lines}') = 1, 'saving again updates the current revision');
select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","new_rev":true,"header":{"currency":"USD","freight":"50"},"lines":[{"line":1,"unit_price":"5.5"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{quote,rev}') = '2' and (select count(*) from public.quotes where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0001' and current) = 1, 'revised quote = rev 2, only one current');
select pg_temp.ok(jsonb_array_length(public.crm_rfq('{"rfq_no":"RFQ-2611-003"}') -> 'quotes') = 2 and (public.crm_rfq('{"rfq_no":"RFQ-2611-003"}') #>> '{fx,USD,rate}') = '1.2813', 'crm_rfq returns quotes + FX');
select pg_temp.ok((select (x ->> 'quotes_n')::int from jsonb_array_elements(public.crm_rfqs() -> 'rfqs') x where x ->> 'rfq_no' = 'RFQ-2611-003') = 1, 'register counts current quotes');
select pg_temp.err($q$select public.crm_setfx('{"rates":{"SGD":{"rate":"1"}}}')$q$, 'always 1:1', 'S$ fixed 1:1');
select pg_temp.err($q$select public.crm_setfx('{"rates":{"USD":{"rate":"-1"}}}')$q$, 'positive', 'FX positive');
select public.crm_setfx('{"rates":{"USD":{"rate":"1.29","date":"2026-11-09","source":"bank"},"CNY":{"rate":"0.189"},"EUR":{"rate":""}}}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{fx,USD,rate}') = '1.29' and not (:'r'::jsonb -> 'fx') ? 'EUR', 'FX saved (blank rates dropped)');
-- v5.34.0: Use this price replaces recommendation, approval and award
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0003"}')$q$, 'has no quote', 'use this price needs a quote');
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0001"}')$q$, '1 valid quote\(s\): write a note', 'one quote is enough for a tender, with a note');
update public.rfqs set need3 = true where rfq_no = 'RFQ-2611-003';
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0001"}')$q$, 'Non-SOR item needs 3', 'OCCM Non-SOR: told that 3 are needed');
update public.rfqs set need3 = false where rfq_no = 'RFQ-2611-003';
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"award","supplier_id":"SUP-0001"}')$q$, 'Unknown action', 'no award any more');
select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0001","note":"only stockist in Brunei","total_bnd":"710.25"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,status}') = 'Priced' and (:'r'::jsonb #>> '{rfq,pick_supplier}') = 'SUP-0001' and (:'r'::jsonb #>> '{rfq,pick_date}') is not null and (:'r'::jsonb #>> '{rfq,pick_by}') is not null
  and (:'r'::jsonb #>> '{rfq,valid_n}') = '1' and (:'r'::jsonb #>> '{rfq,fx_snapshot,USD,rate}') = '1.29', 'price in use: who, when, how many quotes, exchange rates kept');
select pg_temp.ok((public.crm_supstats('SUP-0001') ->> 'picked') = '1', 'supplier card: times its price was used');
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0001","note":"again"}')$q$, 'reopen it first', 'one price at a time');
select pg_temp.err($q$select public.crm_rfqstatus('{"rfq_no":"RFQ-2611-003","status":"Short"}')$q$, 'reopen it first', 'status by hand does not undo a price');
select pg_temp.err($q$select public.crm_rfqstatus('{"rfq_no":"RFQ-2611-003","status":"Awarded"}')$q$, 'must be Short', 'no Awarded status');
select pg_temp.err($q$select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0001","header":{},"lines":[{"line":1,"unit_price":"7"}]}')$q$, 'priced', 'a priced RFQ locks its quotes');
select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"reopen","note":"new quote came"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,status}') <> 'Priced' and (:'r'::jsonb #>> '{rfq,pick_supplier}') is null and (:'r'::jsonb #>> '{rfq,pick_total_bnd}') is null, 'reopen takes the price back');
select public.crm_deletequote(jsonb_build_object('id', (select id from public.quotes where rfq_no = 'RFQ-2611-003' and rev = 2))) as r \gset
select pg_temp.ok((select rev from public.quotes where rfq_no = 'RFQ-2611-003' and current) = 1, 'deleting rev 2 makes rev 1 current again');
select public.crm_queueadd('{"source_file":"AI answer","rows":[{"i":"7","data":{"company_name":"Zeta Co","country":"Brunei"},"keys":["name:zeta|BN"]}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{ids,0,i}') = '7' and (:'r'::jsonb #>> '{ids,0,id}') is not null, 'queueadd returns the new ids');
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', false);
select pg_temp.err($q$select public.crm_setsettings('{"key":"connections","value":{"drive_url":"https://example.com/x"}}')$q$, 'must look like', 'Drive link checked');
select public.crm_setsettings('{"key":"connections","value":{"drive_url":"https://script.google.com/macros/s/AKfycbx-Ab_12/exec"}}') as r \gset
select pg_temp.ok((public.crm_settings() #>> '{connections,drive_url}') = 'https://script.google.com/macros/s/AKfycbx-Ab_12/exec', 'Drive link stored in the database');

-- v3.2.0: tender status Pending, closing list, scoring settings, quote link, rate proposals into ASOR, must-pass,
-- price history, settings (admin is signed in here)
select pg_temp.ok((select sort from public.lists where list = 'status' and value = 'Pending') = 3 and (select sort from public.lists where list = 'status' and value = 'Submitted') = 4, 'status Pending between Pricing and Submitted');
insert into public.tenders (arza_no, title, status, closing_date) select 'T' || (900 + g), 'Tender ' || g, case when g = 2 then 'Won' when g = 3 then 'Pending' else 'Pricing' end,
  ((now() at time zone 'Asia/Brunei')::date + (case when g <= 3 then g * 5 else 25 + g * 5 end)) + time '10:00' from generate_series(1, 8) g;
select public.crm_dashboard() as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'closing') = 5 and (:'r'::jsonb #>> '{closing,0,arza_no}') = 'T901', 'closing list: at least the 5 nearest (Won left out)');
select pg_temp.ok((select count(*) from jsonb_array_elements(:'r'::jsonb -> 'closing') x where (x ->> 'later')::boolean) = 3, 'closing list flags tenders after 30 days');
select pg_temp.ok((:'r'::jsonb #>> '{kpi,pending}') = '1' and (:'r'::jsonb #>> '{kpi,open}')::int >= 7, 'Pending counts as open');
select pg_temp.err($q$select public.crm_setjson('{"key":"scoring","value":{"price":"x","lead":20,"payment":10,"reliability":10}}')$q$, 'must be a number', 'scoring weights checked');
select public.crm_setjson('{"key":"scoring","value":{"price":60,"lead":20,"payment":10,"reliability":10,"must_in_time":true}}') as r \gset
select pg_temp.ok((public.crm_settings() #>> '{scoring,must_in_time}') = 'true' and (public.crm_settings() #>> '{scoring,must_complete}') = 'true', 'scoring saved with must-pass defaults');
select pg_temp.err($q$select public.crm_setjson('{"key":"prompts","value":{"ZZ":"x"}}')$q$, 'Unknown category', 'prompts per known category');
select public.crm_setjson('{"key":"prompts","value":{"HV":"Find aircon suppliers in {zones} for {items}"}}') as r \gset
select pg_temp.ok((public.crm_settings() #>> '{prompts,HV}') like 'Find aircon%', 'discovery prompt saved');
select public.crm_setjson('{"key":"kpi_baseline","value":{"minutes_per_rfq":"70","reply_rate":"0.3","note":"manual log"}}') as r \gset
select pg_temp.ok((public.crm_settings() #>> '{kpi_baseline,minutes_per_rfq}') = '70', 'KPI baseline saved');
select pg_temp.err($q$select public.crm_setjson('{"key":"mailbox","value":{"enabled":true}}')$q$, 'Unknown setting', 'v5.33.0: no mailbox setting any more');
select public.crm_setjson('{"key":"rfq_opts","value":{"quote_link":true,"expiry_days":"9"}}') as r \gset
select pg_temp.ok((public.crm_settings() -> 'rfq_opts') = '{"expiry_days":9}'::jsonb, 'RFQ options: expiry days only');
-- v5.33.0: quote link, marketplace posts and mailbox are gone from the database
select pg_temp.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('crm_qtoken', 'crm_qform', 'crm_qsubmit', 'crm_savepost', 'crm_deletepost', 'crm_postj',
  'crm_mailqueue', 'crm_mailcancel', 'crm_mjob_pending', 'crm_mjob_done', 'crm_outj', 'crm_inj')) and to_regclass('public.rfq_postings') is null and to_regclass('public.mail_outbox') is null and to_regclass('public.mail_inbox') is null
  and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rfq_recipients' and column_name = 'token'), 'removed functions, tables and the link key are gone');
select set_config('request.uid', '', false);
select pg_temp.err($q$select public.crm_rfq('{"rfq_no":"RFQ-2611-003"}')$q$, 'Not signed in', 'no sign-in: RFQ page refused');
select pg_temp.err($q$select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","header":{},"lines":[{"line":1,"unit_price":"7"}]}')$q$, 'Not signed in', 'no sign-in: normal quote entry refused');
set role anon;
select pg_temp.err($q$select public.crm_rfqs()$q$, 'permission denied', 'anon may not call anything');
reset role;
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select public.crm_savequote('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","header":{"currency":"BND","lead_days":"3","valid":true},"lines":[{"line":1,"unit_price":"8.10"},{"line":2,"unit_price":"31"}]}') as r \gset
select pg_temp.ok((select status from public.rfq_recipients where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0003') = 'Quoted', 'a second supplier quoted');
-- must-pass, use this price with rate proposals into ASOR (v5.34.0)
select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"must_pass","must_pass":{"complete":true,"spec":true,"valid":false,"in_time":true,"bogus":true}}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,must_pass,valid}') = 'false' and not (:'r'::jsonb #> '{rfq,must_pass}') ? 'bogus', 'must-pass checks per RFQ');
insert into pricing.resources (code, grp, name, unit, price, conf, price_date, source) values ('ZR1', 'Test', 'Cement 50 kg bag', 'bag', 7.50, 'C', '2026-01-05', 'old price'), ('ZR2', 'Test', 'Binding wire', 'kg', 30, 'C', '2026-01-05', 'old price');
insert into pricing.suppliers (id, name, sort) values ('ZS-1', (select upper(name) || '.' from public.suppliers where supplier_id = 'SUP-0003'), 1);
update public.rfq_items set unit = 'bags', res_code = 'ZR1' where rfq_no = 'RFQ-2611-003' and line = 1;
update public.rfq_items set unit = 'roll', res_code = 'ZR2' where rfq_no = 'RFQ-2611-003' and line = 2;
select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"use","supplier_id":"SUP-0003","note":"best lead time","total_bnd":"1402.00","saving_bnd":"120.5","scores":[{"supplier_id":"SUP-0003","score":88}],
  "proposals":[{"line":1,"res_code":"zr1","new_price":"8.104","quotes":[{"supplier_id":"SUP-0001","landed":"7.6"},{"supplier_id":"SUP-0003","landed":"8.104"}]},{"line":2,"res_code":"NOCODE","new_price":"1"},{"line":2,"res_code":"ZR2","new_price":"31"}]}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,pick_total_bnd}') = '1402.00' and (:'r'::jsonb #>> '{rfq,scores,0,score}') = '88', 'the price keeps total, saving and scores');
select pg_temp.ok((select count(*) from public.rate_proposals where rfq_no = 'RFQ-2611-003') = 2 and (select new_price = 8.10 and ml_price = 7.50 and ml_unit = 'bag' from public.rate_proposals where rfq_no = 'RFQ-2611-003' and line = 1), 'rate proposals: ASOR price and unit from ASOR, unknown code skipped');
select id as pid from public.rate_proposals where rfq_no = 'RFQ-2611-003' and line = 1 \gset
select id as pid2 from public.rate_proposals where rfq_no = 'RFQ-2611-003' and line = 2 \gset
select pg_temp.err(format('select public.crm_ratedecide(%L)', jsonb_build_object('id', :pid2, 'decision', 'Accepted')), 'per roll, ZR2 is per kg', 'a price per roll never becomes a price per kg');
select public.crm_ratedecide(jsonb_build_object('id', :pid, 'decision', 'Accepted')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{proposal,status}') = 'Accepted' and (:'r'::jsonb #>> '{proposal,decided_by}') = 'Qs Person', 'rate proposal accepted');
select pg_temp.ok((select price = 8.10 and conf = 'B' and source ~ 'RFQ-2611-003' from pricing.resources where code = 'ZR1'), 'Accept writes the price to ASOR, Conf. B with 2 suppliers');
select pg_temp.ok((select count(*) = 2 and count(*) filter (where status = 'Adopted' and price = 8.10 and supplier_id = 'ZS-1') = 1 and count(*) filter (where price = 7.6 and price_quoted = 7 and data ->> 'Price basis' ~ 'Landed') = 1 from pricing.quotes where data ->> 'RFQ' = 'RFQ-2611-003'),
  'both quotes of the line are in ASOR; the supplier is matched by name, a new one is added');
select pg_temp.ok((select old_price = 7.50 and new_price = 8.10 from pricing.log where code = 'ZR1' order by id desc limit 1), 'the change is in the ASOR price log');
select pg_temp.err(format('select public.crm_ratedecide(%L)', jsonb_build_object('id', :pid, 'decision', 'Accepted')), 'already accepted', 'accepted once');
select public.crm_ratedecide(jsonb_build_object('id', :pid, 'decision', 'Proposed')) as r \gset
select pg_temp.ok((select price = 7.50 and conf = 'C' and price_date = '2026-01-05' and source = 'old price' from pricing.resources where code = 'ZR1') and not exists (select 1 from pricing.quotes where data ->> 'RFQ' = 'RFQ-2611-003' and status = 'Adopted'), 'Undo puts the old ASOR price back');
select public.crm_ratedecide(jsonb_build_object('id', :pid, 'decision', 'Accepted')) as r \gset
select pg_temp.ok((select count(*) from pricing.quotes where data ->> 'RFQ' = 'RFQ-2611-003') = 2, 'a second Accept updates the same two quotes');
update pricing.resources set price = 9 where code = 'ZR1';
select pg_temp.err(format('select public.crm_ratedecide(%L)', jsonb_build_object('id', :pid, 'decision', 'Proposed')), 'was changed after', 'Undo never overwrites a newer ASOR price');
select pg_temp.ok(jsonb_array_length(public.crm_rateprops('{"status":"Accepted"}') -> 'proposals') = 1, 'rate proposals listed by status');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_prcodes()) x where x ->> 'code' = 'ZR1' and (x ->> 'price')::numeric = 9 and x ->> 'unit' = 'bag'), 'ASOR codes for the RFQ pages');
-- an EXW quote with no freight typed is never a price
update public.quotes set incoterm = 'EXW' where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0003';
update public.rate_proposals set status = 'Proposed', prev = null where id = :pid;
select pg_temp.err(format('select public.crm_ratedecide(%L)', jsonb_build_object('id', :pid, 'decision', 'Accepted')), 'price is EXW, not landed', 'EXW without freight cannot be accepted');
update public.quotes set incoterm = null where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0003';
update public.rate_proposals set status = 'Accepted' where id = :pid;
-- tender won: its quotes to renew
update public.tenders set status = 'Won' where arza_no = 'T902';
select pg_temp.ok((select x -> 'renew' from jsonb_array_elements(public.crm_rfqs() -> 'rfqs') x where x ->> 'rfq_no' = 'RFQ-2611-003') = 'null'::jsonb, 'no tender won: nothing to renew');
update public.rfqs set arza_no = 'T902' where rfq_no = 'RFQ-2611-003';
select pg_temp.ok((select jsonb_array_length(x -> 'renew') = 1 and x #>> '{renew,0,supplier_id}' = 'SUP-0003' and x #>> '{renew,0,no_validity}' = 'true' from jsonb_array_elements(public.crm_rfqs() -> 'rfqs') x where x ->> 'rfq_no' = 'RFQ-2611-003'), 'won tender: the chosen quote is listed to renew');
select public.crm_rfqclick('{"rfq_no":"RFQ-2611-003","supplier_id":"SUP-0003","action":"renew"}') as r \gset
select pg_temp.ok((select x #>> '{renew,0,asked}' from jsonb_array_elements(public.crm_rfqs() -> 'rfqs') x where x ->> 'rfq_no' = 'RFQ-2611-003') is not null, 'asked to renew: date kept');
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"renew","supplier_id":"SUP-0003","validity":"2020-01-01"}')$q$, 'in the past', 'renewed date must be ahead');
select public.crm_rfqdecide(jsonb_build_object('rfq_no', 'RFQ-2611-003', 'action', 'renew', 'supplier_id', 'SUP-0003', 'validity', (public.crm_today() + 60)::text, 'note', 'by email')) as r \gset
select pg_temp.ok((select validity = public.crm_today() + 60 and notes ~ 'price confirmed' from public.quotes where rfq_no = 'RFQ-2611-003' and supplier_id = 'SUP-0003' and current)
  and (select valid_until = public.crm_today() + 60 from pricing.quotes where data ->> 'RFQ supplier' = 'SUP-0003'), 'renewed: new date on the RFQ quote and in ASOR, price stays');
update public.rfqs set arza_no = null where rfq_no = 'RFQ-2611-003';
select pg_temp.ok((public.crm_supstats('SUP-0003') ->> 'picked') = '1' and not (public.crm_supstats('SUP-0003') ? 'quality'), 'scorecard: price used, no delivery rating');
select pg_temp.ok(jsonb_array_length(public.crm_quoteprices('{"q":"cement"}') -> 'rows') >= 2 and (public.crm_quoteprices('{"q":"cement opc"}') #>> '{rows,0,picked}') is not null, 'price history by words');
delete from pricing.quotes where data ->> 'RFQ' = 'RFQ-2611-003'; delete from pricing.suppliers where id = 'ZS-1' or name in (select name from public.suppliers); delete from pricing.log where code in ('ZR1', 'ZR2'); delete from pricing.resources where code in ('ZR1', 'ZR2');
select pg_temp.ok(jsonb_array_length(public.crm_quoteprices('{"q":"cement -none zzz"}') -> 'rows') = 0, 'price history: all words must match');
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', false);

-- v3.2.1: hardening
-- v5.31.1: one exception, crm_fmlinev (the rule of a claim line): with a setting Postgres cannot fold it into the queries, and four years of claims took 13 to 23 seconds.
-- It is safe without one only while it runs with the caller's rights and nobody can call it through the API
select pg_temp.ok((select array_agg(p.proname::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'crm\_%'
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')) = '{crm_fmlinev}', 'every crm_* function has a fixed search_path, but crm_fmlinev');
select pg_temp.ok((select not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute') and p.prosrc !~* '\m(from|join)\M'
  from pg_proc p where p.proname = 'crm_fmlinev'), 'crm_fmlinev: caller rights, not callable through the API, reads no table');
insert into public.tenders (arza_no, title, status, closing_date) values ('T990', 'Old one', 'Pricing', now() - interval '3 days'), ('T991', 'No status', null, null);
select pg_temp.ok((public.crm_dashboard() #>> '{kpi,overdue}') = '1' and (public.crm_dashboard() #>> '{kpi,no_status}')::int >= 1, 'dashboard counts overdue open tenders and records with no status');
delete from public.tenders where arza_no in ('T990', 'T991');
select pg_temp.ok((select count(*) from pg_indexes where schemaname = 'public' and indexname in ('quotes_sup', 'rfq_items_cat', 'supplier_categories_code')) = 3, 'foreign-key indexes exist');

-- v3.2.2: profile picture
select pg_temp.err($q$select public.crm_setprofile('{"avatar":"javascript:alert(1)"}')$q$, 'JPG, PNG or WebP', 'profile picture must be an image data URL');
select pg_temp.err(format($q$select public.crm_setprofile('{"avatar":"data:image/png;base64,%s"}')$q$, repeat('A', 61000)), 'too large', 'profile picture size limit');
select pg_temp.ok((public.crm_setprofile('{"avatar":"data:image/jpeg;base64,AAAA"}') ->> 'avatar') = 'data:image/jpeg;base64,AAAA', 'profile picture saved');
select pg_temp.ok((public.crm_setprofile('{"phone":"123"}') ->> 'avatar') like 'data:image/jpeg%', 'other profile edits keep the picture');
select pg_temp.ok((public.crm_setprofile('{"avatar":""}') ->> 'avatar') = '', 'profile picture removed');

-- v3.3.0: QS Performance - value log, verification, perf data, savings at award, bell counts, start date
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Cost saving","description":"Cheaper rebar source"}')$q$, 'amount .* or the hours', 'value log needs an amount or hours');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Bonus","amount_bnd":"10","description":"xxxxxx"}')$q$, 'Pick a type', 'value log type checked');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2099-01-01","kind":"Cost saving","amount_bnd":"10","description":"xxxxxx"}')$q$, 'between 2020 and today', 'value log date not in the future');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Cost saving","amount_bnd":"10","description":"xxxxxx","evidence":"javascript:alert(1)"}')$q$, 'web link', 'evidence must be a web link');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Cost saving","amount_bnd":"1O","description":"xxxxxx"}')$q$, 'number in B', 'amount must be a number');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Cost saving","amount_bnd":"10","description":"xxxxxx","arza_no":"T999"}')$q$, 'T999 not found', 'tender must exist');
select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Value engineering accepted","arza_no":"t901","amount_bnd":"12,500.50","description":"Precast drain units instead of cast in situ, accepted by client"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{entry,arza_no}') = 'T901' and (:'r'::jsonb #>> '{entry,amount_bnd}') = '12500.50' and (:'r'::jsonb #>> '{entry,recorded_name}') = 'Qs Person' and not (:'r'::jsonb #>> '{entry,verified}')::boolean, 'value log entry saved (no evidence, not verified)');
select (:'r'::jsonb #>> '{entry,id}') as vid \gset
select public.crm_savevalue('{"entry_date":"2026-11-12","kind":"Time saved","hours":"6.5","project_ref":"MOE FM term contract","description":"Claim workbook automated","evidence":"https://drive.google.com/file/d/abc"}') as r \gset
select pg_temp.err(format($q$select public.crm_verifyvalue('{"id":%s}')$q$, :vid), 'someone other than', 'recorder cannot verify own entry');
select set_config('request.uid', '00000000-0000-0000-0000-000000000003', false);
select pg_temp.ok((public.crm_dashboard() #>> '{kpi,value_to_verify}') = '2' and (public.crm_dashboard() #>> '{kpi,value_no_evidence}') = '1', 'bell counts: 2 to verify, 1 without evidence');
select pg_temp.err($q$select public.crm_savevalue('{"entry_date":"2026-11-10","kind":"Cost saving","amount_bnd":"10","description":"xxxxxx"}')$q$, 'Read-only', 'viewer cannot add value-log entries');
select public.crm_verifyvalue(jsonb_build_object('id', :vid)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{entry,verified}')::boolean and (:'r'::jsonb #>> '{entry,verified_name}') = 'viewer@test', 'management (viewer) verifies an entry');
select pg_temp.ok(jsonb_array_length(public.crm_valuelog('{"from":"2026-11-11"}') -> 'entries') = 1 and jsonb_array_length(public.crm_valuelog() -> 'entries') = 2, 'value log read with a date filter');
select pg_temp.ok(jsonb_array_length(public.crm_perf() -> 'values') = 2 and (public.crm_perf() ->> 'start_date') = '2026-10-01' and jsonb_array_length(public.crm_perf() -> 'tenders') >= 8, 'perf data: values, start date, tenders');
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select public.crm_savevalue(jsonb_build_object('id', :vid, 'entry_date', '2026-11-10', 'kind', 'Value engineering accepted', 'arza_no', 'T901', 'amount_bnd', '12500.50',
  'description', 'Precast drain units instead of cast in situ, accepted by client (letter ref 12)')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{entry,verified}')::boolean, 'text-only edit keeps the verification');
select public.crm_savevalue(jsonb_build_object('id', :vid, 'entry_date', '2026-11-10', 'kind', 'Value engineering accepted', 'arza_no', 'T901', 'amount_bnd', '11000',
  'description', 'Precast drain units instead of cast in situ, accepted by client (letter ref 12)')) as r \gset
select pg_temp.ok(not (:'r'::jsonb #>> '{entry,verified}')::boolean and (:'r'::jsonb #>> '{entry,verified_name}') = '', 'changed amount needs verifying again');
select set_config('request.uid', '00000000-0000-0000-0000-000000000003', false);
select public.crm_verifyvalue(jsonb_build_object('id', :vid)) as r \gset
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
select pg_temp.err(format($q$select public.crm_deletevalue('{"id":%s}')$q$, :vid), 'only be removed by the admin', 'qs cannot delete a verified entry');
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', false);
select public.crm_deletevalue(jsonb_build_object('id', :vid)) as r \gset
select pg_temp.ok((select count(*) from public.value_log) = 1, 'admin deletes a verified entry');
-- start date setting
select pg_temp.err($q$select public.crm_setjson('{"key":"perf","value":{"start_date":"2026-13-40"}}')$q$, 'date|start date', 'bad start date refused');
select public.crm_setjson('{"key":"perf","value":{"start_date":"2026-09-28"}}') as r \gset
select pg_temp.ok((public.crm_settings() #>> '{perf,start_date}') = '2026-09-28', 'start date saved');
update public.rfqs set pick_total_bnd = null where rfq_no = 'RFQ-2611-003';
-- savings: priced RFQ without savings -> bell count, then the savings action
select pg_temp.ok((public.crm_dashboard() #>> '{kpi,rfq_no_savings}')::int >= 1, 'priced RFQ without savings counted');
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"savings","total_bnd":""}')$q$, 'No landed total', 'savings need figures');
select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-003","action":"savings","total_bnd":"1402.00","median_bnd":"1550.25","valid_n":"3","ml_budget_bnd":"1500","ml_quoted_bnd":"1380.5","ml_lines":"2"}') as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{rfq,median_bnd}') = '1550.25' and (:'r'::jsonb #>> '{rfq,valid_n}') = '3' and (:'r'::jsonb #>> '{rfq,ml_lines}') = '2', 'savings recorded on the RFQ');
select pg_temp.ok((select count(*) from public.rfqs where status = 'Priced' and pick_total_bnd is null) = (public.crm_dashboard() #>> '{kpi,rfq_no_savings}')::int, 'bell count follows');
select pg_temp.err($q$select public.crm_rfqdecide('{"rfq_no":"RFQ-2611-002","action":"savings","total_bnd":"1","median_bnd":"1"}')$q$, 'no price in use', 'savings only on priced RFQs');
-- tender record gaps for the bell
insert into public.tenders (arza_no, title, status, closing_date, our_sum) values ('T980', 'Late result', 'Submitted', now() - interval '45 days', 100), ('T981', 'Won no sum', 'Won', now() - interval '60 days', 200);
select pg_temp.ok((public.crm_dashboard() #>> '{kpi,awaiting_result}')::int >= 1 and (public.crm_dashboard() #>> '{kpi,won_no_contract}')::int >= 1, 'bell counts: result overdue, won without contract sum');
delete from public.tenders where arza_no in ('T980', 'T981');

-- v5.36.0: the send list follows the supplier card; what was sent keeps its address
select set_config('request.uid', '00000000-0000-0000-0000-000000000002', false);
begin;
select public.crm_saverfq('{"header":{"title":"Piles","rfq_date":"2026-12-27"},"items":[{"description":"RC pile"}]}') ->> 'rfq_no' as pno \gset
select public.crm_setrecipients(jsonb_build_object('rfq_no', :'pno', 'add', '[{"supplier_id":"SUP-0002"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,email}') = '' and (:'r'::jsonb #>> '{recipients,0,status}') = 'Not contacted', 'added without an email');
select public.crm_savesupplier('{"supplier_id":"SUP-0002","fields":{"name":"Beta HW Kiulap Branch","country":"BN","zone":1},"categories":[{"code":"HW"}],"contacts":[{"name":"Office","email":"office@betahw.com.bn","phone":"+6732000001"},{"name":"Sales","email":"First@betahw.com.bn","whatsapp":"+6738000001","preferred":"email"}]}') as r \gset
select public.crm_rfq(jsonb_build_object('rfq_no', :'pno')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,email}') = 'first@betahw.com.bn' and (:'r'::jsonb #>> '{recipients,0,phone}') = '+6732000001' and (:'r'::jsonb #>> '{recipients,0,whatsapp}') = '+6738000001', 'an email added to the card shows on the send list, preferred contact first');
select public.crm_rfqclick(jsonb_build_object('rfq_no', :'pno', 'supplier_id', 'SUP-0002', 'action', 'email', 'to', 'first@betahw.com.bn')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,status}') = 'Emailed' and (:'r'::jsonb #>> '{recipient,emailed_to}') = 'first@betahw.com.bn', 'the address used is kept');
select public.crm_savesupplier('{"supplier_id":"SUP-0002","fields":{"name":"Beta HW Kiulap Branch","country":"BN","zone":1},"categories":[{"code":"HW"}],"contacts":[{"name":"Sales","email":"second@betahw.com.bn"}]}') as r \gset
select public.crm_rfq(jsonb_build_object('rfq_no', :'pno')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,email}') = 'second@betahw.com.bn' and (:'r'::jsonb #>> '{recipients,0,emailed_to}') = 'first@betahw.com.bn' and (:'r'::jsonb #>> '{recipients,0,status}') = 'Emailed' and (:'r'::jsonb #>> '{clicks,0,to}') = 'first@betahw.com.bn', 'a new address keeps the status and the old address stays on record');
select pg_temp.ok((select x #>> '{recipients,0,email}' from jsonb_array_elements(public.crm_rfqs() -> 'rfqs') x where x ->> 'rfq_no' = :'pno') = 'second@betahw.com.bn', 'the RFQ list and the chase list use it too');
select public.crm_rfqclick(jsonb_build_object('rfq_no', :'pno', 'supplier_id', 'SUP-0002', 'action', 'email')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipient,emailed_to}') = 'second@betahw.com.bn' and (select count(*) from public.rfq_clicks where rfq_no = :'pno') = 2, 'sent again to the new address: both on record');
-- a copy typed on the send list stays when the card has none, and goes when the address is taken off the card
select public.crm_setrecipients(jsonb_build_object('rfq_no', :'pno', 'add', '[{"supplier_id":"SUP-0002","email":"second@betahw.com.bn"}]'::jsonb)) as r \gset
select public.crm_savesupplier('{"supplier_id":"SUP-0002","fields":{"name":"Beta HW Kiulap Branch","country":"BN","zone":1},"categories":[{"code":"HW"}],"contacts":[{"phone":"+6732000001"}]}') as r \gset
select public.crm_rfq(jsonb_build_object('rfq_no', :'pno')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,email}') = '' and (:'r'::jsonb #>> '{recipients,0,phone}') = '+6732000001', 'an address taken off the card is gone from the send list');
select public.crm_setrecipients(jsonb_build_object('rfq_no', :'pno', 'add', '[{"supplier_id":"SUP-0002","email":"typed@betahw.com.bn"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{recipients,0,email}') = 'typed@betahw.com.bn', 'an address only on the send list still works');
rollback;
-- v5.36.0: what suppliers quoted on RFQs before
select pg_temp.ok((public.crm_supquoted() #> '{rfq,SUP-0001}') @> '[{"t":"Cement OPC 50kg","r":"RFQ-2611-003"}]' and public.crm_supquoted()::text !~ 'price', 'items quoted on earlier RFQs, no prices');

-- grants and row-level security as the app's database role
set role authenticated;
select pg_temp.ok((select count(*) from public.suppliers) = 3, 'authenticated reads suppliers through RLS');
select pg_temp.ok((select count(*) from public.rfqs) = 3, 'authenticated reads RFQs through RLS');
select pg_temp.ok((select count(*) from public.rate_proposals) = 2, 'authenticated reads the new tables');
select pg_temp.ok((select count(*) from public.value_log) = 1, 'authenticated reads the value log');
select pg_temp.ok(jsonb_array_length(public.crm_procdata() -> 'suppliers') = 3, 'authenticated may call crm_procdata');
select pg_temp.err($q$insert into public.suppliers (supplier_id, name, country) values ('SUP-9999', 'x', 'BN')$q$, 'permission denied', 'no direct writes');
select pg_temp.err($q$select public.crm_supwrite(null, '{}', '[]', '[]', '{}', null)$q$, 'permission denied', 'internal functions not callable');
reset role;
select set_config('request.uid', '', false);
set role authenticated;
select pg_temp.ok((select count(*) from public.suppliers) = 0, 'not signed in: RLS shows nothing');
reset role;
\echo 'test/db/t_proc.sql: all checks passed'
