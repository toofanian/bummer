import logging
import os
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

import requests
import spotipy
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from postgrest.types import ReturnMethod
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from slowapi import Limiter

import album_cache
import label_logos
from auth_middleware import get_authed_db, get_current_user, rate_limit_key
from db import Client
from spotify_client import get_user_spotify
from validation import MAX_LIBRARY_ALBUMS, ServiceId, ServiceIdPath

logger = logging.getLogger(__name__)

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(prefix="/library", tags=["library"])


class SyncRequest(BaseModel):
    offset: int


class SyncedAlbum(BaseModel):
    # The cache keeps every field the client sent; only the id is checked.
    model_config = ConfigDict(extra="allow")

    service_id: ServiceId


# Vercel refuses a request or response body over 4.5 MB (#544). An album is
# about 300 bytes of JSON, so a library of 11,000 or more could no longer be
# sent in one commit or read in one response. The app sends a sync in chunks
# and reads a big library in pages, each well under the limit.
MAX_CHUNK_ALBUMS = 2_500
MAX_SYNC_CHUNKS = MAX_LIBRARY_ALBUMS // 1_000  # leaves room for smaller chunks
MAX_PAGE_ALBUMS = 4_000
# /startup carries the library only up to this size; past it the app reads
# GET /library/albums in pages.
STARTUP_MAX_ALBUMS = 4_000
# Chunks of a sync that never finished are cleared after this long.
ABANDONED_SYNC_AGE = timedelta(hours=1)


class SyncCompleteRequest(BaseModel):
    albums: list[SyncedAlbum] | None = Field(None, max_length=MAX_LIBRARY_ALBUMS)
    # Or: the id of a sync sent in chunks to /library/sync-chunk, and how
    # many chunks it has. All of them must be there, or nothing is written.
    sync_id: UUID | None = None
    chunks: int | None = Field(None, ge=1, le=MAX_SYNC_CHUNKS)
    # How many albums Spotify said the library holds. A sync that came back
    # with fewer (a page lost, or shifted by a change mid-sync) keeps the
    # albums it didn't see instead of reading them as removals.
    expected_total: int | None = Field(None, ge=0)

    @model_validator(mode="after")
    def _albums_or_chunks(self):
        if self.albums is None and (self.sync_id is None or self.chunks is None):
            raise ValueError("send albums, or sync_id with chunks")
        return self


class SyncChunkRequest(BaseModel):
    sync_id: UUID
    index: int = Field(..., ge=0, lt=MAX_SYNC_CHUNKS)
    albums: list[SyncedAlbum] = Field(..., max_length=MAX_CHUNK_ALBUMS)


def _get_supabase_cache(db: Client, user_id: str = None, columns: str = "*"):
    """Return the cached library_cache row from Supabase, or None if absent.

    Pass only the columns the caller reads: the row also holds artist_images,
    a photo URL for every artist in the library.
    """
    cache_key = user_id or "albums"
    wanted = [c.strip() for c in columns.split(",")]
    if user_id and "albums" in wanted:
        # Read the album list only when it changed (#532).
        return album_cache.read_row(db, user_id, wanted)
    result = db.table("library_cache").select(columns).eq("id", cache_key).execute()
    if result.data:
        return result.data[0]
    return None


def _save_supabase_cache(db: Client, albums: list, total: int, user_id: str = None):
    """Upsert the album list into Supabase library_cache.

    Leaves artist_images alone: /library/artist-images resolves only artists
    missing from it, so new artists are picked up without refetching the rest.
    """
    cache_key = user_id or "albums"
    if user_id:
        album_cache.forget(user_id)
    db.table("library_cache").upsert(
        {
            "id": cache_key,
            "user_id": user_id,
            "albums": albums,
            "total": total,
            "synced_at": "now()",
        },
        returning=album_cache.MINIMAL,
    ).execute()


def _artist_names(artists: list) -> list[str]:
    """Extract artist name strings from either string or {name, id} format."""
    return [a["name"] if isinstance(a, dict) else a for a in artists]


def _flatten_artists_for_response(albums: list[dict]) -> list[dict]:
    """Return album dicts with artists flattened to plain name strings for frontend."""
    return [
        {**album, "artists": _artist_names(album.get("artists", []))}
        for album in albums
    ]


