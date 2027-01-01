import pytest


@pytest.fixture(autouse=True)
def _clear_spotify_token_cache():
    """The in-memory Spotify token cache is process-wide; keep tests isolated."""
    import album_cache
    import spotify_client

    spotify_client.clear_token_cache()
    album_cache.clear()
    yield
    spotify_client.clear_token_cache()
    album_cache.clear()
