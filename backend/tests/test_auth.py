from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from auth_middleware import get_current_user
from main import app

client = TestClient(app, follow_redirects=False)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert "sha" in response.json()


def test_health_reports_deployed_sha(monkeypatch):
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", "abc123")
    response = client.get("/health")
    assert response.json() == {"status": "ok", "sha": "abc123"}


def test_health_sha_unknown_outside_vercel(monkeypatch):
    monkeypatch.delenv("VERCEL_GIT_COMMIT_SHA", raising=False)
    response = client.get("/health")
    assert response.json() == {"status": "ok", "sha": "unknown"}


# --- redeem-invite tests ---
# Original validation tests removed — invite code check bypassed (issue #79).
# See git history for the original tests if re-enabling.


# --- redeem-invite bypass tests (issue #79) ---


def test_redeem_invite_bypassed_always_succeeds():
    """Invite code validation is bypassed — any code should succeed without DB."""
    response = client.post(
        "/auth/redeem-invite",
        json={"invite_code": "ANYTHING"},
    )
    assert response.status_code == 200
    assert "redeemed" in response.json()["message"].lower()


def test_redeem_invite_bypassed_no_db_call():
    """Bypassed endpoint should not touch the database at all."""
    mock_db = MagicMock()
    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.post(
            "/auth/redeem-invite",
            json={"invite_code": "ANYTHING"},
        )
    assert response.status_code == 200
    mock_db.table.assert_not_called()


# --- spotify-token tests ---


def _override_current_user():
    async def mock_user():
        return {"user_id": "user-123", "token": "fake-jwt"}

    app.dependency_overrides[get_current_user] = mock_user


def _clear_overrides():
    app.dependency_overrides.clear()


def test_store_spotify_token():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock()

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.post(
            "/auth/spotify-token",
            json={
                "access_token": "sp-access",
                "refresh_token": "sp-refresh",
                "expires_in": 3600,
                "client_id": "0123456789abcdef0123456789abcdef",
            },
        )

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    mock_db.table.return_value.upsert.assert_called_once()
    _clear_overrides()


def test_delete_spotify_token():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.delete.return_value.eq.return_value.execute.return_value = MagicMock()

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.delete("/auth/spotify-token")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    mock_db.table.return_value.delete.assert_called_once()
    _clear_overrides()


# --- spotify-status tests ---


def test_spotify_status_no_credentials():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.get("/auth/spotify-status")

    assert response.status_code == 200
    assert response.json() == {"has_credentials": False, "client_id": None}
    _clear_overrides()


def test_spotify_status_with_credentials():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {"user_id": "user-123", "client_id": "my-spotify-cid"}
    ]

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.get("/auth/spotify-status")

    assert response.status_code == 200
    assert response.json() == {
        "has_credentials": True,
        "client_id": "my-spotify-cid",
    }
    _clear_overrides()


def test_spotify_status_requires_auth():
    # No override — missing Authorization header should be rejected
    response = client.get("/auth/spotify-status")
    assert response.status_code in (401, 403, 422)


# --- delete-account tests ---


def _delete_account_db():
    db = MagicMock()
    db.rpc.return_value.execute.return_value = MagicMock(data=None)
    return db


def test_delete_account_wipes_data_in_one_call_then_the_auth_user():
    """#537: one database function deletes every row, all or nothing."""
    _override_current_user()
    db = _delete_account_db()
    admin = MagicMock()
    order = MagicMock()
    order.attach_mock(db.rpc, "rpc")
    order.attach_mock(admin.delete_user, "delete_user")

    with (
        patch("routers.auth.get_service_db", return_value=db),
        patch("routers.auth.get_auth_admin", return_value=admin),
    ):
        response = client.delete("/auth/account")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    db.rpc.assert_called_once_with("delete_user_data", {"target": "user-123"})
    db.table.assert_not_called()  # no table-by-table deletes
    admin.delete_user.assert_called_once_with("user-123")
    assert [c[0] for c in order.mock_calls if c[0] in ("rpc", "delete_user")] == [
        "rpc",
        "delete_user",
    ]
    _clear_overrides()


def test_delete_account_keeps_the_auth_user_if_data_deletion_fails():
    """A failure leaves the account whole, so trying again starts clean."""
    _override_current_user()
    db = _delete_account_db()
    db.rpc.return_value.execute.side_effect = Exception("timeout")
    admin = MagicMock()

    with (
        patch("routers.auth.get_service_db", return_value=db),
        patch("routers.auth.get_auth_admin", return_value=admin),
    ):
        response = client.delete("/auth/account")

    assert response.status_code >= 500
    admin.delete_user.assert_not_called()
    _clear_overrides()


def test_delete_account_requires_auth():
    response = client.delete("/auth/account")
    assert response.status_code in (401, 403, 422)


# --- expires_in validation (M9) ---


