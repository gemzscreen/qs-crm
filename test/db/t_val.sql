-- v4.5.0 Variations, interim valuations and collections: VO register (engineer draft from a "not in the BQ" measurement, PM prices and
-- submits, QS records the client's decision), cumulative valuations (% / qty done per BQ item, approved VOs, materials on site), retention
-- (% capped at the limit, half released at CPC, all at the end of the DLP), LADs / other deductions, previous certified, certificate,
-- payments, bell, RLS (no amounts for Project engineers). Runs after t_po.sql on project P04 "Sample RC drain" (pm 4, site 5; contract sum
-- B$100 000; 3-line contract BQ B$14 750 and the site measurement "Extra sump pit at CH 35" from t_qty.sql). Synthetic data only.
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
create or replace function pg_temp.val(n int) returns public.valuations language sql as
$$ select * from public.valuations where arza_no = current_setting('t.pj') and val_no = n $$;
select arza_no as pj from public.tenders where title = 'Sample RC drain' \gset
select set_config('t.pj', :'pj', false);
select id::text as mid from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and match_status = 'VO?' \gset
select pg_temp.as_user(2);
select public.crm_saveproject(jsonb_build_object('arza_no', :'pj', 'money', jsonb_build_object('retention_pct', '10', 'retention_limit_pct', '5'))) is not null as x \gset

-- ---------- variations ----------
select pg_temp.as_user(5);
select public.crm_vos(jsonb_build_object('arza_no', :'pj')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'loose') = 1 and (:'r'::jsonb #>> '{can,write}')::boolean and not (:'r'::jsonb #>> '{can,money}')::boolean
  and not (:'r'::jsonb -> 'items' -> 0 ? 'rate'), 'site: one "not in the BQ" measurement waiting for a VO; contract items without rates');
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'title', 'Sump', 'lines', '[{"description":"Sump pit","unit":"No","qty":2,"rate":850}]'::jsonb)),
  'cannot enter amounts', 'site cannot price a VO');
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'title', 'x')), 'title', 'title required');
select public.crm_vosave(jsonb_build_object('arza_no', :'pj', 'title', 'Extra sump pit at CH 35', 'source', 'Not in the BQ', 'asbuilt_id', :'mid', 'instr_ref', 'SI-03',
  'instr_date', pg_temp.d(-15), 'lines', '[{"description":"Sump pit 900 x 900, RC, complete","unit":"No","qty":2}]'::jsonb)) as r \gset
select (:'r'::jsonb ->> 'id') as vo1 \gset
select pg_temp.ok((select vo_no from public.variations where id = :'vo1'::bigint) = :'pj' || '-VO-001' and jsonb_array_length(:'r'::jsonb -> 'loose') = 0
  and not (:'r'::jsonb -> 'vos' -> 0 ? 'claimed') and (:'r'::jsonb -> 'vos' -> 0 -> 'measure' ->> 'qty')::numeric = 2, 'site raises <no>-VO-001 from the measurement; no amounts returned');
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'title', 'Second VO on the same pit', 'asbuilt_id', :'mid')), 'already has a variation', 'one VO per measurement');
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'Submitted')), 'cannot see or change amounts', 'site cannot submit');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'Submitted')), 'Price', 'unpriced VO cannot be submitted');
select public.crm_vosave(jsonb_build_object('arza_no', :'pj', 'id', :'vo1', 'title', 'Extra sump pit at CH 35', 'source', 'Not in the BQ', 'asbuilt_id', :'mid', 'instr_ref', 'SI-03',
  'lines', '[{"description":"Sump pit 900 x 900, RC, complete","unit":"No","qty":2,"basis":"Star rate","rate":"850"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb -> 'vos' -> 0 ->> 'claimed')::numeric = 1700, 'pm prices it: 2 No x 850 = B$1,700');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'id', :'vo1', 'title', 'Extra sump pit', 'lines', '[{"description":"Sump","qty":3}]'::jsonb)),
  'are priced', 'site cannot change priced lines');
select pg_temp.as_user(4);
select public.crm_vostatus(jsonb_build_object('id', :'vo1', 'to', 'Submitted', 'date', pg_temp.d(-12))) as r \gset
select pg_temp.ok((select status from public.variations where id = :'vo1'::bigint) = 'Submitted', 'pm submits VO-001');
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'id', :'vo1', 'title', 'Changed')), 'submitted', 'submitted VO is not edited');
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'Approved', 'client_ref', 'JKR/VO/1')), 'only QS and admin', 'pm cannot record the approval');
select public.crm_vosave(jsonb_build_object('arza_no', :'pj', 'title', 'Omit blinding at outlet', 'source', 'Client instruction', 'lump', '-200')) ->> 'id' as vo2 \gset
select public.crm_vostatus(jsonb_build_object('id', :'vo2', 'to', 'Submitted')) is not null as x \gset
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'Approved', 'value', '1600')), 'approval ref', 'approval needs the client ref');
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'Approved', 'client_ref', 'JKR/VO/1', 'date', pg_temp.d(-13))), 'before the submission', 'approval not before submission');
select public.crm_vostatus(jsonb_build_object('id', :'vo1', 'to', 'Approved', 'value', '1,600', 'client_ref', 'JKR/VO/1', 'date', pg_temp.d(-11))) as r \gset
select pg_temp.ok((select approved_value from public.vo_values where vo_id = :'vo1'::bigint) = 1600 and (select status from public.variations where id = :'vo1'::bigint) = 'Approved',
  'QS records the approval: B$1,600 (claimed 1,700)');
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo2', 'to', 'Rejected')), 'reason', 'rejection needs a reason');
select public.crm_vostatus(jsonb_build_object('id', :'vo2', 'to', 'Rejected', 'note', 'Client keeps the blinding')) is not null as x \gset
select pg_temp.err(format('select public.crm_vodelete(%L)', jsonb_build_object('id', :'vo1')), 'Only a draft', 'approved VO cannot be deleted');
select pg_temp.as_user(3);
select pg_temp.ok((public.crm_vos(jsonb_build_object('arza_no', :'pj')) -> 'vos' -> 0 ->> 'approved_value')::numeric = 1600, 'Management sees the VO amounts');
select pg_temp.err(format('select public.crm_vosave(%L)', jsonb_build_object('arza_no', :'pj', 'title', 'Something')), 'Read-only', 'Management cannot raise VOs');

