"""The user's library as the MCP tools see it.

One read per tool call: albums, tags (``collections`` table), folders
(``tags`` table), tag-in-folder links (``collection_tags``), rotation
(``album_metadata``) and, only when Spotify content may be shared, plays.

Every query filters by the caller's user_id on top of RLS (the client acts as
the user, so RLS applies too).

What reaches the AI is decided here. Albums from Spotify (the synced
``library_cache``) and plays (from Spotify's recently played list) are Spotify
Content and stay out unless ``MCP_SPOTIFY_CONTENT=allow``. Albums saved from
the MusicBrainz catalogue (``user_albums``, #397) and everything the user made
(tags, folders, rotation) are always available.
"""

from dataclasses import dataclass, field

from db import is_missing_table
from mcp_server.config import spotify_content_allowed

PAGE = 1000

# Rotation is stored as core/high/low/situational; the app shows situational
# as "Niche" (#363), so the AI uses the app's word.
ROTATION_TO_APP = {"core": "core", "high": "high", "low": "low", "situational": "niche"}
ROTATION_FROM_APP = {v: k for k, v in ROTATION_TO_APP.items()}


@dataclass
class Library:
    user_id: str
    albums: dict[str, dict] = field(default_factory=dict)
    hidden_album_count: int = 0
    spotify_shared: bool = False
    tags: dict[str, dict] = field(default_factory=dict)
    folders: dict[str, dict] = field(default_factory=dict)
    rotation: dict[str, str] = field(default_factory=dict)
    plays: dict[str, dict] = field(default_factory=dict)

    # --- lookups ---
    def tags_of(self, album_id: str) -> list[dict]:
        return [t for t in self.tags.values() if album_id in t["album_set"]]

    def folder_path(self, folder_id: str) -> str:
        names, seen = [], set()
        node = self.folders.get(folder_id)
        while node and node["id"] not in seen:
            seen.add(node["id"])
            names.append(node["name"])
            node = self.folders.get(node["parent_id"]) if node["parent_id"] else None
        return " / ".join(reversed(names))

    def descendants(self, folder_id: str) -> set[str]:
        out, stack = set(), [folder_id]
        while stack:
            current = stack.pop()
            for f in self.folders.values():
                if f["parent_id"] == current and f["id"] not in out:
                    out.add(f["id"])
                    stack.append(f["id"])
        return out


def _paged(query_factory) -> list[dict]:
    rows, start = [], 0
    while True:
        page = query_factory().range(start, start + PAGE - 1).execute().data
        rows.extend(page)
        if len(page) < PAGE:
            return rows
        start += PAGE


def _year(release_date) -> int | None:
    try:
        return int(str(release_date)[:4])
    except (TypeError, ValueError):
        return None


def _artist_names(artists) -> list[str]:
    return [a.get("name") if isinstance(a, dict) else a for a in (artists or []) if a]


def compact_album(raw: dict, source: str) -> dict:
    return {
        "id": raw["service_id"],
        "name": raw.get("name"),
        "artists": _artist_names(raw.get("artists")),
        "year": _year(raw.get("release_date")),
        "release_date": raw.get("release_date") or None,
        "label": raw.get("label") or None,
        "type": raw.get("album_type") or None,
        "tracks": raw.get("total_tracks"),
        "genres": list(raw.get("genres") or []),
        "added_at": raw.get("added_at"),
        "source": source,
    }


def load_library(db, user_id: str, with_plays: bool = False) -> Library:
    lib = Library(user_id=user_id, spotify_shared=spotify_content_allowed())

    # Albums saved from the catalogue (#397). The table arrives with that
    # work; until its migration is applied there are none.
    try:
        saved = _paged(
            lambda: (
                db.table("user_albums")
                .select("album_key, album")
                .eq("user_id", user_id)
                .order("album_key")
            )
        )
    except Exception as exc:  # noqa: BLE001
        if not is_missing_table(exc):
            raise
        saved = []
    for row in saved:
        album = row.get("album")
        if isinstance(album, dict) and album.get("service_id"):
            lib.albums[album["service_id"]] = compact_album(album, "musicbrainz")

    cache = (
        db.table("library_cache")
        .select("albums, total" if lib.spotify_shared else "total")
        .eq("id", user_id)
        .execute()
        .data
    )
    if cache:
        if lib.spotify_shared:
            for album in cache[0].get("albums") or []:
                if album.get("service_id") and album["service_id"] not in lib.albums:
                    lib.albums[album["service_id"]] = compact_album(album, "spotify")
        else:
            lib.hidden_album_count = int(cache[0].get("total") or 0)

    for row in (
        db.table("tags")
        .select("id, name, parent_tag_id, position")
        .eq("user_id", user_id)
        .order("position")
        .execute()
        .data
    ):
        lib.folders[row["id"]] = {
            "id": row["id"],
            "name": row["name"],
            "parent_id": row.get("parent_tag_id"),
            "position": row.get("position") or 0,
        }

    for row in (
        db.table("collections")
        .select("id, name, position, description")
        .eq("user_id", user_id)
        .order("position")
        .execute()
        .data
    ):
        lib.tags[row["id"]] = {
            "id": row["id"],
            "name": row["name"],
            "position": row.get("position") or 0,
            "description": row.get("description"),
            "albums": [],  # (album_id, position) in position order
            "album_set": set(),
            "folder_ids": [],
        }

    for row in _paged(
        lambda: (
            db.table("collection_albums")
            .select("collection_id, service_id, position")
            .eq("user_id", user_id)
            .order("collection_id")
            .order("position")
        )
    ):
        tag = lib.tags.get(row["collection_id"])
        if tag is not None:
            tag["albums"].append((row["service_id"], row.get("position")))
            tag["album_set"].add(row["service_id"])

    if lib.tags:
        for row in _paged(
            lambda: (
                db.table("collection_tags")
                .select("collection_id, tag_id")
                .in_("collection_id", list(lib.tags))
                .order("collection_id")
            )
        ):
            tag = lib.tags.get(row["collection_id"])
            if tag is not None and row["tag_id"] in lib.folders:
                tag["folder_ids"].append(row["tag_id"])

    for row in _paged(
        lambda: (
            db.table("album_metadata")
            .select("service_id, rotation")
            .eq("user_id", user_id)
            .order("service_id")
        )
    ):
        if row.get("rotation"):
            lib.rotation[row["service_id"]] = row["rotation"]

    if with_plays and lib.spotify_shared:
        for row in _paged(
            lambda: (
                db.table("play_history")
                .select("album_id, played_at")
                .eq("user_id", user_id)
                .order("played_at")
            )
        ):
            entry = lib.plays.setdefault(
                row["album_id"], {"count": 0, "last_played": None}
            )
            entry["count"] += 1
            if row.get("played_at") and (
                entry["last_played"] is None or row["played_at"] > entry["last_played"]
            ):
                entry["last_played"] = row["played_at"]
    return lib
