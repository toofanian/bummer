"""MCP tools: what a connected AI can read and change.

Read: overview, album search, one album, the tag tree, the change log.
Change: create/rename tags and folders, file tags in folders, move folders,
tag/untag albums, set rotation, undo a change. Nothing deletes a tag, a
folder or an album, and there is no playback.

Every change goes through ``_commit``: the undo record is written before
the change, so every change can be undone (from the AI or from Settings).
"""

import logging
from dataclasses import dataclass
from datetime import datetime

from mcp_server import changes
from mcp_server.library import (
    ROTATION_FROM_APP,
    ROTATION_TO_APP,
    Library,
    load_library,
)

logger = logging.getLogger(__name__)

MAX_ALBUMS_PER_CALL = 500
MAX_RESULTS = 200
NAME_MAX = 100
TAG_NAME_MAX = 200

ROTATIONS = ["core", "high", "low", "niche"]


class ToolError(Exception):
    """A problem the AI can fix (bad id, empty name...). Sent back as a tool
    result with isError, so the model sees the message and can retry."""


@dataclass
class ToolContext:
    db: object
    user_id: str
    client_id: str | None = None
    client_name: str | None = None


# --- schemas ---

_ALBUM_IDS = {
    "type": "array",
    "items": {"type": "string", "minLength": 1, "maxLength": 64},
    "minItems": 1,
    "maxItems": MAX_ALBUMS_PER_CALL,
    "description": "Album ids from search_albums or get_album.",
}
_TAG = {"type": "string", "description": "Tag id, or the tag's exact name."}
_FOLDER = {"type": "string", "description": "Folder id, or the folder's exact name."}


def _tool(
    name,
    title,
    description,
    properties=None,
    required=(),
    read_only=False,
    idempotent=False,
):
    return {
        "name": name,
        "title": title,
        "description": description,
        "inputSchema": {
            "type": "object",
            "properties": properties or {},
            "required": list(required),
            "additionalProperties": False,
        },
        "annotations": {
            "title": title,
            "readOnlyHint": read_only,
            "destructiveHint": False,
            "idempotentHint": idempotent or read_only,
            "openWorldHint": False,
        },
    }


