"""GET /collection-folders: the whole collection -> folder ids map for the current
user in one request (#196). Replaces the frontend's direct Supabase read of
the collection_tags table."""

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


def _setup(data):
    db = FakeDB(data)
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    return db


def teardown_function():
    app.dependency_overrides.clear()


def test_returns_folder_ids_grouped_by_collection():
    _setup(
        {
            "collections": [
                {"id": "c1", "user_id": "user-1"},
                {"id": "c2", "user_id": "user-1"},
            ],
            "collection_tags": [
                {"collection_id": "c1", "tag_id": "t1"},
                {"collection_id": "c1", "tag_id": "t2"},
                {"collection_id": "c2", "tag_id": "t1"},
            ],
        }
    )

    res = client.get("/collection-folders")

    assert res.status_code == 200
    body = res.json()
    assert sorted(body["c1"]) == ["t1", "t2"]
    assert body["c2"] == ["t1"]


def test_leaves_out_collections_in_no_folder():
    _setup(
        {
            "collections": [{"id": "c1", "user_id": "user-1"}],
            "collection_tags": [],
        }
    )
    assert client.get("/collection-folders").json() == {}


def test_ignores_rows_for_other_users_collections():
    _setup(
        {
            "collections": [
                {"id": "mine", "user_id": "user-1"},
                {"id": "theirs", "user_id": "user-2"},
            ],
            "collection_tags": [
                {"collection_id": "mine", "tag_id": "t1"},
                {"collection_id": "theirs", "tag_id": "t9"},
            ],
        }
    )
    assert client.get("/collection-folders").json() == {"mine": ["t1"]}


def test_pages_through_more_than_one_page_of_rows():
    rows = [{"collection_id": "c1", "tag_id": f"t{i}"} for i in range(2500)]
    db = _setup(
        {
            "collections": [{"id": "c1", "user_id": "user-1"}],
            "collection_tags": rows,
        }
    )
    body = client.get("/collection-folders").json()
    assert len(body["c1"]) == 2500
    assert len(db.ranges) >= 3
