import os
import threading

import jwt as pyjwt
from fastapi import Depends, Header, HTTPException, Request
from jwt import PyJWKClient
from slowapi.util import get_remote_address

from db import Client, get_user_db

# Cache the JWKS client (fetches public keys from Supabase)
_jwks_client = None
_jwks_url = None


def _get_jwks_client():
    global _jwks_client, _jwks_url
    url = os.getenv("SUPABASE_URL")
    if not url:
        raise HTTPException(
            status_code=500, detail="Server misconfigured: missing SUPABASE_URL"
        )
    jwks_url = f"{url}/auth/v1/.well-known/jwks.json"
    if _jwks_client is None or _jwks_url != jwks_url:
        _jwks_client = PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)
        _jwks_url = jwks_url
    return _jwks_client


def prefetch_jwks() -> threading.Thread | None:
    """Fetch Supabase's signing keys in the background at cold start.

    The first authenticated request otherwise fetches them itself (a blocking
    HTTPS call inside an async dependency). Started at import, the fetch
    overlaps with loading the rest of the app. Failure is harmless: the first
    request fetches the keys as before.
    """
    if not os.getenv("SUPABASE_URL"):
        return None

    def _fetch():
        try:
            _get_jwks_client().get_jwk_set()
        except Exception:  # noqa: BLE001
            pass

    thread = threading.Thread(target=_fetch, name="jwks-prefetch", daemon=True)
    thread.start()
    return thread


def rate_limit_key(request: Request) -> str:
    """slowapi key: the signed-in user when known, else the client address.

    Keying on the user means people behind one address (or a proxy that
    hides the real client IP) don't share a limit (#318). get_current_user
    records the verified user id before a limited route body runs.
    """
    user_id = getattr(request.state, "user_id", None)
    if user_id:
        return f"user:{user_id}"
    return client_ip(request)


def client_ip(request: Request) -> str:
    """The visitor's IP address.

    On Vercel the socket address can be Vercel's own proxy, so every visitor
    would share one limit. Vercel overwrites X-Forwarded-For with the
    visitor's IP (a client can't set it), so there it is trusted. Anywhere
    else the header is whatever the client sent, and is ignored.
    """
    if os.getenv("VERCEL"):
        forwarded = request.headers.get("x-forwarded-for", "")
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    return get_remote_address(request)


async def get_current_user(
    request: Request = None,
    authorization: str | None = Header(default=None),
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")

    token = authorization.split(" ", 1)[1]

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
    except pyjwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing subject")
    # Tokens issued to connected apps (Supabase's OAuth 2.1 server, #453)
    # carry the app's client_id. They work only on the MCP endpoint, never on
    # the app's own API.
    if payload.get("client_id"):
        raise HTTPException(status_code=401, detail="Token is for connected apps only")

    if request is not None:
        request.state.user_id = user_id
    return {"user_id": user_id, "token": token}


async def get_authed_db(user: dict = Depends(get_current_user)) -> Client:
    """Returns a database client authenticated as the requesting user (RLS applies).

    Cheap per request: it shares the process-wide connection pool (see db.py)."""
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_ANON_KEY"):
        raise HTTPException(
            status_code=500,
            detail="Server misconfigured: missing Supabase credentials",
        )
    return get_user_db(user["token"])


# Start at import: auth_middleware is one of the first modules the app loads,
# so the fetch overlaps with importing the rest. Env vars come from Vercel
# (local dev loads .env later, so this is a no-op there).
prefetch_jwks()
