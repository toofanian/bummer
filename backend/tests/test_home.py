from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

FAKE_USER_ID = "test-user-id-123"
FAKE_USER = {"user_id": FAKE_USER_ID, "token": "fake-token"}


def mock_db(recent_rows=None):
    db = MagicMock()
    db.table.return_value.insert.return_value.execute.return_value = MagicMock(data=[])
    # Sync inserts skip rows already there and answer the ones they wrote.
    db.table.return_value.upsert.side_effect = lambda rows, **kw: MagicMock(
        execute=MagicMock(return_value=MagicMock(data=rows))
    )
    # Plays of the album in the last few minutes (log dedup, #419).
    db.table.return_value.select.return_value.eq.return_value.gte.return_value.limit.return_value.execute.return_value = MagicMock(
        data=recent_rows or []
    )
    # Plays since the oldest recently played entry (history sync, #419).
    db.table.return_value.select.return_value.gte.return_value.execute.return_value = (
        MagicMock(data=recent_rows or [])
    )
    return db


def mock_spotify():
    return MagicMock()


def setup_overrides(db=None, sp=None):
    app.dependency_overrides[get_authed_db] = lambda: db or mock_db()
    app.dependency_overrides[get_user_spotify] = lambda: sp or mock_spotify()
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def clear_overrides():
    app.dependency_overrides.clear()


def test_log_play_inserts_row():
    db = mock_db()
    setup_overrides(db=db)
    try:
        res = client.post("/home/history/log", json={"album_id": "abc123"})
        assert res.status_code == 204
        db.table.assert_called_with("play_history")
        db.table.return_value.insert.assert_called_once_with(
            {"album_id": "abc123", "user_id": FAKE_USER_ID}
        )
    finally:
        clear_overrides()


def test_log_play_skips_a_play_just_logged_for_the_same_album():
    """Two open devices, or a history sync, may log the same listen (#419)."""
    db = mock_db(recent_rows=[{"played_at": "2026-12-27T12:00:00+00:00"}])
    setup_overrides(db=db)
    try:
        res = client.post("/home/history/log", json={"album_id": "abc123"})
        assert res.status_code == 204
        db.table.return_value.insert.assert_not_called()
    finally:
        clear_overrides()


def test_log_play_requires_album_id():
    setup_overrides()
    try:
        res = client.post("/home/history/log", json={})
        assert res.status_code == 422
    finally:
        clear_overrides()


def mock_db_with_play_history(rows):
    """Mock DB that returns play_history rows and empty library cache.

    The recently_played query uses .select().order().limit().execute() (no .gte()).
    The rediscover/recommended queries use .select().gte().execute().
    """
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            # Chain for recently_played: .select().order().limit().execute()
            mock_table.select.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
                data=rows
            )
            # Chain for rediscover/recommended: .select().gte().execute()
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=rows)
            )
            # Also support .select().gte().order().execute() in case it's still used
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=rows
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[])
            )
        return mock_table

    db.table.side_effect = table_router
    return db


