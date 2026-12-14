import subprocess
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

import db as db_module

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


def _request_headers(client, table="albums"):
    """Headers a query on `client` would send, without sending it."""
    builder = client.table(table).select("id")
    return builder.request.headers, str(builder.request.path)


def test_service_db_uses_service_role_key():
    """get_db must use SUPABASE_SERVICE_KEY (service role) to bypass RLS."""
    with patch.dict("os.environ", ENV):
        client = db_module.get_db()
    headers, path = _request_headers(client)
    assert headers["apikey"] == "service-key-123"
    assert headers["authorization"] == "Bearer service-key-123"
    assert path == "https://example.supabase.co/rest/v1/albums"


def test_service_db_is_a_singleton():
    with patch.dict("os.environ", ENV):
        assert db_module.get_service_db() is db_module.get_service_db()


def test_service_db_requires_env():
    with patch.dict("os.environ", {"SUPABASE_URL": ""}, clear=True):
        with pytest.raises(RuntimeError):
            db_module.get_service_db()


def test_user_db_sends_the_users_jwt_with_the_anon_key():
    with patch.dict("os.environ", ENV):
        client = db_module.get_user_db("user-jwt")
    headers, path = _request_headers(client)
    assert headers["apikey"] == "anon-key-456"
    assert headers["authorization"] == "Bearer user-jwt"
    assert path == "https://example.supabase.co/rest/v1/albums"


def test_user_clients_share_one_connection_pool():
    """A new client per request used to mean a new TLS connection per request."""
    with patch.dict("os.environ", ENV):
        a = db_module.get_user_db("jwt-a")
        b = db_module.get_user_db("jwt-b")
        service = db_module.get_service_db()
    assert a.session is b.session
    assert a.session is service.session


def test_user_clients_keep_their_own_jwt():
    with patch.dict("os.environ", ENV):
        a = db_module.get_user_db("jwt-a")
        b = db_module.get_user_db("jwt-b")
    assert _request_headers(a)[0]["authorization"] == "Bearer jwt-a"
    assert _request_headers(b)[0]["authorization"] == "Bearer jwt-b"


def test_user_db_does_not_build_a_supabase_client():
    with (
        patch.dict("os.environ", ENV),
        patch("supabase.create_client") as create_client,
    ):
        db_module.get_user_db("jwt")
        db_module.get_service_db()
    create_client.assert_not_called()


def test_service_admin_is_the_full_supabase_client_built_lazily():
    fake = MagicMock()
    with (
        patch.dict("os.environ", ENV),
        patch("supabase.create_client", return_value=fake) as create_client,
    ):
        assert db_module.get_service_admin() is fake
        assert db_module.get_service_admin() is fake
    create_client.assert_called_once_with(
        "https://example.supabase.co", "service-key-123"
    )


def test_request_path_does_not_import_the_supabase_package():
    """`supabase` pulls in storage, realtime and auth clients; importing it on
    every cold start costs hundreds of ms that a request never uses."""
    backend = Path(__file__).resolve().parent.parent
    code = (
        "import sys; import main; "
        "bad = sorted(m for m in sys.modules if m.split('.')[0] in "
        "('supabase', 'storage3', 'realtime', 'supabase_auth', 'supabase_functions')); "
        "print(','.join(bad)); sys.exit(1 if bad else 0)"
    )
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=backend,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, f"imported: {result.stdout} {result.stderr}"


def test_run_concurrently_returns_results_in_order_and_propagates_errors():
    assert db_module.run_concurrently(lambda: 1, lambda: 2) == [1, 2]

    def boom():
        raise ValueError("x")

    with pytest.raises(ValueError):
        db_module.run_concurrently(lambda: 1, boom)
