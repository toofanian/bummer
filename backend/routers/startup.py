"""GET /startup: everything the app loads when it opens, in one request (#317).

It replaces seven first-load requests (/library/albums, /collections,
/collections/album-index, /collection-folders, /folders, /labels/aliases and
/library/listen-counts). One request means one function invocation and one
sign-in check instead of seven, and one cold start when the deployment is cold.
The queries run at the same time, and the library cache (the biggest row) is
read once instead of twice. It also carries the cached label logos, so the
Labels tab doesn't wait on POST /library/label-logos to show them, and the
albums saved from the catalogue and the connected streaming services
(#397).

Each part is answered the way its own route answers it. A part whose query
fails comes back as null, so one failing table never blanks the rest; the app
treats a null part the way it treated that request failing. The separate
routes stay for refreshes after edits.
"""

import logging

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

import album_cache
import usage
from auth_middleware import get_authed_db, get_current_user
from db import Client, get_service_db, run_concurrently
from routers.folders import folder_rows
from routers.library import library_and_label_logos, listen_count_map
from routers.metadata import (
    add_index_covers,
    album_index_ids,
    collection_folder_map,
    collections_with_counts,
    label_alias_map,
)
from routers.saved_albums import saved_album_list
from starter_album import seed_starter_album

logger = logging.getLogger(__name__)

router = APIRouter(tags=["startup"])


def connected_services(user_id: str) -> list[str]:
    """The streaming services this user has connected (#397); [] for none.

    music_tokens is closed to signed-in users (only the backend's service key
    reads it, #238), so this reads with the service key, filtered to the
    user (#519).
    """
    rows = (
        get_service_db()
        .table("music_tokens")
        .select("service_type")
        .eq("user_id", user_id)
        .execute()
        .data
    )
    return sorted({r.get("service_type") or "spotify" for r in rows or []})


def _part(name: str, load):
    """Run one query; on failure log it and answer None."""

    def run():
        try:
            return load()
        except Exception:  # noqa: BLE001 - one part must not fail the rest
            logger.exception("GET /startup: %s failed", name)
            return None

    return run


@router.get("/startup")
def startup(
    db: Client = Depends(get_authed_db),
    user: dict = Depends(get_current_user),
    # The last_synced of the library copy the app has: when it's still
    # current the album list is left out (#532).
    library_since: str | None = Query(None, max_length=64),
):
    user_id = user["user_id"]
    (
        cache,
        collections,
        album_index,
        collection_folders,
        folders,
        label_aliases,
        listen_counts,
        saved_albums,
        services,
    ) = run_concurrently(
        _part("library", lambda: library_and_label_logos(db, user_id, library_since)),
        _part("collections", lambda: collections_with_counts(db)),
        _part("album_index", lambda: album_index_ids(db, user_id)),
        _part("collection_folders", lambda: collection_folder_map(db, user_id)),
        _part("folders", lambda: folder_rows(db, user_id)),
        _part("label_aliases", lambda: label_alias_map(db, user_id)),
        _part("listen_counts", lambda: listen_count_map(db, user_id)),
        _part("saved_albums", lambda: saved_album_list(db, user_id)),
        _part("services", lambda: connected_services(user_id)),
    )
    library, label_logos, label_logos_stale = (
        cache if cache is not None else (None, None, None)
    )
    # A brand-new account (nothing saved, no streaming library) starts with
    # one album (#397).
    if (
        saved_albums == []
        and library is not None
        and library.get("last_synced") is None
    ):
        try:
            starter = seed_starter_album(db, user_id)
            if starter:
                saved_albums = [starter]
        except Exception:  # noqa: BLE001 - never fail opening the app over it
            logger.exception("GET /startup: starter album failed")
    if album_index is not None:
        albums = (library or {}).get("albums")
        if albums is None and library_since:
            # Unchanged library: covers from this instance's copy, if any.
            albums = album_cache.get(user_id, library_since)
        add_index_covers(album_index, albums or [])
    # JSONResponse skips jsonable_encoder: it is PostgREST JSON already (#234).
    return JSONResponse(
        {
            "library": library,
            "collections": collections,
            "album_index": album_index,
            "collection_folders": collection_folders,
            "folders": folders,
            "label_aliases": label_aliases,
            "listen_counts": listen_counts,
            "label_logos": label_logos,
            "saved_albums": saved_albums,
            "label_logos_stale": label_logos_stale,
            "services": services,
            # Send health stats? (#508)
            "usage": usage.flags(),
        }
    )
