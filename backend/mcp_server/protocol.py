"""JSON-RPC over Streamable HTTP, stateless, JSON responses only.

Speaks two eras of MCP on one endpoint:

* 2026-07-28 (current): no handshake. Each request carries its protocol
  version in ``_meta`` and the ``MCP-Protocol-Version`` header, plus
  ``Mcp-Method`` / ``Mcp-Name`` headers that must match the body.
  ``server/discover`` advertises what the server supports.
* 2025-03-26 to 2025-11-25: ``initialize`` handshake. This server never mints
  a session id (sessions were optional then), so every request stands alone,
  which suits a serverless function.

Every response is a single JSON object; the server never streams.
"""

import base64
import json
import logging

from mcp_server import tools

logger = logging.getLogger(__name__)

MODERN_VERSIONS = ["2026-07-28"]
LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"]
SUPPORTED_VERSIONS = MODERN_VERSIONS + LEGACY_VERSIONS
UNVERSIONED = "2025-03-26"  # requests with no version header (spec default)

SERVER_INFO = {"name": "bummer", "title": "Bummer", "version": "1.0.0"}
CAPABILITIES = {"tools": {"listChanged": False}}

PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603
HEADER_MISMATCH = -32020
UNSUPPORTED_PROTOCOL_VERSION = -32022

META_VERSION = "io.modelcontextprotocol/protocolVersion"
META_CLIENT_INFO = "io.modelcontextprotocol/clientInfo"
META_SERVER_INFO = "io.modelcontextprotocol/serverInfo"

# Lists don't change per user, but tool results do: let clients cache lists
# for an hour, never in shared caches.
LIST_TTL_MS = 3_600_000


class Reply:
    def __init__(self, status: int, body: dict | None):
        self.status = status
        self.body = body


def _error(id_, code, message, data=None, status=200):
    err = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return Reply(status, {"jsonrpc": "2.0", "id": id_, "error": err})


def _decode_header(value: str | None) -> str | None:
    if value is None:
        return None
    if value.startswith("=?base64?") and value.endswith("?="):
        try:
            return base64.b64decode(value[9:-2]).decode("utf-8")
        except Exception:  # noqa: BLE001
            return "\x00invalid"
    return value


def handle(message, headers, make_context) -> Reply:
    """Answer one JSON-RPC message. ``headers`` is a case-insensitive mapping;
    ``make_context(client_name)`` returns the tools.ToolContext for this user."""
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return _error(
            None, INVALID_REQUEST, "Expected one JSON-RPC 2.0 message", status=400
        )
    method = message.get("method")
    if not isinstance(method, str):
        return _error(message.get("id"), INVALID_REQUEST, "Missing method", status=400)
    if "id" not in message:
        # Notifications (notifications/initialized, cancelled...): accepted.
        return Reply(202, None)
    id_ = message["id"]
    params = message.get("params") or {}
    if not isinstance(params, dict):
        return _error(id_, INVALID_PARAMS, "params must be an object", status=400)
    meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}

    if method == "initialize":
        return _initialize(id_, params)

    header_version = headers.get("mcp-protocol-version")
    version = header_version or meta.get(META_VERSION) or UNVERSIONED
    if version not in SUPPORTED_VERSIONS:
        return _error(
            id_,
            UNSUPPORTED_PROTOCOL_VERSION,
            f"Unsupported protocol version {version}",
            {"supported": SUPPORTED_VERSIONS, "requested": version},
            status=400,
        )
    modern = version in MODERN_VERSIONS
    if modern:
        problem = _header_problem(method, params, meta, headers, header_version)
        if problem:
            return _error(id_, HEADER_MISMATCH, problem, status=400)

    client_info = (
        meta.get(META_CLIENT_INFO)
        if isinstance(meta.get(META_CLIENT_INFO), dict)
        else {}
    )
    client_name = client_info.get("title") or client_info.get("name")
    reply = _dispatch(id_, method, params, modern, make_context, client_name)
    if modern and reply.body and "result" in reply.body:
        reply.body["result"].setdefault("resultType", "complete")
        reply.body["result"].setdefault("_meta", {})[META_SERVER_INFO] = SERVER_INFO
    return reply


def _header_problem(method, params, meta, headers, header_version):
    if not header_version:
        return "Missing MCP-Protocol-Version header"
    if meta.get(META_VERSION) and meta[META_VERSION] != header_version:
        return "MCP-Protocol-Version header does not match _meta protocolVersion"
    if headers.get("mcp-method") != method:
        return "Mcp-Method header missing or does not match the body"
    if method in ("tools/call", "resources/read", "prompts/get"):
        body_name = (
            params.get("name") if method != "resources/read" else params.get("uri")
        )
        if _decode_header(headers.get("mcp-name")) != body_name:
            return "Mcp-Name header missing or does not match the body"
    return None


def _initialize(id_, params):
    requested = params.get("protocolVersion")
    version = requested if requested in LEGACY_VERSIONS else LEGACY_VERSIONS[0]
    return Reply(
        200,
        {
            "jsonrpc": "2.0",
            "id": id_,
            "result": {
                "protocolVersion": version,
                "capabilities": CAPABILITIES,
                "serverInfo": SERVER_INFO,
                "instructions": tools.INSTRUCTIONS,
            },
        },
    )


def _result(id_, result):
    return Reply(200, {"jsonrpc": "2.0", "id": id_, "result": result})


def _dispatch(id_, method, params, modern, make_context, client_name):
    if method == "server/discover":
        return _result(
            id_,
            {
                "supportedVersions": SUPPORTED_VERSIONS,
                "capabilities": CAPABILITIES,
                "instructions": tools.INSTRUCTIONS,
                "ttlMs": LIST_TTL_MS,
                "cacheScope": "private",
            },
        )
    if method == "ping" and not modern:
        return _result(id_, {})
    if method == "tools/list":
        result = {"tools": tools.TOOLS}
        if modern:
            result.update({"ttlMs": LIST_TTL_MS, "cacheScope": "private"})
        return _result(id_, result)
    if method == "tools/call":
        name = params.get("name")
        if name not in tools.TOOL_NAMES:
            return _error(id_, INVALID_PARAMS, f"Unknown tool: {name}")
        arguments = params.get("arguments") or {}
        ctx = make_context(client_name)
        try:
            data = tools.call_tool(name, arguments, ctx)
        except tools.ToolError as exc:
            return _result(
                id_, {"content": [{"type": "text", "text": str(exc)}], "isError": True}
            )
        except Exception:  # noqa: BLE001
            logger.exception("MCP tool %s failed", name)
            return _result(
                id_,
                {
                    "content": [
                        {
                            "type": "text",
                            "text": "Bummer hit an error. Nothing was changed.",
                        }
                    ],
                    "isError": True,
                },
            )
        return _result(
            id_,
            {
                "content": [
                    {"type": "text", "text": json.dumps(data, ensure_ascii=False)}
                ],
                "structuredContent": data,
                "isError": False,
            },
        )
    if method in ("resources/list", "prompts/list"):
        key = "resources" if method == "resources/list" else "prompts"
        return _result(id_, {key: []})
    return _error(
        id_,
        METHOD_NOT_FOUND,
        f"Method not found: {method}",
        status=404 if modern else 200,
    )
