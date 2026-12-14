from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)

FAKE_USER_ID = "test-user-id-123"
FAKE_USER = {"user_id": FAKE_USER_ID, "token": "fake-token"}


def mock_db_with_plays(rows):
    """Mock DB where the play_history query chain returns the given rows."""
    db = MagicMock()
    query = db.table.return_value.select.return_value
    query.eq.return_value = query
    query.order.return_value = query
    query.execute.return_value = MagicMock(data=rows)
    return db, query


def setup(db):
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def teardown_function():
    app.dependency_overrides.clear()


def test_stats_returns_count_and_last_played():
    db, _ = mock_db_with_plays(
        [
            {"played_at": "2026-12-10T08:00:00+00:00"},
            {"played_at": "2026-11-01T08:00:00+00:00"},
            {"played_at": "2026-10-01T08:00:00+00:00"},
        ]
    )
    setup(db)

    res = client.get("/library/albums/a1/stats")

    assert res.status_code == 200
    assert res.json() == {
        "play_count": 3,
        "last_played_at": "2026-12-10T08:00:00+00:00",
    }


def test_stats_unplayed_album():
    db, _ = mock_db_with_plays([])
    setup(db)

    res = client.get("/library/albums/a1/stats")

    assert res.status_code == 200
    assert res.json() == {"play_count": 0, "last_played_at": None}


def test_stats_filters_by_user_and_album_newest_first():
    db, query = mock_db_with_plays([])
    setup(db)

    client.get("/library/albums/a1/stats")

    db.table.assert_called_with("play_history")
    query.eq.assert_any_call("user_id", FAKE_USER_ID)
    query.eq.assert_any_call("album_id", "a1")
    query.order.assert_called_with("played_at", desc=True)
