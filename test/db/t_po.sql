-- v4.4.1 POs, deliveries & inventory: PO from an awarded RFQ (Procurement draft) and direct, approval above the limit, partial deliveries,
-- weighted-average stock cost, issue / transfer / adjust / undo, material needs, bell, RLS (no prices / costs for Project engineers).
-- Runs after t_qty.sql (project P04 "Sample RC drain": pm 4, site 5; RFQ-2611-003 awarded to SUP-0001 from t_proc.sql). Synthetic data only.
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
create or replace function pg_temp.bal(st text, k text) returns numeric language sql as $$ select coalesce(sum(qty), 0) from public.stock_moves where store = st and ikey = k $$;
select arza_no as pj from public.tenders where title = 'Sample RC drain' \gset
select id::text as act from public.prog_activities where arza_no = :'pj' and code = 'A2000' \gset

-- ---------- access ----------
select pg_temp.as_user(5);
select public.crm_mat(jsonb_build_object('store', :'pj')) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{can,write}')::boolean and not (:'r'::jsonb #>> '{can,po}')::boolean and not (:'r'::jsonb #>> '{can,money}')::boolean
  and jsonb_array_length(:'r'::jsonb -> 'suppliers') = 0, 'site: may receive and issue, no POs, no amounts, no supplier list');
select pg_temp.err(format('select public.crm_posave(%L)', jsonb_build_object('store', :'pj', 'supplier_name', 'X shop', 'lines', '[{"description":"Cement","unit":"bag","qty":"1","unit_price":"1"}]'::jsonb)), 'only QS, or the project manager', 'site cannot prepare a PO');
select pg_temp.err($q$select public.crm_mat('{"store":"MAIN"}')$q$, 'main store is open to', 'site cannot open the main store');
select pg_temp.as_user(6);
select pg_temp.err(format('select public.crm_mat(%L)', jsonb_build_object('store', :'pj')), 'No access', 'Procurement cannot open project stores');

