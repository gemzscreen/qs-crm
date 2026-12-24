-- v5.21.0 FM claim check - each kind of error is made on purpose on a small contract of its own, then the reason to submit, the workbook result, places not under FM, roles.
-- Runs after t_fm_cycle.sql (users 1 admin, 2 qs, 3 viewer, 4 pm, 5 site). Synthetic data only.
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
create or replace function pg_temp.f(id text, c text, s text default null) returns jsonb language sql as
$$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.crm_fmcheck(jsonb_build_object('id', id)) -> 'findings') x where x ->> 'code' = c and (s is null or x ->> 'sev' = s) $$;
create or replace function pg_temp.it(no text, lab text) returns bigint language sql as $$ select id from public.fm_items i where arza_no = no and public.crm_fmitem_label(i) = lab $$;
create or replace function pg_temp.newclaim(no text, n int, per text, bills text) returns text language sql as
$$ select public.crm_fmclaimsave(jsonb_build_object('arza_no', no, 'claim_no', n::text, 'period', per, 'bills', to_jsonb(string_to_array(bills, ',')))) ->> 'id' $$;
create or replace function pg_temp.line(id text, item bigint, j jsonb) returns void language sql as
$$ select public.crm_fmclaimsave(jsonb_build_object('id', id, 'lines', jsonb_build_array(j || jsonb_build_object('item_id', item)))) $$;

select pg_temp.as_user(2);
select public.crm_addproject(jsonb_build_object('ptype', 'Term contract', 'contract_sum', '90000', 'fields', jsonb_build_object('title', 'Check sample FM contract', 'client', 'Sample ministry', 'contract_no', 'SAMPLE/CHK/1',
  'commencement_date', '2025-01-01', 'completion_due', '2029-12-31'))) ->> 'arza_no' as fc \gset
select public.crm_setteam(jsonb_build_object('arza_no', :'fc', 'members', '[{"user_id":"00000000-0000-0000-0000-000000000004","proj_role":"pm"},{"user_id":"00000000-0000-0000-0000-000000000005","proj_role":"engineer"}]'::jsonb));
select public.crm_fmbqimport(jsonb_build_object('arza_no', :'fc', 'rows', '[
  {"bill":"C1","ref":"C1/1 A","bldg":"Main office","letter":"A","description":"Toilets","unit":"Mth","rate":"600","qty":"60"},
  {"bill":"C1","ref":"C1/1 B","bldg":"Main office","letter":"B","description":"Gutter cleaning (HY)","unit":"Lot","rate":"100","qty":"10"},
  {"bill":"C1","ref":"C1/1 C","bldg":"Main office","letter":"C","description":"Roof cleaning (Y)","unit":"Lot","rate":"300","qty":"5"},
  {"bill":"C4","ref":"C4/1 A","bldg":"Electrical","letter":"A","description":"Annex ground floor (Quarterly)","unit":"Lot","rate":"25","qty":"20"},
  {"bill":"C7","ref":"C7/1 A","bldg":"Annex ground floor","letter":"A","description":"Brickwork","unit":"Mth","rate":"31","qty":"60"},
  {"bill":"C7","ref":"C7/1 B","bldg":"Annex first floor","letter":"B","description":"Plumbing","unit":"Mth","rate":"62","qty":"60"},
  {"bill":"A2","ref":"A2/1 A","letter":"A","description":"Survey of the buildings","unit":"LS","amount":"4000"}]'::jsonb));

-- ---------- Claim 1, January 2025: clean except for set-up and evidence ----------
select pg_temp.newclaim(:'fc', 1, '2025-01', 'C1,C7') as k1 \gset
select pg_temp.line(:'k1', pg_temp.it(:'fc', 'C1/1 A'), '{"req":"100","act":"90"}');
select pg_temp.line(:'k1', pg_temp.it(:'fc', 'C1/1 B'), '{"qty":"1"}');
select pg_temp.line(:'k1', pg_temp.it(:'fc', 'C1/1 C'), '{"qty":"1"}');
select public.crm_fmcheck(jsonb_build_object('id', :'k1')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'errors')::int = 0 and jsonb_array_length(pg_temp.f(:'k1', 'setup')) = 1 and pg_temp.f(:'k1', 'setup') #>> '{0,what}' ~ 'bank details, addressee, signatory'
  and jsonb_array_length(pg_temp.f(:'k1', 'docs')) = 1 and jsonb_array_length(pg_temp.f(:'k1', 'ladlist')) = 1, 'clean claim: no errors; cover letter details, checklist and WR list to check');
