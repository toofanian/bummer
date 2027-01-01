"""Library sync in chunks (#544): big libraries stay under Vercel's 4.5 MB
request and response limit, and a sync that stops partway changes nothing."""

import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

import routers.library as library
from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)

USER = {"user_id": "user-1", "token": "t"}


class _Query:
    def __init__(self, db, table, op, payload=None):
        self.db, self.table, self.op, self.payload = db, table, op, payload
        self.filters = []
        self.order_col = None

    def select(self, *_):
        return self

    def eq(self, col, val):
        self.filters.append(lambda r: r.get(col) == val)
        return self

    def neq(self, col, val):
        self.filters.append(lambda r: r.get(col) != val)
        return self

    def lt(self, col, val):
        self.filters.append(lambda r: r.get(col) < val)
        return self

    def order(self, col, **_):
        self.order_col = col
        return self

    def _match(self, rows):
        return [r for r in rows if all(f(r) for f in self.filters)]

    def execute(self):
        rows = self.db.rows.setdefault(self.table, [])
        if self.op == "select":
            out = self._match(rows)
            if self.order_col:
                out = sorted(out, key=lambda r: r[self.order_col])
            return type("R", (), {"data": [dict(r) for r in out]})()
        if self.op == "delete":
            gone = self._match(rows)
            self.db.rows[self.table] = [r for r in rows if r not in gone]
            return type("R", (), {"data": []})()
        if self.op == "upsert":
            row = dict(self.payload)
            key = (row["user_id"], row["sync_id"], row["idx"])
            self.db.rows[self.table] = [
                r for r in rows if (r["user_id"], r["sync_id"], r["idx"]) != key
            ]
            # Like the column default: now() (a fixed date broke once it
            # was over an hour old, and chunk 0 cleared it as abandoned).
            row.setdefault("created_at", datetime.now(UTC).isoformat())
            self.db.rows[self.table].append(row)
            self.db.upserts.append((self.table, row))
            return type("R", (), {"data": []})()
        raise AssertionError(self.op)


class _Table:
    def __init__(self, db, name):
        self.db, self.name = db, name

    def select(self, *_):
        return _Query(self.db, self.name, "select")

    def delete(self):
        return _Query(self.db, self.name, "delete")

    def upsert(self, payload, **_):
        return _Query(self.db, self.name, "upsert", payload)


class FakeDB:
    def __init__(self):
        self.rows = {}
        self.upserts = []

    def table(self, name):
        return _Table(self, name)


@pytest.fixture
def db(monkeypatch):
    fake = FakeDB()
    app.dependency_overrides[get_authed_db] = lambda: fake
    app.dependency_overrides[get_current_user] = lambda: USER
    commits = []

    def fake_commit(db_, user_id, albums, expected_total):
        commits.append((user_id, albums, expected_total))
        return {"total": len(albums), "joined": []}

    monkeypatch.setattr(library, "_commit_albums", fake_commit)
    fake.commits = commits
    yield fake
    app.dependency_overrides.clear()


def albums(start, n):
    return [
        {"service_id": f"a{i}", "name": f"Album {i}"} for i in range(start, start + n)
    ]


def send_chunk(sync_id, idx, items):
    return client.post(
        "/library/sync-chunk",
        json={"sync_id": sync_id, "index": idx, "albums": items},
    )


def test_chunks_then_commit_writes_every_album_in_order(db):
    sid = str(uuid.uuid4())
    assert send_chunk(sid, 1, albums(2, 2)).status_code == 200
    assert send_chunk(sid, 0, albums(0, 2)).status_code == 200

    res = client.post(
        "/library/sync-complete",
        json={"sync_id": sid, "chunks": 2, "expected_total": 4},
    )

    assert res.status_code == 200
    assert res.json()["total"] == 4
    user_id, committed, expected = db.commits[0]
    assert user_id == "user-1"
    assert [a["service_id"] for a in committed] == ["a0", "a1", "a2", "a3"]
    assert expected == 4
    # The staged chunks are gone once committed.
    assert db.rows["library_sync_chunks"] == []


