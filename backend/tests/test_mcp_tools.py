"""MCP tools (#453): what a connected AI can read and change, and undo."""

import pytest

from mcp_server import tools
from mcp_server.tools import ToolContext, ToolError, call_tool
from tests.fake_db import FakeDb

ME = "user-me"
BOB = "user-bob"


def mb(key, name, artist, year="1990", label=None, genres=()):
    return {
        "album_key": key,
        "user_id": ME,
        "album": {
            "service_id": key,
            "name": name,
            "artists": [{"name": artist}],
            "release_date": f"{year}-01-01",
            "label": label,
            "genres": list(genres),
            "added_at": f"{year}-06-01T00:00:00Z",
            "source": "musicbrainz",
        },
    }


SPOTIFY_ALBUMS = [
    {
        "service_id": "spAAAAAAAAAAAAAAAAAAAA",
        "name": "Repeater",
        "artists": [{"name": "Fugazi", "id": "x"}],
        "release_date": "1990-04-19",
        "label": "Dischord Records",
        "added_at": "2024-01-01T00:00:00Z",
    },
    {
        "service_id": "spBBBBBBBBBBBBBBBBBBBB",
        "name": "Kid A",
        "artists": [{"name": "Radiohead", "id": "y"}],
        "release_date": "2000-10-02",
        "label": "Parlophone",
        "added_at": "2025-01-01T00:00:00Z",
    },
]


def seed():
    return FakeDb(
        {
            "user_albums": [
                mb(
                    "mb:1",
                    "13 Songs",
                    "Fugazi",
                    "1989",
                    "Dischord Records",
                    ["post-hardcore"],
                ),
                mb(
                    "mb:2",
                    "Minor Threat",
                    "Minor Threat",
                    "1984",
                    "Dischord Records",
                    ["hardcore punk"],
                ),
                mb("mb:3", "Spiderland", "Slint", "1991", "Touch and Go"),
                {**mb("mb:9", "Bob's album", "Bob", "2000"), "user_id": BOB},
            ],
            "library_cache": [
                {"id": ME, "user_id": ME, "albums": SPOTIFY_ALBUMS, "total": 2}
            ],
            "collections": [
                {"id": "t-dc", "user_id": ME, "name": "DC", "position": 0},
                {"id": "t-bob", "user_id": BOB, "name": "Bob tag", "position": 0},
            ],
            "collection_albums": [
                {
                    "collection_id": "t-dc",
                    "service_id": "mb:1",
                    "position": 0,
                    "user_id": ME,
                },
                {
                    "collection_id": "t-dc",
                    "service_id": "spAAAAAAAAAAAAAAAAAAAA",
                    "position": 1,
                    "user_id": ME,
                },
            ],
            "tags": [
                {
                    "id": "f-genres",
                    "user_id": ME,
                    "name": "Genres",
                    "parent_tag_id": None,
                    "position": 0,
                },
                {
                    "id": "f-punk",
                    "user_id": ME,
                    "name": "Punk",
                    "parent_tag_id": "f-genres",
                    "position": 0,
                },
                {
                    "id": "f-bob",
                    "user_id": BOB,
                    "name": "Bob folder",
                    "parent_tag_id": None,
                    "position": 0,
                },
            ],
            "collection_tags": [{"collection_id": "t-dc", "tag_id": "f-punk"}],
            "album_metadata": [
                {"service_id": "mb:3", "user_id": ME, "rotation": "situational"},
                {"service_id": "mb:9", "user_id": BOB, "rotation": "core"},
            ],
            "play_history": [
                {
                    "album_id": "spAAAAAAAAAAAAAAAAAAAA",
                    "user_id": ME,
                    "played_at": "2026-12-01T00:00:00Z",
                },
            ],
            "mcp_changes": [],
        }
    )


@pytest.fixture(autouse=True)
def _spotify_blocked(monkeypatch):
    monkeypatch.delenv("MCP_SPOTIFY_CONTENT", raising=False)


def ctx(db, user=ME):
    return ToolContext(db=db, user_id=user, client_id="client-1", client_name="Claude")


def call(db, tool, **args):
    return call_tool(tool, args, ctx(db))


# --- what the AI can see ---


def test_spotify_albums_are_hidden_by_default_and_counted():
    db = seed()
    overview = call(db, "get_library_overview")
    assert overview["albums"] == 3
    assert overview["hidden_albums"] == 2
    assert "Spotify" in overview["hidden_reason"]
    found = call(db, "search_albums")
    assert {a["id"] for a in found["albums"]} == {"mb:1", "mb:2", "mb:3"}
    assert all(a["source"] == "musicbrainz" for a in found["albums"])
    # The Spotify album list itself is never read.
    assert not any("Repeater" in str(v) for v in found.values())


