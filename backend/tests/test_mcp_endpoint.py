"""The MCP endpoint (#453): off by default, OAuth discovery, both protocol
eras, header validation, tool calls, and the Settings change-log routes."""

import pytest
from fastapi.testclient import TestClient

import routers.mcp as mcp_router
from auth_middleware import get_authed_db, get_current_user
from main import app
from mcp_server.auth import McpAuthError, McpPrincipal
from tests.fake_db import FakeDb
from tests.test_mcp_tools import seed

client = TestClient(app)
MODERN = "2026-07-28"


@pytest.fixture
def db():
    return seed()


@pytest.fixture
def enabled(monkeypatch, db):
    monkeypatch.setenv("MCP_ENABLED", "true")
    monkeypatch.setenv("SUPABASE_URL", "https://proj.supabase.co")
    monkeypatch.delenv("MCP_SPOTIFY_CONTENT", raising=False)
    monkeypatch.delenv("VERCEL", raising=False)

    def verify(header):
        if header != "Bearer good":
            raise McpAuthError("invalid_token", "Invalid token")
        return McpPrincipal(user_id="user-me", token="good", client_id="client-1")

    monkeypatch.setattr(mcp_router, "verify_mcp_token", verify)
    monkeypatch.setattr(mcp_router, "get_user_db", lambda token: db)
    yield db
    app.dependency_overrides.clear()


def rpc(method, params=None, id_=1, version=MODERN, headers=None, auth="Bearer good"):
    params = dict(params or {})
    h = {"Authorization": auth, "Accept": "application/json, text/event-stream"}
    if version:
        h["MCP-Protocol-Version"] = version
        if version == MODERN:
            params.setdefault("_meta", {})[
                "io.modelcontextprotocol/protocolVersion"
            ] = version
            h["Mcp-Method"] = method
            if method == "tools/call":
                h["Mcp-Name"] = params.get("name", "")
    h.update(headers or {})
    body = {"jsonrpc": "2.0", "method": method, "params": params}
    if id_ is not None:
        body["id"] = id_
    return client.post("/mcp", json=body, headers=h)


# --- switched off ---


def test_everything_is_404_when_disabled(monkeypatch):
    monkeypatch.delenv("MCP_ENABLED", raising=False)
    assert client.post("/mcp", json={}).status_code == 404
    assert client.get("/mcp").status_code == 404
    assert client.get("/.well-known/oauth-protected-resource").status_code == 404
    app.dependency_overrides[get_current_user] = lambda: {"user_id": "u", "token": "t"}
    app.dependency_overrides[get_authed_db] = lambda: FakeDb()
    try:
        assert client.get("/mcp/changes").status_code == 404
        assert client.get("/mcp/info").status_code == 404
    finally:
        app.dependency_overrides.clear()


# --- discovery and auth ---


def test_protected_resource_metadata(enabled):
    res = client.get("/.well-known/oauth-protected-resource")
    assert res.status_code == 200
    body = res.json()
    assert body["resource"] == "http://testserver/mcp"
    assert body["authorization_servers"] == ["https://proj.supabase.co/auth/v1"]
    # RFC 9728 path-suffixed form works too.
    assert client.get("/.well-known/oauth-protected-resource/api/mcp").json() == body


