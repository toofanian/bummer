import logging
import threading
from datetime import datetime, timedelta, timezone

import requests
import spotipy
from fastapi import Depends, HTTPException
from supabase import Client

from auth_middleware import get_current_user
from crypto import decrypt_token, encrypt_token
from db import get_service_db

logger = logging.getLogger(__name__)

SCOPES = [
    "user-library-read",
    "user-read-playback-state",
    "user-modify-playback-state",
    "user-read-currently-playing",
]

# Per-user lock for token refresh to prevent concurrent refresh races
_refresh_locks: dict[str, threading.Lock] = {}
_locks_lock = threading.Lock()


def _get_refresh_lock(user_id: str) -> threading.Lock:
    with _locks_lock:
        if user_id not in _refresh_locks:
            _refresh_locks[user_id] = threading.Lock()
        return _refresh_locks[user_id]


def get_spotify_for_user(user_id: str, db: Client) -> spotipy.Spotify:
    result = (
        db.table("music_tokens")
        .select("access_token, refresh_token, client_id, expires_at")
        .eq("user_id", user_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(
            status_code=401,
            detail="No Spotify credentials found. Complete onboarding first.",
        )
    token_data = result.data[0]

    # Decrypt refresh token from DB
    token_data["refresh_token"] = decrypt_token(token_data["refresh_token"])

    expires_at = datetime.fromisoformat(token_data["expires_at"])
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expires_at - timedelta(minutes=5):
        lock = _get_refresh_lock(user_id)
        with lock:
            # Re-fetch inside lock — another thread may have already refreshed
            result = (
                db.table("music_tokens")
                .select("access_token, refresh_token, client_id, expires_at")
                .eq("user_id", user_id)
                .execute()
            )
            token_data = result.data[0]
            token_data["refresh_token"] = decrypt_token(token_data["refresh_token"])
            expires_at = datetime.fromisoformat(token_data["expires_at"])
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if datetime.now(timezone.utc) > expires_at - timedelta(minutes=5):
                token_data = _refresh_token(user_id, token_data, db)
    return spotipy.Spotify(auth=token_data["access_token"])


def _refresh_token(user_id: str, token_data: dict, db: Client) -> dict:
    try:
        response = requests.post(
            "https://accounts.spotify.com/api/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": token_data["refresh_token"],
                "client_id": token_data["client_id"],
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=10,
        )
        response.raise_for_status()
    except requests.RequestException as exc:
        # Surface as 401 so the frontend can prompt a reconnect; an uncaught
        # HTTPError becomes a 500 without CORS headers.
        logger.warning("Spotify token refresh failed for user %s: %s", user_id, exc)
        raise HTTPException(
            status_code=401,
            detail="Spotify session expired. Reconnect Spotify.",
        ) from exc
    new_tokens = response.json()
    updated = {
        "access_token": new_tokens["access_token"],
        "expires_at": (
            datetime.now(timezone.utc) + timedelta(seconds=new_tokens["expires_in"])
        ).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if "refresh_token" in new_tokens:
        updated["refresh_token"] = encrypt_token(new_tokens["refresh_token"])
    db.table("music_tokens").update(updated).eq("user_id", user_id).execute()
    return {**token_data, **updated}


async def get_user_spotify(
    user: dict = Depends(get_current_user),
) -> spotipy.Spotify:
    db = get_service_db()
    return get_spotify_for_user(user["user_id"], db)


# Keep get_spotify as an alias so existing routers/tests continue to work during migration
get_spotify = get_user_spotify
