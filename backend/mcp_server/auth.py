"""Access tokens for the MCP endpoint.

Tokens come from Supabase Auth's OAuth 2.1 server: standard Supabase JWTs
(signed with the project's keys, ``aud`` = ``authenticated``) that also carry
the ``client_id`` of the app the user approved. The server accepts only those:
a first-party session token (no ``client_id``) is refused, and the first-party
API refuses OAuth tokens in turn (auth_middleware.get_current_user), so each
token works in one place only.

Supabase can't yet bind a token to one resource (no RFC 8707 audience), so the
``client_id`` claim is what marks a token as issued for connected apps.

Revoking an app in Settings deletes its Supabase sessions, but an access token
stays valid until it expires (an hour). So the server also asks Supabase Auth
whether the token's session still exists, and caches a yes for a minute:
a revoked app loses access within a minute instead of an hour.
"""

import hashlib
import logging
import os
import threading
import time
from dataclasses import dataclass

import jwt as pyjwt

import auth_middleware
from db import _shared_http_client
from mcp_server.config import authorization_server

logger = logging.getLogger(__name__)

SESSION_CACHE_SECONDS = 60
_session_cache: dict[str, float] = {}
_cache_lock = threading.Lock()


@dataclass(frozen=True)
class McpPrincipal:
    user_id: str
    token: str
    client_id: str


class McpAuthError(Exception):
    def __init__(self, error: str, description: str, status: int = 401):
        super().__init__(description)
        self.error = error
        self.description = description
        self.status = status


def verify_mcp_token(authorization: str | None) -> McpPrincipal:
    if not authorization or not authorization.startswith("Bearer "):
        raise McpAuthError("invalid_request", "Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    try:
        signing_key = auth_middleware._get_jwks_client().get_signing_key_from_jwt(token)
        payload = pyjwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=authorization_server(),
            options={"require": ["exp", "sub", "iss"]},
        )
    except pyjwt.ExpiredSignatureError:
        raise McpAuthError("invalid_token", "Token expired")
    except pyjwt.InvalidTokenError:
        raise McpAuthError("invalid_token", "Invalid token")
    except Exception:  # noqa: BLE001 - JWKS fetch failure etc.
        logger.exception("MCP token verification failed")
        raise McpAuthError("invalid_token", "Token could not be verified")

    client_id = payload.get("client_id")
    if not client_id:
        raise McpAuthError(
            "invalid_token",
            "Connect through Bummer's connector sign-in, not a session token",
        )
    if payload.get("role") not in (None, "authenticated"):
        raise McpAuthError("invalid_token", "Invalid token role")
    if not session_alive(token):
        raise McpAuthError("invalid_token", "Access was revoked")
    return McpPrincipal(user_id=payload["sub"], token=token, client_id=str(client_id))


def _cache_key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def session_alive(token: str) -> bool:
    """True if Supabase Auth still has the token's session (not revoked)."""
    key = _cache_key(token)
    now = time.monotonic()
    with _cache_lock:
        expires = _session_cache.get(key)
        if expires and expires > now:
            return True
    try:
        res = _shared_http_client().get(
            f"{authorization_server()}/user",
            headers={
                "apikey": os.getenv("SUPABASE_ANON_KEY", ""),
                "Authorization": f"Bearer {token}",
            },
            timeout=10,
        )
    except Exception:  # noqa: BLE001
        logger.warning("MCP session check could not reach Supabase Auth")
        return False
    if res.status_code != 200:
        return False
    with _cache_lock:
        if len(_session_cache) > 5000:
            _session_cache.clear()
        _session_cache[key] = now + SESSION_CACHE_SECONDS
    return True


def clear_session_cache() -> None:
    with _cache_lock:
        _session_cache.clear()
