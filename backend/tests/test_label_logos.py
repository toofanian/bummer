"""Real label logos from MusicBrainz + Wikidata, fanart.tv fallback (#277)."""

from datetime import date, timedelta
from unittest.mock import MagicMock

import requests
from fastapi.testclient import TestClient

import label_logos
from auth_middleware import get_authed_db, get_current_user
from label_logos import (
    fanart_logo,
    find_label_candidates,
    normalize_label_name,
    resolve_label_logos,
    wikidata_logos,
)
from main import app

client = TestClient(app)

FAKE_USER = {"user_id": "user-1", "token": "fake-token"}


def teardown_function():
    app.dependency_overrides.clear()


def _resp(status=200, payload=None):
    r = MagicMock()
    r.status_code = status
    r.json.return_value = payload if payload is not None else {}
    if status >= 400:
        r.raise_for_status.side_effect = requests.HTTPError(f"{status}")
    else:
        r.raise_for_status.return_value = None
    return r


class FakeHttp:
    """Answers GETs by host: MusicBrainz, Wikidata SPARQL, fanart.tv."""

    def __init__(self, mb=None, sparql=None, fanart=None):
        self.mb = mb or {}
        self.sparql = sparql if sparql is not None else []
        self.fanart = fanart or {}
        self.calls = []

    def get(self, url, params=None, headers=None, timeout=None):
        self.calls.append((url, params, headers))
        if "musicbrainz.org" in url:
            q = params["query"]
            for name, payload in self.mb.items():
                if f'"{name}"' in q:
                    return (
                        payload
                        if isinstance(payload, MagicMock)
                        else _resp(payload=payload)
                    )
            return _resp(payload={"labels": []})
        if "query.wikidata.org" in url:
            if isinstance(self.sparql, MagicMock):
                return self.sparql
            return _resp(payload={"results": {"bindings": self.sparql}})
        if "fanart.tv" in url:
            mbid = url.rstrip("/").split("/")[-1]
            if mbid in self.fanart:
                return _resp(payload=self.fanart[mbid])
            return _resp(status=404)
        raise AssertionError(f"unexpected url {url}")


def _mb(*labels):
    return {"labels": list(labels)}


def _label(mbid, name, score=100, aliases=()):
    return {
        "id": mbid,
        "name": name,
        "score": score,
        "aliases": [{"name": a} for a in aliases],
    }


def _binding(mbid, filename):
    return {
        "mbid": {"value": mbid},
        "logo": {
            "value": f"http://commons.wikimedia.org/wiki/Special:FilePath/{filename}"
        },
    }


# --- normalize ----------------------------------------------------------------


def test_normalize_strips_case_punctuation_and_suffixes():
    assert normalize_label_name("Sub Pop Records") == "sub pop"
    assert normalize_label_name("  WARP  ") == "warp"
    assert normalize_label_name("Mom & Pop Music") == "mom and pop"
    assert normalize_label_name("4AD Ltd.") == "4ad"
    assert normalize_label_name("Matador Records, Inc.") == "matador"


def test_normalize_keeps_a_name_that_is_only_a_suffix():
    assert normalize_label_name("Music") == "music"


# --- MusicBrainz search -------------------------------------------------------


def test_candidates_keep_exact_name_or_alias_matches_in_score_order():
    http = FakeHttp(
        mb={
            "Sub Pop": _mb(
                _label("mb-other", "Sub Popular", 95),
                _label("mb-subpop", "Sub Pop", 100),
                _label("mb-alias", "SP Records", 90, aliases=["Sub Pop Records"]),
            )
        }
    )
    assert find_label_candidates("Sub Pop Records", http) == ["mb-subpop", "mb-alias"]


def test_candidates_drop_low_scores_and_cap_at_three():
    http = FakeHttp(
        mb={
            "Columbia": _mb(
                *[_label(f"mb-{i}", "Columbia", 100 - i) for i in range(5)],
                _label("mb-low", "Columbia", 40),
            )
        }
    )
    assert find_label_candidates("Columbia", http) == ["mb-0", "mb-1", "mb-2"]


def test_candidates_request_is_generic_and_identifies_the_app():
    http = FakeHttp()
    find_label_candidates("Warp Records", http)
    url, params, headers = http.calls[0]
    assert url == "https://musicbrainz.org/ws/2/label/"
    assert params["fmt"] == "json"
    assert '"Warp"' in params["query"]
    assert headers["User-Agent"].startswith("Bummer/")
    assert "@" not in headers["User-Agent"]


