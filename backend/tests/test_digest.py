import logging
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
import requests
import spotipy
from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from db import get_db
from main import app
from spotify_client import get_optional_user_spotify, get_user_spotify

client = TestClient(app)

FAKE_USER_ID = "test-user-id-123"
FAKE_USER = {"user_id": FAKE_USER_ID, "token": "fake-token"}


def mock_db():
    db = MagicMock()
    return db


def mock_spotify():
    return MagicMock()


def setup_overrides(db=None, sp=None):
    _db = db or mock_db()
    _sp = sp or mock_spotify()
    app.dependency_overrides[get_authed_db] = lambda: _db
    app.dependency_overrides[get_db] = lambda: _db
    app.dependency_overrides[get_user_spotify] = lambda: _sp
    app.dependency_overrides[get_optional_user_spotify] = lambda: _sp
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def clear_overrides():
    app.dependency_overrides.clear()


ALBUM_CACHE = [
    {
        "service_id": "a1",
        "name": "Album One",
        "artists": [{"name": "Artist A", "id": "artA"}],
        "image_url": "https://img/1.jpg",
    },
    {
        "service_id": "a2",
        "name": "Album Two",
        "artists": [{"name": "Artist B", "id": "artB"}],
        "image_url": "https://img/2.jpg",
    },
    {
        "service_id": "a3",
        "name": "Album Three",
        "artists": [{"name": "Artist C", "id": "artC"}],
        "image_url": "https://img/3.jpg",
    },
]


# --- GET /digest/changelog ---


def test_changelog_returns_added_events():
    """Changelog returns added albums from library_changes in the last 30 days."""
    now = datetime.now(timezone.utc)
    changes = [
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=1)).isoformat(),
            "added_ids": ["a1"],
            "removed_ids": [],
        },
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "library_changes":
            mock_table.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=changes
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/changelog")
        assert res.status_code == 200
        data = res.json()
        days = data["days"]
        assert len(days) == 1
        events = days[0]["events"]
        assert len(events) == 1
        assert events[0]["type"] == "added"
        assert events[0]["album"]["service_id"] == "a1"
        assert "changed_at" in events[0]
    finally:
        clear_overrides()


def test_changelog_returns_removed_events():
    """Changelog returns removed albums from library_changes."""
    now = datetime.now(timezone.utc)
    changes = [
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=2)).isoformat(),
            "added_ids": [],
            "removed_ids": ["a2"],
        },
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "library_changes":
            mock_table.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=changes
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/changelog")
        assert res.status_code == 200
        data = res.json()
        days = data["days"]
        assert len(days) == 1
        events = days[0]["events"]
        assert len(events) == 1
        assert events[0]["type"] == "removed"
        assert events[0]["album"]["service_id"] == "a2"
    finally:
        clear_overrides()


def test_changelog_detects_bounced_albums():
    """Album that appears in both added and removed within 30 days = bounced."""
    now = datetime.now(timezone.utc)
    changes = [
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=1)).isoformat(),
            "added_ids": [],
            "removed_ids": ["a1"],
        },
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=5)).isoformat(),
            "added_ids": ["a1"],
            "removed_ids": [],
        },
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "library_changes":
            mock_table.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=changes
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/changelog")
        assert res.status_code == 200
        data = res.json()
        days = data["days"]
        assert len(days) == 1
        events = days[0]["events"]
        assert len(events) == 1
        assert events[0]["type"] == "bounced"
        assert events[0]["album"]["service_id"] == "a1"
        assert events[0]["changed_at"] == (now - timedelta(days=1)).isoformat()
    finally:
        clear_overrides()


def test_changelog_empty_when_no_changes():
    """No library_changes rows returns empty events list."""
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "library_changes":
            mock_table.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=[]
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/changelog")
        assert res.status_code == 200
        data = res.json()
        assert data["days"] == []
    finally:
        clear_overrides()


