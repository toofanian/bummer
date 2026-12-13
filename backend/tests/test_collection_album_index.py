"""GET /collections/album-index: one request for every collection's album ids
and first covers (replaces N per-collection /albums calls on the frontend)."""

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)
USER = {"user_id": "user-1", "token": "t"}


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters, self.range_ = db, table, [], None

    def select(self, *_a, **_k):
        return self

    def eq(self, col, val):
        self.filters.append((col, val))
        return self

    def order(self, *_a, **_k):
        return self

    def range(self, start, end):
        self.range_ = (start, end)
        return self

    def execute(self):
        rows = list(self.db.data.get(self.table, []))
        for col, val in self.filters:
            rows = [r for r in rows if r.get(col) == val]
        if self.table == "collection_albums":
            rows.sort(key=lambda r: (r["collection_id"], r["position"]))
        if self.range_:
            self.db.ranges.append(self.range_)
            start, end = self.range_
            rows = rows[start : end + 1]

        class R:
            pass

        r = R()
        r.data = rows
        return r


class FakeDB:
    def __init__(self, data):
        self.data, self.ranges = data, []

    def table(self, name):
        return _Query(self, name)


def _album(sid, image=True):
    return {
        "service_id": sid,
        "name": f"Album {sid}",
        "artists": [{"name": "A"}],
        "image_url": f"http://img/{sid}.jpg" if image else None,
    }


def _setup(monkeypatch, data, cache):
    import routers.library as library_module

    monkeypatch.setattr(
        library_module, "get_album_cache", lambda db=None, user_id=None: cache
    )
    db = FakeDB(data)
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    return db


def teardown_function():
    app.dependency_overrides.clear()


def test_returns_album_ids_and_first_four_covers_per_collection(monkeypatch):
    cache = [_album(f"a{i}") for i in range(6)]
    data = {
        "collections": [
            {"id": "c1", "user_id": "user-1"},
            {"id": "c2", "user_id": "user-1"},
        ],
        "collection_albums": [
            {"collection_id": "c1", "service_id": f"a{i}", "position": i}
            for i in range(6)
        ]
        + [{"collection_id": "c2", "service_id": "a5", "position": 0}],
    }
    _setup(monkeypatch, data, cache)

    res = client.get("/collections/album-index")

    assert res.status_code == 200
    body = res.json()["collections"]
    assert body["c1"]["album_ids"] == [f"a{i}" for i in range(6)]
    assert [c["service_id"] for c in body["c1"]["covers"]] == ["a0", "a1", "a2", "a3"]
    assert body["c1"]["covers"][0] == {
        "service_id": "a0",
        "name": "Album a0",
        "image_url": "http://img/a0.jpg",
    }
    assert body["c2"]["album_ids"] == ["a5"]


def test_includes_empty_collections(monkeypatch):
    data = {"collections": [{"id": "c1", "user_id": "user-1"}], "collection_albums": []}
    _setup(monkeypatch, data, [])
    body = client.get("/collections/album-index").json()["collections"]
    assert body == {"c1": {"album_ids": [], "covers": []}}


def test_ignores_rows_for_other_users_collections(monkeypatch):
    data = {
        "collections": [
            {"id": "mine", "user_id": "user-1"},
            {"id": "theirs", "user_id": "user-2"},
        ],
        "collection_albums": [
            {"collection_id": "mine", "service_id": "a1", "position": 0},
            {"collection_id": "theirs", "service_id": "a2", "position": 0},
        ],
    }
    _setup(monkeypatch, data, [_album("a1"), _album("a2")])
    body = client.get("/collections/album-index").json()["collections"]
    assert set(body) == {"mine"}


def test_album_ids_include_albums_missing_from_library_cache_but_covers_do_not(
    monkeypatch,
):
    data = {
        "collections": [{"id": "c1", "user_id": "user-1"}],
        "collection_albums": [
            {"collection_id": "c1", "service_id": "gone", "position": 0},
            {"collection_id": "c1", "service_id": "a1", "position": 1},
        ],
    }
    _setup(monkeypatch, data, [_album("a1")])
    body = client.get("/collections/album-index").json()["collections"]
    assert body["c1"]["album_ids"] == ["gone", "a1"]
    assert [c["service_id"] for c in body["c1"]["covers"]] == ["a1"]


def test_pages_through_more_than_one_page_of_rows(monkeypatch):
    rows = [
        {"collection_id": "c1", "service_id": f"a{i}", "position": i}
        for i in range(2500)
    ]
    data = {
        "collections": [{"id": "c1", "user_id": "user-1"}],
        "collection_albums": rows,
    }
    db = _setup(monkeypatch, data, [])
    body = client.get("/collections/album-index").json()["collections"]
    assert len(body["c1"]["album_ids"]) == 2500
    assert len(db.ranges) >= 3