def test_candidates_escape_lucene_specials():
    http = FakeHttp()
    find_label_candidates('Say "Hi" (Records)', http)
    query = http.calls[0][1]["query"]
    assert '\\"Hi\\"' in query
    assert "\\(" in query


def test_candidates_raise_on_http_error_so_label_is_retried():
    http = FakeHttp(mb={"Warp": _resp(status=503)})
    try:
        find_label_candidates("Warp", http)
    except requests.RequestException:
        return
    raise AssertionError("expected RequestException")


# --- Wikidata -----------------------------------------------------------------


def test_wikidata_logos_maps_mbid_to_https_thumbnail():
    http = FakeHttp(sparql=[_binding("mb-1", "Sub%20Pop%20logo.svg")])
    assert wikidata_logos(["mb-1", "mb-2"], http) == {
        "mb-1": "https://commons.wikimedia.org/wiki/Special:FilePath/"
        "Sub%20Pop%20logo.svg?width=330"
    }
    url, params, headers = http.calls[0]
    assert url == "https://query.wikidata.org/sparql"
    assert '"mb-1"' in params["query"] and '"mb-2"' in params["query"]
    assert "P966" in params["query"] and "P154" in params["query"]
    assert headers["User-Agent"].startswith("Bummer/")


def test_wikidata_logos_skips_request_when_no_ids():
    http = FakeHttp()
    assert wikidata_logos([], http) == {}
    assert http.calls == []


def test_wikidata_logos_ignores_ids_that_are_not_uuids():
    http = FakeHttp()
    wikidata_logos(['x" } DROP', "mb-1"], http)
    assert "DROP" not in http.calls[0][1]["query"]


# --- fanart.tv ----------------------------------------------------------------


def test_fanart_prefers_colour_logo_with_most_likes():
    http = FakeHttp(
        fanart={
            "mb-1": {
                "musiclabel": [
                    {
                        "url": "https://assets.fanart.tv/w.png",
                        "colour": "white",
                        "likes": "9",
                    },
                    {
                        "url": "https://assets.fanart.tv/c1.png",
                        "colour": "colour",
                        "likes": "1",
                    },
                    {
                        "url": "https://assets.fanart.tv/c2.png",
                        "colour": "colour",
                        "likes": "3",
                    },
                ]
            }
        }
    )
    assert fanart_logo("mb-1", "key", http) == {
        "url": "https://assets.fanart.tv/c2.png",
        "dark": False,
    }
    url, params, _ = http.calls[0]
    assert url == "https://webservice.fanart.tv/v3/music/labels/mb-1"
    assert params == {"api_key": "key"}


def test_fanart_white_only_logo_is_marked_for_a_dark_background():
    http = FakeHttp(
        fanart={"mb-1": {"musiclabel": [{"url": "https://a/w.png", "colour": "white"}]}}
    )
    assert fanart_logo("mb-1", "key", http) == {"url": "https://a/w.png", "dark": True}


def test_fanart_not_found_is_none():
    assert fanart_logo("mb-x", "key", FakeHttp()) is None


# --- resolve ------------------------------------------------------------------


class Clock:
    def __init__(self):
        self.t = 0.0
        self.sleeps = []

    def now(self):
        return self.t

    def sleep(self, s):
        self.sleeps.append(s)
        self.t += s


def test_resolve_takes_wikidata_then_fanart_and_caches_misses():
    http = FakeHttp(
        mb={
            "Sub Pop": _mb(_label("mb-subpop", "Sub Pop")),
            "Warp": _mb(_label("mb-warp", "Warp")),
            "Nobody": _mb(_label("mb-nobody", "Nobody")),
        },
        sparql=[_binding("mb-subpop", "SubPop.svg")],
        fanart={
            "mb-warp": {
                "musiclabel": [{"url": "https://f/warp.png", "colour": "colour"}]
            }
        },
    )
    labels = [
        {"key": "sub pop", "name": "Sub Pop Records"},
        {"key": "warp", "name": "Warp"},
        {"key": "nobody", "name": "Nobody"},
        {"key": "unknown thing", "name": "Unknown Thing"},
    ]
    clock = Clock()
    resolved, pending = resolve_label_logos(
        labels, http, fanart_key="key", budget=30, now=clock.now, sleep=clock.sleep
    )
    assert pending == 0
    assert resolved == {
        "sub pop": {
            "url": "https://commons.wikimedia.org/wiki/Special:FilePath/SubPop.svg?width=330",
            "dark": False,
        },
        "warp": {"url": "https://f/warp.png", "dark": False},
        "nobody": None,
        "unknown thing": None,
    }


