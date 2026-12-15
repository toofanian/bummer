-- Built-in collections (#260): cache Spotify artist genres per user.
-- Stores { "Artist Name": ["genre", ...] }, filled by GET /library/artist-genres
-- for artists missing from the map. Additive and nullable-safe: code on
-- production never reads it.
ALTER TABLE public.library_cache
ADD COLUMN IF NOT EXISTS artist_genres jsonb DEFAULT '{}';
