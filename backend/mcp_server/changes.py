"""The change log behind undo.

Every MCP tool call that changes something writes one ``mcp_changes`` row
first, holding the exact operations that reverse it, then makes the change.
If the row can't be written, nothing changes: an AI must never make a change
that can't be undone. If the change itself fails, the row is removed.

Undo ops reverse only what the call did, and leave later edits alone:
untag only albums the call added, restore a rotation or a name only if it is
still what the call set, delete a tag or folder the call created only while
it is still empty.

The log keeps each user's newest ``KEEP_PER_USER`` rows.
"""

import logging
from datetime import UTC, datetime

logger = logging.getLogger(__name__)

KEEP_PER_USER = 200


class ChangeLogUnavailable(Exception):
    """mcp_changes can't be written (e.g. its migration isn't applied)."""


class UndoError(Exception):
    pass


def record(db, user_id, client_id, client_name, tool, summary, undo_ops, album_count):
    try:
        row = (
            db.table("mcp_changes")
            .insert(
                {
                    "user_id": user_id,
                    "client_id": client_id,
                    "client_name": client_name,
                    "tool": tool,
                    "summary": summary,
                    "undo": undo_ops,
                    "album_count": album_count,
                }
            )
            .execute()
            .data[0]
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("MCP change log write failed")
        raise ChangeLogUnavailable() from exc
    return row


def discard(db, user_id, change_id):
    db.table("mcp_changes").delete().eq("id", change_id).eq(
        "user_id", user_id
    ).execute()


def prune(db, user_id):
    try:
        rows = (
            db.table("mcp_changes")
            .select("id")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .range(KEEP_PER_USER, KEEP_PER_USER + 999)
            .execute()
            .data
        )
        if rows:
            db.table("mcp_changes").delete().eq("user_id", user_id).in_(
                "id", [r["id"] for r in rows]
            ).execute()
    except Exception:  # noqa: BLE001 - pruning is housekeeping only
        logger.warning("MCP change log prune failed", exc_info=True)


def list_changes(db, user_id, limit=50):
    return (
        db.table("mcp_changes")
        .select(
            "id, client_id, client_name, tool, summary, album_count, created_at, undone_at"
        )
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
        .data
    )


def undo(db, user_id, change_id) -> dict:
    rows = (
        db.table("mcp_changes")
        .select("id, summary, undo, undone_at")
        .eq("id", change_id)
        .eq("user_id", user_id)
        .execute()
        .data
    )
    if not rows:
        raise UndoError("No such change")
    change = rows[0]
    if change.get("undone_at"):
        raise UndoError("That change was already undone")
    skipped = 0
    for op in change.get("undo") or []:
        skipped += _apply(db, user_id, op)
    db.table("mcp_changes").update({"undone_at": datetime.now(UTC).isoformat()}).eq(
        "id", change_id
    ).eq("user_id", user_id).execute()
    return {
        "undone": change_id,
        "summary": change["summary"],
        "kept_later_edits": skipped,
    }


# --- ops ---


def _owned_tag(db, user_id, tag_id):
    rows = (
        db.table("collections")
        .select("id, name")
        .eq("id", tag_id)
        .eq("user_id", user_id)
        .execute()
        .data
    )
    return rows[0] if rows else None


def _owned_folder(db, user_id, folder_id):
    rows = (
        db.table("tags")
        .select("id, name, parent_tag_id, position")
        .eq("id", folder_id)
        .eq("user_id", user_id)
        .execute()
        .data
    )
    return rows[0] if rows else None


def _apply(db, user_id, op) -> int:
    """Apply one undo op. Returns how many items were left as they are
    because the user changed them after the AI did."""
    kind = op["op"]
    if kind == "untag":
        if not _owned_tag(db, user_id, op["tag_id"]):
            return 0
        if op["album_ids"]:
            db.table("collection_albums").delete().eq("collection_id", op["tag_id"]).eq(
                "user_id", user_id
            ).in_("service_id", op["album_ids"]).execute()
        return 0
    if kind == "retag":
        if not _owned_tag(db, user_id, op["tag_id"]):
            raise UndoError("The tag was deleted")
        rows = [
            {
                "collection_id": op["tag_id"],
                "service_id": a["id"],
                "position": a.get("position"),
                "user_id": user_id,
            }
            for a in op["albums"]
        ]
        if rows:
            db.table("collection_albums").upsert(
                rows, on_conflict="collection_id,service_id"
            ).execute()
        return 0
    if kind == "rotation":
        current = {
            r["service_id"]: r.get("rotation")
            for r in db.table("album_metadata")
            .select("service_id, rotation")
            .eq("user_id", user_id)
            .in_("service_id", list(op["previous"]))
            .execute()
            .data
        }
        kept, rows = 0, []
        for album_id, previous in op["previous"].items():
            if current.get(album_id) != op["set_to"]:
                kept += 1
                continue
            rows.append(
                {"service_id": album_id, "rotation": previous, "user_id": user_id}
            )
        if rows:
            db.table("album_metadata").upsert(
                rows, on_conflict="service_id,user_id"
            ).execute()
        return kept
    if kind == "rename_tag":
        tag = _owned_tag(db, user_id, op["tag_id"])
        if not tag:
            return 0
        if tag["name"] != op["set_to"]:
            return 1
        db.table("collections").update({"name": op["name"]}).eq("id", op["tag_id"]).eq(
            "user_id", user_id
        ).execute()
        return 0
    if kind == "delete_tag":
        if not _owned_tag(db, user_id, op["tag_id"]):
            return 0
        members = (
            db.table("collection_albums")
            .select("service_id")
            .eq("collection_id", op["tag_id"])
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
        if members:
            raise UndoError(
                "The tag has albums now. Undo the later changes that tagged them first."
            )
        db.table("collection_tags").delete().eq("collection_id", op["tag_id"]).execute()
        db.table("collections").delete().eq("id", op["tag_id"]).eq(
            "user_id", user_id
        ).execute()
        return 0
    if kind == "tag_folders":
        if not _owned_tag(db, user_id, op["tag_id"]):
            return 0
        db.table("collection_tags").delete().eq("collection_id", op["tag_id"]).execute()
        folders = [f for f in op["folder_ids"] if _owned_folder(db, user_id, f)]
        if folders:
            db.table("collection_tags").insert(
                [{"collection_id": op["tag_id"], "tag_id": f} for f in folders]
            ).execute()
        return len(op["folder_ids"]) - len(folders)
    if kind == "rename_folder":
        folder = _owned_folder(db, user_id, op["folder_id"])
        if not folder:
            return 0
        if folder["name"] != op["set_to"]:
            return 1
        db.table("tags").update({"name": op["name"]}).eq("id", op["folder_id"]).eq(
            "user_id", user_id
        ).execute()
        return 0
    if kind == "move_folder":
        if not _owned_folder(db, user_id, op["folder_id"]):
            return 0
        parent = op["parent_id"]
        if parent and not _owned_folder(db, user_id, parent):
            parent = None
        db.table("tags").update(
            {"parent_tag_id": parent, "position": op["position"]}
        ).eq("id", op["folder_id"]).eq("user_id", user_id).execute()
        return 0
    if kind == "delete_folder":
        if not _owned_folder(db, user_id, op["folder_id"]):
            return 0
        children = (
            db.table("tags")
            .select("id")
            .eq("user_id", user_id)
            .eq("parent_tag_id", op["folder_id"])
            .limit(1)
            .execute()
            .data
        )
        filed = (
            db.table("collection_tags")
            .select("collection_id")
            .eq("tag_id", op["folder_id"])
            .limit(1)
            .execute()
            .data
        )
        if children or filed:
            raise UndoError(
                "The folder isn't empty now. Undo the later changes that filled it first."
            )
        db.table("tags").delete().eq("id", op["folder_id"]).eq(
            "user_id", user_id
        ).execute()
        return 0
    raise UndoError(f"Unknown undo step {kind}")
