from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

FAKE_USER_ID = "test-user-id-123"
FAKE_USER = {"user_id": FAKE_USER_ID, "token": "fake-token"}


def setup_overrides(db=None):
    app.dependency_overrides[get_authed_db] = lambda: db or MagicMock()
    app.dependency_overrides[get_user_spotify] = lambda: MagicMock()
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def clear_overrides():
    app.dependency_overrides.clear()


def mock_db_with_counts(counts):
    """Mock DB whose album_listen_counts function answers the given counts."""
    db = MagicMock()
    db.rpc.return_value.execute.return_value = MagicMock(data=counts)
    return db


def test_listen_counts_are_counted_in_the_database():
    """#536: PostgREST answers at most 1,000 rows, so counting downloaded
    play_history rows lost every play past the first 1,000."""
    db = mock_db_with_counts({"a1": 1500, "a2": 1})
    setup_overrides(db=db)
    try:
        res = client.get("/library/listen-counts")
        assert res.status_code == 200
        assert res.json()["counts"] == {"a1": 1500, "a2": 1}
        db.rpc.assert_called_once_with(
            "album_listen_counts", {"p_user_id": FAKE_USER_ID}
        )
        db.table.assert_not_called()
    finally:
        clear_overrides()


def test_listen_counts_empty_history():
    db = mock_db_with_counts({})
    setup_overrides(db=db)
    try:
        res = client.get("/library/listen-counts")
        assert res.status_code == 200
        assert res.json() == {"counts": {}}
    finally:
        clear_overrides()


def test_listen_counts_none_from_the_database_is_empty():
    db = mock_db_with_counts(None)
    setup_overrides(db=db)
    try:
        assert client.get("/library/listen-counts").json() == {"counts": {}}
    finally:
        clear_overrides()
