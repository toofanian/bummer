import logging
from collections import Counter, defaultdict
from datetime import datetime, timedelta

import requests
import spotipy
from fastapi import APIRouter, Depends

from auth_middleware import get_authed_db, get_current_user
from db import Client
from routers.library import _get_supabase_cache, get_album_cache
from spotify_client import get_optional_user_spotify

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/digest", tags=["digest"])

# Max IDs per batch request (Spotify's limits for GET /albums and GET /artists).
_ALBUM_BATCH_SIZE = 20
_ARTIST_BATCH_SIZE = 50
_SPOTIFY_ERRORS = (spotipy.SpotifyException, requests.RequestException)


def _chunks(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i : i + size]


def _flatten_album_artists(album_meta: dict) -> dict:
    """Return album metadata with artists flattened to plain name strings."""
    artists = album_meta.get("artists")
    if artists and isinstance(artists[0], dict):
        return {**album_meta, "artists": [a["name"] for a in artists]}
    return album_meta


def _album_from_spotify(aid: str, album: dict | None) -> dict:
    if not album:
        return {"service_id": aid, "name": None, "artists": None, "image_url": None}
    images = album.get("images") or []
    largest = max(images, key=lambda i: i.get("height") or 0, default=None)
    return {
        "service_id": aid,
        "name": album["name"],
        "artists": [
            {"name": a["name"], "id": a["id"]} for a in album.get("artists", [])
        ],
        "image_url": largest["url"] if largest else None,
    }


def _fetch_albums(album_ids: list[str], sp: spotipy.Spotify) -> dict[str, dict]:
    """Fetch albums via batch GET /albums. Returns album ID -> Spotify album.

    Albums Spotify doesn't know map to None. After a failed request no more are
    sent (a rate limit or auth error hits every batch alike); albums not fetched
    are left out.
    """
    fetched = {}
    if sp is None:  # no streaming service connected (#397)
        return fetched
    for chunk in _chunks(album_ids, _ALBUM_BATCH_SIZE):
        try:
            response = sp.albums(chunk)
        except _SPOTIFY_ERRORS as exc:
            logger.warning(
                "Spotify album lookup failed: album_ids=%s status=%s error=%s",
                ",".join(chunk),
                getattr(exc, "http_status", None),
                exc,
            )
            break
        fetched.update(zip(chunk, response.get("albums") or []))
    return fetched


def _resolve_album_metadata(
    album_ids: list[str], album_cache: list[dict], sp: spotipy.Spotify
):
    """Resolve metadata for album IDs. Uses cache first, then Spotify API fallback.

    Albums that can't be resolved get None for name, artists and image_url.
    """
    lookup = {a["service_id"]: a for a in album_cache}
    # Catalogue albums (mb: keys, #397) are unknown to Spotify: never ask.
    missing = list(
        dict.fromkeys(
            aid for aid in album_ids if aid not in lookup and not aid.startswith("mb:")
        )
    )
    fetched = _fetch_albums(missing, sp) if missing else {}
    resolved = []
    for aid in album_ids:
        if aid in lookup:
            a = lookup[aid]
            resolved.append(
                {
                    "service_id": aid,
                    "name": a["name"],
                    "artists": a["artists"],
                    "image_url": a.get("image_url"),
                }
            )
        else:
            resolved.append(_album_from_spotify(aid, fetched.get(aid)))
    return resolved


def _resolve_artist_images(
    artist_names_and_ids: list[tuple[str, str | None]],
    sp: spotipy.Spotify,
) -> dict[str, str | None]:
    """Resolve artist profile images from Spotify via batch GET /artists.

    Callers should only pass artists they have no cached image for.

    Returns dict mapping artist name -> smallest image URL, or None when Spotify
    has no image (or no such artist). Artists whose lookup failed are logged and
    left out, so callers don't cache a failure as "no image".
    """
    result = {}
    if sp is None:  # no streaming service connected (#397)
        return result
    name_by_id = {}
    names_without_id = []
    for name, artist_id in artist_names_and_ids:
        if artist_id:
            name_by_id[artist_id] = name
        else:
            names_without_id.append(name)

    # Look up IDs for artists missing them (stale cache with string-only artists)
    for name in names_without_id:
        try:
            search = sp.search(q=f'artist:"{name}"', type="artist", limit=1)
        except _SPOTIFY_ERRORS as exc:
            logger.warning(
                "Spotify artist search failed: artist_name=%r status=%s error=%s",
                name,
                getattr(exc, "http_status", None),
                exc,
            )
            continue
        items = search.get("artists", {}).get("items", [])
        if items:
            name_by_id[items[0]["id"]] = name
        else:
            result[name] = None

    artist_ids = list(name_by_id)
    resolved = 0
    for chunk in _chunks(artist_ids, _ARTIST_BATCH_SIZE):
        try:
            response = sp.artists(chunk)
        except _SPOTIFY_ERRORS as exc:
            # A rate limit, auth error or network failure will hit every batch
            # alike, so stop sending requests once one is seen.
            logger.warning(
                "Spotify artist lookup failed: artist_ids=%s status=%s error=%s",
                ",".join(chunk),
                getattr(exc, "http_status", None),
                exc,
            )
            break
        for artist_id, artist in zip(chunk, response.get("artists") or []):
            images = (artist or {}).get("images") or []
            smallest = min(images, key=lambda img: img.get("height") or 0, default=None)
            result[name_by_id[artist_id]] = smallest["url"] if smallest else None
            resolved += 1
    if resolved < len(artist_ids):
        logger.warning(
            "Spotify artist images unresolved for %d of %d artists",
            len(artist_ids) - resolved,
            len(artist_ids),
        )
    return result