-- ---------- valuations: access ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_val(%L)', jsonb_build_object('arza_no', :'pj')), 'cannot see or change amounts', 'site has no valuations');
select pg_temp.as_user(4);
select pg_temp.ok(not (public.crm_val(jsonb_build_object('arza_no', :'pj')) #>> '{can,claim}')::boolean, 'pm reads valuations, cannot prepare them');
select pg_temp.as_user(3);
select pg_temp.ok(not (public.crm_val(jsonb_build_object('arza_no', :'pj')) #>> '{can,claim}')::boolean, 'Management reads valuations (not on the team), cannot prepare them');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'create')), 'only QS and admin', 'pm cannot start a valuation');

-- ---------- valuation 1 ----------
select pg_temp.as_user(2);
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'create', 'period_to', pg_temp.d(-10))) as r \gset
select (:'r'::jsonb ->> 'sel') as v1 \gset
select pg_temp.ok((pg_temp.val(1)).ref = :'pj' || '-V01' and (pg_temp.val(1)).status = 'Draft' and jsonb_array_length(:'r'::jsonb -> 'items') = 3
  and (:'r'::jsonb -> 'site' ->> 'B2.1.A')::numeric = 72, 'QS starts <no>-V01; contract BQ and the site measurements for suggestions');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'create')), 'still a draft', 'one draft at a time');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v1', 'lines', '[{"kind":"BQ","item_id":"B2.1.B","done_qty":60}]'::jsonb)),
  'more than the contract quantity', 'qty done above the contract qty refused');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v1', 'lines', '[{"kind":"BQ","item_id":"B2.2.A","pct":120}]'::jsonb)),
  '0 to 100', 'pct above 100 refused');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v1', 'lines', jsonb_build_array(jsonb_build_object('kind', 'VO', 'vo_id', :'vo2', 'pct', 100)))),
  'not approved', 'rejected VO is not valued');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v1', 'lines', jsonb_build_array(
  jsonb_build_object('kind', 'BQ', 'item_id', 'B2.1.A', 'done_qty', '50'), jsonb_build_object('kind', 'BQ', 'item_id', 'B2.2.A', 'pct', '25'),
  jsonb_build_object('kind', 'VO', 'vo_id', :'vo1', 'pct', '50'), jsonb_build_object('kind', 'MOS', 'description', 'Rebar Y12 on site', 'unit', 'kg', 'qty', 800, 'value', '1200')))) as r \gset
select pg_temp.ok((pg_temp.val(1)).work = 4000 and (pg_temp.val(1)).vos = 800 and (pg_temp.val(1)).mos = 1200 and (pg_temp.val(1)).gross = 6000
  and (pg_temp.val(1)).retention = 600 and (pg_temp.val(1)).net = 5400 and (pg_temp.val(1)).previous = 0 and (pg_temp.val(1)).amount = 5400,
  'V01: 50/100 x 2000 + 25% x 12000 + 50% x VO 1600 + MOS 1200 = 6000; retention 10% = 600; this valuation 5400');
