"""Albums saved in Bummer from the catalogue (#397 spec sections 3-4).

POST /library/albums stores the browser's MusicBrainz snapshot in
user_albums; DELETE removes it. Both log a library_changes row so Digest's
Changes tab works with no streaming service. The saved albums load on open
as a /startup part and count as part of the library everywhere the cached
library is read.
"""

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)
USER = {"user_id": "user-1", "token": "t"}
MBID = "f5093c06-23e3-404f-aeaa-40f72885ee3a"
KEY = f"mb:{MBID}"


# The columns each table's upserts are keyed on.
UPSERT_KEYS = {
    "user_albums": ("user_id", "album_key"),
    "library_cache": ("id",),
    "album_metadata": ("user_id", "service_id"),
    "collection_albums": ("collection_id", "service_id"),
}


class _Result:
    def __init__(self, data, count=None):
        self.data, self.count = data, count


def _is_minimal(returning):
    return getattr(returning, "value", returning) == "minimal"


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters = db, table, []
        self.op, self.payload, self.order_ = "select", None, None

    def select(self, *_a, **_k):
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
        return self

    def order(self, col, desc=False):
        self.order_ = (col, desc)
        return self

    def upsert(
        self, payload, ignore_duplicates=False, returning=None, count=None, **_k
    ):
        self.op, self.payload = "upsert", payload
        self.ignore_duplicates = ignore_duplicates
        self.minimal, self.count = _is_minimal(returning), count
        return self

    def insert(self, payload, **_k):
        self.op, self.payload = "insert", payload
        return self

    def delete(self):
        self.op = "delete"
        return self

    def update(self, payload, returning=None, count=None):
        self.op, self.payload = "update", payload
        self.minimal, self.count = _is_minimal(returning), count
        return self

    def execute(self):
        res = self._execute()
        if self.op in ("upsert", "update"):
            count = len(res.data) if self.count else None
            if getattr(self, "minimal", False):
                res = _Result([], count)
            else:
                res.count = count
            self.db.returned.setdefault(self.table, 0)
            self.db.returned[self.table] += len(res.data)
        return res

    def _execute(self):
        rows = self.db.data.setdefault(self.table, [])
        if self.op == "upsert":
            cols = UPSERT_KEYS.get(self.table, ("user_id", "album_key"))
            keyed = [
                r
                for r in rows
                if not all(r.get(c) == self.payload.get(c) for c in cols)
            ]
            if self.ignore_duplicates and len(keyed) < len(rows):
                return _Result([])  # ON CONFLICT DO NOTHING
            self.db.data[self.table] = keyed + [dict(self.payload)]
            return _Result([self.payload])
        if self.op == "insert":
            rows.append(dict(self.payload))
            return _Result([self.payload])

        def match(r):
            return all(r.get(c) == v for c, v in self.filters)

        hit = [dict(r) for r in rows if match(r)]
        if self.op == "update":
            for r in rows:
                if match(r):
                    r.update(self.payload)
            return _Result(hit)
        if self.op == "delete":
            self.db.data[self.table] = [r for r in rows if not match(r)]
            return _Result(hit)
        if self.order_:
            col, desc = self.order_
            hit.sort(key=lambda r: r.get(col) or "", reverse=desc)
        return _Result(hit)


class FakeDB:
    def __init__(self, data=None):
        self.data = data or {}
        self.returned = {}  # rows sent back by writes, per table

    def table(self, name):
        return _Query(self, name)


def snapshot(**over):
    album = {
        "service_id": KEY,
        "name": "Blue Train",
        "artists": [
            {"id": "mb:b625448e-bf4a-41c3-a421-72ad46cdb831", "name": "John Coltrane"}
        ],
        "release_date": "1958-01",
        "release_date_precision": "month",
        "total_tracks": 5,
        "image_url": f"https://coverartarchive.org/release-group/{MBID}/front-500",
        "album_type": "album",
        "label": "Blue Note",
        "genres": ["jazz", "hard bop"],
    }
    album.update(over)
    return album


def _setup(data=None, spotify=None):
    """A fake DB; `spotify` is the user's Spotify client (None: none connected)."""
    from routers.saved_albums import optional_user_spotify

    db = FakeDB(data)
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    app.dependency_overrides[optional_user_spotify] = lambda: spotify
    return db


def teardown_function():
    app.dependency_overrides.clear()


def test_save_stores_the_snapshot_and_logs_a_change():
    db = _setup()
    res = client.post("/library/albums", json={"album": snapshot()})
    assert res.status_code == 200
    saved = res.json()["album"]
    assert saved["service_id"] == KEY
    assert saved["added_at"]
    assert saved["source"] == "musicbrainz"
    rows = db.data["user_albums"]
    assert len(rows) == 1
    assert rows[0]["user_id"] == "user-1"
    assert rows[0]["album_key"] == KEY
    assert rows[0]["album"]["name"] == "Blue Train"
    assert db.data["library_changes"] == [
        {"user_id": "user-1", "added_ids": [KEY], "removed_ids": []}
    ]


