"""Real label logos from Wikidata, fanart.tv fallback (#277, #294)."""

from datetime import date, timedelta
from unittest.mock import MagicMock

import requests
from fastapi.testclient import TestClient
from postgrest.types import ReturnMethod

import label_logos
from auth_middleware import get_authed_db, get_current_user
from label_logos import (
    fanart_logo,
    name_variants,
    normalize_label_name,
    resolve_label_logos,
    wikidata_matches,
)
from main import app

client = TestClient(app)

FAKE_USER = {"user_id": "user-1", "token": "fake-token"}

COMMONS = "http://commons.wikimedia.org/wiki/Special:FilePath/"


def teardown_function():
    app.dependency_overrides.clear()


def _resp(status=200, payload=None):
    r = MagicMock()
    r.status_code = status
    r.json.return_value = payload if payload is not None else {}
    if status >= 400:
        r.raise_for_status.side_effect = requests.HTTPError(f"{status}", response=r)
    else:
        r.raise_for_status.return_value = None
    return r


def _row(name, item, logo=None, mbid=None, title=None):
    b = {
        "name": {"value": name},
        "item": {"value": f"http://www.wikidata.org/entity/{item}"},
    }
    if logo:
        b["logo"] = {"value": COMMONS + logo}
    if mbid:
        b["mbid"] = {"value": mbid}
    if title:
        b["title"] = {"value": title}
    return b


class FakeHttp:
    """Answers Wikidata SPARQL (rows whose ?name is in the query) and fanart.tv."""

    def __init__(
        self, rows=(), fanart=None, sparql_status=200, wiki=None, wiki_status=200
    ):
        self.rows = list(rows)
        self.wiki = wiki or {}  # article title -> lead image thumbnail URL
        self.wiki_status = wiki_status
        self.fanart = fanart or {}
        self.sparql_status = sparql_status
        self.calls = []

    def post(self, url, data=None, headers=None, timeout=None):
        # SPARQL goes as a POST: a batch of names is too long for a URL (#444).
        self.calls.append((url, data, headers))
        if "query.wikidata.org" in url:
            if self.sparql_status != 200:
                return _resp(status=self.sparql_status)
            q = data["query"]
            rows = [r for r in self.rows if f'"{r["name"]["value"]}"@' in q]
            return _resp(payload={"results": {"bindings": rows}})
        raise AssertionError(f"unexpected POST {url}")

    def get(self, url, params=None, headers=None, timeout=None):
        self.calls.append((url, params, headers))
        if "query.wikidata.org" in url:
            raise AssertionError("SPARQL must be a POST")
        if "en.wikipedia.org" in url:
            if self.wiki_status != 200:
                return _resp(status=self.wiki_status)
            pages = []
            for t in params["titles"].split("|"):
                page = {"title": t}
                if t in self.wiki:
                    page["thumbnail"] = {"source": self.wiki[t]}
                pages.append(page)
            return _resp(payload={"query": {"pages": pages}})
        if "fanart.tv" in url:
            mbid = url.rstrip("/").split("/")[-1]
            if mbid in self.fanart:
                return _resp(payload=self.fanart[mbid])
            return _resp(status=404)
        raise AssertionError(f"unexpected url {url}")


def _sparql_calls(http):
    return [c for c in http.calls if "wikidata" in c[0]]


# --- names --------------------------------------------------------------------


def test_normalize_strips_case_punctuation_and_suffixes():
    assert normalize_label_name("Sub Pop Records") == "sub pop"
    assert normalize_label_name("  WARP  ") == "warp"
    assert normalize_label_name("Mom & Pop Music") == "mom and pop"
    assert normalize_label_name("4AD Ltd.") == "4ad"
    assert normalize_label_name("Matador Records, Inc.") == "matador"
    assert normalize_label_name("RCA Records Label") == "rca"
    assert normalize_label_name("Domino Recording Co") == "domino"


def test_normalize_keeps_a_name_that_is_only_a_suffix():
    assert normalize_label_name("Music") == "music"


def test_name_variants_try_each_part_of_a_co_label():
    assert name_variants("Rhino/Warner Records") == [
        "Rhino/Warner Records",
        "Rhino",
        "Rhino Records",
        "Warner Records",
        "Warner",
    ]
    assert name_variants("Anti/Epitaph") == [
        "Anti/Epitaph",
        "Anti",
        "Anti Records",
        "Epitaph",
        "Epitaph Records",
    ]


