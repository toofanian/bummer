-- RLS regression checks for the security review (#238).
--
-- Runs against a throwaway local Postgres, never the shared database:
--   supabase/tests/run_rls_tests.sh
-- It stubs the parts of Supabase the policies use (auth.uid(), the anon and
-- authenticated roles), loads the public tables and policies, applies the
-- hardening migration, then tries each cross-user write as a signed-in user.
\set ON_ERROR_STOP on

-- Helper: run a statement as user `uid`; report whether RLS refused it.
CREATE OR REPLACE FUNCTION pg_temp.try_as(uid uuid, stmt text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE stmt;
  GET DIAGNOSTICS n = ROW_COUNT;
  EXECUTE 'RESET ROLE';
  RETURN 'ok:' || n;
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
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
  alice uuid := '00000000-0000-0000-0000-00000000000a';
  bob   uuid := '00000000-0000-0000-0000-00000000000b';
  bob_tag uuid := '10000000-0000-0000-0000-00000000000b';
  alice_tag uuid := '10000000-0000-0000-0000-00000000000a';
  bob_coll uuid := '20000000-0000-0000-0000-00000000000b';
  alice_coll uuid := '20000000-0000-0000-0000-00000000000a';
BEGIN
  INSERT INTO auth.users(id) VALUES (alice), (bob);
  INSERT INTO public.tags(id, user_id, name) VALUES (bob_tag, bob, 'bob'), (alice_tag, alice, 'alice');
  INSERT INTO public.collections(id, user_id, name, position) VALUES (bob_coll, bob, 'bob', 0), (alice_coll, alice, 'alice', 0);
  INSERT INTO public.label_aliases(user_id, raw_key, canonical) VALUES (alice, 'k', 'K');
  INSERT INTO public.music_tokens(user_id, client_id) VALUES (alice, 'cid');

  -- tags
  PERFORM pg_temp.expect('tag insert own root',
    pg_temp.try_as(alice, $q$INSERT INTO public.tags(user_id, name) VALUES ('00000000-0000-0000-0000-00000000000a', 'x')$q$), 'ok:1');
  PERFORM pg_temp.expect('tag insert under own parent',
    pg_temp.try_as(alice, format($q$INSERT INTO public.tags(user_id, name, parent_tag_id) VALUES (%L, 'y', %L)$q$, alice, alice_tag)), 'ok:1');
  PERFORM pg_temp.expect('tag insert under other user parent',
    pg_temp.try_as(alice, format($q$INSERT INTO public.tags(user_id, name, parent_tag_id) VALUES (%L, 'z', %L)$q$, alice, bob_tag)), 'denied');
  PERFORM pg_temp.expect('tag reassign to other user',
    pg_temp.try_as(alice, format($q$UPDATE public.tags SET user_id = %L WHERE id = %L$q$, bob, alice_tag)), 'denied');
  PERFORM pg_temp.expect('tag move under other user parent',
    pg_temp.try_as(alice, format($q$UPDATE public.tags SET parent_tag_id = %L WHERE id = %L$q$, bob_tag, alice_tag)), 'denied');
  PERFORM pg_temp.expect('tag rename own',
    pg_temp.try_as(alice, format($q$UPDATE public.tags SET name = 'renamed' WHERE id = %L$q$, alice_tag)), 'ok:1');

  -- label_aliases
  PERFORM pg_temp.expect('alias reassign to other user',
    pg_temp.try_as(alice, format($q$UPDATE public.label_aliases SET user_id = %L$q$, bob)), 'denied');
  PERFORM pg_temp.expect('alias update own',
    pg_temp.try_as(alice, $q$UPDATE public.label_aliases SET canonical = 'K2'$q$), 'ok:1');

  -- collection_albums
  PERFORM pg_temp.expect('album into own collection',
    pg_temp.try_as(alice, format($q$INSERT INTO public.collection_albums(collection_id, service_id, user_id) VALUES (%L, 'a1', %L)$q$, alice_coll, alice)), 'ok:1');
  PERFORM pg_temp.expect('album into other user collection',
    pg_temp.try_as(alice, format($q$INSERT INTO public.collection_albums(collection_id, service_id, user_id) VALUES (%L, 'a1', %L)$q$, bob_coll, alice)), 'denied');
  PERFORM pg_temp.expect('move album row into other user collection',
    pg_temp.try_as(alice, format($q$UPDATE public.collection_albums SET collection_id = %L$q$, bob_coll)), 'denied');

  -- music_tokens: no direct access at all
  PERFORM pg_temp.expect('music_tokens select',
    pg_temp.try_as(alice, $q$SELECT * FROM public.music_tokens$q$), 'denied');
  PERFORM pg_temp.expect('music_tokens update own',
    pg_temp.try_as(alice, $q$UPDATE public.music_tokens SET client_id = 'x'$q$), 'denied');
  PERFORM pg_temp.expect('music_tokens insert own',
    pg_temp.try_as(alice, $q$INSERT INTO public.music_tokens(user_id, client_id) VALUES ('00000000-0000-0000-0000-00000000000a', 'y')$q$), 'denied');
  -- history_sync / history_gaps (#424)
  PERFORM pg_temp.expect('history_sync insert own',
    pg_temp.try_as(alice, format($q$INSERT INTO public.history_sync(user_id, synced_through) VALUES (%L, now())$q$, alice)), 'ok:1');
  PERFORM pg_temp.expect('history_sync insert for other user',
    pg_temp.try_as(alice, format($q$INSERT INTO public.history_sync(user_id, synced_through) VALUES (%L, now())$q$, bob)), 'denied');
  PERFORM pg_temp.expect('history_sync reassign to other user',
    pg_temp.try_as(alice, format($q$UPDATE public.history_sync SET user_id = %L$q$, bob)), 'denied');
  PERFORM pg_temp.expect('history_gaps insert own',
    pg_temp.try_as(alice, format($q$INSERT INTO public.history_gaps(user_id, started_at, ended_at) VALUES (%L, now(), now())$q$, alice)), 'ok:1');
  PERFORM pg_temp.expect('history_gaps insert for other user',
    pg_temp.try_as(alice, format($q$INSERT INTO public.history_gaps(user_id, started_at, ended_at) VALUES (%L, now(), now())$q$, bob)), 'denied');

  -- user_albums (#397)
  INSERT INTO public.user_albums(user_id, album_key, album) VALUES (bob, 'mb:b', '{}');
  PERFORM pg_temp.expect('user_albums insert own',
    pg_temp.try_as(alice, format($q$INSERT INTO public.user_albums(user_id, album_key, album) VALUES (%L, 'mb:a', '{}')$q$, alice)), 'ok:1');
  PERFORM pg_temp.expect('user_albums insert for other user',
    pg_temp.try_as(alice, format($q$INSERT INTO public.user_albums(user_id, album_key, album) VALUES (%L, 'mb:x', '{}')$q$, bob)), 'denied');
  PERFORM pg_temp.expect('user_albums read other user',
    pg_temp.try_as(alice, format($q$SELECT * FROM public.user_albums WHERE user_id = %L$q$, bob)), 'ok:0');
  PERFORM pg_temp.expect('user_albums delete other user',
    pg_temp.try_as(alice, format($q$DELETE FROM public.user_albums WHERE user_id = %L$q$, bob)), 'ok:0');
  PERFORM pg_temp.expect('user_albums reassign to other user',
    pg_temp.try_as(alice, format($q$UPDATE public.user_albums SET user_id = %L$q$, bob)), 'denied');
  -- library_sync_chunks (#544)
  INSERT INTO public.library_sync_chunks(user_id, sync_id, idx, albums)
    VALUES (bob, '00000000-0000-0000-0000-0000000000b0', 0, '[]');
  PERFORM pg_temp.expect('library_sync_chunks insert own',
    pg_temp.try_as(alice, format($q$INSERT INTO public.library_sync_chunks(user_id, sync_id, idx, albums) VALUES (%L, gen_random_uuid(), 0, '[]')$q$, alice)), 'ok:1');
  PERFORM pg_temp.expect('library_sync_chunks insert for other user',
    pg_temp.try_as(alice, format($q$INSERT INTO public.library_sync_chunks(user_id, sync_id, idx, albums) VALUES (%L, gen_random_uuid(), 0, '[]')$q$, bob)), 'denied');
  PERFORM pg_temp.expect('library_sync_chunks read other user',
    pg_temp.try_as(alice, format($q$SELECT * FROM public.library_sync_chunks WHERE user_id = %L$q$, bob)), 'ok:0');
  PERFORM pg_temp.expect('library_sync_chunks delete other user',
    pg_temp.try_as(alice, format($q$DELETE FROM public.library_sync_chunks WHERE user_id = %L$q$, bob)), 'ok:0');
  PERFORM pg_temp.expect('library_sync_chunks reassign to other user',
    pg_temp.try_as(alice, format($q$UPDATE public.library_sync_chunks SET user_id = %L$q$, bob)), 'denied');
  -- album_listen_counts (#536): counts only the caller's own plays
  INSERT INTO public.play_history(album_id, user_id, played_at) VALUES
    ('a1', alice, now()), ('a1', alice, now() - interval '1 day'), ('b1', bob, now());
  PERFORM pg_temp.expect('album_listen_counts own',
    pg_temp.try_as(alice, format($q$SELECT 1 WHERE public.album_listen_counts(%L) = '{"a1": 2}'::jsonb$q$, alice)), 'ok:1');
  PERFORM pg_temp.expect('album_listen_counts for other user',
    pg_temp.try_as(alice, format($q$SELECT 1 WHERE public.album_listen_counts(%L) = '{}'::jsonb$q$, bob)), 'ok:1');
END $$;
