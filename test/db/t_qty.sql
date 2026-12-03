-- v4.4.0 Quantities & manpower: site measurements (set "Site"), Breakdown QTY import from the project page, contract BQ without rates
-- for Project engineers; labour rates (history), manpower day sheets with cost by the rate in force, schedule, bell; RLS (no rates / costs
-- for Project engineers). Runs after t_prog.sql (uses its project "Sample RC drain": pm 4, site 5, Ongoing, with a programme). Synthetic data only.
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

select arza_no as pj from public.tenders where title = 'Sample RC drain' \gset
select arza_no as tc from public.projects where ptype = 'Term contract' order by arza_no limit 1 \gset
-- a contract BQ for it (normally from the tender workbook / Add existing project import)
insert into public.bq_items (arza_no, bq_set, item_id, bill, description, unit, qty, rate, amount) values
  (:'pj', 'Tendered', 'B2.1.A', 'B2', 'Excavate drain trench', 'm3', 100, 20, 2000),
  (:'pj', 'Tendered', 'B2.1.B', 'B2', 'Blinding concrete 50 mm', 'm2', 50, 15, 750),
  (:'pj', 'Tendered', 'B2.2.A', 'B2', 'RC drain wall', 'm', 40, 300, 12000);

-- ---------- quantities ----------
select pg_temp.as_user(5);
select public.crm_qty(jsonb_build_object('arza_no', :'pj')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'items') = 3 and not (:'r'::jsonb -> 'items' -> 0 ? 'rate') and not (:'r'::jsonb -> 'items' -> 0 ? 'amount')
  and (:'r'::jsonb #>> '{can,write}')::boolean and not (:'r'::jsonb #>> '{can,money}')::boolean, 'site: contract BQ without rates or amounts; may measure');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_qty(%L)', jsonb_build_object('arza_no', :'tc')), 'term contract', 'no quantities on a term contract');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'item_id', 'B9.9.Z', 'qty', '5')), 'not in the contract BQ', 'unknown item refused');
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A')), 'Give the quantity', 'quantity or dimensions required');
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A', 'l', '-3', 'qty', '1')), 'cannot be negative', 'negative length refused');
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A', 'qty', '1', 'date', pg_temp.d(1))), 'future', 'future date refused');
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A', 'location', 'CH 0-20', 'nos', '1', 'l', '20', 'w', '1.2', 'h', '1.5')) as r \gset
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A', 'location', 'CH 20-40', 'nos', '2', 'l', '10', 'w', '1.2', 'h', '1.5', 'qty', '999')) as r \gset
select pg_temp.ok((select sum(qty) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and item_id = 'B2.1.A') = 72
  and (select count(*) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and match_status = 'Matched' and unit = 'm3') = 2,
  'site measures B2.1.A: 1x20x1.2x1.5 + 2x10x1.2x1.5 = 72 m3 (dimensions win over a typed qty); unit from the BQ');
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.A', 'location', 'CH 0-20 pipe crossing', 'nos', '-1', 'l', '2', 'w', '1.2', 'h', '1.5', 'remark', 'deduct')) as r \gset
select pg_temp.ok((select sum(qty) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and item_id = 'B2.1.A') = 68.4, 'deduction with negative Nos: 72 - 3.6 = 68.4');
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'vo', true, 'qty', '3')), 'Describe the work', 'not-in-BQ needs a description');
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'vo', true, 'description', 'Extra sump pit at CH 35', 'unit', 'No', 'qty', '1')) as r \gset
select pg_temp.ok((select count(*) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and match_status = 'VO?' and item_id is null) = 1
  and jsonb_array_length(:'r'::jsonb -> 'rows') = 4, 'work not in the BQ saved as VO?');
