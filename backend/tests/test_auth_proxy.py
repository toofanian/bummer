"""Tests for Spotify OAuth callback proxy endpoints (preview-login & callback-proxy)."""

import base64
import hashlib
import hmac as hmac_mod
import json
import time
from unittest.mock import MagicMock, patch
from urllib.parse import unquote_plus

import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app, follow_redirects=False)

PROXY_SECRET = "a" * 64  # 32-byte hex string for test HMAC
PROXY_REDIRECT_URI = "https://thedeathofshuffle.com/api/auth/callback-proxy"
VALID_ORIGIN = "https://bummer-abc123-toofanians-projects.vercel.app"
TEST_CLIENT_ID = "testspotifyclientid0123456789abc"
TEST_USER_ID = "test-user-uuid-1234"
TEST_SUPABASE_TOKEN = "fake-supabase-jwt"


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """preview-login is limited to 5/minute; tests start several flows."""
    from routers import auth_proxy

    auth_proxy.limiter.reset()
    yield


def _env_vars(**overrides):
    """Return a dict of env vars for patching, with sensible defaults."""
    env = {
        "SPOTIFY_PROXY_SECRET": PROXY_SECRET,
        "SPOTIFY_PROXY_REDIRECT_URI": PROXY_REDIRECT_URI,
    }
    env.update(overrides)
    return env


def _mock_jwt_verify(monkeypatch=None):
    """Patch JWT verification to accept any token and return TEST_USER_ID."""
    # We patch at the module level where the function is used
    pass  # Handled per-test via patch decorators


def _build_signed_state(payload_dict, secret=PROXY_SECRET):
    """Build a signed state string the same way the endpoint does."""
    payload_json = json.dumps(payload_dict, separators=(",", ":"), sort_keys=True)
    payload_b64 = base64.urlsafe_b64encode(payload_json.encode()).rstrip(b"=").decode()
    sig = hmac_mod.new(
        secret.encode(), payload_json.encode(), hashlib.sha256
    ).hexdigest()
    return f"{payload_b64}.{sig}"


def _valid_state_payload(**overrides):
    """Return a valid state payload dict."""
    payload = {
        "origin": VALID_ORIGIN,
        "user_id": TEST_USER_ID,
        "client_id": TEST_CLIENT_ID,
        "nonce": "test-nonce",
        "ts": int(time.time()),
    }
    payload.update(overrides)
    return payload


def _binding_cookie_header(nonce="test-nonce", verifier="dGVzdHZlcmlmaWVy"):
    """Cookie header the browser that started the flow would send back."""
    value = _build_signed_state(
        {
            "kind": "binding",
            "nonce": nonce,
            "verifier": verifier,
            "ts": int(time.time()),
        }
    )
    return {"Cookie": f"bummer_spotify_proxy={value}"}


# ---------------------------------------------------------------------------
# Endpoint 1: GET /auth/preview-login
# ---------------------------------------------------------------------------