def test_changelog_events_sorted_most_recent_first():
    """Events are sorted by changed_at descending."""
    now = datetime.now(timezone.utc)
    changes = [
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=1)).isoformat(),
            "added_ids": ["a1"],
            "removed_ids": [],
        },
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=3)).isoformat(),
            "added_ids": ["a2"],
            "removed_ids": [],
        },
        {
            "user_id": FAKE_USER_ID,
            "changed_at": (now - timedelta(days=2)).isoformat(),
            "added_ids": [],
            "removed_ids": ["a3"],
        },
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "library_changes":
            mock_table.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=changes
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/changelog")
        assert res.status_code == 200
        days = res.json()["days"]
        assert len(days) == 3
        # Most recent day first
        assert days[0]["events"][0]["album"]["service_id"] == "a1"
        assert days[1]["events"][0]["album"]["service_id"] == "a3"
        assert days[2]["events"][0]["album"]["service_id"] == "a2"
    finally:
        clear_overrides()


# --- GET /digest/history ---


def test_history_returns_plays_grouped_by_day():
    """3 plays across 2 days, verify grouping and ordering (newest first)."""
    plays = [
        {"album_id": "a1", "played_at": "2026-04-18T15:30:00+00:00"},
        {"album_id": "a2", "played_at": "2026-04-18T10:00:00+00:00"},
        {"album_id": "a1", "played_at": "2026-04-17T20:00:00+00:00"},
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=plays
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/history")
        assert res.status_code == 200
        data = res.json()
        days = data["days"]
        assert len(days) == 2
        assert days[0]["date"] == "2026-04-18"
        assert len(days[0]["plays"]) == 2
        assert days[0]["plays"][0]["played_at"] == "2026-04-18T15:30:00+00:00"
        assert days[0]["plays"][0]["album"]["service_id"] == "a1"
        assert days[0]["plays"][1]["played_at"] == "2026-04-18T10:00:00+00:00"
        assert days[0]["plays"][1]["album"]["service_id"] == "a2"
        assert days[1]["date"] == "2026-04-17"
        assert len(days[1]["plays"]) == 1
    finally:
        clear_overrides()


def test_history_works_with_no_streaming_service():
    """#397: with no service connected Digest still answers; albums not in the
    library cache come back without details instead of failing."""
    plays = [{"album_id": "zz", "played_at": "2026-04-18T15:30:00+00:00"}]
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=plays
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    app.dependency_overrides[get_optional_user_spotify] = lambda: None
    try:
        res = client.get("/digest/history")
        assert res.status_code == 200
        album = res.json()["days"][0]["plays"][0]["album"]
        assert album["service_id"] == "zz"
        assert album["name"] is None
    finally:
        clear_overrides()


def test_optional_spotify_is_none_with_no_service(monkeypatch):
    import spotify_client
    from spotify_client import NoServiceConnected

    def no_service(*_a, **_k):
        raise NoServiceConnected()

    monkeypatch.setattr(spotify_client, "get_spotify_for_user", no_service)
    monkeypatch.setattr(spotify_client, "get_service_db", lambda: MagicMock())
    request = MagicMock()
    assert spotify_client.get_optional_user_spotify(request, FAKE_USER) is None


def test_history_empty_when_no_plays():
    """No play_history rows returns empty days."""
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=[]
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/history")
        assert res.status_code == 200
        data = res.json()
        assert data["days"] == []
    finally:
        clear_overrides()


# --- GET /digest/stats ---


def test_stats_returns_top_albums_and_artists():
    """5 plays across 2 albums, verify top albums sorted by count and top artists."""
    plays = [
        {"album_id": "a1", "played_at": "2026-04-10T10:00:00+00:00"},
        {"album_id": "a1", "played_at": "2026-04-11T10:00:00+00:00"},
        {"album_id": "a1", "played_at": "2026-04-12T10:00:00+00:00"},
        {"album_id": "a2", "played_at": "2026-04-13T10:00:00+00:00"},
        {"album_id": "a2", "played_at": "2026-04-14T10:00:00+00:00"},
    ]

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=plays)
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        data = res.json()
        assert data["period_days"] == 30
        top_albums = data["top_albums"]
        assert len(top_albums) == 2
        assert top_albums[0]["album"]["service_id"] == "a1"
        assert top_albums[0]["play_count"] == 3
        assert top_albums[1]["album"]["service_id"] == "a2"
        assert top_albums[1]["play_count"] == 2
        top_artists = data["top_artists"]
        assert len(top_artists) == 2
        assert top_artists[0]["artist"] == "Artist A"
        assert top_artists[0]["play_count"] == 3
        assert top_artists[1]["artist"] == "Artist B"
        assert top_artists[1]["play_count"] == 2
    finally:
        clear_overrides()


