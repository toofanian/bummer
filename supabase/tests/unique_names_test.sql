-- Tag names (collections.name) are unique per account, not across all
-- accounts (#451). Runs via supabase/tests/run_rls_tests.sh.
\set ON_ERROR_STOP on

DO $$
DECLARE
  erin  uuid := '00000000-0000-0000-0000-00000000000e';
  frank uuid := '00000000-0000-0000-0000-00000000000f';
BEGIN
  INSERT INTO auth.users(id) VALUES (erin), (frank);
  INSERT INTO public.collections(user_id, name, position) VALUES (erin, 'Jazz', 0);
  INSERT INTO public.collections(user_id, name, position) VALUES (frank, 'Jazz', 0);
  RAISE NOTICE 'pass two accounts can each have a tag named Jazz';
  BEGIN
    INSERT INTO public.collections(user_id, name, position) VALUES (erin, 'Jazz', 0);
    RAISE EXCEPTION 'FAIL one account got two tags named Jazz';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'pass one account still cannot have the same tag name twice';
  END;
END $$;
