-- App health stats (#508): nobody but the backend's service role can read or
-- write them, the daily cap holds, the 30-day purge works, and deleting an
-- account deletes its events.
-- Runs against a throwaway local Postgres via supabase/tests/run_rls_tests.sh.
\set ON_ERROR_STOP on

-- Run a statement as `role` (signed in as `uid`): 'ok:<rows>' or 'denied'.
CREATE OR REPLACE FUNCTION pg_temp.as_role(role text, uid uuid, stmt text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', role);
  EXECUTE stmt;
  GET DIAGNOSTICS n = ROW_COUNT;
  EXECUTE 'RESET ROLE';
  RETURN 'ok:' || n;
EXCEPTION WHEN insufficient_privilege THEN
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

DO $$
DECLARE
  erin uuid := '00000000-0000-0000-0000-0000000000e1';
  finn uuid := '00000000-0000-0000-0000-0000000000f1';
  one_event text := $j$[{"kind":"view","name":"home"}]$j$;
  role text;
  n int;
  v jsonb;
  anon uuid;
BEGIN
  INSERT INTO auth.users(id) VALUES (erin), (finn);

  -- Signed-in users and anonymous visitors get nothing.
  FOREACH role IN ARRAY ARRAY['authenticated', 'anon'] LOOP
    PERFORM pg_temp.expect(role || ' reads events',
      pg_temp.as_role(role, erin, 'SELECT * FROM usage.events'), 'denied');
    PERFORM pg_temp.expect(role || ' reads ids',
      pg_temp.as_role(role, erin, 'SELECT * FROM usage.ids'), 'denied');
    PERFORM pg_temp.expect(role || ' writes events',
      pg_temp.as_role(role, erin, format(
        $q$INSERT INTO usage.ids(user_id) VALUES (%L)$q$, erin)), 'denied');
    PERFORM pg_temp.expect(role || ' records usage',
      pg_temp.as_role(role, erin, format(
        $q$SELECT public.record_usage(%L, 'phone', 'b1', %L::jsonb)$q$, erin, one_event)), 'denied');
    PERFORM pg_temp.expect(role || ' opens the dashboard',
      pg_temp.as_role(role, erin, 'SELECT public.usage_dashboard(7)'), 'denied');
    PERFORM pg_temp.expect(role || ' purges',
      pg_temp.as_role(role, erin, 'SELECT public.purge_usage_events()'), 'denied');
  END LOOP;

  -- The service role can.
  PERFORM pg_temp.expect('service role records usage',
    pg_temp.as_role('service_role', NULL, format(
      $q$SELECT public.record_usage(%L, 'phone', 'b1', %L::jsonb)$q$, erin, one_event)), 'ok:1');
  PERFORM pg_temp.expect('service role opens the dashboard',
    pg_temp.as_role('service_role', NULL, 'SELECT public.usage_dashboard(7)'), 'ok:1');

  -- Daily cap: 1,000 events per account per day.
  SELECT public.record_usage(erin, 'phone', 'b1',
    (SELECT jsonb_agg(jsonb_build_object('kind', 'view', 'name', 'library')) FROM generate_series(1, 1200)))
    INTO n;
  PERFORM pg_temp.expect('cap takes what fits', n::text, '999');
  SELECT public.record_usage(erin, 'phone', 'b1', one_event::jsonb) INTO n;
  PERFORM pg_temp.expect('cap refuses past 1,000', n::text, '0');
  SELECT public.record_usage(finn, 'desktop', 'b1', one_event::jsonb) INTO n;
  PERFORM pg_temp.expect('another account has its own cap', n::text, '1');
  -- A new day starts the count again.
  UPDATE usage.ids SET day = current_date - 1 WHERE user_id = erin;
  SELECT public.record_usage(erin, 'phone', 'b1', one_event::jsonb) INTO n;
  PERFORM pg_temp.expect('cap resets on a new day', n::text, '1');

  -- Dashboard sees both people.
  v := public.usage_dashboard(7);
  PERFORM pg_temp.expect('active this week', v->'active'->>'week', '2');
  PERFORM pg_temp.expect('screens counted', (v->'screens'->0->>'screen'), 'home');
  -- Totals only: no random ids or per-person rows come out.
  PERFORM pg_temp.expect('no per-person list', (v ? 'people')::text, 'false');
  PERFORM pg_temp.expect('no ids in the totals',
    (v::text LIKE '%' || (SELECT anon_id::text FROM usage.ids WHERE user_id = erin) || '%')::text, 'false');
  PERFORM pg_temp.expect('no usage_person function',
    (to_regprocedure('public.usage_person(uuid)') IS NULL)::text, 'true');

  -- Old events are purged.
  SELECT anon_id INTO anon FROM usage.ids WHERE user_id = finn;
  INSERT INTO usage.events(anon_id, at, kind, name) VALUES (anon, now() - interval '31 days', 'view', 'home');
  SELECT public.purge_usage_events() INTO n;
  PERFORM pg_temp.expect('purge removes events older than 30 days', n::text, '1');

  -- Deleting the account deletes its id and its events.
  DELETE FROM auth.users WHERE id = erin;
  PERFORM pg_temp.expect('account delete removes events',
    (SELECT count(*) FROM usage.events e JOIN usage.ids i USING (anon_id) WHERE i.user_id = erin)::text, '0');
  PERFORM pg_temp.expect('account delete leaves no orphan events',
    (SELECT count(*) FROM usage.events e WHERE NOT EXISTS (SELECT 1 FROM usage.ids i WHERE i.anon_id = e.anon_id))::text, '0');
  PERFORM pg_temp.expect('other account keeps its events',
    (SELECT count(*) FROM usage.events)::text, '1');
END $$;