select pg_temp.ok((select pct from public.valuation_lines where valuation_id = :'v1'::bigint and item_id = 'B2.1.A') = 50, 'qty done -> 50%');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'submit', 'id', :'v1', 'date', pg_temp.d(1))), 'future', 'no future submission');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'submit', 'id', :'v1', 'date', pg_temp.d(-8))) is not null as x \gset
select pg_temp.ok((pg_temp.val(1)).status = 'Submitted' and (pg_temp.val(1)).submitted_on = crm_today() - 8, 'V01 submitted');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v1', 'lines', '[{"kind":"BQ","item_id":"B2.1.B","pct":10}]'::jsonb)),
  'frozen', 'submitted valuation is frozen');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'reopen')), 'only QS', 'pm cannot reopen a VO');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_vostatus(%L)', jsonb_build_object('id', :'vo1', 'to', 'reopen')), 'valued on valuation 1', 'VO valued on a submitted valuation stays approved');

-- ---------- valuation 2: carried forward, previous, certificate, payments ----------
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'create', 'period_to', pg_temp.d(-10))), 'after the last one', 'V02 dated after V01');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'create', 'period_to', pg_temp.d(-1))) ->> 'sel' as v2 \gset
select pg_temp.ok((pg_temp.val(2)).gross = 6000 and (pg_temp.val(2)).previous = 5400 and (pg_temp.val(2)).amount = 0
  and (select count(*) from public.valuation_lines where valuation_id = :'v2'::bigint) = 4, 'V02 carries V01''s lines forward; previous = V01 claimed 5400 (not certified yet)');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'certify', 'id', :'v1', 'amount', '5300')), 'certificate no', 'certificate no. required');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'certify', 'id', :'v1', 'cert_no', 'IPC 1', 'cert_date', pg_temp.d(-5), 'amount', '5,300')) is not null as x \gset
select pg_temp.ok((pg_temp.val(1)).status = 'Certified' and (pg_temp.val(1)).certified = 5300 and (pg_temp.val(2)).previous = 5300 and (pg_temp.val(2)).amount = 100,
  'V01 certified B$5,300 (client cut 100); V02 previous follows the certificate');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'pay', 'id', :'v1', 'amount', '6000')), 'more than the outstanding', 'payment above the certificate refused');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'pay', 'id', :'v1', 'amount', '3000', 'date', pg_temp.d(-2), 'ref', 'TAFIS 0001')) is not null as x \gset
select pg_temp.ok((pg_temp.val(1)).status = 'Part paid' and (pg_temp.val(1)).paid = 3000, 'part payment 3000 -> Part paid');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'pay', 'id', :'v1', 'amount', '2300', 'date', pg_temp.d(0))) is not null as x \gset
select pg_temp.ok((pg_temp.val(1)).status = 'Paid' and (pg_temp.val(1)).paid = 5300, 'balance 2300 -> Paid');
select max(id)::text as pay2 from public.val_payments \gset
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'unpay', 'id', :'v1', 'payment_id', :'pay2')) is not null as x \gset
select pg_temp.ok((pg_temp.val(1)).status = 'Part paid' and (pg_temp.val(1)).paid = 3000, 'payment removed -> Part paid again');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'uncertify', 'id', :'v1')), 'without payments', 'certificate with payments stays');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'unsubmit', 'id', :'v1')), 'not yet certified', 'certified valuation not back to draft');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v2', 'lines', jsonb_build_array(
  jsonb_build_object('kind', 'BQ', 'item_id', 'B2.1.A', 'pct', '100'), jsonb_build_object('kind', 'BQ', 'item_id', 'B2.2.A', 'pct', '50'),
  jsonb_build_object('kind', 'VO', 'vo_id', :'vo1', 'pct', '100'),
  jsonb_build_object('kind', 'MOS', 'id', (select id from public.valuation_lines where valuation_id = :'v2'::bigint and kind = 'MOS'), 'remove', true),
  jsonb_build_object('kind', 'MOS', 'description', 'Precast covers on site', 'value', '500')))) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).gross = 10100 and (pg_temp.val(2)).retention = 1010 and (pg_temp.val(2)).net = 9090 and (pg_temp.val(2)).amount = 3790,
  'V02: 2000 + 6000 + VO 1600 + MOS 500 = 10100; retention 1010; net 9090 less previous 5300 = 3790');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'lines', 'id', :'v2', 'lines', '[{"kind":"BQ","item_id":"B2.1.B","pct":""}]'::jsonb)) is not null as x \gset