def test_spotify_albums_and_plays_shared_when_allowed(monkeypatch):
    monkeypatch.setenv("MCP_SPOTIFY_CONTENT", "allow")
    db = seed()
    overview = call(db, "get_library_overview")
    assert overview["albums"] == 5
    assert "hidden_albums" not in overview
    album = call(db, "get_album", album_id="spAAAAAAAAAAAAAAAAAAAA")["album"]
    assert album["name"] == "Repeater"
    assert album["plays"] == 1
    assert album["tags"] == [{"id": "t-dc", "name": "DC"}]


def test_play_filter_refused_when_plays_not_shared():
    with pytest.raises(ToolError, match="Spotify"):
        call(seed(), "search_albums", not_played_since="2026-01-01")


def test_not_played_since(monkeypatch):
    monkeypatch.setenv("MCP_SPOTIFY_CONTENT", "allow")
    found = call(seed(), "search_albums", not_played_since="2026-12-15")
    ids = {a["id"] for a in found["albums"]}
    assert "spAAAAAAAAAAAAAAAAAAAA" in ids  # last played Dec 1
    found = call(seed(), "search_albums", not_played_since="2026-11-01")
    assert "spAAAAAAAAAAAAAAAAAAAA" not in {a["id"] for a in found["albums"]}


def test_other_users_data_never_visible():
    db = seed()
    found = call(db, "search_albums")
    assert "mb:9" not in {a["id"] for a in found["albums"]}
    tree = call(db, "list_tags")
    assert "Bob" not in str(tree)
    with pytest.raises(ToolError):
        call(db, "tag_albums", tag="t-bob", album_ids=["mb:1"])
    with pytest.raises(ToolError):
        call(db, "get_album", album_id="mb:9")


def test_search_filters_combine():
    db = seed()
    assert [
        a["id"]
        for a in call(db, "search_albums", label="dischord", sort="year")["albums"]
    ] == [
        "mb:2",
        "mb:1",
    ]
    assert [a["id"] for a in call(db, "search_albums", tag="dc")["albums"]] == ["mb:1"]
    untagged = call(db, "search_albums", untagged=True)
    assert {a["id"] for a in untagged["albums"]} == {"mb:2", "mb:3"}
    assert [a["id"] for a in call(db, "search_albums", rotation="niche")["albums"]] == [
        "mb:3"
    ]
    assert [a["id"] for a in call(db, "search_albums", year_from=1990)["albums"]] == [
        "mb:3"
    ]
    assert [a["id"] for a in call(db, "search_albums", genre="punk")["albums"]] == [
        "mb:2"
    ]
    assert [
        a["id"] for a in call(db, "search_albums", query="minor threat")["albums"]
    ] == ["mb:2"]


def test_search_pages():
    page = call(seed(), "search_albums", limit=2, sort="name")
    assert page["total"] == 3 and page["next_offset"] == 2
    rest = call(seed(), "search_albums", limit=2, offset=2, sort="name")
    assert [a["name"] for a in rest["albums"]] == ["Spiderland"]
    assert "next_offset" not in rest


def test_list_tags_tree_counts_hidden_albums():
    tree = call(seed(), "list_tags")
    genres = tree["folders"][0]
    assert genres["name"] == "Genres"
    punk = genres["folders"][0]
    assert punk["tags"] == [
        {"id": "t-dc", "name": "DC", "albums": 2, "hidden_albums": 1}
    ]
    assert tree["tags_in_no_folder"] == []


def test_unknown_arguments_refused():
    with pytest.raises(ToolError, match="Unknown argument"):
        call(seed(), "search_albums", sql="drop table")


def test_missing_catalogue_table_is_an_empty_catalogue():
    db = seed()
    db.missing.add("user_albums")
    assert call(db, "get_library_overview")["albums"] == 0


# --- changes and undo ---


