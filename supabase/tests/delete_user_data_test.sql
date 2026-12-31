-- delete_user_data(uid) (#537): wipes every row an account owns in one
-- transaction, all or nothing, and nobody but the backend may call it.
-- Runs against a throwaway local Postgres via supabase/tests/run_rls_tests.sh.
\set ON_ERROR_STOP on

DO $$
DECLARE
  gone uuid := '00000000-0000-0000-0000-0000000000d1';
  kept uuid := '00000000-0000-0000-0000-0000000000d2';
  coll uuid;
  t text;
  n int;
BEGIN
  INSERT INTO auth.users(id) VALUES (gone), (kept);
  -- One row per user table for each account (checked below).
  FOREACH coll IN ARRAY ARRAY[gone, kept] LOOP
    INSERT INTO public.profiles(id) VALUES (coll);
    INSERT INTO public.music_tokens(user_id, client_id) VALUES (coll, 'c');
    INSERT INTO public.album_metadata(service_id, user_id) VALUES ('a', coll);
    INSERT INTO public.collections(user_id, name, position) VALUES (coll, 'T', 0);
    INSERT INTO public.collection_albums(collection_id, service_id, user_id)
      SELECT id, 'a', coll FROM public.collections WHERE user_id = coll;
    INSERT INTO public.tags(user_id, name) VALUES (coll, 'F');
    INSERT INTO public.collection_tags(collection_id, tag_id)
      SELECT c.id, g.id FROM public.collections c, public.tags g WHERE c.user_id = coll AND g.user_id = coll;
    INSERT INTO public.library_cache(id, user_id) VALUES (coll::text, coll);
    INSERT INTO public.library_changes(user_id, added_ids, removed_ids) VALUES (coll, '{a}', '{}');
    INSERT INTO public.library_snapshots(user_id, snapshot_date, album_ids, total) VALUES (coll, now()::date, '{}', 0);
    INSERT INTO public.play_history(album_id, user_id) VALUES ('a', coll);
    INSERT INTO public.deduped_albums(user_id, old_service_id, new_service_id) VALUES (coll, 'o', 'n');
    INSERT INTO public.label_aliases(user_id, raw_key, canonical) VALUES (coll, 'k', 'K');
    INSERT INTO public.onboarding_progress(user_id, step) VALUES (coll, 'why');
    INSERT INTO public.history_sync(user_id, synced_through) VALUES (coll, now());
    INSERT INTO public.history_gaps(user_id, started_at, ended_at) VALUES (coll, now(), now());
    INSERT INTO public.user_albums(user_id, album_key, album) VALUES (coll, 'mb:x', '{}');
  END LOOP;
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND c.column_name = 'user_id'
      AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', t) INTO n USING gone;
    IF n = 0 THEN RAISE EXCEPTION 'FAIL fill table % in this test', t; END IF;
  END LOOP;

  -- All or nothing: a failure at the end keeps every row.
  CREATE FUNCTION pg_temp.refuse() RETURNS trigger LANGUAGE plpgsql AS
    $f$ BEGIN RAISE EXCEPTION 'refused'; END $f$;
  CREATE TRIGGER refuse BEFORE DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION pg_temp.refuse();
  BEGIN
    PERFORM public.delete_user_data(gone);
    RAISE EXCEPTION 'FAIL delete went through despite the failure';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'refused' THEN RAISE; END IF;
  END;
  DROP TRIGGER refuse ON public.profiles;
  SELECT count(*) INTO n FROM public.music_tokens WHERE user_id = gone;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL a failed delete still removed rows'; END IF;
  RAISE NOTICE 'pass a failed delete removes nothing';

  PERFORM public.delete_user_data(gone);
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND c.column_name = 'user_id'
      AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', t) INTO n USING gone;
    IF n <> 0 THEN RAISE EXCEPTION 'FAIL % kept rows of the deleted account', t; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', t) INTO n USING kept;
    IF n = 0 THEN RAISE EXCEPTION 'FAIL % lost rows of another account', t; END IF;
  END LOOP;
  SELECT count(*) INTO n FROM public.profiles WHERE id = gone;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL profile kept'; END IF;
  SELECT count(*) INTO n FROM public.collection_tags ct JOIN public.collections c ON c.id = ct.collection_id WHERE c.user_id = kept;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL other account lost collection_tags'; END IF;
  -- The auth user can go now: nothing references it.
  DELETE FROM auth.users WHERE id = gone;
  RAISE NOTICE 'pass every row of the account goes, nobody else''s';
END $$;

-- Only the backend (service role) may call it.
DO $$
BEGIN
  IF has_function_privilege('authenticated', 'public.delete_user_data(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delete_user_data(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL signed-in or anonymous callers can run delete_user_data';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.delete_user_data(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL the backend cannot run delete_user_data';
  END IF;
  RAISE NOTICE 'pass only the service role can delete an account''s data';
END $$;
