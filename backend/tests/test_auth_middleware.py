import time
from unittest.mock import MagicMock, patch

import jwt as pyjwt
import pytest
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives.asymmetric import ec

# Generate a test EC key pair
_private_key = ec.generate_private_key(ec.SECP256R1(), default_backend())
_public_key = _private_key.public_key()


def make_token(user_id="user-123", exp_offset=3600, audience="authenticated"):
    payload = {
        "sub": user_id,
        "exp": int(time.time()) + exp_offset,
        "aud": audience,
    }
    return pyjwt.encode(payload, _private_key, algorithm="ES256")


def _mock_jwks_client():
    """Create a mock PyJWKClient that returns our test public key."""
    mock_client = MagicMock()
    mock_signing_key = MagicMock()
    mock_signing_key.key = _public_key
    mock_client.get_signing_key_from_jwt.return_value = mock_signing_key
    return mock_client


def test_get_current_user_valid_token():
    import asyncio

    token = make_token()
    with patch("auth_middleware._get_jwks_client", return_value=_mock_jwks_client()):
        from auth_middleware import get_current_user

        result = asyncio.run(get_current_user(authorization=f"Bearer {token}"))
    assert result["user_id"] == "user-123"
    assert result["token"] == token


def test_get_current_user_expired_token():
    import asyncio

    from fastapi import HTTPException

    token = make_token(exp_offset=-1)
    with patch("auth_middleware._get_jwks_client", return_value=_mock_jwks_client()):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_current_user(authorization=f"Bearer {token}"))
    assert exc_info.value.status_code == 401


def test_get_current_user_missing_bearer():
    import asyncio

    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        from auth_middleware import get_current_user

        asyncio.run(get_current_user(authorization="not-a-bearer-token"))
    assert exc_info.value.status_code == 401


def test_get_current_user_invalid_token():
    import asyncio

    from fastapi import HTTPException

    mock_client = _mock_jwks_client()
    mock_client.get_signing_key_from_jwt.side_effect = pyjwt.InvalidTokenError("bad")
    with patch("auth_middleware._get_jwks_client", return_value=mock_client):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_current_user(authorization="Bearer garbage"))
    assert exc_info.value.status_code == 401


def test_get_current_user_invalid_token_does_not_leak_exception_detail():
    """M4: Invalid token response must not include exception message."""
    import asyncio

    from fastapi import HTTPException

    mock_client = _mock_jwks_client()
    mock_client.get_signing_key_from_jwt.side_effect = pyjwt.InvalidTokenError(
        "secret internal detail"
    )
    with patch("auth_middleware._get_jwks_client", return_value=mock_client):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_current_user(authorization="Bearer garbage"))
    assert exc_info.value.status_code == 401
    assert "secret internal detail" not in exc_info.value.detail
    assert exc_info.value.detail == "Invalid token"


def test_get_current_user_rejects_hs256_algorithm():
    """M10: Only ES256 should be accepted, not HS256."""
    import asyncio

    from fastapi import HTTPException

    # Create an HS256 token — should be rejected even if key matches
    hs256_token = pyjwt.encode(
        {"sub": "user-123", "exp": int(time.time()) + 3600, "aud": "authenticated"},
        "some-secret",
        algorithm="HS256",
    )
    mock_client = _mock_jwks_client()
    # The JWKS client won't find a key for HS256 tokens, but let's
    # make sure ES256 is the only accepted algorithm by checking that
    # even if we somehow get past key lookup, HS256 is not in the list.
    # We mock get_signing_key_from_jwt to return a key, then the decode
    # should fail because HS256 is not in the algorithms list.
    with patch("auth_middleware._get_jwks_client", return_value=mock_client):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_current_user(authorization=f"Bearer {hs256_token}"))
    assert exc_info.value.status_code == 401


def test_no_preview_bypass_exists():
    """Verify that the preview auth bypass has been removed.

    auth_middleware must not contain any preview-mode constants or
    functions that could short-circuit JWT validation.
    """
    import auth_middleware

    assert not hasattr(auth_middleware, "PREVIEW_USER_ID")
    assert not hasattr(auth_middleware, "PREVIEW_USER_EMAIL")
    assert not hasattr(auth_middleware, "_is_preview_env")
    assert not hasattr(auth_middleware, "_get_preview_session")
    assert not hasattr(auth_middleware, "_preview_session")


def test_get_current_user_validates_jwt_even_in_preview_env(monkeypatch):
    """Even with VERCEL_ENV=preview, get_current_user must validate JWTs
    through the normal JWKS path (no bypass)."""
    import asyncio

    from fastapi import HTTPException

    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("SUPABASE_URL", "https://preview-test.supabase.co")

    from auth_middleware import get_current_user

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(get_current_user(authorization="Bearer invalid-token"))
    assert exc_info.value.status_code == 401


def test_missing_supabase_url_is_a_server_error(monkeypatch):
    import asyncio

    from fastapi import HTTPException

    import auth_middleware

    monkeypatch.delenv("SUPABASE_URL", raising=False)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            auth_middleware.get_current_user(authorization=f"Bearer {make_token()}")
        )
    assert exc.value.status_code == 500
    assert "SUPABASE_URL" in exc.value.detail


def test_token_without_subject_is_rejected():
    import asyncio

    from fastapi import HTTPException

    token = pyjwt.encode(
        {"exp": int(time.time()) + 3600, "aud": "authenticated"},
        _private_key,
        algorithm="ES256",
    )
    with patch("auth_middleware._get_jwks_client", return_value=_mock_jwks_client()):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc:
            asyncio.run(get_current_user(authorization=f"Bearer {token}"))
    assert exc.value.status_code == 401
    assert exc.value.detail == "Token missing subject"


