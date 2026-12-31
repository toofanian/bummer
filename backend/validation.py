"""Shared input constraints for request bodies and path parameters (#238)."""

from typing import Annotated

from fastapi import Path
from pydantic import Field, StringConstraints

# Spotify ids are 22 base62 characters; Apple Music catalog/library ids are
# digits or "l.<base62>". Allow a little room but no slashes, spaces or
# query characters, so an id can never change which upstream URL is called.
# Albums saved from the catalogue are "mb:<release-group MBID>" (#397).
_UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
MB_ALBUM_KEY_PATTERN = rf"^mb:{_UUID}$"
SERVICE_ID_PATTERN = rf"^(?:[A-Za-z0-9._-]+|mb:{_UUID})$"
SERVICE_ID_MAX = 64

ServiceId = Annotated[
    str,
    StringConstraints(
        min_length=1, max_length=SERVICE_ID_MAX, pattern=SERVICE_ID_PATTERN
    ),
]
ServiceIdPath = Annotated[
    str,
    Path(min_length=1, max_length=SERVICE_ID_MAX, pattern=SERVICE_ID_PATTERN),
]

# Spotify app client ids are 32 hex characters.
SpotifyClientId = Annotated[
    str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9]+$")
]
# Opaque OAuth tokens: bounded so a client can't store megabytes per row.
OAuthToken = Annotated[str, StringConstraints(min_length=1, max_length=4096)]

SpotifyContextUri = Annotated[
    str,
    StringConstraints(
        pattern=r"^spotify:(album|playlist|artist|show):[A-Za-z0-9]{1,64}$"
    ),
]
SpotifyTrackUri = Annotated[
    str, StringConstraints(pattern=r"^spotify:(track|episode):[A-Za-z0-9]{1,64}$")
]
DeviceId = Annotated[
    str, StringConstraints(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
]

MAX_LIST = 500
MAX_LIBRARY_ALBUMS = 20_000

ServiceIdList = Annotated[list[ServiceId], Field(max_length=MAX_LIST)]