select public.crm_fmsetup(jsonb_build_object('arza_no', :'fc', 'terms', '{"bank":"Sample Bank\nAccount no. 111-222","invoice_to":"The Director","signatory":"A. Person, Manager"}'::jsonb));
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k1', 'setup')) = 0, 'cover letter details filled in: finding gone');
select public.crm_fmladimport(jsonb_build_object('id', :'k1', 'rows', '[{"wr_no":"WR-7","submitted_on":"2024-12-02","completed_on":"2025-01-10","ccm_rate":"62"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{tot,lad}')::numeric > 0 and jsonb_array_length(pg_temp.f(:'k1', 'ladlist')) = 0 and jsonb_array_length(pg_temp.f(:'k1', 'ladmonth')) = 0, 'WR list of the month: no LAD finding');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k1', 'to', 'Submitted', 'date', '2025-02-03')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted' and :'r'::jsonb ->> 'check_override' is null, 'claim 1 submitted without any reason asked');

-- ---------- Claim 3 (2 is missing), February: yearly and half-yearly items again, last month''s deduction, WR of January ----------
select pg_temp.newclaim(:'fc', 3, '2025-02', 'C1,C7') as k3 \gset
select pg_temp.line(:'k3', pg_temp.it(:'fc', 'C1/1 A'), '{"req":"100","act":"90"}');
select pg_temp.line(:'k3', pg_temp.it(:'fc', 'C1/1 B'), '{"qty":"1"}');
select pg_temp.line(:'k3', pg_temp.it(:'fc', 'C1/1 C'), '{"qty":"1"}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'number', 'warn')) = 1, 'claim 3 without a claim 2 is flagged');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'often', 'error')) = 1 and pg_temp.f(:'k3', 'often', 'error') #>> '{0,where}' = 'C1/1 C' and pg_temp.f(:'k3', 'often', 'error') #>> '{0,what}' ~ 'once a year.*makes 2 in contract year 1.*No\. 1',
  'yearly item claimed twice in contract year 1: error');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'often', 'warn')) = 1 and pg_temp.f(:'k3', 'often', 'warn') #>> '{0,what}' ~ 'twice a year.*Jan 2025 on Claim No. 1', 'half-yearly item again after 1 month: to check');
select pg_temp.ok(pg_temp.f(:'k3', 'repeat') #>> '{0,what}' ~ 'exactly the same as the month before: C1/1 A 60.00', 'deduction 60.00 same as January: to check');
select public.crm_fmladimport(jsonb_build_object('id', :'k3', 'rows', '[{"wr_no":"wr-7 ","submitted_on":"2024-12-02","completed_on":"2025-01-10","ccm_rate":"62"}]'::jsonb)) as r \gset
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'ladmonth', 'error')) = 1 and pg_temp.f(:'k3', 'ladmonth') #>> '{0,what}' ~ 'another month \(Jan 2025\)' and pg_temp.f(:'k3', 'ladtwice', 'error') #>> '{0,what}' ~ 'Claim No\. 1: wr-7'
  and (pg_temp.f(:'k3', 'ladtwice') #>> '{0,amount}')::numeric > 0, 'January WR list on the February claim: wrong month, and the same LAD charged twice');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k3', 'to', 'Submitted', 'date', '2025-03-03')), 'has 3 check error', 'errors stop the claim without a reason');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k3', 'to', 'Submitted', 'date', '2025-03-03', 'check_note', 'JPPE asked for the second roof clean')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'check_override' = 'JPPE asked for the second roof clean' and (select note from public.fm_claim_events where claim_id = :'k3'::bigint order by id desc limit 1) ~ 'Sent with 3 check error\(s\): JPPE asked',
  'with the reason it goes; the reason is kept on the claim and in its history');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k3', 'to', 'Draft'));

-- ---------- places not under FM ----------
select pg_temp.err(format('select public.crm_fmout(%L)', jsonb_build_object('arza_no', :'fc', 'rows', '[{"place":"","kind":"Vacant","from_on":"2025-02-15"}]'::jsonb)), 'give the place', 'place required');
select pg_temp.err(format('select public.crm_fmout(%L)', jsonb_build_object('arza_no', :'fc', 'rows', '[{"place":"x","kind":"Empty","from_on":"2025-02-15"}]'::jsonb)), 'pick the reason', 'reason checked');
select pg_temp.err(format('select public.crm_fmout(%L)', jsonb_build_object('arza_no', :'fc', 'rows', '[{"place":"x","kind":"Vacant","from_on":"2025-02-15","to_on":"2025-02-01"}]'::jsonb)), 'end is before', 'dates checked');
select public.crm_fmout(jsonb_build_object('arza_no', :'fc', 'rows', '[{"place":"Annex ground floor","match":"annex + ground","kind":"Renovation","from_on":"2025-02-15"},{"place":"Store","kind":"Vacant","from_on":"2025-01-01"}]'::jsonb)) as r \gset
select pg_temp.ok(jsonb_array_length(:'r'::jsonb) = 2 and (select (x ->> 'items')::int = 2 and x ->> 'in_bills' = 'C4, C7' from jsonb_array_elements(:'r'::jsonb) x where x ->> 'place' ~ 'Annex')
  and (select (x ->> 'items')::int = 0 from jsonb_array_elements(:'r'::jsonb) x where x ->> 'place' = 'Store'), 'two places saved; "annex + ground" matches 2 BQ items in C4 and C7, Store matches none');
