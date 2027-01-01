"""This instance's copy of each user's synced album list (#532).

library_cache.albums is the biggest thing in the database (hundreds of KB for
a big library), and it was read whole on almost every request: /startup,
/home, the three /digest calls, /library/artist-images and more, so 4 to 5
times per app open. Supabase's free plan includes 5 GB of egress a month, so
that was the first limit Bummer would hit as it grows.

Now a read first asks for the row's synced_at (a few bytes). Every change to
the album list goes through an upsert that sets synced_at = now(), so the
same synced_at means the same albums: this instance's copy is used instead of
reading the list again. A warm instance serves most of one app open's
requests, so one open reads the list at most once.

The probe runs with the caller's database client, so row-level security
still decides whether the row can be read before any copy is handed out.
Copies are shared by every request on the instance: never change one in
place (build a new list instead, as every writer here does).
"""

import threading
from collections import OrderedDict

from postgrest.types import ReturnMethod

# Writes that don't need the row back: without this postgrest-py asks for
# return=representation and Supabase sends the whole row (albums included).
MINIMAL = ReturnMethod.minimal

# Albums kept across all users on one instance (a parsed album is ~1.4 KB of
# Python objects). The least recently used user's copy goes first.
MAX_CACHED_ALBUMS = 150_000

_lock = threading.Lock()
# user_id -> (synced_at, albums)
_entries: "OrderedDict[str, tuple[str, list]]" = OrderedDict()


def _size() -> int:
    return sum(len(albums) for _, albums in _entries.values())


def get(user_id: str, synced_at: str) -> list | None:
    with _lock:
        entry = _entries.get(user_id)
        if entry is None or entry[0] != synced_at:
            return None
        _entries.move_to_end(user_id)
        return entry[1]


def put(user_id: str, synced_at: str, albums: list) -> None:
    with _lock:
        _entries.pop(user_id, None)
        if len(albums) > MAX_CACHED_ALBUMS:
            return
        _entries[user_id] = (synced_at, albums)
        while _size() > MAX_CACHED_ALBUMS:
            _entries.popitem(last=False)


def forget(user_id: str) -> None:
    with _lock:
        _entries.pop(user_id, None)


def clear() -> None:
    with _lock:
        _entries.clear()


def read_row(db, user_id: str, columns: list[str]) -> dict | None:
    """The library_cache row with the given columns, "albums" among them,
    reading the album list only when this instance has no copy of it."""
    extra = [c for c in columns if c not in ("albums", "synced_at")]
    probe = (
        db.table("library_cache")
        .select(", ".join(["synced_at", *extra]))
        .eq("id", user_id)
        .execute()
        .data
    )
    if not probe:
        return None
    row = dict(probe[0])
    synced_at = row.get("synced_at")
    albums = get(user_id, synced_at) if synced_at else None
    if albums is None:
        full = (
            db.table("library_cache")
            .select("albums, synced_at")
            .eq("id", user_id)
            .execute()
            .data
        )
        if not full:
            return None
        synced_at = full[0].get("synced_at")
        albums = full[0].get("albums") or []
        row["synced_at"] = synced_at
        if synced_at:
            put(user_id, synced_at, albums)
    row["albums"] = albums
    if "synced_at" not in columns:
        row.pop("synced_at", None)
    return row