def test_resolve_waits_a_second_between_musicbrainz_requests():
    http = FakeHttp()
    clock = Clock()
    labels = [{"key": k, "name": k} for k in ("a1", "b2", "c3")]
    resolve_label_logos(labels, http, budget=30, now=clock.now, sleep=clock.sleep)
    assert len([c for c in http.calls if "musicbrainz" in c[0]]) == 3
    assert sum(clock.sleeps) >= 2.0


def test_resolve_stops_at_budget_and_reports_pending():
    http = FakeHttp()
    clock = Clock()
    labels = [{"key": f"l{i}", "name": f"Label {i}"} for i in range(10)]
    resolved, pending = resolve_label_logos(
        labels, http, budget=3.5, now=clock.now, sleep=clock.sleep
    )
    assert len(resolved) == 4
    assert pending == 6


def test_resolve_leaves_label_uncached_when_musicbrainz_fails():
    http = FakeHttp(mb={"Warp": _resp(status=503)})
    clock = Clock()
    resolved, pending = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}, {"key": "x", "name": "X Label"}],
        http,
        budget=30,
        now=clock.now,
        sleep=clock.sleep,
    )
    # A 503 means MusicBrainz is throttling us: stop this round.
    assert resolved == {}
    assert pending == 2


def test_resolve_leaves_matches_uncached_when_wikidata_fails():
    http = FakeHttp(
        mb={"Warp": _mb(_label("mb-warp", "Warp")), "Nada": _mb()},
        sparql=_resp(status=500),
    )
    clock = Clock()
    resolved, pending = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}, {"key": "nada", "name": "Nada"}],
        http,
        budget=30,
        now=clock.now,
        sleep=clock.sleep,
    )
    assert resolved == {"nada": None}
    assert pending == 1


def test_resolve_without_fanart_key_skips_fanart():
    http = FakeHttp(
        mb={"Warp": _mb(_label("mb-warp", "Warp"))},
        fanart={
            "mb-warp": {"musiclabel": [{"url": "https://f/w.png", "colour": "colour"}]}
        },
    )
    clock = Clock()
    resolved, _ = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}],
        http,
        fanart_key=None,
        budget=30,
        now=clock.now,
        sleep=clock.sleep,
    )
    assert resolved == {"warp": None}
    assert not any("fanart" in c[0] for c in http.calls)


def test_resolve_tries_each_candidate_on_fanart_until_one_has_a_logo():
    http = FakeHttp(
        mb={"Columbia": _mb(_label("mb-a", "Columbia"), _label("mb-b", "Columbia"))},
        fanart={
            "mb-b": {"musiclabel": [{"url": "https://f/b.png", "colour": "colour"}]}
        },
    )
    clock = Clock()
    resolved, _ = resolve_label_logos(
        [{"key": "columbia", "name": "Columbia"}],
        http,
        fanart_key="key",
        budget=30,
        now=clock.now,
        sleep=clock.sleep,
    )
    assert resolved == {"columbia": {"url": "https://f/b.png", "dark": False}}


# --- endpoint -----------------------------------------------------------------


def _logos_db(label_logos_cache):
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(data=[{"label_logos": label_logos_cache}])
    )
    return db


def _setup(db):
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: FAKE_USER


def _recent_miss(fanart=False, days_ago=1):
    day = (date.today() - timedelta(days=days_ago)).isoformat()
    return {"url": None, "checked": day, "fanart": fanart}


def test_endpoint_returns_cached_logos_without_lookups(monkeypatch):
    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    cached = {"warp": {"url": "https://f/w.png", "dark": False}, "nada": _recent_miss()}
    db = _logos_db(cached)
    _setup(db)
    called = MagicMock()
    monkeypatch.setattr(label_logos, "resolve_label_logos", called)
    res = client.post(
        "/library/label-logos",
        json={
            "labels": [{"key": "warp", "name": "Warp"}, {"key": "nada", "name": "Nada"}]
        },
    )
    assert res.status_code == 200
    assert res.json() == {
        "label_logos": {"warp": cached["warp"], "nada": None},
        "pending": 0,
    }
    called.assert_not_called()
    db.table.return_value.update.assert_not_called()