-- February has 28 days, 14 of them under FM: 31 x 14/28 = 15.50 allowed, claimed 31.00
select pg_temp.ok(pg_temp.f(:'k3', 'out', 'error') #>> '{0,what}' ~ 'only 14 of 28 days' and (pg_temp.f(:'k3', 'out') #>> '{0,amount}')::numeric = 15.50 and jsonb_array_length(pg_temp.f(:'k3', 'out')) = 1, 'half a month under renovation: 15.50 over');
select pg_temp.line(:'k3', pg_temp.it(:'fc', 'C7/1 A'), '{"req":"28","act":"14"}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'out')) = 0, 'claimed by days (14 of 28): fine');
select pg_temp.newclaim(:'fc', 4, '2025-03', 'C4,C7,A2') as k4 \gset
select pg_temp.line(:'k4', pg_temp.it(:'fc', 'C4/1 A'), '{"qty":"1"}');
select pg_temp.line(:'k4', pg_temp.it(:'fc', 'A2/1 A'), '{"qty":"0.75"}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k4', 'out')) = 2 and (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(pg_temp.f(:'k4', 'out')) x) = 56, 'March: C4 (25) and C7 (31) of the closed floor both flagged');
select pg_temp.line(:'k4', pg_temp.it(:'fc', 'C7/1 A'), '{"vacant":true}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k4', 'out')) = 1 and jsonb_array_length(pg_temp.f(:'k4', 'novacnote')) = 0, 'marked vacant: fine, and the register gives the reason');
select pg_temp.line(:'k4', pg_temp.it(:'fc', 'C7/1 B'), '{"vacant":true}');
select pg_temp.ok(pg_temp.f(:'k4', 'novacnote') #>> '{0,what}' ~ '1 line is marked vacant with no reason: Annex first floor', 'vacant without a reason: to check');
select pg_temp.line(:'k4', pg_temp.it(:'fc', 'C7/1 B'), '{"vacant":false,"inc":false}');
select pg_temp.ok(pg_temp.f(:'k4', 'leftout') #>> '{0,what}' ~ '1 monthly item is left out.*C7/1 B' and (pg_temp.f(:'k4', 'leftout') #>> '{0,amount}')::numeric = 62, 'monthly item left out: B$62 a month to check');

-- ---------- above the BQ ----------
select pg_temp.newclaim(:'fc', 5, '2025-04', 'A2,C7') as k5 \gset
select pg_temp.line(:'k5', pg_temp.it(:'fc', 'A2/1 A'), '{"qty":"0.5"}');
select pg_temp.line(:'k5', pg_temp.it(:'fc', 'C7/1 B'), '{"inc":true,"amt":"60"}');
select pg_temp.ok(pg_temp.f(:'k5', 'over', 'error') #>> '{0,what}' ~ '125% of the lump sum' and (pg_temp.f(:'k5', 'over') #>> '{0,amount}')::numeric = 1000, 'lump sum 75% + 50% = 125%: B$1,000 over');
select pg_temp.ok(pg_temp.f(:'k5', 'typed') #>> '{0,what}' ~ '1 amount was typed.*C7/1 B', 'typed amount without a note: to check');
select pg_temp.newclaim(:'fc', 6, '2025-03', 'C7') as k6 \gset
select pg_temp.line(:'k6', pg_temp.it(:'fc', 'C7/1 A'), '{"inc":true}');
select pg_temp.ok(pg_temp.f(:'k6', 'dup', 'error') #>> '{0,what}' ~ '1 item is already claimed for the same month on Claim No. 4', 'same item and month on two claims');
select pg_temp.newclaim(:'fc', 7, '2024-11', 'C1') as k7 \gset
select pg_temp.ok(pg_temp.f(:'k7', 'month', 'error') #>> '{0,what}' ~ 'Nov 2024, outside the contract \(Jan 2025 to Dec 2029\)', 'month before the contract: error');
select pg_temp.newclaim(:'fc', 8, to_char(public.crm_today(), 'YYYY-MM'), 'C1') as k8 \gset
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k8', 'month')) = case when extract(day from public.crm_today() + 1) = 1 then 0 else 1 end, 'month not finished: to check');

-- ---------- the workbook result ----------
select pg_temp.err(format('select public.crm_fmcheckbook(%L)', jsonb_build_object('id', :'k5', 'findings', '[{"sev":"bad","what":"x"}]'::jsonb)), 'not understood', 'findings checked');
select public.crm_fmcheckbook(jsonb_build_object('id', :'k5', 'file', 'Claim No. 5 - Rev 0.xlsx', 'findings', '[{"code":"wbwords","sev":"error","where":"Cover Letter","what":"The words read B$10.00","fix":"Rewrite"}]'::jsonb)) as r \gset
select pg_temp.ok((:'r'::jsonb #>> '{book,file}') = 'Claim No. 5 - Rev 0.xlsx' and pg_temp.f(:'k5', 'wbwords') #>> '{0,src}' = 'file' and jsonb_array_length(pg_temp.f(:'k5', 'bookold')) = 0, 'workbook finding kept on the claim');
select pg_temp.line(:'k5', pg_temp.it(:'fc', 'A2/1 A'), '{"qty":"0.25"}');
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k5', 'over')) = 0 and jsonb_array_length(pg_temp.f(:'k5', 'bookold')) = 1, 'claim changed after the workbook was checked: check it again');
select pg_temp.err(format('select public.crm_fmclaimstatus(%L)', jsonb_build_object('id', :'k5', 'to', 'Submitted', 'date', '2025-05-02')), 'has 1 check error', 'a workbook error also needs a reason');
select public.crm_fmcheckbook(jsonb_build_object('id', :'k5', 'clear', true)) as r \gset
select pg_temp.ok(:'r'::jsonb -> 'book' = 'null'::jsonb and (:'r'::jsonb ->> 'need_reason')::int = 0, 'result cleared');
select public.crm_fmclaimstatus(jsonb_build_object('id', :'k5', 'to', 'Submitted', 'date', '2025-05-02')) as r \gset
select pg_temp.ok(:'r'::jsonb ->> 'status' = 'Submitted', 'and the claim goes without a reason');

-- ---------- a past claim kept as totals; the check changes nothing; roles ----------
select public.crm_fmclaimsave(jsonb_build_object('arza_no', :'fc', 'claim_no', '2', 'period', '2025-02', 'history', '{"gross":"500","status":"Submitted"}'::jsonb)) ->> 'id' as k2 \gset
select pg_temp.ok(jsonb_array_length(pg_temp.f(:'k3', 'number')) = 0 and pg_temp.f(:'k3', 'previous') #>> '{0,what}' ~ '1 earlier claim\(s\) are kept as totals only \(B\$500.00\)' and jsonb_array_length(pg_temp.f(:'k2', 'often')) = 0, 'totals-only claim: number found, AttachmentA previous column warned');
select md5(string_agg(l::text, '|' order by l.claim_id, l.item_id)) as h1 from public.fm_claim_lines l \gset
select pg_temp.as_user(4);
select public.crm_fmcheck(jsonb_build_object('id', :'k3')) as r \gset
select pg_temp.ok((:'r'::jsonb ->> 'errors')::int > 0 and (select md5(string_agg(l::text, '|' order by l.claim_id, l.item_id)) from public.fm_claim_lines l) = :'h1', 'pm reads the check; no line changed');
select pg_temp.err(format('select public.crm_fmcheckbook(%L)', jsonb_build_object('id', :'k3', 'findings', '[]'::jsonb)), 'only QS and admin|cannot', 'pm cannot keep a workbook result');
select pg_temp.err(format('select public.crm_fmout(%L)', jsonb_build_object('arza_no', :'fc', 'rows', '[]'::jsonb)), 'only QS and admin|cannot', 'pm cannot change the places');
select pg_temp.ok(jsonb_array_length(public.crm_fmout(jsonb_build_object('arza_no', :'fc'))) = 2, 'pm reads the places');
select pg_temp.as_user(5);
select pg_temp.err(format('select public.crm_fmcheck(%L)', jsonb_build_object('id', :'k3')), 'cannot see amounts|Not allowed', 'site cannot open the check');
grant usage on schema auth, public to authenticated;
set role authenticated;
select pg_temp.ok((select count(*) from public.fm_out) = 0, 'site reads no place register directly (RLS)');
select pg_temp.err('delete from public.fm_out where id > 0', 'permission denied', 'nobody writes the tables directly');
select pg_temp.err('select public.crm_fmcheckcalc(1)', 'permission denied', 'internal function is not callable');
reset role;
select set_config('request.uid', '', false);