class TestPreviewLogin:
    """Tests for POST /auth/preview-login (M1: token moved from URL to POST body)."""

    @patch.dict("os.environ", _env_vars(), clear=False)
    @patch("routers.auth.limiter")
    def test_preview_login_returns_redirect(self, mock_limiter):
        """Valid POST form should redirect to Spotify authorize URL."""
        mock_limiter.reset.return_value = None

        with patch("routers.auth_proxy.verify_supabase_jwt", return_value=TEST_USER_ID):
            response = client.post(
                "/auth/preview-login",
                data={
                    "origin": VALID_ORIGIN,
                    "client_id": TEST_CLIENT_ID,
                    "supabase_token": TEST_SUPABASE_TOKEN,
                },
                follow_redirects=False,
            )

        assert response.status_code == 302
        redirect_url = response.headers["location"]
        assert redirect_url.startswith("https://accounts.spotify.com/authorize")
        assert "response_type=code" in redirect_url
        assert "code_challenge_method=S256" in redirect_url
        assert f"client_id={TEST_CLIENT_ID}" in redirect_url
        assert "state=" in redirect_url
        # Album plays are counted from the recently played list (#419).
        assert "user-read-recently-played" in unquote_plus(redirect_url)
        # Saving and removing albums in Bummer does it in Spotify too (#397).
        assert "user-library-modify" in unquote_plus(redirect_url)

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_preview_login_rejects_invalid_origin(self):
        """Origin not matching the vercel preview pattern should return 400."""
        with patch("routers.auth_proxy.verify_supabase_jwt", return_value=TEST_USER_ID):
            response = client.post(
                "/auth/preview-login",
                data={
                    "origin": "https://evil.example.com",
                    "client_id": TEST_CLIENT_ID,
                    "supabase_token": TEST_SUPABASE_TOKEN,
                },
            )
        assert response.status_code == 400

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_preview_login_rejects_missing_params(self):
        """Missing required fields should return 422."""
        # Missing all fields
        response = client.post("/auth/preview-login", data={})
        assert response.status_code == 422

        # Missing client_id
        response = client.post(
            "/auth/preview-login",
            data={"origin": VALID_ORIGIN, "supabase_token": TEST_SUPABASE_TOKEN},
        )
        assert response.status_code == 422

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_preview_login_rejects_invalid_supabase_token(self):
        """Bad JWT should return 401."""
        with patch(
            "routers.auth_proxy.verify_supabase_jwt",
            side_effect=Exception("Invalid token"),
        ):
            response = client.post(
                "/auth/preview-login",
                data={
                    "origin": VALID_ORIGIN,
                    "client_id": TEST_CLIENT_ID,
                    "supabase_token": "bad-token",
                },
            )
        assert response.status_code == 401

    def test_preview_login_returns_501_when_not_configured(self):
        """Missing SPOTIFY_PROXY_SECRET env var should return 501."""
        with patch.dict(
            "os.environ",
            {"SPOTIFY_PROXY_SECRET": "", "SPOTIFY_PROXY_REDIRECT_URI": ""},
            clear=False,
        ):
            response = client.post(
                "/auth/preview-login",
                data={
                    "origin": VALID_ORIGIN,
                    "client_id": TEST_CLIENT_ID,
                    "supabase_token": TEST_SUPABASE_TOKEN,
                },
            )
        assert response.status_code == 501

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_preview_login_get_method_not_allowed(self):
        """GET should no longer be accepted (moved to POST)."""
        response = client.get(
            "/auth/preview-login",
            params={
                "origin": VALID_ORIGIN,
                "client_id": TEST_CLIENT_ID,
                "supabase_token": TEST_SUPABASE_TOKEN,
            },
        )
        assert response.status_code == 405


# ---------------------------------------------------------------------------
# Endpoint 2: GET /auth/callback-proxy
# ---------------------------------------------------------------------------


class TestVerifySupabaseJwt:
    """Tests for verify_supabase_jwt security hardening."""

    def test_invalid_token_does_not_leak_exception_detail(self):
        """M4: verify_supabase_jwt must not leak exception details."""
        from unittest.mock import MagicMock

        import jwt as pyjwt

        mock_client = MagicMock()
        mock_client.get_signing_key_from_jwt.side_effect = pyjwt.InvalidTokenError(
            "secret internal detail"
        )
        with patch("auth_middleware._get_jwks_client", return_value=mock_client):
            from routers.auth_proxy import verify_supabase_jwt

            with pytest.raises(Exception) as exc_info:
                verify_supabase_jwt("bad-token")
        assert exc_info.value.status_code == 401
        assert "secret internal detail" not in exc_info.value.detail
        assert exc_info.value.detail == "Invalid token"

    def test_rejects_hs256_algorithm(self):
        """M10: verify_supabase_jwt should only accept ES256."""
        import time as time_mod

        import jwt as pyjwt

        mock_client = MagicMock()
        mock_signing_key = MagicMock()
        mock_signing_key.key = "some-secret"
        mock_client.get_signing_key_from_jwt.return_value = mock_signing_key

        hs256_token = pyjwt.encode(
            {
                "sub": "user-123",
                "exp": int(time_mod.time()) + 3600,
                "aud": "authenticated",
            },
            "some-secret",
            algorithm="HS256",
        )

        with patch("auth_middleware._get_jwks_client", return_value=mock_client):
            from routers.auth_proxy import verify_supabase_jwt

            with pytest.raises(Exception) as exc_info:
                verify_supabase_jwt(hs256_token)
        assert exc_info.value.status_code == 401