TOOLS = [
    _tool(
        "get_library_overview",
        "Library overview",
        "Counts of albums, tags, folders and rotation levels, plus the most used "
        "tags. Start here.",
        read_only=True,
    ),
    _tool(
        "search_albums",
        "Search albums",
        "Find albums in the user's library. All filters combine. Returns compact "
        "albums with their tags and rotation. Page with offset.",
        {
            "query": {
                "type": "string",
                "description": "Words to match in album, artist or label.",
            },
            "artist": {"type": "string", "description": "Artist name contains this."},
            "label": {"type": "string", "description": "Record label contains this."},
            "genre": {"type": "string", "description": "Genre contains this."},
            "year_from": {"type": "integer"},
            "year_to": {"type": "integer"},
            "tag": {
                **_TAG,
                "description": "Only albums with this tag (id or exact name).",
            },
            "untagged": {"type": "boolean", "description": "Only albums with no tags."},
            "rotation": {
                "type": "string",
                "enum": ROTATIONS + ["none"],
                "description": "Rotation level, or none for albums without one.",
            },
            "not_played_since": {
                "type": "string",
                "format": "date",
                "description": "Only albums not played since this date (YYYY-MM-DD). "
                "Needs play history, which may not be shared.",
            },
            "sort": {
                "type": "string",
                "enum": ["added", "name", "artist", "year", "plays"],
                "description": "added = newest first (default).",
            },
            "limit": {"type": "integer", "minimum": 1, "maximum": MAX_RESULTS},
            "offset": {"type": "integer", "minimum": 0},
        },
        read_only=True,
    ),
    _tool(
        "get_album",
        "Get album",
        "One album with its tags (ids and names), rotation and plays if shared.",
        {"album_id": {"type": "string"}},
        required=["album_id"],
        read_only=True,
    ),
    _tool(
        "list_tags",
        "List tags",
        "The tag tree: folders (nested) with the tags filed in them, then tags in "
        "no folder. Each tag has its id and album count.",
        read_only=True,
    ),
    _tool(
        "create_tag",
        "Create tag",
        "Make a new tag, optionally filed in a folder.",
        {
            "name": {"type": "string", "minLength": 1, "maxLength": TAG_NAME_MAX},
            "folder": _FOLDER,
        },
        required=["name"],
    ),
    _tool(
        "rename_tag",
        "Rename tag",
        "Give a tag a new name.",
        {
            "tag": _TAG,
            "name": {"type": "string", "minLength": 1, "maxLength": TAG_NAME_MAX},
        },
        required=["tag", "name"],
    ),
    _tool(
        "tag_albums",
        "Tag albums",
        f"Add a tag to albums (up to {MAX_ALBUMS_PER_CALL} per call). Albums that "
        "already have it are left alone.",
        {"tag": _TAG, "album_ids": _ALBUM_IDS},
        required=["tag", "album_ids"],
        idempotent=True,
    ),
    _tool(
        "untag_albums",
        "Untag albums",
        "Take a tag off albums.",
        {"tag": _TAG, "album_ids": _ALBUM_IDS},
        required=["tag", "album_ids"],
        idempotent=True,
    ),
    _tool(
        "set_rotation",
        "Set rotation",
        "Set how often albums are in rotation: core, high, low or niche. "
        "null clears it.",
        {
            "album_ids": _ALBUM_IDS,
            "rotation": {"type": ["string", "null"], "enum": ROTATIONS + [None]},
        },
        required=["album_ids", "rotation"],
        idempotent=True,
    ),
    _tool(
        "create_folder",
        "Create folder",
        "Make a folder for tags, optionally inside another folder.",
        {
            "name": {"type": "string", "minLength": 1, "maxLength": NAME_MAX},
            "parent": {
                **_FOLDER,
                "description": "Folder to put it in (id or exact name).",
            },
        },
        required=["name"],
    ),
    _tool(
        "rename_folder",
        "Rename folder",
        "Give a folder a new name.",
        {
            "folder": _FOLDER,
            "name": {"type": "string", "minLength": 1, "maxLength": NAME_MAX},
        },
        required=["folder", "name"],
    ),
    _tool(
        "file_tag",
        "File tag in folders",
        "Set which folders a tag is filed in. An empty list takes it out of all "
        "folders.",
        {
            "tag": _TAG,
            "folders": {"type": "array", "items": {"type": "string"}, "maxItems": 20},
        },
        required=["tag", "folders"],
        idempotent=True,
    ),
    _tool(
        "move_folder",
        "Move folder",
        "Put a folder inside another folder, or at the top level with parent null.",
        {"folder": _FOLDER, "parent": {"type": ["string", "null"]}},
        required=["folder", "parent"],
        idempotent=True,
    ),
    _tool(
        "list_changes",
        "List changes",
        "Recent changes made by connected AI apps, newest first, with ids for "
        "undo_change.",
        {"limit": {"type": "integer", "minimum": 1, "maximum": 100}},
        read_only=True,
    ),
    _tool(
        "undo_change",
        "Undo change",
        "Reverse one change from list_changes. Edits the user made since are kept.",
        {"change_id": {"type": "string"}},
        required=["change_id"],
    ),
]

TOOL_NAMES = [t["name"] for t in TOOLS]

INSTRUCTIONS = (
    "Bummer is the user's personal album library. Tags are the user's own "
    "labels for albums; folders group tags. Rotation says how often an album "
    "is in rotation: core, high, low or niche. Search before changing, use "
    "album ids from results, and prefer one tag_albums call over many. Every "
    "change returns a change_id and can be undone with undo_change. Some "
    "albums may be hidden: the overview says how many and why."
)


# --- helpers ---


def _text(value, field, max_len):
    if not isinstance(value, str) or not value.strip():
        raise ToolError(f"{field} must be a non-empty string")
    value = value.strip()
    if len(value) > max_len:
        raise ToolError(f"{field} is longer than {max_len} characters")
    return value


def _album_ids(lib: Library, ids) -> list[str]:
    if not isinstance(ids, list) or not ids:
        raise ToolError("album_ids must be a non-empty list")
    if len(ids) > MAX_ALBUMS_PER_CALL:
        raise ToolError(f"At most {MAX_ALBUMS_PER_CALL} albums per call")
    seen, out, unknown = set(), [], []
    for a in ids:
        if not isinstance(a, str) or a not in lib.albums:
            unknown.append(a)
        elif a not in seen:
            seen.add(a)
            out.append(a)
    if unknown:
        shown = ", ".join(str(u) for u in unknown[:5])
        raise ToolError(
            f"{len(unknown)} album id(s) not in the library: {shown}. "
            "Use ids from search_albums."
        )
    return out