select pg_temp.ok((select count(*) from public.valuation_lines where valuation_id = :'v2'::bigint and kind = 'BQ') = 2, 'blank % removes nothing that is not there; lines stay 2');
-- retention cap: limit 0.5% of B$100 000 = 500
select public.crm_saveproject(jsonb_build_object('arza_no', :'pj', 'money', jsonb_build_object('retention_limit_pct', '0.5'))) is not null as x \gset
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'notes', 'cap check')) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).retention = 500, 'retention capped at the limit: 0.5% x 100 000 = 500');
select public.crm_saveproject(jsonb_build_object('arza_no', :'pj', 'money', jsonb_build_object('retention_limit_pct', '5'))) is not null as x \gset
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'retention', '999')) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).retention = 999 and (pg_temp.val(2)).retention_set, 'retention set by hand (the client''s figure)');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'retention', '')) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).retention = 1010 and not (pg_temp.val(2)).retention_set, 'blank -> worked out again (1010)');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'other', '100')), 'other deduction', 'other deduction needs a note');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'lad', '200', 'other', '100', 'other_note', 'Water supply back-charge')) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).net = 8790 and (pg_temp.val(2)).amount = 3490, 'LADs 200 + other 100: net 8790, this valuation 3490');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'release', 'half')), 'practical completion', 'no release before CPC');
update public.projects set actual_completion = public.crm_today() - 3, dlp_end = public.crm_today() + 362 where arza_no = :'pj';
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'release', 'half')) is not null as x \gset
select pg_temp.ok((pg_temp.val(2)).released = 505 and (pg_temp.val(2)).net = 9295 and (pg_temp.val(2)).amount = 3995, 'half the retention released at CPC: 505 -> net 9295, this valuation 3995');
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'adjust', 'id', :'v2', 'release', 'all')), 'Only half', 'the rest waits for the end of the DLP');
-- delete the latest draft only; start it again
select pg_temp.err(format('select public.crm_valact(%L)', jsonb_build_object('arza_no', :'pj', 'action', 'delete', 'id', :'v1')), 'frozen', 'V01 cannot be deleted');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'delete', 'id', :'v2')) is not null as x \gset
select pg_temp.ok((select count(*) from public.valuations where arza_no = :'pj') = 1, 'draft V02 deleted');
select public.crm_valact(jsonb_build_object('arza_no', :'pj', 'action', 'create')) ->> 'sel' as v2 \gset
select pg_temp.ok((pg_temp.val(2)).ref = :'pj' || '-V02' and (pg_temp.val(2)).released = 0 and (pg_temp.val(2)).gross = 6000, 'V02 started again from V01 (no release carried: V01 had none)');
select pg_temp.ok((select count(*) from public.activity_log where arza_no = :'pj' and action in ('vo', 'valuation')) >= 15, 'VO and valuation steps logged');

-- ---------- bell ----------
select pg_temp.as_user(5);
select public.crm_vosave(jsonb_build_object('arza_no', :'pj', 'title', 'Extra cleanout at CH 10')) is not null as x \gset
select pg_temp.as_user(4);
select pg_temp.ok((select (a ->> 'vo_drafts')::int from jsonb_array_elements(public.crm_valalerts()) a where a ->> 'arza_no' = :'pj') = 1, 'bell: pm sees the draft VO to price');
select pg_temp.as_user(5);
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_valalerts()) a where a ->> 'arza_no' = :'pj' and (a ->> 'vo_drafts' is not null or a ->> 'outstanding' is not null)),
  'bell: engineer gets no amounts');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_valalerts()) = 0, 'bell: Management gets none');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.variations) >= 3 and (select count(*) from public.vo_lines) = 0 and (select count(*) from public.vo_values) = 0
  and (select count(*) from public.valuations) = 0 and (select count(*) from public.valuation_lines) = 0 and (select count(*) from public.val_payments) = 0,
  'RLS site: the VO register, no VO amounts, no valuations or payments');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.vo_values) = 2 and (select count(*) from public.valuations) = 2 and (select count(*) from public.val_payments) = 1,
  'RLS Management: VO amounts, valuations, payments');
reset role;
select pg_temp.as_user(6);
set role authenticated;
select pg_temp.ok((select count(*) from public.variations) = 0 and (select count(*) from public.valuations) = 0, 'RLS proc: nothing');
reset role;
select set_config('request.uid', '', false);
