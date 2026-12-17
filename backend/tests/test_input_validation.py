"""Ownership checks and input limits on user-facing routes (issue #238)."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

USER = {"user_id": "user-a", "token": "t"}
COLL = "0b7c8c39-6f0c-4b7e-9d43-0c2f3f1d8a11"


@pytest.fixture
def db():
    db = MagicMock()
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: USER
    app.dependency_overrides[get_user_spotify] = lambda: MagicMock()
    yield db
    app.dependency_overrides.clear()


def _not_owned(db):
    """The ownership lookup on collections finds nothing for this user."""
    chain = db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[])


# --- ownership --------------------------------------------------------------


def test_add_album_to_someone_elses_collection_is_404(db):
    _not_owned(db)
    r = client.post(f"/collections/{COLL}/albums", json={"service_id": "abc123"})
    assert r.status_code == 404
    db.table.return_value.insert.assert_not_called()


def test_bulk_add_to_someone_elses_collection_is_404(db):
    _not_owned(db)
    r = client.post(
        f"/collections/{COLL}/albums/bulk", json={"service_ids": ["abc123"]}
    )
    assert r.status_code == 404
    db.table.return_value.upsert.assert_not_called()


# --- ids --------------------------------------------------------------------


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/collections/not-a-uuid/albums", {"service_id": "abc"}),
        ("post", "/collections/not-a-uuid/albums/bulk", {"service_ids": ["abc"]}),
        ("delete", "/collections/not-a-uuid", None),
        ("patch", "/collections/not-a-uuid", {"name": "x"}),
        ("put", "/collections/not-a-uuid/description", {"description": "x"}),
        ("put", "/collections/not-a-uuid/cover", {"cover_album_id": "abc"}),
        ("put", "/collections/not-a-uuid/albums/reorder", {"album_ids": ["a"]}),
        ("delete", "/collections/not-a-uuid/albums/abc", None),
        ("get", "/collections/not-a-uuid/albums", None),
        ("put", "/collections/not-a-uuid/folders", {"folder_ids": []}),
    ],
)
def test_malformed_ids_are_422_not_500(db, method, path, body):
    kwargs = {"json": body} if body is not None else {}
    r = getattr(client, method)(path, **kwargs)
    assert r.status_code == 422


@pytest.mark.parametrize(
    "service_id", ["", "a" * 200, "../../me/player", "abc def", "abc?x=1"]
)
def test_bad_album_ids_are_rejected(db, service_id):
    r = client.post(f"/collections/{COLL}/albums", json={"service_id": service_id})
    assert r.status_code == 422


def test_album_id_in_path_is_validated(db):
    r = client.get("/library/albums/..%2F..%2Fme/tracks")
    assert r.status_code in (404, 422)
    r = client.get(f"/library/albums/{'a' * 200}/tracks")
    assert r.status_code == 422


# --- list and string sizes --------------------------------------------------


def test_collection_folder_list_is_capped(db):
    ids = ["0b7c8c39-6f0c-4b7e-9d43-0c2f3f1d8a11"] * 501
    r = client.put(f"/collections/{COLL}/folders", json={"folder_ids": ids})
    assert r.status_code == 422


def test_folder_reorder_list_is_capped(db):
    ids = ["0b7c8c39-6f0c-4b7e-9d43-0c2f3f1d8a11"] * 1001
    r = client.put("/folders/reorder", json={"parent_tag_id": None, "folder_ids": ids})
    assert r.status_code == 422


def test_label_alias_key_is_capped(db):
    r = client.put(f"/labels/aliases/{'k' * 300}", json={"canonical": "K"})
    assert r.status_code == 422


def test_sync_complete_album_list_is_capped(db):
    albums = [{"service_id": f"a{i}"} for i in range(20_001)]
    r = client.post("/library/sync-complete", json={"albums": albums})
    assert r.status_code == 422


def test_sync_complete_requires_service_id_strings(db):
    r = client.post("/library/sync-complete", json={"albums": [{"name": "x"}]})
    assert r.status_code == 422


def test_log_play_album_id_validated(db):
    r = client.post("/home/history/log", json={"album_id": "x" * 200})
    assert r.status_code == 422


# --- playback ---------------------------------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {"context_uri": "https://evil.example.com"},
        {"context_uri": "spotify:album:" + "a" * 100},
        {"track_uri": "spotify:album:abc"},
        {"track_uri": "not a uri"},
    ],
)
def test_play_rejects_bad_uris(db, body):
    r = client.put("/playback/play", json=body)
    assert r.status_code == 422


@pytest.mark.parametrize(
    "body",
    [
        {"context_uri": "spotify:album:4aawyAB9vmqN3uQ7FjRGTy"},
        {"track_uri": "spotify:track:4aawyAB9vmqN3uQ7FjRGTy"},
        {},
    ],
)
def test_play_accepts_spotify_uris(db, body):
    r = client.put("/playback/play", json=body)
    assert r.status_code == 204


def test_transfer_rejects_bad_device_id(db):
    r = client.put("/playback/transfer", json={"device_id": "x" * 300})
    assert r.status_code == 422


# --- auth bodies ------------------------------------------------------------


@pytest.mark.parametrize(
    "override",
    [
        {"client_id": "not a client id!"},
        {"client_id": "a" * 100},
        {"access_token": "a" * 5000},
        {"refresh_token": "a" * 5000},
    ],
)
def test_store_spotify_token_limits(db, override):
    body = {
        "access_token": "at",
        "refresh_token": "rt",
        "expires_in": 3600,
        "client_id": "0123456789abcdef0123456789abcdef",
        **override,
    }
    with patch("routers.auth.get_service_db") as service_db:
        r = client.post("/auth/spotify-token", json=body)
    assert r.status_code == 422
    service_db.assert_not_called()


def test_preview_login_rejects_bad_client_id():
    with patch.dict(
        "os.environ",
        {
            "SPOTIFY_PROXY_SECRET": "s" * 64,
            "SPOTIFY_PROXY_REDIRECT_URI": "https://thedeathofshuffle.com/api/x",
        },
    ):
        r = client.post(
            "/auth/preview-login",
            data={
                "origin": "https://bummer-git-x-toofanians-projects.vercel.app",
                "client_id": "abc&redirect_uri=https://evil.example.com",
                "supabase_token": "t",
            },
        )
    assert r.status_code == 422


# --- round 2 (#318) -----------------------------------------------------------


def test_album_stats_path_id_is_validated(db):
    r = client.get(f"/library/albums/{'a' * 200}/stats")
    assert r.status_code == 422
    r = client.get("/library/albums/bad%20id/stats")
    assert r.status_code == 422
    db.table.assert_not_called()