def test_stats_empty_when_no_plays():
    """No plays in last 30 days returns empty lists."""
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=[])
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        data = res.json()
        assert data["period_days"] == 30
        assert data["top_albums"] == []
        assert data["top_artists"] == []
    finally:
        clear_overrides()


def test_stats_returns_artist_image_urls():
    """Stats response includes image_url for each top artist."""
    plays = [
        {"album_id": "a1", "played_at": "2026-04-10T10:00:00+00:00"},
    ]
    album_cache = [
        {
            "service_id": "a1",
            "name": "Album One",
            "artists": [{"name": "Artist A", "id": "artA"}],
            "image_url": "https://img/1.jpg",
        },
    ]

    sp = mock_spotify()
    sp.artists.return_value = {
        "artists": [
            {
                "id": "artA",
                "name": "Artist A",
                "images": [
                    {"url": "https://artist-img/artA-large.jpg", "height": 640},
                    {"url": "https://artist-img/artA-small.jpg", "height": 64},
                ],
            }
        ]
    }

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=plays)
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": album_cache}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db, sp=sp)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        data = res.json()
        assert (
            data["top_artists"][0]["image_url"] == "https://artist-img/artA-small.jpg"
        )
        sp.artists.assert_called_once_with(["artA"])
        sp.artist.assert_not_called()
    finally:
        clear_overrides()


def test_stats_top_artists_from_all_plays_not_just_top_albums():
    """Artists with plays spread across non-top albums should still appear in top_artists."""
    albums_meta = []
    plays = []
    for i in range(1, 11):
        aid = f"top{i}"
        albums_meta.append(
            {
                "service_id": aid,
                "name": f"Top Album {i}",
                "artists": [{"name": f"Artist {i}", "id": f"art{i}"}],
                "image_url": None,
            }
        )
        for _ in range(3):
            plays.append(
                {"album_id": aid, "played_at": f"2026-04-{10 + i}T10:00:00+00:00"}
            )

    for j, aid in enumerate(["extra1", "extra2"]):
        albums_meta.append(
            {
                "service_id": aid,
                "name": f"Extra Album {j + 1}",
                "artists": [{"name": "Prolific Artist", "id": "artProlific"}],
                "image_url": None,
            }
        )
        for _ in range(2):
            plays.append(
                {"album_id": aid, "played_at": f"2026-04-0{j + 1}T10:00:00+00:00"}
            )

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=plays)
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": albums_meta}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        data = res.json()
        artist_names = [a["artist"] for a in data["top_artists"]]
        assert "Prolific Artist" in artist_names
        prolific = next(
            a for a in data["top_artists"] if a["artist"] == "Prolific Artist"
        )
        assert prolific["play_count"] == 4
    finally:
        clear_overrides()


