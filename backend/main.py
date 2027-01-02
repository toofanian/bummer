import logging
import os

import anyio.to_thread
import httpx
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from spotipy.exceptions import SpotifyException

from auth_middleware import rate_limit_key
from routers import (
    apple_music_auth,
    auth,
    auth_proxy,
    digest,
    export,
    feedback,
    folders,
    home,
    library,
    metadata,
    onboarding,
    playback,
    release_notes,
    saved_albums,
    startup,
    usage,
)
from spotify_client import (
    NoServiceConnected,
    SpotifyReauthRequired,
    forget_spotify_token,
    is_spotify_rate_limit,
)

load_dotenv()

logger = logging.getLogger(__name__)


class _SuppressPolling(logging.Filter):
    _noisy = {"/playback/state", "/health"}

    def filter(self, record):
        msg = record.getMessage()
        return not any(path in msg for path in self._noisy)


logging.getLogger("uvicorn.access").addFilter(_SuppressPolling())

limiter = Limiter(key_func=rate_limit_key)

# Interactive docs and the OpenAPI schema map every route; serve them only in
# local development, never on a Vercel deploy (preview, rc or production).
_docs_enabled = os.getenv("ENVIRONMENT") == "development" and not os.getenv(
    "VERCEL_ENV"
)
app = FastAPI(
    title="better-spotify-interface",
    docs_url="/docs" if _docs_enabled else None,
    redoc_url="/redoc" if _docs_enabled else None,
    openapi_url="/openapi.json" if _docs_enabled else None,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


# Every error answer carries a machine-readable `code` the frontend maps to a
# friendly message (frontend/src/errors.js). Raw upstream messages are logged,
# never returned.
def _error(status_code: int, code: str, detail: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code, content={"detail": detail, "code": code}
    )


def _spotify_unavailable() -> JSONResponse:
    return _error(
        502, "spotify_unavailable", "Spotify isn't responding. Try again shortly."
    )


@app.exception_handler(SpotifyException)
async def spotify_exception_handler(request, exc):
    if exc.http_status == 401:
        # Revoked or otherwise rejected access token: re-read it next time
        # instead of serving it from this instance's cache.
        user_id = getattr(request.state, "spotify_user_id", None)
        if user_id:
            forget_spotify_token(user_id)
    if is_spotify_rate_limit(exc):
        return _spotify_rate_limited_response(request, exc)
    logger.warning(
        "Spotify %s on %s %s: %s",
        exc.http_status,
        request.method,
        request.url.path,
        exc.msg,
    )
    if exc.http_status == 401:
        # Spotify rejected the access token (e.g. the user removed the app
        # from their Spotify account). Only reconnecting fixes it.
        return _error(
            401,
            SpotifyReauthRequired.code,
            "Spotify authorization expired. Reconnect.",
        )
    # 5xx, or spotipy's bare 429 after its 5xx retries ran out.
    if exc.http_status >= 500 or exc.http_status == 429:
        return _spotify_unavailable()
    return _error(502, "spotify_error", "Spotify API error")


@app.exception_handler(requests.RequestException)
async def spotify_network_error_handler(request, exc):
    # spotipy (and the token refresh) use requests; Supabase uses httpx.
    logger.warning(
        "Music service unreachable on %s %s: %r",
        request.method,
        request.url.path,
        exc,
    )
    return _spotify_unavailable()


@app.exception_handler(httpx.TransportError)
async def database_unreachable_handler(request, exc):
    logger.error(
        "Database unreachable on %s %s: %r", request.method, request.url.path, exc
    )
    return _error(
        503, "database_unavailable", "Bummer can't reach its database right now."
    )


def _seconds(value: str | None) -> int | None:
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


def _spotify_rate_limited_response(request, exc):
    quota = exc.reason == "QUOTA_EXCEEDED"
    retry_after = (exc.headers or {}).get("Retry-After")
    logger.warning(
        "Spotify 429 reason=%s retry_after=%s on %s %s",
        exc.reason,
        retry_after,
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=503,
        content={
            "detail": "Spotify is rate-limiting requests. Try again later.",
            "code": "spotify_quota_exceeded" if quota else "spotify_rate_limited",
            # Also in the body: Retry-After isn't readable cross-origin without
            # an Access-Control-Expose-Headers entry.
            "retry_after": _seconds(retry_after),
        },
        headers={"Retry-After": retry_after} if retry_after else None,
    )


@app.exception_handler(NoServiceConnected)
@app.exception_handler(SpotifyReauthRequired)
async def spotify_reauth_required_handler(request, exc):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
    )


# Sync routes run in anyio's worker threads, 40 by default. When Spotify is
# slow, Spotify-backed requests took all 40 and routes that never call it
# (Home, Digest) queued behind them for 30-55 s in the load test (#534).
# The threads mostly wait on the network, so allow more. Set on the first
# request of each event loop: Vercel's ASGI shim may not run lifespan events.
WORKER_THREADS = 100


@app.middleware("http")
async def widen_thread_pool(request: Request, call_next):
    limiter = anyio.to_thread.current_default_thread_limiter()
    if limiter.total_tokens < WORKER_THREADS:
        limiter.total_tokens = WORKER_THREADS
    return await call_next(request)


@app.middleware("http")
async def unhandled_error_middleware(request: Request, call_next):
    # Registered before CORSMiddleware, so it sits inside it: an unhandled
    # exception becomes a JSON 500 that still gets CORS headers. Without this
    # the browser sees a bare 500 with no CORS headers and reports a CORS error.
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return _error(500, "server_error", "Something went wrong on our end.")


origins_raw = os.getenv("ALLOWED_ORIGINS", "")
if os.getenv("ENVIRONMENT") == "production" and not origins_raw:
    raise RuntimeError("ALLOWED_ORIGINS must be set in production")
origins = [o.strip() for o in origins_raw.split(",") if o.strip()] or [
    "http://localhost:5173"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(auth.router)
app.include_router(auth_proxy.router)
app.include_router(apple_music_auth.router)
app.include_router(home.router)
app.include_router(library.router)
app.include_router(saved_albums.router)
app.include_router(metadata.router)
app.include_router(playback.router)
app.include_router(digest.router)
app.include_router(export.router)
app.include_router(folders.router)
app.include_router(onboarding.router)
app.include_router(startup.router)
app.include_router(release_notes.router)
app.include_router(feedback.router)
app.include_router(usage.router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "sha": os.environ.get("VERCEL_GIT_COMMIT_SHA", "unknown"),
    }
