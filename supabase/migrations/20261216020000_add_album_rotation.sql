-- #312: per-album rotation level (Core / High / Low / Situational), set by
-- hand. Additive: a new nullable column, so the code on production is unaffected.
ALTER TABLE public.album_metadata
    ADD COLUMN IF NOT EXISTS rotation text;

ALTER TABLE public.album_metadata
    DROP CONSTRAINT IF EXISTS album_metadata_rotation_check;

ALTER TABLE public.album_metadata
    ADD CONSTRAINT album_metadata_rotation_check
    CHECK (rotation IS NULL OR rotation = ANY (ARRAY['core'::text, 'high'::text, 'low'::text, 'situational'::text]));
