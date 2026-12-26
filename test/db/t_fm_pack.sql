-- v5.31.0 Monthly FM pack for management (fm_packs, crm_fmpack, crm_fmpacksave). Runs after t_fm_collect.sql. Synthetic data only.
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
create or replace function pg_temp.pk(no text, m text) returns jsonb language sql as $$ select public.crm_fmpack(jsonb_build_object('arza_no', no, 'month', m)) $$;
create or replace function pg_temp.sv(no text, m text, o jsonb) returns jsonb language sql as $$ select public.crm_fmpacksave(jsonb_build_object('arza_no', no, 'month', m) || o) $$;

select pg_temp.as_user(2);
select to_char(date_trunc('month', public.crm_today()), 'YYYY-MM') as nowm, to_char(date_trunc('month', public.crm_today()) - interval '1 month', 'YYYY-MM') as last \gset
select public.crm_fmpack(jsonb_build_object('arza_no', :'tc')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'month' = :'last' and :'r'::jsonb ->> 'status' = 'New' and :'r'::jsonb -> 'months' ->> 0 = :'nowm' and (:'r'::jsonb #>> '{can,write}')::boolean, 'opens on the last finished month, nothing written yet');
select pg_temp.ok((:'r'::jsonb -> 'collect' -> 'outstanding') = (public.crm_fmcollect(jsonb_build_object('arza_no', :'tc')) -> 'outstanding') and :'r'::jsonb -> 'budget' -> 'lines' is not null, 'the same collections as the Collections page, the budget of the contract year');
select pg_temp.ok(:'r'::jsonb -> 'budget' ? 'items' = false, 'the BQ is left out: it is not needed here');
-- every claim sent, certified or returned in a month is in the pack of that month
select to_char(max(certified_on), 'YYYY-MM') as cm from public.fm_claims where arza_no = :'tc' \gset
select pg_temp.pk(:'tc', :'cm') as r \gset
select pg_temp.ok((select coalesce(sum((x ->> 'certified')::numeric), 0) from jsonb_array_elements(:'r'::jsonb -> 'claims') x where left(x ->> 'certified_on', 7) = :'cm')
  = (select sum(certified) from public.fm_claims where arza_no = :'tc' and to_char(certified_on, 'YYYY-MM') = :'cm') and jsonb_array_length(:'r'::jsonb -> 'claims') > 0, 'certified in the month: the sum of the claims themselves');
select pg_temp.ok((select coalesce(sum((x ->> 'amount')::numeric), 0) from jsonb_array_elements(pg_temp.pk(:'tc', to_char(z.m, 'YYYY-MM')) -> 'payments') x) = z.a, 'payments received in the month')
  from (select date_trunc('month', y.paid_on)::date m, sum(y.amount) a from public.payments y join public.fm_claims f on f.claim_id = y.claim_id where f.arza_no = :'tc' and y.kind = 'Payment' group by 1 order by 1 desc limit 1) z;
select pg_temp.ok((select count(*) from jsonb_array_elements(:'r'::jsonb -> 'occm')) = (select count(*) from public.occm where arza_no = :'tc' and status not in ('Superseded', 'Cancelled', 'Rejected')), 'every live OCCM');

select pg_temp.err(format('select pg_temp.pk(%L, %L)', :'tc', '2026-13'), 'YYYY-MM', 'month checked');
select pg_temp.err(format('select pg_temp.pk(%L, %L)', :'tc', to_char(public.crm_today() + 40, 'YYYY-MM')), 'not started', 'no future month');
select pg_temp.sv(:'tc', :'last', '{"summary":"  Two claims certified  ","decisions":"Approve overtime"}') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Draft' and :'r'::jsonb ->> 'summary' = 'Two claims certified', 'texts kept as a draft');
select pg_temp.err(format('select pg_temp.sv(%L, %L, %L)', :'tc', :'nowm', '{"action":"issue"}'), 'not finished', 'the running month cannot be issued');
select pg_temp.sv(:'tc', :'last', '{"summary":"Two claims certified","action":"issue"}') as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Issued' and :'r'::jsonb ->> 'issued_on' = public.crm_fd(public.crm_today()) and :'r'::jsonb -> 'issued' ? :'last', 'issued');
update public.fm_claims set h_gross = h_gross + 1000 where arza_no = :'tc' and history;
select pg_temp.ok(pg_temp.pk(:'tc', :'last') -> 'collect' = :'r'::jsonb -> 'collect' and pg_temp.pk(:'tc', :'last') -> 'budget' = :'r'::jsonb -> 'budget', 'an issued report keeps its figures when a claim changes later');
update public.fm_claims set h_gross = h_gross - 1000 where arza_no = :'tc' and history;
select pg_temp.err(format('select pg_temp.sv(%L, %L, %L)', :'tc', :'last', '{"summary":"x"}'), 'issued', 'issued: no quiet change');
select pg_temp.ok(pg_temp.sv(:'tc', :'last', '{"action":"reopen"}') ->> 'status' = 'Draft' and pg_temp.pk(:'tc', :'last') ->> 'summary' = 'Two claims certified', 'opened again with its text, live figures');
select pg_temp.err(format('select pg_temp.sv(%L, %L, %L)', :'tc', :'last', '{"action":"reopen"}'), 'not issued', 'only an issued one can be opened again');
select pg_temp.err(format('select pg_temp.sv(%L, %L, %L)', :'tc', :'last', '{"action":"send"}'), 'Unknown action', 'actions checked');

select pg_temp.as_user(3);
select pg_temp.ok(not (pg_temp.pk(:'tc', :'last') #>> '{can,write}')::boolean, 'Management reads it');
select pg_temp.err(format('select pg_temp.sv(%L, %L, %L)', :'tc', :'last', '{"summary":"x"}'), 'read-only|not allowed|cannot|only QS', 'and cannot change it');
select pg_temp.as_user(5);
select pg_temp.err(format('select pg_temp.pk(%L, %L)', :'tc', :'last'), 'not allowed|cannot|no access', 'site does not see amounts');
select pg_temp.as_user(2);
delete from public.fm_packs where arza_no = :'tc';

-- v5.31.1: a contract that has not started opens on this month, with nothing in it
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '1000', 'fields', jsonb_build_object('title', 'Not started yet', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/NS/1',
  'commencement_date', (public.crm_today() + 70)::text, 'completion_due', (public.crm_today() + 800)::text))) ->> 'arza_no' as ns \gset
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'ns', 'rows', '[{"bill":"C1","ref":"C1/1 A","letter":"A","bldg_no":"1","bldg":"Main office","description":"Toilets","unit":"Mth","rate":"80","qty":"60"}]'::jsonb, 'bills', '{"C1":"Cleaning"}'::jsonb));
select pg_temp.ok(public.crm_fmpack(jsonb_build_object('arza_no', :'ns')) ->> 'month' = :'nowm' and public.crm_fmpack(jsonb_build_object('arza_no', :'ns')) -> 'claims' = '[]', 'contract not started: this month, no claims');
-- v5.31.1: two years of claims with 500 item lines each open well inside the 8-second limit, and the totals agree between the pages
begin;
insert into public.fm_items (arza_no, seq, bill, ref, letter, bldg_no, bldg, description, unit, basis, rate, qty, amount, active)
  select :'ns', 1000 + g, 'C1', 'C1/' || (100 + g / 20), chr(65 + g % 20), (g / 20)::text, 'Place ' || (g / 20), 'Work ' || g, 'Mth', 'Monthly', 50, 60, 3000, true from generate_series(1, 500) g;
