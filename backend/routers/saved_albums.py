"""Albums saved in Bummer from the catalogue (#397 spec sections 3-4).

The browser finds albums on MusicBrainz and sends the album snapshot here
(Bummer's album shape, keyed ``mb:<release-group MBID>``). The snapshot is
the user's own data, so it is checked for shape and size but not fetched
again: our backend never calls MusicBrainz (its per-IP limit refuses
Vercel's shared IPs).

Saving and removing log a library_changes row, like a library sync does, so
Digest's Changes tab works without a streaming service.

With Spotify connected, Bummer and Spotify stay in step both ways: an album
Spotify has is saved in Spotify too and becomes the Spotify album in Bummer
(one copy, one set of tags); only an album Spotify lacks is kept here as a
catalogue album. Removing an album removes it from Spotify. An album saved in
Spotify later joins its catalogue copy on the next library sync
(join_saved_albums). Removing never touches tags, so a removed album that
comes back gets them back.
"""

import logging
from datetime import UTC, datetime
from typing import Annotated, Literal

import spotipy
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from auth_middleware import get_authed_db, get_current_user
from db import Client, get_service_db
from spotify_client import (
    NoServiceConnected,
    SpotifyReauthRequired,
    forget_spotify_token,
    get_spotify_for_user,
)
from spotify_match import find_spotify_album, title_key
from validation import MB_ALBUM_KEY_PATTERN, ServiceIdPath

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/library", tags=["library"])

COVER_PREFIX = "https://coverartarchive.org/release-group/"

ShortText = Annotated[str, StringConstraints(max_length=300)]
MbAlbumKey = Annotated[str, StringConstraints(pattern=MB_ALBUM_KEY_PATTERN)]


class SavedArtist(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: Annotated[str, StringConstraints(max_length=64)] | None = None
    name: ShortText


class SavedAlbum(BaseModel):
    """The browser's MusicBrainz snapshot (frontend/src/lib/musicbrainz.js)."""

    model_config = ConfigDict(extra="ignore")
    service_id: MbAlbumKey
    name: ShortText
    artists: Annotated[list[SavedArtist], Field(max_length=50)] = []
    release_date: Annotated[str, StringConstraints(max_length=10)] = ""
    release_date_precision: Annotated[str, StringConstraints(max_length=8)] | None = (
        None
    )
    total_tracks: Annotated[int, Field(ge=0, le=1000)] | None = None
    image_url: (
        Annotated[
            str,
            StringConstraints(
                max_length=200,
                pattern=r"^https://coverartarchive\.org/release-group/[0-9a-f-]{36}/front-\d{2,4}$",
            ),
        ]
        | None
    ) = None
    album_type: Annotated[str, StringConstraints(max_length=20)] | None = None
    label: ShortText | None = None
    genres: Annotated[
        list[Annotated[str, StringConstraints(max_length=60)]], Field(max_length=10)
    ] = []


class SaveRequest(BaseModel):
    album: SavedAlbum
    # The Spotify album MusicBrainz links this album to, and its barcode:
    # hints for finding it in Spotify.
    spotify_id: (
        Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9]{22}$")] | None
    ) = None
    barcode: Annotated[str, StringConstraints(pattern=r"^\d{6,20}$")] | None = None


def optional_user_spotify(
    request: Request, user: dict = Depends(get_current_user)
) -> spotipy.Spotify | None:
    """The user's Spotify client, or None when no streaming service is connected."""
    db = get_service_db()
    row = (
        db.table("music_tokens")
        .select("user_id")
        .eq("user_id", user["user_id"])
        .execute()
        .data
    )
    if not row:
        return None
    request.state.spotify_user_id = user["user_id"]
    return get_spotify_for_user(user["user_id"], db)


def _fresh_spotify(user_id: str) -> spotipy.Spotify:
    forget_spotify_token(user_id)
    return get_spotify_for_user(user_id, get_service_db())


def _write_spotify_library(
    sp: spotipy.Spotify, user_id: str, method: str, album_id: str
) -> None:
    """Save (PUT) or remove (DELETE) one album in the user's Spotify library.

    A token from before the user granted user-library-modify is refused with
    403: try once with the stored token (they may have just reconnected), then
    ask them to reconnect.
    """
    uri = f"spotify:album:{album_id}"
    for attempt in range(2):
        client = sp if attempt == 0 else _fresh_spotify(user_id)
        call = client._put if method == "PUT" else client._delete
        try:
            call("me/library", uris=uri)
            return
        except spotipy.exceptions.SpotifyException as exc:
            if exc.http_status != 403:
                raise
    logger.info("Library changes need a new Spotify permission: user=%s", user_id)
    raise SpotifyReauthRequired(
        "Spotify needs a new permission to change your library. Reconnect."
    )


def _migrate_to(db: Client, user_id: str, old_key: str, new_id: str) -> None:
    """Move a catalogue album's tags and rotation to its Spotify album."""
    from dedup import _migrate_metadata

    _migrate_metadata(db, user_id, old_key, new_id)
    db.table("user_albums").delete().eq("user_id", user_id).eq(
        "album_key", old_key
    ).execute()


