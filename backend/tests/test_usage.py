"""App health stats (#508): batch intake, the owner-only dashboard, the switch."""

import pytest
from fastapi.testclient import TestClient

import usage
from auth_middleware import get_current_user
from main import app

client = TestClient(app)
OWNER = {"user_id": "11111111-1111-1111-1111-111111111111", "token": "t"}
STRANGER = {"user_id": "22222222-2222-2222-2222-222222222222", "token": "t"}
ANON = "33333333-3333-3333-3333-333333333333"


class _Rpc:
    def __init__(self, db, name, params):
        self.db, self.name, self.params = db, name, params

    def execute(self):
        self.db.calls.append((self.name, self.params))
        if self.db.broken:
            raise RuntimeError("database down")

        class R:
            data = self.db.answer

        return R()


class FakeService:
    def __init__(self, answer=None, broken=False):
        self.calls, self.answer, self.broken = [], answer, broken

    def rpc(self, name, params):
        return _Rpc(self, name, params)


@pytest.fixture
def service(monkeypatch):
    db = FakeService(answer={"days": 7})
    monkeypatch.setattr("routers.usage.get_service_db", lambda: db)
    return db


@pytest.fixture
def as_user():
    def sign_in(user):
        app.dependency_overrides[get_current_user] = lambda: user

    yield sign_in
    app.dependency_overrides.clear()


@pytest.fixture
def owner_env(monkeypatch):
    monkeypatch.setenv("OWNER_USER_IDS", OWNER["user_id"])


# --- cleaning a batch -------------------------------------------------------


def test_clean_keeps_known_events():
    events = usage.clean_events(
        [
            {"kind": "open", "name": "app"},
            {"kind": "view", "name": "library-artists"},
            {"kind": "calls", "name": "PUT /playback/play", "count": 3, "ms": 900},
            {
                "kind": "api",
                "name": "GET /library/albums/{album_id}/tracks",
                "status": 502,
                "code": "spotify_unavailable",
                "ms": 4100,
                "ago": 12,
            },
            {"kind": "crash", "name": "TypeError", "code": "render"},
            {
                "kind": "sync",
                "name": "library",
                "code": "ok",
                "ms": 5200,
                "count": 1234,
            },
        ]
    )
    assert [e["kind"] for e in events] == [
        "open",
        "view",
        "calls",
        "api",
        "crash",
        "sync",
    ]
    assert events[3] == {
        "kind": "api",
        "name": "GET /library/albums/{album_id}/tracks",
        "status": 502,
        "code": "spotify_unavailable",
        "ms": 4100,
        "count": None,
        "ago": 12,
    }
    # Library size is kept coarse: rounded down to the hundred.
    assert events[5]["count"] == 1200


@pytest.mark.parametrize(
    "event",
    [
        {"kind": "secret", "name": "x"},
        {"kind": "view", "name": "Abbey Road"},  # a screen is a slug, never a title
        {"kind": "view", "name": "a" * 41},
        {"kind": "calls", "name": "PUT /labels/aliases/Sub Pop", "count": 1},
        {"kind": "calls", "name": "GET /library/spotify-search?q=beatles", "count": 1},
        {"kind": "api", "name": "GET /not-a-route", "status": 404},
        {"kind": "crash", "name": "Cannot read 'Abbey Road'"},
        {"kind": "open", "name": "anything"},
        {"kind": "sync", "name": "library", "code": "who knows"},
        "not an object",
    ],
)
def test_clean_drops_anything_that_could_carry_content(event):
    assert usage.clean_events([event]) == []


def test_clean_drops_codes_that_are_not_error_codes():
    [event] = usage.clean_events(
        [
            {
                "kind": "api",
                "name": "PUT /playback/play",
                "status": 500,
                "code": "Abbey Road!",
            }
        ]
    )
    assert event["code"] is None


def test_clean_clamps_numbers_and_caps_the_batch():
    [event] = usage.clean_events(
        [
            {
                "kind": "api",
                "name": "PUT /playback/play",
                "status": 9999,
                "ms": -5,
                "ago": 10**9,
            }
        ]
    )
    assert event["status"] is None and event["ms"] is None and event["ago"] == 86400
    many = [{"kind": "view", "name": "home"}] * 80
    assert len(usage.clean_events(many)) == usage.MAX_BATCH


def test_known_routes_come_from_the_app():
    routes = usage.known_routes()
    assert "PUT /playback/play" in routes
    assert "DELETE /collections/{collection_id}/albums/{album_id}" in routes
    assert "POST /usage" not in routes  # the intake never reports itself


def test_frontend_route_list_matches_the_backend():
    """frontend/src/lib/usageRoutes.js turns a path into its route pattern; it
    must list exactly the backend's routes."""
    import pathlib
    import re

    js = (
        pathlib.Path(__file__).resolve().parents[2] / "frontend/src/lib/usageRoutes.js"
    ).read_text()
    listed = set(re.findall(r"'((?:GET|POST|PUT|PATCH|DELETE) /[^']*)'", js))
    assert listed == usage.known_routes()


