"""MCP endpoint, its OAuth discovery document, and the change log for Settings.

Everything here answers 404 unless MCP_ENABLED=true, so merging this changes
nothing on beta or production until the feature is switched on (steps in
docs/specs/2026-12-27-mcp-server-design.md).

* ``POST /mcp``: the MCP endpoint (Streamable HTTP). OAuth tokens from
  Supabase Auth's OAuth 2.1 server only (mcp_server.auth).
* ``GET /.well-known/oauth-protected-resource[/...]``: RFC 9728 metadata
  naming Supabase Auth as the authorization server.
* ``GET /mcp/changes`` and ``POST /mcp/changes/{id}/undo``: the change log and
  undo for Settings → Connected apps, with the user's normal session token.
"""

import json
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response

from auth_middleware import get_authed_db, get_current_user
from db import get_user_db
from mcp_server import changes, protocol
from mcp_server.auth import McpAuthError, verify_mcp_token
from mcp_server.config import (
    allowed_origins,
    authorization_server,
    mcp_enabled,
    resource_metadata_url,
    resource_url,
)
from mcp_server.tools import TOOL_NAMES, ToolContext

logger = logging.getLogger(__name__)

router = APIRouter(tags=["mcp"])

MAX_BODY_BYTES = 256 * 1024


def _require_enabled():
    if not mcp_enabled():
        raise HTTPException(status_code=404, detail="Not Found")


def _unauthorized(request: Request, exc: McpAuthError) -> JSONResponse:
    challenge = f'Bearer resource_metadata="{resource_metadata_url(request)}"'
    if exc.error != "invalid_request":
        challenge += f', error="{exc.error}", error_description="{exc.description}"'
    return JSONResponse(
        status_code=exc.status,
        content={"error": exc.error, "error_description": exc.description},
        headers={"WWW-Authenticate": challenge},
    )


@router.post("/mcp")
async def mcp_endpoint(request: Request):
    _require_enabled()
    origin = request.headers.get("origin")
    if origin and origin not in allowed_origins():
        return JSONResponse(
            status_code=403,
            content={
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32600, "message": "Origin not allowed"},
            },
        )
    try:
        principal = verify_mcp_token(request.headers.get("authorization"))
    except McpAuthError as exc:
        return _unauthorized(request, exc)

    raw = await request.body()
    if len(raw) > MAX_BODY_BYTES:
        return JSONResponse(
            status_code=413,
            content={
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32600, "message": "Request too large"},
            },
        )
    try:
        message = json.loads(raw)
    except ValueError:
        return JSONResponse(
            status_code=400,
            content={
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": protocol.PARSE_ERROR, "message": "Parse error"},
            },
        )

    def make_context(client_name):
        return ToolContext(
            db=get_user_db(principal.token),
            user_id=principal.user_id,
            client_id=principal.client_id,
            client_name=(client_name or None) and str(client_name)[:100],
        )

    reply = protocol.handle(message, request.headers, make_context)
    if reply.body is None:
        return Response(status_code=reply.status)
    return JSONResponse(status_code=reply.status, content=reply.body)


@router.get("/mcp")
@router.delete("/mcp")
def mcp_other_methods():
    _require_enabled()
    return Response(status_code=405, headers={"Allow": "POST"})


def _resource_metadata(request: Request) -> dict:
    return {
        "resource": resource_url(request),
        "authorization_servers": [authorization_server()],
        "bearer_methods_supported": ["header"],
        "resource_name": "Bummer",
        "resource_documentation": "https://thedeathofshuffle.com",
    }


@router.get("/.well-known/oauth-protected-resource")
@router.get("/.well-known/oauth-protected-resource/{rest:path}")
def protected_resource_metadata(request: Request, rest: str = ""):
    _require_enabled()
    return JSONResponse(
        _resource_metadata(request), headers={"Cache-Control": "public, max-age=3600"}
    )


@router.get("/mcp/info")
def mcp_info(request: Request, user: dict = Depends(get_current_user)):
    """For Settings → Connected apps: the URL to paste into an AI app."""
    _require_enabled()
    return {"server_url": resource_url(request), "tools": TOOL_NAMES}


@router.get("/mcp/changes")
def mcp_changes(
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    _require_enabled()
    return {"changes": changes.list_changes(db, user["user_id"], 50)}


@router.post("/mcp/changes/{change_id}/undo")
def mcp_undo_change(
    change_id: UUID,
    db=Depends(get_authed_db),
    user: dict = Depends(get_current_user),
):
    _require_enabled()
    try:
        return changes.undo(db, user["user_id"], str(change_id))
    except changes.UndoError as exc:
        return JSONResponse(
            status_code=409, content={"detail": str(exc), "code": "undo_conflict"}
        )
