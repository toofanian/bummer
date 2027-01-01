#!/usr/bin/env bash
# Run the RLS regression checks against a throwaway local Postgres.
# Usage: supabase/tests/run_rls_tests.sh   (needs initdb/pg_ctl/psql on PATH
# or PG_BIN pointing at them). Never point this at the shared database.
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/lib_test_db.sh"
start_test_db
load_schema
"${psql[@]}" -f "$here/rls_security_test.sql"
"${psql[@]}" -f "$here/limits_test.sql"
"${psql[@]}" -f "$here/unique_names_test.sql"
"${psql[@]}" -f "$here/usage_stats_test.sql"
echo "RLS tests passed"