def join_saved_albums(db: Client, user_id: str, albums: list[dict]) -> dict[str, str]:
    """Join catalogue albums that are now in the synced library (#397).

    A catalogue album whose title and first artist match a synced album is
    the same album saved in Spotify: its tags and rotation move to the
    Spotify album and the catalogue copy goes. Returns {catalogue key:
    Spotify id} for each one joined.
    """
    rows = (
        db.table("user_albums")
        .select("album_key, album")
        .eq("user_id", user_id)
        .execute()
        .data
    )
    if not rows:
        return {}
    by_title = {}
    for album in albums:
        by_title.setdefault(title_key(album), album["service_id"])
    joined = {}
    for row in rows:
        album = row.get("album") if isinstance(row.get("album"), dict) else {}
        spotify_id = by_title.get(title_key(album))
        if spotify_id:
            _migrate_to(db, user_id, row["album_key"], spotify_id)
            joined[row["album_key"]] = spotify_id
    return joined


def saved_album_list(db: Client, user_id: str) -> list[dict]:
    """The user's saved albums, newest first, in the library's album shape."""
    rows = (
        db.table("user_albums")
        .select("album, saved_at")
        .eq("user_id", user_id)
        .order("saved_at", desc=True)
        .execute()
        .data
    )
    return [
        {**r["album"], "added_at": r["album"].get("added_at") or r.get("saved_at")}
        for r in rows
        if isinstance(r.get("album"), dict)
    ]


def _log_change(db: Client, user_id: str, added: list[str], removed: list[str]) -> None:
    db.table("library_changes").insert(
        {"user_id": user_id, "added_ids": added, "removed_ids": removed}
    ).execute()


@router.post("/albums")
def save_album(
    body: SaveRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
    sp: spotipy.Spotify | None = Depends(optional_user_spotify),
):
    user_id = user["user_id"]
    if sp is not None:
        found = find_spotify_album(
            sp,
            body.album.model_dump(),
            spotify_id=body.spotify_id,
            barcode=body.barcode,
        )
        if found:
            return _save_in_spotify(db, sp, user_id, body.album.service_id, found)
    key = body.album.service_id
    existing = (
        db.table("user_albums")
        .select("album_key, saved_at")
        .eq("user_id", user_id)
        .eq("album_key", key)
        .execute()
        .data
    )
    saved_at = existing[0]["saved_at"] if existing else datetime.now(UTC).isoformat()
    album = {**body.album.model_dump(), "added_at": saved_at, "source": "musicbrainz"}
    # Kept for finding it in Spotify if one is connected later.
    if body.spotify_id:
        album["spotify_id"] = body.spotify_id
    if body.barcode:
        album["barcode"] = body.barcode
    row = {"user_id": user_id, "album_key": key, "album": album, "saved_at": saved_at}
    if existing:
        db.table("user_albums").upsert(row, on_conflict="user_id,album_key").execute()
        return {"album": album, "source": "musicbrainz"}
    # Two devices saving it at once: only the one whose row went in logs the
    # change (#517); the other leaves the row as the first one wrote it.
    inserted = (
        db.table("user_albums")
        .upsert(row, on_conflict="user_id,album_key", ignore_duplicates=True)
        .execute()
        .data
    )
    if inserted:
        _log_change(db, user_id, [key], [])
    return {"album": album, "source": "musicbrainz"}


def _save_in_spotify(
    db: Client, sp: spotipy.Spotify, user_id: str, key: str, found: dict
) -> dict:
    """Save the album in Spotify and add it to the synced library, as one copy."""
    from routers.library import add_to_library_cache, normalize_spotify_album

    _write_spotify_library(sp, user_id, "PUT", found["id"])
    album = normalize_spotify_album(found, datetime.now(UTC).isoformat())
    stored, added = add_to_library_cache(db, user_id, album)
    # A catalogue copy of it (saved before) joins it, tags and all.
    if (
        db.table("user_albums")
        .select("album_key")
        .eq("user_id", user_id)
        .eq("album_key", key)
        .execute()
        .data
    ):
        _migrate_to(db, user_id, key, stored["service_id"])
    if added:
        _log_change(db, user_id, [stored["service_id"]], [])
    return {"album": stored, "source": "spotify"}


# --- "More on Spotify" in Library search -----------------------------------

SPOTIFY_PAGE = 10  # Spotify's search limit for our tier


def _need_spotify(sp: spotipy.Spotify | None) -> spotipy.Spotify:
    if sp is None:
        raise HTTPException(status_code=409, detail={"code": "no_service"})
    return sp


def _largest_image(images: list | None) -> str | None:
    best = max(images or [], key=lambda i: i.get("height") or 0, default=None)
    return best["url"] if best else None