def test_saving_twice_keeps_one_row_and_one_change():
    db = _setup()
    client.post("/library/albums", json={"album": snapshot()})
    client.post("/library/albums", json={"album": snapshot(name="Blue Train (again)")})
    assert len(db.data["user_albums"]) == 1
    assert len(db.data["library_changes"]) == 1


def test_save_rejects_keys_that_are_not_catalogue_albums():
    _setup()
    res = client.post(
        "/library/albums", json={"album": snapshot(service_id="1lZahjeu4AhPkg9JARZr5F")}
    )
    assert res.status_code == 422


def test_save_rejects_covers_from_other_hosts():
    _setup()
    res = client.post(
        "/library/albums",
        json={"album": snapshot(image_url="https://evil.example/x.png")},
    )
    assert res.status_code == 422


def test_save_rejects_oversized_snapshots():
    _setup()
    res = client.post("/library/albums", json={"album": snapshot(name="x" * 1000)})
    assert res.status_code == 422
    res = client.post(
        "/library/albums",
        json={"album": snapshot(artists=[{"id": "mb:x", "name": "a"}] * 51)},
    )
    assert res.status_code == 422


def test_delete_removes_the_row_and_logs_a_change():
    db = _setup()
    client.post("/library/albums", json={"album": snapshot()})
    res = client.delete(f"/library/albums/{KEY}")
    assert res.status_code == 200
    assert db.data["user_albums"] == []
    assert db.data["library_changes"][-1] == {
        "user_id": "user-1",
        "added_ids": [],
        "removed_ids": [KEY],
    }


def test_deleting_an_album_that_is_not_saved_changes_nothing():
    db = _setup()
    res = client.delete(f"/library/albums/{KEY}")
    assert res.status_code == 200
    assert db.data.get("library_changes", []) == []


def test_saved_albums_are_per_user():
    db = _setup(
        {
            "user_albums": [
                {
                    "user_id": "user-2",
                    "album_key": KEY,
                    "album": snapshot(),
                    "saved_at": "2026-12-01",
                },
            ]
        }
    )
    client.delete(f"/library/albums/{KEY}")
    assert len(db.data["user_albums"]) == 1


def test_startup_carries_saved_albums_newest_first():
    _setup(
        {
            "user_albums": [
                {
                    "user_id": "user-1",
                    "album_key": "mb:old",
                    "album": snapshot(
                        service_id="mb:old", added_at="2026-12-01T00:00:00Z"
                    ),
                    "saved_at": "2026-12-01T00:00:00Z",
                },
                {
                    "user_id": "user-1",
                    "album_key": "mb:new",
                    "album": snapshot(
                        service_id="mb:new", added_at="2026-12-20T00:00:00Z"
                    ),
                    "saved_at": "2026-12-20T00:00:00Z",
                },
                {
                    "user_id": "user-2",
                    "album_key": "mb:other",
                    "album": snapshot(service_id="mb:other"),
                    "saved_at": "2026-12-25T00:00:00Z",
                },
            ]
        }
    )
    body = client.get("/startup").json()
    assert [a["service_id"] for a in body["saved_albums"]] == ["mb:new", "mb:old"]


def test_get_album_cache_includes_saved_albums():
    from routers.library import get_album_cache

    db = FakeDB(
        {
            "library_cache": [
                {"id": "user-1", "albums": [{"service_id": "sp1", "name": "S"}]}
            ],
            "user_albums": [
                {
                    "user_id": "user-1",
                    "album_key": KEY,
                    "album": snapshot(),
                    "saved_at": "2026-12-01",
                }
            ],
        }
    )
    ids = [a["service_id"] for a in get_album_cache(db, user_id="user-1")]
    assert ids == ["sp1", KEY]


def test_catalogue_keys_pass_album_id_validation():
    # Tags, rotation and notes take an album id in the path; mb: keys must pass.
    from pydantic import TypeAdapter

    from validation import ServiceId

    adapter = TypeAdapter(ServiceId)
    assert adapter.validate_python(KEY) == KEY
    for bad in ["mb:not-a-uuid", "mb:../x", "a b", "mb:" + MBID + "/x"]:
        try:
            adapter.validate_python(bad)
        except Exception:
            continue
        raise AssertionError(f"{bad!r} should be rejected")


def test_catalogue_album_tracks_are_not_asked_of_spotify():
    from spotify_client import get_user_spotify

    _setup()

    class Boom:
        def album_tracks(self, *_a, **_k):
            raise AssertionError("Spotify must not be called with an mb: key")

    app.dependency_overrides[get_user_spotify] = lambda: Boom()
    res = client.get(f"/library/albums/{KEY}/tracks")
    assert res.status_code == 404
