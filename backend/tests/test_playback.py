from unittest.mock import MagicMock

import pytest
import spotipy.exceptions
from fastapi.testclient import TestClient

from main import app
from spotify_client import get_user_spotify

client = TestClient(app)

PLAYBACK_STATE = {
    "is_playing": True,
    "progress_ms": 45000,
    "item": {
        "name": "Track One",
        "duration_ms": 240000,
        "album": {
            "name": "Some Album",
            "id": "album-spotify-id-123",
            "images": [
                {"url": "https://i.scdn.co/image/abc123", "width": 640, "height": 640}
            ],
        },
        "artists": [{"name": "Artist A"}, {"name": "Artist B"}],
    },
    "device": {
        "id": "device-id-abc",
        "name": "My Mac",
        "type": "Computer",
        "volume_percent": 72,
    },
}


def make_sp(playback=PLAYBACK_STATE):
    sp = MagicMock()
    sp.current_playback.return_value = playback
    return sp


def override_spotify(sp):
    app.dependency_overrides[get_user_spotify] = lambda: sp


def clear_overrides():
    app.dependency_overrides.clear()


# --- GET /playback/state ---


def test_get_playback_state_returns_simplified_shape():
    sp = make_sp()
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.status_code == 200
    data = response.json()
    assert data["is_playing"] is True
    assert data["track"]["name"] == "Track One"
    assert data["track"]["album"] == "Some Album"
    assert data["track"]["album_service_id"] == "album-spotify-id-123"
    assert data["track"]["artists"] == ["Artist A", "Artist B"]
    assert data["track"]["progress_ms"] == 45000
    assert data["track"]["duration_ms"] == 240000
    assert data["track"]["image_url"] == "https://i.scdn.co/image/abc123"
    assert data["device"]["id"] == "device-id-abc"
    assert data["device"]["name"] == "My Mac"
    assert data["device"]["type"] == "Computer"
    assert data["device"]["volume_percent"] == 72

    clear_overrides()


def test_get_playback_state_returns_track_ids_and_context():
    """Relinked tracks (#308): the album page needs the original track id
    (linked_from) and the album being played (context) to find the track."""
    item = {
        **PLAYBACK_STATE["item"],
        "id": "relinked-track-id",
        "linked_from": {"id": "original-track-id"},
    }
    sp = make_sp(
        playback={
            **PLAYBACK_STATE,
            "item": item,
            "context": {"uri": "spotify:album:original-album-id"},
        }
    )
    override_spotify(sp)

    data = client.get("/playback/state").json()

    assert data["track"]["service_id"] == "relinked-track-id"
    assert data["track"]["linked_from_service_id"] == "original-track-id"
    assert data["context_uri"] == "spotify:album:original-album-id"

    clear_overrides()


def test_get_playback_state_without_link_or_context():
    sp = make_sp()
    override_spotify(sp)

    data = client.get("/playback/state").json()

    assert data["track"]["linked_from_service_id"] is None
    assert data["context_uri"] is None

    clear_overrides()


def test_get_playback_state_idle_when_nothing_playing():
    sp = make_sp(playback=None)
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.status_code == 200
    data = response.json()
    assert data["is_playing"] is False
    assert data["context_uri"] is None
    assert data["track"] is None
    assert data["device"] is None

    clear_overrides()


def test_get_playback_state_idle_when_no_item():
    sp = make_sp(playback={**PLAYBACK_STATE, "is_playing": False, "item": None})
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.status_code == 200
    data = response.json()
    assert data["is_playing"] is False
    assert data["track"] is None

    clear_overrides()


# --- PUT /playback/pause ---


def test_pause_calls_spotify_pause():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/pause")

    assert response.status_code == 204
    sp.pause_playback.assert_called_once()

    clear_overrides()


# --- PUT /playback/play ---


def test_play_resumes_without_context():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 204
    sp.start_playback.assert_called_once_with(context_uri=None)

    clear_overrides()


def test_play_with_album_context_uri():
    sp = make_sp()
    override_spotify(sp)

    response = client.put(
        "/playback/play", json={"context_uri": "spotify:album:abc123"}
    )

    assert response.status_code == 204
    sp.start_playback.assert_called_once_with(context_uri="spotify:album:abc123")

    clear_overrides()


# --- play: no active device ---


def make_no_device_error():
    import spotipy

    err = spotipy.exceptions.SpotifyException(
        http_status=404,
        code=-1,
        msg="No active device found",
    )
    return err


