-- Security review (#238): close RLS gaps that let a signed-in user write
-- rows that point at another user's data through PostgREST.
--
-- Backward-compatible with the code on production: the backend already
-- writes only rows that satisfy these checks (verified on prod: no existing
-- row violates them), and music_tokens is only touched by the backend with
-- the service-role key, which bypasses RLS.

-- 1. tags: UPDATE had no WITH CHECK, so a user could set user_id to someone
--    else's id. A tag's parent must also be one of the user's own tags.
DROP POLICY IF EXISTS "Users insert own tags" ON public.tags;
DROP POLICY IF EXISTS "Users update own tags" ON public.tags;

CREATE POLICY "Users insert own tags" ON public.tags
    FOR INSERT WITH CHECK (
        auth.uid() = user_id
        AND (
            parent_tag_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.tags p
                WHERE p.id = tags.parent_tag_id AND p.user_id = auth.uid()
            )
        )
    );
CREATE POLICY "Users update own tags" ON public.tags
    FOR UPDATE USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND (
            parent_tag_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.tags p
                WHERE p.id = tags.parent_tag_id AND p.user_id = auth.uid()
            )
        )
    );

-- 2. label_aliases: UPDATE had no WITH CHECK.
DROP POLICY IF EXISTS "Users update own label_aliases" ON public.label_aliases;
CREATE POLICY "Users update own label_aliases" ON public.label_aliases
    FOR UPDATE USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 3. collection_albums: rows could reference another user's collection
--    (the FK check ignores RLS). Require that the collection is the user's.
DROP POLICY IF EXISTS user_isolation ON public.collection_albums;
CREATE POLICY user_isolation ON public.collection_albums
    USING (user_id = auth.uid())
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.collections c
            WHERE c.id = collection_albums.collection_id AND c.user_id = auth.uid()
        )
    );

-- 4. music_tokens: only the backend (service role) reads or writes this
--    table. Remove direct browser access so nobody can bypass refresh-token
--    encryption or overwrite their row with arbitrary values via PostgREST.
DROP POLICY IF EXISTS music_tokens_insert ON public.music_tokens;
DROP POLICY IF EXISTS music_tokens_update ON public.music_tokens;
DROP POLICY IF EXISTS music_tokens_delete ON public.music_tokens;
REVOKE ALL ON TABLE public.music_tokens FROM anon, authenticated;

-- 5. Pin the trigger function's search_path (Supabase advisor 0011).
ALTER FUNCTION public.touch_collection_updated_at() SET search_path = public, pg_temp;
