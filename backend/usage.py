"""App health stats (#508): what the app may report, and who sees it.

The app sends small batches of events (see frontend/src/lib/usage.js). Every
field is checked here against a closed list, so nothing a person typed or
saved (album names, tags, labels, search text) can be stored, even from a
modified client:

- ``view``: a screen name, a lowercase slug like ``library-artists``.
- ``calls``: how many times the app called one backend route, and the total
  time. The route is its pattern (``GET /library/albums/{album_id}/tracks``)
  and must be one of this app's own routes.
- ``api``: one failed or slow call: route pattern, HTTP status, error code.
- ``crash``: a JavaScript error type (``TypeError``) and where it was caught.
- ``sync``: a library sync's result, time and size (rounded to the hundred).
- ``open``: the app was opened.

Two environment variables control it:

- ``USAGE_STATS=on`` turns collection on. Anything else (or unset) and the
  app is told not to send, and the intake drops what arrives.
- ``OWNER_USER_IDS``: comma-separated Supabase user ids allowed to open the
  dashboard. Unset: nobody can.
"""

import os
import re
from functools import lru_cache

MAX_BATCH = 50
MAX_AGO_S = 86400

_SCREEN = re.compile(r"^[a-z][a-z0-9-]{0,39}$")
_CODE = re.compile(r"^[a-z0-9_]{1,40}$")
_ERROR_TYPE = re.compile(r"^[A-Za-z]{1,40}$")
_BUILD = re.compile(r"^[A-Za-z0-9._-]{1,20}$")
_CRASH_WHERE = {"render", "script", "promise"}
_SYNC_CODES = {"ok", "failed"}
_DEVICES = {"phone", "desktop"}
# Routes the stats never describe: the intake itself and the dashboard.
_UNREPORTED_PREFIXES = ("/usage", "/admin/")


@lru_cache(maxsize=1)
def known_routes() -> frozenset[str]:
    """Every "METHOD /path/{param}" this backend serves."""
    from main import app

    routes = set()
    for path, ops in app.openapi()["paths"].items():
        if path.startswith(_UNREPORTED_PREFIXES):
            continue
        for method in ops:
            routes.add(f"{method.upper()} {path}")
    return frozenset(routes)


def _int(value, low: int, high: int) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = int(value)
    return value if low <= value <= high else None


def _code(value) -> str | None:
    return value if isinstance(value, str) and _CODE.match(value) else None


def _clean_one(raw) -> dict | None:
    if not isinstance(raw, dict):
        return None
    kind, name = raw.get("kind"), raw.get("name")
    if not isinstance(name, str):
        return None
    event = {
        "kind": kind,
        "name": name,
        "status": None,
        "code": None,
        "ms": _int(raw.get("ms"), 0, 10**8),
        "count": None,
        "ago": min(max(_int(raw.get("ago"), 0, 10**12) or 0, 0), MAX_AGO_S),
    }
    if kind == "open":
        if name != "app":
            return None
    elif kind == "view":
        if not _SCREEN.match(name):
            return None
    elif kind in ("calls", "api"):
        if name not in known_routes():
            return None
        if kind == "calls":
            event["count"] = _int(raw.get("count"), 1, 100000)
            if event["count"] is None:
                return None
        else:
            event["status"] = _int(raw.get("status"), 0, 599)
            event["code"] = _code(raw.get("code"))
    elif kind == "crash":
        if not _ERROR_TYPE.match(name):
            return None
        where = raw.get("code")
        event["code"] = where if where in _CRASH_WHERE else None
    elif kind == "sync":
        if name != "library" or raw.get("code") not in _SYNC_CODES:
            return None
        event["code"] = raw["code"]
        size = _int(raw.get("count"), 0, 10**6)
        event["count"] = None if size is None else size // 100 * 100
    else:
        return None
    return event


def clean_events(raw_events) -> list[dict]:
    """Keep only well-formed events, at most MAX_BATCH."""
    if not isinstance(raw_events, list):
        return []
    out = []
    for raw in raw_events[: MAX_BATCH * 2]:
        event = _clean_one(raw)
        if event:
            out.append(event)
        if len(out) == MAX_BATCH:
            break
    return out


def clean_device(value) -> str | None:
    return value if value in _DEVICES else None


def clean_build(value) -> str | None:
    return value if isinstance(value, str) and _BUILD.match(value) else None


def collecting() -> bool:
    return os.getenv("USAGE_STATS", "").strip().lower() == "on"


def owner_ids() -> set[str]:
    raw = os.getenv("OWNER_USER_IDS", "")
    return {part.strip() for part in raw.split(",") if part.strip()}


def is_owner(user_id: str | None) -> bool:
    return bool(user_id) and user_id in owner_ids()


def flags(user_id: str) -> dict:
    """What /startup tells the app: send stats? show the dashboard?"""
    return {"collect": collecting(), "owner": is_owner(user_id)}