def test_play_no_active_device_returns_409_even_with_available_devices():
    """When play raises 404 'No active device', return 409 with detail 'no_device'
    immediately — do NOT auto-transfer to an available device."""
    sp = make_sp()
    sp.start_playback.side_effect = make_no_device_error()
    sp.devices.return_value = {"devices": [{"id": "device-abc", "name": "My Mac"}]}
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"
    sp.transfer_playback.assert_not_called()

    clear_overrides()


def test_play_no_active_device_no_devices_returns_409():
    """When play raises 404 'No active device' and no devices are available,
    return 409 with detail 'no_device'."""
    sp = make_sp()
    sp.start_playback.side_effect = make_no_device_error()
    sp.devices.return_value = {"devices": []}
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- play: track_uri ---


def test_play_with_track_uri():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/play", json={"track_uri": "spotify:track:xyz789"})

    assert response.status_code == 204
    sp.start_playback.assert_called_once_with(uris=["spotify:track:xyz789"])

    clear_overrides()


def test_play_track_within_album_starts_album_at_that_track():
    """Picking a track on an album plays the album from that track (#264)."""
    sp = make_sp()
    override_spotify(sp)

    response = client.put(
        "/playback/play",
        json={
            "context_uri": "spotify:album:abc123",
            "track_uri": "spotify:track:xyz789",
        },
    )

    assert response.status_code == 204
    sp.start_playback.assert_called_once_with(
        context_uri="spotify:album:abc123", offset={"uri": "spotify:track:xyz789"}
    )

    clear_overrides()


def test_play_with_track_uri_no_device_returns_409():
    """When track_uri play raises 404 'No active device', return 409 immediately."""
    sp = make_sp()
    sp.start_playback.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/play", json={"track_uri": "spotify:track:xyz789"})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- pause: no active device ---


def test_pause_no_active_device_returns_409():
    """When pause raises 404 'No active device', return 409 with detail 'no_device'."""
    sp = make_sp()
    sp.pause_playback.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/pause")

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- POST /playback/previous ---


def test_previous_calls_spotify_previous_track():
    sp = make_sp()
    override_spotify(sp)

    response = client.post("/playback/previous")

    assert response.status_code == 204
    sp.previous_track.assert_called_once()

    clear_overrides()


def test_previous_no_active_device_returns_409():
    sp = make_sp()
    sp.previous_track.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.post("/playback/previous")

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- POST /playback/next ---


def test_next_calls_spotify_next_track():
    sp = make_sp()
    override_spotify(sp)

    response = client.post("/playback/next")

    assert response.status_code == 204
    sp.next_track.assert_called_once()

    clear_overrides()


def test_next_no_active_device_returns_409():
    sp = make_sp()
    sp.next_track.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.post("/playback/next")

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- PUT /playback/volume ---


def test_volume_calls_spotify_volume():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/volume", json={"volume_percent": 75})

    assert response.status_code == 204
    sp.volume.assert_called_once_with(75)

    clear_overrides()


def test_volume_rejects_out_of_range_high():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/volume", json={"volume_percent": 101})

    assert response.status_code == 422

    clear_overrides()


def test_volume_rejects_out_of_range_low():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/volume", json={"volume_percent": -1})

    assert response.status_code == 422

    clear_overrides()


def test_volume_no_active_device_returns_409():
    sp = make_sp()
    sp.volume.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/volume", json={"volume_percent": 50})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


# --- play: restricted device (403) ---


def make_restricted_device_error():
    import spotipy

    err = spotipy.exceptions.SpotifyException(
        http_status=403,
        code=-1,
        msg="Restricted device",
    )
    return err


def test_play_returns_409_restricted_device_when_spotify_raises_403():
    """When Spotify returns 403 'Restricted device', return 409 with detail 'restricted_device'."""
    sp = make_sp()
    sp.start_playback.side_effect = make_restricted_device_error()
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 409
    assert response.json()["detail"] == "restricted_device"

    clear_overrides()


# --- GET /playback/devices ---


def test_get_devices_returns_device_list():
    sp = make_sp()
    sp.devices.return_value = {
        "devices": [
            {
                "id": "abc123",
                "name": "Alex's iPhone",
                "type": "Smartphone",
                "is_active": True,
            },
            {"id": "def456", "name": "My Mac", "type": "Computer", "is_active": False},
        ]
    }
    override_spotify(sp)

    response = client.get("/playback/devices")

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[0] == {
        "id": "abc123",
        "name": "Alex's iPhone",
        "type": "Smartphone",
        "is_active": True,
    }
    assert data[1] == {
        "id": "def456",
        "name": "My Mac",
        "type": "Computer",
        "is_active": False,
    }

    clear_overrides()


