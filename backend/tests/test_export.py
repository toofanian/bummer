"""GET /export (#442): one self-describing JSON file of the user's library."""

import json

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)

FAKE_USER = {"user_id": "test-user-id-123", "token": "fake-token"}

ALBUMS = [
    {
        "service_id": "spotify-1",
        "name": "OK Computer",
        "artists": ["Radiohead"],
        "release_date": "1997-05-28",
        "label": "Parlophone",
        "image_url": "https://img/1",
        "added_at": "2024-01-15T10:00:00Z",
    },
    {
        "service_id": "spotify-2",
        "name": "=SUM(A1)",
        "artists": ["Artist A", "Artist B"],
        "release_date": "2000",
        "added_at": "2024-02-20T12:00:00Z",
    },
]
COLLECTIONS = [
    {
        "id": "col-1",
        "name": "Road Trip",
        "description": "Driving music",
        "created_at": "2024-03-01T00:00:00Z",
    },
    {"id": "col-2", "name": "Calm", "description": None, "created_at": None},
]
COLLECTION_ALBUMS = [
    {"collection_id": "col-1", "service_id": "spotify-2", "position": 0},
    {"collection_id": "col-1", "service_id": "spotify-1", "position": 1},
    {"collection_id": "col-2", "service_id": "spotify-1", "position": 0},
]
FOLDERS = [
    {"id": "f-moods", "name": "Moods", "parent_tag_id": None, "position": 0},
    {"id": "f-chill", "name": "Chill", "parent_tag_id": "f-moods", "position": 0},
]
COLLECTION_FOLDERS = [{"collection_id": "col-2", "tag_id": "f-chill"}]
METADATA = [{"service_id": "spotify-1", "tier": "S", "rotation": "core"}]


class FakeQuery:
    """Answers any chain of select/eq/order/range with the table's rows."""

    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, _name):
        return lambda *a, **k: self

    def execute(self):
        return type("Res", (), {"data": list(self.rows)})()


class FakeDb:
    def __init__(self, tables):
        self.tables = tables

    def table(self, name):
        return FakeQuery(self.tables.get(name, []))


def _export(**overrides):
    tables = {
        "library_cache": [{"albums": ALBUMS}],
        "collections": COLLECTIONS,
        "collection_albums": COLLECTION_ALBUMS,
        "tags": FOLDERS,
        "collection_tags": COLLECTION_FOLDERS,
        "album_metadata": METADATA,
        **overrides,
    }
    app.dependency_overrides[get_authed_db] = lambda: FakeDb(tables)
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER
    try:
        return client.get("/export")
    finally:
        app.dependency_overrides.clear()


def test_export_is_one_json_file():
    res = _export()
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/json")
    disposition = res.headers["content-disposition"]
    assert "attachment" in disposition
    assert "bummer-library-" in disposition
    assert disposition.rstrip('"').endswith(".json")
    json.loads(res.content)


def test_export_describes_itself():
    data = _export().json()
    assert data["format"] == "bummer-library-export"
    assert data["version"] == 2
    assert data["exported_at"].endswith("Z") or "+00:00" in data["exported_at"]
    assert data["counts"] == {"albums": 2, "tags": 2, "folders": 2}
    # A short description of every field, so a person or an AI can read it cold.
    for key in ("albums", "tags", "folders"):
        assert isinstance(data["fields"][key], dict)
        assert data["fields"][key]
    assert isinstance(data["about"], str)


def test_album_carries_everything_about_it():
    data = _export().json()
    ok = data["albums"][0]
    assert ok == {
        "title": "OK Computer",
        "artists": ["Radiohead"],
        "release_date": "1997-05-28",
        "added_at": "2024-01-15T10:00:00Z",
        "label": "Parlophone",
        "rotation": "core",
        "tier": "S",
        "tags": [
            {"name": "Road Trip", "folders": []},
            {"name": "Calm", "folders": ["Moods / Chill"]},
        ],
        "spotify_id": "spotify-1",
        "spotify_url": "https://open.spotify.com/album/spotify-1",
    }


def test_missing_values_are_null_and_text_is_kept_as_is():
    other = _export().json()["albums"][1]
    assert other["title"] == "=SUM(A1)"  # JSON needs no spreadsheet escaping
    assert other["artists"] == ["Artist A", "Artist B"]
    assert other["label"] is None
    assert other["rotation"] is None
    assert other["tier"] is None
    assert other["tags"] == [{"name": "Road Trip", "folders": []}]


def test_tags_list_their_albums_in_order():
    tags = _export().json()["tags"]
    assert tags[0] == {
        "name": "Road Trip",
        "description": "Driving music",
        "created_at": "2024-03-01T00:00:00Z",
        "folders": [],
        "album_spotify_ids": ["spotify-2", "spotify-1"],
    }
    assert tags[1]["folders"] == ["Moods / Chill"]
    assert tags[1]["description"] is None


def test_folders_are_listed_with_their_paths():
    folders = _export().json()["folders"]
    assert folders == [
        {"name": "Moods", "path": "Moods", "parent_path": None, "position": 0},
        {
            "name": "Chill",
            "path": "Moods / Chill",
            "parent_path": "Moods",
            "position": 0,
        },
    ]


def test_empty_library_exports_cleanly():
    data = _export(
        library_cache=[],
        collections=[],
        collection_albums=[],
        tags=[],
        collection_tags=[],
        album_metadata=[],
    ).json()
    assert data["albums"] == [] and data["tags"] == [] and data["folders"] == []
    assert data["counts"] == {"albums": 0, "tags": 0, "folders": 0}