select (a ->> 'id') as mid from jsonb_array_elements(:'r'::jsonb -> 'rows') a where a ->> 'match_status' = 'VO?' \gset
-- the pm changes the engineer's line; Management cannot
select pg_temp.as_user(4);
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'id', :'mid', 'vo', true, 'description', 'Extra sump pit at CH 35', 'unit', 'No', 'qty', '2')) as r \gset
select pg_temp.ok((select qty from public.asbuilt_items where id = :'mid'::bigint) = 2, 'pm changes a site measurement');
select public.crm_qtysave(jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.2.A', 'location', 'CH 0-10', 'qty', '10')) -> 'rows' as r \gset
select (a ->> 'id') as pml from jsonb_array_elements(:'r'::jsonb) a where a ->> 'item_id' = 'B2.2.A' and a ->> 'measure_set' = 'Site' \gset
select pg_temp.as_user(3);
select pg_temp.err(format('select public.crm_qtysave(%L)', jsonb_build_object('arza_no', :'pj', 'item_id', 'B2.1.B', 'qty', '1')), 'Read-only', 'Management cannot measure');
select pg_temp.ok((public.crm_qty(jsonb_build_object('arza_no', :'pj')) -> 'items' -> 0 ->> 'rate')::numeric = 20, 'Management sees the rates');
-- imports from the project page: pm yes (not into "Site"), site no; Contract › As-built import refuses "Site" too
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_qtyimport(%L)', jsonb_build_object('arza_no', :'pj', 'measure_set', 'Interim 1', 'rows', '[{"item_id":"B2.1.B","qty":"48"}]'::jsonb)), 'cannot do this', 'site cannot import a Breakdown QTY');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_qtyimport(%L)', jsonb_build_object('arza_no', :'pj', 'measure_set', 'site', 'rows', '[{"item_id":"B2.1.B","qty":"48"}]'::jsonb)), 'holds the measurements', 'import into "Site" refused');
select public.crm_qtyimport(jsonb_build_object('arza_no', :'pj', 'measure_set', 'Interim 1', 'file_name', 'BQTY P.xlsx',
  'rows', '[{"item_ref_raw":"B2.1.B","item_id":"B2.1.B","match_status":"Matched","unit":"m2","qty":"48"},{"item_ref_raw":"B2.2.A","item_id":"B2.2.A","match_status":"Matched","unit":"m","nos":"1","l":"41","qty":"41"}]'::jsonb)) as r \gset
