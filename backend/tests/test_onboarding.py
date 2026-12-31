"""Tests for the onboarding wizard endpoints (#239)."""

import logging
from unittest.mock import MagicMock, patch

import pytest
import requests
import spotipy
from fastapi.testclient import TestClient

from auth_middleware import get_current_user
from main import app

client = TestClient(app, follow_redirects=False)

CLIENT_ID = "0123456789abcdef0123456789abcdef"
PROD_REDIRECT = "https://thedeathofshuffle.com/auth/spotify/callback"


@pytest.fixture(autouse=True)
def signed_in():
    async def mock_user():
        return {"user_id": "user-123", "token": "fake-jwt"}

    app.dependency_overrides[get_current_user] = mock_user
    yield
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def no_rate_limit():
    from routers.onboarding import limiter

    limiter.enabled = False
    yield
    limiter.enabled = True


def _spotify_response(status, body="", location=None):
    resp = MagicMock()
    resp.status_code = status
    resp.text = body
    resp.headers = {"Location": location} if location else {}
    return resp


# --- POST /onboarding/check-client-id ---


def _check(client_id=CLIENT_ID, redirect_uri=PROD_REDIRECT):
    return client.post(
        "/onboarding/check-client-id",
        json={"client_id": client_id, "redirect_uri": redirect_uri},
    )


def test_check_client_id_ok_when_spotify_redirects_to_login():
    with patch("routers.onboarding.requests.get") as get:
        get.return_value = _spotify_response(
            303, location="https://accounts.spotify.com/login?continue=x"
        )
        response = _check()
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    # Asks Spotify's authorize page about this exact client and redirect URI,
    # without following the redirect into the login page.
    args, kwargs = get.call_args
    assert args[0] == "https://accounts.spotify.com/authorize"
    assert kwargs["params"]["client_id"] == CLIENT_ID
    assert kwargs["params"]["redirect_uri"] == PROD_REDIRECT
    assert kwargs["params"]["response_type"] == "code"
    assert kwargs["allow_redirects"] is False
    assert kwargs["timeout"] <= 10


def test_check_client_id_invalid_client():
    with patch("routers.onboarding.requests.get") as get:
        get.return_value = _spotify_response(
            400, "<html><body>INVALID_CLIENT: Invalid client</body></html>"
        )
        response = _check()
    assert response.json() == {"status": "invalid_client"}


def test_check_client_id_redirect_uri_not_registered():
    with patch("routers.onboarding.requests.get") as get:
        get.return_value = _spotify_response(
            400, "<html>INVALID_CLIENT: Invalid redirect URI</html>"
        )
        response = _check()
    assert response.json() == {"status": "redirect_mismatch"}


def test_check_client_id_unverified_on_unexpected_answer():
    with patch("routers.onboarding.requests.get") as get:
        get.return_value = _spotify_response(500, "oops")
        response = _check()
    assert response.json() == {"status": "unverified"}


def test_check_client_id_unverified_on_network_error():
    with patch("routers.onboarding.requests.get") as get:
        get.side_effect = requests.ConnectionError("boom")
        response = _check()
    assert response.status_code == 200
    assert response.json() == {"status": "unverified"}


@pytest.mark.parametrize(
    "bad_id",
    ["", "short", "0123456789abcdef0123456789abcdeg", CLIENT_ID + "0", "x" * 32],
)
def test_check_client_id_rejects_malformed_ids_without_calling_spotify(bad_id):
    with patch("routers.onboarding.requests.get") as get:
        response = _check(client_id=bad_id)
    assert response.status_code == 422
    get.assert_not_called()


@pytest.mark.parametrize(
    "redirect_uri",
    [
        PROD_REDIRECT,
        "https://staging.thedeathofshuffle.com/auth/spotify/callback",
        "https://thedeathofshuffle.com/api/auth/callback-proxy",
        "http://127.0.0.1:5173/auth/spotify/callback",
        "http://localhost:5173/auth/spotify/callback",
    ],
)
def test_check_client_id_accepts_bummer_redirect_uris(redirect_uri):
    with patch("routers.onboarding.requests.get") as get:
        get.return_value = _spotify_response(302, location="https://x")
        response = _check(redirect_uri=redirect_uri)
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize(
    "redirect_uri",
    [
        "https://evil.example.com/auth/spotify/callback",
        "https://thedeathofshuffle.com.evil.com/auth/spotify/callback",
        "http://thedeathofshuffle.com/auth/spotify/callback",
        "https://thedeathofshuffle.com/somewhere-else",
    ],
)
def test_check_client_id_refuses_foreign_redirect_uris(redirect_uri):
    with patch("routers.onboarding.requests.get") as get:
        response = _check(redirect_uri=redirect_uri)
    assert response.status_code == 422
    get.assert_not_called()


def test_check_client_id_never_logs_the_client_id(caplog):
    caplog.set_level(logging.DEBUG)
    with patch("routers.onboarding.requests.get") as get:
        get.side_effect = requests.ConnectionError(f"failed for {CLIENT_ID}")
        _check()
    assert CLIENT_ID not in caplog.text