def test_get_devices_returns_empty_list_when_no_devices():
    sp = make_sp()
    sp.devices.return_value = {"devices": []}
    override_spotify(sp)

    response = client.get("/playback/devices")

    assert response.status_code == 200
    assert response.json() == []

    clear_overrides()


# --- PUT /playback/transfer ---


def test_transfer_playback_calls_spotify_transfer():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/transfer", json={"device_id": "abc123"})

    assert response.status_code == 204
    sp.transfer_playback.assert_called_once_with("abc123", force_play=False)

    clear_overrides()


def test_transfer_playback_does_not_call_start_playback():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/transfer", json={"device_id": "abc123"})

    assert response.status_code == 204
    sp.start_playback.assert_not_called()

    clear_overrides()


def test_transfer_playback_ignores_context_uri_in_payload():
    """Transfer endpoint should ignore context_uri even if sent — it only transfers."""
    sp = make_sp()
    override_spotify(sp)

    response = client.put(
        "/playback/transfer",
        json={"device_id": "abc123", "context_uri": "spotify:album:xyz789"},
    )

    assert response.status_code == 204
    sp.transfer_playback.assert_called_once_with("abc123", force_play=False)
    sp.start_playback.assert_not_called()

    clear_overrides()


def test_transfer_playback_missing_device_id_returns_422():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/transfer", json={})

    assert response.status_code == 422

    clear_overrides()


def test_transfer_no_active_device_returns_409():
    sp = make_sp()
    sp.transfer_playback.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/transfer", json={"device_id": "abc123"})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


def test_transfer_restricted_device_returns_409():
    sp = make_sp()
    sp.transfer_playback.side_effect = make_restricted_device_error()
    override_spotify(sp)

    response = client.put("/playback/transfer", json={"device_id": "abc123"})

    assert response.status_code == 409
    assert response.json()["detail"] == "restricted_device"

    clear_overrides()


# --- PUT /playback/seek ---


def test_seek_calls_spotify_seek_track():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/seek", json={"position_ms": 120000})

    assert response.status_code == 204
    sp.seek_track.assert_called_once_with(120000)

    clear_overrides()


def test_seek_no_active_device_returns_204_silently():
    sp = make_sp()
    sp.seek_track.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/seek", json={"position_ms": 60000})

    assert response.status_code == 204

    clear_overrides()


def test_seek_restricted_device_returns_409():
    sp = make_sp()
    sp.seek_track.side_effect = make_restricted_device_error()
    override_spotify(sp)

    response = client.put("/playback/seek", json={"position_ms": 60000})

    assert response.status_code == 409
    assert response.json()["detail"] == "restricted_device"

    clear_overrides()


def test_seek_missing_position_ms_returns_422():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/seek", json={})

    assert response.status_code == 422

    clear_overrides()


def test_seek_negative_position_ms_returns_422():
    sp = make_sp()
    override_spotify(sp)

    response = client.put("/playback/seek", json={"position_ms": -1})

    assert response.status_code == 422

    clear_overrides()


# --- GET /playback/queue ---

QUEUE_RESPONSE = {
    "currently_playing": {
        "name": "Track One",
        "album": {"name": "Some Album"},
        "artists": [{"name": "Artist A"}],
    },
    "queue": [
        {
            "name": "Track Two",
            "album": {"name": "Album Two"},
            "artists": [{"name": "Artist B"}],
            "duration_ms": 200000,
            "uri": "spotify:track:abc123",
        },
        {
            "name": "Track Three",
            "album": {"name": "Album Three"},
            "artists": [{"name": "Artist C"}, {"name": "Artist D"}],
            "duration_ms": 180000,
            "uri": "spotify:track:def456",
        },
    ],
}


def test_get_queue_returns_currently_playing_and_queue():
    sp = make_sp()
    sp.queue.return_value = QUEUE_RESPONSE
    override_spotify(sp)

    response = client.get("/playback/queue")

    assert response.status_code == 200
    data = response.json()
    assert data["currently_playing"]["name"] == "Track One"
    assert data["currently_playing"]["album"] == "Some Album"
    assert data["currently_playing"]["artists"] == ["Artist A"]
    assert len(data["queue"]) == 2
    assert data["queue"][0]["name"] == "Track Two"
    assert data["queue"][0]["artists"] == ["Artist B"]
    assert data["queue"][0]["duration_ms"] == 200000
    assert data["queue"][0]["uri"] == "spotify:track:abc123"
    assert data["queue"][1]["artists"] == ["Artist C", "Artist D"]

    clear_overrides()


