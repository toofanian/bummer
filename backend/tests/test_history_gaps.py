"""Gaps in tracked listening (#424): more than 50 tracks played between two
syncs, so the oldest of Spotify's recently played list is newer than the last
sync and everything in between is unknown."""

from datetime import datetime, timedelta, timezone

from history_gaps import FULL_PAGE, find_gap, newest_played_at

T0 = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)
FOUR_MIN = 4 * 60_000


def item(end_min, duration_ms=FOUR_MIN):
    return {
        "played_at": (T0 + timedelta(minutes=end_min))
        .isoformat()
        .replace("+00:00", "Z"),
        "track": {"duration_ms": duration_ms},
    }


def full_page(oldest_end_min):
    """50 back-to-back tracks, newest first, the oldest ending at oldest_end_min."""
    return [item(oldest_end_min + 4 * i) for i in reversed(range(FULL_PAGE))]


def test_a_full_list_newer_than_the_last_sync_is_a_gap():
    synced = T0 - timedelta(hours=5)
    gap = find_gap(full_page(oldest_end_min=0), synced)
    # From the last track seen to when the oldest listed track started.
    assert gap == {"started_at": synced, "ended_at": T0 - timedelta(minutes=4)}


def test_a_list_reaching_back_past_the_last_sync_is_no_gap():
    assert find_gap(full_page(oldest_end_min=0), T0 + timedelta(minutes=30)) is None


def test_a_short_list_is_everything_spotify_has_so_no_gap():
    items = list(reversed([item(4 * i) for i in range(10)]))
    assert find_gap(items, T0 - timedelta(days=3)) is None


def test_no_gap_before_the_first_sync():
    assert find_gap(full_page(oldest_end_min=0), None) is None


def test_a_few_minutes_is_a_pause_not_a_gap():
    """The oldest track may be the one right after the last sync, after a pause."""
    synced = T0 - timedelta(minutes=9)
    assert find_gap(full_page(oldest_end_min=0), synced) is None


def test_newest_played_at_is_the_first_item():
    assert newest_played_at([item(10), item(5)]) == T0 + timedelta(minutes=10)
    assert newest_played_at([]) is None