def _first_copyright(copyrights: list | None) -> str | None:
    """Text of the first copyright entry, or None if there is none."""
    if not copyrights:
        return None
    return copyrights[0].get("text") or None


def normalize_spotify_album(album: dict, added_at: str | None) -> dict:
    """A Spotify album object in the library's album shape."""
    return _normalize_album({"album": album, "added_at": added_at})


def add_to_library_cache(db: Client, user_id: str, album: dict) -> tuple[dict, bool]:
    """Put an album at the top of the synced library (newest first, like Spotify).

    Returns (the cached album, whether it was added); an album already there
    is left as it is.
    """
    row = _get_supabase_cache(db, user_id=user_id, columns="albums") or {}
    albums = row.get("albums") or []
    for cached in albums:
        if cached.get("service_id") == album["service_id"]:
            return cached, False
    albums = [album, *albums]
    _save_supabase_cache(db, albums, len(albums), user_id)
    return album, True


def remove_from_library_cache(db: Client, user_id: str, album_id: str) -> bool:
    """Take an album out of the synced library. True if it was there."""
    row = _get_supabase_cache(db, user_id=user_id, columns="albums") or {}
    albums = row.get("albums") or []
    kept = [a for a in albums if a.get("service_id") != album_id]
    if len(kept) == len(albums):
        return False
    _save_supabase_cache(db, kept, len(kept), user_id)
    return True


def _normalize_album(item: dict) -> dict:
    album = item["album"]
    images = album.get("images", [])
    largest_image = max(images, key=lambda i: i.get("height") or 0, default=None)
    return {
        "service_id": album["id"],
        "name": album["name"],
        "artists": [
            {"name": a["name"], "id": a["id"]} for a in album.get("artists", [])
        ],
        "release_date": album.get("release_date"),
        "total_tracks": album.get("total_tracks"),
        "image_url": largest_image["url"] if largest_image else None,
        "added_at": item.get("added_at"),
        "label": album.get("label") or None,
        "release_date_precision": album.get("release_date_precision"),
        "album_type": album.get("album_type"),
        "copyright": _first_copyright(album.get("copyrights")),
    }