def test_tag_albums_adds_only_new_ones_and_undo_removes_only_those():
    db = seed()
    res = call(db, "tag_albums", tag="DC", album_ids=["mb:1", "mb:2"])
    assert res["tagged"] == 1 and res["already_tagged"] == 1
    assert res["summary"] == 'Tagged 1 album "DC"'
    members = {
        r["service_id"]
        for r in db.rows("collection_albums")
        if r["collection_id"] == "t-dc"
    }
    assert members == {"mb:1", "mb:2", "spAAAAAAAAAAAAAAAAAAAA"}
    change = db.rows("mcp_changes")[0]
    assert change["user_id"] == ME and change["client_id"] == "client-1"
    assert change["client_name"] == "Claude" and change["album_count"] == 1

    call(db, "undo_change", change_id=res["change_id"])
    members = {
        r["service_id"]
        for r in db.rows("collection_albums")
        if r["collection_id"] == "t-dc"
    }
    assert members == {"mb:1", "spAAAAAAAAAAAAAAAAAAAA"}
    with pytest.raises(ToolError, match="already undone"):
        call(db, "undo_change", change_id=res["change_id"])


def test_tag_albums_refuses_ids_outside_the_visible_library():
    db = seed()
    with pytest.raises(ToolError, match="not in the library"):
        call(db, "tag_albums", tag="DC", album_ids=["spBBBBBBBBBBBBBBBBBBBB"])
    with pytest.raises(ToolError, match="not in the library"):
        call(db, "tag_albums", tag="DC", album_ids=["mb:9"])
    assert db.rows("mcp_changes") == []


def test_untag_and_undo_restores_positions():
    db = seed()
    res = call(db, "untag_albums", tag="t-dc", album_ids=["mb:1"])
    assert res["untagged"] == 1
    assert not any(r["service_id"] == "mb:1" for r in db.rows("collection_albums"))
    call(db, "undo_change", change_id=res["change_id"])
    row = next(r for r in db.rows("collection_albums") if r["service_id"] == "mb:1")
    assert row["position"] == 0 and row["user_id"] == ME


def test_set_rotation_and_undo_keeps_later_edits():
    db = seed()
    res = call(db, "set_rotation", album_ids=["mb:1", "mb:2", "mb:3"], rotation="core")
    assert res["updated"] == 3 and res["summary"] == "Set 3 albums to Core"
    rot = {
        r["service_id"]: r["rotation"]
        for r in db.rows("album_metadata")
        if r["user_id"] == ME
    }
    assert rot == {"mb:1": "core", "mb:2": "core", "mb:3": "core"}
    # The user changes one album themselves afterwards.
    next(r for r in db.rows("album_metadata") if r["service_id"] == "mb:2")[
        "rotation"
    ] = "low"
    undone = call(db, "undo_change", change_id=res["change_id"])
    assert undone["kept_later_edits"] == 1
    rot = {
        r["service_id"]: r["rotation"]
        for r in db.rows("album_metadata")
        if r["user_id"] == ME
    }
    assert rot == {"mb:1": None, "mb:2": "low", "mb:3": "situational"}


def test_niche_is_stored_as_situational_and_null_clears():
    db = seed()
    call(db, "set_rotation", album_ids=["mb:1"], rotation="niche")
    assert (
        next(r for r in db.rows("album_metadata") if r["service_id"] == "mb:1")[
            "rotation"
        ]
        == "situational"
    )
    res = call(db, "set_rotation", album_ids=["mb:1"], rotation=None)
    assert res["summary"] == "Cleared rotation on 1 album"
    with pytest.raises(ToolError):
        call(db, "set_rotation", album_ids=["mb:1"], rotation="situational")


def test_create_tag_in_folder_then_undo_deletes_it_only_while_empty():
    db = seed()
    res = call(db, "create_tag", name="Emo", folder="Genres / Punk")
    tag_id = res["tag"]["id"]
    assert res["summary"] == 'Created tag "Emo" in Genres / Punk'
    assert {"collection_id": tag_id, "tag_id": "f-punk"} in db.rows("collection_tags")
    tagged = call(db, "tag_albums", tag="Emo", album_ids=["mb:3"])
    with pytest.raises(ToolError, match="has albums now"):
        call(db, "undo_change", change_id=res["change_id"])
    call(db, "undo_change", change_id=tagged["change_id"])
    call(db, "undo_change", change_id=res["change_id"])
    assert not any(r["id"] == tag_id for r in db.rows("collections"))
    assert not any(r["collection_id"] == tag_id for r in db.rows("collection_tags"))


def test_create_tag_refuses_duplicate_names():
    with pytest.raises(ToolError, match="already exists"):
        call(seed(), "create_tag", name="dc")


