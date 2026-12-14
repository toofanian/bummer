"""Per-instance reuse in spotify_client: the access-token cache and the shared
HTTP session (issue #234)."""

import gc
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import spotipy
from fastapi.testclient import TestClient

import spotify_client
from auth_middleware import get_current_user
from main import app

T0 = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)


def _db(access_token="tok-1", expires_in=timedelta(hours=1), now=T0):
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {
            "access_token": access_token,
            "refresh_token": "AQ-refresh",
            "client_id": "cid",
            "expires_at": (now + expires_in).isoformat(),
        }
    ]
    return db


def _token_queries(db):
    return db.table.return_value.select.return_value.eq.return_value.execute.call_count


def _auth_of(sp):
    return sp._auth


# --- access-token cache ---


def test_second_lookup_skips_the_database():
    db = _db()
    with patch("spotify_client._now", return_value=T0):
        first = spotify_client.get_spotify_for_user("u1", db)
        second = spotify_client.get_spotify_for_user("u1", db)
    assert _token_queries(db) == 1
    assert _auth_of(first) == _auth_of(second) == "tok-1"


def test_cache_is_per_user():
    db_a, db_b = _db("tok-a"), _db("tok-b")
    with patch("spotify_client._now", return_value=T0):
        a = spotify_client.get_spotify_for_user("ua", db_a)
        b = spotify_client.get_spotify_for_user("ub", db_b)
    assert (_auth_of(a), _auth_of(b)) == ("tok-a", "tok-b")


def test_cached_token_is_rechecked_after_the_ttl():
    """Bounds how long another instance's reconnect/disconnect goes unseen."""
    db = _db(expires_in=timedelta(hours=1))
    with patch("spotify_client._now", return_value=T0):
        spotify_client.get_spotify_for_user("u1", db)
    later = T0 + spotify_client.TOKEN_CACHE_TTL + timedelta(seconds=1)
    with patch("spotify_client._now", return_value=later):
        spotify_client.get_spotify_for_user("u1", db)
    assert _token_queries(db) == 2


def test_cache_never_outlives_the_refresh_window():
    """A token 6 minutes from expiry is fresh now but due for refresh in 1
    minute: the cache must not hand it out past that point."""
    db = _db(expires_in=timedelta(minutes=6))
    refreshed = MagicMock(ok=True)
    refreshed.json.return_value = {"access_token": "tok-new", "expires_in": 3600}
    with patch("spotify_client._now", return_value=T0):
        spotify_client.get_spotify_for_user("u1", db)
    with (
        patch("spotify_client._now", return_value=T0 + timedelta(minutes=2)),
        patch("spotify_client.requests.post", return_value=refreshed) as post,
    ):
        sp = spotify_client.get_spotify_for_user("u1", db)
    post.assert_called_once()
    assert _auth_of(sp) == "tok-new"


def test_token_due_for_refresh_is_not_cached_before_refresh():
    db = _db(expires_in=timedelta(minutes=1))
    refreshed = MagicMock(ok=True)
    refreshed.json.return_value = {"access_token": "tok-new", "expires_in": 3600}
    with (
        patch("spotify_client._now", return_value=T0),
        patch("spotify_client.requests.post", return_value=refreshed),
    ):
        sp = spotify_client.get_spotify_for_user("u1", db)
        again = spotify_client.get_spotify_for_user("u1", db)
    assert _auth_of(sp) == _auth_of(again) == "tok-new"
    # The refreshed token is cached: the second call reads nothing.
    assert _token_queries(db) == 2  # initial read + re-read inside the lock


def test_forget_drops_the_cached_token():
    db = _db()
    with patch("spotify_client._now", return_value=T0):
        spotify_client.get_spotify_for_user("u1", db)
        spotify_client.forget_spotify_token("u1")
        spotify_client.get_spotify_for_user("u1", db)
    assert _token_queries(db) == 2


