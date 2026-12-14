import logging
import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from spotipy.exceptions import SpotifyException

from routers import (
    apple_music_auth,
    auth,
    auth_proxy,
    digest,
    export,
    home,
    library,
    metadata,
    playback,
    tags,
)
from spotify_client import (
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

limiter = Limiter(key_func=get_remote_address)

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
    return JSONResponse(status_code=502, content={"detail": "Spotify API error"})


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


@app.exception_handler(SpotifyReauthRequired)
async def spotify_reauth_required_handler(request, exc):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
    )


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
app.include_router(metadata.router)
app.include_router(playback.router)
app.include_router(digest.router)
app.include_router(export.router)
app.include_router(tags.router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "sha": os.environ.get("VERCEL_GIT_COMMIT_SHA", "unknown"),
    }
