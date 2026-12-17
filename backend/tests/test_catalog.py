"""Spotify catalog browsing: discographies, search, label albums, saving (#365)."""

from unittest.mock import MagicMock

import spotipy
from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

FAKE_USER = {"user_id": "user-1", "token": "t"}


def setup(sp, db=None):
    app.dependency_overrides[get_user_spotify] = lambda: sp
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER
    app.dependency_overrides[get_authed_db] = lambda: db or MagicMock()


def teardown_function():
    app.dependency_overrides.clear()


def simple_album(aid, name="A", album_type="album", artist=("Lila", "art1")):
    return {
        "id": aid,
        "name": name,
        "album_type": album_type,
        "artists": [{"name": artist[0], "id": artist[1]}],
        "release_date": "2015-03-01",
        "release_date_precision": "day",
        "total_tracks": 9,
        "images": [
            {"url": "small", "height": 64},
            {"url": "big", "height": 640},
        ],
    }


def page(items, has_next=False):
    return {"items": items, "next": "more" if has_next else None}


# --- artist discography -----------------------------------------------------


def test_artist_returns_profile_and_all_album_pages():
    sp = MagicMock()
    sp.artist.return_value = {
        "id": "art1",
        "name": "Lila",
        "images": [{"url": "face", "height": 300}],
    }
    sp.artist_albums.side_effect = [
        page([simple_album(f"a{i}") for i in range(10)], has_next=True),
        page([simple_album("a10", album_type="single")]),
    ]
    setup(sp)

    res = client.get("/catalog/artists/art1")

    assert res.status_code == 200
    body = res.json()
    assert body["artist"] == {"id": "art1", "name": "Lila", "image_url": "face"}
    assert [a["service_id"] for a in body["albums"]] == [f"a{i}" for i in range(11)]
    first = body["albums"][0]
    assert first["image_url"] == "big"
    assert first["artists"] == [{"name": "Lila", "id": "art1"}]
    assert first["album_type"] == "album"
    assert body["albums"][10]["album_type"] == "single"
    # Spotify caps this endpoint at 10 per page on our tier.
    calls = sp.artist_albums.call_args_list
    assert calls[0].kwargs["limit"] == 10
    assert calls[0].kwargs["offset"] == 0
    assert calls[1].kwargs["offset"] == 10
    assert calls[0].kwargs["include_groups"] == "album,single,compilation"


def test_artist_discography_stops_at_the_cap():
    sp = MagicMock()
    sp.artist.return_value = {"id": "art1", "name": "Lila", "images": []}
    sp.artist_albums.side_effect = lambda *a, **k: page(
        [simple_album(f"x{k['offset'] + i}") for i in range(10)], has_next=True
    )
    setup(sp)

    body = client.get("/catalog/artists/art1").json()

    assert len(body["albums"]) == 100
    assert sp.artist_albums.call_count == 10
    assert body["artist"]["image_url"] is None


def test_artist_drops_duplicate_releases():
    sp = MagicMock()
    sp.artist.return_value = {"id": "art1", "name": "Lila", "images": []}
    sp.artist_albums.return_value = page([simple_album("a1"), simple_album("a1")])
    setup(sp)

    body = client.get("/catalog/artists/art1").json()

    assert [a["service_id"] for a in body["albums"]] == ["a1"]


def test_artist_rejects_bad_ids():
    setup(MagicMock())
    assert client.get("/catalog/artists/bad%20id").status_code == 422


# --- search -----------------------------------------------------------------


def test_search_returns_artists_and_albums():
    sp = MagicMock()
    sp.search.return_value = {
        "artists": {
            "items": [
                {"id": "art1", "name": "Lila", "images": [{"url": "f", "height": 1}]},
                None,
            ]
        },
        "albums": {"items": [simple_album("a1"), None]},
    }
    setup(sp)

    res = client.get("/catalog/search", params={"q": "lila"})

    assert res.status_code == 200
    body = res.json()
    assert body["artists"] == [{"id": "art1", "name": "Lila", "image_url": "f"}]
    assert [a["service_id"] for a in body["albums"]] == ["a1"]
    kwargs = sp.search.call_args.kwargs
    assert kwargs["q"] == "lila"
    assert kwargs["type"] == "artist,album"
    assert kwargs["limit"] == 10


