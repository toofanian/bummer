-- Play counts counted in the database (#536).
--
-- listen_count_map used to download every play_history row and count them in
-- Python. Supabase's PostgREST answers at most 1,000 rows, so once someone
-- had more than 1,000 plays the older ones silently dropped out of the
-- counts, and every app open downloaded all those rows.
--
-- One jsonb object back ({album_id: plays}), so the 1,000-row cap never
-- applies. SECURITY INVOKER: row-level security still limits a signed-in
-- user to their own plays, whatever p_user_id they pass.
--
-- Additive: a new function only. Code on production doesn't call it.

CREATE OR REPLACE FUNCTION public.album_listen_counts(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_object_agg(album_id, plays), '{}'::jsonb)
  FROM (
    SELECT album_id, count(*) AS plays
    FROM public.play_history
    WHERE user_id = p_user_id
    GROUP BY album_id
  ) counts
$$;

REVOKE ALL ON FUNCTION public.album_listen_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_listen_counts(uuid) TO authenticated, service_role;