ALBUM_CACHE = [
    {
        "service_id": "album1",
        "name": "Album One",
        "artists": ["Artist A"],
        "image_url": "https://img/1.jpg",
        "release_date": "2020-01-01",
        "added_at": "2024-01-15T00:00:00Z",
    },
    {
        "service_id": "album2",
        "name": "Album Two",
        "artists": ["Artist B"],
        "image_url": "https://img/2.jpg",
        "release_date": "2021-06-01",
        "added_at": "2024-03-01T00:00:00Z",
    },
    {
        "service_id": "album3",
        "name": "Album Three",
        "artists": ["Artist A"],
        "image_url": "https://img/3.jpg",
        "release_date": "2019-03-15",
        "added_at": "2023-12-01T00:00:00Z",
    },
]


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_returns_recently_played_deduped(mock_cache):
    """recently_played returns deduped albums keeping first (most recent) occurrence."""
    now = datetime.now(timezone.utc)
    rows = [
        {"album_id": "album1", "played_at": now.isoformat()},
        {"album_id": "album2", "played_at": (now - timedelta(hours=1)).isoformat()},
        {"album_id": "album1", "played_at": (now - timedelta(hours=2)).isoformat()},
    ]
    db = mock_db_with_play_history(rows)
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        assert res.status_code == 200
        data = res.json()
        recently_played_ids = [a["service_id"] for a in data["recently_played"]]
        assert recently_played_ids == ["album1", "album2"]
        # Verify old keys are gone
        assert "today" not in data
        assert "this_week" not in data
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_empty_history(mock_cache):
    db = mock_db_with_play_history([])
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        assert res.status_code == 200
        data = res.json()
        assert data["recently_played"] == []
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache")
def test_home_recently_played_capped_at_60(mock_cache):
    """When more than 60 unique albums are played, only the 60 most recent are returned."""
    albums = [
        {
            "service_id": f"album{i}",
            "name": f"Album {i}",
            "artists": ["Artist X"],
            "image_url": f"https://img/{i}.jpg",
            "release_date": "2020-01-01",
            "added_at": "2024-01-01T00:00:00Z",
        }
        for i in range(1, 66)
    ]
    mock_cache.return_value = albums

    now = datetime.now(timezone.utc)
    # 65 unique plays, most recent first
    rows = [
        {"album_id": f"album{i}", "played_at": (now - timedelta(hours=i)).isoformat()}
        for i in range(1, 66)
    ]
    db = mock_db_with_play_history(rows)
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        assert res.status_code == 200
        data = res.json()
        assert len(data["recently_played"]) == 60
        ids = [a["service_id"] for a in data["recently_played"]]
        assert ids == [f"album{i}" for i in range(1, 61)]
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_rediscover_returns_unplayed_albums(mock_cache):
    """Albums not played in 60+ days should appear in rediscover."""
    old_play = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
    rows = [
        {"album_id": "album1", "played_at": old_play},
    ]
    db = mock_db_with_play_history(rows)
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        data = res.json()
        rediscover_ids = [a["service_id"] for a in data["rediscover"]]
        assert set(rediscover_ids).issubset({"album1", "album2", "album3"})
        assert len(rediscover_ids) <= 60
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_rediscover_excludes_recently_played(mock_cache):
    """Albums played within 60 days should NOT appear in rediscover."""
    recent_play = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()
    rows = [
        {"album_id": "album1", "played_at": recent_play},
    ]
    db = mock_db_with_play_history(rows)
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        data = res.json()
        rediscover_ids = [a["service_id"] for a in data["rediscover"]]
        assert "album1" not in rediscover_ids
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_recommended_by_frequent_artists(mock_cache):
    """Recommended should return albums by recently played artists, excluding those in recently played."""
    now = datetime.now(timezone.utc)
    rows = [
        {"album_id": "album1", "played_at": (now - timedelta(days=1)).isoformat()},
        {"album_id": "album1", "played_at": (now - timedelta(days=2)).isoformat()},
        {"album_id": "album1", "played_at": (now - timedelta(days=3)).isoformat()},
    ]
    db = mock_db_with_play_history(rows)
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        data = res.json()
        rec_ids = [a["service_id"] for a in data["recommended"]]
        assert "album3" in rec_ids  # by Artist A, not in recently played
        assert "album1" not in rec_ids  # in recently played section, excluded
    finally:
        clear_overrides()


@patch("routers.home.get_album_cache", return_value=ALBUM_CACHE)
def test_home_returns_recently_added(mock_cache):
    db = mock_db_with_play_history([])
    setup_overrides(db=db)
    try:
        res = client.get("/home")
        assert res.status_code == 200
        data = res.json()
        assert "recently_added" in data
        ids = [a["service_id"] for a in data["recently_added"]]
        # Should be sorted by added_at descending
        assert ids == ["album2", "album1", "album3"]
    finally:
        clear_overrides()


def _spotify_unavailable():
    raise AssertionError("Spotify credentials should not be loaded")


def test_home_does_not_load_spotify_credentials():
    """/home reads only the cache and play history (#232): no token lookup."""
    setup_overrides(db=mock_db_with_play_history([]))
    app.dependency_overrides[get_user_spotify] = _spotify_unavailable
    try:
        res = client.get("/home")
        assert res.status_code == 200
    finally:
        clear_overrides()