# --- POST /usage ------------------------------------------------------------


BATCH = {
    "device": "phone",
    "build": "abc1234",
    "events": [{"kind": "view", "name": "home"}],
}


def test_intake_is_off_unless_switched_on(monkeypatch, service, as_user):
    monkeypatch.delenv("USAGE_STATS", raising=False)
    as_user(STRANGER)
    res = client.post("/usage", json=BATCH)
    assert res.status_code == 204
    assert service.calls == []


def test_intake_records_a_cleaned_batch(monkeypatch, service, as_user):
    monkeypatch.setenv("USAGE_STATS", "on")
    as_user(STRANGER)
    res = client.post(
        "/usage",
        json={
            **BATCH,
            "events": BATCH["events"] + [{"kind": "view", "name": "Abbey Road"}],
        },
    )
    assert res.status_code == 204
    [(name, params)] = service.calls
    assert name == "record_usage"
    assert params["p_user"] == STRANGER["user_id"]
    assert params["p_device"] == "phone"
    assert params["p_build"] == "abc1234"
    assert [e["name"] for e in params["p_events"]] == ["home"]


def test_intake_drops_unknown_device_and_odd_builds(monkeypatch, service, as_user):
    monkeypatch.setenv("USAGE_STATS", "on")
    as_user(STRANGER)
    client.post("/usage", json={**BATCH, "device": "fridge", "build": "<script>"})
    [(_, params)] = service.calls
    assert params["p_device"] is None and params["p_build"] is None


def test_intake_fails_silently(monkeypatch, as_user):
    monkeypatch.setenv("USAGE_STATS", "on")
    monkeypatch.setattr(
        "routers.usage.get_service_db", lambda: FakeService(broken=True)
    )
    as_user(STRANGER)
    assert client.post("/usage", json=BATCH).status_code == 204
    assert client.post("/usage", content=b"not json").status_code == 204
    assert client.post("/usage", json=[1, 2]).status_code == 204


def test_intake_skips_empty_batches(monkeypatch, service, as_user):
    monkeypatch.setenv("USAGE_STATS", "on")
    as_user(STRANGER)
    client.post("/usage", json={**BATCH, "events": [{"kind": "nope", "name": "x"}]})
    assert service.calls == []


def test_intake_needs_a_signed_in_user(monkeypatch, service):
    monkeypatch.setenv("USAGE_STATS", "on")
    assert client.post("/usage", json=BATCH).status_code == 401
    assert service.calls == []


# --- dashboard: owner only ----------------------------------------------------


def test_dashboard_is_not_found_for_anyone_else(owner_env, service, as_user):
    as_user(STRANGER)
    assert client.get("/admin/health").status_code == 404
    assert client.get(f"/admin/health/people/{ANON}").status_code == 404
    assert service.calls == []


def test_dashboard_is_not_found_when_no_owner_is_set(monkeypatch, service, as_user):
    monkeypatch.delenv("OWNER_USER_IDS", raising=False)
    as_user(OWNER)
    assert client.get("/admin/health").status_code == 404
    assert service.calls == []


def test_dashboard_needs_sign_in(owner_env, service):
    assert client.get("/admin/health").status_code == 401


def test_owner_sees_the_dashboard(owner_env, service, as_user):
    as_user(OWNER)
    res = client.get("/admin/health?days=30")
    assert res.status_code == 200
    assert res.json() == {"days": 7}
    assert service.calls == [("usage_dashboard", {"p_days": 30})]


def test_dashboard_days_are_kept_in_range(owner_env, service, as_user):
    as_user(OWNER)
    client.get("/admin/health?days=999")
    client.get("/admin/health?days=0")
    assert [p["p_days"] for _, p in service.calls] == [30, 1]


def test_owner_sees_one_persons_path(owner_env, service, as_user):
    as_user(OWNER)
    res = client.get(f"/admin/health/people/{ANON}")
    assert res.status_code == 200
    assert service.calls == [("usage_person", {"p_anon": ANON})]


def test_path_needs_a_real_id(owner_env, service, as_user):
    as_user(OWNER)
    assert client.get("/admin/health/people/not-an-id").status_code == 404
    assert service.calls == []


def test_owner_list_allows_several_ids(monkeypatch):
    monkeypatch.setenv("OWNER_USER_IDS", f" {STRANGER['user_id']} , {OWNER['user_id']}")
    assert usage.is_owner(OWNER["user_id"])
    assert not usage.is_owner("someone-else")


# --- what /startup tells the app ---------------------------------------------


def test_usage_flags(monkeypatch):
    monkeypatch.setenv("USAGE_STATS", "on")
    monkeypatch.setenv("OWNER_USER_IDS", OWNER["user_id"])
    assert usage.flags(OWNER["user_id"]) == {"collect": True, "owner": True}
    monkeypatch.setenv("USAGE_STATS", "off")
    assert usage.flags(STRANGER["user_id"]) == {"collect": False, "owner": False}
