"""Release notes (#382): the repo's published GitHub releases.

The Release workflow (.github/workflows/release.yml) creates a release on
every ship to production. This route reads them back for the app's Settings
and the landing site's /releases page. No sign-in: the notes are public.
Editing a release's notes on GitHub changes what users see within the cache
window.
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
_cache = {"at": 0.0, "releases": None}

_HEADING = re.compile(r"^#{1,6}\s*(.*)$")
_BULLET = re.compile(r"^[-*+]\s+(.*)$")


def clear_cache():
    _cache["at"] = 0.0
    _cache["releases"] = None


def _plain(text):
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)  # links
    text = re.sub(r"(\*\*|__|`)", "", text)
    text = re.sub(r"\s*\(#\d+\)", "", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_body(body):
    """Release body -> (new, fixed). Bullets under a heading with "fix" in it
    are fixes; every other bullet or plain line is new."""
    new, fixed = [], []
    target = new
    for raw in (body or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        heading = _HEADING.match(line)
        if heading:
            target = fixed if "fix" in heading.group(1).lower() else new
            continue
        bullet = _BULLET.match(line)
        text = _plain(bullet.group(1) if bullet else line)
        if text:
            target.append(text)
    return new, fixed


def _fetch():
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    res = requests.get(
        f"https://api.github.com/repos/{REPO}/releases?per_page=50",
        headers=headers,
        timeout=8,
    )
    res.raise_for_status()
    releases = []
    for r in res.json():
        if r.get("draft") or r.get("prerelease"):
            continue
        new, fixed = parse_body(r.get("body"))
        releases.append(
            {
                "version": r["tag_name"],
                "date": r.get("published_at"),
                "new": new,
                "fixed": fixed,
            }
        )
    return releases


@router.get("/release-notes")
def get_release_notes():
    now = time.time()
    if _cache["releases"] is None or now - _cache["at"] > CACHE_SECONDS:
        try:
            _cache["releases"] = _fetch()
            _cache["at"] = now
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
        content={"releases": _cache["releases"]},
        headers={
            "Cache-Control": f"public, max-age=300, s-maxage={CACHE_SECONDS}, stale-while-revalidate=86400"
        },
    )
