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
                {"raw_key": "columbia", "canonical": "Columbia Records"},
                {"raw_key": "xl", "canonical": "XL Recordings"},
            ]
        )
    )
    setup(db)

    res = client.get("/labels/aliases")

    assert res.status_code == 200
    assert res.json() == {
        "aliases": {"columbia": "Columbia Records", "xl": "XL Recordings"}
    }
    db.table.assert_called_with("label_aliases")
    db.table.return_value.select.return_value.eq.assert_called_with("user_id", USER_ID)


def test_list_aliases_empty():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value = (
        MagicMock(data=[])
    )
    setup(db)

    assert client.get("/labels/aliases").json() == {"aliases": {}}


def test_put_alias_upserts_for_current_user():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(
        data=[{"raw_key": "columbia", "canonical": "Sony"}]
    )
    setup(db)

    res = client.put("/labels/aliases/columbia", json={"canonical": "Sony"})

    assert res.status_code == 200
    assert res.json() == {"raw_key": "columbia", "canonical": "Sony"}
    db.table.assert_called_with("label_aliases")
    db.table.return_value.upsert.assert_called_once_with(
        {"user_id": USER_ID, "raw_key": "columbia", "canonical": "Sony"},
        on_conflict="user_id,raw_key",
    )


def test_put_alias_handles_spaces_and_slashes_in_key():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    setup(db)

    res = client.put("/labels/aliases/mom%20%26%20pop", json={"canonical": "Mom+Pop"})

    assert res.status_code == 200
    args = db.table.return_value.upsert.call_args.args[0]
    assert args["raw_key"] == "mom & pop"


def test_put_alias_trims_canonical():
    db = MagicMock()
    db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    setup(db)

    client.put("/labels/aliases/xl", json={"canonical": "  XL  "})

    args = db.table.return_value.upsert.call_args.args[0]
    assert args["canonical"] == "XL"


def test_put_alias_rejects_empty_canonical():
    setup(MagicMock())

    assert client.put("/labels/aliases/xl", json={"canonical": ""}).status_code == 422
    assert (
        client.put("/labels/aliases/xl", json={"canonical": "   "}).status_code == 422
    )


def test_delete_alias_scoped_to_user():
    db = MagicMock()
    chain = db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(
        data=[{"raw_key": "columbia", "canonical": "Sony"}]
    )
    setup(db)

    res = client.delete("/labels/aliases/columbia")

    assert res.status_code == 200
    assert res.json() == {"deleted": True}
    db.table.return_value.delete.return_value.eq.assert_called_with("user_id", USER_ID)
    db.table.return_value.delete.return_value.eq.return_value.eq.assert_called_with(
        "raw_key", "columbia"
    )


def test_delete_missing_alias_returns_404():
    db = MagicMock()
    chain = db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[])
    setup(db)

    assert client.delete("/labels/aliases/nope").status_code == 404
