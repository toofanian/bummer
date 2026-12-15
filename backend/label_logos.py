"""Record-label logos (#277, #294).

Spotify has no label images. Label names are matched on Wikidata, many at a
time in one SPARQL query, to record-label items (English label or alias,
trying a few common spellings); the logo is the item's P154 image, served by
Wikimedia Commons. fanart.tv label logos, keyed by the item's MusicBrainz id
(P966), are the fallback when FANART_TV_API_KEY is set.

Requests carry only label names and send a descriptive User-Agent, as
Wikimedia asks. No user data.
"""

import re
import time

import requests

USER_AGENT = "Bummer/1.0 (record-label logos; +https://github.com/toofanian/bummer)"
HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}
TIMEOUT = 15

SPARQL_URL = "https://query.wikidata.org/sparql"
FANART_URL = "https://webservice.fanart.tv/v3/music/labels/"
LOGO_WIDTH = 330
BATCH = 40  # labels per SPARQL query

_SUFFIX_RE = re.compile(
    r"\s+(records|recordings|recording|music|entertainment|label|company|ltd|llc"
    r"|inc|co|corp)$"
)
_DISPLAY_SUFFIX_RE = re.compile(
    r"[\s,]+(records|recordings|recording|music|entertainment|label|company"
    r"|ltd\.?|llc\.?|inc\.?|co\.?|corp\.?)$",
    re.IGNORECASE,
)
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


def _base_name(name: str) -> str:
    """The display name without trailing company suffixes."""
    s = name
    while True:
        stripped = _DISPLAY_SUFFIX_RE.sub("", s).strip()
        if not stripped or stripped == s:
            return s
        s = stripped


def name_variants(name: str) -> list[str]:
    """Spellings to look a label up by, best first."""
    name = re.sub(r"\s+", " ", (name or "").strip())
    base = _base_name(name)
    out = [name, base, f"{base} Records"]
    if re.search(r"\sCo\.?$", name):
        out.append(re.sub(r"\sCo\.?$", " Company", name))
    seen, result = set(), []
    for v in out:
        if v and v not in seen:
            seen.add(v)
            result.append(v)
    return result


def _literal(text: str) -> str:
    text = text.replace("\\", "\\\\").replace('"', '\\"')
    return '"' + re.sub(r"[\r\n\t]", " ", text) + '"'


def _thumb(url: str) -> str:
    url = re.sub(r"^http://", "https://", url)
    return f"{url}?width={LOGO_WIDTH}"


def wikidata_matches(labels: list[dict], http) -> dict[str, list[dict]]:
    """Label key -> Wikidata record-label items matching its name, best first.

    Each item is {"logo": thumbnail URL or None, "mbid": MusicBrainz id or
    None}. One SPARQL query for all `labels`. Raises on HTTP errors.
    """
    wanted = {}  # spelling -> [(key, rank)]
    for label in labels:
        for rank, variant in enumerate(name_variants(label["name"])):
            wanted.setdefault(variant, []).append((label["key"], rank))
    if not wanted:
        return {}
    values = " ".join(f"{_literal(v)}@{lang}" for v in wanted for lang in ("en", "mul"))
    query = (
        "SELECT ?name ?item ?logo ?mbid WHERE { "
        f"VALUES ?name {{ {values} }} "
        "?item rdfs:label|skos:altLabel ?name . "
        "{ ?item wdt:P31 wd:Q18127 } UNION { ?item wdt:P966 [] } "
        "OPTIONAL { ?item wdt:P154 ?logo } "
        "OPTIONAL { ?item wdt:P966 ?mbid } }"
    )
    resp = http.get(
        SPARQL_URL,
        params={"query": query, "format": "json"},
        headers={**HEADERS, "Accept": "application/sparql-results+json"},
        timeout=TIMEOUT,
    )
    resp.raise_for_status()
    found = {}  # key -> {item: {"rank", "order", "logo", "mbid"}}
    order = 0
    for b in resp.json().get("results", {}).get("bindings", []):
        name = b.get("name", {}).get("value")
        item = b.get("item", {}).get("value")
        if not name or not item:
            continue
        logo = b.get("logo", {}).get("value")
        mbid = b.get("mbid", {}).get("value")
        for key, rank in wanted.get(name, []):
            entry = found.setdefault(key, {}).get(item)
            if entry is None:
                order += 1
                entry = {"rank": rank, "order": order, "logo": None, "mbid": None}
                found[key][item] = entry
            entry["rank"] = min(entry["rank"], rank)
            entry["logo"] = entry["logo"] or (_thumb(logo) if logo else None)
            entry["mbid"] = entry["mbid"] or mbid
    return {
        key: [
            {"logo": e["logo"], "mbid": e["mbid"]}
            for e in sorted(items.values(), key=lambda e: (e["rank"], e["order"]))
        ]
        for key, items in found.items()
    }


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
    batch: int = BATCH,
    now=time.monotonic,
) -> tuple[dict, int]:
    """Look up logos for `labels` ([{key, name}]) in order, within `budget` s.

    Returns ({key: {"url", "dark"} | None}, pending). None is a confirmed
    miss and is cached. Labels left out (time ran out, or a service failed)
    are counted in `pending` and retried on a later request.
    """
    start = now()
    resolved = {}
    for i in range(0, len(labels), batch):
        if now() - start >= budget:
            break
        chunk = labels[i : i + batch]
        try:
            matches = wikidata_matches(chunk, http)
        except (requests.RequestException, ValueError):
            break  # Wikidata is down or throttling: stop this round
        for label in chunk:
            items = matches.get(label["key"], [])
            logo = next((it["logo"] for it in items if it["logo"]), None)
            if logo:
                resolved[label["key"]] = {"url": logo, "dark": False}
                continue
            mbids = [it["mbid"] for it in items if it["mbid"]]
            if not fanart_key or not mbids:
                resolved[label["key"]] = None
                continue
            try:
                found = None
                for mbid in mbids:
                    found = fanart_logo(mbid, fanart_key, http)
                    if found:
                        break
            except (requests.RequestException, ValueError):
                continue  # retried on a later request
            resolved[label["key"]] = found
    return resolved, len(labels) - len(resolved)