def test_missing_chunk_commits_nothing(db):
    sid = str(uuid.uuid4())
    send_chunk(sid, 0, albums(0, 2))

    res = client.post(
        "/library/sync-complete",
        json={"sync_id": sid, "chunks": 2, "expected_total": 4},
    )

    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "sync_incomplete"
    assert db.commits == []


def test_two_syncs_at_once_do_not_mix(db):
    # Two devices of one account syncing at the same time: each commit reads
    # only its own sync's chunks, and leaves the other sync's alone.
    phone, mac = str(uuid.uuid4()), str(uuid.uuid4())
    send_chunk(phone, 0, albums(0, 2))
    send_chunk(mac, 0, albums(100, 2))
    send_chunk(phone, 1, albums(2, 2))
    send_chunk(mac, 1, albums(102, 2))

    res = client.post("/library/sync-complete", json={"sync_id": phone, "chunks": 2})

    assert res.status_code == 200
    _, committed, _ = db.commits[0]
    assert [a["service_id"] for a in committed] == ["a0", "a1", "a2", "a3"]
    assert {r["sync_id"] for r in db.rows["library_sync_chunks"]} == {mac}

    res = client.post("/library/sync-complete", json={"sync_id": mac, "chunks": 2})
    _, committed, _ = db.commits[1]
    assert [a["service_id"] for a in committed] == ["a100", "a101", "a102", "a103"]


def test_refused_commit_clears_its_chunks(db):
    # The app starts a new sync_id after a refused commit, so its chunks are
    # never needed again; clearing them keeps retries under the row cap.
    sid = str(uuid.uuid4())
    other = str(uuid.uuid4())
    send_chunk(sid, 0, albums(0, 2))
    send_chunk(other, 0, albums(10, 1))

    res = client.post("/library/sync-complete", json={"sync_id": sid, "chunks": 2})

    assert res.status_code == 409
    assert {r["sync_id"] for r in db.rows["library_sync_chunks"]} == {other}


def test_failed_commit_clears_its_chunks(db, monkeypatch):
    def boom(*_):
        raise RuntimeError("database down")

    monkeypatch.setattr(library, "_commit_albums", boom)
    sid = str(uuid.uuid4())
    send_chunk(sid, 0, albums(0, 2))

    res = TestClient(app, raise_server_exceptions=False).post(
        "/library/sync-complete", json={"sync_id": sid, "chunks": 1}
    )

    assert res.status_code == 500

    assert db.rows["library_sync_chunks"] == []


def test_chunks_of_another_user_are_not_read(db):
    sid = str(uuid.uuid4())
    db.rows["library_sync_chunks"] = [
        {
            "user_id": "someone-else",
            "sync_id": sid,
            "idx": 0,
            "albums": albums(0, 1),
            "created_at": "2026-12-31T10:00:00+00:00",
        }
    ]

    res = client.post("/library/sync-complete", json={"sync_id": sid, "chunks": 1})

    assert res.status_code == 409
    assert db.commits == []


def test_chunk_is_stored_for_the_signed_in_user(db):
    sid = str(uuid.uuid4())
    send_chunk(sid, 0, albums(0, 3))

    table, row = db.upserts[0]
    assert table == "library_sync_chunks"
    assert row["user_id"] == "user-1"
    assert row["sync_id"] == sid
    assert row["idx"] == 0
    assert len(row["albums"]) == 3


def test_first_chunk_clears_old_abandoned_syncs(db):
    db.rows["library_sync_chunks"] = [
        {
            "user_id": "user-1",
            "sync_id": "old",
            "idx": 0,
            "albums": [],
            "created_at": "2026-12-30T00:00:00+00:00",
        },
        {
            "user_id": "someone-else",
            "sync_id": "theirs",
            "idx": 0,
            "albums": [],
            "created_at": "2026-12-30T00:00:00+00:00",
        },
    ]
    send_chunk(str(uuid.uuid4()), 0, albums(0, 1))

    left = {(r["user_id"], r["sync_id"]) for r in db.rows["library_sync_chunks"]}
    assert ("user-1", "old") not in left
    assert ("someone-else", "theirs") in left


def test_chunk_size_and_index_are_bounded(db):
    sid = str(uuid.uuid4())
    too_many = albums(0, library.MAX_CHUNK_ALBUMS + 1)
    assert send_chunk(sid, 0, too_many).status_code == 422
    assert send_chunk(sid, library.MAX_SYNC_CHUNKS, albums(0, 1)).status_code == 422
    assert send_chunk("not-a-uuid", 0, albums(0, 1)).status_code == 422


