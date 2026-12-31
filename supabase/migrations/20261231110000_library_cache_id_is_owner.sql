-- A library row's id must be its owner's user id (#518).
--
-- The backend keys library_cache by id = the user's id, but nothing tied id
-- to user_id: anyone could insert a row under someone else's id (with their
-- own user_id) before that person's first sync, and RLS would then refuse
-- the real owner's writes.
--
-- NOT VALID: checked on every new or changed row, not on rows already there
-- (an early single-user row used id 'albums'). Backward-compatible with
-- production code, which always writes id = user_id.
ALTER TABLE public.library_cache
  ADD CONSTRAINT library_cache_id_is_owner CHECK (id = user_id::text) NOT VALID;
