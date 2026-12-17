from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

import routers.library as library_module
from auth_middleware import get_authed_db, get_current_user
from validation import MAX_LIST, ServiceId, ServiceIdList, ServiceIdPath

router = APIRouter(tags=["metadata"])


class TierBody(BaseModel):
    tier: Literal["S", "A", "B", "C", "D"]


class RotationBody(BaseModel):
    # "situational" was removed from the app (#362) but is still accepted so
    # older builds keep working; stored values are left in place and the
    # frontend treats them as no rotation.
    rotation: Literal["core", "high", "low", "situational"]


class CollectionBody(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class CollectionAlbumBody(BaseModel):
    service_id: ServiceId


class DescriptionBody(BaseModel):
    description: str | None = Field(None, max_length=2000)


class ReorderBody(BaseModel):
    album_ids: ServiceIdList


class ReorderCollectionsBody(BaseModel):
    collection_ids: list[UUID] = Field(..., max_length=MAX_LIST)


class BulkAddBody(BaseModel):
    service_ids: ServiceIdList


class CoverBody(BaseModel):
    cover_album_id: ServiceId | None


class CollectionFoldersSet(BaseModel):
    folder_ids: list[UUID] = Field(..., max_length=MAX_LIST)


class LabelAliasBody(BaseModel):
    canonical: str = Field(..., max_length=200)

    @field_validator("canonical")
    @classmethod
    def _strip_nonempty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("canonical must not be empty")
        return v


def _require_own_collection(db, collection_id: UUID, user_id: str) -> None:
    """404 unless the collection belongs to the caller (#238)."""
    owned = (
        db.table("collections")
        .select("id")
        .eq("id", str(collection_id))
        .eq("user_id", user_id)
        .execute()
    )
    if not owned.data:
        raise HTTPException(status_code=404, detail="Collection not found")


# --- Bulk ---


@router.get("/metadata/all")
def get_all_metadata(db=Depends(get_authed_db)):
    result = db.table("album_metadata").select("*").execute()
    return {
        row["service_id"]: {"tier": row.get("tier"), "rotation": row.get("rotation")}
        for row in result.data
    }


# --- Tier ---


@router.put("/metadata/{album_id}/tier")
def set_tier(
    album_id: ServiceIdPath,
    body: TierBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("album_metadata")
        .upsert(
            {
                "service_id": album_id,
                "tier": body.tier,
                "user_id": user["user_id"],
            }
        )
        .execute()
    )
    return result.data[0]


@router.delete("/metadata/{album_id}/tier")
def clear_tier(
    album_id: ServiceIdPath,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("album_metadata")
        .upsert(
            {
                "service_id": album_id,
                "tier": None,
                "user_id": user["user_id"],
            }
        )
        .execute()
    )
    return result.data[0]


# --- Rotation (#312) ---
# Set by hand only. Upserts name just this column, so the tier is kept.


def _upsert_rotation(db, album_id: str, user_id: str, rotation: str | None):
    result = (
        db.table("album_metadata")
        .upsert({"service_id": album_id, "rotation": rotation, "user_id": user_id})
        .execute()
    )
    return result.data[0]


@router.put("/metadata/{album_id}/rotation")
def set_rotation(
    album_id: ServiceIdPath,
    body: RotationBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return _upsert_rotation(db, album_id, user["user_id"], body.rotation)


@router.delete("/metadata/{album_id}/rotation")
def clear_rotation(
    album_id: ServiceIdPath,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return _upsert_rotation(db, album_id, user["user_id"], None)


# --- Collections ---


def collections_with_counts(db) -> list[dict]:
    """The user's collections (RLS), in order, each with its album_count."""
    result = (
        db.table("collections")
        .select("*, collection_albums(count)")
        .order("position")
        .execute()
    )
    rows = []
    for row in result.data:
        count_data = row.pop("collection_albums", None)
        album_count = count_data[0]["count"] if count_data else 0
        row["album_count"] = album_count
        rows.append(row)
    return rows


@router.get("/collections")
def list_collections(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return collections_with_counts(db)


_ALBUM_INDEX_PAGE = 1000
_ALBUM_INDEX_COVERS = 4


def album_index_ids(db, user_id: str) -> dict:
    """{collection_id: {"album_ids": [...in position order], "covers": []}}
    for every collection the user owns. Covers are filled by add_index_covers."""
    owned = db.table("collections").select("id").eq("user_id", user_id).execute()
    index = {row["id"]: {"album_ids": [], "covers": []} for row in owned.data}

    start = 0
    while True:
        page = (
            db.table("collection_albums")
            .select("collection_id, service_id, position")
            .order("collection_id")
            .order("position")
            .range(start, start + _ALBUM_INDEX_PAGE - 1)
            .execute()
        )
        for row in page.data:
            entry = index.get(row["collection_id"])
            if entry is not None:
                entry["album_ids"].append(row["service_id"])
        if len(page.data) < _ALBUM_INDEX_PAGE:
            break
        start += _ALBUM_INDEX_PAGE
    return index


def add_index_covers(index: dict, cached_albums: list) -> dict:
    """Fill each collection's first covers from the library cache."""
    by_id = {a["service_id"]: a for a in cached_albums}
    for entry in index.values():
        for sid in entry["album_ids"]:
            album = by_id.get(sid)
            if album is None:
                continue
            entry["covers"].append(
                {
                    "service_id": sid,
                    "name": album.get("name"),
                    "image_url": album.get("image_url"),
                }
            )
            if len(entry["covers"]) == _ALBUM_INDEX_COVERS:
                break
    return index


@router.get("/collections/album-index")
def collection_album_index(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Every collection's album ids (in position order) plus its first covers.

    One request replaces a GET /collections/{id}/albums per collection, each of
    which re-read the whole library cache. Feeds the frontend's
    album -> collections membership map and the collection/folder mosaics.
    """
    user_id = user["user_id"]
    index = album_index_ids(db, user_id)
    cached = library_module.get_album_cache(db, user_id=user_id)
    return JSONResponse({"collections": add_index_covers(index, cached)})


@router.post("/collections", status_code=201)
def create_collection(
    body: CollectionBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    # Assign position = max(existing) + 1
    existing = (
        db.table("collections")
        .select("position")
        .order("position", desc=True)
        .limit(1)
        .execute()
    )
    next_pos = (existing.data[0]["position"] or 0) + 1 if existing.data else 0

    result = (
        db.table("collections")
        .insert({"name": body.name, "user_id": user["user_id"], "position": next_pos})
        .execute()
    )
    return result.data[0]


@router.put("/collections/reorder")
def reorder_collections(
    body: ReorderCollectionsBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    for i, collection_id in enumerate(body.collection_ids):
        db.table("collections").update({"position": i}).eq("id", str(collection_id)).eq(
            "user_id", user_id
        ).execute()
    return {"reordered": True}


@router.delete("/collections/{collection_id}")
def delete_collection(
    collection_id: UUID,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    db.table("collections").delete().eq("id", str(collection_id)).eq(
        "user_id", user["user_id"]
    ).execute()
    return {"deleted": True}


@router.patch("/collections/{collection_id}")
def rename_collection(
    collection_id: UUID,
    body: CollectionBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("collections")
        .update({"name": body.name})
        .eq("id", str(collection_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    return result.data[0]


@router.put("/collections/{collection_id}/description")
def update_collection_description(
    collection_id: UUID,
    body: DescriptionBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("collections")
        .update({"description": body.description})
        .eq("id", str(collection_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    return result.data[0]


@router.post("/collections/{collection_id}/albums", status_code=201)
def add_album_to_collection(
    collection_id: UUID,
    body: CollectionAlbumBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    _require_own_collection(db, collection_id, user["user_id"])
    existing = (
        db.table("collection_albums")
        .select("position")
        .eq("collection_id", str(collection_id))
        .order("position", desc=True)
        .limit(1)
        .execute()
    )
    next_pos = (existing.data[0]["position"] or 0) + 1 if existing.data else 0

    result = (
        db.table("collection_albums")
        .insert(
            {
                "collection_id": str(collection_id),
                "service_id": body.service_id,
                "position": next_pos,
                "user_id": user["user_id"],
            }
        )
        .execute()
    )
    return result.data[0]


@router.put("/collections/{collection_id}/cover")
def set_collection_cover(
    collection_id: UUID,
    body: CoverBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("collections")
        .update({"cover_album_id": body.cover_album_id})
        .eq("id", str(collection_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    return result.data[0]


@router.put("/collections/{collection_id}/albums/reorder")
def reorder_collection_albums(
    collection_id: UUID,
    body: ReorderBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    for i, album_id in enumerate(body.album_ids):
        db.table("collection_albums").update({"position": i}).eq(
            "collection_id", str(collection_id)
        ).eq("service_id", album_id).eq("user_id", user_id).execute()
    return {"reordered": True}


@router.post("/collections/{collection_id}/albums/bulk", status_code=201)
def bulk_add_albums_to_collection(
    collection_id: UUID,
    body: BulkAddBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    _require_own_collection(db, collection_id, user["user_id"])
    # Get current max position
    existing = (
        db.table("collection_albums")
        .select("position")
        .eq("collection_id", str(collection_id))
        .order("position", desc=True)
        .limit(1)
        .execute()
    )
    start_pos = (existing.data[0]["position"] or 0) + 1 if existing.data else 0

    user_id = user["user_id"]
    rows = [
        {
            "collection_id": str(collection_id),
            "service_id": sid,
            "position": start_pos + i,
            "user_id": user_id,
        }
        for i, sid in enumerate(body.service_ids)
    ]
    db.table("collection_albums").upsert(
        rows, on_conflict="collection_id,service_id"
    ).execute()
    # Return actual count so frontend can use authoritative number
    count = (
        db.table("collection_albums")
        .select("service_id", count="exact")
        .eq("collection_id", str(collection_id))
        .execute()
    )
    return {"added": len(rows), "album_count": count.count}


@router.delete("/collections/{collection_id}/albums/{album_id}")
def remove_album_from_collection(
    collection_id: UUID,
    album_id: ServiceIdPath,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    db.table("collection_albums").delete().eq("collection_id", str(collection_id)).eq(
        "service_id", album_id
    ).eq("user_id", user["user_id"]).execute()
    return {"deleted": True}


@router.get("/collections/{collection_id}/albums")
def get_collection_albums(
    collection_id: UUID,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    result = (
        db.table("collection_albums")
        .select("service_id, position")
        .eq("collection_id", str(collection_id))
        .order("position")
        .execute()
    )
    ordered_ids = [row["service_id"] for row in result.data]
    ids = set(ordered_ids)

    # Read library cache from Supabase. If empty, returns empty list — the
    # frontend is responsible for driving library sync via POST /library/sync
    # before requesting collection albums.
    cached_albums = library_module.get_album_cache(db, user_id=user_id)
    album_map = {a["service_id"]: a for a in cached_albums if a["service_id"] in ids}
    albums = [album_map[sid] for sid in ordered_ids if sid in album_map]
    return JSONResponse(
        {"albums": library_module._flatten_artists_for_response(albums)}
    )


# --- Collection <-> folder membership (rows in the collection_tags table) ---

_COLLECTION_FOLDERS_PAGE = 1000


def collection_folder_map(db, user_id: str) -> dict[str, list[str]]:
    """{collection_id: [folder_id]} for the user's collections in any folder."""
    owned = db.table("collections").select("id").eq("user_id", user_id).execute()
    owned_ids = {row["id"] for row in owned.data}

    result: dict[str, list[str]] = {}
    start = 0
    while True:
        page = (
            db.table("collection_tags")
            .select("collection_id, tag_id")
            .order("collection_id")
            .order("tag_id")
            .range(start, start + _COLLECTION_FOLDERS_PAGE - 1)
            .execute()
        )
        for row in page.data:
            if row["collection_id"] in owned_ids:
                result.setdefault(row["collection_id"], []).append(row["tag_id"])
        if len(page.data) < _COLLECTION_FOLDERS_PAGE:
            break
        start += _COLLECTION_FOLDERS_PAGE
    return result


@router.get("/collection-folders")
def collection_folders_map(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    """Every collection's folder ids for the current user: {collection_id: [folder_id]}.

    Collections in no folder are left out. One request feeds the frontend's
    folder membership map (#196).
    """
    return collection_folder_map(db, user["user_id"])


@router.put("/collections/{collection_id}/folders")
def set_collection_folders(
    collection_id: UUID,
    body: CollectionFoldersSet,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    coll = (
        db.table("collections")
        .select("id")
        .eq("id", str(collection_id))
        .eq("user_id", user_id)
        .execute()
    )
    if not coll.data:
        raise HTTPException(status_code=404, detail="Collection not found")
    if body.folder_ids:
        owned = (
            db.table("tags")
            .select("id")
            .in_("id", [str(t) for t in body.folder_ids])
            .eq("user_id", user_id)
            .execute()
        )
        if len(owned.data) != len(body.folder_ids):
            raise HTTPException(
                status_code=400, detail="One or more folder_ids invalid"
            )
    db.table("collection_tags").delete().eq(
        "collection_id", str(collection_id)
    ).execute()
    if body.folder_ids:
        rows = [
            {"collection_id": str(collection_id), "tag_id": str(t)}
            for t in body.folder_ids
        ]
        db.table("collection_tags").insert(rows).execute()
    return {"ok": True}


# --- Label aliases (manual rename/merge of record-label groups, #210) ---


def label_alias_map(db, user_id: str) -> dict[str, str]:
    result = (
        db.table("label_aliases")
        .select("raw_key, canonical")
        .eq("user_id", user_id)
        .execute()
    )
    return {row["raw_key"]: row["canonical"] for row in result.data}


@router.get("/labels/aliases")
def list_label_aliases(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return {"aliases": label_alias_map(db, user["user_id"])}


@router.put("/labels/aliases/{raw_key:path}")
def set_label_alias(
    raw_key: Annotated[str, Path(min_length=1, max_length=200)],
    body: LabelAliasBody,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    db.table("label_aliases").upsert(
        {"user_id": user["user_id"], "raw_key": raw_key, "canonical": body.canonical},
        on_conflict="user_id,raw_key",
    ).execute()
    return {"raw_key": raw_key, "canonical": body.canonical}


@router.delete("/labels/aliases/{raw_key:path}")
def delete_label_alias(
    raw_key: Annotated[str, Path(min_length=1, max_length=200)],
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    result = (
        db.table("label_aliases")
        .delete()
        .eq("user_id", user["user_id"])
        .eq("raw_key", raw_key)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Alias not found")
    return {"deleted": True}
