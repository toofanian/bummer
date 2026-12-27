-- Gaps in tracked listening (#424). Album plays come from Spotify's recently
-- played list (last 50 tracks, #419). history_sync remembers, per user, when
-- the newest track seen by the last sync stopped; a later sync whose full list
-- starts after that time lost the listening in between, which is stored in
-- history_gaps and shown in Digest's Listening History.
-- Additive (new tables only): code on production never reads them.

CREATE TABLE public.history_sync (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    synced_through timestamptz NOT NULL
);

CREATE TABLE public.history_gaps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL,
    ended_at timestamptz NOT NULL
);

CREATE INDEX history_gaps_user_ended_idx ON public.history_gaps (user_id, ended_at DESC);

ALTER TABLE public.history_sync ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.history_gaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON public.history_sync
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY user_isolation ON public.history_gaps
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