def test_stats_resolves_artist_images_via_search_when_no_id():
    """When cache has old string-format artists (no ID), falls back to Spotify search."""
    plays = [
        {"album_id": "a1", "played_at": "2026-04-10T10:00:00+00:00"},
    ]
    album_cache = [
        {
            "service_id": "a1",
            "name": "Album One",
            "artists": ["Artist A"],
            "image_url": "https://img/1.jpg",
        },
    ]

    sp = mock_spotify()
    sp.search.return_value = {
        "artists": {
            "items": [
                {
                    "id": "artA",
                    "name": "Artist A",
                    "images": [
                        {"url": "https://artist-img/artA.jpg", "height": 64},
                    ],
                }
            ]
        }
    }
    sp.artists.return_value = {
        "artists": [
            {
                "id": "artA",
                "name": "Artist A",
                "images": [
                    {"url": "https://artist-img/artA.jpg", "height": 64},
                ],
            }
        ]
    }

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=plays)
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": album_cache}])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db, sp=sp)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        data = res.json()
        assert data["top_artists"][0]["image_url"] == "https://artist-img/artA.jpg"
        sp.search.assert_called_once()
        sp.artists.assert_called_once_with(["artA"])
    finally:
        clear_overrides()


def test_stats_uses_cached_artist_images_before_spotify():
    """Artists already in library_cache.artist_images are not re-fetched."""
    plays = [
        {"album_id": "a1", "played_at": "2026-04-10T10:00:00+00:00"},
        {"album_id": "a2", "played_at": "2026-04-11T10:00:00+00:00"},
    ]
    cache_row = {
        "albums": ALBUM_CACHE,
        "artist_images": {"Artist A": "https://artist-img/artA-cached.jpg"},
    }

    sp = mock_spotify()
    sp.artists.return_value = {
        "artists": [
            {
                "id": "artB",
                "name": "Artist B",
                "images": [{"url": "https://artist-img/artB.jpg", "height": 64}],
            }
        ]
    }

    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.execute.return_value = (
                MagicMock(data=plays)
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[cache_row])
            )
        return mock_table

    db.table.side_effect = table_router
    setup_overrides(db=db, sp=sp)
    try:
        res = client.get("/digest/stats")
        assert res.status_code == 200
        images = {a["artist"]: a["image_url"] for a in res.json()["top_artists"]}
        assert images == {
            "Artist A": "https://artist-img/artA-cached.jpg",
            "Artist B": "https://artist-img/artB.jpg",
        }
        sp.artists.assert_called_once_with(["artB"])
    finally:
        clear_overrides()


# --- _resolve_artist_images ---


def _spotify_error(status):
    return spotipy.SpotifyException(status, -1, "boom")


def _batch_artists(ids):
    return {
        "artists": [
            {"id": i, "images": [{"url": f"https://img/{i}.jpg", "height": 64}]}
            for i in ids
        ]
    }


def test_resolve_artist_images_batches_up_to_50_ids_per_request():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = _batch_artists
    pairs = [(f"Artist {i}", f"art{i}") for i in range(120)]

    result = _resolve_artist_images(pairs, sp)

    assert result == {f"Artist {i}": f"https://img/art{i}.jpg" for i in range(120)}
    assert [len(c.args[0]) for c in sp.artists.call_args_list] == [50, 50, 20]
    sp.artist.assert_not_called()


def test_resolve_artist_images_requests_each_artist_once():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = _batch_artists

    result = _resolve_artist_images(
        [("Artist A", "artA"), ("Artist B", "artB"), ("Artist A", "artA")], sp
    )

    assert result == {
        "Artist A": "https://img/artA.jpg",
        "Artist B": "https://img/artB.jpg",
    }
    sp.artists.assert_called_once_with(["artA", "artB"])


def test_resolve_artist_images_picks_smallest_image_and_none_without_images():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.return_value = {
        "artists": [
            {
                "id": "artA",
                "images": [
                    {"url": "https://img/big.jpg", "height": 640},
                    {"url": "https://img/small.jpg", "height": 64},
                ],
            },
            {"id": "artB", "images": []},
        ]
    }

    result = _resolve_artist_images([("Artist A", "artA"), ("Artist B", "artB")], sp)

    assert result == {"Artist A": "https://img/small.jpg", "Artist B": None}


def test_resolve_artist_images_unknown_artist_is_none_and_others_resolve():
    """The batch endpoint returns null for an ID it doesn't know."""
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.return_value = {
        "artists": [None, {"id": "ok", "images": [{"url": "https://img/ok.jpg"}]}]
    }

    result = _resolve_artist_images([("Gone", "gone"), ("Okay", "ok")], sp)

    assert result == {"Gone": None, "Okay": "https://img/ok.jpg"}


