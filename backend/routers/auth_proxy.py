"""Spotify OAuth callback proxy for Vercel preview deploys.

Allows preview deploys (with dynamic URLs) to use real Spotify authentication
by routing OAuth through the prod domain's stable redirect URI.
"""

import base64
import hashlib
import hmac as hmac_mod
import json
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlparse

import requests
from fastapi import APIRouter, Cookie, Form, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from slowapi import Limiter

from auth_middleware import rate_limit_key
from crypto import encrypt_token
from db import get_service_db
from spotify_client import forget_spotify_token

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(prefix="/auth", tags=["auth"])

# Spotify scopes needed for Bummer
_SPOTIFY_SCOPES = (
    "user-library-read "
    # Saving and removing albums in Bummer does it in Spotify too (#397).
    "user-library-modify "
    "user-read-playback-state "
    "user-modify-playback-state "
    "user-read-currently-playing "
    # Album plays are counted from the listening history (#419).
    "user-read-recently-played"
)

# Only allow Vercel preview deploy origins of the bummer project:
# bummer-<hash>-<team>.vercel.app and bummer-git-<branch>-<team>.vercel.app.
_ORIGIN_RE = re.compile(
    r"^https://bummer-(git-)?[a-z0-9-]+-toofanians-projects\.vercel\.app$"
)

# HttpOnly cookie that binds the callback to the browser that started the
# flow (issue #238). Without it, anyone could start the flow on their own
# account and send the Spotify authorize link to someone else: the victim's
# Spotify tokens would be saved on the attacker's account. The cookie also
# carries the PKCE verifier, so it never travels in a URL.
_BINDING_COOKIE = "bummer_spotify_proxy"
_FLOW_TTL_SECONDS = 600


def _get_proxy_config() -> tuple[str, str]:
    """Return (secret, redirect_uri) or raise 501 if not configured."""
    secret = os.getenv("SPOTIFY_PROXY_SECRET", "")
    redirect_uri = os.getenv("SPOTIFY_PROXY_REDIRECT_URI", "")
    if not secret or not redirect_uri:
        raise HTTPException(status_code=501, detail="Spotify proxy not configured")
    return secret, redirect_uri


def _validate_origin(origin: str) -> None:
    """Raise 400 if origin doesn't match the allowed pattern."""
    if not _ORIGIN_RE.match(origin):
        raise HTTPException(status_code=400, detail="Invalid origin")


