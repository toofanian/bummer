-- Delete an account's data all or nothing (#537).
--
-- DELETE /auth/account used to delete table by table over separate requests,
-- so a failure partway left an account half wiped (Spotify disconnected and
-- tags gone, library kept). This function deletes every row the account owns
-- in one transaction. It finds the user tables itself (every public table
-- with a user_id column), so a new table can't be missed; profiles is keyed
-- by id. collection_tags rows go with their collections and tags (cascade).
--
-- Only the backend (service role) may call it. Additive: code on production
-- never calls it.
CREATE FUNCTION public.delete_user_data(target uuid) RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  t text;
BEGIN
  FOR t IN
    -- pg_catalog, not information_schema: information_schema only lists
    -- tables the caller holds a privilege on, so a missing grant would skip
    -- a table silently. Here it fails the whole delete instead.
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND a.attname = 'user_id'
      AND NOT a.attisdropped
    ORDER BY c.relname
  LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING target;
  END LOOP;
  DELETE FROM public.profiles WHERE id = target;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(uuid) TO service_role;