@router.get("/spotify-search")
def spotify_search(
    q: Annotated[str, Query(max_length=200)],
    type: Literal["album", "artist"],
    sp: spotipy.Spotify | None = Depends(optional_user_spotify),
):
    """Albums or artists from Spotify's catalogue, as Spotify ranks them.

    Spotify has no label search, so labels aren't offered here.
    """
    from routers.library import normalize_spotify_album

    text = q.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Search text is required.")
    sp = _need_spotify(sp)
    result = sp.search(q=text, type=type, limit=SPOTIFY_PAGE)
    if type == "artist":
        items = [a for a in (result.get("artists") or {}).get("items") or [] if a]
        return {
            "artists": [
                {
                    "id": a["id"],
                    "name": a["name"],
                    "image_url": _largest_image(a.get("images")),
                }
                for a in items
            ]
        }
    seen, items = set(), []
    for item in (result.get("albums") or {}).get("items") or []:
        if not item or item["id"] in seen:
            continue
        seen.add(item["id"])
        items.append(item)
    # Search answers albums without their label: one batch call for the
    # full albums fills it in. Without it, the albums still show.
    try:
        full = sp.albums([i["id"] for i in items]).get("albums") or [] if items else []
        by_id = {a["id"]: a for a in full if a}
        items = [by_id.get(i["id"], i) for i in items]
    except Exception:
        logger.warning("Spotify batch albums failed for search", exc_info=True)
    return {"albums": [normalize_spotify_album(i, None) for i in items]}


@router.post("/spotify-albums/{album_id}")
def save_spotify_album(
    album_id: ServiceIdPath,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
    sp: spotipy.Spotify | None = Depends(optional_user_spotify),
):
    """Save an album found on Spotify: in Spotify and in the library, one copy."""
    sp = _need_spotify(sp)
    return _save_in_spotify(db, sp, user["user_id"], album_id, sp.album(album_id))


# Saved albums looked up per /library/albums/to-spotify call; the client
# calls again with `after` until `next` is null.
TO_SPOTIFY_BATCH = 20


class ToSpotifyRequest(BaseModel):
    after: Annotated[str, StringConstraints(max_length=40)] | None = None


@router.post("/albums/to-spotify")
def add_saved_albums_to_spotify(
    body: ToSpotifyRequest,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
    sp: spotipy.Spotify | None = Depends(optional_user_spotify),
):
    """After connecting Spotify, add the albums saved without it (#397).

    The person said yes when asked, once, right after connecting. Each album
    Spotify has is saved there and becomes the Spotify album in the library,
    tags and all; the rest stay in Bummer. Oldest first, in batches.
    """
    if sp is None:
        raise NoServiceConnected()
    user_id = user["user_id"]
    rows = (
        db.table("user_albums")
        .select("album_key, album, saved_at")
        .eq("user_id", user_id)
        .order("saved_at")
        .execute()
        .data
    )
    # The starter album (#397) wasn't the person's pick: it stays here.
    rows = [
        r
        for r in rows
        if (body.after is None or (r.get("saved_at") or "") > body.after)
        and not (isinstance(r.get("album"), dict) and r["album"].get("starter"))
    ]
    batch = rows[:TO_SPOTIFY_BATCH]
    from routers.library import (
        _get_supabase_cache,
        add_to_library_cache,
        normalize_spotify_album,
    )

    cache = _get_supabase_cache(db, user_id=user_id, columns="albums") or {}
    in_library = {a.get("service_id") for a in cache.get("albums") or []}
    added, kept = [], 0
    for row in batch:
        album = row.get("album") if isinstance(row.get("album"), dict) else {}
        found = find_spotify_album(
            sp, album, spotify_id=album.get("spotify_id"), barcode=album.get("barcode")
        )
        if not found:
            kept += 1
            continue
        # Already saved in Spotify (another title for it): just join it.
        if found["id"] not in in_library:
            _write_spotify_library(sp, user_id, "PUT", found["id"])
        stored, _ = add_to_library_cache(
            db, user_id, normalize_spotify_album(found, album.get("added_at"))
        )
        _migrate_to(db, user_id, row["album_key"], stored["service_id"])
        added.append({"key": row["album_key"], "album": stored})
    more = len(rows) > len(batch)
    return {
        "added": added,
        "kept": kept,
        "next": batch[-1].get("saved_at") if more and batch else None,
    }


@router.delete("/albums/{album_key}")
def remove_saved_album(
    album_key: ServiceIdPath,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
    sp: spotipy.Spotify | None = Depends(optional_user_spotify),
):
    user_id = user["user_id"]
    if not album_key.startswith("mb:"):
        return _remove_synced(db, sp, user_id, album_key)
    removed = (
        db.table("user_albums")
        .delete()
        .eq("user_id", user_id)
        .eq("album_key", album_key)
        .execute()
        .data
    )
    if removed:
        _log_change(db, user_id, [], [album_key])
    return {"removed": bool(removed)}


def _remove_synced(
    db: Client, sp: spotipy.Spotify | None, user_id: str, album_id: str
) -> dict:
    """Remove a Spotify album from Spotify and the synced library; tags stay."""
    from routers.library import remove_from_library_cache

    if sp is not None:
        _write_spotify_library(sp, user_id, "DELETE", album_id)
    removed = remove_from_library_cache(db, user_id, album_id)
    if removed:
        _log_change(db, user_id, [], [album_id])
    return {"removed": removed}
