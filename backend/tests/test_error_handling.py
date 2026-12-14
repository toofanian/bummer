"""Error responses the frontend can turn into friendly states (#236).

Every failure answers JSON with a machine-readable ``code`` and carries CORS
headers, so the browser can read it instead of reporting a CORS error.
"""

from unittest.mock import MagicMock

import httpx
import pytest
import requests
import spotipy.exceptions
from fastapi import APIRouter
from fastapi.testclient import TestClient

from main import app
from spotify_client import get_user_spotify

ORIGIN = "http://localhost:5173"

# Test-only routes that raise, so the global handlers can be exercised
# without depending on any one router's internals.
_boom = APIRouter()


@_boom.get("/__test__/crash")
def _crash():
    raise RuntimeError("secret internal detail")


@_boom.get("/__test__/db-down")
def _db_down():
    raise httpx.ConnectError("connection refused to db.internal")


app.include_router(_boom)

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def spotify():
    sp = MagicMock()
    app.dependency_overrides[get_user_spotify] = lambda: sp
    yield sp
    app.dependency_overrides.pop(get_user_spotify, None)


def _spotify_error(status, msg="raw spotify detail", reason=None, headers=None):
    return spotipy.exceptions.SpotifyException(
        http_status=status, code=-1, msg=msg, reason=reason, headers=headers
    )


@pytest.mark.parametrize("status", [500, 502, 503, 504])
def test_spotify_5xx_is_spotify_unavailable(spotify, status):
    spotify.next_track.side_effect = _spotify_error(status)
    res = client.post("/playback/next", headers={"Origin": ORIGIN})
    assert res.status_code == 502
    assert res.json()["code"] == "spotify_unavailable"
    assert "raw spotify detail" not in res.text
    assert res.headers.get("access-control-allow-origin") == ORIGIN


def test_spotipy_retry_exhaustion_is_spotify_unavailable(spotify):
    # spotipy raises a bare 429 (no reason, no Retry-After) once its 5xx
    # retries run out: Spotify is down, not rate-limiting.
    spotify.next_track.side_effect = _spotify_error(429, msg="Max Retries")
    res = client.post("/playback/next")
    assert res.status_code == 502
    assert res.json()["code"] == "spotify_unavailable"


def test_other_spotify_4xx_is_spotify_error(spotify):
    spotify.next_track.side_effect = _spotify_error(400)
    res = client.post("/playback/next")
    assert res.status_code == 502
    assert res.json() == {"detail": "Spotify API error", "code": "spotify_error"}


def test_spotify_401_asks_for_reconnect(spotify):
    # The access token was rejected (e.g. the user revoked the app in their
    # Spotify account): only reconnecting fixes it.
    spotify.next_track.side_effect = _spotify_error(401, msg="The access token expired")
    res = client.post("/playback/next", headers={"Origin": ORIGIN})
    assert res.status_code == 401
    assert res.json()["code"] == "spotify_reauth_required"
    assert res.headers.get("access-control-allow-origin") == ORIGIN


@pytest.mark.parametrize(
    "exc",
    [
        requests.exceptions.ConnectionError("Max retries exceeded"),
        requests.exceptions.ReadTimeout("Read timed out"),
    ],
)
def test_spotify_network_errors_are_spotify_unavailable(spotify, exc):
    spotify.next_track.side_effect = exc
    res = client.post("/playback/next", headers={"Origin": ORIGIN})
    assert res.status_code == 502
    assert res.json()["code"] == "spotify_unavailable"
    assert res.headers.get("access-control-allow-origin") == ORIGIN


def test_rate_limit_still_answers_503(spotify):
    spotify.next_track.side_effect = _spotify_error(
        429, reason="QUOTA_EXCEEDED", headers={"Retry-After": "30"}
    )
    res = client.post("/playback/next")
    assert res.status_code == 503
    assert res.json()["code"] == "spotify_quota_exceeded"


def test_unhandled_exception_is_json_500_with_cors():
    res = client.get("/__test__/crash", headers={"Origin": ORIGIN})
    assert res.status_code == 500
    assert res.json()["code"] == "server_error"
    assert "secret internal detail" not in res.text
    assert res.headers.get("access-control-allow-origin") == ORIGIN


def test_database_unreachable_is_503():
    res = client.get("/__test__/db-down", headers={"Origin": ORIGIN})
    assert res.status_code == 503
    assert res.json()["code"] == "database_unavailable"
    assert "db.internal" not in res.text
    assert res.headers.get("access-control-allow-origin") == ORIGIN
