"""Library-sized responses skip FastAPI's jsonable_encoder (#234).

With no response_model, FastAPI walks the whole return value through
jsonable_encoder before json.dumps. For a 1,500-album library that walk was
~30 ms of the ~35 ms /library/albums spent serializing. These payloads come
straight from PostgREST JSON, so they are JSON-native already."""

from unittest.mock import MagicMock, patch

import fastapi.routing
import pytest
from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

ALBUMS = [
    {"service_id": f"id{i}", "name": f"A{i}", "artists": ["X"], "image_url": None}
    for i in range(3)
]


def _db():
    db = MagicMock()
    chain = db.table.return_value.select.return_value
    chain.eq.return_value.execute.return_value.data = [
        {
            "albums": ALBUMS,
            "synced_at": "2026-12-14",
            "artist_images": {},
            # Lets the same row stand in for play_history and collections.
            "album_id": "id1",
            "id": "c1",
        }
    ]
    chain.eq.return_value.order.return_value.execute.return_value.data = [
        {"service_id": "id1", "position": 0}
    ]
    chain.order.return_value.order.return_value.range.return_value.execute.return_value.data = []
    return db


@pytest.fixture
def overrides():
    app.dependency_overrides[get_authed_db] = _db
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "u", "token": "t"}
    app.dependency_overrides[get_user_spotify] = lambda: MagicMock()
    yield
    app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "path",
    [
        "/library/albums",
        "/library/listen-counts",
        "/library/artist-images",
        "/collections/album-index",
        "/collections/00000000-0000-4000-8000-000000000001/albums",
    ],
)
def test_large_responses_skip_jsonable_encoder(overrides, path):
    with patch.object(
        fastapi.routing, "jsonable_encoder", wraps=fastapi.routing.jsonable_encoder
    ) as encoder:
        response = client.get(path)
    assert response.status_code == 200, response.text
    encoder.assert_not_called()


def test_library_albums_body_is_unchanged(overrides):
    body = client.get("/library/albums").json()
    assert body == {"albums": ALBUMS, "total": 3, "last_synced": "2026-12-14"}
