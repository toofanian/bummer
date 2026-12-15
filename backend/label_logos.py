"""Record-label logos (#277).

Spotify has no label images, so a label name is matched to a MusicBrainz
label, and its logo is taken from Wikidata (P154, served by Wikimedia
Commons). fanart.tv label logos, keyed by the MusicBrainz id, are the
fallback when FANART_TV_API_KEY is set.

MusicBrainz asks for a descriptive User-Agent and at most one request per
second. Requests carry only the label name: no user data.
"""

import re
import time

import requests

USER_AGENT = "Bummer/1.0 (record-label logos; +https://github.com/toofanian/bummer)"
HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}
TIMEOUT = 8

MB_SEARCH_URL = "https://musicbrainz.org/ws/2/label/"
SPARQL_URL = "https://query.wikidata.org/sparql"
FANART_URL = "https://webservice.fanart.tv/v3/music/labels/"
MB_INTERVAL = 1.0  # seconds between MusicBrainz requests
MIN_SCORE = 80
MAX_CANDIDATES = 3
LOGO_WIDTH = 330

_SUFFIX_RE = re.compile(
    r"\s+(records|recordings|music|entertainment|label|ltd|llc|inc|co|corp)$"
)
_LUCENE_SPECIAL = re.compile(r'([+\-!(){}\[\]^"~*?:\\/&|])')
_SAFE_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")


def normalize_label_name(name: str) -> str:
    """Lowercase, '&' to 'and', no punctuation or trailing company suffixes."""
    s = (name or "").lower().replace("&", " and ")
    s = re.sub(r"[^\w\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    while True:
        stripped = _SUFFIX_RE.sub("", s).strip()
        if not stripped or stripped == s:
            return s
        s = stripped


def _search_name(name: str) -> str:
    """The display name without trailing company suffixes, for the query."""
    s = re.sub(r"\s+", " ", (name or "").strip())
    while True:
        stripped = re.sub(
            r"[\s,]+(records|recordings|music|entertainment|ltd\.?|llc\.?|inc\.?|co\.)$",
            "",
            s,
            flags=re.IGNORECASE,
        ).strip()
        if not stripped or stripped == s:
            return s
        s = stripped


def _escape(text: str) -> str:
    return _LUCENE_SPECIAL.sub(r"\\\1", text)


def find_label_candidates(name: str, http) -> list[str]:
    """MusicBrainz ids whose name or alias matches `name`, best first.

    Raises requests.RequestException when MusicBrainz cannot be reached or
    answers with an error, so the caller does not cache a miss.
    """
    target = normalize_label_name(name)
    q = _escape(_search_name(name))
    resp = http.get(
        MB_SEARCH_URL,
        params={"query": f'label:"{q}" OR alias:"{q}"', "fmt": "json", "limit": 10},
        headers=HEADERS,
        timeout=TIMEOUT,
    )
    resp.raise_for_status()
    labels = resp.json().get("labels") or []
    out = []
    for label in sorted(labels, key=lambda lb: -int(lb.get("score") or 0)):
        if int(label.get("score") or 0) < MIN_SCORE or not label.get("id"):
            continue
        names = [label.get("name")] + [
            a.get("name") for a in label.get("aliases") or []
        ]
        if any(n and normalize_label_name(n) == target for n in names):
            out.append(label["id"])
        if len(out) == MAX_CANDIDATES:
            break
    return out


def _thumb(url: str) -> str:
    url = re.sub(r"^http://", "https://", url)
    return f"{url}?width={LOGO_WIDTH}"


def wikidata_logos(mbids: list[str], http) -> dict[str, str]:
    """MusicBrainz label id -> logo thumbnail URL, for those Wikidata has.

    One SPARQL query for every id. Raises on HTTP errors.
    """
    ids = [i for i in mbids if _SAFE_ID.match(i)]
    if not ids:
        return {}
    values = " ".join(f'"{i}"' for i in ids)
    query = (
        "SELECT ?mbid ?logo WHERE { "
        f"VALUES ?mbid {{ {values} }} "
        "?item wdt:P966 ?mbid; wdt:P154 ?logo. }"
    )
    resp = http.get(
        SPARQL_URL,
        params={"query": query, "format": "json"},
        headers={**HEADERS, "Accept": "application/sparql-results+json"},
        timeout=TIMEOUT,
    )
    resp.raise_for_status()
    out = {}
    for b in resp.json().get("results", {}).get("bindings", []):
        mbid = b.get("mbid", {}).get("value")
        logo = b.get("logo", {}).get("value")
        if mbid and logo and mbid not in out:
            out[mbid] = _thumb(logo)
    return out


def fanart_logo(mbid: str, api_key: str, http) -> dict | None:
    """Best fanart.tv logo for a MusicBrainz label id, or None.

    Colour logos first (they work on the light tile), then white ones, which
    are marked `dark` so the client puts them on a dark tile.
    """
    if not _SAFE_ID.match(mbid):
        return None
    resp = http.get(
        FANART_URL + mbid,
        params={"api_key": api_key},
        headers=HEADERS,
        timeout=TIMEOUT,
    )
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    logos = [x for x in resp.json().get("musiclabel") or [] if x.get("url")]
    if not logos:
        return None

    def rank(x):
        try:
            likes = int(x.get("likes") or 0)
        except (TypeError, ValueError):
            likes = 0
        return (0 if x.get("colour") != "white" else 1, -likes)

    best = sorted(logos, key=rank)[0]
    return {"url": best["url"], "dark": best.get("colour") == "white"}


def resolve_label_logos(
    labels: list[dict],
    http,
    fanart_key: str | None = None,
    budget: float = 20.0,
    now=time.monotonic,
    sleep=time.sleep,
) -> tuple[dict, int]:
    """Look up logos for `labels` ([{key, name}]) in order, within `budget` s.

    Returns ({key: {"url", "dark"} | None}, pending). None is a confirmed
    miss and is cached. Labels left out (time ran out, or a service failed)
    are counted in `pending` and retried on a later request.
    """
    start = now()
    last_mb = None
    candidates = {}  # key -> [mbid]
    for label in labels:
        wait = 0.0 if last_mb is None else max(0.0, last_mb + MB_INTERVAL - now())
        if now() + wait - start > budget:
            break
        if wait:
            sleep(wait)
        last_mb = now()
        try:
            candidates[label["key"]] = find_label_candidates(label["name"], http)
        except (requests.RequestException, ValueError):
            break  # MusicBrainz is down or throttling: stop this round

    resolved = {key: None for key, ids in candidates.items() if not ids}
    matched = {key: ids for key, ids in candidates.items() if ids}
    if matched:
        try:
            wd = wikidata_logos([i for ids in matched.values() for i in ids], http)
        except (requests.RequestException, ValueError):
            wd = None
        if wd is not None:
            for key, ids in matched.items():
                url = next((wd[i] for i in ids if i in wd), None)
                if url:
                    resolved[key] = {"url": url, "dark": False}
                    continue
                logo = None
                failed = False
                if fanart_key:
                    for i in ids:
                        try:
                            logo = fanart_logo(i, fanart_key, http)
                        except (requests.RequestException, ValueError):
                            failed = True
                            break
                        if logo:
                            break
                if not failed:
                    resolved[key] = logo
    return resolved, len(labels) - len(resolved)
