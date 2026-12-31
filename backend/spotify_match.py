"""Find the Spotify album for an album from the catalogue (#397 spec section 8).

In order: the Spotify link MusicBrainz has for the album, the barcode, then a
search by title and artist that only takes a near-exact match (same title and
first artist once case, accents and punctuation are set aside). A trailing
remaster note ("Remastered 2003", "2009 Remaster") is set aside too: it's the
same album. Editions with another title ("Deluxe", "Live") are other albums
and never match.
"""

import re
import unicodedata

import spotipy

SEARCH_LIMIT = 10  # Spotify's search limit since February 2026


def normalize(text: str | None) -> str:
    """Lowercase, accents and punctuation dropped, spaces collapsed."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    plain = "".join(c for c in decomposed if not unicodedata.combining(c))
    plain = plain.lower().replace("&", " and ")
    return " ".join(re.sub(r"[^\w\s]", " ", plain).split())


# A remaster note at the end of a normalized title: "remastered",
# "2009 remaster", "remastered 2015 version", "digitally remastered".
_REMASTER = re.compile(
    r"\s+(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?"
    r"(?:\s+(?:version|edition))?$"
)


def _title(text: str | None) -> str:
    return _REMASTER.sub("", normalize(text))


def _artist_name(artist) -> str:
    return artist.get("name", "") if isinstance(artist, dict) else str(artist or "")


def title_key(album: dict) -> tuple[str, str]:
    """(title, first artist), normalized: the same album under another id."""
    artists = album.get("artists") or []
    return _title(album.get("name")), normalize(
        _artist_name(artists[0]) if artists else ""
    )


def _lookup(sp: spotipy.Spotify, album_id: str) -> dict | None:
    try:
        return sp.album(album_id)
    except spotipy.exceptions.SpotifyException as exc:
        if exc.http_status in (400, 404):
            return None
        raise


def _search(sp: spotipy.Spotify, query: str) -> list[dict]:
    result = sp.search(query, type="album", limit=SEARCH_LIMIT) or {}
    return [a for a in (result.get("albums") or {}).get("items") or [] if a]


def _quoted(text: str) -> str:
    return '"' + text.replace('"', " ").strip() + '"'


def find_spotify_album(
    sp: spotipy.Spotify,
    album: dict,
    *,
    spotify_id: str | None = None,
    barcode: str | None = None,
) -> dict | None:
    """The full Spotify album for a catalogue album, or None if Spotify lacks it."""
    if spotify_id:
        found = _lookup(sp, spotify_id)
        if found:
            return found
    if barcode:
        hits = _search(sp, f"upc:{barcode}")
        if hits:
            return _lookup(sp, hits[0]["id"])
    want = title_key(album)
    if not want[0]:
        return None
    query = f"album:{_quoted(album.get('name', ''))}"
    if want[1]:
        artists = album.get("artists") or []
        query += f" artist:{_quoted(_artist_name(artists[0]))}"
    for hit in _search(sp, query):
        if title_key(hit) == want:
            return _lookup(sp, hit["id"])
    return None
