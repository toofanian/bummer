"""Albums saved in Bummer from the catalogue (#397 spec sections 3-4).

The browser finds albums on MusicBrainz and sends the album snapshot here
(Bummer's album shape, keyed ``mb:<release-group MBID>``). The snapshot is
the user's own data, so it is checked for shape and size but not fetched
again: our backend never calls MusicBrainz (its per-IP limit refuses
Vercel's shared IPs).

Saving and removing log a library_changes row, like a library sync does, so
Digest's Changes tab works without a streaming service.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from auth_middleware import get_authed_db, get_current_user
from db import Client
from validation import MB_ALBUM_KEY_PATTERN, ServiceIdPath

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
):
    user_id = user["user_id"]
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
    db.table("user_albums").upsert(
        {"user_id": user_id, "album_key": key, "album": album, "saved_at": saved_at},
        on_conflict="user_id,album_key",
    ).execute()
    if not existing:
        _log_change(db, user_id, [key], [])
    return {"album": album}


@router.delete("/albums/{album_key}")
def remove_saved_album(
    album_key: ServiceIdPath,
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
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
