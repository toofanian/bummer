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


def github_ok(data=GITHUB):
    res = MagicMock(status_code=200)
    res.json.return_value = data
    res.raise_for_status.return_value = None
    return res


def test_lists_published_releases_newest_first():
    with patch.object(release_notes.requests, "get", return_value=github_ok()):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert res.json() == {
        "releases": [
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
    }


def test_needs_no_sign_in_and_is_cached_by_the_cdn():
    with patch.object(release_notes.requests, "get", return_value=github_ok()):
        res = client.get("/release-notes")
    assert res.status_code == 200
    assert "s-maxage" in res.headers["cache-control"]


def test_asks_github_once_per_cache_window():
    with patch.object(release_notes.requests, "get", return_value=github_ok()) as get:
        client.get("/release-notes")
        client.get("/release-notes")
    assert get.call_count == 1
    assert "repos/toofanian/bummer/releases" in get.call_args.args[0]


def test_serves_the_last_good_answer_when_github_fails():
    with patch.object(release_notes.requests, "get", return_value=github_ok()):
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
