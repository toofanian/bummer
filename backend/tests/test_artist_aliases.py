from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from auth_middleware import get_authed_db, get_current_user
from main import app

client = TestClient(app)

USER_ID = "user-1"


def setup(db):
    app.dependency_overrides[get_authed_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: {
        "user_id": USER_ID,
        "token": "t",
    }


def teardown_function():
    app.dependency_overrides.clear()


def test_list_aliases_returns_map_scoped_to_user():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(
            data=[
                {"raw_key": "prince", "canonical": "Prince"},
                {"raw_key": "bon iver", "canonical": "Bon Iver"},
            ]
        )
    )
    setup(db)

    res = client.get("/artists/aliases")

    assert res.status_code == 200
    assert res.json() == {"aliases": {"prince": "Prince", "bon iver": "Bon Iver"}}
    db.table.assert_called_with("artist_aliases")
    db.table.return_value.select.return_value.eq.assert_called_with("user_id", USER_ID)


def test_list_aliases_empty():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(data=[])
    )
    setup(db)

    assert client.get("/artists/aliases").json() == {"aliases": {}}


def test_put_alias_upserts_for_current_user():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(
        data=[{"raw_key": "prince", "canonical": "The Artist Formerly Known as Prince"}]
    )
    setup(db)

    res = client.put(
        "/artists/aliases/prince",
        json={"canonical": "The Artist Formerly Known as Prince"},
    )

    assert res.status_code == 200
    assert res.json() == {
        "raw_key": "prince",
        "canonical": "The Artist Formerly Known as Prince",
    }
    db.table.assert_called_with("artist_aliases")
    db.table.return_value.upsert.assert_called_once_with(
        {
            "user_id": USER_ID,
            "raw_key": "prince",
            "canonical": "The Artist Formerly Known as Prince",
        },
        on_conflict="user_id,raw_key",
    )


def test_put_alias_handles_spaces_and_slashes_in_key():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    setup(db)

    res = client.put("/artists/aliases/ac%2Fdc", json={"canonical": "AC/DC"})

    assert res.status_code == 200
    args = db.table.return_value.upsert.call_args.args[0]
    assert args["raw_key"] == "ac/dc"


def test_put_alias_trims_canonical():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    setup(db)

    client.put("/artists/aliases/bon%20iver", json={"canonical": "  Bon Iver  "})

    args = db.table.return_value.upsert.call_args.args[0]
    assert args["canonical"] == "Bon Iver"


def test_put_alias_rejects_empty_canonical():
    setup(MagicMock())

    assert (
        client.put("/artists/aliases/bon%20iver", json={"canonical": ""}).status_code
        == 422
    )
    assert (
        client.put("/artists/aliases/bon%20iver", json={"canonical": "   "}).status_code
        == 422
    )


def test_delete_alias_scoped_to_user():
    db = MagicMock()
    chain = db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(
        data=[{"raw_key": "prince", "canonical": "The Artist Formerly Known as Prince"}]
    )
    setup(db)

    res = client.delete("/artists/aliases/prince")

    assert res.status_code == 200
    assert res.json() == {"deleted": True}
    db.table.return_value.delete.return_value.eq.assert_called_with("user_id", USER_ID)
    db.table.return_value.delete.return_value.eq.return_value.eq.assert_called_with(
        "raw_key", "prince"
    )


def test_delete_missing_alias_returns_404():
    db = MagicMock()
    chain = db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[])
    setup(db)

    assert client.delete("/artists/aliases/nope").status_code == 404


def test_artist_and_label_aliases_use_separate_tables():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    setup(db)

    client.put("/artists/aliases/prince", json={"canonical": "Prince"})
    assert db.table.call_args.args[0] == "artist_aliases"
    client.put("/labels/aliases/prince", json={"canonical": "Prince"})
    assert db.table.call_args.args[0] == "label_aliases"