def test_log_play_does_not_load_spotify_credentials():
    setup_overrides()
    app.dependency_overrides[get_user_spotify] = _spotify_unavailable
    try:
        res = client.post("/home/history/log", json={"album_id": "abc123"})
        assert res.status_code == 204
    finally:
        clear_overrides()


def test_home_runs_its_three_queries_concurrently():
    """Library cache and the two play_history reads are independent; run
    one after another they cost three round trips (#234)."""
    import threading

    barrier = threading.Barrier(3, timeout=2)

    def wait_then(data):
        def execute():
            barrier.wait()  # raises BrokenBarrierError if the calls are serial
            return MagicMock(data=data)

        return execute

    db = MagicMock()
    select = db.table.return_value.select.return_value
    select.order.return_value.limit.return_value.execute.side_effect = wait_then([])
    select.gte.return_value.execute.side_effect = wait_then([])

    def cache(db_arg, user_id=None):
        barrier.wait()
        return ALBUM_CACHE

    setup_overrides(db=db)
    try:
        with patch("routers.home.get_album_cache", side_effect=cache):
            res = client.get("/home")
        assert res.status_code == 200
    finally:
        clear_overrides()


# --- history sync from Spotify's recently played list (#419) ---------------

T0 = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)


def recent_item(n, end_min, album="alb1"):
    return {
        "played_at": (T0 + timedelta(minutes=end_min)).isoformat(),
        "context": {"uri": f"spotify:album:{album}"},
        "track": {
            "duration_ms": 4 * 60_000,
            "track_number": n,
            "disc_number": 1,
            "album": {"id": album, "total_tracks": 10},
        },
    }


def sp_with_recent(*items):
    sp = MagicMock()
    sp.current_user_recently_played.return_value = {"items": list(reversed(items))}
    return sp


FOUR_TRACKS = [recent_item(n, 4 * n) for n in range(1, 5)]


def test_history_sync_logs_album_plays_at_the_time_they_counted():
    db = mock_db()
    setup_overrides(db=db, sp=sp_with_recent(*FOUR_TRACKS))
    try:
        res = client.post("/home/history/sync")
        assert res.status_code == 200
        assert res.json() == {"logged": 1}
        db.table.return_value.upsert.assert_any_call(
            [
                {
                    "album_id": "alb1",
                    "user_id": FAKE_USER_ID,
                    "played_at": (T0 + timedelta(minutes=16)).isoformat(),
                }
            ],
            on_conflict="user_id,album_id,played_at",
            ignore_duplicates=True,
        )
    finally:
        clear_overrides()


def test_history_sync_skips_a_listen_already_logged():
    already = [
        {"album_id": "alb1", "played_at": (T0 + timedelta(minutes=15)).isoformat()}
    ]
    db = mock_db(recent_rows=already)
    setup_overrides(db=db, sp=sp_with_recent(*FOUR_TRACKS))
    try:
        res = client.post("/home/history/sync")
        assert res.json() == {"logged": 0}
        db.table.return_value.insert.assert_not_called()
    finally:
        clear_overrides()


def test_history_sync_with_no_album_plays_logs_nothing():
    db = mock_db()
    setup_overrides(db=db, sp=sp_with_recent(*FOUR_TRACKS[:2]))
    try:
        res = client.post("/home/history/sync")
        assert res.json() == {"logged": 0}
        db.table.return_value.insert.assert_not_called()
    finally:
        clear_overrides()


def _scope_error():
    import spotipy

    return spotipy.exceptions.SpotifyException(403, -1, "Insufficient client scope")


def test_history_sync_without_the_permission_asks_to_reconnect():
    sp = MagicMock()
    sp.current_user_recently_played.side_effect = _scope_error()
    setup_overrides(sp=sp)
    try:
        with (
            patch("routers.home.get_spotify_for_user", return_value=sp),
            patch("routers.home.get_service_db"),
        ):
            res = client.post("/home/history/sync")
        assert res.status_code == 401
        assert res.json()["code"] == "spotify_reauth_required"
    finally:
        clear_overrides()


