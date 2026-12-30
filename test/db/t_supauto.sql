-- v5.52.0 suppliers verified from ASOR quotes and orders, contacts that answer. Synthetic data only.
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
create or replace function pg_temp.sup(n text, o jsonb default '{}') returns text language sql as $$ select public.crm_savesupplier(jsonb_build_object('fields', jsonb_build_object('name', n, 'country', 'BN', 'zone', 1) || o, 'categories', '[{"code":"CS"}]'::jsonb, 'contacts', '[{"name":"Ali","email":"ali@sample.test","phone":"+6732000001"},{"name":"Siti","email":"siti@sample.test"}]'::jsonb, 'force', true)) #>> '{supplier,supplier_id}' $$;
create or replace function pg_temp.vf(i text) returns text language sql as $$ select verification || '|' || coalesce(verification_note, '') from public.suppliers where supplier_id = i $$;
create or replace function pg_temp.q(i text, n text) returns void language sql as $$ insert into pricing.quotes (id, supplier, item, unit, price, quote_date, status) values (i, n, 'sample', 'No', 5, '2026-11-12', 'Logged') $$;
select pg_temp.as_user(2);
select pg_temp.ok(public.crm_supkey('Zz Sample Trading Sdn. Bhd.') = public.crm_supkey('ZZ-SAMPLE TRADING') and public.crm_supkey('Zz Sample Trading') <> public.crm_supkey('Zz Sample Supplies'), 'names compare without Sdn Bhd and signs');
select pg_temp.sup('Zz Sample Trading Sdn Bhd') as a, pg_temp.sup('Zz Other House', '{"aliases":"ZOH; Zz Old Name"}') as b, pg_temp.sup('Zz Twin') as t1, pg_temp.sup('Zz Twin Co') as t2, pg_temp.sup('Zz Mine') as m \gset
select pg_temp.ok(pg_temp.vf(:'a') = 'Unverified|', 'new: unverified');
select pg_temp.q('ZQ1', 'ZZ SAMPLE TRADING'), pg_temp.q('ZQ2', 'Zz Old Name'), pg_temp.q('ZQ3', 'Zz Twin');
select pg_temp.ok(pg_temp.vf(:'a') = 'Verified|1 quote in ASOR, the last of 12 Nov 2026 (automatic)', 'an ASOR quote verifies the supplier, with the reason');
select pg_temp.ok(pg_temp.vf(:'b') like 'Verified|1 quote%', 'found by an alias'); select pg_temp.ok(pg_temp.vf(:'t1') = 'Unverified|' and pg_temp.vf(:'t2') = 'Unverified|', 'two suppliers of one name: left to a person');
select public.crm_setsupplierstate(jsonb_build_object('supplier_id', :'m', 'verification', 'Checked')) \gset x_
select pg_temp.q('ZQ4', 'Zz Mine'); select public.crm_supauto() \gset x_
select pg_temp.ok(pg_temp.vf(:'m') = 'Checked|', 'what a person set stays');
select pg_temp.q('ZQ5', 'Zz Later Sdn Bhd'); select pg_temp.sup('Zz Later') as l \gset
select pg_temp.ok(pg_temp.vf(:'l') like 'Verified|1 quote%', 'a supplier added after its quote'); select pg_temp.ok(public.crm_supauto() = 0, 'a second run changes nothing');
select pg_temp.sup('Zz Order House') as o \gset
insert into public.purchase_orders (po_no, store, seq, supplier_name) values ('P04-PO-901', 'P04', 901, 'Zz Order House Sdn Bhd');
select pg_temp.ok(pg_temp.vf(:'o') = 'Unverified|', 'a draft order says nothing'); update public.purchase_orders set status = 'Issued', po_date = '2026-12-01' where po_no = 'P04-PO-901';
select pg_temp.ok(pg_temp.vf(:'o') = 'Verified|order P04-PO-901 of 01 Dec 2026 (automatic)', 'an issued order verifies');
-- the contact
select pg_temp.ok((select count(*) = 0 from public.supplier_contacts where supplier_id = :'a' and ok_at is not null), 'a verified company does not mean that the contact answers');
select id as c1 from public.supplier_contacts where supplier_id = :'t1' and name = 'Ali' \gset
select pg_temp.err(format('select public.crm_supcontact(%L)', jsonb_build_object('supplier_id', :'t1', 'contact_id', :c1)), 'Say how it answered', 'without a note');
select pg_temp.err(format('select public.crm_supcontact(%L)', jsonb_build_object('supplier_id', :'a', 'contact_id', :c1, 'note', 'called today')), 'not on the card', 'a contact of another supplier');
select public.crm_supcontact(jsonb_build_object('supplier_id', :'t1', 'contact_id', :c1, 'note', 'called today, spoke to sales')) as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{supplier,verification}' = 'Verified' and :'r'::jsonb #>> '{supplier,contacts,0,ok_at}' is not null and :'r'::jsonb #>> '{supplier,contacts,1,ok_at}' is null, 'a call: this contact answers, the company is verified');
select public.crm_savesupplier(jsonb_build_object('supplier_id', :'t1', 'fields', '{"name":"Zz Twin","country":"BN","zone":1}'::jsonb, 'categories', '[{"code":"CS"}]'::jsonb, 'contacts', '[{"name":"Siti","email":"siti@sample.test"},{"name":"Ali Baru","email":"ALI@sample.test"}]'::jsonb)) \gset x_
select pg_temp.ok((select string_agg(name, ',') = 'Ali Baru' from public.supplier_contacts where supplier_id = :'t1' and ok_at is not null), 'the mark follows the email when the card is edited');
select id as c2 from public.supplier_contacts where supplier_id = :'t1' and name = 'Ali Baru' \gset
select public.crm_supcontact(jsonb_build_object('supplier_id', :'t1', 'contact_id', :c2, 'ok', false)) \gset x_
select pg_temp.ok((select count(*) = 0 from public.supplier_contacts where supplier_id = :'t1' and ok_at is not null), 'taken off again');
select rfq_no as rq from public.rfqs where status not in ('Priced', 'Cancelled') order by 1 limit 1 \gset
insert into public.rfq_recipients (rfq_no, supplier_id, email, status) values (:'rq', :'t2', 'siti@sample.test', 'Emailed');
select public.crm_setrecipient(jsonb_build_object('rfq_no', :'rq', 'supplier_id', :'t2', 'status', 'Replied')) \gset x_
select pg_temp.ok((select string_agg(name, ',') = 'Siti' and bool_and(ok_note like 'replied to %') from public.supplier_contacts where supplier_id = :'t2' and ok_at is not null), 'a reply to an RFQ marks the contact it went to');
select pg_temp.as_user(3); select pg_temp.err(format('select public.crm_supcontact(%L)', jsonb_build_object('supplier_id', :'t1', 'contact_id', :c2, 'note', 'called today')), 'Read-only', 'Management reads only');
rollback;
