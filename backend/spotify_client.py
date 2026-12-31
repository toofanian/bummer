import logging
import threading
from datetime import datetime, timedelta, timezone

import requests
import spotipy
from fastapi import Depends, HTTPException, Request
from urllib3.util.retry import Retry

from auth_middleware import get_current_user
from crypto import TokenDecryptError, decrypt_token, encrypt_token
from db import Client, get_service_db

logger = logging.getLogger(__name__)


def is_spotify_rate_limit(exc: spotipy.exceptions.SpotifyException) -> bool:
    """A real Spotify 429 (quota or burst limit).

    spotipy also raises http_status=429 (no reason, no headers) when it runs
    out of retries on 5xx responses. A real Spotify 429 carries a reason or
    a Retry-After header.
    """
    return exc.http_status == 429 and (
        exc.reason == "QUOTA_EXCEEDED" or "Retry-After" in (exc.headers or {})
    )


_TOKEN_COLUMNS = "access_token, refresh_token, client_id, expires_at"

# spotipy retries 429s by default, sleeping out Retry-After with no cap. A
# QUOTA_EXCEEDED 429 won't clear in seconds, so retrying only adds latency (and
# can hold a serverless function open until it times out). Let 429s through to
# the handler in main.py, which answers 503 with a code the frontend backs off on.
_RETRY_STATUSES = (500, 502, 503, 504)

# How long a warm instance reuses a user's access token without re-reading
# music_tokens. Access tokens stay valid at Spotify for their full hour; the
# TTL only bounds how long a reconnect or disconnect handled by *another*
# instance goes unnoticed here (this instance forgets immediately).
TOKEN_CACHE_TTL = timedelta(minutes=10)
_REFRESH_MARGIN = timedelta(minutes=5)

# user_id -> (access_token, reuse_until)
_token_cache: dict[str, tuple[str, datetime]] = {}

_session: requests.Session | None = None
_session_lock = threading.Lock()

# Per-user lock for token refresh to prevent concurrent refresh races
_refresh_locks: dict[str, threading.Lock] = {}
_locks_lock = threading.Lock()


class SpotifyReauthRequired(HTTPException):
    """The user has no usable Spotify credentials and must reconnect.

    Returned by the API as 401 with ``code: spotify_reauth_required`` (see the
    handler in main.py) so the frontend can route into the connect flow.
    """

    code = "spotify_reauth_required"

    def __init__(self, detail: str = "Spotify authorization expired. Reconnect."):
        super().__init__(status_code=401, detail=detail)


class NoServiceConnected(HTTPException):
    """The user has connected no streaming service (#397).

    A normal state, not an error: the frontend doesn't call Spotify-backed
    routes then, and quietly ignores this 409 if one slips through.
    """

    code = "no_service"

    def __init__(self, detail: str = "No streaming service connected."):
        super().__init__(status_code=409, detail=detail)


def _get_refresh_lock(user_id: str) -> threading.Lock:
    with _locks_lock:
        if user_id not in _refresh_locks:
            _refresh_locks[user_id] = threading.Lock()
        return _refresh_locks[user_id]


def _decrypt_refresh_token(user_id: str, stored: str) -> str:
    try:
        return decrypt_token(stored)
    except TokenDecryptError:
        logger.error(
            "Cannot decrypt music_tokens.refresh_token for user %s; "
            "check TOKEN_ENCRYPTION_KEY",
            user_id,
        )
        raise


def _now() -> datetime:
    return datetime.now(timezone.utc)


def forget_spotify_token(user_id: str) -> None:
    """Drop this instance's cached access token for the user. Call it after
    any write to their music_tokens row and on a Spotify 401."""
    _token_cache.pop(user_id, None)


def clear_token_cache() -> None:
    _token_cache.clear()


def _remember_token(user_id: str, access_token: str, expires_at: datetime) -> None:
    reuse_until = min(_now() + TOKEN_CACHE_TTL, expires_at - _REFRESH_MARGIN)
    if reuse_until > _now():
        _token_cache[user_id] = (access_token, reuse_until)


def _cached_token(user_id: str) -> str | None:
    entry = _token_cache.get(user_id)
    if entry is None:
        return None
    access_token, reuse_until = entry
    if _now() >= reuse_until:
        _token_cache.pop(user_id, None)
        return None
    return access_token


def _shared_session() -> requests.Session:
    """One requests.Session per process, so Spotify API calls reuse warm
    connections instead of a new TLS handshake per request. Mounts the same
    retry policy spotipy builds for its own per-client sessions."""
    global _session
    if _session is None:
        with _session_lock:
            if _session is None:
                session = requests.Session()
                retry = Retry(
                    total=spotipy.Spotify.max_retries,
                    connect=None,
                    read=False,
                    allowed_methods=frozenset(["GET", "POST", "PUT", "DELETE"]),
                    status=spotipy.Spotify.max_retries,
                    backoff_factor=0.3,
                    status_forcelist=_RETRY_STATUSES,
                )
                adapter = requests.adapters.HTTPAdapter(
                    max_retries=retry, pool_maxsize=20
                )
                session.mount("http://", adapter)
                session.mount("https://", adapter)
                _session = session
    return _session


class _PooledSpotify(spotipy.Spotify):
    # spotipy.Spotify.__del__ closes its session; this one is shared.
    def __del__(self):
        pass


