"""One account on two devices (or two tabs) at once: requests that race must
not double-count, drop or block anything."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from tests.isolation.conftest import recent_play, sql, user_tables

RACERS = 8


def _album(sid):
    return {"service_id": sid, "name": sid, "artists": [{"name": sid, "id": sid}]}


def _at_once(n, fn):
    with ThreadPoolExecutor(max_workers=n) as pool:
        return list(pool.map(lambda i: fn(i), range(n)))


def test_history_syncs_racing_count_each_play_once(make_user):
    """Phone and Mac both see the track change and sync at the same moment."""
    user = make_user("racer")
    user.connect_spotify()
    at = datetime.now(timezone.utc) - timedelta(hours=1)
    user.spotify.recent = recent_play("albumA", at) + recent_play(
        "albumB", at - timedelta(hours=2)
    )
    _at_once(RACERS, lambda _: user.ok("POST", "/home/history/sync"))
    counts = sql(
        "SELECT album_id, count(*) FROM play_history "
        f"WHERE user_id = '{user.id}' GROUP BY 1 ORDER BY 1"
    )
    assert counts == [["albumA", "1"], ["albumB", "1"]]
    # And a later sync of the same list adds nothing.
    user.ok("POST", "/home/history/sync")
    assert sql(f"SELECT count(*) FROM play_history WHERE user_id = '{user.id}'") == [
        ["2"]
    ]


def test_history_syncs_racing_record_a_gap_once(make_user):
    user = make_user("gaps")
    user.connect_spotify()
    sql(
        "INSERT INTO history_sync(user_id, synced_through) "
        f"VALUES ('{user.id}', now() - interval '10 days')"
    )
    # A full page (50 tracks) that starts well after the last sync.
    at = datetime.now(timezone.utc) - timedelta(hours=3)
    # Newest first, as Spotify lists them.
    user.spotify.recent = [
        p
        for h in reversed(range(13))
        for p in recent_play(f"gap{h}", at + timedelta(minutes=13 * h))
    ][:50]
    _at_once(RACERS, lambda _: user.ok("POST", "/home/history/sync"))
    gaps = sql(
        f"SELECT started_at, ended_at FROM history_gaps WHERE user_id = '{user.id}'"
    )
    assert len(gaps) == 1, gaps


def test_saves_racing_keep_every_album(make_user):
    """Saving albums that Spotify has, on two devices at once: each is saved
    in Spotify and joins the synced library."""
    user = make_user("saver")
    user.connect_spotify()
    user.ok(
        "POST",
        "/library/sync-complete",
        json={
            "albums": [
                {
                    "service_id": "seed",
                    "name": "Seed",
                    "artists": [{"name": "S", "id": "s"}],
                }
            ],
            "expected_total": 1,
        },
    )
    ids = [f"racingsave{i:02d}abcdefghij" for i in range(RACERS)]  # 22 chars

    def save(i):
        body = {
            "album": {
                "service_id": f"mb:{uuid.uuid4()}",
                "name": ids[i],
                "artists": [],
            },
            "spotify_id": ids[i],
        }
        return user.ok("POST", "/library/albums", json=body)

    _at_once(RACERS, save)
    library = user.ok("GET", "/startup")["library"]["albums"]
    assert sorted(a["service_id"] for a in library) == sorted(ids + ["seed"])


def test_removes_racing_remove_every_album(make_user):
    user = make_user("remover")
    user.connect_spotify()
    ids = [f"rm{i:02d}" for i in range(RACERS)]
    albums = [
        {"service_id": i, "name": i, "artists": [{"name": i, "id": i}]}
        for i in ids + ["keep"]
    ]
    user.ok(
        "POST",
        "/library/sync-complete",
        json={"albums": albums, "expected_total": len(albums)},
    )
    _at_once(RACERS, lambda i: user.ok("DELETE", f"/library/albums/{ids[i]}"))
    library = user.ok("GET", "/startup")["library"]["albums"]
    assert [a["service_id"] for a in library] == ["keep"]


def test_catalogue_saves_racing_keep_one_copy_each(make_user):
    user = make_user("cat")
    key = f"mb:{uuid.uuid4()}"
    body = {"album": {"service_id": key, "name": "Same", "artists": []}}
    _at_once(RACERS, lambda _: user.call("POST", "/library/albums", json=body))
    assert sql(f"SELECT count(*) FROM user_albums WHERE user_id = '{user.id}'") == [
        ["1"]
    ]
    # Saved once in the Digest's library changes, not once per device.
    rows = sql(
        f"SELECT count(*) FROM library_changes WHERE user_id = '{user.id}' "
        f"AND '{key}' = ANY(added_ids)"
    )
    assert rows == [["1"]]


def test_library_row_cannot_be_claimed_before_its_owner_syncs(make_user):
    """library_cache is keyed by a text id that the backend sets to the
    user's id. Nobody may hold a row under someone else's id."""
    alice, bob = make_user("alice"), make_user("bob")
    res = alice.rest(
        "POST", "library_cache", json={"id": bob.id, "user_id": alice.id, "albums": []}
    )
    assert res.status_code >= 400, "alice took the library row meant for bob"
    bob.ok(
        "POST",
        "/library/sync-complete",
        json={"albums": [{"service_id": "b1"}], "expected_total": 1},
    )
    assert [
        a["service_id"] for a in bob.ok("GET", "/startup")["library"]["albums"]
    ] == ["b1"]


def test_startup_says_which_services_are_connected(make_user):
    spotify_user, no_service = make_user("sp"), make_user("none")
    spotify_user.connect_spotify()
    assert spotify_user.ok("GET", "/startup")["services"] == ["spotify"]
    assert no_service.ok("GET", "/startup")["services"] == []


def test_export_includes_albums_saved_without_a_service(make_user):
    user = make_user("exporter")
    key = f"mb:{uuid.uuid4()}"
    user.ok(
        "POST",
        "/library/albums",
        json={
            "album": {
                "service_id": key,
                "name": "Kept",
                "artists": [{"name": "Someone"}],
            }
        },
    )
    tag = user.ok("POST", "/collections", json={"name": "Mine"})
    user.ok("POST", f"/collections/{tag['id']}/albums", json={"service_id": key})
    export = user.ok("GET", "/export")
    names = [a.get("title") for a in export["albums"]]
    assert "Kept" in names, names


def test_deleting_an_account_removes_all_of_it_and_nothing_else(make_user):
    def fill(user, m):
        user.connect_spotify()
        user.spotify.recent = recent_play(
            f"{m}a0", datetime.now(timezone.utc) - timedelta(hours=1)
        )
        sql(
            f"INSERT INTO history_sync(user_id, synced_through) VALUES ('{user.id}', now() - interval '9 days')"
        )
        user.ok(
            "POST",
            "/library/sync-complete",
            json={"albums": [_album(f"{m}a0"), _album(f"{m}a1")], "expected_total": 2},
        )
        user.ok(
            "POST",
            "/library/sync-complete",
            json={"albums": [_album(f"{m}a0")], "expected_total": 1},
        )
        tag = user.ok("POST", "/collections", json={"name": "T"})
        folder = user.ok("POST", "/folders", json={"name": "F"})
        user.ok(
            "PUT",
            f"/collections/{tag['id']}/folders",
            json={"folder_ids": [folder["id"]]},
        )
        user.ok(
            "POST", f"/collections/{tag['id']}/albums", json={"service_id": f"{m}a0"}
        )
        user.ok("PUT", f"/metadata/{m}a0/rotation", json={"rotation": "core"})
        user.ok("PUT", "/labels/aliases/k", json={"canonical": "K"})
        user.ok(
            "POST",
            "/library/albums",
            json={
                "album": {
                    "service_id": f"mb:{uuid.uuid4()}",
                    "name": "S",
                    "artists": [],
                }
            },
        )
        user.ok("PUT", "/onboarding/progress", json={"step": "test"})
        user.ok("POST", "/home/history/sync")
        sql(
            f"INSERT INTO deduped_albums(user_id, old_service_id, new_service_id) VALUES ('{user.id}', 'o', 'n')"
        )
        sql(
            f"INSERT INTO library_snapshots(user_id, snapshot_date, album_ids, total) VALUES ('{user.id}', now()::date, '{{}}', 0)"
        )
        sql(f"INSERT INTO profiles(id) VALUES ('{user.id}')")
        sql(
            f"INSERT INTO history_gaps(user_id, started_at, ended_at) VALUES ('{user.id}', now() - interval '2 days', now() - interval '1 day')"
        )

    leaving, staying = make_user("leaving"), make_user("staying")
    fill(leaving, "lv")
    fill(staying, "st")
    tables = user_tables()
    empty = [
        t
        for t in tables
        if sql(f"SELECT count(*) FROM {t} WHERE user_id = '{leaving.id}'") == [["0"]]
    ]
    assert not empty, f"fill these tables too: {empty}"
    kept = {
        t: sql(f"SELECT count(*) FROM {t} WHERE user_id = '{staying.id}'")
        for t in tables
    }

    leaving.ok("DELETE", "/auth/account")

    left = [
        t
        for t in tables
        if sql(f"SELECT count(*) FROM {t} WHERE user_id = '{leaving.id}'") != [["0"]]
    ]
    assert not left, f"account deletion left rows in {left}"
    assert sql(f"SELECT count(*) FROM profiles WHERE id = '{leaving.id}'") == [["0"]]
    assert sql(f"SELECT count(*) FROM auth.users WHERE id = '{leaving.id}'") == [["0"]]
    assert {
        t: sql(f"SELECT count(*) FROM {t} WHERE user_id = '{staying.id}'")
        for t in tables
    } == kept
