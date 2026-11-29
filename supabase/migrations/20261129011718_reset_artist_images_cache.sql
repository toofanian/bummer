-- Reset cached artist images once (#159).
-- While GET /artists (batch) was failing, failed lookups were cached as null.
-- Sync no longer clears this column, so without a reset those nulls would stay.
UPDATE library_cache SET artist_images = '{}'::jsonb;