-- ---------- PO from an awarded RFQ: Procurement drafts, cannot issue ----------
select public.crm_posave(jsonb_build_object('rfq_no', 'RFQ-2611-003', 'store', :'pj', 'required_date', pg_temp.d(5),
  'lines', '[{"code":"M93","description":"Sample steel section","unit":"kg","qty":"50","unit_price":"2"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'po_no') = :'pj' || '-PO-001' and (select po_ref from public.rfqs where rfq_no = 'RFQ-2611-003') = :'pj' || '-PO-001'
  and (select supplier_id from public.purchase_orders where po_no = :'pj' || '-PO-001') = 'SUP-0001', 'Procurement drafts P04-PO-001 from the award (supplier from the award, RFQ PO ref filled)');
select pg_temp.err(format('select public.crm_postatus(%L)', jsonb_build_object('po_no', :'pj' || '-PO-001', 'to', 'Issued')), 'No access|Read-only', 'Procurement cannot issue');
select pg_temp.err($q$select public.crm_posave('{"rfq_no":"RFQ-2611-002","store":"MAIN","lines":[{"description":"A","unit":"No","qty":"1","unit_price":"1"}]}')$q$, 'not awarded', 'only awarded RFQs');

-- ---------- direct POs by the project manager ----------
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_posave(%L)', jsonb_build_object('store', :'pj', 'lines', '[{"description":"Cement","unit":"bag","qty":"1","unit_price":"1"}]'::jsonb)), 'Pick the supplier', 'supplier required');
select pg_temp.err(format('select public.crm_posave(%L)', jsonb_build_object('store', :'pj', 'supplier_name', 'Sample Local Hardware', 'lines', '[{"description":"Cement","unit":"bag","qty":"0","unit_price":"1"}]'::jsonb)), 'more than 0', 'quantity > 0');
select pg_temp.err($q$select public.crm_posave('{"store":"MAIN","supplier_name":"Sample Local Hardware","lines":[{"description":"Cement","unit":"bag","qty":"1","unit_price":"1"}]}')$q$, 'only QS can buy for the main store', 'pm cannot buy for the main store');
select public.crm_posave(jsonb_build_object('store', :'pj', 'supplier_name', 'Sample Local Hardware', 'required_date', pg_temp.d(3), 'deliver_to', 'Site gate CH 0',
  'lines', '[{"code":"m01","description":"Sample cement 50 kg","unit":"bag","qty":"100","unit_price":"12.50"},{"description":"Sample river sand","unit":"m3","qty":"10","unit_price":"30"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'po_no') = :'pj' || '-PO-002' and (:'r'::jsonb ->> 'total')::numeric = 1550 and not (:'r'::jsonb ->> 'needs_approval')::boolean, 'pm drafts P04-PO-002, B$1,550 (100 x 12.50 + 10 x 30), under the limit');
select public.crm_postatus(jsonb_build_object('po_no', :'pj' || '-PO-002', 'to', 'Issued')) as r \gset
select pg_temp.ok((select status from public.purchase_orders where po_no = :'pj' || '-PO-002') = 'Issued', 'pm issues it without an approval document');
select pg_temp.err(format('select public.crm_posave(%L)', jsonb_build_object('po_no', :'pj' || '-PO-002', 'supplier_name', 'X', 'lines', '[{"description":"A","unit":"No","qty":"1","unit_price":"1"}]'::jsonb)), 'only a draft', 'issued PO cannot be edited');
select public.crm_posave(jsonb_build_object('store', :'pj', 'supplier_id', 'SUP-0003',
  'lines', '[{"code":"M01","description":"Cement OPC","unit":"bag","qty":"100","unit_price":"14"},{"code":"M02","description":"Sample rebar","unit":"kg","qty":"7000","unit_price":"1.10"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'total')::numeric = 9100 and (:'r'::jsonb ->> 'needs_approval')::boolean, 'P04-PO-003 B$9,100 needs approval');
select pg_temp.err(format('select public.crm_postatus(%L)', jsonb_build_object('po_no', :'pj' || '-PO-003', 'to', 'Issued')), 'above the approval limit', 'issue above the limit refused without approval');
select public.crm_postatus(jsonb_build_object('po_no', :'pj' || '-PO-003', 'to', 'Issued', 'approved_by', 'Sample GM', 'approval_doc', 'https://example.com/approval.pdf')) as r \gset
select pg_temp.ok((select status = 'Issued' and approved_by = 'Sample GM' from public.purchase_orders where po_no = :'pj' || '-PO-003'), 'issued with the approval document');

-- ---------- deliveries (engineer) ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_podeliver(%L)', jsonb_build_object('po_no', :'pj' || '-PO-001', 'date', pg_temp.d(0), 'lines', '[{"line":1,"qty":"5"}]'::jsonb)), 'issued POs', 'no delivery on a draft');
select pg_temp.err(format('select public.crm_podeliver(%L)', jsonb_build_object('po_no', :'pj' || '-PO-002', 'date', pg_temp.d(1), 'lines', '[{"line":1,"qty":"5"}]'::jsonb)), 'future', 'no future delivery');
select pg_temp.err(format('select public.crm_podeliver(%L)', jsonb_build_object('po_no', :'pj' || '-PO-002', 'date', pg_temp.d(0), 'lines', '[{"line":1,"qty":"101"}]'::jsonb)), 'exceed the 100', 'over-delivery refused');
select public.crm_podeliver(jsonb_build_object('po_no', :'pj' || '-PO-002', 'date', pg_temp.d(0), 'do_no', 'DO-111', 'lines', '[{"line":1,"qty":"60"},{"line":2,"qty":""}]'::jsonb)) as r \gset
select pg_temp.ok((select status from public.purchase_orders where po_no = :'pj' || '-PO-002') = 'Part delivered' and pg_temp.bal(:'pj', 'M01') = 60, 'site receives 60 bags: Part delivered, balance 60 (item key M01 from "m01")');
select pg_temp.ok(not (:'r'::jsonb -> 'stock' -> 0 ? 'avg_cost') and not (:'r'::jsonb -> 'pos' -> 0 ? 'total')
  and not exists (select 1 from jsonb_array_elements(:'r'::jsonb -> 'pos') o, jsonb_array_elements(o -> 'lines') l where l ? 'unit_price'), 'site sees no prices, totals or costs');
select public.crm_podeliver(jsonb_build_object('po_no', :'pj' || '-PO-002', 'date', pg_temp.d(0), 'do_no', 'DO-112', 'lines', '[{"line":1,"qty":"40"},{"line":2,"qty":"10"}]'::jsonb)) as r \gset
select pg_temp.ok((select status from public.purchase_orders where po_no = :'pj' || '-PO-002') = 'Delivered' and pg_temp.bal(:'pj', 'X:sample river sand|m3') = 10, 'second delivery: Delivered; sand keyed by description + unit');
select public.crm_podeliver(jsonb_build_object('po_no', :'pj' || '-PO-003', 'date', pg_temp.d(0), 'lines', '[{"line":1,"qty":"100"}]'::jsonb)) as r \gset
select pg_temp.ok(pg_temp.bal(:'pj', 'M01') = 200 and public.crm_stavg(:'pj', 'M01') = 13.25, 'two cement prices: 200 bags at the weighted average B$13.25 ((100 x 12.50 + 100 x 14) / 200)');

-- ---------- issue / transfer / adjust ----------
select pg_temp.err(format('select public.crm_stockmove(%L)', jsonb_build_object('store', :'pj', 'kind', 'issue', 'date', pg_temp.d(0), 'rows', '[{"ikey":"M01","qty":"201"}]'::jsonb)), 'only 200', 'cannot issue more than the balance');
select public.crm_stockmove(jsonb_build_object('store', :'pj', 'kind', 'issue', 'date', pg_temp.d(0), 'rows', jsonb_build_array(jsonb_build_object('ikey', 'M01', 'qty', '50', 'activity_id', :'act', 'bq_item', 'B2.2.A')))) as r \gset
select pg_temp.ok(pg_temp.bal(:'pj', 'M01') = 150 and (select c.unit_cost from public.stock_moves m join public.stock_costs c on c.move_id = m.id where m.kind = 'Issue' and m.store = :'pj') = 13.25,
  'site issues 50 bags to A2000 / B2.2.A at the average cost 13.25');
select pg_temp.err(format('select public.crm_stockmove(%L)', jsonb_build_object('store', :'pj', 'kind', 'transfer', 'to_store', 'MAIN', 'date', pg_temp.d(0), 'rows', '[{"ikey":"M01","qty":"20"}]'::jsonb)), 'main store', 'site cannot transfer into the main store');
select pg_temp.err(format('select public.crm_stockmove(%L)', jsonb_build_object('store', :'pj', 'kind', 'adjust', 'date', pg_temp.d(0), 'note', 'count', 'rows', '[{"ikey":"M01","qty":"-2"}]'::jsonb)), 'cannot do this', 'site cannot adjust');
select pg_temp.as_user(2);
select public.crm_stockmove(jsonb_build_object('store', :'pj', 'kind', 'transfer', 'to_store', 'MAIN', 'date', pg_temp.d(0), 'note', 'surplus', 'rows', '[{"ikey":"M01","qty":"20"}]'::jsonb)) as r \gset
select pg_temp.ok(pg_temp.bal(:'pj', 'M01') = 130 and pg_temp.bal('MAIN', 'M01') = 20 and public.crm_stavg('MAIN', 'M01') = 13.25, 'QS transfers 20 bags to the main store at 13.25');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_stockmove(%L)', jsonb_build_object('store', :'pj', 'kind', 'adjust', 'date', pg_temp.d(0), 'rows', '[{"ikey":"M01","qty":"-2"}]'::jsonb)), 'reason', 'adjustment needs a reason');
select public.crm_stockmove(jsonb_build_object('store', :'pj', 'kind', 'adjust', 'date', pg_temp.d(0), 'note', 'stock count: 2 bags hardened', 'rows', '[{"ikey":"M01","qty":"-2"}]'::jsonb)) as r \gset
select pg_temp.ok(pg_temp.bal(:'pj', 'M01') = 128, 'pm adjusts -2 after a stock count');
-- removing a delivery whose stock is used is refused; undoing the engineer's issue
select pg_temp.as_user(5);
select public.crm_stockmove(jsonb_build_object('store', :'pj', 'kind', 'issue', 'date', pg_temp.d(0), 'rows', '[{"ikey":"M01","qty":"120"}]'::jsonb)) as r \gset
select id::text as big from public.stock_moves where store = :'pj' and kind = 'Issue' and qty = -120 \gset
select id::text as del1 from public.deliveries where do_no = 'DO-111' \gset
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_podeldelete(%L)', jsonb_build_object('id', :'del1')), 'already been issued', 'delivery with used stock cannot be removed');
select pg_temp.as_user(5);
select public.crm_stockundo(jsonb_build_object('id', :'big')) as r \gset
select pg_temp.ok(pg_temp.bal(:'pj', 'M01') = 128, 'engineer undoes his own issue');
select id::text as tin from public.stock_moves where store = 'MAIN' and kind = 'Transfer in' \gset
select pg_temp.err(format('select public.crm_stockundo(%L)', jsonb_build_object('id', :'tin')), 'main store|Only the person', 'site cannot undo the QS transfer');
select pg_temp.err(format('select public.crm_stockundo(%L)', jsonb_build_object('id', (select id from public.stock_moves where kind = 'Receipt' limit 1))), 'remove the delivery', 'receipts are undone with their delivery');

-- ---------- needs, close short, reopen, delete draft ----------
select pg_temp.as_user(4);
select public.crm_mneeds(jsonb_build_object('store', :'pj', 'rows', '[{"code":"M01","description":"Cement","unit":"bag","qty":"300"},{"description":"Sample river sand","unit":"M3","qty":"12"}]'::jsonb)) as r \gset
select pg_temp.ok((select (n ->> 'ordered')::numeric = 200 and (n ->> 'delivered')::numeric = 200 and (n ->> 'issued')::numeric = 50 and (n ->> 'balance')::numeric = 128
  from jsonb_array_elements(:'r'::jsonb -> 'needs') n where n ->> 'ikey' = 'M01'), 'cement need 300: ordered 200, delivered 200, issued 50, on site 128');
select pg_temp.ok((select (n ->> 'delivered')::numeric from jsonb_array_elements(:'r'::jsonb -> 'needs') n where n ->> 'code' is null) = 10, 'sand need matched by description + unit (unit case ignored)');
select pg_temp.err(format('select public.crm_postatus(%L)', jsonb_build_object('po_no', :'pj' || '-PO-003', 'to', 'Closed')), 'Give the reason', 'close short needs a reason');
select public.crm_postatus(jsonb_build_object('po_no', :'pj' || '-PO-003', 'to', 'Closed', 'note', 'rebar bought elsewhere')) as r \gset
select pg_temp.ok((select status from public.purchase_orders where po_no = :'pj' || '-PO-003') = 'Closed', 'part-delivered PO closed short');
select public.crm_postatus(jsonb_build_object('po_no', :'pj' || '-PO-003', 'to', 'reopen')) as r \gset
select pg_temp.ok((select status from public.purchase_orders where po_no = :'pj' || '-PO-003') = 'Part delivered', 'reopened: back to Part delivered');
select pg_temp.err(format('select public.crm_postatus(%L)', jsonb_build_object('po_no', :'pj' || '-PO-002', 'to', 'Cancelled', 'note', 'x x x')), 'without deliveries', 'delivered PO cannot be cancelled');
select public.crm_podelete(jsonb_build_object('po_no', :'pj' || '-PO-001')) as r \gset
select pg_temp.ok(not exists (select 1 from public.purchase_orders where po_no = :'pj' || '-PO-001') and (select po_ref from public.rfqs where rfq_no = 'RFQ-2611-003') is null, 'draft deleted; RFQ PO ref cleared');

-- ---------- full delivery of an RFQ PO fills the RFQ delivery date ----------
select pg_temp.as_user(2);
select public.crm_posave(jsonb_build_object('rfq_no', 'RFQ-2611-003', 'store', :'pj', 'required_date', pg_temp.d(2), 'lines', '[{"description":"Sample item from RFQ","unit":"No","qty":"2","unit_price":"5"}]'::jsonb)) ->> 'po_no' as po4 \gset
select public.crm_postatus(jsonb_build_object('po_no', :'po4', 'to', 'Issued')) is not null as x \gset
select public.crm_podeliver(jsonb_build_object('po_no', :'po4', 'date', pg_temp.d(0), 'lines', '[{"line":1,"qty":"2"}]'::jsonb)) is not null as x \gset
select pg_temp.ok(:'po4' = :'pj' || '-PO-004' and (select delivered_on = public.crm_today() and delivery_on_time from public.rfqs where rfq_no = 'RFQ-2611-003'), 'numbers keep going (PO-004); RFQ delivery recorded on time');

-- ---------- bell, settings ----------
update public.purchase_orders set required_date = public.crm_today() - 3 where po_no = :'pj' || '-PO-003';
select pg_temp.as_user(5);
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_poalerts('{}') -> 'overdue') a where a ->> 'po_no' = :'pj' || '-PO-003' and (a ->> 'days')::int = 3), 'bell: engineer sees the overdue delivery');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_poalerts('{}') -> 'overdue') = 0, 'bell: Management gets none');
select pg_temp.err(format('select public.crm_podeliver(%L)', jsonb_build_object('po_no', :'pj' || '-PO-003', 'date', pg_temp.d(0), 'lines', '[{"line":2,"qty":"1"}]'::jsonb)), 'Read-only', 'Management cannot receive');
select pg_temp.ok((select (s ->> 'avg_cost')::numeric = 13.25 and (s ->> 'value')::numeric = 1696 from jsonb_array_elements(public.crm_mat(jsonb_build_object('store', :'pj')) -> 'stock') s where s ->> 'ikey' = 'M01'),
  'Management: stock value 128 x 13.25 = B$1,696');
select pg_temp.as_user(2);
select pg_temp.err($q$select public.crm_posettings('{"approval_limit":"8000"}')$q$, 'Only the admin', 'only the admin sets the limit');
select pg_temp.as_user(1);
select pg_temp.ok((public.crm_posettings('{"approval_limit":"8,000"}') ->> 'approval_limit')::numeric = 8000, 'admin sets the approval limit to 8 000');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.purchase_orders) >= 3 and (select count(*) from public.po_lines) = 0 and (select count(*) from public.stock_costs) = 0
  and (select count(*) from public.stock_moves where store = 'MAIN') = 0 and (select count(*) from public.stock_moves) > 0, 'RLS site: his POs and moves; no prices, no costs, no main store');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.po_lines) > 0 and (select count(*) from public.stock_costs) > 0 and (select count(*) from public.stock_moves where store = 'MAIN') = 1, 'RLS Management: prices, costs, main store');
reset role;
select pg_temp.as_user(6);
set role authenticated;
select pg_temp.ok((select count(*) from public.purchase_orders) = 0 and (select count(*) from public.stock_moves) = 0, 'RLS proc: nothing');
reset role;
select set_config('request.uid', '', false);