def test_get_authed_db_uses_the_callers_token(monkeypatch):
    import asyncio

    import auth_middleware

    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon")
    fake = MagicMock()
    with patch("auth_middleware.get_user_db", return_value=fake) as user_db:
        result = asyncio.run(
            auth_middleware.get_authed_db(user={"user_id": "u1", "token": "jwt-1"})
        )
    user_db.assert_called_once_with("jwt-1")
    assert result is fake


@pytest.mark.parametrize("missing", ["SUPABASE_URL", "SUPABASE_ANON_KEY"])
def test_get_authed_db_without_credentials_is_a_server_error(monkeypatch, missing):
    import asyncio

    from fastapi import HTTPException

    import auth_middleware

    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon")
    monkeypatch.delenv(missing)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth_middleware.get_authed_db(user={"user_id": "u", "token": "t"}))
    assert exc.value.status_code == 500


# --- JWKS prefetch on cold start (#234) ---


def test_prefetch_jwks_warms_the_key_cache_in_the_background():
    import auth_middleware

    jwks = MagicMock()
    with (
        patch.dict("os.environ", {"SUPABASE_URL": "https://x.supabase.co"}),
        patch("auth_middleware._get_jwks_client", return_value=jwks),
    ):
        thread = auth_middleware.prefetch_jwks()
        thread.join(timeout=5)
    assert thread.daemon
    jwks.get_jwk_set.assert_called_once_with()


def test_prefetch_jwks_is_a_no_op_without_supabase_url():
    import auth_middleware

    with patch.dict("os.environ", {"SUPABASE_URL": ""}):
        assert auth_middleware.prefetch_jwks() is None


def test_prefetch_jwks_failure_is_silent():
    """A failed prefetch just means the first request fetches the keys."""
    import auth_middleware

    jwks = MagicMock()
    jwks.get_jwk_set.side_effect = RuntimeError("network down")
    errors = []
    import threading

    previous = threading.excepthook
    threading.excepthook = lambda args: errors.append(args.exc_value)
    try:
        with (
            patch.dict("os.environ", {"SUPABASE_URL": "https://x.supabase.co"}),
            patch("auth_middleware._get_jwks_client", return_value=jwks),
        ):
            auth_middleware.prefetch_jwks().join(timeout=5)
    finally:
        threading.excepthook = previous
    assert errors == []


def test_module_prefetches_jwks_at_import():
    import inspect

    import auth_middleware

    assert "\nprefetch_jwks()\n" in inspect.getsource(auth_middleware)


def test_get_current_user_refuses_connected_app_tokens():
    """Tokens Supabase's OAuth server issues to connected apps (#453) carry a
    client_id. They work only on the MCP endpoint, not the app's API."""
    import asyncio

    from fastapi import HTTPException

    payload = {
        "sub": "user-123",
        "exp": int(time.time()) + 3600,
        "aud": "authenticated",
        "client_id": "9a0c2f4e-0000-0000-0000-000000000000",
    }
    token = pyjwt.encode(payload, _private_key, algorithm="ES256")
    with patch("auth_middleware._get_jwks_client", return_value=_mock_jwks_client()):
        from auth_middleware import get_current_user

        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_current_user(authorization=f"Bearer {token}"))
    assert exc_info.value.status_code == 401


# --- rate_limit_key: which client a limit counts against (#318 open question) ---


def _request(headers=None, client=("10.0.0.1", 1234), user_id=None):
    from starlette.requests import Request

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/auth/preview-login",
        "headers": [
            (k.lower().encode(), v.encode()) for k, v in (headers or {}).items()
        ],
        "client": client,
    }
    req = Request(scope)
    if user_id:
        req.state.user_id = user_id
    return req


def test_rate_limit_key_prefers_the_signed_in_user(monkeypatch):
    from auth_middleware import rate_limit_key

    monkeypatch.setenv("VERCEL", "1")
    req = _request({"x-forwarded-for": "203.0.113.9"}, user_id="u1")
    assert rate_limit_key(req) == "user:u1"


def test_rate_limit_key_on_vercel_uses_the_client_ip_vercel_forwards(monkeypatch):
    # Vercel overwrites X-Forwarded-For with the visitor's IP (a client can't
    # set it), so on Vercel it names the real client even when the socket
    # address is Vercel's own proxy.
    from auth_middleware import rate_limit_key

    monkeypatch.setenv("VERCEL", "1")
    req = _request({"x-forwarded-for": "203.0.113.9"}, client=("127.0.0.1", 1))
    assert rate_limit_key(req) == "203.0.113.9"


def test_rate_limit_key_on_vercel_takes_the_first_forwarded_address(monkeypatch):
    from auth_middleware import rate_limit_key

    monkeypatch.setenv("VERCEL", "1")
    req = _request({"x-forwarded-for": " 203.0.113.9 , 10.1.2.3"})
    assert rate_limit_key(req) == "203.0.113.9"


def test_rate_limit_key_off_vercel_ignores_forwarded_headers(monkeypatch):
    # Without Vercel in front, anyone can send X-Forwarded-For: trusting it
    # would let a client pick a fresh limit on every request.
    from auth_middleware import rate_limit_key

    monkeypatch.delenv("VERCEL", raising=False)
    req = _request({"x-forwarded-for": "203.0.113.9"}, client=("10.0.0.1", 1))
    assert rate_limit_key(req) == "10.0.0.1"


def test_rate_limit_key_on_vercel_without_the_header_uses_the_socket(monkeypatch):
    from auth_middleware import rate_limit_key

    monkeypatch.setenv("VERCEL", "1")
    req = _request({}, client=("10.0.0.1", 1))
    assert rate_limit_key(req) == "10.0.0.1"
