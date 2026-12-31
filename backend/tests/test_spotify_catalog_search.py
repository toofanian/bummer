"""Library search's "More on Spotify" section (#397): albums and artists from
Spotify's catalogue when Spotify is connected, and saving one of those albums
straight to the library (Spotify and Bummer, one copy)."""

from fastapi.testclient import TestClient

from main import app
from tests.test_saved_albums import _setup
from tests.test_spotify_two_way import (
    SP_ID,
    FakeSpotify,
    cached_ids,
    spotify_album,
    writes,
)

client = TestClient(app)


def teardown_function():
    app.dependency_overrides.clear()


class SearchingSpotify(FakeSpotify):
    def album(self, album_id):
        self.calls.append(("album", album_id))
        return self.by_id[album_id]

    def albums(self, ids):
        self.calls.append(("albums", tuple(ids)))
        return {"albums": [self.full.get(i) for i in ids]}

    def __init__(self, artists=(), full=(), **kw):
        super().__init__(**kw)
        # FakeSpotify keeps its albums under .albums; spotipy's batch call
        # has that name, so they move aside.
        self.by_id = self.__dict__.pop("albums")
        self.artists = list(artists)
        self.full = {a["id"]: a for a in full}

    def search(self, q, type="album", limit=10, **_k):
        self.calls.append(("search", q, type, limit))
        if type == "artist":
            return {"artists": {"items": self.artists}}
        return {"albums": {"items": self.search_results}}


def test_album_search_answers_spotify_albums_in_the_library_shape():
    sp = SearchingSpotify(search=[spotify_album(), None, spotify_album()])
    _setup(spotify=sp)
    res = client.get(
        "/library/spotify-search", params={"q": " coltrane ", "type": "album"}
    )
    assert res.status_code == 200
    albums = res.json()["albums"]
    assert [a["service_id"] for a in albums] == [SP_ID]
    assert albums[0]["name"] == "Blue Train"
    assert albums[0]["image_url"] == "https://i.scdn.co/image/big"
    assert ("search", "coltrane", "album", 10) in sp.calls


def test_artist_search_answers_spotify_artists():
    sp = SearchingSpotify(
        artists=[
            {
                "id": "art1",
                "name": "John Coltrane",
                "images": [
                    {"url": "u-small", "height": 64},
                    {"url": "u-big", "height": 640},
                ],
            },
            {"id": "art2", "name": "Alice Coltrane", "images": []},
        ]
    )
    _setup(spotify=sp)
    res = client.get(
        "/library/spotify-search", params={"q": "coltrane", "type": "artist"}
    )
    assert res.json() == {
        "artists": [
            {"id": "art1", "name": "John Coltrane", "image_url": "u-big"},
            {"id": "art2", "name": "Alice Coltrane", "image_url": None},
        ]
    }


def test_search_without_spotify_connected_is_refused():
    _setup(spotify=None)
    res = client.get("/library/spotify-search", params={"q": "x", "type": "album"})
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "no_service"


def test_search_needs_text_and_a_known_type():
    _setup(spotify=SearchingSpotify())
    assert (
        client.get(
            "/library/spotify-search", params={"q": "", "type": "album"}
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/library/spotify-search", params={"q": "x", "type": "label"}
        ).status_code
        == 422
    )


def test_saving_a_spotify_album_saves_it_in_spotify_and_the_library():
    sp = SearchingSpotify(albums=[spotify_album()])
    db = _setup(spotify=sp)
    res = client.post(f"/library/spotify-albums/{SP_ID}")
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "spotify"
    assert body["album"]["service_id"] == SP_ID
    assert body["album"]["label"] == "Blue Note Records"
    assert writes(sp) == [("PUT", "me/library", f"spotify:album:{SP_ID}")]
    assert cached_ids(db) == [SP_ID]


def test_saving_a_spotify_album_without_spotify_is_refused():
    _setup(spotify=None)
    assert client.post(f"/library/spotify-albums/{SP_ID}").status_code == 409


def test_album_search_fills_in_labels_from_the_full_albums_in_one_call():
    simplified = spotify_album(label=None)
    del simplified["label"]
    sp = SearchingSpotify(search=[simplified], full=[spotify_album()])
    _setup(spotify=sp)
    res = client.get("/library/spotify-search", params={"q": "blue", "type": "album"})
    assert res.json()["albums"][0]["label"] == "Blue Note Records"
    assert ("albums", (SP_ID,)) in sp.calls


def test_album_search_still_answers_when_the_full_albums_fail():
    simplified = spotify_album()
    del simplified["label"]

    class Failing(SearchingSpotify):
        def albums(self, ids):
            raise RuntimeError("down")

    _setup(spotify=Failing(search=[simplified]))
    res = client.get("/library/spotify-search", params={"q": "blue", "type": "album"})
    assert res.status_code == 200
    assert res.json()["albums"][0]["service_id"] == SP_ID
