# Explained to users in Settings → How it works (frontend/src/lib/howItWorks.js):
# change that entry when this rule changes.

from collections import defaultdict

from db import Client


def _normalize_for_matching(s: str) -> str:
    """Lowercase and strip whitespace for dedup matching."""
    return s.strip().lower()


def _dedup_key(album: dict) -> tuple[str, str, int]:
    """Return (normalized_first_artist, normalized_name, total_tracks) for matching."""
    artists = album.get("artists", [])
    first_artist = ""
    if artists:
        a = artists[0]
        first_artist = a["name"] if isinstance(a, dict) else a
    return (
        _normalize_for_matching(first_artist),
        _normalize_for_matching(album.get("name", "")),
        album.get("total_tracks", 0),
    )


def _pick_winner(albums: list[dict]) -> tuple[dict, list[dict]]:
    """Pick the newest album as winner. Returns (winner, losers).

    Sorts by release_date descending, then added_at descending as tiebreaker.
    """

    def sort_key(album):
        return (album.get("release_date") or "", album.get("added_at") or "")

    ranked = sorted(albums, key=sort_key, reverse=True)
    return ranked[0], ranked[1:]


def find_duplicates(albums: list[dict]) -> list[tuple[dict, list[dict]]]:
    """Group albums by dedup key, return (winner, losers) for each duplicate group.

    Only groups with 2+ albums are returned. Singletons are ignored.
    """
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for album in albums:
        key = _dedup_key(album)
        groups[key].append(album)

    results = []
    for group in groups.values():
        if len(group) >= 2:
            winner, losers = _pick_winner(group)
            results.append((winner, losers))
    return results


def _migrate_metadata(db: Client, user_id: str, old_id: str, new_id: str) -> None:
    """Migrate tier, rotation and collection memberships from old to new service_id."""
    # Carry over each value the new album doesn't have yet, then drop the old row.
    new_meta = (
        db.table("album_metadata")
        .select("tier, rotation")
        .eq("service_id", new_id)
        .eq("user_id", user_id)
        .execute()
    )
    old_meta = (
        db.table("album_metadata")
        .select("tier, rotation")
        .eq("service_id", old_id)
        .eq("user_id", user_id)
        .execute()
    )
    old_row = old_meta.data[0] if old_meta.data else {}
    new_row = new_meta.data[0] if new_meta.data else {}
    carried = {
        field: old_row[field]
        for field in ("tier", "rotation")
        if old_row.get(field) and not new_row.get(field)
    }
    if carried:
        db.table("album_metadata").upsert(
            {"service_id": new_id, **carried, "user_id": user_id}
        ).execute()
    if old_row.get("tier") or old_row.get("rotation"):
        db.table("album_metadata").delete().eq("service_id", old_id).eq(
            "user_id", user_id
        ).execute()

    # Migrate collection memberships
    old_memberships = (
        db.table("collection_albums")
        .select("collection_id, position")
        .eq("service_id", old_id)
        .eq("user_id", user_id)
        .execute()
    )
    for membership in old_memberships.data:
        existing = (
            db.table("collection_albums")
            .select("service_id")
            .eq("collection_id", membership["collection_id"])
            .eq("service_id", new_id)
            .execute()
        )
        if not existing.data:
            db.table("collection_albums").upsert(
                {
                    "collection_id": membership["collection_id"],
                    "service_id": new_id,
                    "position": membership["position"],
                    "user_id": user_id,
                }
            ).execute()
    db.table("collection_albums").delete().eq("service_id", old_id).eq(
        "user_id", user_id
    ).execute()


def apply_dedup(db: Client, user_id: str, albums: list[dict]) -> list[dict]:
    """Find cross-ID duplicates, migrate metadata, record dedup, return filtered list."""
    dupes = find_duplicates(albums)
    if not dupes:
        return albums

    loser_ids = set()
    for winner, losers in dupes:
        for loser in losers:
            _migrate_metadata(db, user_id, loser["service_id"], winner["service_id"])
            db.table("deduped_albums").insert(
                {
                    "old_service_id": loser["service_id"],
                    "new_service_id": winner["service_id"],
                    "user_id": user_id,
                }
            ).execute()
            loser_ids.add(loser["service_id"])

    return [a for a in albums if a["service_id"] not in loser_ids]
