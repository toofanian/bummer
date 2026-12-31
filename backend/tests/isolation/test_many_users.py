"""Many accounts using the app at the same time never see, change or block
each other's data.

Each user works with names that carry their own marker, and every answer
each user gets back is searched for every other user's marker.
"""

import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from tests.isolation.conftest import recent_play, sql, user_tables

USERS = 40
ALBUMS = 5


def _marker(i: int) -> str:
    # Fixed width and a terminator, so no marker contains another.
    return f"zz{i:03d}q"


def _albums(m: str) -> list[dict]:
    return [
        {
            "service_id": f"{m}alb{j}",
            "name": f"{m} album {j}",
            "artists": [{"name": f"{m} artist", "id": f"{m}art"}],
            "label": f"{m} label",
            "release_date": "1999",
            "image_url": None,
        }
        for j in range(ALBUMS)
    ]


def _workflow(user, i: int) -> dict:
    """What a person does in their first session, through the real API."""
    m = _marker(i)
    user.connect_spotify()
    user.spotify.recent = recent_play(
        f"{m}alb0", datetime.now(timezone.utc) - timedelta(hours=1)
    )
    albums = _albums(m)
    user.ok(
        "POST",
        "/library/sync-complete",
        json={"albums": albums, "expected_total": ALBUMS},
    )
    # Everyone names a tag "Jazz": names are per account (#451).
    tag = user.ok("POST", "/collections", json={"name": "Jazz"})
    own_tag = user.ok("POST", "/collections", json={"name": f"{m} tag"})
    for a in albums:
        user.ok(
            "POST",
            f"/collections/{tag['id']}/albums",
            json={"service_id": a["service_id"]},
        )
    user.ok(
        "POST",
        f"/collections/{own_tag['id']}/albums",
        json={"service_id": albums[1]["service_id"]},
    )
    folder = user.ok("POST", "/folders", json={"name": f"{m} folder"})
    user.ok(
        "PUT",
        f"/collections/{own_tag['id']}/folders",
        json={"folder_ids": [folder["id"]]},
    )
    user.ok(
        "PUT",
        f"/metadata/{albums[0]['service_id']}/rotation",
        json={"rotation": "core"},
    )
    user.ok("PUT", f"/labels/aliases/{m}label", json={"canonical": f"{m} canonical"})
    mbid = str(uuid.uuid4())
    user.ok(
        "POST",
        "/library/albums",
        json={
            "album": {
                "service_id": f"mb:{mbid}",
                "name": f"{m} saved",
                "artists": [{"name": f"{m} saved artist"}],
            }
        },
    )
    user.ok("POST", "/home/history/sync")
    return {
        "tag": tag["id"],
        "own_tag": own_tag["id"],
        "folder": folder["id"],
        "mb": f"mb:{mbid}",
    }


def _reads(user) -> dict:
    return {
        "startup": user.ok("GET", "/startup"),
        "export": user.ok("GET", "/export"),
        "metadata": user.ok("GET", "/metadata/all"),
        "collections": user.ok("GET", "/collections"),
        "folders": user.ok("GET", "/folders"),
        "aliases": user.ok("GET", "/labels/aliases"),
        "index": user.ok("GET", "/collections/album-index"),
        "listen_counts": user.ok("GET", "/library/listen-counts"),
        "changelog": user.ok("GET", "/digest/changelog"),
    }


def test_many_users_at_once_see_only_their_own_data(make_user):
    users = [make_user(_marker(i)) for i in range(USERS)]
    with ThreadPoolExecutor(max_workers=USERS) as pool:
        made = list(pool.map(_workflow, users, range(USERS)))
        reads = list(pool.map(_reads, users))

    markers = [_marker(i) for i in range(USERS)]
    for i, (user, mine, got) in enumerate(zip(users, made, reads)):
        m = markers[i]
        text = json.dumps(got)
        others = [o for o in markers if o != m and o in text]
        assert not others, f"user {i} sees data of {others[:3]}"
        others_ids = [u.id for u in users if u.id != user.id and u.id in text]
        assert not others_ids, f"user {i} sees another account's id"

        start = got["startup"]
        assert sorted(a["service_id"] for a in start["library"]["albums"]) == sorted(
            a["service_id"] for a in _albums(m)
        )
        names = sorted(c["name"] for c in start["collections"])
        assert names == sorted(["Jazz", f"{m} tag"])
        assert sorted(start["album_index"][mine["tag"]]["album_ids"]) == sorted(
            a["service_id"] for a in _albums(m)
        )
        assert [a["service_id"] for a in start["saved_albums"]] == [mine["mb"]]
        assert start["label_aliases"] == {f"{m}label": f"{m} canonical"}
        assert start["listen_counts"] == {f"{m}alb0": 1}, start["listen_counts"]
        assert [f["id"] for f in start["folders"]] == [mine["folder"]]


