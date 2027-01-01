"""Saving and removing albums keeps Bummer and Spotify in step (#397).

With Spotify connected, an album saved from search is saved in Spotify too
and becomes the Spotify album in Bummer (one copy, one set of tags). An album
Spotify doesn't have stays in Bummer only. Removing an album in Bummer removes
it from Spotify. An album saved in Spotify later joins the Bummer-only copy on
the next library sync, carrying its tags. A sync that came back short never
reads the missing albums as removals.
"""

import pytest
import spotipy
from fastapi.testclient import TestClient

import album_cache
from main import app
from tests.test_saved_albums import KEY, _setup, snapshot

client = TestClient(app)

SP_ID = "1lZahjeu4AhPkg9JARZr5F"


def teardown_function():
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def stored_token_is_the_same(monkeypatch):
    # The retry after a 403 re-reads the stored token: here, the same client.
    import routers.saved_albums as saved_albums

    monkeypatch.setattr(saved_albums, "_fresh_spotify", lambda _uid: _current_sp[0])


_current_sp = [None]


def spotify_album(album_id=SP_ID, name="Blue Train", artist="John Coltrane", **over):
    album = {
        "id": album_id,
        "name": name,
        "artists": [{"id": "art-coltrane", "name": artist}],
        "release_date": "1958-01-01",
        "release_date_precision": "day",
        "total_tracks": 5,
        "album_type": "album",
        "label": "Blue Note Records",
        "copyrights": [{"text": "(C) 1958 Blue Note", "type": "C"}],
        "images": [{"url": "https://i.scdn.co/image/big", "height": 640}],
    }
    album.update(over)
    return album


class FakeSpotify:
    def __init__(self, albums=(), search=(), refuse=None):
        _current_sp[0] = self
        self.albums = {a["id"]: a for a in albums}
        self.search_results = list(search)
        self.refuse = refuse  # an HTTP status to answer library writes with
        self.calls = []

    def album(self, album_id):
        self.calls.append(("album", album_id))
        if album_id not in self.albums:
            raise spotipy.exceptions.SpotifyException(404, -1, "not found")
        return self.albums[album_id]

    def search(self, q, type="album", limit=10, **_k):
        self.calls.append(("search", q, limit))
        return {"albums": {"items": self.search_results}}

    def _library_write(self, method, url, params):
        self.calls.append((method, url, params.get("uris")))
        if self.refuse:
            raise spotipy.exceptions.SpotifyException(
                self.refuse, -1, "Insufficient client scope"
            )

    def _put(self, url, args=None, payload=None, **params):
        self._library_write("PUT", url, params)

    def _delete(self, url, args=None, payload=None, **params):
        self._library_write("DELETE", url, params)


def writes(sp):
    return [c for c in sp.calls if c[0] in ("PUT", "DELETE")]


def cached_ids(db):
    rows = db.data.get("library_cache", [])
    return [a["service_id"] for a in rows[0]["albums"]] if rows else []


# --- Saving ---------------------------------------------------------------


def test_save_with_the_musicbrainz_spotify_link_saves_it_in_spotify():
    sp = FakeSpotify(albums=[spotify_album()])
    db = _setup(spotify=sp)
    res = client.post(
        "/library/albums", json={"album": snapshot(), "spotify_id": SP_ID}
    )
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "spotify"
    assert body["album"]["service_id"] == SP_ID
    assert body["album"]["label"] == "Blue Note Records"
    assert body["album"]["added_at"]
    assert writes(sp) == [("PUT", "me/library", f"spotify:album:{SP_ID}")]
    # One copy: the Spotify album, in the synced library; no Bummer-only row.
    assert cached_ids(db) == [SP_ID]
    assert db.data.get("user_albums", []) == []
    assert db.data["library_changes"] == [
        {"user_id": "user-1", "added_ids": [SP_ID], "removed_ids": []}
    ]


def test_save_without_a_link_finds_the_album_by_barcode():
    found = spotify_album()
    sp = FakeSpotify(albums=[found], search=[found])
    _setup(spotify=sp)
    res = client.post(
        "/library/albums", json={"album": snapshot(), "barcode": "724349532725"}
    )
    assert res.json()["source"] == "spotify"
    assert ("search", "upc:724349532725", 10) in sp.calls


def test_save_without_a_link_finds_the_album_by_title_and_artist():
    other = spotify_album("x" * 22, name="Blue Train (Live)")
    match = spotify_album(name="Blue Train", artist="John Coltrane")
    sp = FakeSpotify(albums=[match, other], search=[other, match])
    _setup(spotify=sp)
    res = client.post("/library/albums", json={"album": snapshot()})
    assert res.json()["album"]["service_id"] == SP_ID
    searches = [c for c in sp.calls if c[0] == "search"]
    assert searches and 'album:"Blue Train"' in searches[-1][1]