def test_name_variants_try_the_name_then_common_spellings():
    assert name_variants("Reprise") == ["Reprise", "Reprise Records"]
    assert name_variants("Atlantic Records") == ["Atlantic Records", "Atlantic"]
    assert name_variants("RCA Records Label") == [
        "RCA Records Label",
        "RCA",
        "RCA Records",
    ]
    assert name_variants("Domino Recording Co") == [
        "Domino Recording Co",
        "Domino",
        "Domino Records",
        "Domino Recording Company",
    ]


# --- Wikidata -----------------------------------------------------------------


def test_wikidata_matches_one_query_for_many_labels():
    http = FakeHttp(
        rows=[
            _row("Atlantic Records", "Q1", "Atlantic%20logo.svg", "mb-atl"),
            _row("Reprise Records", "Q2", None, "mb-rep"),
        ]
    )
    out = wikidata_matches(
        [
            {"key": "atlantic", "name": "Atlantic Records"},
            {"key": "reprise", "name": "Reprise"},
        ],
        http,
    )
    assert len(_sparql_calls(http)) == 1
    url, params, headers = http.calls[0]
    assert url == "https://query.wikidata.org/sparql"
    assert headers["User-Agent"].startswith("Bummer/")
    assert "@" not in headers["User-Agent"].split("(")[0]
    assert "Q18127" in params["query"] and "P154" in params["query"]
    assert out == {
        "atlantic": [
            {
                "logo": "https://commons.wikimedia.org/wiki/Special:FilePath/"
                "Atlantic%20logo.svg?width=330",
                "mbid": "mb-atl",
                "title": None,
            }
        ],
        "reprise": [{"logo": None, "mbid": "mb-rep", "title": None}],
    }


def test_wikidata_matches_prefer_the_exact_name_over_a_variant():
    http = FakeHttp(
        rows=[
            _row("Domino", "Q9", "Domino%20game.png"),
            _row("Domino Recording Co", "Q10", "Domino%20Recording.svg"),
        ]
    )
    out = wikidata_matches([{"key": "domino", "name": "Domino Recording Co"}], http)
    assert out["domino"][0]["logo"].endswith("Domino%20Recording.svg?width=330")


def test_wikidata_matches_merge_rows_of_one_item():
    http = FakeHttp(
        rows=[
            _row("Rhino", "Q5", None, "mb-rhino"),
            _row("Rhino", "Q5", "Rhino.svg", None),
        ]
    )
    out = wikidata_matches([{"key": "rhino", "name": "Rhino"}], http)
    assert out["rhino"] == [
        {
            "logo": "https://commons.wikimedia.org/wiki/Special:FilePath/Rhino.svg?width=330",
            "mbid": "mb-rhino",
            "title": None,
        }
    ]


def test_wikidata_matches_escape_quotes_in_names():
    http = FakeHttp()
    wikidata_matches([{"key": "x", "name": 'Say "Hi"\\ Records'}], http)
    q = http.calls[0][1]["query"]
    assert '\\"Hi\\"' in q
    assert '"Hi"\\ ' not in q


def test_wikidata_matches_raise_on_http_error():
    http = FakeHttp(sparql_status=429)
    try:
        wikidata_matches([{"key": "x", "name": "X"}], http)
    except requests.RequestException:
        return
    raise AssertionError("expected RequestException")


# --- Wikipedia ----------------------------------------------------------------


def test_wikidata_matches_return_the_english_wikipedia_title():
    http = FakeHttp(rows=[_row("Matador", "Q7", None, "mb-mat", "Matador Records")])
    out = wikidata_matches([{"key": "matador", "name": "Matador"}], http)
    assert out["matador"] == [
        {"logo": None, "mbid": "mb-mat", "title": "Matador Records"}
    ]
    assert "en.wikipedia.org" in http.calls[0][1]["query"]


def test_wikipedia_images_batch_titles_and_follow_redirects():
    from label_logos import wikipedia_images

    http = FakeHttp()

    def get(url, params=None, headers=None, timeout=None):
        http.calls.append((url, params, headers))
        return _resp(
            payload={
                "query": {
                    "normalized": [{"from": "4ad", "to": "4ad"}],
                    "redirects": [
                        {"from": "Warp Records", "to": "Warp (record label)"}
                    ],
                    "pages": [
                        {
                            "title": "Warp (record label)",
                            "thumbnail": {
                                "source": "https://upload.wikimedia.org/w.png"
                            },
                        },
                        {"title": "Matador Records"},
                    ],
                }
            }
        )

    http.get = get
    out = wikipedia_images(["Warp Records", "Matador Records"], http)
    assert out == {"Warp Records": "https://upload.wikimedia.org/w.png"}
    url, params, headers = http.calls[0]
    assert url == "https://en.wikipedia.org/w/api.php"
    assert params["titles"] == "Warp Records|Matador Records"
    assert params["prop"] == "pageimages"
    assert params["pilicense"] == "any"
    assert params["pithumbsize"] == 330
    assert headers["User-Agent"].startswith("Bummer/")


