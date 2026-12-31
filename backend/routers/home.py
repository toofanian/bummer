import logging
import random
from datetime import datetime, timedelta, timezone

import spotipy
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from album_listens import album_plays_from_recent
from auth_middleware import get_authed_db, get_current_user
from db import Client, get_service_db, run_concurrently
from history_gaps import find_gap, newest_played_at
from routers.library import get_album_cache
from spotify_client import (
    SpotifyReauthRequired,
    forget_spotify_token,
    get_spotify_for_user,
    get_user_spotify,
)
from validation import ServiceId

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/home", tags=["home"])


class LogPlayRequest(BaseModel):
    album_id: ServiceId


@router.post("/history/log", status_code=204)
def log_play(
    body: LogPlayRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    # The same listen can be logged twice: by two open devices, or by the
    # app and a history sync. One play of an album per few minutes (#419).
    since = (datetime.now(timezone.utc) - LOG_DEDUP_WINDOW).isoformat()
    just_logged = (
        db.table("play_history")
        .select("played_at")
        .eq("album_id", body.album_id)
        .gte("played_at", since)
        .limit(1)
        .execute()
    ).data
    if not just_logged:
        db.table("play_history").insert(
            {"album_id": body.album_id, "user_id": user["user_id"]}
        ).execute()
    return Response(status_code=204)


LOG_DEDUP_WINDOW = timedelta(minutes=10)
# A logged play this close to a listen's span is that listen.
SYNC_DEDUP_SLACK = timedelta(minutes=2)


def _is_missing_scope(exc: spotipy.exceptions.SpotifyException) -> bool:
    return exc.http_status in (401, 403)


def _recently_played(sp: spotipy.Spotify, user_id: str) -> list[dict]:
    try:
        return (sp.current_user_recently_played(limit=50) or {}).get("items") or []
    except spotipy.exceptions.SpotifyException as exc:
        if not _is_missing_scope(exc):
            raise
    # This instance may still hold the token from before the user reconnected
    # with the new permission: try once with the stored one.
    forget_spotify_token(user_id)
    fresh = get_spotify_for_user(user_id, get_service_db())
    try:
        return (fresh.current_user_recently_played(limit=50) or {}).get("items") or []
    except spotipy.exceptions.SpotifyException as exc:
        if not _is_missing_scope(exc):
            raise
        logger.info("Recently played needs a new Spotify permission: user=%s", user_id)
        raise SpotifyReauthRequired(
            "Spotify needs a new permission to count album plays. Reconnect."
        ) from exc


def _parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _track_gaps(db: Client, user_id: str, items: list[dict]) -> None:
    """Records listening that fell off the recently played list before this
    sync (#424) and moves the user's sync cursor forward. Never fails the
    sync: counting plays doesn't depend on it."""
    try:
        rows = (
            db.table("history_sync").select("synced_through").limit(1).execute()
        ).data
        synced = (
            _parse_time(rows[0]["synced_through"])
            if isinstance(rows, list) and rows
            else None
        )
        gap = find_gap(items, synced)
        if gap:
            # Racing syncs find the same gap: the unique key keeps one (#516).
            db.table("history_gaps").upsert(
                {
                    "user_id": user_id,
                    "started_at": gap["started_at"].isoformat(),
                    "ended_at": gap["ended_at"].isoformat(),
                },
                on_conflict="user_id,started_at,ended_at",
                ignore_duplicates=True,
            ).execute()
        newest = newest_played_at(items)
        if newest and (synced is None or newest > synced):
            db.table("history_sync").upsert(
                {"user_id": user_id, "synced_through": newest.isoformat()}
            ).execute()
    except Exception:
        logger.warning("Listening gap tracking failed: user=%s", user_id, exc_info=True)


@router.post("/history/sync")
def sync_history(
    sp: spotipy.Spotify = Depends(get_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Logs album plays from Spotify's recently played list (#419): listening
    the app didn't see, such as with the app closed or on another device."""
    user_id = user["user_id"]
    items = _recently_played(sp, user_id)
    _track_gaps(db, user_id, items)
    plays = album_plays_from_recent(items)
    if not plays:
        return {"logged": 0}
    since = (min(p["start"] for p in plays) - SYNC_DEDUP_SLACK).isoformat()
    logged = (
        db.table("play_history")
        .select("album_id, played_at")
        .gte("played_at", since)
        .execute()
    ).data or []
    known = [(r["album_id"], _parse_time(r["played_at"])) for r in logged]
    new_rows = []
    for play in plays:
        lo = play["start"] - SYNC_DEDUP_SLACK
        hi = play["end"] + SYNC_DEDUP_SLACK
        if any(aid == play["album_id"] and lo <= at <= hi for aid, at in known):
            continue
        new_rows.append(
            {
                "album_id": play["album_id"],
                "user_id": user_id,
                "played_at": play["counted_at"].isoformat(),
            }
        )
        known.append((play["album_id"], play["counted_at"]))
    if not new_rows:
        return {"logged": 0}
    # Another device syncing the same list at the same moment writes the same
    # rows (played_at comes from Spotify): the unique key keeps one (#516).
    inserted = (
        db.table("play_history")
        .upsert(
            new_rows,
            on_conflict="user_id,album_id,played_at",
            ignore_duplicates=True,
        )
        .execute()
    ).data
    return {"logged": len(inserted or [])}


def _build_album_lookup(album_cache):
    return {a["service_id"]: a for a in album_cache}


def _dedup_album_ids(rows):
    """Return unique album_ids preserving first-occurrence order."""
    seen = set()
    result = []
    for row in rows:
        aid = row["album_id"]
        if aid not in seen:
            seen.add(aid)
            result.append(aid)
    return result


@router.get("")
def get_home(
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    # Home's sections are explained to users in Settings → How it works
    # (frontend/src/lib/howItWorks.js): change that entry when they change.
    # Cache and play history only: no Spotify token lookup needed (#232).
    # The three reads are independent, so they run concurrently (#234).
    sixty_days_ago = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()
    album_cache, recent_rows, all_history = run_concurrently(
        lambda: get_album_cache(db, user_id=user["user_id"]),
        # Recently played: last 60 unique albums by most recent play
        lambda: (
            (
                db.table("play_history")
                .select("album_id, played_at")
                .order("played_at", desc=True)
                .limit(600)
                .execute()
            ).data
        ),
        # Rediscover: albums not played in 60+ days (or never played)
        lambda: (
            (
                db.table("play_history")
                .select("album_id, played_at")
                .gte("played_at", sixty_days_ago)
                .execute()
            ).data
        ),
    )
    lookup = _build_album_lookup(album_cache)

    recent_ids = _dedup_album_ids(recent_rows)[:60]

    def resolve(ids):
        return [lookup[aid] for aid in ids if aid in lookup]

    recently_played_ids = {r["album_id"] for r in all_history}
    rediscover_candidates = [
        a for a in album_cache if a["service_id"] not in recently_played_ids
    ]
    rediscover = random.sample(
        rediscover_candidates, min(60, len(rediscover_candidates))
    )

    # Recommended: shuffled albums by artists from recently played
    recently_played_home = set(recent_ids)
    recent_artists = set()
    for aid in recently_played_home:
        album = lookup.get(aid)
        if album:
            for artist in album.get("artists", []):
                name = artist["name"] if isinstance(artist, dict) else artist
                recent_artists.add(name)

    def _artist_name(a):
        return a["name"] if isinstance(a, dict) else a

    recommended_candidates = [
        a
        for a in album_cache
        if a["service_id"] not in recently_played_home
        and any(
            _artist_name(artist) in recent_artists for artist in a.get("artists", [])
        )
    ]
    recommended = random.sample(
        recommended_candidates, min(60, len(recommended_candidates))
    )

    # Recently added: albums sorted by added_at descending, capped at 30
    recently_added = sorted(
        [a for a in album_cache if a.get("added_at")],
        key=lambda a: a["added_at"],
        reverse=True,
    )[:60]

    return {
        "recently_played": resolve(recent_ids),
        "rediscover": rediscover,
        "recommended": recommended,
        "recently_added": recently_added,
    }
