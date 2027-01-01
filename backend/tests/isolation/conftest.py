"""Many-user isolation harness (run by supabase/tests/run_isolation_tests.sh).

The real FastAPI app runs under uvicorn on a local port and talks to a real
PostgREST in front of a throwaway Postgres that has every migration, so RLS,
grants, constraints and triggers are the ones Supabase enforces. Each test
user gets a real signed JWT; only Spotify (faked per user) and Supabase Auth
(auth.users rows written with psql) are stand-ins.

Skipped unless the runner script set it up, so plain `pytest` ignores it.
"""

import os
import socket
import subprocess
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest

ENABLED = bool(os.getenv("ISOLATION_POSTGREST_URL"))


def pytest_collection_modifyitems(config, items):
    if ENABLED:
        return
    skip = pytest.mark.skip(reason="needs supabase/tests/run_isolation_tests.sh")
    for item in items:
        if "isolation" in str(item.fspath):
            item.add_marker(skip)


if ENABLED:
    import jwt
    import requests
    from cryptography.fernet import Fernet
    from cryptography.hazmat.primitives import serialization

    _KEY = serialization.load_pem_private_key(
        open(os.environ["ISOLATION_JWT_KEY"], "rb").read(), password=None
    )
    _PUBLIC = _KEY.public_key()
    POSTGREST = os.environ["ISOLATION_POSTGREST_URL"]

    def sign(claims: dict) -> str:
        now = datetime.now(timezone.utc)
        body = {"aud": "authenticated", "iat": now, "exp": now + timedelta(hours=2)}
        return jwt.encode(
            {**body, **claims}, _KEY, algorithm="ES256", headers={"kid": "test"}
        )

    SERVICE_KEY = sign({"role": "service_role"})
    os.environ.update(
        {
            "SUPABASE_URL": "http://supabase.invalid",
            "SUPABASE_ANON_KEY": sign({"role": "anon"}),
            "SUPABASE_SERVICE_KEY": SERVICE_KEY,
            "TOKEN_ENCRYPTION_KEY": Fernet.generate_key().decode(),
        }
    )