def test_missing_credentials_are_not_cached():
    import pytest

    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []
    for _ in range(2):
        with pytest.raises(spotify_client.SpotifyReauthRequired):
            spotify_client.get_spotify_for_user("u1", db)
    assert _token_queries(db) == 2


# --- shared HTTP session ---


def test_clients_share_one_http_session():
    """spotipy opens a new requests.Session (and TLS connection) per client
    by default; every request built a new client."""
    db = _db()
    with patch("spotify_client._now", return_value=T0):
        a = spotify_client.get_spotify_for_user("u1", db)
        b = spotify_client.get_spotify_for_user("u2", _db())
    assert a._session is b._session


def test_shared_session_keeps_spotipy_retry_policy():
    session = spotify_client._shared_session()
    retry = session.get_adapter("https://api.spotify.com/").max_retries
    assert tuple(retry.status_forcelist) == spotify_client._RETRY_STATUSES
    assert 429 not in retry.status_forcelist
    assert retry.total == spotipy.Spotify.max_retries
    assert retry.backoff_factor == 0.3


def test_discarding_a_client_does_not_close_the_shared_session():
    db = _db()
    session = spotify_client._shared_session()
    with (
        patch("spotify_client._now", return_value=T0),
        patch.object(session, "close") as close,
    ):
        sp = spotify_client.get_spotify_for_user("u1", db)
        del sp
        gc.collect()
    close.assert_not_called()


# --- invalidation from the API ---

client = TestClient(app)


def _as_user(user_id="u1"):
    app.dependency_overrides[get_current_user] = lambda: {
        "user_id": user_id,
        "token": "jwt",
    }


def test_spotify_401_drops_the_cached_token():
    """A revoked token must not be served from cache until the TTL runs out."""
    _as_user("u1")
    db = _db()
    unauthorized = spotipy.exceptions.SpotifyException(
        401, -1, "The access token expired"
    )
    try:
        with (
            patch("spotify_client._now", return_value=T0),
            patch("spotify_client.get_service_db", return_value=db),
            patch("main.forget_spotify_token") as forget,
            patch("spotipy.Spotify.current_playback", side_effect=unauthorized),
        ):
            response = client.get("/playback/state")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 502
    forget.assert_called_once_with("u1")


def test_storing_a_new_spotify_token_drops_the_cached_one():
    _as_user("u1")
    try:
        with (
            patch("routers.auth.get_service_db", return_value=MagicMock()),
            patch("routers.auth.forget_spotify_token") as forget,
        ):
            client.post(
                "/auth/spotify-token",
                json={
                    "access_token": "a",
                    "refresh_token": "r",
                    "expires_in": 3600,
                    "client_id": "cid",
                },
            )
    finally:
        app.dependency_overrides.clear()
    forget.assert_called_once_with("u1")


def test_deleting_the_spotify_token_drops_the_cached_one():
    _as_user("u1")
    try:
        with (
            patch("routers.auth.get_service_db", return_value=MagicMock()),
            patch("routers.auth.forget_spotify_token") as forget,
        ):
            client.delete("/auth/spotify-token")
    finally:
        app.dependency_overrides.clear()
    forget.assert_called_once_with("u1")


def test_apple_music_token_changes_drop_the_cached_spotify_token():
    _as_user("u1")
    try:
        with (
            patch("routers.apple_music_auth.get_service_db", return_value=MagicMock()),
            patch("routers.apple_music_auth.forget_spotify_token") as forget,
        ):
            client.post("/auth/apple-music/token", json={"music_user_token": "m"})
            client.delete("/auth/apple-music/token")
    finally:
        app.dependency_overrides.clear()
    assert forget.call_count == 2


def test_discarded_dead_token_is_forgotten():
    db = MagicMock()
    db.table.return_value.delete.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
        {"user_id": "u1"}
    ]
    import pytest

    with (
        patch.object(spotify_client, "forget_spotify_token") as forget,
        pytest.raises(spotify_client.SpotifyReauthRequired),
    ):
        spotify_client._discard_dead_token("u1", db, "stored")
    forget.assert_called_once_with("u1")
