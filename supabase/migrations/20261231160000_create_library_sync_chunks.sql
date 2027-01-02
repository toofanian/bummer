-- A library sync sent in chunks (#544). Vercel refuses a request body over
-- 4.5 MB, so a library of 11,000+ albums can't be committed in one request.
-- The app stages the sync here in chunks (POST /library/sync-chunk), then
-- /library/sync-complete reads them back and writes library_cache once, only
-- if every chunk arrived. A sync that stops partway changes nothing; its
-- chunks are cleared by the next sync after an hour.
-- Additive (new table only): code on production never reads it.

CREATE TABLE public.library_sync_chunks (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sync_id uuid NOT NULL,
    idx integer NOT NULL CHECK (idx >= 0 AND idx < 20),
    albums jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, sync_id, idx)
);

ALTER TABLE public.library_sync_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON public.library_sync_chunks
    USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Per-user limits (#450): every user table has this trigger. A chunk holds
-- at most 2,500 albums (~1 MB); 4 MB rows, 60 rows, 64 MB in all.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.library_sync_chunks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 60, 4194304, 67108864);