class TestCallbackProxy:
    """Tests for GET /auth/callback-proxy."""

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_exchanges_code_and_redirects(self):
        """Valid state + code should exchange tokens, store them, and redirect."""
        state_payload = _valid_state_payload()
        state = _build_signed_state(state_payload)

        mock_token_response = MagicMock()
        mock_token_response.status_code = 200
        mock_token_response.json.return_value = {
            "access_token": "sp-access-token",
            "refresh_token": "sp-refresh-token",
            "expires_in": 3600,
        }
        mock_token_response.raise_for_status = MagicMock()

        mock_db = MagicMock()
        mock_db.table.return_value.upsert.return_value.execute.return_value = (
            MagicMock()
        )

        with (
            patch("routers.auth_proxy.requests.post", return_value=mock_token_response),
            patch("routers.auth_proxy.get_service_db", return_value=mock_db),
        ):
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
                headers=_binding_cookie_header(),
            )

        assert response.status_code == 302
        location = response.headers["location"]
        assert location.startswith(VALID_ORIGIN)
        assert "proxy_success=true" in location

        # Verify token was stored
        mock_db.table.assert_called_with("music_tokens")
        upsert_arg = mock_db.table.return_value.upsert.call_args[0][0]
        assert upsert_arg["user_id"] == TEST_USER_ID
        assert upsert_arg["access_token"] == "sp-access-token"
        assert upsert_arg["refresh_token"] == "sp-refresh-token"
        assert upsert_arg["client_id"] == TEST_CLIENT_ID

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_rejects_tampered_state(self):
        """Modified HMAC should return 400."""
        state_payload = _valid_state_payload()
        state = _build_signed_state(state_payload)
        # Tamper with the signature
        parts = state.split(".")
        tampered_state = parts[0] + "." + "0" * 64

        response = client.get(
            "/auth/callback-proxy",
            params={"code": "auth-code-123", "state": tampered_state},
        )
        assert response.status_code == 400

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_rejects_stale_state(self):
        """Timestamp older than 10 minutes should return 400."""
        state_payload = _valid_state_payload(ts=int(time.time()) - 700)  # 11+ min ago
        state = _build_signed_state(state_payload)

        response = client.get(
            "/auth/callback-proxy",
            params={"code": "auth-code-123", "state": state},
        )
        assert response.status_code == 400

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_rejects_invalid_origin_in_state(self):
        """Origin in state not matching pattern should return 400."""
        state_payload = _valid_state_payload(origin="https://evil.example.com")
        state = _build_signed_state(state_payload)

        response = client.get(
            "/auth/callback-proxy",
            params={"code": "auth-code-123", "state": state},
        )
        assert response.status_code == 400

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_returns_502_on_spotify_token_exchange_failure(self):
        """M6: Spotify token exchange HTTP error should return 502, not crash."""
        state_payload = _valid_state_payload()
        state = _build_signed_state(state_payload)

        mock_token_response = MagicMock()
        mock_token_response.status_code = 400
        mock_token_response.raise_for_status.side_effect = __import__(
            "requests"
        ).HTTPError("400 Client Error")

        with patch(
            "routers.auth_proxy.requests.post", return_value=mock_token_response
        ):
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
                headers=_binding_cookie_header(),
            )

        assert response.status_code == 502
        assert response.json()["detail"] == "Spotify token exchange failed"

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_proxy_handles_spotify_error(self):
        """When Spotify redirects with error param, redirect to origin with error."""
        state_payload = _valid_state_payload()
        state = _build_signed_state(state_payload)

        response = client.get(
            "/auth/callback-proxy",
            params={"error": "access_denied", "state": state},
            headers=_binding_cookie_header(),
        )
        assert response.status_code == 302
        location = response.headers["location"]
        assert VALID_ORIGIN in location
        assert "spotify_error=access_denied" in location


