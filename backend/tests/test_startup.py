"""GET /startup: everything the app needs on open, in one request (#317).

Replaces seven first-load requests (/library/albums, /collections,
/collections/album-index, /collection-folders, /folders, /labels/aliases,
/library/listen-counts) and reads the library cache once instead of twice.
"""

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)
USER = {"user_id": "user-1", "token": "t"}


class _Result:
    def __init__(self, data):
        self.data = data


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
        self.db.reads.append(self.table)
        if self.table in self.db.broken:
            raise RuntimeError(f"{self.table} is down")
        rows = [dict(r) for r in self.db.data.get(self.table, [])]
        for col, val in self.filters:
            rows = [r for r in rows if r.get(col) == val]
        if self.range_:
            start, end = self.range_
            rows = rows[start : end + 1]
        return _Result(rows)


class _Rpc:
    def __init__(self, db, name, params):
        self.db, self.name, self.params = db, name, params

    def execute(self):
        assert self.name == "album_listen_counts"
        self.db.reads.append("play_history")
        if "play_history" in self.db.broken:
            raise RuntimeError("play_history is down")
        counts = {}
        for r in self.db.data.get("play_history", []):
            if r.get("user_id") == self.params["p_user_id"]:
                counts[r["album_id"]] = counts.get(r["album_id"], 0) + 1
        return _Result(counts)


class FakeDB:
    def __init__(self, data, broken=()):
        self.data, self.broken, self.reads = data, set(broken), []

    def table(self, name):
        return _Query(self, name)

    def rpc(self, name, params):
        return _Rpc(self, name, params)


ALBUMS = [
    {
        "service_id": f"a{i}",
        "name": f"Album {i}",
        "artists": [{"name": "A"}],
        "image_url": f"http://img/a{i}.jpg",
    }
    for i in range(3)
]

DATA = {
    "library_cache": [
        {"id": "user-1", "albums": ALBUMS, "synced_at": "2026-12-15T00:00:00Z"},
        {"id": "user-2", "albums": [{"service_id": "x"}], "synced_at": None},
    ],
    "collections": [
        {
            "id": "c1",
            "user_id": "user-1",
            "name": "Jazz",
            "position": 0,
            "collection_albums": [{"count": 2}],
        },
    ],
    "collection_albums": [
        {"collection_id": "c1", "service_id": "a0", "position": 0},
        {"collection_id": "c1", "service_id": "a2", "position": 1},
    ],
    "collection_tags": [{"collection_id": "c1", "tag_id": "f1"}],
    "tags": [
        {"id": "f1", "user_id": "user-1", "name": "Moods", "position": 0},
        {"id": "f2", "user_id": "user-2", "name": "Theirs", "position": 0},
    ],
    "label_aliases": [
        {"user_id": "user-1", "raw_key": "warp", "canonical": "Warp Records"},
        {"user_id": "user-2", "raw_key": "xl", "canonical": "XL"},
    ],
    "music_tokens": [
        {"user_id": "user-1", "service_type": "spotify"},
        {"user_id": "user-2", "service_type": "apple_music"},
    ],
    "play_history": [
        {"user_id": "user-1", "album_id": "a0"},
        {"user_id": "user-1", "album_id": "a0"},
        {"user_id": "user-1", "album_id": "a1"},
        {"user_id": "user-2", "album_id": "a1"},
    ],
}


def _setup(data=DATA, broken=()):
    db = FakeDB(data, broken)
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    return db


def teardown_function():
    app.dependency_overrides.clear()


def test_returns_everything_the_app_loads_on_open():
    _setup()

    res = client.get("/startup")

    assert res.status_code == 200
    body = res.json()
    assert body["library"] == {
        "albums": ALBUMS,
        "total": 3,
        "last_synced": "2026-12-15T00:00:00Z",
    }
    assert body["collections"] == [
        {
            "id": "c1",
            "user_id": "user-1",
            "name": "Jazz",
            "position": 0,
            "album_count": 2,
        }
    ]
    assert body["album_index"]["c1"]["album_ids"] == ["a0", "a2"]
    assert [c["service_id"] for c in body["album_index"]["c1"]["covers"]] == [
        "a0",
        "a2",
    ]
    assert body["collection_folders"] == {"c1": ["f1"]}
    assert [f["id"] for f in body["folders"]] == ["f1"]
    assert body["label_aliases"] == {"warp": "Warp Records"}
    assert body["listen_counts"] == {"a0": 2, "a1": 1}


