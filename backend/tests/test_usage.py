"""App health stats (#508): batch intake, the public totals, the switch."""

import pytest
from fastapi.testclient import TestClient

import usage
from auth_middleware import get_current_user
from main import app

client = TestClient(app)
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


# --- public totals (thedeathofshuffle.com/health) -------------------------

RAW = {
    "days": 7,
    "generated_at": "2027-01-01T03:00:00+00:00",
    "accounts": 1000,
    "active": {"day": 4, "week": 120, "month": 400},
    "daily": [
        {"date": "2026-12-31", "active": 90, "signups": 3},
        {"date": "2027-01-01", "active": 88, "signups": 12},
    ],
    "funnel": {
        "signed_up": 60,
        "connected": 30,
        "has_music": 41,
        "played": 20,
        "organized": 2,
        "returned": 25,
    },
    "setup_stops": {"client_id": 9, "login": 1},
    "errors": [
        {
            "key": "spotify_unavailable",
            "people": 14,
            "times": 40,
            "last_at": "x",
            "route": "GET /playback/state",
        },
        {
            "key": "crash:TypeError",
            "people": 1,
            "times": 30,
            "last_at": "x",
            "route": "TypeError",
        },
    ],
    "routes": [
        {
            "route": "GET /startup",
            "people": 300,
            "calls": 2000,
            "avg_ms": 420,
            "slow": 12,
            "failed": 3,
        },
        {
            "route": "GET /export",
            "people": 2,
            "calls": 2,
            "avg_ms": 900,
            "slow": 0,
            "failed": 0,
        },
    ],
    "screens": [
        {"screen": "home", "people": 280, "opens": 5000},
        {"screen": "folder-manager", "people": 3, "opens": 4},
    ],
    "devices": {"phone": 250, "desktop": 3},
    "sync": {
        "runs": 500,
        "failed": 6,
        "people": 200,
        "median_ms": 2100,
        "p90_ms": 7000,
        "largest": 11000,
    },
    "connections": {"connected": 300, "reconnect_people": 7, "rate_limited_people": 0},
    "people": [
        {
            "id": ANON,
            "problems": 30,
            "last_at": "x",
            "last_key": "crash:TypeError",
            "device": "phone",
        }
    ],
}


@pytest.fixture(autouse=True)
def fresh_cache():
    from routers import usage as usage_router

    usage_router.clear_cache()
    yield
    usage_router.clear_cache()


def test_totals_hide_counts_under_five():
    out = usage.public_totals(RAW)
    assert out["active"] == {"day": None, "week": 120, "month": 400}
    assert [d["signups"] for d in out["daily"]] == [None, 12]
    assert out["funnel"]["organized"] is None
    assert out["funnel"]["connected"] == 30
    assert out["setup_stops"] == {"client_id": 9}
    assert out["devices"] == {"phone": 250, "desktop": None}
    assert out["connections"] == {
        "connected": 300,
        "reconnect_people": 7,
        "rate_limited_people": 0,
    }


def test_zero_is_not_hidden():
    """Nobody at all points to nobody: 0 stays 0."""
    out = usage.public_totals({**RAW, "active": {"day": 0, "week": 0, "month": 0}})
    assert out["active"] == {"day": 0, "week": 0, "month": 0}


def test_totals_drop_rows_that_fewer_than_five_people_share():
    out = usage.public_totals(RAW)
    assert [e["key"] for e in out["errors"]] == ["spotify_unavailable"]
    assert [r["route"] for r in out["routes"]] == ["GET /startup"]
    assert [s["screen"] for s in out["screens"]] == ["home"]


def test_totals_carry_no_ids_times_or_sizes():
    out = usage.public_totals(RAW)
    assert "people" not in out
    assert "last_at" not in out["errors"][0]
    assert "largest" not in out["sync"]
    assert ANON not in str(out)


def test_sync_is_hidden_when_fewer_than_five_people_synced():
    out = usage.public_totals(
        {
            **RAW,
            "sync": {"runs": 9, "failed": 1, "people": 2, "median_ms": 5, "p90_ms": 9},
        }
    )
    assert out["sync"] == {
        "runs": None,
        "failed": None,
        "median_ms": None,
        "p90_ms": None,
    }


def test_totals_survive_missing_parts():
    out = usage.public_totals({"days": 1})
    assert (
        out["errors"] == []
        and out["daily"] == []
        and out["active"] == {"day": None, "week": None, "month": None}
    )


def test_public_health_needs_no_sign_in(service):
    service.answer = RAW
    res = client.get("/public/health?days=30")
    assert res.status_code == 200
    assert res.json() == usage.public_totals(RAW)
    assert service.calls == [("usage_dashboard", {"p_days": 30})]


def test_public_health_is_cached(service):
    service.answer = RAW
    first = client.get("/public/health?days=7")
    client.get("/public/health?days=7")
    assert len(service.calls) == 1
    cache = first.headers["cache-control"]
    assert "public" in cache and "s-maxage=" in cache


def test_public_health_only_has_three_periods(service):
    service.answer = RAW
    for asked in (0, 1, 3, 7, 8, 999):
        client.get(f"/public/health?days={asked}")
    assert sorted({p["p_days"] for _, p in service.calls}) == [1, 7, 30]


def test_public_health_says_unavailable_when_the_database_fails(monkeypatch):
    db = FakeService(broken=True)
    monkeypatch.setattr("routers.usage.get_service_db", lambda: db)
    res = client.get("/public/health")
    assert res.status_code == 503
    assert "s-maxage=60" in res.headers["cache-control"]


def test_there_is_no_per_person_route(service):
    assert client.get(f"/admin/health/people/{ANON}").status_code == 404
    assert client.get("/admin/health").status_code == 404


# --- what /startup tells the app ---------------------------------------------


def test_usage_flags(monkeypatch):
    monkeypatch.setenv("USAGE_STATS", "on")
    assert usage.flags() == {"collect": True}
    monkeypatch.setenv("USAGE_STATS", "off")
    assert usage.flags() == {"collect": False}