def test_title_match_ignores_case_accents_and_punctuation():
    match = spotify_album(name="BLUE TRAIN!", artist="John Coltrané")
    sp = FakeSpotify(albums=[match], search=[match])
    _setup(spotify=sp)
    res = client.post("/library/albums", json={"album": snapshot()})
    assert res.json()["source"] == "spotify"


def test_an_album_spotify_does_not_have_stays_in_bummer_only():
    sp = FakeSpotify(search=[spotify_album(name="Something Else")])
    db = _setup(spotify=sp)
    res = client.post("/library/albums", json={"album": snapshot()})
    assert res.json()["source"] == "musicbrainz"
    assert res.json()["album"]["service_id"] == KEY
    assert writes(sp) == []
    assert [r["album_key"] for r in db.data["user_albums"]] == [KEY]


def test_a_dead_link_falls_back_to_search():
    match = spotify_album()
    sp = FakeSpotify(albums=[match], search=[match])
    _setup(spotify=sp)
    res = client.post(
        "/library/albums", json={"album": snapshot(), "spotify_id": "z" * 22}
    )
    assert res.json()["album"]["service_id"] == SP_ID


def test_save_without_the_library_permission_asks_to_reconnect():
    sp = FakeSpotify(albums=[spotify_album()], refuse=403)
    db = _setup(spotify=sp)
    res = client.post(
        "/library/albums", json={"album": snapshot(), "spotify_id": SP_ID}
    )
    assert res.status_code == 401
    assert res.json()["code"] == "spotify_reauth_required"
    # Nothing was stored, in Bummer or as a Bummer-only copy.
    assert db.data.get("user_albums", []) == []
    assert cached_ids(db) == []


def test_saving_an_album_already_in_the_library_adds_no_second_copy():
    existing = {"service_id": SP_ID, "name": "Blue Train", "added_at": "2020-01-01"}
    sp = FakeSpotify(albums=[spotify_album()])
    db = _setup({"library_cache": [{"id": "user-1", "albums": [existing]}]}, spotify=sp)
    client.post("/library/albums", json={"album": snapshot(), "spotify_id": SP_ID})
    assert cached_ids(db) == [SP_ID]
    assert db.data.get("library_changes", []) == []


def test_saving_a_bummer_only_album_again_joins_it_and_keeps_its_tags():
    db_data = {
        "user_albums": [
            {"user_id": "user-1", "album_key": KEY, "album": snapshot()},
        ],
        "collection_albums": [
            {
                "collection_id": "tag-1",
                "service_id": KEY,
                "user_id": "user-1",
                "position": 0,
            },
        ],
    }
    sp = FakeSpotify(albums=[spotify_album()])
    db = _setup(db_data, spotify=sp)
    client.post("/library/albums", json={"album": snapshot(), "spotify_id": SP_ID})
    assert db.data["user_albums"] == []
    assert [r["service_id"] for r in db.data["collection_albums"]] == [SP_ID]


def test_with_no_streaming_service_saving_stays_in_bummer():
    db = _setup(spotify=None)
    res = client.post(
        "/library/albums", json={"album": snapshot(), "spotify_id": SP_ID}
    )
    assert res.json()["source"] == "musicbrainz"
    assert [r["album_key"] for r in db.data["user_albums"]] == [KEY]


def test_save_rejects_a_malformed_spotify_link():
    _setup(spotify=FakeSpotify())
    res = client.post(
        "/library/albums", json={"album": snapshot(), "spotify_id": "../me"}
    )
    assert res.status_code == 422


# --- Removing -------------------------------------------------------------


def test_removing_a_spotify_album_removes_it_from_spotify_and_keeps_tags():
    db_data = {
        "library_cache": [
            {
                "id": "user-1",
                "albums": [{"service_id": SP_ID}, {"service_id": "keep"}],
            }
        ],
        "collection_albums": [
            {"collection_id": "tag-1", "service_id": SP_ID, "user_id": "user-1"},
        ],
    }
    sp = FakeSpotify()
    db = _setup(db_data, spotify=sp)
    res = client.delete(f"/library/albums/{SP_ID}")
    assert res.status_code == 200
    assert res.json() == {"removed": True}
    assert writes(sp) == [("DELETE", "me/library", f"spotify:album:{SP_ID}")]
    assert cached_ids(db) == ["keep"]
    assert db.data["library_changes"][-1]["removed_ids"] == [SP_ID]
    # Tags stay, so they come back if the album is saved again.
    assert db.data["collection_albums"][0]["service_id"] == SP_ID