def test_wikipedia_images_split_into_requests_of_50():
    from label_logos import wikipedia_images

    http = FakeHttp()
    wikipedia_images([f"T{i}" for i in range(120)], http)
    assert [len(c[1]["titles"].split("|")) for c in http.calls] == [50, 50, 20]


def test_resolve_uses_the_wikipedia_image_when_commons_has_no_logo():
    http = FakeHttp(
        rows=[
            _row("Sub Pop", "Q1", "SubPop.svg", "mb-1", "Sub Pop"),
            _row("Matador", "Q2", None, "mb-2", "Matador Records"),
            _row("Nonesuch", "Q3", None, "mb-3", "Nonesuch Records"),
        ],
        wiki={"Matador Records": "https://upload.wikimedia.org/matador.png"},
    )
    resolved, pending = resolve_label_logos(
        [
            {"key": "sub pop", "name": "Sub Pop"},
            {"key": "matador", "name": "Matador"},
            {"key": "nonesuch", "name": "Nonesuch"},
        ],
        http,
        budget=30,
    )
    assert pending == 0
    assert resolved["matador"] == {
        "url": "https://upload.wikimedia.org/matador.png",
        "dark": False,
    }
    assert resolved["nonesuch"] is None
    assert resolved["sub pop"]["url"].endswith("SubPop.svg?width=330")
    wiki_calls = [c for c in http.calls if "wikipedia" in c[0]]
    assert len(wiki_calls) == 1
    assert wiki_calls[0][1]["titles"] == "Matador Records|Nonesuch Records"


def test_resolve_leaves_labels_uncached_when_wikipedia_fails():
    http = FakeHttp(
        rows=[
            _row("Matador", "Q2", None, "mb-2", "Matador Records"),
            _row("Sub Pop", "Q1", "S.svg"),
        ],
        wiki_status=503,
    )
    resolved, pending = resolve_label_logos(
        [{"key": "matador", "name": "Matador"}, {"key": "sub pop", "name": "Sub Pop"}],
        http,
        budget=30,
    )
    assert "matador" not in resolved
    assert resolved["sub pop"]["url"].endswith("S.svg?width=330")
    assert pending == 1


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
    url, params, headers = http.calls[0]
    assert url == "https://webservice.fanart.tv/v3/music/labels/mb-1"
    assert not params and headers["api-key"] == "key"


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

    def now(self):
        return self.t

    def advance(self, s):
        self.t += s


def test_resolve_takes_wikidata_then_fanart_and_caches_misses():
    http = FakeHttp(
        rows=[
            _row("Sub Pop", "Q1", "SubPop.svg", "mb-subpop"),
            _row("Warp Records", "Q2", None, "mb-warp"),
            _row("Nobody", "Q3", None, "mb-nobody"),
        ],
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
    resolved, pending = resolve_label_logos(labels, http, fanart_key="key", budget=30)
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


def test_resolve_queries_wikidata_in_batches_within_budget():
    clock = Clock()
    http = FakeHttp()
    real_post = http.post

    def slow_post(*a, **k):
        clock.advance(4)
        return real_post(*a, **k)

    http.post = slow_post
    labels = [{"key": f"l{i}", "name": f"Label {i}"} for i in range(100)]
    resolved, pending = resolve_label_logos(
        labels, http, budget=10, batch=25, now=clock.now
    )
    # 3 batches start before the budget runs out (t=0, 4, 8); the 4th does not.
    assert len(_sparql_calls(http)) == 3
    assert len(resolved) == 75
    assert pending == 25


def test_resolve_stops_and_leaves_labels_uncached_when_wikidata_fails():
    http = FakeHttp(sparql_status=500)
    resolved, pending = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}, {"key": "x", "name": "X"}], http, budget=30
    )
    assert resolved == {}
    assert pending == 2


def test_resolve_logs_why_wikidata_failed(caplog):
    http = FakeHttp(sparql_status=414)
    with caplog.at_level("WARNING", logger="label_logos"):
        resolve_label_logos([{"key": "warp", "name": "Warp"}], http, budget=30)
    assert "Wikidata" in caplog.text and "414" in caplog.text