def test_endpoint_resolves_missing_labels_in_order_and_saves(monkeypatch):
    warp_miss = _recent_miss(fanart=True)
    db = _logos_db({"warp": warp_miss})
    _setup(db)
    seen = {}

    def fake_resolve(labels, http, fanart_key=None, **kw):
        seen["labels"] = labels
        seen["fanart_key"] = fanart_key
        return {
            "sub pop": {"url": "https://x/s.png", "dark": False},
            "matador": None,
        }, 0

    monkeypatch.setattr(label_logos, "resolve_label_logos", fake_resolve)
    monkeypatch.setenv("FANART_TV_API_KEY", "secret")
    res = client.post(
        "/library/label-logos",
        json={
            "labels": [
                {"key": "warp", "name": "Warp"},
                {"key": "sub pop", "name": "Sub Pop"},
                {"key": "matador", "name": "Matador"},
            ]
        },
    )
    assert seen["labels"] == [
        {"key": "sub pop", "name": "Sub Pop"},
        {"key": "matador", "name": "Matador"},
    ]
    assert seen["fanart_key"] == "secret"
    body = res.json()
    assert body["pending"] == 0
    assert body["label_logos"] == {
        "warp": None,
        "sub pop": {"url": "https://x/s.png", "dark": False},
        "matador": None,
    }
    db.table.return_value.update.assert_called_once_with(
        {
            "label_logos": {
                "warp": warp_miss,
                "sub pop": {"url": "https://x/s.png", "dark": False},
                "matador": {
                    "url": None,
                    "checked": date.today().isoformat(),
                    "fanart": True,
                },
            }
        }
    )


def _capture_resolve(monkeypatch):
    seen = {}

    def fake_resolve(labels, http, **kw):
        seen["keys"] = [lb["key"] for lb in labels]
        return {}, len(labels)

    monkeypatch.setattr(label_logos, "resolve_label_logos", fake_resolve)
    return seen


def test_endpoint_retries_a_miss_after_30_days(monkeypatch):
    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    _setup(
        _logos_db({"old": _recent_miss(days_ago=31), "new": _recent_miss(days_ago=29)})
    )
    seen = _capture_resolve(monkeypatch)
    client.post(
        "/library/label-logos",
        json={"labels": [{"key": "old", "name": "Old"}, {"key": "new", "name": "New"}]},
    )
    assert seen["keys"] == ["old"]


def test_endpoint_retries_misses_checked_before_the_fanart_key_was_set(monkeypatch):
    monkeypatch.setenv("FANART_TV_API_KEY", "secret")
    _setup(
        _logos_db(
            {"before": _recent_miss(fanart=False), "after": _recent_miss(fanart=True)}
        )
    )
    seen = _capture_resolve(monkeypatch)
    client.post(
        "/library/label-logos",
        json={
            "labels": [{"key": "before", "name": "B"}, {"key": "after", "name": "A"}]
        },
    )
    assert seen["keys"] == ["before"]


def test_endpoint_retries_bare_or_malformed_misses(monkeypatch):
    _setup(_logos_db({"bare": None, "bad": {"url": None, "checked": "nope"}}))
    seen = _capture_resolve(monkeypatch)
    client.post(
        "/library/label-logos",
        json={"labels": [{"key": "bare", "name": "B"}, {"key": "bad", "name": "X"}]},
    )
    assert seen["keys"] == ["bare", "bad"]


def test_endpoint_does_not_save_when_nothing_resolved(monkeypatch):
    db = _logos_db({})
    _setup(db)
    monkeypatch.setattr(label_logos, "resolve_label_logos", lambda *a, **k: ({}, 1))
    res = client.post(
        "/library/label-logos", json={"labels": [{"key": "a", "name": "A"}]}
    )
    assert res.json() == {"label_logos": {}, "pending": 1}
    db.table.return_value.update.assert_not_called()


def test_endpoint_rejects_oversized_requests():
    _setup(_logos_db({}))
    labels = [{"key": f"k{i}", "name": f"n{i}"} for i in range(5001)]
    assert (
        client.post("/library/label-logos", json={"labels": labels}).status_code == 422
    )