def _resolve_tag(lib: Library, ref) -> dict:
    if not isinstance(ref, str) or not ref.strip():
        raise ToolError("tag must be a tag id or name")
    ref = ref.strip()
    if ref in lib.tags:
        return lib.tags[ref]
    matches = [t for t in lib.tags.values() if t["name"].lower() == ref.lower()]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise ToolError(
            f'More than one tag is named "{ref}". Use its id from list_tags.'
        )
    raise ToolError(f'No tag "{ref}". list_tags shows them; create_tag makes one.')


def _resolve_folder(lib: Library, ref) -> dict:
    if not isinstance(ref, str) or not ref.strip():
        raise ToolError("folder must be a folder id or name")
    ref = ref.strip()
    if ref in lib.folders:
        return lib.folders[ref]
    matches = [
        f
        for f in lib.folders.values()
        if f["name"].lower() == ref.lower()
        or lib.folder_path(f["id"]).lower() == ref.lower()
    ]
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        paths = "; ".join(f"{lib.folder_path(f['id'])} ({f['id']})" for f in matches)
        raise ToolError(f'More than one folder matches "{ref}": {paths}. Use an id.')
    raise ToolError(f'No folder "{ref}". list_tags shows them.')


def _rotation_of(lib: Library, album_id: str) -> str | None:
    stored = lib.rotation.get(album_id)
    return ROTATION_TO_APP.get(stored) if stored else None


def _album_out(lib: Library, album: dict, detailed=False) -> dict:
    out = dict(album)
    tags = lib.tags_of(album["id"])
    out["tags"] = (
        [{"id": t["id"], "name": t["name"]} for t in tags]
        if detailed
        else [t["name"] for t in tags]
    )
    out["rotation"] = _rotation_of(lib, album["id"])
    if not out["genres"]:
        out.pop("genres")
    if lib.spotify_shared and album["id"] in lib.plays:
        out["plays"] = lib.plays[album["id"]]["count"]
        out["last_played"] = lib.plays[album["id"]]["last_played"]
    return out


def _hidden_note(lib: Library) -> dict:
    if not lib.hidden_album_count:
        return {}
    return {
        "hidden_albums": lib.hidden_album_count,
        "hidden_reason": "These albums come from Spotify, whose developer terms don't "
        "allow sharing Spotify data with AI models. Albums saved from the "
        "catalogue, and all tags, folders and rotation, are shared.",
    }


def _commit(ctx: ToolContext, tool, summary, undo_ops, album_count, apply):
    try:
        change = changes.record(
            ctx.db,
            ctx.user_id,
            ctx.client_id,
            ctx.client_name,
            tool,
            summary,
            undo_ops,
            album_count,
        )
    except changes.ChangeLogUnavailable:
        raise ToolError(
            "Bummer can't record changes right now, so nothing was changed."
        )
    try:
        result = apply()
    except ToolError:
        changes.discard(ctx.db, ctx.user_id, change["id"])
        raise
    except Exception:
        changes.discard(ctx.db, ctx.user_id, change["id"])
        logger.exception("MCP %s failed", tool)
        raise ToolError("The change couldn't be saved. Nothing was changed.")
    changes.prune(ctx.db, ctx.user_id)
    return {"change_id": change["id"], "summary": summary, **(result or {})}


def _is_duplicate(exc) -> bool:
    text = str(exc).lower()
    return "duplicate" in text or "unique" in text or "23505" in text


def _next_position(rows) -> int:
    return max((r.get("position") or 0 for r in rows), default=-1) + 1


# --- read tools ---