def test_wikidata_matches_send_the_query_as_a_post_form():
    http = FakeHttp(rows=[_row("Warp", "Q2", "Warp.svg")])
    out = wikidata_matches([{"key": "warp", "name": "Warp"}], http)
    url, data, headers = http.calls[0]
    assert url == "https://query.wikidata.org/sparql"
    assert data["format"] == "json" and '"Warp"@en' in data["query"]
    assert out["warp"][0]["logo"].endswith("Warp.svg?width=330")


def test_direct_logo_url_skips_the_commons_redirect_for_svg():
    import hashlib

    from label_logos import direct_logo_url

    name = "XL_Recordings_Logo.svg"
    h = hashlib.md5(name.encode()).hexdigest()
    assert direct_logo_url(
        "https://commons.wikimedia.org/wiki/Special:FilePath/XL%20Recordings%20Logo.svg?width=330"
    ) == (
        f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/"
        f"{name}/330px-{name}.png"
    )
    # First letter is capitalised the way Commons stores file names.
    assert "/Abc.svg/330px-Abc.svg.png" in direct_logo_url(
        "https://commons.wikimedia.org/wiki/Special:FilePath/abc.svg?width=330"
    )
    # Non-ASCII names are hashed as UTF-8 and quoted in the path.
    accented = direct_logo_url(
        "https://commons.wikimedia.org/wiki/Special:FilePath/D%C3%A9cca.svg?width=330"
    )
    h2 = hashlib.md5("Décca.svg".encode()).hexdigest()
    assert (
        f"/thumb/{h2[0]}/{h2[:2]}/D%C3%A9cca.svg/330px-D%C3%A9cca.svg.png" in accented
    )


def test_direct_logo_url_leaves_other_urls_alone():
    from label_logos import direct_logo_url

    for url in [
        # A raster image smaller than 330 px has no 330 px thumbnail.
        "https://commons.wikimedia.org/wiki/Special:FilePath/XO%20-%202.gif?width=330",
        "https://thumb.wikimedia.org/wikipedia/en/thumb/6/6f/4AD.svg/330px-4AD.svg.png",
        "https://f/warp.png",
        None,
    ]:
        assert direct_logo_url(url) == url


def test_failure_logs_never_include_the_fanart_key(caplog):
    http = FakeHttp(rows=[_row("Warp", "Q2", None, "mb-warp")])
    real_get = http.get

    def get(url, params=None, headers=None, timeout=None):
        if "fanart" in url:
            # requests puts the whole URL in its error text.
            raise requests.HTTPError(
                f"500 Server Error for url: {url}?api_key=SECRETKEY",
                response=MagicMock(status_code=500),
            )
        return real_get(url, params=params, headers=headers, timeout=timeout)

    http.get = get
    with caplog.at_level("WARNING", logger="label_logos"):
        resolve_label_logos(
            [{"key": "warp", "name": "Warp"}], http, fanart_key="SECRETKEY", budget=30
        )
    assert "fanart.tv" in caplog.text and "500" in caplog.text
    assert "SECRETKEY" not in caplog.text
    assert "http" not in caplog.text


def test_fanart_key_goes_in_a_header_not_the_url():
    from label_logos import fanart_logo

    http = FakeHttp(
        fanart={"mb-warp": {"musiclabel": [{"url": "https://f/w.png", "colour": "x"}]}}
    )
    assert fanart_logo("mb-warp", "SECRETKEY", http)["url"] == "https://f/w.png"
    url, params, headers = http.calls[0]
    assert headers["api-key"] == "SECRETKEY"
    assert "SECRETKEY" not in url and not (params or {}).get("api_key")


def test_resolve_without_fanart_key_skips_fanart():
    http = FakeHttp(
        rows=[_row("Warp", "Q2", None, "mb-warp")],
        fanart={
            "mb-warp": {"musiclabel": [{"url": "https://f/w.png", "colour": "colour"}]}
        },
    )
    resolved, _ = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}], http, fanart_key=None, budget=30
    )
    assert resolved == {"warp": None}
    assert not any("fanart" in c[0] for c in http.calls)


def test_resolve_leaves_a_label_uncached_when_fanart_fails():
    http = FakeHttp(rows=[_row("Warp", "Q2", None, "mb-warp")])
    real_get = http.get

    def get(url, **k):
        if "fanart" in url:
            raise requests.ConnectionError("down")
        return real_get(url, **k)

    http.get = get
    resolved, pending = resolve_label_logos(
        [{"key": "warp", "name": "Warp"}], http, fanart_key="key", budget=30
    )
    assert resolved == {}
    assert pending == 1


