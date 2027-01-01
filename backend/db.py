"""Supabase database access.

Every query goes through PostgREST. The clients here share one pooled HTTP
client per process, so a warm instance reuses its TLS connection to Supabase
instead of opening a new one (and building new SSL contexts) on every request.

Only ``postgrest`` is imported here. Supabase Auth's admin client
(``supabase_auth``) is imported lazily by ``get_auth_admin``, the one place
that needs it, to keep it off the cold-start path. The full ``supabase``
package (storage, realtime, functions) is not a runtime dependency at all: it
would only add weight to the Vercel function bundle (#259).
"""

import os
import threading
from concurrent.futures import ThreadPoolExecutor

import httpx
from postgrest import SyncPostgrestClient, base_request_builder
from postgrest._sync import request_builder

# Type for a database client in route signatures.
Client = SyncPostgrestClient

# Well under the function's 60 s maxDuration (vercel.json): a hung database
# answers 503 database_unavailable (main.py) instead of the function being
# killed with no CORS headers. supabase-py's default is 120 s (#534).
_TIMEOUT = httpx.Timeout(15.0, connect=5.0)

# postgrest-py retries a GET that gets 503/520 or a dropped connection 3
# times, sleeping 1, 2 and 4 s in the worker thread: in an outage every
# request held a thread for 7 s and the instance stalled. One quick retry
# still covers a stale pooled connection (#534).
_RETRIES = 1
_RETRY_DELAY_SECONDS = 0.25
base_request_builder.MAX_RETRIES = _RETRIES
request_builder.get_retry_delay = lambda _attempt: _RETRY_DELAY_SECONDS

_lock = threading.RLock()
_http_client: httpx.Client | None = None
_service_client: SyncPostgrestClient | None = None
_auth_admin = None


def _shared_http_client() -> httpx.Client:
    global _http_client
    if _http_client is None:
        with _lock:
            if _http_client is None:
                _http_client = httpx.Client(
                    timeout=_TIMEOUT,
                    follow_redirects=True,
                    # HTTP/1.1 keep-alive pool, safe to share across the
                    # threadpool. retries=1 retries a failed connect only.
                    transport=httpx.HTTPTransport(
                        retries=1,
                        limits=httpx.Limits(
                            max_connections=50,
                            max_keepalive_connections=20,
                            keepalive_expiry=30,
                        ),
                    ),
                )
    return _http_client


def _supabase_url() -> str:
    url = os.getenv("SUPABASE_URL")
    if not url:
        raise RuntimeError("SUPABASE_URL must be set")
    return url.rstrip("/")


def _service_key() -> str:
    key = os.getenv("SUPABASE_SERVICE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set")
    return key


def _postgrest(api_key: str, bearer: str) -> SyncPostgrestClient:
    # Same headers supabase-py sends: the project key, and the JWT (or the key
    # itself for the service role) as the bearer token.
    return SyncPostgrestClient(
        f"{_supabase_url()}/rest/v1",
        headers={"apiKey": api_key, "Authorization": f"Bearer {bearer}"},
        http_client=_shared_http_client(),
    )


def get_service_db() -> SyncPostgrestClient:
    """Database client with the service role key (bypasses RLS).
    Use only for admin operations: background sync, invite generation, token storage by backend."""
    global _service_client
    if _service_client is None:
        key = _service_key()
        with _lock:
            if _service_client is None:
                _service_client = _postgrest(key, key)
    return _service_client


def get_user_db(user_jwt: str) -> SyncPostgrestClient:
    """Database client acting as the user (RLS applies). Cheap: no new
    connection, just the user's JWT on the shared pool."""
    anon_key = os.getenv("SUPABASE_ANON_KEY")
    if not anon_key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_ANON_KEY must be set")
    return _postgrest(anon_key, user_jwt)


def get_auth_admin():
    """Supabase Auth admin API client with the service role key (e.g. for
    deleting a user). Imported and built on first use only."""
    global _auth_admin
    if _auth_admin is None:
        from supabase_auth import SyncGoTrueAdminAPI

        key = _service_key()
        # Same URL and headers supabase-py's create_client gives its auth client.
        _auth_admin = SyncGoTrueAdminAPI(
            url=f"{_supabase_url()}/auth/v1",
            headers={"apiKey": key, "Authorization": f"Bearer {key}"},
        )
    return _auth_admin


# /startup runs 9 queries at once: 16 threads let only one or two app opens
# run together on an instance (#534). The threads mostly wait on the network.
_executor = ThreadPoolExecutor(max_workers=64, thread_name_prefix="db")


def run_concurrently(*calls):
    """Run independent blocking calls (e.g. queries) at the same time and
    return their results in order. Exceptions propagate to the caller."""
    futures = [_executor.submit(call) for call in calls]
    return [f.result() for f in futures]


def reset_clients() -> None:
    """Drop cached clients (tests, or after env changes)."""
    global _http_client, _service_client, _auth_admin
    with _lock:
        _http_client = None
        _service_client = None
        _auth_admin = None


# Keep get_db as an alias so existing code continues to work during migration
def get_db() -> SyncPostgrestClient:
    return get_service_db()
