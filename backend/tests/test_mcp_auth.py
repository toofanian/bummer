"""MCP access tokens (#453): OAuth tokens only, right issuer, live session."""

import time
from types import SimpleNamespace
from unittest.mock import MagicMock

import jwt as pyjwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from mcp_server import auth
from mcp_server.auth import McpAuthError, verify_mcp_token

_key = ec.generate_private_key(ec.SECP256R1())
SUPABASE = "https://proj.supabase.co"


def token(**claims):
    payload = {
        "sub": "user-1",
        "exp": int(time.time()) + 3600,
        "aud": "authenticated",
        "iss": f"{SUPABASE}/auth/v1",
        "role": "authenticated",
        "client_id": "client-1",
        **claims,
    }
    payload = {k: v for k, v in payload.items() if v is not None}
    return pyjwt.encode(payload, _key, algorithm="ES256")


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", SUPABASE)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon")
    jwks = MagicMock()
    jwks.get_signing_key_from_jwt.return_value = SimpleNamespace(key=_key.public_key())
    monkeypatch.setattr(auth.auth_middleware, "_get_jwks_client", lambda: jwks)
    auth.clear_session_cache()
    http = MagicMock()
    http.get.return_value = SimpleNamespace(status_code=200)
    monkeypatch.setattr(auth, "_shared_http_client", lambda: http)
    return http


def test_valid_oauth_token(_env):
    p = verify_mcp_token(f"Bearer {token()}")
    assert (p.user_id, p.client_id) == ("user-1", "client-1")
    # The session check asked Supabase Auth with the token itself.
    url = _env.get.call_args.args[0]
    assert url == f"{SUPABASE}/auth/v1/user"


def test_session_check_is_cached(_env):
    t = token()
    verify_mcp_token(f"Bearer {t}")
    verify_mcp_token(f"Bearer {t}")
    assert _env.get.call_count == 1


@pytest.mark.parametrize(
    "header,error",
    [
        (None, "invalid_request"),
        ("Basic abc", "invalid_request"),
        ("Bearer not-a-jwt", "invalid_token"),
    ],
)
def test_malformed(header, error):
    with pytest.raises(McpAuthError) as exc:
        verify_mcp_token(header)
    assert exc.value.error == error


def test_first_party_session_token_refused():
    with pytest.raises(McpAuthError, match="connector"):
        verify_mcp_token(f"Bearer {token(client_id=None)}")


def test_wrong_issuer_refused():
    with pytest.raises(McpAuthError):
        verify_mcp_token(f"Bearer {token(iss='https://evil.example/auth/v1')}")


def test_expired_refused():
    with pytest.raises(McpAuthError, match="expired"):
        verify_mcp_token(f"Bearer {token(exp=int(time.time()) - 5)}")


def test_service_role_refused():
    with pytest.raises(McpAuthError, match="role"):
        verify_mcp_token(f"Bearer {token(role='service_role')}")


def test_revoked_session_refused(_env):
    _env.get.return_value = SimpleNamespace(status_code=403)
    with pytest.raises(McpAuthError, match="revoked"):
        verify_mcp_token(f"Bearer {token()}")


def test_auth_unreachable_fails_closed(_env):
    _env.get.side_effect = OSError("down")
    with pytest.raises(McpAuthError):
        verify_mcp_token(f"Bearer {token()}")