select pg_temp.ok((select count(*) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Interim 1' and source_file = 'BQTY P.xlsx') = 2
  and (select count(*) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site') = 5, 'pm imports "Interim 1" (2 lines); Site set untouched');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_importasbuilt(%L)', jsonb_build_object('arza_no', :'pj', 'measure_set', 'Site', 'rows', '[]'::jsonb)), 'holds the measurements', 'Contract › As-built refuses "Site"');
select public.crm_importasbuilt(jsonb_build_object('arza_no', :'pj', 'measure_set', 'Interim 1', 'rows', '[{"item_id":"B2.1.B","qty":"49"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'lines')::int = 1 and (select qty from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Interim 1') = 49, 'Contract › As-built import still replaces a set');
select pg_temp.ok(jsonb_array_length((public.crm_asbuiltdata(jsonb_build_object('arza_no', :'pj')) -> 'rows')) = 6, 'As-built page sees the Site set too');
-- removing: the engineer removes his own; not someone else's imported set line
select pg_temp.as_user(5);
select (a ->> 'id') as own from jsonb_array_elements(public.crm_qty(jsonb_build_object('arza_no', :'pj')) -> 'rows') a where a ->> 'remark' = 'deduct' \gset
select (a ->> 'id') as imp from jsonb_array_elements(public.crm_qty(jsonb_build_object('arza_no', :'pj')) -> 'rows') a where a ->> 'measure_set' = 'Interim 1' \gset
select pg_temp.err(format('select public.crm_qtydelete(%L)', jsonb_build_object('id', :'imp')), 'only the "Site" set', 'imported lines cannot be removed here');
select pg_temp.err(format('select public.crm_qtydelete(%L)', jsonb_build_object('id', :'pml')), 'Only the person', 'site cannot remove a line he did not enter');
select public.crm_qtydelete(jsonb_build_object('id', :'own')) as r \gset
select pg_temp.ok((select sum(qty) from public.asbuilt_items where arza_no = :'pj' and measure_set = 'Site' and item_id = 'B2.1.A') = 72, 'own deduction removed: back to 72');
select pg_temp.as_user(6);
select pg_temp.err(format('select public.crm_qty(%L)', jsonb_build_object('arza_no', :'pj')), 'No access', 'Procurement: no quantities');

-- ---------- labour rates ----------
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[{"code":"L01","workers":"3"}]'::jsonb)), 'labour rates from the masterlist first', 'no trades yet');
select pg_temp.err($q$select public.crm_labourrates('{"eff_from":"2026-01-01","rates":[{"code":"L01","trade":"General worker","rate":"40"}]}')$q$, 'No access|Read-only|cannot', 'site cannot load labour rates');
select pg_temp.as_user(4);
select pg_temp.err($q$select public.crm_labourrates('{"eff_from":"2026-01-01","rates":[{"code":"L01","trade":"General worker","rate":"40"}]}')$q$, 'Read-only|cannot', 'pm cannot load labour rates');
select pg_temp.as_user(2);
select pg_temp.err(format('select public.crm_labourrates(%L)', jsonb_build_object('eff_from', pg_temp.d(-60), 'rates', '[{"code":"M02","trade":"Rebar","rate":"1.1"}]'::jsonb)), 'not a labour code', 'only L-codes');
select pg_temp.err(format('select public.crm_labourrates(%L)', jsonb_build_object('eff_from', pg_temp.d(-60), 'rates', '[{"code":"L01","trade":"Aa","rate":"10"},{"code":"l01","trade":"Bb","rate":"10"}]'::jsonb)), 'appears twice', 'duplicate code');
select pg_temp.err(format('select public.crm_labourrates(%L)', jsonb_build_object('eff_from', pg_temp.d(-60), 'ot_factor', '5', 'rates', '[{"code":"L01","trade":"Sample worker","rate":"10"}]'::jsonb)), 'Overtime factor', 'OT factor range');
-- older rates (60 days ago) and newer ones (from 5 days ago): L01 40 -> 50, L02 80 -> 80
select public.crm_labourrates(jsonb_build_object('eff_from', pg_temp.d(-60), 'source', 'sample masterlist', 'rates', '[{"code":"L01","trade":"Sample general worker","rate":"40"},{"code":"L02","trade":"Sample carpenter","rate":"80"}]'::jsonb)) as r \gset
select public.crm_labourrates(jsonb_build_object('eff_from', pg_temp.d(-5), 'source', 'sample masterlist', 'day_hours', '8', 'ot_factor', '1.5',
  'rates', '[{"code":"L01","trade":"Sample general worker","rate":"50"},{"code":"L02","trade":"Sample carpenter","rate":"80.00"},{"code":"L03","trade":"Sample bar bender","rate":"64"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'n')::int = 3 and jsonb_array_length(:'r'::jsonb -> 'trades') = 3 and (:'r'::jsonb #>> '{cfg,ot_factor}')::numeric = 1.5, 'QS loads labour rates: 3 trades; 8 h, OT x1.5');
select pg_temp.ok(public.crm_lab_rate('L01', public.crm_today() - 10) = 40 and public.crm_lab_rate('L01', public.crm_today()) = 50 and public.crm_lab_rate('L03', public.crm_today() - 30) = 64,
  'rate in force: L01 40 before the change, 50 after; L03 (new) its first rate before');

-- ---------- manpower ----------
select pg_temp.as_user(5);
select public.crm_mp(jsonb_build_object('arza_no', :'pj')) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'trades') = 3 and not (:'r'::jsonb -> 'trades' -> 0 ? 'rate') and (:'r'::jsonb -> 'rates') = 'null'::jsonb
  and (:'r'::jsonb #>> '{can,write}')::boolean and not (:'r'::jsonb #>> '{can,manage}')::boolean, 'site: trades without rates; may record, not plan');
select id::text as act from public.prog_activities where arza_no = :'pj' and code = 'A2000' \gset
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(1), 'rows', '[{"code":"L01","workers":"3"}]'::jsonb)), 'future', 'future day refused');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-61), 'rows', '[{"code":"L01","workers":"3"}]'::jsonb)), 'older than 60 days', 'site: no entries older than 60 days');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[{"code":"L09","workers":"3"}]'::jsonb)), 'pick the trade', 'unknown trade');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[{"code":"L01","workers":"0"}]'::jsonb)), 'workers 1-999', 'workers must be 1+');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[{"code":"L01","workers":"2"},{"code":"L01","workers":"1","party":"arza"}]'::jsonb)), 'appears twice', 'same trade twice refused');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[{"code":"L01","workers":"2","activity_id":"999999"}]'::jsonb)), 'not in the programme', 'foreign activity refused');
-- 10 days ago (old rate) and today (new rate), with overtime and a subcontractor
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-10), 'rows', jsonb_build_array(
  jsonb_build_object('code', 'L01', 'workers', '4'), jsonb_build_object('code', 'L02', 'workers', '2', 'hours', '4')))) as r \gset
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', jsonb_build_array(
  jsonb_build_object('code', 'L01', 'workers', '4', 'ot_hours', '2', 'activity_id', :'act', 'note', 'trench'),
  jsonb_build_object('code', 'L03', 'workers', '3', 'party', 'Sample Rebar Sdn Bhd')))) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'entries') = 4 and not (:'r'::jsonb -> 'entries' -> 0 ? 'cost')
  and (select sum((e ->> 'mandays')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'entries') e) = 12
  and (select sum((e ->> 'ot_mandays')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'entries') e) = 1,
  'site records 2 days: 12 man-days (4 + 1 + 4 + 3) and 1 OT man-day (4 x 2 h); no costs shown to him');