def get_library_overview(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    counts = {r: 0 for r in ROTATIONS}
    for album_id in lib.albums:
        r = _rotation_of(lib, album_id)
        if r:
            counts[r] += 1
    tagged = {a for t in lib.tags.values() for a in t["album_set"] if a in lib.albums}
    top = sorted(lib.tags.values(), key=lambda t: -len(t["album_set"]))[:20]
    return {
        "albums": len(lib.albums),
        "tagged_albums": len(tagged),
        "untagged_albums": len(lib.albums) - len(tagged),
        "tags": len(lib.tags),
        "folders": len(lib.folders),
        "rotation": counts,
        "top_tags": [
            {"id": t["id"], "name": t["name"], "albums": len(t["album_set"])}
            for t in top
        ],
        "play_history_shared": lib.spotify_shared,
        **_hidden_note(lib),
    }


def _contains(haystack, needle) -> bool:
    return needle.lower() in (haystack or "").lower()


def search_albums(ctx, args):
    lib = load_library(ctx.db, ctx.user_id, with_plays=True)
    albums = list(lib.albums.values())
    if q := (args.get("query") or "").strip():
        words = q.lower().split()
        albums = [
            a
            for a in albums
            if all(
                w
                in " ".join(
                    [a["name"] or "", " ".join(a["artists"]), a["label"] or ""]
                ).lower()
                for w in words
            )
        ]
    if artist := (args.get("artist") or "").strip():
        albums = [a for a in albums if any(_contains(x, artist) for x in a["artists"])]
    if label := (args.get("label") or "").strip():
        albums = [a for a in albums if _contains(a["label"], label)]
    if genre := (args.get("genre") or "").strip():
        albums = [a for a in albums if any(_contains(g, genre) for g in a["genres"])]
    if (y := args.get("year_from")) is not None:
        albums = [a for a in albums if a["year"] is not None and a["year"] >= int(y)]
    if (y := args.get("year_to")) is not None:
        albums = [a for a in albums if a["year"] is not None and a["year"] <= int(y)]
    if args.get("tag"):
        tag = _resolve_tag(lib, args["tag"])
        albums = [a for a in albums if a["id"] in tag["album_set"]]
    if args.get("untagged"):
        tagged = {a for t in lib.tags.values() for a in t["album_set"]}
        albums = [a for a in albums if a["id"] not in tagged]
    if rotation := args.get("rotation"):
        if rotation == "none":
            albums = [a for a in albums if not _rotation_of(lib, a["id"])]
        elif rotation in ROTATIONS:
            albums = [a for a in albums if _rotation_of(lib, a["id"]) == rotation]
        else:
            raise ToolError(f"rotation must be one of {', '.join(ROTATIONS)} or none")
    if since := args.get("not_played_since"):
        if not lib.spotify_shared:
            raise ToolError(
                "Play history comes from Spotify and isn't shared with AI apps, so "
                "not_played_since isn't available."
            )
        try:
            datetime.strptime(since, "%Y-%m-%d")
        except (TypeError, ValueError):
            raise ToolError("not_played_since must be YYYY-MM-DD")
        albums = [
            a
            for a in albums
            if not lib.plays.get(a["id"], {}).get("last_played")
            or lib.plays[a["id"]]["last_played"][:10] < since
        ]

    sort = args.get("sort") or "added"
    if sort == "name":
        albums.sort(key=lambda a: (a["name"] or "").lower())
    elif sort == "artist":
        albums.sort(key=lambda a: ((a["artists"] or [""])[0].lower(), a["year"] or 0))
    elif sort == "year":
        albums.sort(key=lambda a: (a["year"] is None, a["year"] or 0))
    elif sort == "plays":
        albums.sort(key=lambda a: -lib.plays.get(a["id"], {}).get("count", 0))
    else:
        albums.sort(key=lambda a: a["added_at"] or "", reverse=True)

    limit = min(int(args.get("limit") or 50), MAX_RESULTS)
    offset = max(int(args.get("offset") or 0), 0)
    page = albums[offset : offset + limit]
    out = {
        "total": len(albums),
        "offset": offset,
        "albums": [_album_out(lib, a) for a in page],
        **_hidden_note(lib),
    }
    if offset + limit < len(albums):
        out["next_offset"] = offset + limit
    return out


def get_album(ctx, args):
    lib = load_library(ctx.db, ctx.user_id, with_plays=True)
    album_id = args.get("album_id")
    if album_id not in lib.albums:
        raise ToolError(
            "No album with that id in the library. Use ids from search_albums."
        )
    return {"album": _album_out(lib, lib.albums[album_id], detailed=True)}


def list_tags(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)

    def tag_out(t):
        visible = [a for a in t["album_set"] if a in lib.albums]
        out = {"id": t["id"], "name": t["name"], "albums": len(t["album_set"])}
        if len(visible) != len(t["album_set"]):
            out["hidden_albums"] = len(t["album_set"]) - len(visible)
        return out

    def folder_out(folder_id):
        f = lib.folders[folder_id]
        children = sorted(
            (c for c in lib.folders.values() if c["parent_id"] == folder_id),
            key=lambda c: c["position"],
        )
        tags = sorted(
            (t for t in lib.tags.values() if folder_id in t["folder_ids"]),
            key=lambda t: t["position"],
        )
        return {
            "id": f["id"],
            "name": f["name"],
            "folders": [folder_out(c["id"]) for c in children],
            "tags": [tag_out(t) for t in tags],
        }

    roots = sorted(
        (
            f
            for f in lib.folders.values()
            if not f["parent_id"] or f["parent_id"] not in lib.folders
        ),
        key=lambda f: f["position"],
    )
    loose = sorted(
        (t for t in lib.tags.values() if not t["folder_ids"]),
        key=lambda t: t["position"],
    )
    return {
        "folders": [folder_out(f["id"]) for f in roots],
        "tags_in_no_folder": [tag_out(t) for t in loose],
    }


def list_changes_tool(ctx, args):
    limit = min(int(args.get("limit") or 20), 100)
    try:
        rows = changes.list_changes(ctx.db, ctx.user_id, limit)
    except Exception:  # noqa: BLE001
        raise ToolError("The change log isn't available right now.")
    return {
        "changes": [
            {
                "id": r["id"],
                "summary": r["summary"],
                "made_at": r["created_at"],
                "by": r.get("client_name"),
                "undone": bool(r.get("undone_at")),
            }
            for r in rows
        ]
    }


# --- change tools ---


def create_tag(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    name = _text(args.get("name"), "name", TAG_NAME_MAX)
    if any(t["name"].lower() == name.lower() for t in lib.tags.values()):
        raise ToolError(f'A tag named "{name}" already exists.')
    folder = _resolve_folder(lib, args["folder"]) if args.get("folder") else None
    tag_id = _new_id()
    summary = f'Created tag "{name}"' + (
        f" in {lib.folder_path(folder['id'])}" if folder else ""
    )

    def apply():
        try:
            ctx.db.table("collections").insert(
                {
                    "id": tag_id,
                    "name": name,
                    "user_id": ctx.user_id,
                    "position": _next_position(lib.tags.values()),
                }
            ).execute()
        except Exception as exc:
            if _is_duplicate(exc):
                raise ToolError(f'A tag named "{name}" already exists.')
            raise
        if folder:
            ctx.db.table("collection_tags").insert(
                {"collection_id": tag_id, "tag_id": folder["id"]}
            ).execute()
        return {"tag": {"id": tag_id, "name": name}}

    return _commit(
        ctx, "create_tag", summary, [{"op": "delete_tag", "tag_id": tag_id}], 0, apply
    )


def rename_tag(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    tag = _resolve_tag(lib, args.get("tag"))
    name = _text(args.get("name"), "name", TAG_NAME_MAX)
    if name == tag["name"]:
        return {"summary": "No change", "tag": {"id": tag["id"], "name": name}}
    if any(
        t["name"].lower() == name.lower() and t["id"] != tag["id"]
        for t in lib.tags.values()
    ):
        raise ToolError(f'A tag named "{name}" already exists.')

    def apply():
        ctx.db.table("collections").update({"name": name}).eq("id", tag["id"]).eq(
            "user_id", ctx.user_id
        ).execute()
        return {"tag": {"id": tag["id"], "name": name}}

    undo = [
        {"op": "rename_tag", "tag_id": tag["id"], "name": tag["name"], "set_to": name}
    ]
    return _commit(
        ctx, "rename_tag", f'Renamed tag "{tag["name"]}" to "{name}"', undo, 0, apply
    )


def tag_albums(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    tag = _resolve_tag(lib, args.get("tag"))
    ids = _album_ids(lib, args.get("album_ids"))
    new = [a for a in ids if a not in tag["album_set"]]
    if not new:
        return {"summary": "No change: every album already has that tag", "tagged": 0}
    start = _next_position([{"position": p} for _, p in tag["albums"]])

    def apply():
        ctx.db.table("collection_albums").upsert(
            [
                {
                    "collection_id": tag["id"],
                    "service_id": a,
                    "position": start + i,
                    "user_id": ctx.user_id,
                }
                for i, a in enumerate(new)
            ],
            on_conflict="collection_id,service_id",
        ).execute()
        return {"tagged": len(new), "already_tagged": len(ids) - len(new)}

    summary = f'Tagged {_count(len(new))} "{tag["name"]}"'
    undo = [{"op": "untag", "tag_id": tag["id"], "album_ids": new}]
    return _commit(ctx, "tag_albums", summary, undo, len(new), apply)


def untag_albums(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    tag = _resolve_tag(lib, args.get("tag"))
    ids = _album_ids(lib, args.get("album_ids"))
    positions = dict(tag["albums"])
    gone = [a for a in ids if a in tag["album_set"]]
    if not gone:
        return {
            "summary": "No change: none of those albums has that tag",
            "untagged": 0,
        }

    def apply():
        ctx.db.table("collection_albums").delete().eq("collection_id", tag["id"]).eq(
            "user_id", ctx.user_id
        ).in_("service_id", gone).execute()
        return {"untagged": len(gone)}

    summary = f'Took "{tag["name"]}" off {_count(len(gone))}'
    undo = [
        {
            "op": "retag",
            "tag_id": tag["id"],
            "albums": [{"id": a, "position": positions.get(a)} for a in gone],
        }
    ]
    return _commit(ctx, "untag_albums", summary, undo, len(gone), apply)


def set_rotation(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    ids = _album_ids(lib, args.get("album_ids"))
    if "rotation" not in args:
        raise ToolError("rotation is required (null clears it)")
    level = args.get("rotation")
    if level is not None and level not in ROTATIONS:
        raise ToolError(f"rotation must be one of {', '.join(ROTATIONS)}, or null")
    stored = ROTATION_FROM_APP[level] if level else None
    changed = [a for a in ids if lib.rotation.get(a) != stored]
    if not changed:
        return {"summary": "No change", "updated": 0}

    def apply():
        ctx.db.table("album_metadata").upsert(
            [
                {"service_id": a, "rotation": stored, "user_id": ctx.user_id}
                for a in changed
            ],
            on_conflict="service_id,user_id",
        ).execute()
        return {"updated": len(changed)}

    summary = (
        f"Set {_count(len(changed))} to {level.capitalize()}"
        if level
        else f"Cleared rotation on {_count(len(changed))}"
    )
    undo = [
        {
            "op": "rotation",
            "set_to": stored,
            "previous": {a: lib.rotation.get(a) for a in changed},
        }
    ]
    return _commit(ctx, "set_rotation", summary, undo, len(changed), apply)


def create_folder(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    name = _text(args.get("name"), "name", NAME_MAX)
    parent = _resolve_folder(lib, args["parent"]) if args.get("parent") else None
    parent_id = parent["id"] if parent else None
    siblings = [f for f in lib.folders.values() if f["parent_id"] == parent_id]
    if any(f["name"].lower() == name.lower() for f in siblings):
        raise ToolError(f'There is already a folder "{name}" there.')
    folder_id = _new_id()
    where = f" in {lib.folder_path(parent_id)}" if parent else ""

    def apply():
        try:
            ctx.db.table("tags").insert(
                {
                    "id": folder_id,
                    "user_id": ctx.user_id,
                    "name": name,
                    "parent_tag_id": parent_id,
                    "position": _next_position(siblings),
                }
            ).execute()
        except Exception as exc:
            if _is_duplicate(exc):
                raise ToolError(f'There is already a folder "{name}" there.')
            raise
        return {"folder": {"id": folder_id, "name": name}}

    undo = [{"op": "delete_folder", "folder_id": folder_id}]
    return _commit(
        ctx, "create_folder", f'Created folder "{name}"{where}', undo, 0, apply
    )


def rename_folder(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    folder = _resolve_folder(lib, args.get("folder"))
    name = _text(args.get("name"), "name", NAME_MAX)
    if name == folder["name"]:
        return {"summary": "No change"}
    if any(
        f["parent_id"] == folder["parent_id"]
        and f["id"] != folder["id"]
        and f["name"].lower() == name.lower()
        for f in lib.folders.values()
    ):
        raise ToolError(f'There is already a folder "{name}" there.')

    def apply():
        ctx.db.table("tags").update({"name": name}).eq("id", folder["id"]).eq(
            "user_id", ctx.user_id
        ).execute()
        return {"folder": {"id": folder["id"], "name": name}}

    undo = [
        {
            "op": "rename_folder",
            "folder_id": folder["id"],
            "name": folder["name"],
            "set_to": name,
        }
    ]
    return _commit(
        ctx,
        "rename_folder",
        f'Renamed folder "{folder["name"]}" to "{name}"',
        undo,
        0,
        apply,
    )


def file_tag(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    tag = _resolve_tag(lib, args.get("tag"))
    refs = args.get("folders")
    if not isinstance(refs, list):
        raise ToolError("folders must be a list (empty for none)")
    folder_ids = []
    for ref in refs:
        f = _resolve_folder(lib, ref)
        if f["id"] not in folder_ids:
            folder_ids.append(f["id"])
    if sorted(folder_ids) == sorted(tag["folder_ids"]):
        return {"summary": "No change"}

    def apply():
        ctx.db.table("collection_tags").delete().eq(
            "collection_id", tag["id"]
        ).execute()
        if folder_ids:
            ctx.db.table("collection_tags").insert(
                [{"collection_id": tag["id"], "tag_id": f} for f in folder_ids]
            ).execute()
        return {"folders": [lib.folder_path(f) for f in folder_ids]}

    names = ", ".join(lib.folder_path(f) for f in folder_ids)
    summary = (
        f'Filed "{tag["name"]}" in {names}'
        if folder_ids
        else f'Took "{tag["name"]}" out of its folders'
    )
    undo = [
        {
            "op": "tag_folders",
            "tag_id": tag["id"],
            "folder_ids": list(tag["folder_ids"]),
        }
    ]
    return _commit(ctx, "file_tag", summary, undo, 0, apply)


def move_folder(ctx, args):
    lib = load_library(ctx.db, ctx.user_id)
    folder = _resolve_folder(lib, args.get("folder"))
    if "parent" not in args:
        raise ToolError("parent is required (null for the top level)")
    parent = _resolve_folder(lib, args["parent"]) if args.get("parent") else None
    parent_id = parent["id"] if parent else None
    if parent_id == folder["id"] or parent_id in lib.descendants(folder["id"]):
        raise ToolError("A folder can't go inside itself.")
    if parent_id == folder["parent_id"]:
        return {"summary": "No change"}
    siblings = [f for f in lib.folders.values() if f["parent_id"] == parent_id]
    if any(f["name"].lower() == folder["name"].lower() for f in siblings):
        raise ToolError(f'There is already a folder "{folder["name"]}" there.')

    def apply():
        ctx.db.table("tags").update(
            {"parent_tag_id": parent_id, "position": _next_position(siblings)}
        ).eq("id", folder["id"]).eq("user_id", ctx.user_id).execute()
        return {}

    where = lib.folder_path(parent_id) if parent else "the top level"
    undo = [
        {
            "op": "move_folder",
            "folder_id": folder["id"],
            "parent_id": folder["parent_id"],
            "position": folder["position"],
        }
    ]
    return _commit(
        ctx,
        "move_folder",
        f'Moved folder "{folder["name"]}" to {where}',
        undo,
        0,
        apply,
    )


def undo_change(ctx, args):
    change_id = args.get("change_id")
    if not isinstance(change_id, str) or not change_id:
        raise ToolError("change_id is required")
    try:
        return changes.undo(ctx.db, ctx.user_id, change_id)
    except changes.UndoError as exc:
        raise ToolError(str(exc))


def _count(n: int) -> str:
    return f"{n} album" + ("" if n == 1 else "s")


def _new_id() -> str:
    import uuid

    return str(uuid.uuid4())


HANDLERS = {
    "get_library_overview": get_library_overview,
    "search_albums": search_albums,
    "get_album": get_album,
    "list_tags": list_tags,
    "create_tag": create_tag,
    "rename_tag": rename_tag,
    "tag_albums": tag_albums,
    "untag_albums": untag_albums,
    "set_rotation": set_rotation,
    "create_folder": create_folder,
    "rename_folder": rename_folder,
    "file_tag": file_tag,
    "move_folder": move_folder,
    "list_changes": list_changes_tool,
    "undo_change": undo_change,
}


def call_tool(name: str, arguments: dict, ctx: ToolContext) -> dict:
    handler = HANDLERS.get(name)
    if handler is None:
        raise KeyError(name)
    if not isinstance(arguments, dict):
        raise ToolError("arguments must be an object")
    allowed = set(
        next(t for t in TOOLS if t["name"] == name)["inputSchema"]["properties"]
    )
    extra = set(arguments) - allowed
    if extra:
        raise ToolError(f"Unknown argument(s): {', '.join(sorted(extra))}")
    return handler(ctx, arguments)
