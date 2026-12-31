"""GET /release-notes (#382): the repo's GitHub releases, for Settings and the
landing site's /releases page."""

from unittest.mock import MagicMock, patch

import pytest
import requests
from fastapi.testclient import TestClient

from main import app
from routers import release_notes

client = TestClient(app)

GITHUB = [
    {
        "tag_name": "v1.3.0",
        "published_at": "2026-12-20T18:00:00Z",
        "draft": False,
        "prerelease": False,
        "body": "### New\n- Rotation levels\n\n### Improved\n- Tags tab\n\n### Fixed\n- Mini player stutter\n",
    },
    {
        "tag_name": "v1.2.9-rc",
        "published_at": "2026-12-19T18:00:00Z",
        "draft": False,
        "prerelease": True,
        "body": "### New\n- Not yet\n",
    },
    {
        "tag_name": "beta",
        "published_at": "2026-12-27T19:50:00Z",
        "draft": False,
        "prerelease": True,
        "body": "### New\n- Album plays\n\n### Fixed\n- Tag sheet scroll\n",
    },
    {
        "tag_name": "v1.2.1",
        "published_at": "2026-12-18T23:15:00Z",
        "draft": False,
        "prerelease": False,
        "body": "New landing page",
    },
]


@pytest.fixture(autouse=True)
def _fresh_cache():
    release_notes.clear_cache()
    yield
    release_notes.clear_cache()


MILESTONES = [
    {"number": 2, "title": "After: Apple Music", "state": "open"},
    {"number": 1, "title": "Next: Tags and discovery", "state": "open"},
]

ISSUES = {
    "1": [
        {"number": 365, "title": "Search for albums not in your library", "labels": []},
        {
            "number": 366,
            "title": "#365: PR",
            "labels": [],
            "pull_request": {"url": "x"},
        },
        {"number": 354, "title": "Tags section", "labels": []},
        {"number": 400, "title": "CI tweak", "labels": [{"name": "internal"}]},
    ],
    "2": [{"number": 389, "title": "Apple Music compatibility", "labels": []}],
}


def _res(data):
    res = MagicMock(status_code=200)
    res.json.return_value = data
    res.raise_for_status.return_value = None
    return res


def fake_github(releases=GITHUB, milestones=MILESTONES, issues=ISSUES):
    def get(url, **kwargs):
        if "/releases" in url:
            return _res(releases)
        if "/milestones" in url:
            if milestones is None:
                raise requests.ConnectionError("down")
            return _res(milestones)
        if "/issues" in url:
            return _res(issues.get(kwargs.get("params", {}).get("milestone"), []))
        raise AssertionError(url)

    return get


def test_lists_published_releases_newest_first():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert res.json()["releases"] == [
        {
            "version": "v1.3.0",
            "date": "2026-12-20T18:00:00Z",
            "new": ["Rotation levels"],
            "improved": ["Tags tab"],
            "fixed": ["Mini player stutter"],
        },
        {
            "version": "v1.2.1",
            "date": "2026-12-18T23:15:00Z",
            "new": ["New landing page"],
            "improved": [],
            "fixed": [],
        },
    ]


def test_needs_no_sign_in_and_is_cached_by_the_cdn():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert "s-maxage" in res.headers["cache-control"]


def test_asks_for_up_to_100_releases():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()) as get:
        client.get("/release-notes")
    url = next(c.args[0] for c in get.call_args_list if "/releases" in c.args[0])
    assert "per_page=100" in url


def test_asks_github_once_per_cache_window():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()) as get:
        client.get("/release-notes")
        client.get("/release-notes")
    urls = [c.args[0] for c in get.call_args_list]
    assert sum("repos/toofanian/bummer/releases" in u for u in urls) == 1


def test_serves_the_last_good_answer_when_github_fails():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()):
        client.get("/release-notes")
    release_notes._cache["at"] = 0  # expired
    with patch.object(
        release_notes.requests, "get", side_effect=requests.ConnectionError("down")
    ):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert res.json()["releases"][0]["version"] == "v1.3.0"


def test_503_when_github_fails_and_nothing_is_cached():
    with patch.object(
        release_notes.requests, "get", side_effect=requests.ConnectionError("down")
    ):
        res = client.get("/release-notes")
    assert res.status_code == 503
    assert res.json()["code"] == "release_notes_unavailable"


def test_roadmap_lists_open_milestones_in_order_with_their_issues():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()):
        res = client.get("/release-notes")
    assert res.json()["roadmap"] == [
        {
            "label": "Next",
            "title": "Tags and discovery",
            "items": ["Search for albums not in your library", "Tags section"],
        },
        {
            "label": "After",
            "title": "Apple Music",
            "items": ["Apple Music compatibility"],
        },
    ]


def test_roadmap_failure_still_serves_release_notes():
    with patch.object(
        release_notes.requests, "get", side_effect=fake_github(milestones=None)
    ):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert res.json()["roadmap"] == []
    assert res.json()["releases"][0]["version"] == "v1.3.0"


@pytest.mark.parametrize(
    "title, expected",
    [
        ("Next: Tags and discovery", ("Next", "Tags and discovery")),
        ("Apple Music", (None, "Apple Music")),
    ],
)
def test_split_milestone_title(title, expected):
    assert release_notes.split_milestone_title(title) == expected


@pytest.mark.parametrize(
    "body, expected",
    [
        (
            "### New\n- A\n- B\n\n### Improved\n- D\n\n### Fixed\n- C\n",
            (["A", "B"], ["D"], ["C"]),
        ),
        ("### Fixed\r\n* C\r\n", ([], [], ["C"])),
        ("Tab swipes, smarter Back", (["Tab swipes, smarter Back"], [], [])),
        ("## What's new\n- **Bold** item\n", (["Bold item"], [], [])),
        ("- Link [here](https://x.y) (#12)\n", (["Link here"], [], [])),
        (
            "Behind-the-scenes changes only.\n",
            (["Behind-the-scenes changes only."], [], []),
        ),
        ("", ([], [], [])),
        (None, ([], [], [])),
    ],
)
def test_parse_body(body, expected):
    assert release_notes.parse_body(body) == expected


def test_beta_section_comes_from_the_beta_prerelease():
    with patch.object(release_notes.requests, "get", side_effect=fake_github()):
        res = client.get("/release-notes")
    assert res.json()["beta"] == {
        "date": "2026-12-27T19:50:00Z",
        "new": ["Album plays"],
        "improved": [],
        "fixed": ["Tag sheet scroll"],
    }
    versions = [r["version"] for r in res.json()["releases"]]
    assert "beta" not in versions


def test_beta_is_null_when_beta_matches_production():
    releases = [r for r in GITHUB if r["tag_name"] != "beta"]
    with patch.object(
        release_notes.requests, "get", side_effect=fake_github(releases=releases)
    ):
        res = client.get("/release-notes")
    assert res.json()["beta"] is None
