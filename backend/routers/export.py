"""Library export (#442): one JSON file a person or an AI can read without
outside docs. Everything about an album sits on the album; the tag list and
the folder tree are there once more on their own."""

import json
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from auth_middleware import get_authed_db, get_current_user
from routers.folders import folder_rows
from routers.metadata import album_index_ids, collection_folder_map
from routers.saved_albums import saved_album_list

router = APIRouter(tags=["export"])

FORMAT = "bummer-library-export"
VERSION = 2
_PAGE = 1000

ABOUT = (
    "A Bummer music library export. 'albums' holds every saved album with "
    "everything about it, including its tags. 'tags' lists each tag with its "
    "albums in order, and 'folders' is the folder tree that tags are filed "
    "in. Folder paths join folder names with ' / ', outermost first. Missing "
    "values are null. Dates are ISO 8601."
)

FIELDS = {
    "albums": {
        "title": "Album title",
        "artists": "Artist names, in credit order",
        "release_date": "Release date: YYYY, YYYY-MM or YYYY-MM-DD",
        "added_at": "When it was saved to the library (UTC)",
        "label": "Record label",
        "rotation": "Rotation level: core, high, low or situational (shown as Niche)",
        "tier": "Tier rating S, A, B, C or D (not yet shown in the app)",
        "tags": "Tags on this album; each lists the folder paths it is filed in",
        "source": "Where the album came from: spotify (your Spotify library) or musicbrainz (saved in Bummer from the album catalogue)",
        "spotify_id": "Spotify album ID; null for an album saved from the catalogue",
        "spotify_url": "Link to the album on Spotify; null when there is no Spotify ID",
        "musicbrainz_id": "MusicBrainz release group ID for an album saved from the catalogue; null otherwise",
    },
    "tags": {
        "name": "Tag name",
        "description": "Tag description",
        "created_at": "When the tag was made (UTC)",
        "folders": "Folder paths the tag is filed in",
        "album_spotify_ids": "Albums with this tag, in the tag's order: a Spotify ID, or mb:<MusicBrainz ID> for an album saved from the catalogue",
    },
    "folders": {
        "name": "Folder name",
        "path": "Full path, outermost first, joined with ' / '",
        "parent_path": "Path of the folder it sits in; null at the top",
        "position": "Order among its sibling folders, from 0",
    },
}


def _metadata_rows(db, user_id: str) -> list[dict]:
    rows, start = [], 0
    while True:
        page = (
            db.table("album_metadata")
            .select("service_id,tier,rotation")
            .eq("user_id", user_id)
            .order("service_id")
            .range(start, start + _PAGE - 1)
            .execute()
            .data
            or []
        )
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def _folder_paths(folders: list[dict]) -> dict[str, str]:
    by_id = {f["id"]: f for f in folders}
    paths: dict[str, str] = {}

    def path(fid, seen=()):
        if fid in paths:
            return paths[fid]
        f = by_id[fid]
        parent = f.get("parent_tag_id")
        # A missing or looping parent ends the path rather than failing.
        if parent in by_id and parent not in seen:
            p = f"{path(parent, (*seen, fid))} / {f['name']}"
        else:
            p = f["name"]
        paths[fid] = p
        return p

    for fid in by_id:
        path(fid)
    return paths


@router.get("/export")
def export_library(user=Depends(get_current_user), db=Depends(get_authed_db)):
    user_id = user["user_id"]
    cache_rows = (
        db.table("library_cache").select("albums").eq("id", user_id).execute().data
    )
    cached = (cache_rows[0]["albums"] if cache_rows else None) or []
    collections = (
        db.table("collections")
        .select("id,name,description,created_at")
        .eq("user_id", user_id)
        .execute()
        .data
        or []
    )
    album_ids = album_index_ids(db, user_id)
    folders = folder_rows(db, user_id)
    tag_folders = collection_folder_map(db, user_id)
    metadata = {m["service_id"]: m for m in _metadata_rows(db, user_id)}

    paths = _folder_paths(folders)
    tags = [
        {
            "name": c["name"],
            "description": c.get("description"),
            "created_at": c.get("created_at"),
            "folders": [paths[f] for f in tag_folders.get(c["id"], []) if f in paths],
            "album_spotify_ids": album_ids.get(c["id"], {}).get("album_ids", []),
        }
        for c in collections
    ]
    tags_by_album: dict[str, list[dict]] = {}
    for t in tags:
        for sid in t["album_spotify_ids"]:
            tags_by_album.setdefault(sid, []).append(
                {"name": t["name"], "folders": t["folders"]}
            )

    # Albums saved without a streaming service live apart from the synced
    # library (#520); one synced copy wins over a saved one of the same id.
    synced_ids = {a["service_id"] for a in cached}
    saved = [
        a
        for a in saved_album_list(db, user_id)
        if a.get("service_id") and a["service_id"] not in synced_ids
    ]

    albums = []
    for a in [*cached, *saved]:
        sid = a["service_id"]
        artists = a.get("artists") or []
        if isinstance(artists, list):
            artists = [x.get("name") if isinstance(x, dict) else x for x in artists]
        else:
            artists = [str(artists)]
        meta = metadata.get(sid, {})
        catalogue = sid.startswith("mb:")
        albums.append(
            {
                "title": a.get("name"),
                "artists": artists,
                "release_date": a.get("release_date") or None,
                "added_at": a.get("added_at") or None,
                "label": a.get("label") or None,
                "rotation": meta.get("rotation") or None,
                "tier": meta.get("tier") or None,
                "tags": tags_by_album.get(sid, []),
                "source": "musicbrainz" if catalogue else "spotify",
                "spotify_id": None if catalogue else sid,
                "spotify_url": None
                if catalogue
                else f"https://open.spotify.com/album/{sid}",
                "musicbrainz_id": sid[3:] if catalogue else None,
            }
        )

    by_id = {f["id"]: f for f in folders}
    folder_list = [
        {
            "name": f["name"],
            "path": paths[f["id"]],
            "parent_path": paths.get(f.get("parent_tag_id"))
            if f.get("parent_tag_id") in by_id
            else None,
            "position": f.get("position"),
        }
        for f in folders
    ]

    body = {
        "format": FORMAT,
        "version": VERSION,
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "about": ABOUT,
        "counts": {
            "albums": len(albums),
            "tags": len(tags),
            "folders": len(folder_list),
        },
        "fields": FIELDS,
        "albums": albums,
        "tags": tags,
        "folders": folder_list,
    }
    filename = f"bummer-library-{date.today().isoformat()}.json"
    return Response(
        json.dumps(body, indent=2, ensure_ascii=False),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
