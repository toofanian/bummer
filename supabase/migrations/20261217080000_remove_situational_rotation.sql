-- #362: remove the Situational rotation level (situations are what tags are
-- for). Albums set to Situational become unassigned, then the check
-- constraint is replaced without it. Production code does not use rotation,
-- so this is safe for it; beta's picker still offers Situational until the
-- next beta push, and saving it there is refused by this constraint.
UPDATE public.album_metadata
    SET rotation = NULL
    WHERE rotation = 'situational';

ALTER TABLE public.album_metadata
    DROP CONSTRAINT IF EXISTS album_metadata_rotation_check;

ALTER TABLE public.album_metadata
    ADD CONSTRAINT album_metadata_rotation_check
    CHECK (rotation IS NULL OR rotation = ANY (ARRAY['core'::text, 'high'::text, 'low'::text]));
