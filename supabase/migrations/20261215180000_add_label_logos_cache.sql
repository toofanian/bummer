-- Real label logos (#277): cache label logos per user.
-- Stores { "<label key>": {"url": "...", "dark": false} | null }, filled by
-- POST /library/label-logos (MusicBrainz + Wikidata, fanart.tv fallback).
-- null caches a label with no logo found. Additive: code on production never
-- reads it.
ALTER TABLE public.library_cache
ADD COLUMN IF NOT EXISTS label_logos jsonb DEFAULT '{}';
