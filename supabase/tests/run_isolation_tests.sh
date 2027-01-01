#!/usr/bin/env bash
# Many-user isolation tests: the real backend, the real PostgREST and a
# throwaway local Postgres with every migration, signed in as many users at
# once (backend/tests/isolation/). Never point this at the shared database.
#
# Usage: supabase/tests/run_isolation_tests.sh [pytest args]
# Needs initdb/pg_ctl/psql (or PG_BIN) and a PostgREST binary: POSTGREST, or
# `postgrest` on PATH, or it downloads the version Supabase runs.
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/lib_test_db.sh"
repo="$(cd "$here/../.." && pwd)"
python="${PYTHON:-$repo/backend/.venv/bin/python}"
[ -x "$python" ] || python="$(command -v python3)"
postgrest_version="v12.2.3"

postgrest="${POSTGREST:-$(command -v postgrest || true)}"
if [ -z "$postgrest" ]; then
  curl -sSfL "https://github.com/PostgREST/postgrest/releases/download/$postgrest_version/postgrest-$postgrest_version-linux-static-x64.tar.xz" \
    | tar -xJ -C "$tmp"
  postgrest="$tmp/postgrest"
fi

start_test_db
load_schema

# One signing key for the run: PostgREST checks request JWTs against it and
# the tests sign their users' tokens (and the service key) with it.
"$python" - "$tmp" <<'PY'
import json, sys
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm
key = ec.generate_private_key(ec.SECP256R1())
out = sys.argv[1]
open(f"{out}/jwt_key.pem", "wb").write(key.private_bytes(
    serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption()))
jwk = json.loads(ECAlgorithm.to_jwk(key.public_key()))
jwk.update({"kid": "test", "alg": "ES256", "use": "sig"})
open(f"{out}/jwks.json", "w").write(json.dumps({"keys": [jwk]}))
PY

port="$("$python" -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
cat > "$tmp/postgrest.conf" <<CONF
db-uri = "postgres://authenticator@/postgres?host=$tmp"
db-schemas = "public"
db-anon-role = "anon"
db-pool = 20
jwt-secret = "@$tmp/jwks.json"
jwt-aud = "authenticated"
server-host = "127.0.0.1"
server-port = $port
log-level = "crit"
CONF
"$postgrest" "$tmp/postgrest.conf" >"$tmp/postgrest.log" 2>&1 &
pgrst_pid=$!
trap 'kill $pgrst_pid 2>/dev/null || true; _stop_test_db' EXIT
for _ in $(seq 1 50); do
  curl -sf "http://127.0.0.1:$port/" >/dev/null 2>&1 && break
  sleep 0.2
done
curl -sf "http://127.0.0.1:$port/" >/dev/null || { cat "$tmp/postgrest.log"; exit 1; }

export ISOLATION_POSTGREST_URL="http://127.0.0.1:$port"
export ISOLATION_JWT_KEY="$tmp/jwt_key.pem"
export ISOLATION_PG_HOST="$tmp"
export ISOLATION_PSQL="$bin/psql"
"$python" -m pytest "$repo/backend/tests/isolation" -p no:cacheprovider -q "$@"