def test_one_account_cannot_reach_another_through_the_api(make_user):
    """Ids from someone else's account, sent to the backend, do nothing."""
    alice, bob = make_user("alice"), make_user("bob")
    bob.ok(
        "POST",
        "/library/sync-complete",
        json={"albums": _albums("bobq"), "expected_total": ALBUMS},
    )
    bob_tag = bob.ok("POST", "/collections", json={"name": "bobs"})
    bob.ok(
        "POST", f"/collections/{bob_tag['id']}/albums", json={"service_id": "bobqalb0"}
    )
    bob_folder = bob.ok("POST", "/folders", json={"name": "bobfolder"})
    alice_tag = alice.ok("POST", "/collections", json={"name": "alices"})
    alice_folder = alice.ok("POST", "/folders", json={"name": "alicefolder"})

    t = bob_tag["id"]
    attempts = [
        ("GET", f"/collections/{t}/albums", None),
        ("PATCH", f"/collections/{t}", {"name": "taken"}),
        ("PUT", f"/collections/{t}/description", {"description": "x"}),
        ("POST", f"/collections/{t}/albums", {"service_id": "evil"}),
        ("POST", f"/collections/{t}/albums/bulk", {"service_ids": ["evil"]}),
        ("PUT", f"/collections/{t}/cover", {"cover_album_id": "evil"}),
        ("PUT", f"/collections/{t}/albums/reorder", {"album_ids": ["bobqalb0"]}),
        ("PUT", f"/collections/{t}/folders", {"folder_ids": [alice_folder["id"]]}),
        (
            "PUT",
            f"/collections/{alice_tag['id']}/folders",
            {"folder_ids": [bob_folder["id"]]},
        ),
        ("DELETE", f"/collections/{t}/albums/bobqalb0", None),
        ("PATCH", f"/folders/{bob_folder['id']}", {"name": "taken"}),
        (
            "PUT",
            f"/folders/{bob_folder['id']}/move",
            {"parent_tag_id": None, "position": 0},
        ),
        ("POST", "/folders", {"name": "child", "parent_tag_id": bob_folder["id"]}),
        ("PUT", "/collections/reorder", {"collection_ids": [t]}),
        ("DELETE", f"/folders/{bob_folder['id']}", None),
        ("DELETE", f"/collections/{t}", None),
    ]
    for method, path, body in attempts:
        res = alice.call(method, path, json=body)
        assert "bobq" not in res.text and "bobs" not in res.text, (
            method,
            path,
            res.text,
        )

    # Bob's things are exactly as he left them.
    start = bob.ok("GET", "/startup")
    assert [c["name"] for c in start["collections"]] == ["bobs"]
    assert start["collections"][0].get("description") in (None, "")
    assert start["album_index"][t]["album_ids"] == ["bobqalb0"]
    assert [f["name"] for f in start["folders"]] == ["bobfolder"]
    assert sql(
        f"SELECT count(*) FROM tags WHERE parent_tag_id = '{bob_folder['id']}'"
    ) == [["0"]]
    assert sql(f"SELECT count(*) FROM collection_tags WHERE collection_id = '{t}'") == [
        ["0"]
    ]


