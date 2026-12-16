"""Folder CRUD endpoints: a forest of user-scoped folders (parent_tag_id + position).

Folders are stored in the `tags` table; its columns keep the old "tag" names
until a rename migration.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from auth_middleware import get_authed_db, get_current_user

router = APIRouter(tags=["folders"])


class FolderCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    parent_tag_id: UUID | None = None


class FolderRename(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)


class FolderMove(BaseModel):
    parent_tag_id: UUID | None = None
    position: int = Field(..., ge=0)


class FolderReorder(BaseModel):
    parent_tag_id: UUID | None = None
    folder_ids: list[UUID] = Field(..., max_length=1000)


def folder_rows(db, user_id: str) -> list[dict]:
    res = (
        db.table("tags")
        .select("id, name, parent_tag_id, position, created_at")
        .eq("user_id", user_id)
        .order("position")
        .execute()
    )
    return res.data


@router.get("/folders")
def list_folders(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    return folder_rows(db, user["user_id"])


@router.post("/folders", status_code=201)
def create_folder(
    body: FolderCreate,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    # Compute next position among siblings (parent_tag_id may be NULL → use .is_)
    sib_query = db.table("tags").select("position").eq("user_id", user_id)
    if body.parent_tag_id is None:
        sib_query = sib_query.is_("parent_tag_id", "null")
    else:
        sib_query = sib_query.eq("parent_tag_id", str(body.parent_tag_id))
    sibling_rows = sib_query.execute().data
    next_pos = max((s["position"] for s in sibling_rows), default=-1) + 1

    payload = {
        "user_id": user_id,
        "name": body.name,
        "parent_tag_id": str(body.parent_tag_id) if body.parent_tag_id else None,
        "position": next_pos,
    }
    try:
        res = db.table("tags").insert(payload).execute()
    except Exception as e:
        msg = str(e).lower()
        if "duplicate" in msg or "unique" in msg:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Folder with that name already exists at this level",
            ) from e
        raise
    return res.data[0]


# NOTE: /folders/reorder must be declared BEFORE /folders/{folder_id} so FastAPI does not
# match "reorder" as a UUID path param.
@router.put("/folders/reorder")
def reorder_siblings(
    body: FolderReorder,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    user_id = user["user_id"]
    for idx, folder_id in enumerate(body.folder_ids):
        db.table("tags").update({"position": idx}).eq("id", str(folder_id)).eq(
            "user_id", user_id
        ).execute()
    return {"ok": True}


@router.patch("/folders/{folder_id}")
def rename_folder(
    folder_id: UUID,
    body: FolderRename,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    res = (
        db.table("tags")
        .update({"name": body.name})
        .eq("id", str(folder_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    if not res.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Folder not found")
    return res.data[0]


@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(
    folder_id: UUID,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    res = (
        db.table("tags")
        .delete()
        .eq("id", str(folder_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    if not res.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Folder not found")


@router.put("/folders/{folder_id}/move")
def move_folder(
    folder_id: UUID,
    body: FolderMove,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    res = (
        db.table("tags")
        .update(
            {
                "parent_tag_id": str(body.parent_tag_id)
                if body.parent_tag_id
                else None,
                "position": body.position,
            }
        )
        .eq("id", str(folder_id))
        .eq("user_id", user["user_id"])
        .execute()
    )
    if not res.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Folder not found")
    return res.data[0]