def test_rename_tag_and_undo_unless_renamed_again():
    db = seed()
    res = call(db, "rename_tag", tag="DC", name="DC hardcore")
    assert (
        next(r for r in db.rows("collections") if r["id"] == "t-dc")["name"]
        == "DC hardcore"
    )
    call(db, "undo_change", change_id=res["change_id"])
    assert next(r for r in db.rows("collections") if r["id"] == "t-dc")["name"] == "DC"
    res = call(db, "rename_tag", tag="DC", name="Washington")
    next(r for r in db.rows("collections") if r["id"] == "t-dc")["name"] = "Mine"
    assert call(db, "undo_change", change_id=res["change_id"])["kept_later_edits"] == 1
    assert (
        next(r for r in db.rows("collections") if r["id"] == "t-dc")["name"] == "Mine"
    )


def test_file_tag_and_undo():
    db = seed()
    res = call(db, "file_tag", tag="DC", folders=["Genres"])
    assert [
        r["tag_id"] for r in db.rows("collection_tags") if r["collection_id"] == "t-dc"
    ] == ["f-genres"]
    call(db, "undo_change", change_id=res["change_id"])
    assert [
        r["tag_id"] for r in db.rows("collection_tags") if r["collection_id"] == "t-dc"
    ] == ["f-punk"]


def test_folders_create_rename_move_and_cycles_refused():
    db = seed()
    made = call(db, "create_folder", name="Moods")
    folder_id = made["folder"]["id"]
    with pytest.raises(ToolError, match="inside itself"):
        call(db, "move_folder", folder="Genres", parent="Punk")
    moved = call(db, "move_folder", folder="Punk", parent=None)
    assert (
        next(r for r in db.rows("tags") if r["id"] == "f-punk")["parent_tag_id"] is None
    )
    call(db, "undo_change", change_id=moved["change_id"])
    assert (
        next(r for r in db.rows("tags") if r["id"] == "f-punk")["parent_tag_id"]
        == "f-genres"
    )
    renamed = call(db, "rename_folder", folder=folder_id, name="Feelings")
    call(db, "undo_change", change_id=renamed["change_id"])
    assert next(r for r in db.rows("tags") if r["id"] == folder_id)["name"] == "Moods"
    call(db, "undo_change", change_id=made["change_id"])
    assert not any(r["id"] == folder_id for r in db.rows("tags"))


def test_nothing_changes_when_the_change_log_is_unavailable():
    db = seed()
    db.missing.add("mcp_changes")
    with pytest.raises(ToolError, match="nothing was changed"):
        call(db, "tag_albums", tag="DC", album_ids=["mb:2"])
    assert not any(r["service_id"] == "mb:2" for r in db.rows("collection_albums"))


def test_failed_change_removes_its_log_row():
    db = seed()
    db.fail_on[("collection_albums", "upsert")] = RuntimeError("boom")
    with pytest.raises(ToolError, match="Nothing was changed"):
        call(db, "tag_albums", tag="DC", album_ids=["mb:2"])
    assert db.rows("mcp_changes") == []


def test_cannot_undo_someone_elses_change():
    db = seed()
    res = call(db, "tag_albums", tag="DC", album_ids=["mb:2"])
    with pytest.raises(ToolError, match="No such change"):
        call_tool("undo_change", {"change_id": res["change_id"]}, ctx(db, user=BOB))


def test_list_changes_newest_first():
    db = seed()
    call(db, "tag_albums", tag="DC", album_ids=["mb:2"])
    db.rows("mcp_changes")[0]["created_at"] = "2026-12-27T09:00:00+00:00"
    call(db, "set_rotation", album_ids=["mb:1"], rotation="high")
    listed = call(db, "list_changes")["changes"]
    assert [c["summary"] for c in listed] == [
        "Set 1 album to High",
        'Tagged 1 album "DC"',
    ]
    assert listed[0]["by"] == "Claude" and listed[0]["undone"] is False


def test_too_many_albums_in_one_call():
    with pytest.raises(ToolError, match="At most"):
        call(seed(), "tag_albums", tag="DC", album_ids=[f"mb:{i}" for i in range(501)])


def test_change_log_is_pruned(monkeypatch):
    monkeypatch.setattr(tools.changes, "KEEP_PER_USER", 2)
    db = seed()
    for i, level in enumerate(["core", "high", "low"]):
        call(db, "set_rotation", album_ids=["mb:1"], rotation=level)
        db.rows("mcp_changes")[-1]["created_at"] = f"2026-12-27T0{i}:00:00+00:00"
    assert len(db.rows("mcp_changes")) == 2


def test_every_tool_has_a_handler_and_a_strict_schema():
    assert tools.TOOL_NAMES == list(tools.HANDLERS)
    for t in tools.TOOLS:
        assert t["inputSchema"]["additionalProperties"] is False
        assert t["annotations"]["destructiveHint"] is False