def test_resolve_artist_images_logs_failure_with_artist_ids_and_status(caplog):
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = _spotify_error(403)

    with caplog.at_level(logging.WARNING, logger="routers.digest"):
        result = _resolve_artist_images([("Artist A", "artA")], sp)

    assert "Artist A" not in result
    assert "artA" in caplog.text
    assert "403" in caplog.text


def test_resolve_artist_images_logs_network_failure_with_artist_ids(caplog):
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = requests.ConnectionError("down")

    with caplog.at_level(logging.WARNING, logger="routers.digest"):
        result = _resolve_artist_images([("Artist A", "artA")], sp)

    assert "Artist A" not in result
    assert "artA" in caplog.text


def test_resolve_artist_images_stops_requesting_after_failure():
    """A 429/403 is not about one batch; don't repeat it for every batch."""
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = _spotify_error(429)

    result = _resolve_artist_images(
        [(f"Artist {i}", f"art{i}") for i in range(120)], sp
    )

    assert result == {}
    assert sp.artists.call_count == 1


def test_resolve_artist_images_keeps_earlier_batches_after_failure():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = [
        _batch_artists([f"art{i}" for i in range(50)]),
        _spotify_error(429),
    ]

    result = _resolve_artist_images([(f"Artist {i}", f"art{i}") for i in range(60)], sp)

    assert result == {f"Artist {i}": f"https://img/art{i}.jpg" for i in range(50)}


def test_resolve_artist_images_does_not_swallow_unexpected_errors():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.artists.side_effect = ValueError("bug")

    with pytest.raises(ValueError):
        _resolve_artist_images([("Artist A", "artA")], sp)


def test_resolve_artist_images_logs_search_failure_with_artist_name(caplog):
    from routers.digest import _resolve_artist_images

    sp = MagicMock()
    sp.search.side_effect = _spotify_error(500)

    with caplog.at_level(logging.WARNING, logger="routers.digest"):
        result = _resolve_artist_images([("Artist A", None)], sp)

    assert result == {}
    assert "Artist A" in caplog.text
    assert "500" in caplog.text
    sp.artists.assert_not_called()


def test_resolve_artist_images_no_request_when_nothing_to_fetch():
    from routers.digest import _resolve_artist_images

    sp = MagicMock()

    assert _resolve_artist_images([], sp) == {}
    sp.artists.assert_not_called()


# --- _resolve_album_metadata ---


def _batch_albums(ids):
    return {
        "albums": [
            {
                "id": i,
                "name": f"Album {i}",
                "artists": [{"name": f"Artist {i}", "id": f"art-{i}"}],
                "images": [
                    {"url": f"https://img/{i}-small.jpg", "height": 64},
                    {"url": f"https://img/{i}-big.jpg", "height": 640},
                ],
            }
            for i in ids
        ]
    }


def _null_album(aid):
    return {"service_id": aid, "name": None, "artists": None, "image_url": None}


def test_resolve_album_metadata_batches_uncached_albums_20_per_request():
    from routers.digest import _resolve_album_metadata

    sp = MagicMock()
    sp.albums.side_effect = _batch_albums
    ids = ["a1"] + [f"x{i}" for i in range(45)]

    result = _resolve_album_metadata(ids, ALBUM_CACHE, sp)

    assert [len(c.args[0]) for c in sp.albums.call_args_list] == [20, 20, 5]
    assert "a1" not in [i for c in sp.albums.call_args_list for i in c.args[0]]
    sp.album.assert_not_called()
    assert [m["service_id"] for m in result] == ids
    assert result[0]["name"] == "Album One"
    assert result[1] == {
        "service_id": "x0",
        "name": "Album x0",
        "artists": [{"name": "Artist x0", "id": "art-x0"}],
        "image_url": "https://img/x0-big.jpg",
    }