def test_get_queue_limits_to_20_items():
    sp = make_sp()
    large_queue = {
        "currently_playing": QUEUE_RESPONSE["currently_playing"],
        "queue": [
            {
                "name": f"Track {i}",
                "album": {"name": f"Album {i}"},
                "artists": [{"name": f"Artist {i}"}],
                "duration_ms": 200000,
                "uri": f"spotify:track:id{i}",
            }
            for i in range(30)
        ],
    }
    sp.queue.return_value = large_queue
    override_spotify(sp)

    response = client.get("/playback/queue")

    assert response.status_code == 200
    data = response.json()
    assert len(data["queue"]) == 20

    clear_overrides()


def test_get_queue_returns_empty_when_no_playback():
    sp = make_sp()
    sp.queue.return_value = None
    override_spotify(sp)

    response = client.get("/playback/queue")

    assert response.status_code == 200
    data = response.json()
    assert data["currently_playing"] is None
    assert data["queue"] == []

    clear_overrides()


def test_get_queue_returns_empty_on_no_active_device():
    sp = make_sp()
    sp.queue.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.get("/playback/queue")

    assert response.status_code == 200
    data = response.json()
    assert data["currently_playing"] is None
    assert data["queue"] == []

    clear_overrides()


# --- Global SpotifyException handler (M7) ---


def _make_generic_spotify_error():
    """A SpotifyException that is NOT no_device or restricted — should hit the global handler."""
    return spotipy.exceptions.SpotifyException(
        http_status=500,
        code=-1,
        msg="Some internal Spotify error with sensitive details",
    )


def test_unhandled_spotify_exception_returns_502_generic_message():
    """Unhandled SpotifyException should return 502 with a generic message,
    not leak raw Spotify error details."""
    sp = make_sp()
    sp.pause_playback.side_effect = _make_generic_spotify_error()
    override_spotify(sp)

    response = client.put("/playback/pause")

    assert response.status_code == 502
    assert response.json()["code"] == "spotify_unavailable"
    # Must NOT contain the raw Spotify error message
    assert "sensitive" not in response.text.lower()

    clear_overrides()


def test_unhandled_spotify_exception_on_play_returns_502():
    """Play endpoint: unhandled SpotifyException returns 502, not 500."""
    sp = make_sp()
    sp.start_playback.side_effect = spotipy.exceptions.SpotifyException(
        http_status=400,
        code=-1,
        msg="Bad request with internal token info",
    )
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 502
    assert response.json()["detail"] == "Spotify API error"

    clear_overrides()


def test_unhandled_spotify_exception_on_next_returns_502():
    """Next endpoint: unhandled SpotifyException returns 502."""
    sp = make_sp()
    sp.next_track.side_effect = _make_generic_spotify_error()
    override_spotify(sp)

    response = client.post("/playback/next")

    assert response.status_code == 502
    assert response.json()["code"] == "spotify_unavailable"

    clear_overrides()


def test_handled_no_device_still_returns_409():
    """Specific no_device handling should still work (not be swallowed by global handler)."""
    sp = make_sp()
    sp.pause_playback.side_effect = make_no_device_error()
    override_spotify(sp)

    response = client.put("/playback/pause")

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


def test_handled_restricted_device_still_returns_409():
    """Specific restricted_device handling should still work."""
    sp = make_sp()
    sp.start_playback.side_effect = make_restricted_device_error()
    override_spotify(sp)

    response = client.put("/playback/play", json={})

    assert response.status_code == 409
    assert response.json()["detail"] == "restricted_device"

    clear_overrides()


# --- Spotify 429 QUOTA_EXCEEDED / rate limit handling (#176) ---


def _make_spotify_429(reason=None, retry_after=None):
    """A real HTTP 429 from Spotify, as spotipy raises it (headers attached)."""
    headers = {"Retry-After": retry_after} if retry_after else {}
    return spotipy.exceptions.SpotifyException(
        http_status=429,
        code=-1,
        msg="https://api.spotify.com/v1/me/player:\n Too many requests",
        reason=reason,
        headers=headers,
    )


def test_quota_exceeded_returns_503_with_code():
    sp = make_sp()
    sp.current_playback.side_effect = _make_spotify_429(reason="QUOTA_EXCEEDED")
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.status_code == 503
    assert response.json()["code"] == "spotify_quota_exceeded"
    assert response.json()["retry_after"] is None
    assert "Too many requests" not in response.text

    clear_overrides()


