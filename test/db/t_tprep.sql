-- v5.25.0 tender preparation, v5.26.0 bid analysis data: dates, Go/No-Go, checklist, decision, history, reminders, records, roles. Runs after t_pjdash.sql. Synthetic data only.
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
create or replace function pg_temp.b(no text, x jsonb default '{}') returns jsonb language sql as $$ select public.crm_fmbudget(jsonb_build_object('arza_no', no) || x) $$;
create or replace function pg_temp.save(no text, x jsonb) returns jsonb language sql as $$ select public.crm_fmbudgetsave(jsonb_build_object('arza_no', no) || x) $$;
create or replace function pg_temp.spend(no text, x jsonb) returns jsonb language sql as $$ select public.crm_fmspend(jsonb_build_object('arza_no', no, 'cycle', 2) || x) $$;

create or replace function pg_temp.d(n int) returns text language sql as $$ select (public.crm_today() + n)::text $$;
create or replace function pg_temp.t(no text, x jsonb default '{}') returns jsonb language sql as $$ select public.crm_tprep(jsonb_build_object('arza_no', no) || x) $$;
insert into public.tenders (arza_no, title, client, client_group, tender_type, status, closing_date, site_visit_date, our_sum, diff_pct) values
  ('T881', 'Prep sample', 'Sample ministry', 'Prep group', 'Prep type', 'Pricing', public.crm_today() + 10 + time '14:00', public.crm_today() + 1, 150, null), ('T882', 'Prep near', null, 'Prep group', 'Other', 'Prospect', public.crm_today() + 20, null, null, null),
  ('T883', 'Prep won', null, 'Prep group', 'Prep type', 'Won', public.crm_today() - 200, null, 90, null), ('T884', 'Prep lost', null, 'Prep group', 'Other', 'Lost', public.crm_today() - 100, null, 110, 0.1), ('T885', 'Prep past', null, 'Prep group', 'Other', 'Pricing', public.crm_today() - 1, null, null, null);
insert into public.bq_items (arza_no, bq_set, item_id, qty, rate, amount) values ('T881', 'Tendered', 'B1.1.A', 10, 10, 100), ('T881', 'Tendered', 'B1.1.B', 5, null, null);

