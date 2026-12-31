-- One row per album play and per listening gap (#516).
--
-- Two devices (or tabs) syncing recently played at the same moment each saw
-- a play as new and inserted it, so a play could be counted several times;
-- a gap was recorded once per racing sync. A sync derives played_at (and a
-- gap's span) from Spotify's list, so racing syncs write identical rows:
-- unique keys let the database keep one, and the backend inserts with
-- ON CONFLICT DO NOTHING.
--
-- First removes exact duplicates the race already made (same user, album and
-- played_at to the microsecond; same user and gap span), keeping one each.
--
-- Backward-compatible with production code: it only inserts, and an insert
-- that hits a key there fails that one sync request (a background call, the
-- next sync logs whatever else was new) instead of double-counting.

DELETE FROM public.play_history p
USING public.play_history q
WHERE p.user_id = q.user_id
  AND p.album_id = q.album_id
  AND p.played_at = q.played_at
  AND p.id > q.id;

CREATE UNIQUE INDEX IF NOT EXISTS play_history_user_album_played_key
  ON public.play_history (user_id, album_id, played_at);

DELETE FROM public.history_gaps g
USING public.history_gaps h
WHERE g.user_id = h.user_id
  AND g.started_at = h.started_at
  AND g.ended_at = h.ended_at
  AND g.id > h.id;

CREATE UNIQUE INDEX IF NOT EXISTS history_gaps_user_span_key
  ON public.history_gaps (user_id, started_at, ended_at);