@router.get("/albums")
def get_albums(
    offset: int = Query(0, ge=0),
    limit: int | None = Query(None, ge=1, le=MAX_PAGE_ALBUMS),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Return the user's cached library state. No Spotify calls.

    The frontend is responsible for driving a sync loop via POST /library/sync
    when the cache is empty or stale. With `limit`, one page of the albums;
    `total` is still the whole library's count (#544).
    """
    state = library_state(db, user["user_id"])
    if limit is not None:
        state["albums"] = state["albums"][offset : offset + limit]
    # JSONResponse skips jsonable_encoder: the album list is JSON from
    # PostgREST already, and walking it costs ~30 ms for 1,500 albums (#234).
    return JSONResponse(state)


def trim_for_startup(library: dict | None) -> dict | None:
    """/startup's library part: without the albums past STARTUP_MAX_ALBUMS,
    which the app then reads from GET /library/albums in pages (#544)."""
    if library is None or len(library.get("albums") or []) <= STARTUP_MAX_ALBUMS:
        return library
    return {
        "albums": None,
        "total": library["total"],
        "last_synced": library.get("last_synced"),
        "paged": True,
    }


def library_state(db: Client, user_id: str) -> dict:
    """The cached library as GET /library/albums returns it."""
    row = _get_supabase_cache(db, user_id=user_id, columns="albums, synced_at")
    return _library_from_row(row)


def library_and_label_logos(
    db: Client, user_id: str, since: str | None = None
) -> tuple[dict, dict, list[str]]:
    """The cached library, its label logo answers and the labels due a lookup.

    For GET /startup, in one read. Every cached label is answered, a miss due
    a new lookup too (as no logo), so the Labels tab shows its final picture
    at once; the client looks the due ones up quietly, and what's found shows
    on the next open (#425, #444).

    `since` is the last_synced of the copy the app already has: when the
    library hasn't changed since, the album list is left out (#532).
    """
    if since:
        probe = (
            db.table("library_cache")
            .select("synced_at, label_logos")
            .eq("id", user_id)
            .execute()
            .data
        )
        if probe and probe[0].get("synced_at") == since:
            logos, stale = cached_label_logo_answers(probe[0].get("label_logos") or {})
            library = {"albums": None, "unchanged": True, "last_synced": since}
            return library, logos, stale
    row = _get_supabase_cache(
        db, user_id=user_id, columns="albums, synced_at, label_logos"
    )
    logos, stale = cached_label_logo_answers((row or {}).get("label_logos") or {})
    return _library_from_row(row), logos, stale


def _library_from_row(row: dict | None) -> dict:
    if row is None:
        return {"albums": [], "total": 0, "last_synced": None}
    albums = row.get("albums") or []
    return {
        "albums": albums,
        "total": len(albums),
        "last_synced": row.get("synced_at"),
    }


@router.post("/sync")
def sync_one_page(
    body: SyncRequest,
    sp: spotipy.Spotify = Depends(get_user_spotify),
    user: dict = Depends(get_current_user),
):
    if body.offset < 0 or body.offset % 50 != 0:
        raise HTTPException(
            status_code=400,
            detail="offset must be a non-negative multiple of 50",
        )

    # Fetch one page from Spotify
    result = sp.current_user_saved_albums(limit=50, offset=body.offset)
    new_albums = [_normalize_album(item) for item in result["items"]]
    spotify_total = result["total"]
    done = result["next"] is None

    return {
        "albums": new_albums,
        "synced_this_page": len(new_albums),
        "spotify_total": spotify_total,
        "next_offset": body.offset + len(new_albums),
        "done": done,
    }


@router.post("/sync-chunk")
def sync_chunk(
    body: SyncChunkRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Stage one chunk of a library sync (#544). Nothing changes in the
    library until /library/sync-complete finds every chunk."""
    user_id = user["user_id"]
    if body.index == 0:
        # Chunks of syncs that never finished (app closed mid-sync).
        cutoff = (datetime.now(UTC) - ABANDONED_SYNC_AGE).isoformat()
        db.table("library_sync_chunks").delete().eq("user_id", user_id).lt(
            "created_at", cutoff
        ).execute()
    db.table("library_sync_chunks").upsert(
        {
            "user_id": user_id,
            "sync_id": str(body.sync_id),
            "idx": body.index,
            "albums": [a.model_dump() for a in body.albums],
        },
        returning=ReturnMethod.minimal,
    ).execute()
    return {"ok": True}


def _staged_albums(db: Client, user_id: str, sync_id: str, chunks: int) -> list[dict]:
    """Every album of a sync sent in chunks, in order. 409 when a chunk is
    missing, so a sync that stopped partway writes nothing."""
    rows = (
        db.table("library_sync_chunks")
        .select("idx, albums")
        .eq("user_id", user_id)
        .eq("sync_id", sync_id)
        .order("idx")
        .execute()
        .data
    ) or []
    if [r["idx"] for r in rows] != list(range(chunks)):
        logger.warning(
            "Library sync incomplete: user=%s chunks=%d got=%s",
            user_id,
            chunks,
            [r["idx"] for r in rows],
        )
        raise HTTPException(
            status_code=409,
            detail={"code": "sync_incomplete", "message": "Library sync incomplete."},
        )
    albums = [a for r in rows for a in (r.get("albums") or [])]
    if len(albums) > MAX_LIBRARY_ALBUMS:
        raise HTTPException(status_code=422, detail="Library too large")
    try:
        return [SyncedAlbum.model_validate(a).model_dump() for a in albums]
    except ValidationError:
        raise HTTPException(status_code=422, detail="Album without an id") from None


@router.post("/sync-complete")
def sync_complete(
    body: SyncCompleteRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    if body.albums is not None:
        albums = [a.model_dump() for a in body.albums]
        return _commit_albums(db, user_id, albums, body.expected_total)
    sync_id = str(body.sync_id)
    try:
        albums = _staged_albums(db, user_id, sync_id, body.chunks)
        return _commit_albums(db, user_id, albums, body.expected_total)
    finally:
        # Committed or refused, this sync's chunks are done with: the app
        # sends a new sync_id when it tries again. Clearing them here keeps
        # repeated failures from filling the per-user row cap.
        db.table("library_sync_chunks").delete().eq("user_id", user_id).eq(
            "sync_id", sync_id
        ).execute()


def _commit_albums(
    db: Client, user_id: str, albums: list[dict], expected_total: int | None
) -> dict:
    """Write a full library sync to library_cache in one write."""
    # Filter out previously deduped albums
    suppressed = (
        db.table("deduped_albums")
        .select("old_service_id")
        .eq("user_id", user_id)
        .execute()
    )
    suppressed_ids = {r["old_service_id"] for r in suppressed.data}
    albums = [a for a in albums if a["service_id"] not in suppressed_ids]

    # Repeats come from pages that shifted while the sync ran: keep one.
    seen = set()
    albums = [
        a for a in albums if not (a["service_id"] in seen or seen.add(a["service_id"]))
    ]

    # Read current cache to compute diff
    existing = _get_supabase_cache(db, user_id=user_id, columns="albums")
    old_albums = (existing or {}).get("albums") or []
    if expected_total is not None and len(albums) < expected_total:
        # Short of what Spotify reported: what's missing wasn't seen, not
        # removed. Keep it until a complete sync says otherwise.
        new_ids = {a["service_id"] for a in albums}
        missing = [a for a in old_albums if a["service_id"] not in new_ids]
        logger.warning(
            "Library sync short: user=%s got=%d expected=%d kept=%d",
            user_id,
            len(albums),
            expected_total,
            len(missing),
        )
        albums = albums + missing

    # Catalogue albums now saved in Spotify join their Spotify copy (#397).
    from routers.saved_albums import join_saved_albums

    joined = join_saved_albums(db, user_id, albums)

    if old_albums:
        old_ids = {a["service_id"] for a in old_albums}
        new_ids = {a["service_id"] for a in albums}
        joined_ids = set(joined.values())
        added = [i for i in new_ids - old_ids if i not in joined_ids]
        removed = list(old_ids - new_ids)
        if added or removed:
            db.table("library_changes").insert(
                {
                    "user_id": user_id,
                    "added_ids": added,
                    "removed_ids": removed,
                }
            ).execute()

    _save_supabase_cache(db, albums, len(albums), user_id)

    # Run cross-ID dedup on the cached albums
    from dedup import apply_dedup

    deduped_albums = apply_dedup(db, user_id, albums)
    if len(deduped_albums) < len(albums):
        # Re-save cache with losers removed
        _save_supabase_cache(db, deduped_albums, len(deduped_albums), user_id)

    # The client moves those albums' tags and rotation on screen too.
    return {
        "total": len(deduped_albums),
        "joined": [{"key": k, "album_id": v} for k, v in joined.items()],
    }


def _format_duration(ms: int) -> str:
    total_seconds = ms // 1000
    minutes = total_seconds // 60
    seconds = total_seconds % 60
    return f"{minutes}:{seconds:02d}"


@router.get("/albums/{album_id}/tracks")
def get_album_tracks(
    album_id: ServiceIdPath, sp: spotipy.Spotify = Depends(get_user_spotify)
):
    # Catalogue albums (mb: keys) get their tracks from MusicBrainz, in the
    # browser; never ask Spotify for them.
    if album_id.startswith("mb:"):
        raise HTTPException(status_code=404, detail="Not a Spotify album")
    all_tracks = []
    result = sp.album_tracks(album_id, limit=50)
    while True:
        all_tracks.extend(result["items"])
        if not result["next"]:
            break
        result = sp.album_tracks(album_id, limit=50, offset=len(all_tracks))
    return {
        "tracks": [
            {
                "service_id": t["id"],
                "track_number": t["track_number"],
                "name": t["name"],
                "duration": _format_duration(t["duration_ms"]),
                "duration_ms": t["duration_ms"],
                "artists": [a["name"] for a in t.get("artists", [])],
            }
            for t in all_tracks
        ]
    }


@router.get("/albums/{album_id}/stats")
def get_album_stats(
    album_id: ServiceIdPath,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Play count and last played time for one album, from play_history."""
    rows = (
        db.table("play_history")
        .select("played_at")
        .eq("user_id", user["user_id"])
        .eq("album_id", album_id)
        .order("played_at", desc=True)
        .execute()
    ).data
    return {
        "play_count": len(rows),
        "last_played_at": rows[0]["played_at"] if rows else None,
    }


@router.get("/listen-counts")
def get_listen_counts(
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return JSONResponse({"counts": listen_count_map(db, user["user_id"])})


def listen_count_map(db: Client, user_id: str) -> dict[str, int]:
    """{album_id: plays} from the user's play history.

    Counted in the database (#536): downloading the rows and counting them
    here stopped at PostgREST's 1,000-row cap, and sent every play each open.
    """
    counts = db.rpc("album_listen_counts", {"p_user_id": user_id}).execute().data
    return counts if isinstance(counts, dict) else {}


@router.get("/artist-images")
def get_artist_images(
    sp: spotipy.Spotify = Depends(get_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Return artist name -> image_url map for all artists in user's library.

    Uses a write-through cache in library_cache.artist_images. Only artists
    missing from the cache are resolved from Spotify (batch GET /artists) and
    persisted; failed lookups are not cached, so they are retried next request.
    """
    from routers.digest import _resolve_artist_images

    cache_row = (
        _get_supabase_cache(
            db, user_id=user["user_id"], columns="albums, artist_images"
        )
        or {}
    )
    cached_images = cache_row.get("artist_images") or {}

    artist_id_map = {}
    for album in cache_row.get("albums") or []:
        for artist in album.get("artists", []):
            if isinstance(artist, dict) and artist.get("id"):
                artist_id_map[artist["name"]] = artist["id"]

    missing = [
        (name, artist_id)
        for name, artist_id in artist_id_map.items()
        if name not in cached_images
    ]
    if not missing:
        return JSONResponse({"artist_images": cached_images})

    resolved = _resolve_artist_images(missing, sp)
    if not resolved:
        return JSONResponse({"artist_images": cached_images})

    images = {**cached_images, **resolved}
    db.table("library_cache").update(
        {"artist_images": images}, returning=album_cache.MINIMAL
    ).eq("id", user["user_id"]).execute()

    return JSONResponse({"artist_images": images})


@router.get("/artist-genres")
def get_artist_genres(
    sp: spotipy.Spotify = Depends(get_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Return artist name -> Spotify genres for every artist in the library.

    Write-through cache in library_cache.artist_genres, like artist images:
    only artists missing from the cache are looked up (batch GET /artists).
    An artist Spotify has no genres for is cached as []; failed lookups are
    left out so they are retried on the next request.
    """
    from routers.digest import _resolve_artist_genres

    row = (
        _get_supabase_cache(
            db, user_id=user["user_id"], columns="albums, artist_genres"
        )
        or {}
    )
    cached = row.get("artist_genres") or {}

    artist_id_map = {}
    for album in row.get("albums") or []:
        for artist in album.get("artists", []):
            if isinstance(artist, dict) and artist.get("id"):
                artist_id_map[artist["name"]] = artist["id"]

    missing = [(n, i) for n, i in artist_id_map.items() if n not in cached]
    if not missing:
        return JSONResponse({"artist_genres": cached})

    resolved = _resolve_artist_genres(missing, sp)
    if not resolved:
        return JSONResponse({"artist_genres": cached})

    genres = {**cached, **resolved}
    db.table("library_cache").update(
        {"artist_genres": genres}, returning=album_cache.MINIMAL
    ).eq("id", user["user_id"]).execute()
    return JSONResponse({"artist_genres": genres})


# Seconds of MusicBrainz lookups per /library/label-logos call (1 label/s).
# The route is also rate limited, so a loop can't hammer Wikidata, Wikipedia
# and fanart.tv under Bummer's user agent (#318).
LABEL_LOOKUP_BUDGET = 20.0
# Days before a label with no logo found is looked up again.
MISS_RETRY_DAYS = 30
# Bumped when the lookup changes, so misses from the old one are retried
# (2: Wikidata name search instead of MusicBrainz, #294; 3: Wikipedia lead
# images and co-label parts).
LABEL_LOOKUP_VERSION = 3


class LabelRef(BaseModel):
    key: str = Field(..., min_length=1, max_length=300)
    name: str = Field(..., min_length=1, max_length=300)


class LabelLogosRequest(BaseModel):
    labels: list[LabelRef] = Field(..., max_length=5000)


@router.post("/label-logos")
@limiter.limit("20/minute")
def get_label_logos(
    request: Request,
    body: LabelLogosRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Return label key -> logo ({url, dark}) or None, for the given labels (#277).

    The client sends its label groups ({key, name}), most albums first.
    Write-through cache in library_cache.label_logos. A logo is kept for good;
    a miss is stored as {url: None, checked: date, fanart: bool} and looked up
    again after MISS_RETRY_DAYS, or at once if it was checked without the
    fanart.tv key and the key is set now. Labels to look up go to MusicBrainz
    + Wikidata (and fanart.tv when FANART_TV_API_KEY is set) for up to
    LABEL_LOOKUP_BUDGET seconds; `pending` counts the ones still to do, so the
    client asks again.
    """
    fanart_key = os.environ.get("FANART_TV_API_KEY") or None
    today = date.today()
    row = _get_supabase_cache(db, user_id=user["user_id"], columns="label_logos") or {}
    cached = row.get("label_logos") or {}
    missing, seen = [], set()
    for ref in body.labels:
        if ref.key in seen:
            continue
        seen.add(ref.key)
        if not _label_logo_fresh(cached.get(ref.key), today, bool(fanart_key)):
            missing.append({"key": ref.key, "name": ref.name})

    logos = cached
    pending = 0
    if missing:
        with requests.Session() as http:
            resolved, pending = label_logos.resolve_label_logos(
                missing, http, fanart_key=fanart_key, budget=LABEL_LOOKUP_BUDGET
            )
        if resolved:
            miss = {
                "url": None,
                "checked": today.isoformat(),
                "fanart": bool(fanart_key),
                "v": LABEL_LOOKUP_VERSION,
            }
            logos = {**cached, **{k: v or miss for k, v in resolved.items()}}
            db.table("library_cache").update(
                {"label_logos": logos}, returning=album_cache.MINIMAL
            ).eq("id", user["user_id"]).execute()
    return JSONResponse(
        {
            "label_logos": {k: _logo_answer(v) for k, v in logos.items() if k in seen},
            "pending": pending,
        }
    )


def cached_label_logo_answers(cached: dict) -> tuple[dict, list[str]]:
    """(label key -> logo or None, keys due a new lookup) for every cached label."""
    has_fanart_key = bool(os.environ.get("FANART_TV_API_KEY"))
    today = date.today()
    answers = {k: _logo_answer(v) for k, v in cached.items()}
    stale = [
        k for k, v in cached.items() if not _label_logo_fresh(v, today, has_fanart_key)
    ]
    return answers, stale


def _logo_answer(entry) -> dict | None:
    """A cached entry as the client gets it: {url, dark} or None for no logo."""
    if not isinstance(entry, dict) or not entry.get("url"):
        return None
    return {**entry, "url": label_logos.direct_logo_url(entry["url"])}


def _label_logo_fresh(entry, today: date, has_fanart_key: bool) -> bool:
    """True when a cached label_logos entry needs no new lookup."""
    if not isinstance(entry, dict):
        return False
    if entry.get("url"):
        return True
    try:
        checked = date.fromisoformat(entry.get("checked") or "")
    except (TypeError, ValueError):
        return False
    if entry.get("v") != LABEL_LOOKUP_VERSION:
        return False  # found by an older lookup: try the current one
    if has_fanart_key and not entry.get("fanart"):
        return False
    return (today - checked).days < MISS_RETRY_DAYS


def get_album_cache(db: Client = None, user_id: str | None = None):
    """Return cached album list from Supabase, or empty list if absent.

    Used by digest.py to read the user's library snapshot without re-fetching
    from Spotify. Previously consulted an in-memory cache; now Supabase-only.
    Includes the albums saved from the catalogue (user_albums).
    """
    if db is None:
        return []
    row = _get_supabase_cache(db, user_id=user_id, columns="albums")
    albums = (row or {}).get("albums") or []
    # Albums saved from the catalogue are part of the library too (#397).
    from routers.saved_albums import saved_album_list

    ids = {a.get("service_id") for a in albums}
    return albums + [
        a for a in saved_album_list(db, user_id) if a["service_id"] not in ids
    ]
