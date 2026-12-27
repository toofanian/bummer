"""Gaps in tracked listening (#424).

Album plays come from Spotify's recently played list, which holds the last 50
tracks (#419). If more than 50 tracks play between two syncs, the older ones
are gone before the app sees them. That shows as a full list whose oldest
track started after the last sync ended: everything in between is unknown.

A list shorter than 50 is everything Spotify has, so it can't hide a gap. The
oldest track may also be the one right after the last sync, after a pause;
a short stretch is read as that pause, not as lost listening.
"""

# Explained to users in Settings → How it works (frontend/src/lib/howItWorks.js):
# change that entry when this rule changes.
from datetime import datetime, timedelta

FULL_PAGE = 50
MIN_GAP = timedelta(minutes=10)


def _played_at(item: dict) -> datetime:
    return datetime.fromisoformat(item["played_at"].replace("Z", "+00:00"))


def newest_played_at(items: list[dict]) -> datetime | None:
    """When the newest track (items are newest first) stopped playing."""
    return _played_at(items[0]) if items else None


def find_gap(items: list[dict], synced_through: datetime | None) -> dict | None:
    """The untracked stretch between the last sync and this list, if any."""
    if synced_through is None or len(items) < FULL_PAGE:
        return None
    oldest = items[-1]
    oldest_start = _played_at(oldest) - timedelta(
        milliseconds=int(oldest["track"]["duration_ms"])
    )
    if oldest_start - synced_through < MIN_GAP:
        return None
    return {"started_at": synced_through, "ended_at": oldest_start}