def sql(query: str) -> list[list[str]]:
    """Run SQL as the database owner (test setup and checks only)."""
    out = subprocess.run(
        [
            os.environ["ISOLATION_PSQL"],
            "-h",
            os.environ["ISOLATION_PG_HOST"],
            "-U",
            "postgres",
            "-d",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            "-tAF",
            "\t",
            "-c",
            query,
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return [line.split("\t") for line in out.splitlines() if line]


def user_tables() -> list[str]:
    """Every public table with a user_id column."""
    rows = sql(
        "SELECT table_name FROM information_schema.columns "
        "WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY 1"
    )
    return [r[0] for r in rows]


class FakeSpotify:
    """Per-user stand-in for spotipy.Spotify with just what the routes use."""

    def __init__(self, user_id: str):
        self.user_id = user_id
        self.recent: list[dict] = []
        self.saved: set[str] = set()
        self.lock = threading.Lock()

    def current_user_recently_played(self, limit=50):
        return {"items": list(self.recent)}

    def search(self, q, type="album", limit=10, **kw):
        return {"albums": {"items": []}, "artists": {"items": []}}

    def album(self, album_id):
        return {
            "id": album_id,
            "name": f"Album {album_id}",
            "artists": [{"name": "Artist", "id": "artist1"}],
            "images": [],
            "release_date": "2001",
            "total_tracks": 10,
            "label": "Label",
        }

    def _put(self, url, payload=None, **kw):
        with self.lock:
            self.saved.update(u.split(":")[-1] for u in (payload or {}).get("uris", []))

    def _delete(self, url, payload=None, **kw):
        with self.lock:
            self.saved.difference_update(
                u.split(":")[-1] for u in (payload or {}).get("uris", [])
            )


FAKE_SPOTIFY: dict[str, FakeSpotify] = {}


def recent_play(album_id: str, at: datetime, tracks: int = 3) -> list[dict]:
    """Recently played items (newest first) for one counted album play."""
    duration = 180_000
    items = [
        {
            "played_at": at.isoformat().replace("+00:00", "Z"),
            "context": None,
            "track": {
                "duration_ms": duration,
                "track_number": 1,
                "album": {"total_tracks": 10},
            },
        }
    ]
    for n in range(1, tracks + 1):
        items.append(
            {
                "played_at": (at + timedelta(milliseconds=duration * n))
                .isoformat()
                .replace("+00:00", "Z"),
                "context": {"uri": f"spotify:album:{album_id}"},
                "track": {
                    "duration_ms": duration,
                    "track_number": n,
                    "album": {"total_tracks": 10},
                },
            }
        )
    return list(reversed(items))


class User:
    """A signed-in test account. `call` goes through the backend; `rest`
    talks to PostgREST directly with the user's own JWT, as any browser
    holding the public anon key can."""

    def __init__(self, base_url: str, label: str):
        self.id = str(uuid.uuid4())
        self.label = label
        self.base = base_url
        sql(f"INSERT INTO auth.users(id) VALUES ('{self.id}')")
        self.token = sign({"sub": self.id, "role": "authenticated"})
        self.spotify = FakeSpotify(self.id)

    def connect_spotify(self):
        """A music_tokens row, as the backend writes on connect."""
        sql(
            "INSERT INTO public.music_tokens(user_id, client_id, access_token, "
            f"expires_at) VALUES ('{self.id}', 'cid', 'tok', now() + interval '1 hour')"
        )
        FAKE_SPOTIFY[self.id] = self.spotify

    def call(self, method: str, path: str, **kw) -> "requests.Response":
        headers = {"Authorization": f"Bearer {self.token}", **kw.pop("headers", {})}
        return requests.request(
            method, f"{self.base}{path}", headers=headers, timeout=60, **kw
        )

    def ok(self, method: str, path: str, **kw):
        res = self.call(method, path, **kw)
        assert res.status_code < 300, f"{method} {path}: {res.status_code} {res.text}"
        return res.json() if res.content else None

    def rest(self, method: str, path: str, **kw) -> "requests.Response":
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Prefer": "return=representation",
            **kw.pop("headers", {}),
        }
        return requests.request(
            method, f"{POSTGREST}/{path}", headers=headers, timeout=30, **kw
        )


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


@pytest.fixture(scope="session")
def api():
    """Base URL of the real app, wired to the local PostgREST."""
    import uvicorn
    from fastapi import Depends
    from postgrest import SyncPostgrestClient
    from slowapi import Limiter

    import auth_middleware
    import db
    import main
    import routers.saved_albums as saved_albums
    import spotify_client
    from auth_middleware import get_current_user

    mp = pytest.MonkeyPatch()

    def _postgrest(api_key, bearer):
        return SyncPostgrestClient(
            POSTGREST,
            headers={"apiKey": api_key, "Authorization": f"Bearer {bearer}"},
            http_client=db._shared_http_client(),
        )

    mp.setattr(db, "_postgrest", _postgrest)
    db.reset_clients()

    class _Jwks:
        def get_signing_key_from_jwt(self, token):
            return type("K", (), {"key": _PUBLIC})()

    mp.setattr(auth_middleware, "_get_jwks_client", lambda: _Jwks())

    class _AuthAdmin:
        def delete_user(self, user_id):
            sql(f"DELETE FROM auth.users WHERE id = '{user_id}'")

    mp.setattr(db, "get_auth_admin", lambda: _AuthAdmin())
    import routers.auth as auth_router

    mp.setattr(auth_router, "get_auth_admin", lambda: _AuthAdmin())

    # Rate limits are per user and per instance; the tests make many calls.
    import gc

    for obj in gc.get_objects():
        if isinstance(obj, Limiter):
            obj.enabled = False

    def fake_spotify(user: dict = Depends(get_current_user)):
        sp = FAKE_SPOTIFY.get(user["user_id"])
        if sp is None:
            raise spotify_client.NoServiceConnected()
        return sp

    def fake_optional(user: dict = Depends(get_current_user)):
        return FAKE_SPOTIFY.get(user["user_id"])

    main.app.dependency_overrides[spotify_client.get_user_spotify] = fake_spotify
    main.app.dependency_overrides[spotify_client.get_optional_user_spotify] = (
        fake_optional
    )
    main.app.dependency_overrides[saved_albums.optional_user_spotify] = fake_optional
    import routers.home as home

    for module in (spotify_client, home, saved_albums):
        mp.setattr(
            module, "get_spotify_for_user", lambda user_id, _db: FAKE_SPOTIFY[user_id]
        )

    port = _free_port()
    server = uvicorn.Server(
        uvicorn.Config(main.app, host="127.0.0.1", port=port, log_level="warning")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 15
    while not server.started:
        assert time.time() < deadline, "app did not start"
        time.sleep(0.05)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(timeout=5)
    main.app.dependency_overrides.clear()
    mp.undo()


@pytest.fixture
def make_user(api):
    def make(label: str = "") -> User:
        return User(api, label)

    return make