def test_says_which_streaming_services_are_connected():
    """#397: no service connected is a normal state, not an error."""
    _setup()
    assert client.get("/startup").json()["services"] == ["spotify"]

    _setup({**DATA, "music_tokens": []})
    assert client.get("/startup").json()["services"] == []


def test_reads_the_library_cache_once():
    db = _setup()

    client.get("/startup")

    # A synced_at probe, then the album list itself, once (#532).
    assert db.reads.count("library_cache") == 2


def test_empty_library_matches_library_albums():
    _setup({**DATA, "library_cache": []})

    body = client.get("/startup").json()

    assert body["library"] == {"albums": [], "total": 0, "last_synced": None}
    assert body["album_index"]["c1"]["covers"] == []


def test_a_failing_part_comes_back_null_and_the_rest_still_loads():
    _setup(broken={"tags", "play_history"})

    res = client.get("/startup")

    assert res.status_code == 200
    body = res.json()
    assert body["folders"] is None
    assert body["listen_counts"] is None
    assert body["library"]["total"] == 3
    assert body["collections"][0]["id"] == "c1"


def test_a_failing_library_read_leaves_the_album_index_without_covers():
    _setup(broken={"library_cache"})

    body = client.get("/startup").json()

    assert body["library"] is None
    assert body["album_index"]["c1"] == {"album_ids": ["a0", "a2"], "covers": []}


def test_failing_collections_also_drop_the_parts_built_from_them():
    _setup(broken={"collections"})

    body = client.get("/startup").json()

    assert body["collections"] is None
    assert body["album_index"] is None
    assert body["collection_folders"] is None
    assert body["library"]["total"] == 3


def test_requires_sign_in():
    app.dependency_overrides.clear()

    res = client.get("/startup")

    assert res.status_code == 401


def test_label_logos_part_has_the_cached_answers_the_client_need_not_ask_for(
    monkeypatch,
):
    # The Labels tab shows these at once instead of waiting on
    # POST /library/label-logos, which may spend seconds on new lookups.
    from datetime import date

    import label_logos
    from routers import library

    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    today = date.today().isoformat()
    logos = {
        "warp": {"url": "http://logo/warp.png", "dark": False},
        "xl": {
            "url": None,
            "checked": today,
            "fanart": False,
            "v": library.LABEL_LOOKUP_VERSION,
        },
        # A miss from an older lookup is looked up again: sent as no logo
        # (the label shows its cover at once) and listed as due (#444).
        "old": {"url": None, "checked": today, "fanart": False, "v": 1},
        # Commons SVG logos come without the Special:FilePath redirect.
        "sub pop": {
            "url": "https://commons.wikimedia.org/wiki/Special:FilePath/SubPop.svg?width=330",
            "dark": True,
        },
    }
    row = {**DATA["library_cache"][0], "label_logos": logos}
    db = _setup({**DATA, "library_cache": [row, DATA["library_cache"][1]]})

    body = client.get("/startup").json()

    assert body["label_logos"] == {
        "warp": {"url": "http://logo/warp.png", "dark": False},
        "xl": None,
        "old": None,
        "sub pop": {
            "url": label_logos.direct_logo_url(logos["sub pop"]["url"]),
            "dark": True,
        },
    }
    assert body["label_logos"]["sub pop"]["url"].startswith(
        "https://upload.wikimedia.org/"
    )
    assert body["label_logos_stale"] == ["old"]
    assert body["library"]["total"] == 3
    # A synced_at probe, then the album list itself, once (#532).
    assert db.reads.count("library_cache") == 2


def test_label_logos_part_is_empty_with_nothing_cached():
    _setup()

    body = client.get("/startup").json()

    assert body["label_logos"] == {}
    assert body["label_logos_stale"] == []


def test_label_logos_part_is_null_when_the_library_cache_fails():
    _setup(broken={"library_cache"})

    body = client.get("/startup").json()

    assert body["label_logos"] is None
    assert body["label_logos_stale"] is None


def test_says_whether_to_send_usage_stats(monkeypatch):
    """#508: the app sends health stats only when they are switched on."""
    _setup()
    monkeypatch.delenv("USAGE_STATS", raising=False)
    assert client.get("/startup").json()["usage"] == {"collect": False}

    monkeypatch.setenv("USAGE_STATS", "on")
    assert client.get("/startup").json()["usage"] == {"collect": True}
