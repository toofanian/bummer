-- Per-user limits (#450): enforce_user_limits refuses oversized rows and
-- inserts past a row count, and every user table has the trigger.
-- Runs against a throwaway local Postgres via supabase/tests/run_rls_tests.sh.
\set ON_ERROR_STOP on

-- Run a statement as user `uid`: 'ok:<rows>', 'limit' or 'denied'.
CREATE OR REPLACE FUNCTION pg_temp.run_as(uid uuid, stmt text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE stmt;
  GET DIAGNOSTICS n = ROW_COUNT;
  EXECUTE 'RESET ROLE';
  RETURN 'ok:' || n;
EXCEPTION
  WHEN program_limit_exceeded THEN
    EXECUTE 'RESET ROLE';
    RETURN 'limit';
  WHEN insufficient_privilege OR check_violation THEN
    EXECUTE 'RESET ROLE';
    RETURN 'denied';
END $$;

CREATE OR REPLACE FUNCTION pg_temp.expect(label text, got text, want text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF got IS DISTINCT FROM want THEN
    RAISE EXCEPTION 'FAIL %: got %, want %', label, got, want;
  END IF;
  RAISE NOTICE 'pass %', label;
END $$;

-- The function itself, on a scratch table with small caps.
CREATE TABLE public.limits_scratch (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL,
  body text NOT NULL DEFAULT ''
);
ALTER TABLE public.limits_scratch ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_isolation ON public.limits_scratch
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT ALL ON public.limits_scratch TO authenticated;
GRANT USAGE ON SEQUENCE public.limits_scratch_id_seq TO authenticated;
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.limits_scratch
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 3, 200);

CREATE TABLE public.limits_scratch_total (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL,
  body text NOT NULL DEFAULT ''
);
CREATE TRIGGER enforce_user_limits BEFORE INSERT ON public.limits_scratch_total
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 100, 100000, 3000);

DO $$
DECLARE
  carol uuid := '00000000-0000-0000-0000-00000000000c';
  dave  uuid := '00000000-0000-0000-0000-00000000000d';
  ins text := 'INSERT INTO public.limits_scratch(user_id, body) VALUES (%L, %L)';
  big_cache text;
BEGIN
  INSERT INTO auth.users(id) VALUES (carol), (dave);

  PERFORM pg_temp.expect('scratch row 1', pg_temp.run_as(carol, format(ins, carol, 'a')), 'ok:1');
  PERFORM pg_temp.expect('scratch row 2', pg_temp.run_as(carol, format(ins, carol, 'b')), 'ok:1');
  PERFORM pg_temp.expect('scratch row 3', pg_temp.run_as(carol, format(ins, carol, 'c')), 'ok:1');
  PERFORM pg_temp.expect('scratch row past the count', pg_temp.run_as(carol, format(ins, carol, 'd')), 'limit');
  PERFORM pg_temp.expect('another account keeps its own count', pg_temp.run_as(dave, format(ins, dave, 'a')), 'ok:1');
  PERFORM pg_temp.expect('scratch row too large', pg_temp.run_as(dave, format(ins, dave, repeat('x', 300))), 'limit');
  PERFORM pg_temp.expect('scratch update to too large',
    pg_temp.run_as(dave, format($q$UPDATE public.limits_scratch SET body = %L$q$, repeat('x', 300))), 'limit');
  PERFORM pg_temp.expect('scratch update within size',
    pg_temp.run_as(dave, $q$UPDATE public.limits_scratch SET body = 'small'$q$), 'ok:1');

  -- Total bytes per owner (as the service role would write, RLS aside).
  INSERT INTO public.limits_scratch_total(user_id, body) VALUES (carol, repeat('y', 1000));
  INSERT INTO public.limits_scratch_total(user_id, body) VALUES (carol, repeat('y', 1000));
  BEGIN
    INSERT INTO public.limits_scratch_total(user_id, body) VALUES (carol, repeat('y', 1000));
    RAISE EXCEPTION 'FAIL total bytes: third row accepted';
  EXCEPTION WHEN program_limit_exceeded THEN
    RAISE NOTICE 'pass total bytes per owner';
  END;
  INSERT INTO public.limits_scratch_total(user_id, body) VALUES (dave, repeat('y', 1000));
  RAISE NOTICE 'pass total bytes counted per owner';

  -- Real tables: normal writes still work under RLS.
  PERFORM pg_temp.expect('play logged',
    pg_temp.run_as(carol, format($q$INSERT INTO public.play_history(album_id, user_id) VALUES ('a1', %L)$q$, carol)), 'ok:1');
  PERFORM pg_temp.expect('library cache of a real size',
    pg_temp.run_as(carol, format($q$INSERT INTO public.library_cache(id, user_id, albums) VALUES (%L, %L, %L::jsonb)$q$,
      carol, carol, (SELECT jsonb_agg(jsonb_build_object('service_id', 'id' || g, 'name', repeat('n', 400))) FROM generate_series(1, 2500) g)::text)), 'ok:1');
  -- 33 MB of albums: far past the largest library the app allows.
  big_cache := (SELECT jsonb_agg(repeat('n', 1000)) FROM generate_series(1, 34000))::text;
  PERFORM pg_temp.expect('library cache too large',
    pg_temp.run_as(dave, format($q$INSERT INTO public.library_cache(id, user_id, albums) VALUES (%L, %L, %L::jsonb)$q$,
      dave, dave, big_cache)), 'limit');
  PERFORM pg_temp.expect('collection description too large',
    pg_temp.run_as(carol, format($q$INSERT INTO public.collections(user_id, name, description) VALUES (%L, 'c', %L)$q$,
      carol, repeat('d', 20000))), 'limit');
END $$;

-- Every table a signed-in user can write to has the trigger.
DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(c.relname, ', ') INTO missing
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND c.relname NOT IN ('music_tokens', 'invite_codes')  -- no direct access
    AND c.relname NOT LIKE 'limits_scratch%'
    AND NOT EXISTS (
      SELECT 1 FROM pg_trigger t
      WHERE t.tgrelid = c.oid AND t.tgname = 'enforce_user_limits' AND NOT t.tgisinternal
    );
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL tables without enforce_user_limits: %', missing;
  END IF;
  RAISE NOTICE 'pass every user table is limited';
END $$;

DROP TABLE public.limits_scratch;
DROP TABLE public.limits_scratch_total;