def test_every_user_table_hides_other_accounts_from_direct_requests(make_user):
    """With the public anon key and their own token, a person can call
    PostgREST directly. Other accounts' rows must stay invisible and
    untouchable in every table that has a user_id, including new ones."""
    alice, bob = make_user("alice"), make_user("bob")
    bob.connect_spotify()
    bob.ok(
        "POST",
        "/library/sync-complete",
        json={"albums": _albums("bobq"), "expected_total": ALBUMS},
    )
    tag = bob.ok("POST", "/collections", json={"name": "bobs"})
    bob.ok("POST", f"/collections/{tag['id']}/albums", json={"service_id": "bobqalb0"})
    bob.ok("POST", "/folders", json={"name": "bobfolder"})
    bob.ok("PUT", "/metadata/bobqalb0/rotation", json={"rotation": "core"})
    bob.ok("PUT", "/labels/aliases/k", json={"canonical": "K"})
    bob.spotify.recent = recent_play(
        "bobqalb0", datetime.now(timezone.utc) - timedelta(hours=1)
    )
    bob.ok("POST", "/home/history/sync")

    before = {
        t: sql(f"SELECT count(*) FROM {t} WHERE user_id = '{bob.id}'")
        for t in user_tables()
    }
    for table in user_tables():
        res = alice.rest("GET", f"{table}?user_id=eq.{bob.id}")
        assert res.status_code in (200, 401, 403), (table, res.status_code, res.text)
        if res.status_code == 200:
            assert res.json() == [], f"alice reads bob's {table}"
        res = alice.rest(
            "PATCH", f"{table}?user_id=eq.{bob.id}", json={"user_id": alice.id}
        )
        assert res.status_code >= 400 or res.json() == [], (
            f"alice changes bob's {table}"
        )
        res = alice.rest("DELETE", f"{table}?user_id=eq.{bob.id}")
        assert res.status_code >= 400 or res.json() == [], (
            f"alice deletes bob's {table}"
        )
    after = {
        t: sql(f"SELECT count(*) FROM {t} WHERE user_id = '{bob.id}'")
        for t in user_tables()
    }
    assert after == before
    # Bob's tag membership through collection_tags (no user_id column).
    res = alice.rest("GET", f"collection_tags?collection_id=eq.{tag['id']}")
    assert res.status_code >= 400 or res.json() == []
    res = alice.rest("GET", f"profiles?id=eq.{bob.id}")
    assert res.status_code >= 400 or res.json() == []


def test_new_rows_cannot_be_written_into_another_account(make_user):
    alice, bob = make_user("alice"), make_user("bob")
    rows = {
        "album_metadata": {"service_id": "x", "user_id": bob.id},
        "collections": {"name": "planted", "user_id": bob.id, "position": 0},
        "tags": {"name": "planted", "user_id": bob.id},
        "label_aliases": {"raw_key": "k", "canonical": "c", "user_id": bob.id},
        "library_changes": {"added_ids": ["x"], "removed_ids": [], "user_id": bob.id},
        "play_history": {"album_id": "x", "user_id": bob.id},
        "user_albums": {"album_key": "mb:x", "album": {}, "user_id": bob.id},
        "history_sync": {"synced_through": "2026-01-01T00:00:00Z", "user_id": bob.id},
        "history_gaps": {
            "started_at": "2026-01-01T00:00:00Z",
            "ended_at": "2026-01-01T00:00:00Z",
            "user_id": bob.id,
        },
        "deduped_albums": {
            "old_service_id": "a",
            "new_service_id": "b",
            "user_id": bob.id,
        },
        "library_snapshots": {
            "snapshot_date": "2026-01-01",
            "album_ids": [],
            "total": 0,
            "user_id": bob.id,
        },
        "onboarding_progress": {"user_id": bob.id},
        "music_tokens": {"client_id": "c", "user_id": bob.id},
        "library_cache": {"id": bob.id, "albums": [], "user_id": bob.id},
        "collection_albums": {
            "collection_id": str(uuid.uuid4()),
            "service_id": "x",
            "user_id": bob.id,
        },
    }
    missing = set(user_tables()) - set(rows)
    assert not missing, f"add an insert case for {missing}"
    for table, row in rows.items():
        res = alice.rest("POST", table, json=row)
        assert res.status_code >= 400, f"alice wrote a row for bob into {table}"
    for table in rows:
        assert sql(f"SELECT count(*) FROM {table} WHERE user_id = '{bob.id}'") == [
            ["0"]
        ], table
