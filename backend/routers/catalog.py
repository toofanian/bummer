"""Browse Spotify beyond the library (#365): an artist's discography, a
label's albums, search, album details, and saving an album to the library.

Our Spotify tier caps search and artist albums at 10 items a page, so lists
are paged and capped. Nothing here recommends: it answers what was asked.
"""

from datetime import datetime, timezone
from typing import Annotated

import spotipy
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse
from slowapi import Limiter

from auth_middleware import get_authed_db, get_current_user, rate_limit_key
from db import Client
from routers.library import _get_supabase_cache, _normalize_album
from spotify_client import get_user_spotify
from validation import ServiceIdPath

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(prefix="/catalog", tags=["catalog"])

PAGE = 10  # Spotify's max for search and artist albums on our tier
MAX_DISCOGRAPHY = 100
MAX_LABEL_ALBUMS = 50
DISCOGRAPHY_GROUPS = "album,single,compilation"

SearchText = Annotated[str, Query(min_length=1, max_length=200)]


def _album(item: dict, added_at: str | None = None) -> dict:
    return _normalize_album({"album": item, "added_at": added_at})


def _largest_image(images: list | None) -> str | None:
    best = max(images or [], key=lambda i: i.get("height") or 0, default=None)
    return best["url"] if best else None


def _artist(item: dict) -> dict:
    return {
        "id": item["id"],
        "name": item["name"],
        "image_url": _largest_image(item.get("images")),
    }


def _unique_albums(items: list) -> list[dict]:
    seen = set()
    out = []
    for item in items:
        if not item or item["id"] in seen:
            continue
        seen.add(item["id"])
        out.append(_album(item))
    return out


@router.get("/artists/{artist_id}")
@limiter.limit("60/minute")
def get_artist(
    request: Request,
    artist_id: ServiceIdPath,
    sp: spotipy.Spotify = Depends(get_user_spotify),
):
    """The artist and their albums, singles and compilations on Spotify."""
    artist = sp.artist(artist_id)
    items = []
    while len(items) < MAX_DISCOGRAPHY:
        result = sp.artist_albums(
            artist_id,
            include_groups=DISCOGRAPHY_GROUPS,
            limit=PAGE,
            offset=len(items),
        )
        items.extend(result.get("items") or [])
        if not result.get("next") or not result.get("items"):
            break
    return {"artist": _artist(artist), "albums": _unique_albums(items)}


@router.get("/search")
@limiter.limit("60/minute")
def search(
    request: Request,
    q: SearchText,
    sp: spotipy.Spotify = Depends(get_user_spotify),
):
    """Artists and albums matching the text, as Spotify ranks them."""
    query = q.strip()
    if not query:
        return JSONResponse(
            status_code=422, content={"detail": "Search text is required."}
        )
    result = sp.search(q=query, type="artist,album", limit=PAGE)
    artists = [a for a in (result.get("artists") or {}).get("items") or [] if a]
    albums = (result.get("albums") or {}).get("items") or []
    return {
        "artists": [_artist(a) for a in artists],
        "albums": _unique_albums(albums),
    }


@router.get("/labels/albums")
@limiter.limit("60/minute")
def label_albums(
    request: Request,
    name: SearchText,
    sp: spotipy.Spotify = Depends(get_user_spotify),
):
    """Albums Spotify finds for the label. Spotify no longer documents the
    label: search filter, so a rejected query answers an empty list."""
    clean = name.replace('"', "").strip()
    items = []
    try:
        while len(items) < MAX_LABEL_ALBUMS:
            result = sp.search(
                q=f'label:"{clean}"', type="album", limit=PAGE, offset=len(items)
            )
            albums = result.get("albums") or {}
            items.extend(albums.get("items") or [])
            if not albums.get("next") or not albums.get("items"):
                break
    except spotipy.SpotifyException as exc:
        if exc.http_status != 400:
            raise
    return {"albums": _unique_albums(items)}


@router.get("/albums/{album_id}")
@limiter.limit("120/minute")
def get_album(
    request: Request,
    album_id: ServiceIdPath,
    sp: spotipy.Spotify = Depends(get_user_spotify),
):
    """Full details (label, copyright) of any album."""
    return {"album": _album(sp.album(album_id))}


@router.post("/albums/{album_id}/save")
@limiter.limit("30/minute")
def save_album(
    request: Request,
    album_id: ServiceIdPath,
    sp: spotipy.Spotify = Depends(get_user_spotify),
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Save the album to the user's Spotify library and to Bummer's cached
    copy of it, so it shows without a sync."""
    try:
        sp._put("me/library", uris=f"spotify:album:{album_id}")
    except spotipy.SpotifyException as exc:
        if exc.http_status == 403:
            # Tokens from before #365 lack user-library-modify.
            return JSONResponse(
                status_code=403,
                content={
                    "detail": "Reconnect Spotify to add albums to your library.",
                    "code": "spotify_scope_missing",
                },
            )
        raise
    added_at = datetime.now(timezone.utc).isoformat()
    album = _album(sp.album(album_id), added_at=added_at)

    row = _get_supabase_cache(db, user_id=user["user_id"], columns="albums")
    albums = (row or {}).get("albums") or []
    if row is not None and not any(a.get("service_id") == album_id for a in albums):
        updated = [album, *albums]
        db.table("library_cache").update({"albums": updated, "total": len(updated)}).eq(
            "id", user["user_id"]
        ).execute()
    return {"album": album}
