-- Row-level security and indexes for more users (#535).
--
-- Supabase's performance advisor (auth_rls_initplan) flagged every policy
-- below: written as auth.uid(), Postgres may call it once per row it checks;
-- written as (select auth.uid()) it is called once per query. Same meaning,
-- same rows allowed: ALTER POLICY only swaps the expression.
--
-- Not tags: its insert and update checks read tags itself (the parent tag
-- must be yours), and Postgres refuses a policy subquery on the same table
-- whose own policies contain a subquery ("infinite recursion detected in
-- policy"), which (select auth.uid()) is. The RLS tests caught it.
-- https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
--
-- Measured on a local copy seeded with 1,000 users (heaviest: 6,000 plays):
-- Home's 60-day play_history read 1.7 ms -> 1.2 ms, Digest's 30-day read
-- 2.2 ms -> 1.2 ms. Small today; it grows with rows per user.
-- (A play_history (user_id, played_at) index was tried and not used by the
-- planner at this size, so it is left out.)
--
-- Additive for the code on production: no table, column or permission change.


ALTER POLICY "user_isolation" ON public.album_metadata
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "user_isolation" ON public.collection_albums
  USING ((user_id = (select auth.uid())))
  WITH CHECK (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM public.collections c
  WHERE ((c.id = collection_albums.collection_id) AND (c.user_id = (select auth.uid())))))));

ALTER POLICY "Users delete own collection_tags" ON public.collection_tags
  USING ((EXISTS ( SELECT 1
   FROM public.collections c
  WHERE ((c.id = collection_tags.collection_id) AND (c.user_id = (select auth.uid()))))));

ALTER POLICY "Users insert own collection_tags" ON public.collection_tags
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.collections c
  WHERE ((c.id = collection_tags.collection_id) AND (c.user_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1
   FROM public.tags t
  WHERE ((t.id = collection_tags.tag_id) AND (t.user_id = (select auth.uid())))))));

ALTER POLICY "Users read own collection_tags" ON public.collection_tags
  USING ((EXISTS ( SELECT 1
   FROM public.collections c
  WHERE ((c.id = collection_tags.collection_id) AND (c.user_id = (select auth.uid()))))));

ALTER POLICY "user_isolation" ON public.collections
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "Users can delete own deduped albums" ON public.deduped_albums
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can insert own deduped albums" ON public.deduped_albums
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can read own deduped albums" ON public.deduped_albums
  USING (((select auth.uid()) = user_id));

ALTER POLICY "user_isolation" ON public.history_gaps
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "user_isolation" ON public.history_sync
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "Users delete own label_aliases" ON public.label_aliases
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users insert own label_aliases" ON public.label_aliases
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users read own label_aliases" ON public.label_aliases
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users update own label_aliases" ON public.label_aliases
  USING (((select auth.uid()) = user_id))
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "user_isolation" ON public.library_cache
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "Users can insert own changes" ON public.library_changes
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can read own changes" ON public.library_changes
  USING (((select auth.uid()) = user_id));

ALTER POLICY "user_isolation" ON public.library_snapshots
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "user_isolation" ON public.play_history
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

ALTER POLICY "user_isolation" ON public.profiles
  USING ((id = (select auth.uid())))
  WITH CHECK ((id = (select auth.uid())));

ALTER POLICY "user_isolation" ON public.user_albums
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));