def test_commit_refuses_album_without_id_in_a_chunk(db):
    sid = str(uuid.uuid4())
    db.rows["library_sync_chunks"] = [
        {
            "user_id": "user-1",
            "sync_id": sid,
            "idx": 0,
            "albums": [{"name": "no id"}],
            "created_at": "2026-12-31T10:00:00+00:00",
        }
    ]
    res = client.post("/library/sync-complete", json={"sync_id": sid, "chunks": 1})
    assert res.status_code == 422
    assert db.commits == []


def test_commit_needs_albums_or_a_sync_id(db):
    res = client.post("/library/sync-complete", json={"expected_total": 3})
    assert res.status_code == 422


def test_old_single_request_commit_still_works(db):
    res = client.post("/library/sync-complete", json={"albums": albums(0, 2)})
    assert res.status_code == 200
    assert [a["service_id"] for a in db.commits[0][1]] == ["a0", "a1"]


# Reading the library in pages -------------------------------------------------


def _cache(db, n):
    db.rows["library_cache"] = [
        {
            "id": "user-1",
            "user_id": "user-1",
            "albums": albums(0, n),
            "synced_at": "2026-12-31T09:00:00+00:00",
        }
    ]


def test_albums_can_be_read_in_pages(db):
    _cache(db, 5)
    res = client.get("/library/albums?offset=2&limit=2")
    body = res.json()
    assert [a["service_id"] for a in body["albums"]] == ["a2", "a3"]
    assert body["total"] == 5
    assert body["last_synced"] == "2026-12-31T09:00:00+00:00"


def test_albums_without_paging_return_everything(db):
    _cache(db, 3)
    body = client.get("/library/albums").json()
    assert len(body["albums"]) == 3
    assert body["total"] == 3


def test_page_size_is_bounded(db):
    _cache(db, 1)
    assert (
        client.get(f"/library/albums?limit={library.MAX_PAGE_ALBUMS + 1}").status_code
        == 422
    )


def test_startup_leaves_out_a_big_library(monkeypatch):
    monkeypatch.setattr(library, "STARTUP_MAX_ALBUMS", 3)
    lib = {"albums": albums(0, 4), "total": 4, "last_synced": "s"}
    out = library.trim_for_startup(lib)
    assert out == {"albums": None, "total": 4, "last_synced": "s", "paged": True}


def test_startup_keeps_a_small_library(monkeypatch):
    monkeypatch.setattr(library, "STARTUP_MAX_ALBUMS", 3)
    lib = {"albums": albums(0, 3), "total": 3, "last_synced": "s"}
    assert library.trim_for_startup(lib) is lib
    assert library.trim_for_startup(None) is None


def test_startup_route_pages_a_big_library(monkeypatch):
    import routers.startup as startup

    monkeypatch.setattr(library, "STARTUP_MAX_ALBUMS", 2)
    lib = {"albums": albums(0, 3), "total": 3, "last_synced": "s"}
    monkeypatch.setattr(
        startup, "library_and_label_logos", lambda db, uid, *_: (lib, {}, [])
    )
    covers = []
    monkeypatch.setattr(
        startup, "add_index_covers", lambda index, al: covers.append(len(al))
    )
    for name in ("collections_with_counts",):
        monkeypatch.setattr(startup, name, lambda db: [])
    for name in (
        "album_index_ids",
        "collection_folder_map",
        "folder_rows",
        "label_alias_map",
        "listen_count_map",
        "saved_album_list",
        "connected_services",
    ):
        value = [{"x": 1}] if name == "saved_album_list" else {}
        monkeypatch.setattr(startup, name, lambda db, uid, v=value: v)
    app.dependency_overrides[get_authed_db] = lambda: FakeDB()
    app.dependency_overrides[get_current_user] = lambda: USER
    try:
        body = client.get("/startup").json()
    finally:
        app.dependency_overrides.clear()
    assert body["library"]["paged"] is True
    assert body["library"]["albums"] is None
    # Tag covers still come from the whole library.
    assert covers == [3]
