"""Artist genres for built-in Genres collections (#260)."""

from unittest.mock import MagicMock

import spotipy
from fastapi.testclient import TestClient
from postgrest.types import ReturnMethod

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

FAKE_USER = {"user_id": "user-1", "token": "fake-token"}


def setup(db, sp=None):
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_user_spotify] = lambda: sp or MagicMock()
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def teardown_function():
    app.dependency_overrides.clear()


# --- artist genres ------------------------------------------------------------

ALBUMS = [
    {"service_id": "a1", "artists": [{"name": "Artist One", "id": "art1"}]},
    {"service_id": "a2", "artists": [{"name": "Artist Two", "id": "art2"}]},
]


def _genres_db(albums, artist_genres):
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(data=[{"albums": albums, "artist_genres": artist_genres}])
    )
    return db


def test_artist_genres_returns_cache_without_spotify_call():
    sp = MagicMock()
    cached = {"Artist One": ["indie folk"], "Artist Two": []}
    setup(_genres_db(ALBUMS, cached), sp)
    res = client.get("/library/artist-genres")
    assert res.status_code == 200
    assert res.json() == {"artist_genres": cached}
    sp.artists.assert_not_called()


def test_artist_genres_resolves_missing_artists_and_caches_them():
    sp = MagicMock()
    sp.artists.return_value = {
        "artists": [{"id": "art2", "genres": ["deep house", "techno"]}]
    }
    db = _genres_db(ALBUMS, {"Artist One": ["indie folk"]})
    setup(db, sp)
    res = client.get("/library/artist-genres")
    assert res.json()["artist_genres"] == {
        "Artist One": ["indie folk"],
        "Artist Two": ["deep house", "techno"],
    }
    sp.artists.assert_called_once_with(["art2"])
    db.table.return_value.update.assert_called_once_with(
        {
            "artist_genres": {
                "Artist One": ["indie folk"],
                "Artist Two": ["deep house", "techno"],
            }
        },
        returning=ReturnMethod.minimal,
    )


def test_artist_genres_unknown_artist_cached_as_empty():
    sp = MagicMock()
    sp.artists.return_value = {"artists": [None]}
    setup(_genres_db(ALBUMS[1:], {}), sp)
    assert client.get("/library/artist-genres").json()["artist_genres"] == {
        "Artist Two": []
    }


def test_artist_genres_failed_lookup_is_not_cached():
    sp = MagicMock()
    sp.artists.side_effect = spotipy.SpotifyException(429, -1, "rate limited")
    db = _genres_db(ALBUMS, {"Artist One": ["indie folk"]})
    setup(db, sp)
    res = client.get("/library/artist-genres")
    assert res.status_code == 200
    assert res.json()["artist_genres"] == {"Artist One": ["indie folk"]}
    db.table.return_value.update.assert_not_called()


def test_artist_genres_batches_50_ids_per_request():
    albums = [
        {"service_id": f"a{i}", "artists": [{"name": f"Artist {i}", "id": f"id{i}"}]}
        for i in range(120)
    ]
    sp = MagicMock()
    sp.artists.side_effect = lambda ids: {
        "artists": [{"id": i, "genres": ["rock"]} for i in ids]
    }
    setup(_genres_db(albums, None), sp)
    data = client.get("/library/artist-genres").json()["artist_genres"]
    assert len(data) == 120
    assert [len(c.args[0]) for c in sp.artists.call_args_list] == [50, 50, 20]


def test_artist_genres_no_library():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(data=[])
    )
    setup(db)
    assert client.get("/library/artist-genres").json() == {"artist_genres": {}}