def test_history_sync_retries_with_the_stored_token_before_asking_to_reconnect():
    """Another instance may still cache the token from before a reconnect."""
    stale = MagicMock()
    stale.current_user_recently_played.side_effect = _scope_error()
    fresh = sp_with_recent(*FOUR_TRACKS)
    db = mock_db()
    setup_overrides(db=db, sp=stale)
    try:
        with (
            patch("routers.home.get_spotify_for_user", return_value=fresh),
            patch("routers.home.get_service_db"),
        ):
            res = client.post("/home/history/sync")
        assert res.status_code == 200
        assert res.json() == {"logged": 1}
    finally:
        clear_overrides()


# --- gaps in tracked listening (#424) ----------------------------------------


def gap_db(synced_through=None):
    """A db whose tables answer by name; records gap inserts and cursor upserts."""
    db = MagicMock()
    tables = {}

    def table(name):
        if name not in tables:
            t = MagicMock()
            if name == "history_sync":
                rows = (
                    [{"synced_through": synced_through.isoformat()}]
                    if synced_through
                    else []
                )
                t.select.return_value.limit.return_value.execute.return_value = (
                    MagicMock(data=rows)
                )
            if name == "play_history":
                t.select.return_value.gte.return_value.execute.return_value = MagicMock(
                    data=[]
                )
                t.upsert.side_effect = lambda rows, **kw: MagicMock(
                    execute=MagicMock(return_value=MagicMock(data=rows))
                )
            tables[name] = t
        return tables[name]

    db.table.side_effect = table
    return db, table


def full_recent_page(oldest_end_min):
    # 50 back-to-back single tracks from different albums: no album plays.
    return [recent_item(1, oldest_end_min + 4 * i, album=f"x{i}") for i in range(50)]


def test_history_sync_records_a_gap_when_listening_fell_off_the_list():
    synced = T0 - timedelta(hours=5)
    db, table = gap_db(synced_through=synced)
    setup_overrides(db=db, sp=sp_with_recent(*full_recent_page(0)))
    try:
        res = client.post("/home/history/sync")
        assert res.status_code == 200
        table("history_gaps").upsert.assert_called_once_with(
            {
                "user_id": FAKE_USER_ID,
                "started_at": synced.isoformat(),
                "ended_at": (T0 - timedelta(minutes=4)).isoformat(),
            },
            on_conflict="user_id,started_at,ended_at",
            ignore_duplicates=True,
        )
        table("history_sync").upsert.assert_called_once_with(
            {
                "user_id": FAKE_USER_ID,
                "synced_through": (T0 + timedelta(minutes=4 * 49)).isoformat(),
            }
        )
    finally:
        clear_overrides()


def test_history_sync_without_a_gap_only_moves_the_cursor():
    db, table = gap_db(synced_through=T0 + timedelta(minutes=100))
    setup_overrides(db=db, sp=sp_with_recent(*full_recent_page(0)))
    try:
        client.post("/home/history/sync")
        table("history_gaps").upsert.assert_not_called()
        table("history_sync").upsert.assert_called_once()
    finally:
        clear_overrides()


def test_first_history_sync_sets_the_cursor_without_a_gap():
    db, table = gap_db(synced_through=None)
    setup_overrides(db=db, sp=sp_with_recent(*full_recent_page(0)))
    try:
        client.post("/home/history/sync")
        table("history_gaps").upsert.assert_not_called()
        table("history_sync").upsert.assert_called_once()
    finally:
        clear_overrides()


def test_history_sync_never_moves_the_cursor_back():
    later = T0 + timedelta(days=1)
    db, table = gap_db(synced_through=later)
    setup_overrides(db=db, sp=sp_with_recent(*full_recent_page(0)))
    try:
        client.post("/home/history/sync")
        table("history_sync").upsert.assert_not_called()
    finally:
        clear_overrides()


def test_history_sync_still_counts_plays_if_gap_tracking_fails():
    """The gap tables arrive by migration; counting must not depend on them."""
    db, table = gap_db()
    table("history_sync").select.side_effect = Exception("relation does not exist")
    setup_overrides(db=db, sp=sp_with_recent(*FOUR_TRACKS))
    try:
        res = client.post("/home/history/sync")
        assert res.status_code == 200
        assert res.json() == {"logged": 1}
    finally:
        clear_overrides()