def _resolve_artist_genres(
    artist_names_and_ids: list[tuple[str, str]],
    sp: spotipy.Spotify,
) -> dict[str, list[str]]:
    """Resolve artist genres from Spotify via batch GET /artists.

    Returns artist name -> genre list ([] when Spotify has none or doesn't
    know the artist). Stops at the first failed batch and leaves those
    artists out, so callers don't cache a failure.
    """
    name_by_id = {artist_id: name for name, artist_id in artist_names_and_ids}
    result = {}
    for chunk in _chunks(list(name_by_id), _ARTIST_BATCH_SIZE):
        try:
            response = sp.artists(chunk)
        except _SPOTIFY_ERRORS as exc:
            logger.warning(
                "Spotify artist genre lookup failed: artist_ids=%s status=%s error=%s",
                ",".join(chunk),
                getattr(exc, "http_status", None),
                exc,
            )
            break
        for artist_id, artist in zip(chunk, response.get("artists") or []):
            result[name_by_id[artist_id]] = list((artist or {}).get("genres") or [])
    return result


@router.get("/history")
def get_history(
    sp: spotipy.Spotify | None = Depends(get_optional_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    cutoff = (datetime.now() - timedelta(days=30)).isoformat()
    rows = (
        db.table("play_history")
        .select("album_id, played_at")
        .gte("played_at", cutoff)
        .order("played_at", desc=True)
        .execute()
        .data
    )

    result_rows = rows
    gaps = _history_gaps(db, cutoff)

    if not result_rows:
        return {"days": [], "gaps": gaps}

    # Resolve album metadata
    unique_ids = list({r["album_id"] for r in result_rows})
    album_cache = get_album_cache(db, user_id=user["user_id"])
    metadata = _resolve_album_metadata(unique_ids, album_cache, sp)
    meta_lookup = {m["service_id"]: m for m in metadata}

    # Group by date
    grouped = defaultdict(list)
    for row in result_rows:
        day = row["played_at"][:10]  # extract YYYY-MM-DD
        album_meta = meta_lookup.get(
            row["album_id"],
            {
                "service_id": row["album_id"],
                "name": None,
                "artists": None,
                "image_url": None,
            },
        )
        grouped[day].append(
            {
                "album": _flatten_album_artists(album_meta),
                "played_at": row["played_at"],
            }
        )

    # Build days list, sorted newest first (rows are already ordered desc)
    days = []
    for day_date in dict.fromkeys(row["played_at"][:10] for row in result_rows):
        days.append(
            {
                "date": day_date,
                "plays": grouped[day_date],
            }
        )

    return {"days": days, "gaps": gaps}


def _history_gaps(db: Client, cutoff: str) -> list[dict]:
    """Untracked stretches ending in the window, newest first (#424). Empty if
    the table isn't there yet (applied by migration): plays still load."""
    try:
        rows = (
            db.table("history_gaps")
            .select("started_at, ended_at")
            .gte("ended_at", cutoff)
            .order("ended_at", desc=True)
            .execute()
        ).data
    except Exception:
        logger.warning("Listening gaps unavailable", exc_info=True)
        return []
    if not isinstance(rows, list):
        return []
    return [
        {"start": r["started_at"], "end": r["ended_at"]}
        for r in rows
        if isinstance(r, dict) and "started_at" in r and "ended_at" in r
    ]


@router.get("/stats")
def get_stats(
    sp: spotipy.Spotify | None = Depends(get_optional_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    thirty_days_ago = (datetime.now() - timedelta(days=30)).isoformat()

    rows = (
        db.table("play_history")
        .select("album_id, played_at")
        .gte("played_at", thirty_days_ago)
        .execute()
    ).data

    if not rows:
        return {"period_days": 30, "top_albums": [], "top_artists": []}

    play_counts = Counter(row["album_id"] for row in rows)
    top_album_ids = [aid for aid, _ in play_counts.most_common(10)]

    cache_row = (
        _get_supabase_cache(
            db, user_id=user["user_id"], columns="albums, artist_images"
        )
        or {}
    )
    album_cache = cache_row.get("albums") or []
    all_album_ids = list(play_counts.keys())
    metadata = _resolve_album_metadata(all_album_ids, album_cache, sp)
    meta_lookup = {m["service_id"]: m for m in metadata}

    top_albums = []
    for aid in top_album_ids:
        album_meta = meta_lookup.get(aid)
        if album_meta:
            top_albums.append(
                {
                    "album": _flatten_album_artists(album_meta),
                    "play_count": play_counts[aid],
                }
            )

    # Top artists: map album plays to artists (all plays, not just top albums)
    artist_counts = Counter()
    for aid in play_counts:
        album_meta = meta_lookup.get(aid)
        if album_meta and album_meta.get("artists"):
            for artist in album_meta["artists"]:
                name = artist["name"] if isinstance(artist, dict) else artist
                artist_counts[name] += play_counts[aid]

    # Collect artist IDs from metadata for image resolution
    artist_id_map = {}  # name -> id
    for aid in play_counts:
        album_meta = meta_lookup.get(aid)
        if album_meta and album_meta.get("artists"):
            for artist in album_meta["artists"]:
                name = artist["name"] if isinstance(artist, dict) else artist
                if isinstance(artist, dict) and artist.get("id"):
                    artist_id_map[name] = artist["id"]

    top_artist_names = [name for name, _ in artist_counts.most_common(10)]
    # Images cached by /library/artist-images first; Spotify only for the rest
    cached_images = cache_row.get("artist_images") or {}
    artist_images = {
        **cached_images,
        **_resolve_artist_images(
            [
                (name, artist_id_map.get(name))
                for name in top_artist_names
                if name not in cached_images
            ],
            sp,
        ),
    }

    top_artists = [
        {
            "artist": name,
            "play_count": artist_counts[name],
            "image_url": artist_images.get(name),
        }
        for name in top_artist_names
    ]

    return {
        "period_days": 30,
        "top_albums": top_albums,
        "top_artists": top_artists,
    }


@router.get("/changelog")
def get_changelog(
    sp: spotipy.Spotify | None = Depends(get_optional_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    thirty_days_ago = (datetime.now() - timedelta(days=30)).isoformat()

    rows = (
        db.table("library_changes")
        .select("changed_at, added_ids, removed_ids")
        .eq("user_id", user["user_id"])
        .gte("changed_at", thirty_days_ago)
        .order("changed_at", desc=True)
        .execute()
    ).data

    if not rows:
        return {"days": []}

    # Collect all album appearances with timestamps
    added_albums = {}  # album_id -> latest changed_at
    removed_albums = {}  # album_id -> latest changed_at
    for row in rows:
        for aid in row["added_ids"]:
            if aid not in added_albums:
                added_albums[aid] = row["changed_at"]
        for aid in row["removed_ids"]:
            if aid not in removed_albums:
                removed_albums[aid] = row["changed_at"]

    # Detect bounces (in both sets)
    bounced_ids = set(added_albums) & set(removed_albums)

    # Build events list
    raw_events = []
    for aid in bounced_ids:
        ts = max(added_albums[aid], removed_albums[aid])
        raw_events.append({"album_id": aid, "type": "bounced", "changed_at": ts})
    for aid in set(added_albums) - bounced_ids:
        raw_events.append(
            {"album_id": aid, "type": "added", "changed_at": added_albums[aid]}
        )
    for aid in set(removed_albums) - bounced_ids:
        raw_events.append(
            {"album_id": aid, "type": "removed", "changed_at": removed_albums[aid]}
        )

    # Sort by most recent first
    raw_events.sort(key=lambda e: e["changed_at"], reverse=True)

    # Resolve metadata
    all_ids = [e["album_id"] for e in raw_events]
    album_cache = get_album_cache(db, user_id=user["user_id"])
    metadata = _resolve_album_metadata(all_ids, album_cache, sp)
    meta_lookup = {m["service_id"]: m for m in metadata}

    events = []
    for e in raw_events:
        album_meta = meta_lookup.get(e["album_id"])
        if album_meta:
            events.append(
                {
                    "type": e["type"],
                    "album": _flatten_album_artists(album_meta),
                    "changed_at": e["changed_at"],
                }
            )

    # Group by date, preserving sort order
    grouped = defaultdict(list)
    for event in events:
        day = event["changed_at"][:10]
        grouped[day].append(event)

    days = []
    for day_date in dict.fromkeys(e["changed_at"][:10] for e in events):
        days.append({"date": day_date, "events": grouped[day_date]})

    return {"days": days}