def test_resolve_tries_each_match_on_fanart_until_one_has_a_logo():
    http = FakeHttp(
        rows=[
            _row("Columbia", "Q1", None, "mb-a"),
            _row("Columbia", "Q2", None, "mb-b"),
        ],
        fanart={
            "mb-b": {"musiclabel": [{"url": "https://f/b.png", "colour": "colour"}]}
        },
    )
    resolved, _ = resolve_label_logos(
        [{"key": "columbia", "name": "Columbia"}], http, fanart_key="key", budget=30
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
    return {"url": None, "checked": day, "fanart": fanart, "v": 3}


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


def test_endpoint_answers_commons_svg_logos_without_the_redirect(monkeypatch):
    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/SubPop.svg?width=330"
    _setup(_logos_db({"sub pop": {"url": url, "dark": False}}))
    monkeypatch.setattr(label_logos, "resolve_label_logos", MagicMock())
    res = client.post(
        "/library/label-logos", json={"labels": [{"key": "sub pop", "name": "Sub Pop"}]}
    )
    assert res.json()["label_logos"]["sub pop"] == {
        "url": label_logos.direct_logo_url(url),
        "dark": False,
    }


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
                    "v": 3,
                },
            }
        },
        returning=ReturnMethod.minimal,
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


def test_endpoint_retries_misses_from_the_musicbrainz_lookup(monkeypatch):
    """Misses written before #294 (no "v") are looked up again on Wikidata."""
    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    old = {"url": None, "checked": date.today().isoformat(), "fanart": False}
    _setup(_logos_db({"rca": old, "new": _recent_miss()}))
    seen = _capture_resolve(monkeypatch)
    client.post(
        "/library/label-logos",
        json={"labels": [{"key": "rca", "name": "RCA"}, {"key": "new", "name": "N"}]},
    )
    assert seen["keys"] == ["rca"]


def test_endpoint_retries_misses_from_the_commons_only_lookup(monkeypatch):
    """v2 misses (Commons logos only) are looked up again with Wikipedia."""
    monkeypatch.delenv("FANART_TV_API_KEY", raising=False)
    v2 = {**_recent_miss(), "v": 2}
    _setup(_logos_db({"matador": v2, "new": _recent_miss()}))
    seen = _capture_resolve(monkeypatch)
    client.post(
        "/library/label-logos",
        json={
            "labels": [
                {"key": "matador", "name": "Matador"},
                {"key": "new", "name": "N"},
            ]
        },
    )
    assert seen["keys"] == ["matador"]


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


def test_endpoint_is_rate_limited(monkeypatch):
    """Each call can spend up to 20 s on Wikidata/Wikipedia/fanart.tv, so the
    route is rate limited: a loop can't get Bummer's user agent blocked (#318)."""
    from routers import library

    library.limiter.reset()
    _setup(_logos_db({}))
    monkeypatch.setattr(label_logos, "resolve_label_logos", lambda *a, **k: ({}, 0))
    body = {"labels": [{"key": "a", "name": "A"}]}
    codes = [
        client.post("/library/label-logos", json=body).status_code for _ in range(21)
    ]
    library.limiter.reset()
    assert codes[:20] == [200] * 20
    assert codes[20] == 429


def test_rate_limit_is_per_signed_in_user(monkeypatch):
    """Limits are keyed on the signed-in user, not the client IP, so users
    behind one address (or a proxy) don't share a limit (#318)."""
    from routers import library
    from tests.test_auth_middleware import _mock_jwks_client, make_token

    library.limiter.reset()
    db = _logos_db({})
    app.dependency_overrides[get_authed_db] = lambda: db
    monkeypatch.setattr(label_logos, "resolve_label_logos", lambda *a, **k: ({}, 0))
    monkeypatch.setattr("auth_middleware._get_jwks_client", lambda: _mock_jwks_client())
    body = {"labels": [{"key": "a", "name": "A"}]}

    def post(user):
        headers = {"Authorization": f"Bearer {make_token(user_id=user)}"}
        return client.post("/library/label-logos", json=body, headers=headers)

    try:
        a = [post("user-a").status_code for _ in range(21)]
        b = post("user-b").status_code
    finally:
        library.limiter.reset()
        app.dependency_overrides.clear()
    assert a[20] == 429
    assert b == 200
