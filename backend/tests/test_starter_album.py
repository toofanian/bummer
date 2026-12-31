"""Every new account starts with Abbey Road saved (#397).

A brand-new account (nothing ever in its library, no streaming library
cached) gets the starter album as a saved catalogue album on its first
/startup, so the app and the tour have an album to show. It is an ordinary
saved album: removing it sticks. It is never pushed into a streaming
library by the "add your saved albums to Spotify" offer, since the person
didn't pick it.
"""

from fastapi.testclient import TestClient

from main import app
from starter_album import STARTER_KEY
from tests.test_saved_albums import _setup, snapshot
from tests.test_spotify_two_way import FakeSpotify, writes

client = TestClient(app)


def test_a_new_account_starts_with_abbey_road():
    db = _setup({})
    body = client.get("/startup").json()
    assert [a["service_id"] for a in body["saved_albums"]] == [STARTER_KEY]
    album = body["saved_albums"][0]
    assert album["name"] == "Abbey Road"
    assert [a["name"] for a in album["artists"]] == ["The Beatles"]
    assert album["starter"] is True
    # Logged like a save, which also marks the account as started.
    assert db.data["library_changes"][0]["added_ids"] == [STARTER_KEY]


def test_opening_again_does_not_add_it_twice():
    db = _setup({})
    client.get("/startup")
    client.get("/startup")
    assert [r["album_key"] for r in db.data["user_albums"]] == [STARTER_KEY]
    assert len(db.data["library_changes"]) == 1


def test_removing_it_sticks():
    db = _setup({})
    client.get("/startup")
    assert client.delete(f"/library/albums/{STARTER_KEY}").status_code == 200
    body = client.get("/startup").json()
    assert body["saved_albums"] == []
    assert db.data["user_albums"] == []


def test_existing_accounts_are_left_alone():
    _setup(
        {
            "library_cache": [
                {
                    "id": "user-1",
                    "user_id": "user-1",
                    "albums": [],
                    "synced_at": "2026-12-01T00:00:00Z",
                }
            ]
        }
    )
    assert client.get("/startup").json()["saved_albums"] == []
    _setup(
        {
            "library_changes": [
                {"user_id": "user-1", "added_ids": ["x"], "removed_ids": []}
            ]
        }
    )
    assert client.get("/startup").json()["saved_albums"] == []
    _setup(
        {
            "user_albums": [
                {
                    "user_id": "user-1",
                    "album_key": "mb:x",
                    "album": snapshot(service_id="mb:x"),
                    "saved_at": "2026-12-01",
                }
            ]
        }
    )
    assert [a["service_id"] for a in client.get("/startup").json()["saved_albums"]] == [
        "mb:x"
    ]


def test_the_spotify_offer_leaves_the_starter_album_out():
    sp = FakeSpotify(albums=[], search=[])
    db = _setup({}, spotify=sp)
    client.get("/startup")
    body = client.post("/library/albums/to-spotify", json={}).json()
    assert body["added"] == [] and body["kept"] == 0
    assert writes(sp) == []
    assert [r["album_key"] for r in db.data["user_albums"]] == [STARTER_KEY]