def test_metadata_uses_api_prefix_on_vercel(enabled, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("MCP_PUBLIC_ORIGIN", "https://app.example.com")
    body = client.get("/.well-known/oauth-protected-resource").json()
    assert body["resource"] == "https://app.example.com/api/mcp"


def test_missing_token_gets_401_with_resource_metadata(enabled):
    res = rpc("tools/list", auth="")
    assert res.status_code == 401
    challenge = res.headers["www-authenticate"]
    assert challenge.startswith("Bearer resource_metadata=")
    assert "/.well-known/oauth-protected-resource" in challenge


def test_bad_token_gets_invalid_token(enabled):
    res = rpc("tools/list", auth="Bearer bad")
    assert res.status_code == 401
    assert 'error="invalid_token"' in res.headers["www-authenticate"]


def test_foreign_browser_origin_refused(enabled):
    res = rpc("tools/list", headers={"Origin": "https://evil.example"})
    assert res.status_code == 403
    assert rpc("tools/list", headers={"Origin": "https://claude.ai"}).status_code == 200


def test_get_and_delete_are_405(enabled):
    assert client.get("/mcp").status_code == 405
    assert client.delete("/mcp").status_code == 405


# --- modern protocol (2026-07-28) ---


def test_server_discover(enabled):
    res = rpc("server/discover")
    assert res.status_code == 200
    result = res.json()["result"]
    assert MODERN in result["supportedVersions"]
    assert "2025-06-18" in result["supportedVersions"]
    assert result["capabilities"] == {"tools": {"listChanged": False}}
    assert result["resultType"] == "complete"
    assert result["cacheScope"] == "private"
    assert result["_meta"]["io.modelcontextprotocol/serverInfo"]["name"] == "bummer"


def test_tools_list_is_deterministic_and_cacheable(enabled):
    result = rpc("tools/list").json()["result"]
    names = [t["name"] for t in result["tools"]]
    assert names[0] == "get_library_overview" and "undo_change" in names
    assert result["ttlMs"] > 0
    assert rpc("tools/list").json()["result"]["tools"] == result["tools"]


def test_tools_call_returns_structured_content(enabled):
    res = rpc("tools/call", {"name": "get_library_overview", "arguments": {}})
    result = res.json()["result"]
    assert result["isError"] is False
    assert result["structuredContent"]["albums"] == 3
    assert result["content"][0]["type"] == "text"


def test_tool_error_is_a_result_not_a_protocol_error(enabled):
    res = rpc("tools/call", {"name": "get_album", "arguments": {"album_id": "nope"}})
    assert res.status_code == 200
    result = res.json()["result"]
    assert result["isError"] is True
    assert "No album" in result["content"][0]["text"]


def test_change_records_client_name_from_meta(enabled):
    params = {
        "name": "set_rotation",
        "arguments": {"album_ids": ["mb:1"], "rotation": "core"},
        "_meta": {
            "io.modelcontextprotocol/protocolVersion": MODERN,
            "io.modelcontextprotocol/clientInfo": {
                "name": "claude-ai",
                "title": "Claude",
            },
        },
    }
    res = rpc("tools/call", params)
    assert res.json()["result"]["isError"] is False
    change = enabled.rows("mcp_changes")[0]
    assert change["client_name"] == "Claude" and change["client_id"] == "client-1"


def test_header_mismatch_rejected(enabled):
    res = rpc("tools/list", headers={"Mcp-Method": "tools/call"})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == -32020
    res = rpc(
        "tools/call",
        {"name": "list_tags", "arguments": {}},
        headers={"Mcp-Name": "get_album"},
    )
    assert res.json()["error"]["code"] == -32020


def test_base64_mcp_name_is_decoded(enabled):
    res = rpc(
        "tools/call",
        {"name": "list_tags", "arguments": {}},
        headers={"Mcp-Name": "=?base64?bGlzdF90YWdz?="},
    )
    assert res.status_code == 200 and res.json()["result"]["isError"] is False


def test_unsupported_version(enabled):
    res = rpc("tools/list", version="2099-01-01")
    assert res.status_code == 400
    err = res.json()["error"]
    assert err["code"] == -32022
    assert err["data"]["requested"] == "2099-01-01"
    assert MODERN in err["data"]["supported"]


def test_unknown_method_is_404_in_modern_era(enabled):
    res = rpc("sampling/whatever")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == -32601


# --- legacy era (initialize handshake, 2025) ---


def test_initialize_negotiates_legacy_version(enabled):
    res = rpc(
        "initialize",
        {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "x"},
        },
        version=None,
    )
    result = res.json()["result"]
    assert result["protocolVersion"] == "2025-06-18"
    assert result["serverInfo"]["name"] == "bummer"
    assert "mcp-session-id" not in res.headers
    unknown = rpc("initialize", {"protocolVersion": "2024-11-05"}, version=None).json()[
        "result"
    ]
    assert unknown["protocolVersion"] == "2025-11-25"


def test_initialized_notification_accepted(enabled):
    res = rpc("notifications/initialized", id_=None, version="2025-06-18")
    assert res.status_code == 202 and res.content == b""


def test_legacy_tool_call_without_meta(enabled):
    res = rpc(
        "tools/call", {"name": "list_tags", "arguments": {}}, version="2025-11-25"
    )
    result = res.json()["result"]
    assert result["isError"] is False
    assert "resultType" not in result
    assert rpc("ping", version="2025-06-18").json()["result"] == {}


def test_bad_json_and_batches(enabled):
    res = client.post(
        "/mcp",
        content=b"{nope",
        headers={"Authorization": "Bearer good", "Content-Type": "application/json"},
    )
    assert res.status_code == 400 and res.json()["error"]["code"] == -32700
    res = client.post(
        "/mcp", json=[{"jsonrpc": "2.0"}], headers={"Authorization": "Bearer good"}
    )
    assert res.status_code == 400


# --- Settings: change log and undo with the normal session ---


def test_settings_change_log_and_undo(enabled):
    rpc(
        "tools/call",
        {"name": "tag_albums", "arguments": {"tag": "DC", "album_ids": ["mb:2"]}},
    )
    app.dependency_overrides[get_current_user] = lambda: {
        "user_id": "user-me",
        "token": "t",
    }
    app.dependency_overrides[get_authed_db] = lambda: enabled
    listed = client.get("/mcp/changes").json()["changes"]
    assert listed[0]["summary"] == 'Tagged 1 album "DC"'
    change_id = listed[0]["id"]
    res = client.post(f"/mcp/changes/{change_id}/undo")
    assert res.status_code == 200
    assert not any(r["service_id"] == "mb:2" for r in enabled.rows("collection_albums"))
    again = client.post(f"/mcp/changes/{change_id}/undo")
    assert again.status_code == 409 and again.json()["code"] == "undo_conflict"


def test_info_gives_the_server_url(enabled):
    app.dependency_overrides[get_current_user] = lambda: {
        "user_id": "user-me",
        "token": "t",
    }
    body = client.get("/mcp/info").json()
    assert body["server_url"] == "http://testserver/mcp"