def test_removing_without_the_library_permission_changes_nothing():
    db_data = {"library_cache": [{"id": "user-1", "albums": [{"service_id": SP_ID}]}]}
    sp = FakeSpotify(refuse=403)
    db = _setup(db_data, spotify=sp)
    res = client.delete(f"/library/albums/{SP_ID}")
    assert res.status_code == 401
    assert cached_ids(db) == [SP_ID]


def test_removing_a_bummer_only_album_never_calls_spotify():
    sp = FakeSpotify()
    db = _setup(
        {"user_albums": [{"user_id": "user-1", "album_key": KEY, "album": snapshot()}]},
        spotify=sp,
    )
    client.delete(f"/library/albums/{KEY}")
    assert writes(sp) == []
    assert db.data["user_albums"] == []


# --- Library sync ---------------------------------------------------------


def _sync(db, albums, expected_total=None):
    body = {"albums": albums}
    if expected_total is not None:
        body["expected_total"] = expected_total
    return client.post("/library/sync-complete", json=body)


def _synced(album_id, name=None, artist="Y"):
    return {
        "service_id": album_id,
        "name": name or f"Album {album_id}",
        "artists": [{"name": artist, "id": "a"}],
        "total_tracks": 5,
    }


def test_an_album_saved_in_spotify_later_joins_the_bummer_copy():
    db = _setup(
        {
            "library_cache": [{"id": "user-1", "albums": [_synced("old")]}],
            "user_albums": [
                {"user_id": "user-1", "album_key": KEY, "album": snapshot()}
            ],
            "collection_albums": [
                {
                    "collection_id": "tag-1",
                    "service_id": KEY,
                    "user_id": "user-1",
                    "position": 0,
                },
            ],
            "album_metadata": [
                {"service_id": KEY, "user_id": "user-1", "rotation": "core"},
            ],
        }
    )
    res = _sync(
        db,
        [_synced("old"), _synced(SP_ID, "Blue Train", "John Coltrane")],
        expected_total=2,
    )
    assert res.status_code == 200
    assert db.data["user_albums"] == []
    assert [r["service_id"] for r in db.data["collection_albums"]] == [SP_ID]
    assert db.data["album_metadata"] == [
        {"service_id": SP_ID, "rotation": "core", "user_id": "user-1"}
    ]
    # It was already in the library: the join isn't logged as a new album.
    assert db.data.get("library_changes", []) == []


def test_a_short_sync_never_reads_missing_albums_as_removals():
    db = _setup(
        {
            "library_cache": [
                {"id": "user-1", "albums": [_synced("a"), _synced("b"), _synced("c")]}
            ]
        }
    )
    _sync(db, [_synced("a"), _synced("new")], expected_total=4)
    assert sorted(cached_ids(db)) == ["a", "b", "c", "new"]
    changes = db.data["library_changes"]
    assert changes == [{"user_id": "user-1", "added_ids": ["new"], "removed_ids": []}]


def test_a_complete_sync_applies_removals_made_in_spotify():
    db = _setup(
        {"library_cache": [{"id": "user-1", "albums": [_synced("a"), _synced("b")]}]}
    )
    _sync(db, [_synced("a")], expected_total=1)
    assert cached_ids(db) == ["a"]
    assert db.data["library_changes"][-1]["removed_ids"] == ["b"]


def test_repeated_albums_from_a_shifting_page_do_not_count_as_complete():
    db = _setup(
        {"library_cache": [{"id": "user-1", "albums": [_synced("a"), _synced("b")]}]}
    )
    # Two items came back, but one is a repeat: "b" was skipped, not removed.
    _sync(db, [_synced("a"), _synced("a")], expected_total=2)
    assert sorted(cached_ids(db)) == ["a", "b"]


# --- Connecting Spotify later -------------------------------------------


def _row(key, name, saved_at, **album):
    return {
        "user_id": "user-1",
        "album_key": key,
        "album": snapshot(service_id=key, name=name, **album),
        "saved_at": saved_at,
    }


KEY2 = "mb:00000000-0000-4000-8000-000000000002"


def test_saving_with_no_service_keeps_the_spotify_hints_for_later():
    db = _setup(spotify=None)
    client.post(
        "/library/albums",
        json={"album": snapshot(), "spotify_id": SP_ID, "barcode": "724349532725"},
    )
    stored = db.data["user_albums"][0]["album"]
    assert stored["spotify_id"] == SP_ID
    assert stored["barcode"] == "724349532725"