# ---------------------------------------------------------------------------
# Browser binding (issue #238): the callback only completes in the browser
# that started the flow, and the PKCE verifier never travels in a URL.
# ---------------------------------------------------------------------------

COOKIE_NAME = "bummer_spotify_proxy"


def _start_flow():
    """POST /auth/preview-login and return (state, cookie_value, response)."""
    from urllib.parse import parse_qs, urlparse

    with patch("routers.auth_proxy.verify_supabase_jwt", return_value=TEST_USER_ID):
        response = client.post(
            "/auth/preview-login",
            data={
                "origin": VALID_ORIGIN,
                "client_id": TEST_CLIENT_ID,
                "supabase_token": TEST_SUPABASE_TOKEN,
            },
        )
    assert response.status_code == 302
    query = parse_qs(urlparse(response.headers["location"]).query)
    cookie_value = response.cookies.get(COOKIE_NAME)
    return query["state"][0], cookie_value, response


def _ok_token_response():
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = {
        "access_token": "sp-access-token",
        "refresh_token": "sp-refresh-token",
        "expires_in": 3600,
    }
    resp.raise_for_status = MagicMock()
    return resp


class TestBrowserBinding:
    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_preview_login_sets_httponly_binding_cookie(self):
        _, cookie_value, response = _start_flow()
        assert cookie_value
        set_cookie = response.headers["set-cookie"].lower()
        assert "httponly" in set_cookie
        assert "secure" in set_cookie
        assert "samesite=lax" in set_cookie
        assert "path=/api/auth/callback-proxy" in set_cookie

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_state_in_url_carries_no_pkce_verifier(self):
        state, _, _ = _start_flow()
        payload_b64 = state.split(".", 1)[0]
        payload = json.loads(
            base64.urlsafe_b64decode(payload_b64 + "=" * (-len(payload_b64) % 4))
        )
        assert "verifier" not in payload
        assert payload["nonce"]

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_completes_with_binding_cookie(self):
        state, cookie_value, _ = _start_flow()
        mock_db = MagicMock()
        with (
            patch(
                "routers.auth_proxy.requests.post", return_value=_ok_token_response()
            ) as mock_post,
            patch("routers.auth_proxy.get_service_db", return_value=mock_db),
        ):
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
                headers={"Cookie": f"{COOKIE_NAME}={cookie_value}"},
            )
        assert response.status_code == 302
        assert "proxy_success=true" in response.headers["location"]
        sent = mock_post.call_args.kwargs["data"]
        assert sent["code_verifier"]
        # The binding cookie is single-use.
        assert f"{COOKIE_NAME}=" in response.headers["set-cookie"]
        assert "max-age=0" in response.headers["set-cookie"].lower()

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_without_binding_cookie_is_rejected(self):
        """A victim who opens someone else's authorize link has no cookie."""
        state, _, _ = _start_flow()
        with (
            patch("routers.auth_proxy.requests.post") as mock_post,
            patch("routers.auth_proxy.get_service_db") as mock_db,
        ):
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
            )
        assert response.status_code == 400
        mock_post.assert_not_called()
        mock_db.assert_not_called()

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_with_another_flows_cookie_is_rejected(self):
        state, _, _ = _start_flow()
        _, other_cookie, _ = _start_flow()
        with (
            patch("routers.auth_proxy.requests.post") as mock_post,
            patch("routers.auth_proxy.get_service_db"),
        ):
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
                headers={"Cookie": f"{COOKIE_NAME}={other_cookie}"},
            )
        assert response.status_code == 400
        mock_post.assert_not_called()

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_callback_rejects_forged_cookie(self):
        state, cookie_value, _ = _start_flow()
        forged = cookie_value.split(".", 1)[0] + "." + "0" * 64
        with patch("routers.auth_proxy.requests.post") as mock_post:
            response = client.get(
                "/auth/callback-proxy",
                params={"code": "auth-code-123", "state": state},
                headers={"Cookie": f"{COOKIE_NAME}={forged}"},
            )
        assert response.status_code == 400
        mock_post.assert_not_called()


