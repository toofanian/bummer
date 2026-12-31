"""The album every new account starts with (#397): Abbey Road.

Saved on a brand-new account's first /startup as an ordinary catalogue
album, so the app and the first-run tour have an album to show. The person
can remove it like any other. The "add your saved albums to Spotify" offer
leaves it out: the person didn't pick it.
"""

from datetime import UTC, datetime

# MusicBrainz release group and Spotify album for Abbey Road (1969).
STARTER_MBID = "9162580e-5df4-32de-80cc-f45a8d8a9b1d"
STARTER_KEY = f"mb:{STARTER_MBID}"
STARTER_SPOTIFY_ID = "0ETFjACtuP2ADo6LFhL6HN"

STARTER_ALBUM = {
    "service_id": STARTER_KEY,
    "name": "Abbey Road",
    "artists": [
        {"id": "mb:b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d", "name": "The Beatles"}
    ],
    "release_date": "1969-09-26",
    "release_date_precision": "day",
    "total_tracks": 17,
    "image_url": f"https://coverartarchive.org/release-group/{STARTER_MBID}/front-500",
    "album_type": "album",
    "label": "Apple Records",
    "genres": ["rock", "pop"],
    "source": "musicbrainz",
    "spotify_id": STARTER_SPOTIFY_ID,
    "starter": True,
}


def seed_starter_album(db, user_id: str) -> dict | None:
    """Save Abbey Road for an account that has never had anything.

    The caller has seen no saved albums and no streaming library cached;
    this checks that no library change was ever logged (every save, removal
    and sync logs one, and so does this). Returns the saved album, or None.
    """
    logged = (
        db.table("library_changes").select("user_id").eq("user_id", user_id).execute()
    )
    if logged.data:
        return None
    now = datetime.now(UTC).isoformat()
    album = {**STARTER_ALBUM, "added_at": now}
    db.table("user_albums").upsert(
        {"user_id": user_id, "album_key": STARTER_KEY, "album": album, "saved_at": now},
        on_conflict="user_id,album_key",
    ).execute()
    db.table("library_changes").insert(
        {"user_id": user_id, "added_ids": [STARTER_KEY], "removed_ids": []}
    ).execute()
    return album
