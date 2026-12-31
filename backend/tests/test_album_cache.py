"""Database egress (#532): the synced album list is read from Supabase once per
change, not on every request, and writes don't send the whole row back.

Supabase's free plan includes 5 GB of egress a month. Before this, every app
open read the whole library_cache.albums 4 to 5 times (/startup, /home, the
three /digest calls, /library/artist-images), and every write to the row
returned all of it again.
"""

from fastapi.testclient import TestClient

import album_cache
from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)
USER = {"user_id": "user-1", "token": "t"}
ALBUMS = [
    {"service_id": f"a{i}", "name": f"Album {i}", "artists": []} for i in range(3)
]


class _Result:
    def __init__(self, data):
        self.data = data


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.columns, self.filters = db, table, "*", []
        self.write = None

    def select(self, columns="*", **_k):
        self.columns = columns
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
        return self

    def upsert(self, row, returning=None, **_k):
        self.write = ("upsert", row, returning)
        return self

    def update(self, row, returning=None, **_k):
        self.write = ("update", row, returning)
        return self

    def execute(self):
        rows = self.db.data.setdefault(self.table, [])
        if self.write:
            kind, row, returning = self.write
            self.db.writes.append((self.table, kind, returning))
            if kind == "upsert":
                rows[:] = [r for r in rows if r.get("id") != row.get("id")]
                rows.append({**row, "synced_at": f"t{len(self.db.writes)}"})
            else:
                for r in rows:
                    if all(r.get(c) == v for c, v in self.filters):
                        r.update(row)
            return _Result([] if returning is not None else rows)
        self.db.reads.append((self.table, self.columns))
        out = [r for r in rows if all(r.get(c) == v for c, v in self.filters)]
        cols = [c.strip() for c in self.columns.split(",")]
        if cols != ["*"]:
            out = [{c: r.get(c) for c in cols} for r in out]
        return _Result(out)


class FakeDB:
    def __init__(self, data):
        self.data, self.reads, self.writes = data, [], []

    def table(self, name):
        return _Query(self, name)

    def album_reads(self):
        return [cols for table, cols in self.db_reads() if "albums" in cols]

    def db_reads(self):
        return [r for r in self.reads if r[0] == "library_cache"]


def _db():
    return FakeDB(
        {
            "library_cache": [
                {
                    "id": "user-1",
                    "user_id": "user-1",
                    "albums": ALBUMS,
                    "synced_at": "2026-12-30T00:00:00Z",
                    "artist_images": {},
                    "label_logos": {},
                }
            ]
        }
    )


def setup_function():
    album_cache.clear()


def teardown_function():
    app.dependency_overrides.clear()
    album_cache.clear()


def test_second_read_of_an_unchanged_library_skips_the_album_list():
    from routers.library import _get_supabase_cache

    db = _db()
    first = _get_supabase_cache(db, user_id="user-1", columns="albums")
    second = _get_supabase_cache(db, user_id="user-1", columns="albums")

    assert first["albums"] == ALBUMS
    assert second["albums"] == ALBUMS
    assert len(db.album_reads()) == 1


def test_a_changed_library_is_read_again():
    from routers.library import _get_supabase_cache

    db = _db()
    _get_supabase_cache(db, user_id="user-1", columns="albums")
    # Another instance synced: the row has new albums and a new synced_at.
    row = db.data["library_cache"][0]
    row["albums"] = ALBUMS[:1]
    row["synced_at"] = "2026-12-31T00:00:00Z"

    again = _get_supabase_cache(db, user_id="user-1", columns="albums, synced_at")

    assert again["albums"] == ALBUMS[:1]
    assert again["synced_at"] == "2026-12-31T00:00:00Z"
    assert len(db.album_reads()) == 2


def test_other_columns_still_come_from_the_database():
    from routers.library import _get_supabase_cache

    db = _db()
    _get_supabase_cache(db, user_id="user-1", columns="albums")
    db.data["library_cache"][0]["artist_images"] = {"A": "http://img"}

    row = _get_supabase_cache(db, user_id="user-1", columns="albums, artist_images")

    assert row["artist_images"] == {"A": "http://img"}
    assert row["albums"] == ALBUMS
    assert len(db.album_reads()) == 1


def test_a_missing_row_is_none():
    from routers.library import _get_supabase_cache

    assert _get_supabase_cache(FakeDB({}), user_id="user-1", columns="albums") is None


def test_saving_the_library_forgets_the_copy_and_sends_nothing_back():
    from routers.library import _get_supabase_cache, _save_supabase_cache

    db = _db()
    _get_supabase_cache(db, user_id="user-1", columns="albums")
    _save_supabase_cache(db, ALBUMS[:2], 2, "user-1")

    assert db.writes == [("library_cache", "upsert", album_cache.MINIMAL)]
    assert (
        _get_supabase_cache(db, user_id="user-1", columns="albums")["albums"]
        == ALBUMS[:2]
    )


def test_copies_are_per_user():
    from routers.library import _get_supabase_cache

    db = _db()
    db.data["library_cache"].append(
        {
            "id": "user-2",
            "user_id": "user-2",
            "albums": [],
            "synced_at": "2026-12-30T00:00:00Z",
        }
    )
    _get_supabase_cache(db, user_id="user-1", columns="albums")

    assert _get_supabase_cache(db, user_id="user-2", columns="albums")["albums"] == []


def test_the_cache_stays_under_its_album_budget(monkeypatch):
    monkeypatch.setattr(album_cache, "MAX_CACHED_ALBUMS", 5)
    album_cache.put("u1", "s", [{}] * 3)
    album_cache.put("u2", "s", [{}] * 3)

    assert album_cache.get("u1", "s") is None  # oldest dropped
    assert album_cache.get("u2", "s") is not None
    album_cache.put("u3", "s", [{}] * 9)  # bigger than the budget: not kept
    assert album_cache.get("u3", "s") is None


def test_startup_skips_the_album_list_when_the_app_has_this_copy():
    db = _db()
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER

    res = client.get("/startup", params={"library_since": "2026-12-30T00:00:00Z"})

    assert res.status_code == 200
    assert res.json()["library"] == {
        "albums": None,
        "unchanged": True,
        "last_synced": "2026-12-30T00:00:00Z",
    }
    assert db.album_reads() == []


def test_startup_sends_the_album_list_when_the_app_copy_is_old():
    db = _db()
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER

    res = client.get("/startup", params={"library_since": "2026-12-01T00:00:00Z"})

    assert res.json()["library"] == {
        "albums": ALBUMS,
        "total": 3,
        "last_synced": "2026-12-30T00:00:00Z",
    }


def test_artist_image_writes_send_nothing_back():
    from unittest.mock import MagicMock

    from spotify_client import get_user_spotify

    db = _db()
    db.data["library_cache"][0]["albums"] = [
        {"service_id": "a0", "artists": [{"name": "A", "id": "ar1"}]}
    ]
    sp = MagicMock()
    sp.artists.return_value = {
        "artists": [{"id": "ar1", "images": [{"url": "http://img", "height": 64}]}]
    }
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    app.dependency_overrides[get_user_spotify] = lambda: sp

    res = client.get("/library/artist-images")

    assert res.status_code == 200
    assert db.writes == [("library_cache", "update", album_cache.MINIMAL)]
