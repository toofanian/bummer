-- Anonymous app health stats for the owner-only dashboard (#508).
--
-- What is kept, and nothing more: a random id per account, the screen names
-- people open, which backend routes the app called (the route pattern, like
-- "PUT /playback/play", never its values), how long they took, errors (HTTP
-- status and the app's error code), library sync time and a coarse size,
-- crash error types (like "TypeError"), phone or desktop, and the build.
-- No album names, tags, labels, search text or anything typed.
--
-- Privacy and safety:
--   * The tables live in their own schema, `usage`, which the REST API does
--     not expose, and the API roles get no grants on it. Only the functions
--     below touch it, and only the service role (the backend) may run them.
--   * The dashboard shows the random id, never an email or name.
--   * Events older than 30 days are deleted daily (pg_cron when available,
--     and again whenever the dashboard is opened). Deleting an account
--     deletes its id and every event at once (ON DELETE CASCADE).
--   * One account can add at most 1,000 events a day; the rest are dropped,
--     so a misbehaving client can't fill the database.
--
-- Additive only: a new schema, two tables and four functions. Nothing
-- existing changes, so it is safe with the code on production.

CREATE SCHEMA IF NOT EXISTS usage;
REVOKE ALL ON SCHEMA usage FROM PUBLIC;

CREATE TABLE usage.ids (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  anon_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  day date NOT NULL DEFAULT current_date,
  day_count integer NOT NULL DEFAULT 0
);

CREATE TABLE usage.events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  anon_id uuid NOT NULL REFERENCES usage.ids(anon_id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('open', 'view', 'calls', 'api', 'crash', 'sync')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  status smallint CHECK (status BETWEEN 0 AND 599),
  code text CHECK (char_length(code) <= 40),
  ms integer CHECK (ms >= 0),
  count integer CHECK (count >= 0),
  device text CHECK (device IN ('phone', 'desktop')),
  build text CHECK (char_length(build) <= 20)
);
CREATE INDEX usage_events_at ON usage.events (at);
CREATE INDEX usage_events_anon_at ON usage.events (anon_id, at DESC);

ALTER TABLE usage.ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage.events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA usage FROM PUBLIC, anon, authenticated;

-- record_usage: store one batch from the app. The backend has already
-- checked every field; the table checks repeat the important ones.
-- p_events: [{kind, name, status, code, ms, count, ago}], ago = seconds
-- since the event happened (0..86400).
CREATE OR REPLACE FUNCTION public.record_usage(
  p_user uuid, p_device text, p_build text, p_events jsonb
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_anon uuid;
  v_room integer;
  v_n integer;
BEGIN
  IF jsonb_typeof(p_events) <> 'array' THEN
    RETURN 0;
  END IF;
  INSERT INTO usage.ids(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  -- New day: reset the count. Then take what fits under 1,000 a day.
  UPDATE usage.ids SET day = current_date, day_count = 0
    WHERE user_id = p_user AND day <> current_date;
  SELECT anon_id, greatest(0, 1000 - day_count) INTO v_anon, v_room
    FROM usage.ids WHERE user_id = p_user FOR UPDATE;
  v_n := least(v_room, jsonb_array_length(p_events));
  IF v_n = 0 THEN
    RETURN 0;
  END IF;
  INSERT INTO usage.events(anon_id, at, kind, name, status, code, ms, count, device, build)
  SELECT v_anon,
         now() - make_interval(secs => least(greatest(coalesce((e->>'ago')::int, 0), 0), 86400)),
         e->>'kind', e->>'name', (e->>'status')::smallint, e->>'code',
         (e->>'ms')::int, (e->>'count')::int, p_device, p_build
  FROM jsonb_array_elements(p_events) WITH ORDINALITY AS t(e, i)
  WHERE i <= v_n;
  UPDATE usage.ids SET day_count = day_count + v_n WHERE user_id = p_user;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION public.purge_usage_events() RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE n integer;
BEGIN
  DELETE FROM usage.events WHERE at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- usage_dashboard: everything the dashboard shows, for the last p_days days
-- (1..30). Daily counts always cover 30 days. Setup progress reads the app's
-- own tables (counts only, nothing from inside a row).
CREATE OR REPLACE FUNCTION public.usage_dashboard(p_days integer) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 30);
  v_since timestamptz := now() - make_interval(days => v_days);
  v_out jsonb;
BEGIN
  PERFORM public.purge_usage_events();

  WITH ev AS (
    SELECT * FROM usage.events WHERE at >= v_since
  ),
  problems AS (
    SELECT anon_id, at, kind, name, status, code, device,
           CASE WHEN kind = 'crash' THEN 'crash:' || name
                WHEN kind = 'sync' THEN 'sync_failed'
                ELSE coalesce(code, 'http_' || status) END AS key
    FROM ev
    WHERE (kind = 'api' AND (status = 0 OR status >= 400) AND coalesce(code, '') <> 'no_service')
       OR kind = 'crash'
       OR (kind = 'sync' AND code = 'failed')
  ),
  cohort AS (
    SELECT u.id, u.created_at FROM auth.users u WHERE u.created_at >= v_since
  ),
  steps AS (
    SELECT c.id,
      EXISTS (SELECT 1 FROM public.music_tokens t WHERE t.user_id = c.id) AS connected,
      EXISTS (SELECT 1 FROM public.library_cache l WHERE l.user_id = c.id AND coalesce(l.total, 0) > 0)
        OR (SELECT count(*) FROM public.user_albums a WHERE a.user_id = c.id) > 1 AS has_music,
      EXISTS (SELECT 1 FROM public.play_history p WHERE p.user_id = c.id) AS played,
      EXISTS (SELECT 1 FROM public.collection_albums ca WHERE ca.user_id = c.id)
        OR EXISTS (SELECT 1 FROM public.album_metadata m WHERE m.user_id = c.id AND m.rotation IS NOT NULL) AS organized,
      EXISTS (SELECT 1 FROM usage.ids i JOIN usage.events e ON e.anon_id = i.anon_id
              WHERE i.user_id = c.id AND e.at >= c.created_at + interval '1 day')
        OR EXISTS (SELECT 1 FROM public.play_history p
                   WHERE p.user_id = c.id AND p.played_at >= c.created_at + interval '1 day') AS returned
    FROM cohort c
  )
  SELECT jsonb_build_object(
    'days', v_days,
    'generated_at', now(),
    'accounts', (SELECT count(*) FROM auth.users),
    'active', jsonb_build_object(
      'day', (SELECT count(DISTINCT anon_id) FROM usage.events WHERE at >= now() - interval '1 day'),
      'week', (SELECT count(DISTINCT anon_id) FROM usage.events WHERE at >= now() - interval '7 days'),
      'month', (SELECT count(DISTINCT anon_id) FROM usage.events WHERE at >= now() - interval '30 days')
    ),
    'daily', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'date', d::date,
        'active', (SELECT count(DISTINCT anon_id) FROM usage.events e
                   WHERE e.at >= d AND e.at < d + interval '1 day'),
        'signups', (SELECT count(*) FROM auth.users u
                    WHERE u.created_at >= d AND u.created_at < d + interval '1 day')
      ) ORDER BY d), '[]'::jsonb)
      FROM generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d
    ),
    'funnel', (
      SELECT jsonb_build_object(
        'signed_up', count(*),
        'connected', count(*) FILTER (WHERE connected),
        'has_music', count(*) FILTER (WHERE has_music),
        'played', count(*) FILTER (WHERE played),
        'organized', count(*) FILTER (WHERE organized),
        'returned', count(*) FILTER (WHERE returned)
      ) FROM steps
    ),
    'setup_stops', (
      SELECT coalesce(jsonb_object_agg(step, n), '{}'::jsonb) FROM (
        SELECT o.step, count(*) AS n
        FROM public.onboarding_progress o
        JOIN cohort c ON c.id = o.user_id
        WHERE o.step IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM public.music_tokens t WHERE t.user_id = o.user_id)
        GROUP BY o.step
      ) s
    ),
    'errors', (
      SELECT coalesce(jsonb_agg(x ORDER BY (x->>'people')::int DESC, (x->>'times')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'key', key,
          'people', count(DISTINCT anon_id),
          'times', count(*),
          'last_at', max(at),
          'route', mode() WITHIN GROUP (ORDER BY name)
        ) AS x
        FROM problems GROUP BY key
      ) s
    ),
    'routes', (
      SELECT coalesce(jsonb_agg(x ORDER BY (x->>'calls')::bigint DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'route', c.name,
          'people', count(DISTINCT c.anon_id),
          'calls', sum(c.count),
          'avg_ms', round(sum(c.ms)::numeric / nullif(sum(c.count), 0)),
          'slow', (SELECT count(*) FROM ev s WHERE s.kind = 'api' AND s.name = c.name
                   AND s.status BETWEEN 1 AND 399 AND s.ms >= 1500),
          'failed', (SELECT count(*) FROM problems p WHERE p.kind = 'api' AND p.name = c.name)
        ) AS x
        FROM ev c WHERE c.kind = 'calls' GROUP BY c.name
      ) s
    ),
    'screens', (
      SELECT coalesce(jsonb_agg(x ORDER BY (x->>'people')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('screen', name, 'people', count(DISTINCT anon_id), 'opens', count(*)) AS x
        FROM ev WHERE kind = 'view' GROUP BY name
      ) s
    ),
    'devices', (
      SELECT coalesce(jsonb_object_agg(device, n), '{}'::jsonb) FROM (
        SELECT device, count(DISTINCT anon_id) AS n FROM ev WHERE device IS NOT NULL GROUP BY device
      ) s
    ),
    'sync', (
      SELECT jsonb_build_object(
        'runs', count(*),
        'failed', count(*) FILTER (WHERE code = 'failed'),
        'median_ms', percentile_disc(0.5) WITHIN GROUP (ORDER BY ms) FILTER (WHERE code = 'ok'),
        'p90_ms', percentile_disc(0.9) WITHIN GROUP (ORDER BY ms) FILTER (WHERE code = 'ok'),
        'largest', max(count)
      ) FROM ev WHERE kind = 'sync'
    ),
    'connections', jsonb_build_object(
      'connected', (SELECT count(DISTINCT user_id) FROM public.music_tokens),
      'reconnect_people', (SELECT count(DISTINCT anon_id) FROM problems WHERE key = 'spotify_reauth_required'),
      'rate_limited_people', (SELECT count(DISTINCT anon_id) FROM problems
                              WHERE key IN ('spotify_rate_limited', 'spotify_quota_exceeded'))
    ),
    'people', (
      SELECT coalesce(jsonb_agg(x ORDER BY (x->>'problems')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'id', anon_id,
          'problems', count(*),
          'last_at', max(at),
          'last_key', (array_agg(key ORDER BY at DESC))[1],
          'device', (array_agg(device ORDER BY at DESC))[1]
        ) AS x
        FROM problems GROUP BY anon_id
        ORDER BY count(*) DESC LIMIT 25
      ) s
    )
  ) INTO v_out;
  RETURN v_out;
END $$;

-- usage_person: one random id's last 300 events in the past 7 days.
CREATE OR REPLACE FUNCTION public.usage_person(p_anon uuid) RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'at', at, 'kind', kind, 'name', name, 'status', status, 'code', code,
    'ms', ms, 'count', count, 'device', device, 'build', build
  ) ORDER BY at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM usage.events
    WHERE anon_id = p_anon AND at >= now() - interval '7 days'
    ORDER BY at DESC LIMIT 300
  ) e
$$;

-- Supabase grants every new public function to the API roles by default:
-- take that back, so only the backend's service role can run these.
REVOKE ALL ON FUNCTION public.record_usage(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_usage_events() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.usage_dashboard(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.usage_person(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_usage(uuid, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_usage_events() TO service_role;
GRANT EXECUTE ON FUNCTION public.usage_dashboard(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.usage_person(uuid) TO service_role;

-- Daily clean-up at 04:17 UTC, where pg_cron exists (Supabase has it; the
-- local test database doesn't). The dashboard also purges when it opens.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('purge-usage-events', '17 4 * * *', 'SELECT public.purge_usage_events()');
  END IF;
END $$;
