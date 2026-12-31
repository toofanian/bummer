# Shared by run_rls_tests.sh and run_isolation_tests.sh: start a throwaway
# local Postgres and load the public schema plus every migration into it.
# Never point any of this at the shared database.
#
# Source it, then call start_test_db and load_schema. Sets $tmp (removed on
# exit), $bin and the psql array. Postgres refuses to run as root, so a root
# shell (some cloud containers) runs the server as the postgres user.

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
migrations="$here/../migrations"
bin="${PG_BIN:-$(dirname "$(command -v pg_ctl || ls /usr/lib/postgresql/*/bin/pg_ctl | tail -1)")}"
tmp="$(mktemp -d)"
chmod 755 "$tmp"

as_pg() {
  if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi
}

_stop_test_db() {
  as_pg "$bin/pg_ctl" -D "$tmp/data" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$tmp"
}

start_test_db() {
  trap '_stop_test_db' EXIT
  if [ "$(id -u)" = 0 ]; then chown postgres "$tmp"; fi
  as_pg "$bin/initdb" -D "$tmp/data" -A trust -U postgres >/dev/null
  as_pg "$bin/pg_ctl" -D "$tmp/data" -o "-k $tmp -c listen_addresses=''" -l "$tmp/log" start >/dev/null
  psql=("$bin/psql" -h "$tmp" -U postgres -d postgres -q -v ON_ERROR_STOP=1)
}

load_schema() {
  "${psql[@]}" -f "$here/rls_fixture.sql"
  # Baseline public schema: tables, the trigger function and policies only.
  python3 - "$migrations/20260411000000_remote_schema.sql" > "$tmp/baseline.sql" <<'PY'
import re, sys
sql = open(sys.argv[1]).read()
# Split on statement-ending semicolons, ignoring those inside $$ bodies.
stmts, cur, in_dollar = [], [], False
for line in sql.splitlines():
    if line.count("$$") % 2:
        in_dollar = not in_dollar
    cur.append(line)
    if not in_dollar and line.rstrip().endswith(";"):
        stmts.append("\n".join(cur).rstrip().rstrip(";"))
        cur = []
keep = []
for s in stmts:
    body = "\n".join(l for l in s.splitlines() if not l.startswith("--")).strip()
    if re.match(r"(CREATE TABLE|CREATE FUNCTION|CREATE POLICY|CREATE TRIGGER|ALTER TABLE( ONLY)?) public\.", body) \
       or re.match(r"CREATE (POLICY|TRIGGER) \S+ (AFTER \w+ )?ON public\.", body):
        if "invite_codes" in body and "FOREIGN KEY" in body:
            continue
        keep.append(body + ";")
print("\n".join(keep))
PY
  "${psql[@]}" -f "$tmp/baseline.sql"
  for f in "$migrations"/2026*.sql; do
    case "$(basename "$f")" in 20260411000000_*) continue ;; esac
    "${psql[@]}" -f "$f"
  done
}