def test_search_needs_a_query():
    setup(MagicMock())
    assert client.get("/catalog/search", params={"q": "  "}).status_code == 422
    assert client.get("/catalog/search", params={"q": "x" * 201}).status_code == 422


# --- label albums -----------------------------------------------------------


def test_label_albums_searches_the_label_filter():
    sp = MagicMock()
    sp.search.side_effect = [
        {"albums": {"items": [simple_album(f"a{i}") for i in range(10)], "next": "n"}},
        {"albums": {"items": [simple_album("a10")], "next": None}},
    ]
    setup(sp)

    res = client.get("/catalog/labels/albums", params={"name": 'Maison "Bleue"'})

    assert res.status_code == 200
    assert len(res.json()["albums"]) == 11
    first = sp.search.call_args_list[0].kwargs
    # Quotes in the name would end the filter early, so they are dropped.
    assert first["q"] == 'label:"Maison Bleue"'
    assert first["type"] == "album"
    assert sp.search.call_args_list[1].kwargs["offset"] == 10


def test_label_albums_empty_when_spotify_rejects_the_filter():
    sp = MagicMock()
    sp.search.side_effect = spotipy.SpotifyException(400, -1, "bad query")
    setup(sp)

    res = client.get("/catalog/labels/albums", params={"name": "Maison Bleue"})

    assert res.status_code == 200
    assert res.json() == {"albums": []}


# --- album details ------------------------------------------------------------


def test_album_returns_full_details():
    sp = MagicMock()
    full = {
        **simple_album("a1"),
        "label": "Maison Bleue",
        "copyrights": [{"text": "(P) 2015 Maison Bleue"}],
    }
    sp.album.return_value = full
    setup(sp)

    res = client.get("/catalog/albums/a1")

    assert res.status_code == 200
    album = res.json()["album"]
    assert album["label"] == "Maison Bleue"
    assert album["copyright"] == "(P) 2015 Maison Bleue"
    assert album["added_at"] is None


# --- saving -----------------------------------------------------------------


def cache_db(albums):
    db = MagicMock()
    select = db.table.return_value.select.return_value
    select.eq.return_value.execute.return_value = MagicMock(
        data=[{"albums": albums, "synced_at": "2026-12-01T00:00:00+00:00"}]
    )
    return db


def test_save_adds_to_spotify_and_the_cached_library():
    sp = MagicMock()
    sp.album.return_value = {**simple_album("a2"), "label": "L"}
    db = cache_db([{"service_id": "a1", "name": "Old"}])
    setup(sp, db)

    res = client.post("/catalog/albums/a2/save")

    assert res.status_code == 200
    sp._put.assert_called_once_with("me/library", uris="spotify:album:a2")
    album = res.json()["album"]
    assert album["service_id"] == "a2"
    assert album["label"] == "L"
    assert album["added_at"]
    update = db.table.return_value.update
    saved = update.call_args.args[0]["albums"]
    assert [a["service_id"] for a in saved] == ["a2", "a1"]
    update.return_value.eq.assert_called_with("id", "user-1")


def test_save_does_not_duplicate_an_album_already_cached():
    sp = MagicMock()
    sp.album.return_value = simple_album("a1")
    db = cache_db([{"service_id": "a1", "name": "Old"}])
    setup(sp, db)

    res = client.post("/catalog/albums/a1/save")

    assert res.status_code == 200
    db.table.return_value.update.assert_not_called()


def test_save_without_the_library_scope_asks_to_reconnect():
    sp = MagicMock()
    sp._put.side_effect = spotipy.SpotifyException(403, -1, "Insufficient client scope")
    setup(sp)

    res = client.post("/catalog/albums/a1/save")

    assert res.status_code == 403
    assert res.json()["code"] == "spotify_scope_missing"


def test_save_rejects_bad_ids():
    setup(MagicMock())
    assert client.post("/catalog/albums/a%3Ab/save").status_code == 422