select pg_temp.as_user(3);
select public.crm_mp(jsonb_build_object('arza_no', :'pj')) as r \gset
-- costs: day -10: L01 4 x 40 = 160; L02 2 x 4/8 x 80 = 80; today: L01 4 x (8 + 2 x 1.5)/8 x 50 = 275; subcon L03: no cost
select pg_temp.ok((select jsonb_agg((e ->> 'cost')::numeric order by e ->> 'date', e ->> 'code') from jsonb_array_elements(:'r'::jsonb -> 'entries') e) = '[160, 80, 275, null]'::jsonb
  and (:'r'::jsonb -> 'trades' -> 0 ->> 'rate')::numeric = 50 and jsonb_array_length(:'r'::jsonb -> 'rates') = 5,
  'Management: cost by the rate in force (160 + 80 old rate, 275 with OT x1.5 new rate), subcontractor no cost; rate history');
-- re-saving a day replaces it; an empty sheet clears it
select pg_temp.as_user(4);
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-10), 'rows', '[{"code":"L01","workers":"5"}]'::jsonb)) as r \gset
select pg_temp.ok((select count(*) from public.manpower_entries where arza_no = :'pj' and entry_date = public.crm_today() - 10) = 1
  and (select workers from public.manpower_entries where arza_no = :'pj' and entry_date = public.crm_today() - 10) = 5, 'pm re-saves the day: replaced');