def test_resolve_album_metadata_no_request_when_all_cached():
    from routers.digest import _resolve_album_metadata

    sp = MagicMock()

    result = _resolve_album_metadata(["a1", "a2"], ALBUM_CACHE, sp)

    assert [m["name"] for m in result] == ["Album One", "Album Two"]
    sp.albums.assert_not_called()


def test_resolve_album_metadata_unknown_album_gets_null_metadata():
    from routers.digest import _resolve_album_metadata

    sp = MagicMock()
    sp.albums.return_value = {"albums": [None, _batch_albums(["ok"])["albums"][0]]}

    result = _resolve_album_metadata(["gone", "ok"], [], sp)

    assert result[0] == _null_album("gone")
    assert result[1]["name"] == "Album ok"


def test_resolve_album_metadata_failure_gives_null_metadata_and_stops(caplog):
    from routers.digest import _resolve_album_metadata

    sp = MagicMock()
    sp.albums.side_effect = _spotify_error(429)
    ids = [f"x{i}" for i in range(45)]

    with caplog.at_level(logging.WARNING, logger="routers.digest"):
        result = _resolve_album_metadata(ids, [], sp)

    assert result == [_null_album(i) for i in ids]
    assert sp.albums.call_count == 1
    assert "429" in caplog.text
    assert "x0" in caplog.text


def _history_db(plays, gaps):
    db = MagicMock()

    def table_router(table_name):
        mock_table = MagicMock()
        if table_name == "play_history":
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=plays
            )
        elif table_name == "history_gaps":
            mock_table.select.return_value.gte.return_value.order.return_value.execute.return_value = MagicMock(
                data=gaps
            )
        elif table_name == "library_cache":
            mock_table.select.return_value.eq.return_value.execute.return_value = (
                MagicMock(data=[{"albums": ALBUM_CACHE}])
            )
        return mock_table

    db.table.side_effect = table_router
    return db


GAP = {
    "started_at": "2026-04-18T11:00:00+00:00",
    "ended_at": "2026-04-18T15:00:00+00:00",
}


def test_history_includes_untracked_gaps():
    """Stretches where listening fell off Spotify's list before a sync (#424)."""
    plays = [{"album_id": "a1", "played_at": "2026-04-18T15:30:00+00:00"}]
    setup_overrides(db=_history_db(plays, [GAP]))
    try:
        data = client.get("/digest/history").json()
        assert data["gaps"] == [{"start": GAP["started_at"], "end": GAP["ended_at"]}]
    finally:
        clear_overrides()


def test_history_shows_gaps_even_with_no_plays():
    setup_overrides(db=_history_db([], [GAP]))
    try:
        data = client.get("/digest/history").json()
        assert data["days"] == []
        assert len(data["gaps"]) == 1
    finally:
        clear_overrides()


def test_history_without_the_gaps_table_still_returns_plays():
    """Before the migration is applied the query fails: no gaps, no error."""
    plays = [{"album_id": "a1", "played_at": "2026-04-18T15:30:00+00:00"}]
    db = _history_db(plays, [])
    inner = db.table.side_effect

    def table_router(name):
        if name == "history_gaps":
            raise Exception("relation does not exist")
        return inner(name)

    db.table.side_effect = table_router
    setup_overrides(db=db)
    try:
        res = client.get("/digest/history")
        assert res.status_code == 200
        assert res.json()["gaps"] == []
        assert len(res.json()["days"]) == 1
    finally:
        clear_overrides()


def test_resolve_album_metadata_never_asks_spotify_for_catalogue_albums():
    # A removed catalogue album (mb: key, #397) isn't in the cache any more;
    # Spotify doesn't know it, so it isn't asked.
    from routers.digest import _resolve_album_metadata

    sp = MagicMock()
    key = "mb:f5093c06-23e3-404f-aeaa-40f72885ee3a"

    result = _resolve_album_metadata([key], ALBUM_CACHE, sp)

    sp.albums.assert_not_called()
    assert result == [_null_album(key)]