insert into public.fm_claims (arza_no, claim_no, period, status, submitted_on, stage_on) select :'ns', m, (date_trunc('month', public.crm_today()) - make_interval(months => 25 - m))::date, 'Submitted', public.crm_today() - 20, public.crm_today() - 20 from generate_series(1, 24) m;
insert into public.fm_claim_lines (claim_id, item_id, period, inc, req, act) select c.id, i.id, c.period, true, 26, 13 from public.fm_claims c join public.fm_items i on i.arza_no = c.arza_no and i.seq > 1000 where c.arza_no = :'ns';
select set_config('statement_timeout', '4s', true) is not null as x \gset
select public.crm_fmval(jsonb_build_object('arza_no', :'ns')) as r \gset
select pg_temp.ok((select sum((x ->> 'gross')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'months') x) = 300000 and (select sum((x ->> 'deduction')::numeric) from jsonb_array_elements(:'r'::jsonb -> 'months') x) = 300000, 'Valuation: 24 x 500 x 25.00 claimed, the same deducted');
select pg_temp.ok((public.crm_fmcollect(jsonb_build_object('arza_no', :'ns')) ->> 'outstanding')::numeric = 300000, 'Collections: the same total');
select pg_temp.ok((select sum((x #>> '{tot,gross}')::numeric) from jsonb_array_elements(public.crm_fmclaims(jsonb_build_object('arza_no', :'ns')) -> 'claims') x) = 300000, 'Claims: the same total');
rollback;
