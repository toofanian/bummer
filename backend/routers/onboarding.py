"""Onboarding wizard support (#239).

New users connect Bummer to their own Spotify developer app. These endpoints
help the wizard keep people from dropping out at that step:

- ``POST /onboarding/check-client-id`` asks Spotify whether a Client ID exists
  and has Bummer's redirect URI registered, *before* the user is sent to
  Spotify (where a mistake leaves them on Spotify's error page).
- ``GET /onboarding/test-connection`` makes one real API call with the stored
  token, which is the only way to catch an account that Spotify won't serve.
- ``/onboarding/progress`` saves which step the user is on, so they can leave
  and come back, also on another device.

The Client ID is not a secret (the PKCE flow puts it in the authorize URL),
but it is still never logged. Bummer never asks for the Client secret.
"""

import logging
import re
from datetime import datetime, timezone
from typing import Literal

import requests
import spotipy
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from slowapi import Limiter

from auth_middleware import get_current_user, rate_limit_key
from db import get_service_db
from routers.auth_proxy import _SPOTIFY_SCOPES
from spotify_client import get_spotify_for_user, is_spotify_rate_limit

logger = logging.getLogger(__name__)

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

_AUTHORIZE_URL = "https://accounts.spotify.com/authorize"

CLIENT_ID_RE = re.compile(r"^[0-9a-f]{32}$")

# Only Bummer's own callback URLs may be checked, so this endpoint can't be
# used to probe arbitrary redirect URIs against Spotify.
_REDIRECT_URI_RE = re.compile(
    r"^(?:"
    r"https://(?:[a-z0-9-]+\.)?thedeathofshuffle\.com"
    r"|http://(?:127\.0\.0\.1|localhost):\d{2,5}"
    r")(?:/auth/spotify/callback|/api/auth/callback-proxy)$"
)

# A syntactically valid PKCE challenge. The check never completes the flow,
# so the matching verifier is not needed.
_DUMMY_CHALLENGE = "A" * 43

Step = Literal[
    # "create" replaced details/redirect/save and "test" went (#433); the old
    # names stay for clients that have not updated yet.
    "why",
    "login",
    "create",
    "details",
    "redirect",
    "save",
    "client_id",
    "connect",
    "test",
]


def _validate_client_id(value: str) -> str:
    if not CLIENT_ID_RE.match(value):
        raise ValueError("Client ID must be 32 lowercase hex characters")
    return value


class CheckClientIdRequest(BaseModel):
    client_id: str
    redirect_uri: str

    _client_id = field_validator("client_id")(_validate_client_id)

    @field_validator("redirect_uri")
    @classmethod
    def _bummer_redirect_only(cls, value: str) -> str:
        if not _REDIRECT_URI_RE.match(value):
            raise ValueError("Not a Bummer redirect URI")
        return value


class ProgressRequest(BaseModel):
    step: Step
    client_id: str | None = Field(default=None)

    @field_validator("client_id")
    @classmethod
    def _client_id_format(cls, value: str | None) -> str | None:
        return None if value is None else _validate_client_id(value)


def classify_authorize_response(status_code: int, body: str) -> str:
    """Map Spotify's answer to an authorize request onto a wizard status.

    A known client with a registered redirect URI is sent on to the login or
    consent page (a 3xx). Otherwise Spotify renders an error page that names
    the problem (INVALID_CLIENT: Invalid client / Invalid redirect URI).
    Anything else is reported as unverified, so the wizard lets the user go on.
    """
    if 300 <= status_code < 400:
        return "ok"
    text = body.lower()
    if "redirect uri" in text or "redirect_uri" in text:
        return "redirect_mismatch"
    if "invalid client" in text or "invalid_client" in text:
        return "invalid_client"
    return "unverified"


@router.post("/check-client-id")
@limiter.limit("20/minute")
def check_client_id(
    request: Request,
    body: CheckClientIdRequest,
    user: dict = Depends(get_current_user),
):
    try:
        response = requests.get(
            _AUTHORIZE_URL,
            params={
                "client_id": body.client_id,
                "response_type": "code",
                "redirect_uri": body.redirect_uri,
                "scope": _SPOTIFY_SCOPES,
                "code_challenge_method": "S256",
                "code_challenge": _DUMMY_CHALLENGE,
            },
            allow_redirects=False,
            timeout=8,
        )
    except requests.RequestException as exc:
        # The exception text can contain the request URL (and so the Client
        # ID); log only its type.
        logger.warning(
            "Client ID check could not reach Spotify for user %s: %s",
            user["user_id"],
            type(exc).__name__,
        )
        return {"status": "unverified"}
    status = classify_authorize_response(response.status_code, response.text or "")
    if status == "unverified":
        logger.warning(
            "Client ID check got an unexpected answer from Spotify for user %s: %s",
            user["user_id"],
            response.status_code,
        )
    return {"status": status}


@router.get("/test-connection")
def test_connection(user: dict = Depends(get_current_user)):
    db = get_service_db()
    sp = get_spotify_for_user(user["user_id"], db)
    try:
        profile = sp.current_user()
        albums = sp.current_user_saved_albums(limit=1)
    except spotipy.SpotifyException as exc:
        if is_spotify_rate_limit(exc):
            raise
        logger.warning(
            "Spotify connection test failed for user %s: %s",
            user["user_id"],
            exc.http_status,
        )
        if exc.http_status == 403:
            return {"ok": False, "code": "account_not_allowed"}
        return {"ok": False, "code": "spotify_error"}
    except requests.RequestException as exc:
        logger.warning(
            "Spotify connection test failed for user %s: %s",
            user["user_id"],
            type(exc).__name__,
        )
        return {"ok": False, "code": "spotify_error"}
    return {
        "ok": True,
        "display_name": profile.get("display_name") or profile.get("id"),
        "saved_albums": albums.get("total", 0),
    }


_EMPTY_PROGRESS = {"step": None, "client_id": None, "updated_at": None}


@router.get("/progress")
def get_progress(user: dict = Depends(get_current_user)):
    db = get_service_db()
    try:
        result = (
            db.table("onboarding_progress")
            .select("step, client_id, updated_at")
            .eq("user_id", user["user_id"])
            .execute()
        )
    except Exception as exc:  # table missing until the migration is applied
        logger.warning("Could not read onboarding progress: %s", type(exc).__name__)
        return dict(_EMPTY_PROGRESS)
    if not result.data:
        return dict(_EMPTY_PROGRESS)
    row = result.data[0]
    return {k: row.get(k) for k in _EMPTY_PROGRESS}


@router.put("/progress")
def put_progress(body: ProgressRequest, user: dict = Depends(get_current_user)):
    db = get_service_db()
    try:
        db.table("onboarding_progress").upsert(
            {
                "user_id": user["user_id"],
                "step": body.step,
                "client_id": body.client_id,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        ).execute()
    except Exception as exc:  # table missing until the migration is applied
        logger.warning("Could not save onboarding progress: %s", type(exc).__name__)
        return {"saved": False}
    return {"saved": True}


@router.delete("/progress")
def delete_progress(user: dict = Depends(get_current_user)):
    db = get_service_db()
    try:
        db.table("onboarding_progress").delete().eq(
            "user_id", user["user_id"]
        ).execute()
    except Exception as exc:
        logger.warning("Could not clear onboarding progress: %s", type(exc).__name__)
    return {"status": "ok"}
