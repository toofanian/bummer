"""Settings → Send feedback (#512): messages saved for the health dashboard."""

from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from auth_middleware import get_current_user
from main import app

client = TestClient(app)


def _signed_in():
    async def user():
        return {"user_id": "user-123", "token": "fake-jwt"}

    app.dependency_overrides[get_current_user] = user


def teardown_function():
    app.dependency_overrides.clear()


def test_saves_the_message_with_where_it_was_sent_from():
    _signed_in()
    db = MagicMock()
    with patch("routers.feedback.get_service_db", return_value=db):
        r = client.post(
            "/feedback",
            json={
                "message": "  Search froze after saving  ",
                "page": "library",
                "app_build": "abc1234",
                "device": "phone",
            },
        )
    assert r.status_code == 201
    db.table.assert_called_with("feedback")
    row = db.table.return_value.insert.call_args[0][0]
    assert row == {
        "user_id": "user-123",
        "message": "Search froze after saving",
        "page": "library",
        "app_build": "abc1234",
        "device": "phone",
    }


def test_rejects_an_empty_or_huge_message():
    _signed_in()
    db = MagicMock()
    with patch("routers.feedback.get_service_db", return_value=db):
        assert client.post("/feedback", json={"message": "   "}).status_code == 422
        assert client.post("/feedback", json={"message": "x" * 4001}).status_code == 422
    db.table.assert_not_called()


def test_needs_sign_in():
    r = client.post("/feedback", json={"message": "hi"})
    assert r.status_code in (401, 403)


def test_account_deletion_removes_feedback():
    from routers.auth import _USER_DATA_TABLES

    assert "feedback" in _USER_DATA_TABLES
