-- Albums saved in Bummer from the album catalogue (#397, spec
-- docs/specs/2026-12-27-account-first-design.md section 3).
-- album_key is "mb:<MusicBrainz release-group id>"; album is the album
-- snapshot the browser sent (Bummer's album shape). Spotify-synced albums
-- stay in library_cache; the app shows both.
-- Additive (new table only): code on production never reads it.

CREATE TABLE public.user_albums (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    album_key text NOT NULL,
    album jsonb NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, album_key)
);

CREATE INDEX user_albums_user_saved_idx ON public.user_albums (user_id, saved_at DESC);

ALTER TABLE public.user_albums ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON public.user_albums
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Per-user limits (#450): every user table has this trigger.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.user_albums
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 50000, 16384);