def test_quota_exceeded_is_logged(caplog):
    sp = make_sp()
    sp.pause_playback.side_effect = _make_spotify_429(reason="QUOTA_EXCEEDED")
    override_spotify(sp)

    with caplog.at_level("WARNING"):
        client.put("/playback/pause")

    assert any(
        "QUOTA_EXCEEDED" in r.getMessage() and "/playback/pause" in r.getMessage()
        for r in caplog.records
    )

    clear_overrides()


def test_other_http_429_returns_503_rate_limited_with_retry_after():
    sp = make_sp()
    sp.current_playback.side_effect = _make_spotify_429(retry_after="7")
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.status_code == 503
    assert response.json()["code"] == "spotify_rate_limited"
    assert response.headers["Retry-After"] == "7"
    assert response.json()["retry_after"] == 7

    clear_overrides()


def test_quota_exceeded_forwards_retry_after():
    sp = make_sp()
    sp.current_playback.side_effect = _make_spotify_429(
        reason="QUOTA_EXCEEDED", retry_after="3600"
    )
    override_spotify(sp)

    response = client.get("/playback/state")

    assert response.headers["Retry-After"] == "3600"

    clear_overrides()


# --- play: stale device session after idle (#138) ---


def _stale_device_errors():
    """Error shapes Spotify/spotipy produce when the cached device session has
    expired, other than the exact 404 'No active device' wording."""
    return [
        spotipy.exceptions.SpotifyException(
            http_status=404, code=-1, msg="Device not found"
        ),
        spotipy.exceptions.SpotifyException(http_status=404, code=-1, msg="Not found."),
        spotipy.exceptions.SpotifyException(
            http_status=502, code=-1, msg="Player command failed"
        ),
        spotipy.exceptions.SpotifyException(
            http_status=500, code=-1, msg="Player command failed"
        ),
        # spotipy retries 5xx and then raises a markerless 429 "Max Retries"
        spotipy.exceptions.SpotifyException(
            http_status=429,
            code=-1,
            msg="/v1/me/player/play:\n Max Retries",
            reason="too many 502 error responses",
        ),
    ]


def test_play_stale_device_errors_return_409_no_device():
    for err in _stale_device_errors():
        sp = make_sp()
        sp.start_playback.side_effect = err
        override_spotify(sp)

        response = client.put(
            "/playback/play", json={"context_uri": "spotify:album:abc123"}
        )

        assert response.status_code == 409, str(err)
        assert response.json()["detail"] == "no_device"

        clear_overrides()


def test_play_track_stale_device_returns_409_no_device():
    sp = make_sp()
    sp.start_playback.side_effect = _stale_device_errors()[0]
    override_spotify(sp)

    response = client.put("/playback/play", json={"track_uri": "spotify:track:t1"})

    assert response.status_code == 409
    assert response.json()["detail"] == "no_device"

    clear_overrides()


def test_play_real_rate_limit_still_returns_503():
    """A real Spotify 429 on play keeps the #176 rate-limit handling."""
    for err in (
        _make_spotify_429(reason="QUOTA_EXCEEDED"),
        _make_spotify_429(retry_after="5"),
    ):
        sp = make_sp()
        sp.start_playback.side_effect = err
        override_spotify(sp)

        response = client.put("/playback/play", json={})

        assert response.status_code == 503
        clear_overrides()


@pytest.mark.parametrize(
    ("sp_method", "http_method", "path", "body"),
    [
        ("previous_track", "post", "/playback/previous", None),
        ("volume", "put", "/playback/volume", {"volume_percent": 50}),
        ("seek_track", "put", "/playback/seek", {"position_ms": 1000}),
        ("queue", "get", "/playback/queue", None),
        ("transfer_playback", "put", "/playback/transfer", {"device_id": "d1"}),
    ],
)
def test_other_spotify_errors_return_502_on_every_endpoint(
    sp_method, http_method, path, body
):
    """Errors that are neither no_device nor restricted reach the 502 handler."""
    sp = make_sp()
    getattr(sp, sp_method).side_effect = _make_generic_spotify_error()
    override_spotify(sp)

    kwargs = {"json": body} if body is not None else {}
    response = getattr(client, http_method)(path, **kwargs)

    assert response.status_code == 502
    assert response.json()["code"] == "spotify_unavailable"
    assert "sensitive" not in response.text.lower()

    clear_overrides()
