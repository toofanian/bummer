"""Album plays from Spotify's recently played list (#419).

A play counts when three tracks in a row on an album (album order, played from
the album) each played start to finish, with nothing else in between. Pauses
are fine. An album with fewer than three tracks needs every track.

Spotify lists a track once it has played for about 30 seconds and says when it
stopped playing (``played_at``), not for how long. A track played through when
the time since the entry before it is at least the track's length; a pause
only makes that gap longer, a skip makes it shorter. The oldest entry has
nothing before it, so it can't be shown to have played through.
"""

# Explained to users in Settings → How it works (frontend/src/lib/howItWorks.js):
# change that entry when this rule changes.
from datetime import datetime, timedelta

TRACKS_IN_A_ROW = 3
# Spotify's timing is approximate and crossfade trims a track's end.
COMPLETE_TOLERANCE_MS = 5000


def _album_id(context: dict | None) -> str | None:
    uri = (context or {}).get("uri") or ""
    prefix = "spotify:album:"
    return uri[len(prefix) :] if uri.startswith(prefix) else None


def _parse(raw: dict) -> dict | None:
    try:
        track = raw["track"]
        return {
            "at": datetime.fromisoformat(raw["played_at"].replace("Z", "+00:00")),
            "album_id": _album_id(raw.get("context")),
            "duration_ms": int(track["duration_ms"]),
            "number": int(track["track_number"]),
            "disc": int(track.get("disc_number") or 1),
            "total": int(track["album"].get("total_tracks") or 0),
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def _follows(prev: dict, cur: dict) -> bool:
    """cur is the album track right after prev."""
    if cur["disc"] == prev["disc"]:
        return cur["number"] == prev["number"] + 1
    return cur["disc"] == prev["disc"] + 1 and cur["number"] == 1


def _play(run: list[dict]) -> dict | None:
    need = min(TRACKS_IN_A_ROW, run[0]["total"] or TRACKS_IN_A_ROW)
    if len(run) < need:
        return None
    first = run[0]
    return {
        "album_id": first["album_id"],
        "start": first["at"] - timedelta(milliseconds=first["duration_ms"]),
        "end": run[-1]["at"],
        "counted_at": run[need - 1]["at"],
    }


def album_plays_from_recent(items: list[dict]) -> list[dict]:
    """Album plays in Spotify's recently played items (newest first).

    Each play is {album_id, start, end, counted_at}: one per unbroken listen,
    however long it ran, counted when its third complete track ended.
    """
    plays = []
    run: list[dict] = []
    prev_at = None

    def close():
        nonlocal run
        if run:
            play = _play(run)
            if play:
                plays.append(play)
        run = []

    for raw in reversed(items or []):
        entry = _parse(raw)
        if entry is None:
            close()
            prev_at = None
            continue
        complete = (
            prev_at is not None
            and (entry["at"] - prev_at).total_seconds() * 1000
            >= entry["duration_ms"] - COMPLETE_TOLERANCE_MS
        )
        prev_at = entry["at"]
        if not complete or not entry["album_id"]:
            close()
            continue
        if (
            run
            and run[-1]["album_id"] == entry["album_id"]
            and _follows(run[-1], entry)
        ):
            run.append(entry)
        else:
            close()
            run = [entry]
    close()
    return plays