def test_store_spotify_token_rejects_zero_expires_in():
    _override_current_user()
    response = client.post(
        "/auth/spotify-token",
        json={
            "access_token": "sp-access",
            "refresh_token": "sp-refresh",
            "expires_in": 0,
            "client_id": "0123456789abcdef0123456789abcdef",
        },
    )
    assert response.status_code == 422
    _clear_overrides()


def test_store_spotify_token_rejects_negative_expires_in():
    _override_current_user()
    response = client.post(
        "/auth/spotify-token",
        json={
            "access_token": "sp-access",
            "refresh_token": "sp-refresh",
            "expires_in": -100,
            "client_id": "0123456789abcdef0123456789abcdef",
        },
    )
    assert response.status_code == 422
    _clear_overrides()


def test_store_spotify_token_rejects_excessive_expires_in():
    _override_current_user()
    response = client.post(
        "/auth/spotify-token",
        json={
            "access_token": "sp-access",
            "refresh_token": "sp-refresh",
            "expires_in": 7201,
            "client_id": "0123456789abcdef0123456789abcdef",
        },
    )
    assert response.status_code == 422
    _clear_overrides()


def test_store_spotify_token_accepts_valid_expires_in():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock()

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.post(
            "/auth/spotify-token",
            json={
                "access_token": "sp-access",
                "refresh_token": "sp-refresh",
                "expires_in": 3600,
                "client_id": "0123456789abcdef0123456789abcdef",
            },
        )
    assert response.status_code == 200
    _clear_overrides()


def test_store_spotify_token_accepts_max_expires_in():
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock()

    with patch("routers.auth.get_service_db", return_value=mock_db):
        response = client.post(
            "/auth/spotify-token",
            json={
                "access_token": "sp-access",
                "refresh_token": "sp-refresh",
                "expires_in": 7200,
                "client_id": "0123456789abcdef0123456789abcdef",
            },
        )
    assert response.status_code == 200
    _clear_overrides()


# --- refresh-spotify-token tests (M2: server-side token refresh) ---


def test_refresh_spotify_token_returns_new_access_token():
    """POST /auth/refresh-spotify-token should refresh via backend and return new token."""
    _override_current_user()
    mock_db = MagicMock()
    # get_spotify_for_user internally refreshes if expired
    mock_spotify = MagicMock()
    # After refresh, reading back the token
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {"access_token": "new-sp-access", "expires_at": "2026-05-01T12:00:00+00:00"}
    ]

    with (
        patch("routers.auth.get_service_db", return_value=mock_db),
        patch("routers.auth.get_spotify_for_user", return_value=mock_spotify),
    ):
        response = client.post("/auth/refresh-spotify-token")

    assert response.status_code == 200
    data = response.json()
    assert data["access_token"] == "new-sp-access"
    assert data["expires_at"] == "2026-05-01T12:00:00+00:00"
    _clear_overrides()


def test_refresh_spotify_token_returns_401_when_no_credentials():
    """POST /auth/refresh-spotify-token should 401 if no tokens stored."""
    _override_current_user()
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []
    mock_spotify = MagicMock()

    with (
        patch("routers.auth.get_service_db", return_value=mock_db),
        patch("routers.auth.get_spotify_for_user", return_value=mock_spotify),
    ):
        response = client.post("/auth/refresh-spotify-token")

    assert response.status_code == 401
    assert "No Spotify credentials" in response.json()["detail"]
    assert response.json()["code"] == "spotify_reauth_required"
    _clear_overrides()


def test_refresh_spotify_token_requires_auth():
    """POST /auth/refresh-spotify-token should require authentication."""
    response = client.post("/auth/refresh-spotify-token")
    assert response.status_code in (401, 403, 422)


def test_delete_account_rate_limited():
    _override_current_user()
    mock_db = _delete_account_db()
    mock_db.auth.admin.delete_user.return_value = MagicMock()

    # Reset the limiter state so this test is deterministic regardless of
    # earlier tests hitting /auth/account.
    from routers.auth import limiter as _auth_limiter

    _auth_limiter.reset()

    with (
        patch("routers.auth.get_service_db", return_value=mock_db),
        patch("routers.auth.get_auth_admin", return_value=mock_db.auth.admin),
    ):
        responses = [client.delete("/auth/account") for _ in range(5)]

    statuses = [r.status_code for r in responses]
    # The limit is 3/hour; at least one of the later requests must be throttled.
    assert 429 in statuses, f"expected rate limit, got {statuses}"
    _auth_limiter.reset()
    _clear_overrides()


def test_account_data_deletion_covers_every_user_table():
    """The table list lives in the database now (#537): delete_user_data
    finds every public table with a user_id itself, and
    supabase/tests/delete_user_data_test.sql fills and checks each one."""
    from pathlib import Path

    root = Path(__file__).resolve().parents[2] / "supabase"
    migration = next(root.glob("migrations/*_delete_user_data.sql")).read_text()
    assert "attname = 'user_id'" in migration
    runner = (root / "tests" / "run_rls_tests.sh").read_text()
    assert "delete_user_data_test.sql" in runner