def test_after_connecting_saved_albums_go_to_spotify_as_one_copy():
    sp = FakeSpotify(albums=[spotify_album()], search=[])
    db = _setup(
        {
            "user_albums": [
                _row(KEY, "Blue Train", "2026-12-01", spotify_id=SP_ID),
                _row(KEY2, "Not On Spotify", "2026-12-02"),
            ],
            "collection_albums": [
                {
                    "collection_id": "t",
                    "service_id": KEY,
                    "user_id": "user-1",
                    "position": 0,
                },
            ],
        },
        spotify=sp,
    )
    res = client.post("/library/albums/to-spotify", json={})
    assert res.status_code == 200
    body = res.json()
    assert [(a["key"], a["album"]["service_id"]) for a in body["added"]] == [
        (KEY, SP_ID)
    ]
    assert body["kept"] == 1
    assert body["next"] is None
    assert writes(sp) == [("PUT", "me/library", f"spotify:album:{SP_ID}")]
    assert cached_ids(db) == [SP_ID]
    # The one Spotify lacks stays in Bummer; tags moved with the other.
    assert [r["album_key"] for r in db.data["user_albums"]] == [KEY2]
    assert db.data["collection_albums"][0]["service_id"] == SP_ID
    # Already in the library, so not logged as a new album.
    assert db.data.get("library_changes", []) == []


def test_adding_to_spotify_goes_in_batches_with_a_cursor(monkeypatch):
    import routers.saved_albums as saved_albums

    monkeypatch.setattr(saved_albums, "TO_SPOTIFY_BATCH", 1)
    sp = FakeSpotify()
    _setup(
        {
            "user_albums": [
                _row(KEY, "A", "2026-12-01"),
                _row(KEY2, "B", "2026-12-02"),
            ]
        },
        spotify=sp,
    )
    first = client.post("/library/albums/to-spotify", json={}).json()
    assert first["kept"] == 1 and first["next"] == "2026-12-01"
    second = client.post(
        "/library/albums/to-spotify", json={"after": first["next"]}
    ).json()
    assert second["kept"] == 1 and second["next"] is None


def test_adding_to_spotify_needs_a_service():
    _setup(spotify=None)
    res = client.post("/library/albums/to-spotify", json={})
    assert res.status_code == 409


# --- Starting with no service, connecting later (review 2026-12-31) ----------


def test_sync_says_which_saved_albums_joined_their_spotify_copy():
    db = _setup(
        {"user_albums": [{"user_id": "user-1", "album_key": KEY, "album": snapshot()}]}
    )
    res = _sync(db, [_synced(SP_ID, "Blue Train", "John Coltrane")], expected_total=1)
    assert res.json()["joined"] == [{"key": KEY, "album_id": SP_ID}]


def test_a_remastered_spotify_copy_joins_the_saved_album():
    db = _setup(
        {"user_albums": [{"user_id": "user-1", "album_key": KEY, "album": snapshot()}]}
    )
    _sync(
        db,
        [_synced(SP_ID, "Blue Train (Remastered 2003)", "John Coltrane")],
        expected_total=1,
    )
    assert db.data["user_albums"] == []


def test_a_deluxe_edition_is_still_another_album():
    db = _setup(
        {"user_albums": [{"user_id": "user-1", "album_key": KEY, "album": snapshot()}]}
    )
    _sync(
        db,
        [_synced(SP_ID, "Blue Train (Deluxe Edition)", "John Coltrane")],
        expected_total=1,
    )
    assert [r["album_key"] for r in db.data["user_albums"]] == [KEY]


def test_adding_to_spotify_skips_the_save_for_an_album_already_in_the_library():
    sp = FakeSpotify(albums=[spotify_album()], search=[])
    db = _setup(
        {
            "library_cache": [
                {"id": "user-1", "albums": [_synced(SP_ID, "Blue Train (2003)", "J")]}
            ],
            "user_albums": [_row(KEY, "Blue Train", "2026-12-01", spotify_id=SP_ID)],
        },
        spotify=sp,
    )
    body = client.post("/library/albums/to-spotify", json={}).json()
    assert [a["key"] for a in body["added"]] == [KEY]
    assert writes(sp) == []
    assert db.data["user_albums"] == []


def test_library_writes_do_not_send_the_whole_library_back():
    """A save or remove writes the album list; the database needn't return it
    (#539 keeps database traffic down). New row and existing row both."""
    sp = FakeSpotify(albums=[spotify_album()])
    db = _setup(spotify=sp)
    assert (
        client.post(
            "/library/albums", json={"album": snapshot(), "spotify_id": SP_ID}
        ).status_code
        == 200
    )
    assert client.delete(f"/library/albums/{SP_ID}").status_code == 200
    # Another device's sync changed the list (the fake keeps synced_at).
    db.data["library_cache"][0]["albums"] = [{"service_id": "keep"}]
    album_cache.clear()
    assert (
        client.post(
            "/library/albums", json={"album": snapshot(), "spotify_id": SP_ID}
        ).status_code
        == 200
    )
    assert cached_ids(db) == [SP_ID, "keep"]
    assert db.returned.get("library_cache", 0) == 0