select pg_temp.as_user(3);
select pg_temp.t('T881') as r \gset
select pg_temp.ok(:'r'::jsonb -> 'prep' = 'null'::jsonb and not (:'r'::jsonb ->> 'can')::boolean and :'r'::jsonb #>> '{tender,closing}' = pg_temp.d(10) || ' 14:00', 'Management reads; nothing prepared yet');
select pg_temp.ok(:'r'::jsonb -> 'bq' @> '{"lines": 2, "blank": 1}' and (:'r'::jsonb #>> '{bq,sum}')::numeric = 100, 'BQ facts: 2 lines, 1 without a price, 100.00');
select pg_temp.ok(:'r'::jsonb -> 'client_record' @> '{"won": 1, "decided": 2}' and (:'r'::jsonb #>> '{client_record,gap}')::numeric = 0.1 and :'r'::jsonb -> 'type_record' @> '{"won": 1, "decided": 1}', 'our record with the client group and the type');
select pg_temp.ok(jsonb_path_exists(:'r', '$.others[*] ? (@.arza_no == "T882")') and not jsonb_path_exists(:'r', '$.others[*] ? (@.arza_no == "T885")'), 'other open tenders closing within 14 days');
select pg_temp.err($$select pg_temp.t('T881', '{"fields":{"bond":"x"}}')$$, 'read-only|cannot|not allowed', 'Management cannot change it');
select pg_temp.as_user(5);
select pg_temp.err($$select pg_temp.t('T881')$$, 'cannot|not allowed', 'a project engineer cannot open it');
select pg_temp.err($$select public.crm_tndates('{}')$$, 'cannot|not allowed', 'nor the dates');

select pg_temp.as_user(2);
select pg_temp.t('T881', jsonb_build_object('fields', jsonb_build_object('clarif_date', pg_temp.d(4), 'validity_days', '90', 'bond', ' Receipt ', 'submit_how', 'Tender box', 'next_action', 'Site photos', 'next_date', pg_temp.d(2)),
  'go', '{"eligible":{"v":"ok"},"site":{"v":"concern","note":"Night work"}}'::jsonb, 'sub', '{"rates":{"s":"done"},"bond":{"s":"na","note":"none asked"}}'::jsonb)) as r \gset
select pg_temp.ok(:'r'::jsonb -> 'prep' @> jsonb_build_object('clarif_date', pg_temp.d(4), 'validity_days', 90, 'bond', 'Receipt', 'next_date', pg_temp.d(2)) and :'r'::jsonb #>> '{prep,go,site,note}' = 'Night work' and :'r'::jsonb #>> '{prep,sub,rates,by}' = (select coalesce(nullif(full_name, ''), email) from public.profiles where id::text like '%0002')
  and :'r'::jsonb #>> '{prep,sub,rates,on}' = pg_temp.d(0), 'dates, answers and checklist saved, with who and when');
select pg_temp.t('T881', '{"sub":{"sums":{"s":"done"}}}') as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{prep,sub,rates,s}' = 'done' and :'r'::jsonb #>> '{prep,bond}' = 'Receipt' and :'r'::jsonb #>> '{prep,go,eligible,v}' = 'ok', 'what is not sent stays as it was');
select pg_temp.ok((select (x ->> 'open')::int = 12 and x ->> 'clarif' = pg_temp.d(4) and x ->> 'next_action' = 'Site photos' from jsonb_array_elements(public.crm_tndates('{}')) x where x ->> 'arza_no' = 'T881'), 'dates row: 12 of 15 items open');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.crm_tndates('{}')) x where x ->> 'arza_no' in ('T883', 'T884', 'T885')) and exists (select 1 from jsonb_array_elements(public.crm_tnalerts('{}')) x where x ->> 'arza_no' = 'T882'), 'decided and past tenders are left out');
select pg_temp.err(format('select pg_temp.t(%L, %L)', 'T881', jsonb_build_object('fields', jsonb_build_object('clarif_date', pg_temp.d(11)))), 'after the closing', 'queries after the closing refused');
select pg_temp.err($$select pg_temp.t('T881', '{"fields":{"validity_days":"0"}}')$$, '1 to 730', 'validity checked');
select pg_temp.err($$select pg_temp.t('T881', '{"go":{"weather":{"v":"ok"}}}')$$, 'Unknown question', 'unknown question refused');
select pg_temp.err($$select pg_temp.t('T881', '{"go":{"site":{"v":"maybe"}}}')$$, 'Unknown answer', 'unknown answer refused');
select pg_temp.err($$select pg_temp.t('T881', '{"sub":{"tea":{"s":"done"}}}')$$, 'Unknown checklist item', 'unknown checklist item refused');
select pg_temp.err($$select pg_temp.t('T881', '{"decision":{"to":"No-go","note":" "}}')$$, 'reason for the No-go', 'a No-go needs a reason');
select pg_temp.err($$select pg_temp.t('T881', '{"decision":{"to":"Go with conditions"}}')$$, 'Write the conditions', 'conditions must be written');
select pg_temp.err($$select pg_temp.t('T881', '{"decision":{"to":"Perhaps"}}')$$, 'The decision is', 'unknown decision refused');
select pg_temp.t('T881', '{"decision":{"to":"Go with conditions","note":"Two quotes for the pumps first"}}') as r \gset
select pg_temp.ok(:'r'::jsonb #>> '{prep,decision}' = 'Go with conditions' and :'r'::jsonb #>> '{prep,decided_by}' <> '' and exists (select 1 from public.activity_log where arza_no = 'T881' and action = 'prep' and detail like 'Go/No-Go: Go with conditions — Two quotes%'), 'decision kept with the name and in the log');
select pg_temp.t('T881', '{"decision":{"to":""}}') as r \gset
select pg_temp.ok(:'r'::jsonb #> '{prep,decision}' = 'null'::jsonb and :'r'::jsonb #> '{prep,decided_by}' = 'null'::jsonb and (select status = 'Pricing' and our_sum = 150 from public.tenders where arza_no = 'T881'), 'decision taken back; the tender itself is never changed here');
select pg_temp.as_user(3); select pg_temp.err($$select public.crm_tnalerts('{}')$$, 'read-only|cannot|not allowed', 'no tender reminders for read-only accounts');
-- ---------- v5.26.0 bid analysis ----------
select pg_temp.as_user(2);
select public.crm_tbids('{"arza_no":"T884","bids":[{"bidder":"Bina Contoh","amount":100},{"bidder":"Misal","amount":""}]}') is not null as x \gset
reset role; insert into public.est (arza_no, oh, pr) values ('T884', 0.06, 0.05); select pg_temp.as_user(2);
select public.crm_bidstats('{}') as r \gset
select pg_temp.ok(jsonb_path_exists(:'r', '$.tenders[*] ? (@.arza_no == "T884" && @.markup == 0.11)') and jsonb_path_exists(:'r', '$.tenders[*] ? (@.arza_no == "T883" && @.markup == null)') and not jsonb_path_exists(:'r', '$.tenders[*] ? (@.arza_no == "T881")'), 'decided tenders with the estimate mark-up; open ones without bidders are left out');
select pg_temp.ok(jsonb_path_exists(:'r', '$.bids[*] ? (@.arza_no == "T884" && @.bidder == "Bina Contoh" && @.amount == 100)') and jsonb_path_exists(:'r', '$.bids[*] ? (@.bidder == "Misal" && @.amount == null)'), 'every bidder, price or not');
select pg_temp.as_user(3);
select pg_temp.ok(jsonb_array_length(public.crm_bidstats('{}') -> 'tenders') >= 2, 'Management reads the bid analysis');
select pg_temp.as_user(5);
select pg_temp.err($$select public.crm_bidstats('{}')$$, 'cannot|not allowed', 'a project engineer cannot');
reset role; delete from public.tenders where arza_no like 'T88_'; select pg_temp.ok(not exists (select 1 from public.tender_prep where arza_no like 'T88_'), 'the preparation goes with the tender');
