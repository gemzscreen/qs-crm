#!/bin/bash
# Local database test: fresh database -> Supabase stub -> schema.sql twice (must be re-runnable) -> t_proc.sql -> t_roles.sql (v4.0) -> t_projects.sql (v4.1) -> t_term.sql (v4.2) -> t_prog.sql (v4.3) -> t_qty.sql (v4.4) -> t_po.sql (v4.4.1) -> t_val.sql (v4.5.0) -> t_cost.sql (v4.5.1) -> t_fm.sql (v4.6.0) ... -> t_pricing.sql (v5.0.0) -> t_buildups.sql (v5.1.0) -> t_tender_analysis.sql (v5.2.0) -> t_estimate.sql (v5.3.0)
#   PGHOST=/tmp/pg PGPORT=5433 PGUSER=postgres bash test/db/run.sh
set -eo pipefail
cd "$(dirname "$0")/../.."
DB=${TESTDB:-qscrm_test}
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB" 2>&1 | grep -v NOTICE || true
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/sb_stub.sql
for i in 1 2; do psql -q -v ON_ERROR_STOP=1 --single-transaction -d $DB -f supabase/schema.sql 2>&1 | { grep -v "NOTICE:.*skipping" || true; }; done
echo "schema.sql applied twice OK"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_proc.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_proc.sql: $(grep -c "^select pg_temp\." test/db/t_proc.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_roles.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_roles.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_roles.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_projects.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_projects.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_projects.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_term.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_term.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_term.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_prog.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_prog.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_prog.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_qty.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_qty.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_qty.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_po.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_po.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_po.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_val.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_val.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_val.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_cost.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_cost.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_cost.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_fm.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_fm.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_fm.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_fm_claims.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_fm_claims.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_fm_claims.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_fm_week.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_fm_week.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_fm_week.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_fm_store.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_fm_store.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_fm_store.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_fm_claims_moe.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_fm_claims_moe.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_fm_claims_moe.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_occm_price.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_occm_price.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_occm_price.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_jira.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_jira.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_jira.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_pricing.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_pricing.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_pricing.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_buildups.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_buildups.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_buildups.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_tender_analysis.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_tender_analysis.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_tender_analysis.sql) checks passed"
psql -q -v ON_ERROR_STOP=1 -d $DB -f test/db/t_estimate.sql 2>&1 >/dev/null | sed "s/^psql:[^ ]* NOTICE:  //"
echo "test/db/t_estimate.sql: $(grep -c "^select pg_temp\.\(ok\|err\)" test/db/t_estimate.sql) checks passed"
# v5.1.0: the file must re-run on a database that is in use (every role present, Pricing viewers included, rate library loaded)
psql -q -v ON_ERROR_STOP=1 --single-transaction -d $DB -f supabase/schema.sql 2>&1 | { grep -v "NOTICE:.*skipping" || true; }
echo "schema.sql re-applied on the used database OK"