class TestOriginAllowlist:
    @pytest.mark.parametrize(
        "origin",
        [
            "https://bummer-git-main-toofanians-projects.vercel.app",
            "https://bummer-abc123def-toofanians-projects.vercel.app",
        ],
    )
    def test_accepts_bummer_preview_hosts(self, origin):
        from routers.auth_proxy import _validate_origin

        _validate_origin(origin)

    @pytest.mark.parametrize(
        "origin",
        [
            # Another Vercel project of the same team, or a project anyone can
            # name "<x>-toofanians-projects" in their own account.
            "https://evil-toofanians-projects.vercel.app",
            "https://otherapp-git-main-toofanians-projects.vercel.app",
            "https://bummer-git-main-toofanians-projects.vercel.app.evil.com",
            "http://bummer-git-main-toofanians-projects.vercel.app",
        ],
    )
    def test_rejects_other_hosts(self, origin):
        from fastapi import HTTPException

        from routers.auth_proxy import _validate_origin

        with pytest.raises(HTTPException):
            _validate_origin(origin)


class TestSpotifyErrorRedirect:
    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_error_value_is_url_encoded(self):
        state, cookie_value, _ = _start_flow()
        response = client.get(
            "/auth/callback-proxy",
            params={"error": "access_denied&proxy_success=true", "state": state},
            headers={"Cookie": f"{COOKIE_NAME}={cookie_value}"},
        )
        assert response.status_code == 302
        location = response.headers["location"]
        assert "proxy_success=true" not in location.split("?", 1)[1].split("&")
        assert "spotify_error=access_denied%26proxy_success%3Dtrue" in location


class TestBindingCookieDomain:
    @pytest.mark.parametrize(
        "request_host,redirect_uri,expected",
        [
            ("thedeathofshuffle.com", "https://thedeathofshuffle.com/api/x", None),
            (
                "thedeathofshuffle.com",
                "https://app.thedeathofshuffle.com/api/x",
                "thedeathofshuffle.com",
            ),
            (
                "app.thedeathofshuffle.com",
                "https://thedeathofshuffle.com/api/x",
                "thedeathofshuffle.com",
            ),
            ("evil.com", "https://thedeathofshuffle.com/api/x", None),
            ("notthedeathofshuffle.com", "https://thedeathofshuffle.com/x", None),
        ],
    )
    def test_cookie_reaches_callback_host(self, request_host, redirect_uri, expected):
        from routers.auth_proxy import _cookie_domain

        assert _cookie_domain(request_host, redirect_uri) == expected


class TestPreviewLoginOrigin:
    """A form posted from another site can't start a flow (login CSRF, #318).

    The browser's Origin header must match the preview origin in the form, so
    an attacker's page can't make a victim's browser start a flow that saves
    the victim's Spotify tokens on the attacker's Bummer account.
    """

    def _post(self, headers):
        with patch("routers.auth_proxy.verify_supabase_jwt", return_value=TEST_USER_ID):
            return client.post(
                "/auth/preview-login",
                data={
                    "origin": VALID_ORIGIN,
                    "client_id": TEST_CLIENT_ID,
                    "supabase_token": TEST_SUPABASE_TOKEN,
                },
                headers=headers,
            )

    @patch.dict("os.environ", _env_vars(), clear=False)
    def test_matching_origin_header_is_accepted(self):
        assert self._post({"Origin": VALID_ORIGIN}).status_code == 302

    @patch.dict("os.environ", _env_vars(), clear=False)
    @pytest.mark.parametrize(
        "header",
        [
            "https://evil.example.com",
            "null",
            "https://bummer-other-toofanians-projects.vercel.app",
        ],
    )
    def test_other_origin_header_is_rejected(self, header):
        response = self._post({"Origin": header})
        assert response.status_code == 403
        assert COOKIE_NAME not in response.cookies