def _spotify_client(access_token: str) -> spotipy.Spotify:
    return _PooledSpotify(
        auth=access_token,
        requests_session=_shared_session(),
        status_forcelist=_RETRY_STATUSES,
    )


def _parse_expires_at(value: str) -> datetime:
    expires_at = datetime.fromisoformat(value)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at


def get_spotify_for_user(user_id: str, db: Client) -> spotipy.Spotify:
    cached = _cached_token(user_id)
    if cached is not None:
        return _spotify_client(cached)

    result = (
        db.table("music_tokens").select(_TOKEN_COLUMNS).eq("user_id", user_id).execute()
    )
    if not result.data:
        raise NoServiceConnected()
    token_data = result.data[0]

    # The refresh token is only decrypted when a refresh is due (below), so a
    # fresh access token keeps working even if the key is unavailable.
    expires_at = _parse_expires_at(token_data["expires_at"])
    if _now() > expires_at - _REFRESH_MARGIN:
        lock = _get_refresh_lock(user_id)
        with lock:
            # Re-fetch inside lock — another thread may have already refreshed
            result = (
                db.table("music_tokens")
                .select(_TOKEN_COLUMNS)
                .eq("user_id", user_id)
                .execute()
            )
            token_data = result.data[0]
            stored_refresh_token = token_data["refresh_token"]
            token_data["refresh_token"] = _decrypt_refresh_token(
                user_id, stored_refresh_token
            )
            expires_at = _parse_expires_at(token_data["expires_at"])
            if _now() > expires_at - _REFRESH_MARGIN:
                token_data = _refresh_token(
                    user_id, token_data, db, stored_refresh_token
                )
                expires_at = _parse_expires_at(token_data["expires_at"])
    _remember_token(user_id, token_data["access_token"], expires_at)
    return _spotify_client(token_data["access_token"])


def _session_expired() -> HTTPException:
    # A refresh failure that is not invalid_grant keeps the row. Surface it as
    # 401 so the frontend can prompt a reconnect; an uncaught HTTPError becomes
    # a 500 without CORS headers.
    return HTTPException(
        status_code=401, detail="Spotify session expired. Reconnect Spotify."
    )


def _spotify_error_code(response: requests.Response) -> str | None:
    try:
        body = response.json()
    except ValueError:
        return None
    return body.get("error") if isinstance(body, dict) else None


def _discard_dead_token(user_id: str, db: Client, stored_refresh_token: str) -> dict:
    """Delete the row whose refresh token Spotify rejected, then demand re-auth.

    The delete is scoped to the rejected token: the lock above is per process,
    so another instance may have rotated the token since we read it. In that
    case nothing is deleted and the row it wrote is returned instead.
    """
    deleted = (
        db.table("music_tokens")
        .delete()
        .eq("user_id", user_id)
        .eq("refresh_token", stored_refresh_token)
        .execute()
    )
    forget_spotify_token(user_id)
    if not deleted.data:
        current = (
            db.table("music_tokens")
            .select(_TOKEN_COLUMNS)
            .eq("user_id", user_id)
            .execute()
        )
        if current.data:
            return current.data[0]
    raise SpotifyReauthRequired()


def _refresh_token(
    user_id: str, token_data: dict, db: Client, stored_refresh_token: str
) -> dict:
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
    except requests.RequestException as exc:
        logger.warning("Spotify token refresh failed for user %s: %s", user_id, exc)
        raise _session_expired() from exc
    if not response.ok:
        logger.error(
            "Spotify token refresh failed for user %s: %s %s",
            user_id,
            response.status_code,
            response.text[:500],
        )
        # Refresh tokens expire 6 months after authorization; Spotify answers
        # 400 invalid_grant and the user has to go through authorization again.
        if (
            response.status_code == 400
            and _spotify_error_code(response) == "invalid_grant"
        ):
            return _discard_dead_token(user_id, db, stored_refresh_token)
        raise _session_expired()
    new_tokens = response.json()
    updated = {
        "access_token": new_tokens["access_token"],
        "expires_at": (
            _now() + timedelta(seconds=new_tokens["expires_in"])
        ).isoformat(),
        "updated_at": _now().isoformat(),
    }
    if "refresh_token" in new_tokens:
        updated["refresh_token"] = encrypt_token(new_tokens["refresh_token"])
    db.table("music_tokens").update(updated).eq("user_id", user_id).execute()
    return {**token_data, **updated}


def get_user_spotify(
    request: Request,
    user: dict = Depends(get_current_user),
) -> spotipy.Spotify:
    # A plain def on purpose: the token lookup (and refresh) block, so FastAPI
    # runs this in its threadpool instead of stalling the event loop (#232).
    # The exception handler in main.py reads this to forget the cached token
    # when Spotify answers 401.
    request.state.spotify_user_id = user["user_id"]
    db = get_service_db()
    return get_spotify_for_user(user["user_id"], db)


def get_optional_user_spotify(
    request: Request,
    user: dict = Depends(get_current_user),
) -> spotipy.Spotify | None:
    """Like get_user_spotify, but None when no service is connected (#397),
    for routes that work without one and only use Spotify to fill gaps."""
    try:
        return get_user_spotify(request, user)
    except NoServiceConnected:
        return None


# Keep get_spotify as an alias so existing routers/tests continue to work during migration
get_spotify = get_user_spotify