select pg_temp.ok((select hours from public.manpower_entries where arza_no = :'pj' and entry_date = public.crm_today() - 10) = 8, 'blank hours = 8 h per man-day');
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-10), 'rows', '[]'::jsonb)) as r \gset
select pg_temp.ok(not exists (select 1 from public.manpower_entries where arza_no = :'pj' and entry_date = public.crm_today() - 10), 'empty sheet clears the day');
select pg_temp.err(format('select public.crm_mpsave(%L)', jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-10), 'rows', '[]'::jsonb)), 'Nothing to save', 'nothing to clear');
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(-61), 'rows', '[{"code":"L02","workers":"1"}]'::jsonb)) as r \gset
select pg_temp.ok(exists (select 1 from public.manpower_entries where arza_no = :'pj' and entry_date = public.crm_today() - 61), 'pm may enter older days');
-- schedule
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_mpplan(%L)', jsonb_build_object('arza_no', :'pj', 'rows', '[]'::jsonb)), 'cannot do this', 'site cannot plan');
select pg_temp.as_user(4);
select pg_temp.err(format('select public.crm_mpplan(%L)', jsonb_build_object('arza_no', :'pj', 'rows', '[{"month":"2026-13","code":"L01","mandays":"5"}]'::jsonb)), 'YYYY-MM', 'bad month');
select pg_temp.err(format('select public.crm_mpplan(%L)', jsonb_build_object('arza_no', :'pj', 'rows', '[{"month":"2026-12","code":"L01","mandays":"5"},{"month":"2026-12","code":"l01","mandays":"6"}]'::jsonb)), 'appears twice', 'duplicate cell');
select public.crm_mpplan(jsonb_build_object('arza_no', :'pj', 'rows', jsonb_build_array(jsonb_build_object('month', to_char(public.crm_today(), 'YYYY-MM'), 'code', 'L01', 'mandays', '100'),
  jsonb_build_object('month', to_char(public.crm_today(), 'YYYY-MM'), 'code', 'L02', 'mandays', '0'), jsonb_build_object('month', to_char(public.crm_today() + 31, 'YYYY-MM'), 'code', 'L03', 'mandays', '20.5')))) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'plan') = 2 and (:'r'::jsonb -> 'plan' -> 0 ? 'cost'), 'pm saves the schedule (zero cells dropped); pm sees planned cost');
select pg_temp.ok((select sum(mandays) from public.manpower_plan where arza_no = :'pj') = 120.5, 'planned 120.5 man-days');
-- term contracts may record manpower too
select pg_temp.as_user(2);
select public.crm_setteam(jsonb_build_object('arza_no', :'tc', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"},{"user_id":"00000000-0000-0000-0000-000000000002","proj_role":"qs"}]'::jsonb)) is not null as x \gset
select pg_temp.as_user(5);
select public.crm_mpsave(jsonb_build_object('arza_no', :'tc', 'date', pg_temp.d(0), 'rows', '[{"code":"L01","workers":"2"}]'::jsonb)) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb -> 'entries') = 1, 'manpower on a term contract');

-- ---------- bell ----------
-- the drain project: last entry today -> nothing; delete today's sheet -> the last one is 61 days ago, so 3+ working days are missing
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_mpalerts('{}')) a where a ->> 'arza_no' = :'pj'), 'bell: nothing while the sheets are up to date');
select pg_temp.as_user(4);
select public.crm_mpsave(jsonb_build_object('arza_no', :'pj', 'date', pg_temp.d(0), 'rows', '[]'::jsonb)) as r \gset
select pg_temp.as_user(5);
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.crm_mpalerts('{}')) a where a ->> 'arza_no' = :'pj' and (a ->> 'missing')::int >= 3), 'bell: engineer warned when 3+ working days have no manpower');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_mpalerts('{}')) = 0, 'bell: only for team members');

-- ---------- RLS ----------
select pg_temp.as_user(5);
set role authenticated;
select pg_temp.ok((select count(*) from public.labour_rates) = 0 and (select count(*) from public.manpower_entries) >= 1 and (select count(*) from public.manpower_plan) = 2
  and (select count(*) from public.asbuilt_items) = 0 and (select count(*) from public.bq_items) = 0, 'RLS site: day sheets and schedule; no labour rates, no BQ / as-built tables');
reset role;
select pg_temp.as_user(3);
set role authenticated;
select pg_temp.ok((select count(*) from public.labour_rates) = 5, 'RLS Management: labour rates');
reset role;
select pg_temp.as_user(6);
set role authenticated;
select pg_temp.ok((select count(*) from public.labour_rates) = 0 and (select count(*) from public.manpower_entries) = 0, 'RLS proc: nothing');
reset role;
select set_config('request.uid', '', false);
