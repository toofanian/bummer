"""Release notes (#382): the repo's published GitHub releases.

The Release workflow (.github/workflows/release.yml) creates a release on
every ship to production. This route reads them back for the app's Settings
and the landing site's /releases page. No sign-in: the notes are public.
Editing a release's notes on GitHub changes what users see within the cache
window.

Beta (#458): the prerelease tagged `beta` (Beta notes workflow) lists what
beta has that production doesn't yet; it is returned as `beta`, or null.
"""

import logging
import os
import re
import time

import requests
from fastapi import APIRouter
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

router = APIRouter()

REPO = "toofanian/bummer"
CACHE_SECONDS = 600
_cache = {"at": 0.0, "releases": None, "roadmap": [], "beta": None}
SKIP_LABEL = "internal"
BETA_TAG = "beta"

_HEADING = re.compile(r"^#{1,6}\s*(.*)$")
_BULLET = re.compile(r"^[-*+]\s+(.*)$")


def clear_cache():
    _cache["at"] = 0.0
    _cache["releases"] = None
    _cache["roadmap"] = []
    _cache["beta"] = None


def _plain(text):
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)  # links
    text = re.sub(r"(\*\*|__|`)", "", text)
    text = re.sub(r"\s*\(#\d+\)", "", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_body(body):
    """Release body -> (new, improved, fixed). Bullets go to the group their
    heading names ("Fixed", "Improved"); anything else, or with no heading,
    is new."""
    new, improved, fixed = [], [], []
    target = new
    for raw in (body or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        heading = _HEADING.match(line)
        if heading:
            name = heading.group(1).lower()
            target = fixed if "fix" in name else improved if "improv" in name else new
            continue
        bullet = _BULLET.match(line)
        text = _plain(bullet.group(1) if bullet else line)
        if text:
            target.append(text)
    return new, improved, fixed


def _headers():
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _get(url, **kwargs):
    res = requests.get(url, headers=_headers(), timeout=8, **kwargs)
    res.raise_for_status()
    return res.json()


def split_milestone_title(title):
    """`Next: Tags and discovery` -> ("Next", "Tags and discovery")."""
    label, sep, rest = title.partition(":")
    if sep and rest.strip():
        return label.strip(), rest.strip()
    return None, title.strip()


def _fetch_roadmap():
    """Open milestones, oldest first, each with its open issues (not PRs,
    not `internal`). Shown above the releases as what's coming."""
    roadmap = []
    milestones = _get(
        f"https://api.github.com/repos/{REPO}/milestones",
        params={"state": "open", "sort": "due_on", "direction": "asc"},
    )
    for m in sorted(milestones, key=lambda m: (m.get("due_on") or "~", m["number"])):
        issues = _get(
            f"https://api.github.com/repos/{REPO}/issues",
            params={"milestone": str(m["number"]), "state": "open", "per_page": 100},
        )
        items = [
            i["title"]
            for i in sorted(issues, key=lambda i: i["number"], reverse=True)
            if "pull_request" not in i
            and SKIP_LABEL not in {label["name"] for label in i.get("labels", [])}
        ]
        label, title = split_milestone_title(m["title"])
        roadmap.append({"label": label, "title": title, "items": items})
    return roadmap


def _fetch():
    # One page of 100 covers years of releases at our pace; the clients show
    # the latest few in full and the rest as a compact list.
    data = _get(f"https://api.github.com/repos/{REPO}/releases?per_page=100")
    releases = []
    beta = None
    for r in data:
        if r.get("draft"):
            continue
        if r.get("prerelease"):
            if r.get("tag_name") == BETA_TAG and beta is None:
                new, improved, fixed = parse_body(r.get("body"))
                beta = {
                    "date": r.get("published_at"),
                    "new": new,
                    "improved": improved,
                    "fixed": fixed,
                }
            continue
        new, improved, fixed = parse_body(r.get("body"))
        releases.append(
            {
                "version": r["tag_name"],
                "date": r.get("published_at"),
                "new": new,
                "improved": improved,
                "fixed": fixed,
            }
        )
    return releases, beta


@router.get("/release-notes")
def get_release_notes():
    now = time.time()
    if _cache["releases"] is None or now - _cache["at"] > CACHE_SECONDS:
        try:
            _cache["releases"], _cache["beta"] = _fetch()
            _cache["at"] = now
            try:
                _cache["roadmap"] = _fetch_roadmap()
            except (requests.RequestException, ValueError, KeyError) as exc:
                # The roadmap is extra: release notes still go out without it.
                logger.warning("GitHub milestones unavailable: %r", exc)
        except (requests.RequestException, ValueError, KeyError) as exc:
            logger.warning("GitHub releases unavailable: %r", exc)
            if _cache["releases"] is None:
                return JSONResponse(
                    status_code=503,
                    content={
                        "detail": "Release notes are unavailable right now.",
                        "code": "release_notes_unavailable",
                    },
                )
    return JSONResponse(
        content={
            "releases": _cache["releases"],
            "roadmap": _cache["roadmap"],
            "beta": _cache["beta"],
        },
        headers={
            "Cache-Control": f"public, max-age=300, s-maxage={CACHE_SECONDS}, stale-while-revalidate=86400"
        },
    )