def _b64url_encode(data: bytes) -> str:
    """Base64url encode without padding."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64url_decode(s: str) -> bytes:
    """Base64url decode with padding restoration."""
    padding = 4 - len(s) % 4
    if padding != 4:
        s += "=" * padding
    return base64.urlsafe_b64decode(s)


def _sign_state(payload_dict: dict, secret: str) -> str:
    """JSON-serialize, HMAC-sign, and encode state as base64url.sig."""
    payload_json = json.dumps(payload_dict, separators=(",", ":"), sort_keys=True)
    payload_b64 = _b64url_encode(payload_json.encode())
    sig = hmac_mod.new(
        secret.encode(), payload_json.encode(), hashlib.sha256
    ).hexdigest()
    return f"{payload_b64}.{sig}"


def _unsign(value: str, secret: str, kind: str) -> dict:
    """Decode and verify a value made by _sign_state. Returns the payload dict."""
    parts = value.split(".", 1)
    if len(parts) != 2:
        raise HTTPException(status_code=400, detail=f"Malformed {kind}")

    payload_b64, sig_hex = parts
    try:
        payload_json = _b64url_decode(payload_b64).decode()
        payload = json.loads(payload_json)
    except Exception:
        raise HTTPException(status_code=400, detail=f"Malformed {kind} payload")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail=f"Malformed {kind} payload")

    # Recompute HMAC and compare constant-time
    expected_sig = hmac_mod.new(
        secret.encode(), payload_json.encode(), hashlib.sha256
    ).hexdigest()
    if not hmac_mod.compare_digest(sig_hex, expected_sig):
        raise HTTPException(status_code=400, detail=f"Invalid {kind} signature")

    if payload.get("kind") not in (None, kind):
        raise HTTPException(status_code=400, detail=f"Invalid {kind}")

    # Check timestamp freshness (10 min window)
    ts = payload.get("ts", 0)
    if not isinstance(ts, (int, float)) or abs(time.time() - ts) > _FLOW_TTL_SECONDS:
        raise HTTPException(status_code=400, detail=f"{kind.capitalize()} expired")
    return payload


def _verify_state(state: str, secret: str) -> dict:
    """Decode and verify a signed state string. Returns the payload dict."""
    payload = _unsign(state, secret, "state")

    # Validate origin in payload
    origin = payload.get("origin", "")
    _validate_origin(origin)

    return payload


def _cookie_path(redirect_uri: str) -> str:
    return urlparse(redirect_uri).path or "/"


def _cookie_domain(request_host: str, redirect_uri: str) -> str | None:
    """Domain for the binding cookie, so the callback host receives it.

    The form posts to VITE_PROD_ORIGIN while Spotify redirects to
    SPOTIFY_PROXY_REDIRECT_URI. When those hosts differ but one is a
    subdomain of the other (thedeathofshuffle.com vs app.thedeathofshuffle.com),
    scope the cookie to the shorter one. Otherwise keep it host-only.
    """
    callback_host = (urlparse(redirect_uri).hostname or "").lower()
    request_host = request_host.split(":", 1)[0].lower()
    if not callback_host or not request_host or callback_host == request_host:
        return None
    if callback_host.endswith("." + request_host):
        return request_host
    if request_host.endswith("." + callback_host):
        return callback_host
    return None


def verify_supabase_jwt(token: str) -> str:
    """Verify a Supabase JWT and return the user_id (sub claim).

    Reuses the JWKS client from auth_middleware.
    """
    import jwt as pyjwt

    from auth_middleware import _get_jwks_client

    try:
        jwks_client = _get_jwks_client()
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        payload = pyjwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256"],
            audience="authenticated",
        )
    except pyjwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing subject")
    return user_id


# ---------------------------------------------------------------------------
# Endpoint 1: POST /auth/preview-login (M1: token in POST body, not URL)
# ---------------------------------------------------------------------------


@router.post("/preview-login")
@limiter.limit("5/minute")
async def preview_login(
    request: Request,
    origin: str = Form(...),
    client_id: str = Form(..., min_length=1, max_length=64, pattern=r"^[A-Za-z0-9]+$"),
    supabase_token: str = Form(...),
):
    """Initiate Spotify OAuth for a preview deploy.

    Accepts parameters via POST form body (not query params) to keep the
    supabase_token out of URLs/logs. Submitted via hidden HTML form from
    the frontend, so returns a redirect (not JSON).
    """
    secret, redirect_uri = _get_proxy_config()

    _validate_origin(origin)

    # Login CSRF (#318): a page on another site could auto-submit this form
    # with the attacker's Supabase token, so the victim's browser starts the
    # flow and the victim's Spotify tokens land on the attacker's account.
    # Browsers always send Origin on a cross-site form POST, so it must be
    # the preview that the flow returns to.
    sent_origin = request.headers.get("origin")
    if sent_origin is not None and sent_origin != origin:
        raise HTTPException(status_code=403, detail="Origin mismatch")

    # Verify the Supabase JWT to get the user_id
    try:
        user_id = verify_supabase_jwt(supabase_token)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Supabase token")

    # Generate PKCE
    verifier_bytes = secrets.token_bytes(64)
    verifier = _b64url_encode(verifier_bytes)
    challenge = _b64url_encode(hashlib.sha256(verifier.encode()).digest())

    # Build signed state. It travels through Spotify and the browser's URL
    # bar, so the verifier goes in the HttpOnly binding cookie instead.
    nonce = secrets.token_urlsafe(32)
    now = int(time.time())
    state_payload = {
        "kind": "state",
        "origin": origin,
        "user_id": user_id,
        "client_id": client_id,
        "nonce": nonce,
        "ts": now,
    }
    state = _sign_state(state_payload, secret)
    binding = _sign_state(
        {"kind": "binding", "nonce": nonce, "verifier": verifier, "ts": now},
        secret,
    )

    # Build Spotify authorize URL
    params = {
        "client_id": client_id,
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "scope": _SPOTIFY_SCOPES,
        "code_challenge_method": "S256",
        "code_challenge": challenge,
        "state": state,
    }
    spotify_url = f"https://accounts.spotify.com/authorize?{urlencode(params)}"
    response = RedirectResponse(url=spotify_url, status_code=302)
    response.set_cookie(
        _BINDING_COOKIE,
        binding,
        max_age=_FLOW_TTL_SECONDS,
        path=_cookie_path(redirect_uri),
        domain=_cookie_domain(request.url.hostname or "", redirect_uri),
        secure=True,
        httponly=True,
        # Lax: sent on Spotify's top-level redirect back to the callback.
        samesite="lax",
    )
    return response


# ---------------------------------------------------------------------------
# Endpoint 2: GET /auth/callback-proxy
# ---------------------------------------------------------------------------


@router.get("/callback-proxy")
@limiter.limit("10/minute")
async def callback_proxy(
    request: Request,
    code: str | None = Query(default=None),
    state: str = Query(...),
    error: str | None = Query(default=None),
    binding_cookie: str | None = Cookie(default=None, alias=_BINDING_COOKIE),
):
    """Receive Spotify's OAuth callback, exchange code for tokens, redirect to preview."""
    secret, redirect_uri = _get_proxy_config()

    payload = _verify_state(state, secret)
    origin = payload["origin"]

    # Only the browser that started this flow holds the matching cookie.
    if not binding_cookie:
        raise HTTPException(status_code=400, detail="Login session not found")
    binding = _unsign(binding_cookie, secret, "binding")
    nonce = payload.get("nonce")
    if (
        binding.get("kind") != "binding"
        or not isinstance(nonce, str)
        or not hmac_mod.compare_digest(str(binding.get("nonce", "")), nonce)
    ):
        raise HTTPException(status_code=400, detail="Login session mismatch")

    def _redirect(url: str) -> RedirectResponse:
        response = RedirectResponse(url=url, status_code=302)
        response.delete_cookie(
            _BINDING_COOKIE,
            path=_cookie_path(redirect_uri),
            domain=_cookie_domain(request.url.hostname or "", redirect_uri),
            secure=True,
            httponly=True,
            samesite="lax",
        )
        return response

    # Handle Spotify error
    if error:
        return _redirect(f"{origin}/?{urlencode({'spotify_error': error})}")

    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")

    # Exchange code for tokens
    token_response = requests.post(
        "https://accounts.spotify.com/api/token",
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": payload["client_id"],
            "code_verifier": binding["verifier"],
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=10,
    )
    try:
        token_response.raise_for_status()
    except requests.HTTPError:
        raise HTTPException(status_code=502, detail="Spotify token exchange failed")
    tokens = token_response.json()

    # Store tokens in Supabase
    now = datetime.now(timezone.utc)
    db = get_service_db()
    db.table("music_tokens").upsert(
        {
            "user_id": payload["user_id"],
            "access_token": tokens["access_token"],
            "refresh_token": encrypt_token(tokens["refresh_token"]),
            "expires_at": (now + timedelta(seconds=tokens["expires_in"])).isoformat(),
            "client_id": payload["client_id"],
            "updated_at": now.isoformat(),
        }
    ).execute()
    forget_spotify_token(payload["user_id"])

    # Redirect back to preview
    return _redirect(f"{origin}/auth/spotify/callback?proxy_success=true")
