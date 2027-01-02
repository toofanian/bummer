from datetime import datetime, timedelta, timezone

from fastapi import (
    APIRouter,
    Depends,
    Request,
)
from pydantic import BaseModel, Field
from slowapi import Limiter

from auth_middleware import get_current_user, rate_limit_key
from crypto import encrypt_token
from db import get_auth_admin, get_service_db
from spotify_client import (
    SpotifyReauthRequired,
    forget_spotify_token,
    get_spotify_for_user,
)
from validation import OAuthToken, SpotifyClientId

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(prefix="/auth", tags=["auth"])


# --- Request models ---


class RedeemInviteRequest(BaseModel):
    invite_code: str = Field(..., max_length=64)


class StoreSpotifyTokenRequest(BaseModel):
    access_token: OAuthToken
    refresh_token: OAuthToken
    expires_in: int = Field(..., gt=0, le=7200)
    client_id: SpotifyClientId


# --- Public endpoints ---


@router.post("/redeem-invite")
@limiter.limit("5/15minutes")
async def redeem_invite(request: Request, body: RedeemInviteRequest):
    """Validate an invite code and mark it redeemed.

    BYPASSED: invite code check disabled (issue #79) — always succeeds
    without touching the database. To re-enable, restore the original
    validation logic below.
    """
    # --- BYPASSED (issue #79): open registration, skip DB validation ---
    return {"message": "Invite code redeemed"}

    # --- Original invite code validation (kept for revertibility) ---
    # db = get_service_db()
    # result = db.table("invite_codes").select("*").eq("code", body.invite_code).execute()
    #
    # if not result.data:
    #     raise HTTPException(status_code=404, detail="Invite code not found")
    #
    # invite = result.data[0]
    # if invite.get("redeemed_at") is not None:
    #     raise HTTPException(status_code=400, detail="Invite code already used")
    #
    # db.table("invite_codes").update(
    #     {
    #         "redeemed_at": datetime.now(timezone.utc).isoformat(),
    #     }
    # ).eq("code", body.invite_code).execute()
    # return {"message": "Invite code redeemed"}


# --- Authenticated endpoints ---


@router.post("/spotify-token")
def store_spotify_token(
    body: StoreSpotifyTokenRequest,
    user: dict = Depends(get_current_user),
):
    """Store or update Spotify PKCE tokens for the authenticated user."""
    db = get_service_db()
    now = datetime.now(timezone.utc)
    db.table("music_tokens").upsert(
        {
            "user_id": user["user_id"],
            "access_token": body.access_token,
            "refresh_token": encrypt_token(body.refresh_token),
            "expires_at": (now + timedelta(seconds=body.expires_in)).isoformat(),
            "client_id": body.client_id,
            "updated_at": now.isoformat(),
        }
    ).execute()
    forget_spotify_token(user["user_id"])
    return {"status": "ok"}


# What disconnecting Spotify removes (#510). Spotify's Developer Terms (V and
# the Data Protection Appendix) require deleting a user's Spotify data within
# five days of disconnecting: the token, the library copy and everything worked
# out from it or from recently played. What the user made stays: tags,
# folders, rotation and albums saved in Bummer.
_SPOTIFY_DATA_TABLES = (
    "music_tokens",
    "library_cache",
    "library_snapshots",
    "library_changes",
    "play_history",
    "history_sync",
    "history_gaps",
    "deduped_albums",
)


@router.delete("/spotify-token")
def delete_spotify_token(
    user: dict = Depends(get_current_user),
):
    """Disconnect Spotify: delete the tokens and the user's Spotify data."""
    db = get_service_db()
    for table in _SPOTIFY_DATA_TABLES:
        db.table(table).delete().eq("user_id", user["user_id"]).execute()
    forget_spotify_token(user["user_id"])
    return {"status": "ok"}


@router.post("/refresh-spotify-token")
def refresh_spotify_token(
    user: dict = Depends(get_current_user),
):
    """Refresh Spotify access token server-side and return new access token."""
    db = get_service_db()
    # Trigger server-side refresh if token is expired
    get_spotify_for_user(user["user_id"], db)
    # Read the current token back
    result = (
        db.table("music_tokens")
        .select("access_token, expires_at")
        .eq("user_id", user["user_id"])
        .execute()
    )
    if not result.data:
        raise SpotifyReauthRequired("No Spotify credentials")
    token = result.data[0]
    return {"access_token": token["access_token"], "expires_at": token["expires_at"]}


@router.get("/spotify-status")
def spotify_status(
    user: dict = Depends(get_current_user),
):
    """Return whether the authenticated user has stored Spotify credentials."""
    db = get_service_db()
    result = (
        db.table("music_tokens")
        .select("client_id")
        .eq("user_id", user["user_id"])
        .execute()
    )
    if not result.data:
        return {"has_credentials": False, "client_id": None}
    return {
        "has_credentials": True,
        "client_id": result.data[0].get("client_id"),
    }


# Tables that store per-user rows keyed by a `user_id` column.
_USER_DATA_TABLES = (
    "music_tokens",
    "album_metadata",
    "collection_albums",
    "collections",
    "library_cache",
    "library_changes",
    "library_snapshots",
    "play_history",
    "deduped_albums",
    "label_aliases",
    # Deleting tags also removes their collection_tags rows (ON DELETE CASCADE).
    "tags",
    "onboarding_progress",
    "history_sync",
    "history_gaps",
    "user_albums",
)


@router.delete("/account")
@limiter.limit("3/hour")
def delete_account(
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Delete all data for the authenticated user and remove the auth user itself.

    Wipes rows across every user-owned table, then deletes the Supabase auth
    user. This is irreversible.
    """
    db = get_service_db()
    user_id = user["user_id"]

    for table in _USER_DATA_TABLES:
        db.table(table).delete().eq("user_id", user_id).execute()
    forget_spotify_token(user_id)

    # profiles table uses `id` (PK = auth.users.id) rather than `user_id`
    db.table("profiles").delete().eq("id", user_id).execute()

    # Finally remove the Supabase auth user record itself
    get_auth_admin().delete_user(user_id)

    return {"status": "ok"}
