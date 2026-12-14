-- Labels v2 (#210): per-user manual rename/merge of record-label groups.
-- Additive (new table only), so it is backward-compatible with production.

CREATE TABLE public.label_aliases (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    raw_key text NOT NULL,      -- normalized key of the source label group
    canonical text NOT NULL,    -- display name of the target label group
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, raw_key)
);

ALTER TABLE public.label_aliases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own label_aliases" ON public.label_aliases
    FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own label_aliases" ON public.label_aliases
    FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own label_aliases" ON public.label_aliases
    FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users delete own label_aliases" ON public.label_aliases
    FOR DELETE USING (auth.uid() = user_id);
