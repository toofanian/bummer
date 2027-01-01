"""Fail fast when Supabase or Spotify is slow or down (#534).

Load tested locally with injected faults: a Supabase hang held requests for
the database client's 120 s timeout (Vercel ends the function at 60 s, with
no CORS headers); a Supabase outage made every GET sleep 1 + 2 + 4 s in
postgrest-py's retries; and a slow Spotify took every worker thread, so
routes that never call Spotify waited 30 to 55 s.
"""

import json
import time
from pathlib import Path
from unittest.mock import patch

import anyio.to_thread
import httpx
import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

import db as db_module
from main import app

ENV = {
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_SERVICE_KEY": "service-key-123",
    "SUPABASE_ANON_KEY": "anon-key-456",
}


@pytest.fixture(autouse=True)
def _fresh_clients():
    db_module.reset_clients()
    yield
    db_module.reset_clients()


def _max_duration() -> int:
    config = json.loads(
        (Path(__file__).resolve().parents[2] / "vercel.json").read_text()
    )
    return config["functions"]["api/index.py"]["maxDuration"]


def test_database_timeout_ends_well_before_the_function_does():
    with patch.dict("os.environ", ENV):
        timeout = db_module._shared_http_client().timeout
    assert timeout.read is not None and timeout.read <= 15
    assert timeout.read * 2 < _max_duration()
    assert timeout.connect is not None and timeout.connect <= 5


def test_an_unavailable_database_is_retried_once_quickly():
    attempts = []

    def unavailable(request):
        attempts.append(request)
        return httpx.Response(503, json={"message": "unavailable"})

    mock = httpx.Client(transport=httpx.MockTransport(unavailable))
    with (
        patch.dict("os.environ", ENV),
        patch.object(db_module, "_shared_http_client", lambda: mock),
    ):
        client = db_module.get_service_db()
        started = time.monotonic()
        with pytest.raises(APIError):
            client.table("tags").select("id").execute()
        elapsed = time.monotonic() - started

    assert len(attempts) == 2
    assert elapsed < 1.0


def test_query_pool_runs_several_app_opens_at_once():
    # /startup runs 9 queries at once; 16 threads let only one or two opens
    # run together per instance.
    assert db_module._executor._max_workers >= 64


def test_worker_threads_are_not_all_taken_by_slow_upstream_calls():
    async def tokens():
        return anyio.to_thread.current_default_thread_limiter().total_tokens

    with TestClient(app) as client:
        client.get("/health")
        assert client.portal.call(tokens) >= 100


@pytest.mark.parametrize(
    "write",
    [
        lambda c: c.table("tags").insert({"name": "x"}),
        lambda c: c.table("tags").upsert({"id": "t", "name": "x"}),
        lambda c: c.table("tags").update({"name": "x"}).eq("id", "t"),
        lambda c: c.table("tags").delete().eq("id", "t"),
        lambda c: c.rpc("album_listen_counts", {"p_user_id": "u"}),
    ],
)
def test_writes_are_never_retried(write):
    # A write that reached the database may have been applied even if the
    # answer was a 503, so only reads are retried.
    attempts = []

    def unavailable(request):
        attempts.append(request)
        return httpx.Response(503, json={"message": "unavailable"})

    mock = httpx.Client(transport=httpx.MockTransport(unavailable))
    with (
        patch.dict("os.environ", ENV),
        patch.object(db_module, "_shared_http_client", lambda: mock),
    ):
        with pytest.raises(APIError):
            write(db_module.get_service_db()).execute()

    assert len(attempts) == 1