def test_check_client_id_requires_auth():
    app.dependency_overrides.clear()
    response = _check()
    assert response.status_code in (401, 403)


# --- GET /onboarding/test-connection ---


def _spotify_exc(status, msg="error"):
    return spotipy.SpotifyException(status, -1, msg)


def test_connection_ok_reports_profile_and_album_count():
    sp = MagicMock()
    sp.current_user.return_value = {"display_name": "Alex", "id": "alex123"}
    sp.current_user_saved_albums.return_value = {"total": 1234, "items": []}
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.status_code == 200
    assert response.json() == {
        "ok": True,
        "display_name": "Alex",
        "saved_albums": 1234,
    }
    sp.current_user_saved_albums.assert_called_once_with(limit=1)


def test_connection_falls_back_to_user_id_without_display_name():
    sp = MagicMock()
    sp.current_user.return_value = {"display_name": None, "id": "alex123"}
    sp.current_user_saved_albums.return_value = {"total": 0}
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.json()["display_name"] == "alex123"


def test_connection_403_means_account_not_allowed():
    sp = MagicMock()
    sp.current_user.side_effect = _spotify_exc(
        403, "Check settings on developer.spotify.com/dashboard"
    )
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.status_code == 200
    assert response.json() == {"ok": False, "code": "account_not_allowed"}


def test_connection_other_spotify_error():
    sp = MagicMock()
    sp.current_user.side_effect = _spotify_exc(500)
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.json() == {"ok": False, "code": "spotify_error"}


def test_connection_rate_limit_goes_to_the_shared_handler():
    sp = MagicMock()
    sp.current_user.side_effect = spotipy.SpotifyException(
        429, -1, "limited", headers={"Retry-After": "30"}
    )
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.status_code == 503
    assert response.json()["code"] == "spotify_rate_limited"


def test_connection_network_error():
    sp = MagicMock()
    sp.current_user.side_effect = requests.ConnectionError("down")
    with (
        patch("routers.onboarding.get_service_db"),
        patch("routers.onboarding.get_spotify_for_user", return_value=sp),
    ):
        response = client.get("/onboarding/test-connection")
    assert response.json() == {"ok": False, "code": "spotify_error"}


# --- /onboarding/progress ---


def test_get_progress_returns_saved_step():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {
            "step": "redirect",
            "client_id": None,
            "updated_at": "2026-12-14T07:00:00+00:00",
        }
    ]
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.get("/onboarding/progress")
    assert response.status_code == 200
    assert response.json() == {
        "step": "redirect",
        "client_id": None,
        "updated_at": "2026-12-14T07:00:00+00:00",
    }
    db.table.assert_called_with("onboarding_progress")
    db.table.return_value.select.return_value.eq.assert_called_with(
        "user_id", "user-123"
    )


def test_get_progress_empty():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.get("/onboarding/progress")
    assert response.json() == {"step": None, "client_id": None, "updated_at": None}


def test_get_progress_survives_missing_table():
    """Before the migration is applied the wizard still works (local progress only)."""
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.side_effect = (
        Exception('relation "onboarding_progress" does not exist')
    )
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.get("/onboarding/progress")
    assert response.status_code == 200
    assert response.json()["step"] is None


def test_put_progress_upserts_for_current_user():
    db = MagicMock()
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.put(
            "/onboarding/progress", json={"step": "client_id", "client_id": CLIENT_ID}
        )
    assert response.status_code == 200
    assert response.json() == {"saved": True}
    row = db.table.return_value.upsert.call_args[0][0]
    assert row["user_id"] == "user-123"
    assert row["step"] == "client_id"
    assert row["client_id"] == CLIENT_ID
    assert "updated_at" in row


def test_put_progress_takes_the_one_screen_form_step_and_the_old_names():
    db = MagicMock()
    with patch("routers.onboarding.get_service_db", return_value=db):
        for step in ("create", "details", "redirect", "save", "test"):
            response = client.put("/onboarding/progress", json={"step": step})
            assert response.status_code == 200, step


def test_put_progress_rejects_unknown_step():
    db = MagicMock()
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.put("/onboarding/progress", json={"step": "hacked"})
    assert response.status_code == 422
    db.table.assert_not_called()


def test_put_progress_rejects_malformed_client_id():
    db = MagicMock()
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.put(
            "/onboarding/progress", json={"step": "client_id", "client_id": "nope"}
        )
    assert response.status_code == 422


def test_put_progress_survives_missing_table():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.side_effect = Exception("nope")
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.put("/onboarding/progress", json={"step": "why"})
    assert response.status_code == 200
    assert response.json() == {"saved": False}


def test_delete_progress():
    db = MagicMock()
    with patch("routers.onboarding.get_service_db", return_value=db):
        response = client.delete("/onboarding/progress")
    assert response.status_code == 200
    db.table.return_value.delete.return_value.eq.assert_called_with(
        "user_id", "user-123"
    )


def test_progress_requires_auth():
    app.dependency_overrides.clear()
    assert client.get("/onboarding/progress").status_code in (401, 403)
    assert client.put("/onboarding/progress", json={"step": "why"}).status_code in (
        401,
        403,
    )
