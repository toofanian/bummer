"""Switches and URLs for the MCP server. Everything defaults to off."""

import os

from fastapi import Request


def mcp_enabled() -> bool:
    """The whole feature: MCP endpoint, discovery and the change-log routes."""
    return os.getenv("MCP_ENABLED", "").strip().lower() == "true"


def spotify_content_allowed() -> bool:
    """Whether albums and plays that came from Spotify may be sent to the AI.

    Off by default: Spotify's Developer Policy (III.14) and Developer Terms bar
    ingesting Spotify Content into a machine learning or AI model, and Spotify
    Content covers metadata and user data obtained through Spotify. With it
    off, the AI sees the user's own data (tags, folders, rotation) and albums
    from non-Spotify sources (MusicBrainz) only.
    """
    return os.getenv("MCP_SPOTIFY_CONTENT", "").strip().lower() == "allow"


def _api_prefix() -> str:
    # On Vercel the backend is served under /api (api/index.py strips it).
    return "/api" if os.getenv("VERCEL") else ""


def public_origin(request: Request) -> str:
    configured = os.getenv("MCP_PUBLIC_ORIGIN", "").strip().rstrip("/")
    if configured:
        return configured
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host")
    return f"{proto}://{host}"


def resource_url(request: Request) -> str:
    """The MCP endpoint's canonical URL (the OAuth protected resource)."""
    return f"{public_origin(request)}{_api_prefix()}/mcp"


def resource_metadata_url(request: Request) -> str:
    """Where this server's RFC 9728 metadata is served. Sent in every 401's
    WWW-Authenticate header, so clients find it without a root rewrite."""
    return (
        f"{public_origin(request)}{_api_prefix()}/.well-known/oauth-protected-resource"
    )


def authorization_server() -> str:
    """Supabase Auth's OAuth 2.1 server is the authorization server."""
    return os.getenv("SUPABASE_URL", "").rstrip("/") + "/auth/v1"


DEFAULT_ALLOWED_ORIGINS = ("https://claude.ai", "https://claude.com")


def allowed_origins() -> set[str]:
    """Browser origins allowed to call the MCP endpoint (DNS-rebinding guard).

    Server-side clients send no Origin header and are always allowed."""
    extra = (
        os.getenv("MCP_ALLOWED_ORIGINS", "") + "," + os.getenv("ALLOWED_ORIGINS", "")
    )
    return set(DEFAULT_ALLOWED_ORIGINS) | {
        o.strip() for o in extra.split(",") if o.strip()
    }
