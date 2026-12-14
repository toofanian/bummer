-- Artist rename/merge (#228): per-user manual aliases for artist groups.
-- Same shape as label_aliases (#210). Additive (new table only), so it is
-- backward-compatible with production.

CREATE TABLE public.artist_aliases (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    raw_key text NOT NULL,      -- normalized key of the source artist group
    canonical text NOT NULL,    -- display name of the target artist group
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, raw_key)
);

ALTER TABLE public.artist_aliases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own artist_aliases" ON public.artist_aliases
    FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own artist_aliases" ON public.artist_aliases
    FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own artist_aliases" ON public.artist_aliases
    FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users delete own artist_aliases" ON public.artist_aliases
    FOR DELETE USING (auth.uid() = user_id);
