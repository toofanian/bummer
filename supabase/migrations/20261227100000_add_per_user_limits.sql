-- Per-user limits on stored data (#450).
--
-- Each table gets a trigger that refuses a row over a size cap, and an insert
-- once its owner already has the maximum number of rows. The caps are far
-- above real use (Dec 2026: the largest library is about 2,300 albums, 0.7 MB
-- of cache; the most plays any account has is under 300) and match the
-- backend's own ceilings where it has them (MAX_LIBRARY_ALBUMS = 20,000).
--
-- Additive: no column or table changes, and nothing production writes comes
-- near a cap. Over a cap the write fails with SQLSTATE 54000
-- (program_limit_exceeded).
--
-- enforce_user_limits(owner_column, max_rows, max_row_bytes[, max_total_bytes]):
--   owner_column  uuid column naming whose row it is ('-' = one row per
--                 owner, enforced by the primary key, so no count)
--   max_rows      most rows one owner may have (checked on INSERT)
--   max_row_bytes largest row, measured as its text form (INSERT and UPDATE)
--   max_total_bytes  optional: most stored bytes one owner may have in the
--                 table (checked on INSERT; only on tables with few rows each)

CREATE OR REPLACE FUNCTION public.enforce_user_limits() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  owner_col text := TG_ARGV[0];
  max_rows bigint := TG_ARGV[1]::bigint;
  max_bytes bigint := TG_ARGV[2]::bigint;
  max_total bigint := CASE WHEN TG_NARGS > 3 THEN TG_ARGV[3]::bigint END;
  owner uuid;
  over boolean;
  total bigint;
BEGIN
  IF octet_length(NEW::text) > max_bytes THEN
    RAISE EXCEPTION 'row too large for %', TG_TABLE_NAME
      USING ERRCODE = 'program_limit_exceeded';
  END IF;
  IF TG_OP = 'INSERT' AND owner_col <> '-' THEN
    owner := (to_jsonb(NEW) ->> owner_col)::uuid;
    IF owner IS NOT NULL THEN
      -- Stops after max_rows index entries instead of counting them all.
      EXECUTE format(
        'SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1 OFFSET %s)',
        TG_TABLE_SCHEMA, TG_TABLE_NAME, owner_col, max_rows - 1
      ) INTO over USING owner;
      IF over THEN
        RAISE EXCEPTION 'too many rows in % for one account', TG_TABLE_NAME
          USING ERRCODE = 'program_limit_exceeded';
      END IF;
      IF max_total IS NOT NULL THEN
        EXECUTE format(
          'SELECT coalesce(sum(pg_column_size(t.*)), 0) FROM %I.%I t WHERE %I = $1',
          TG_TABLE_SCHEMA, TG_TABLE_NAME, owner_col
        ) INTO total USING owner;
        IF total + pg_column_size(NEW) > max_total THEN
          RAISE EXCEPTION 'too much data in % for one account', TG_TABLE_NAME
            USING ERRCODE = 'program_limit_exceeded';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Counting needs an index that starts with the owner column.
CREATE INDEX IF NOT EXISTS idx_play_history_user ON public.play_history (user_id);
CREATE INDEX IF NOT EXISTS idx_album_metadata_user ON public.album_metadata (user_id);
CREATE INDEX IF NOT EXISTS idx_collection_albums_user ON public.collection_albums (user_id);
CREATE INDEX IF NOT EXISTS idx_library_snapshots_user ON public.library_snapshots (user_id);

-- Many small rows.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.play_history
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 200000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.history_gaps
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 50000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.album_metadata
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 50000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.deduped_albums
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 50000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.collection_albums
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 100000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.collection_tags
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('collection_id', 5000, 2048);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.label_aliases
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 20000, 4096);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 5000, 16384);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.tags
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 5000, 16384);

-- Fewer, larger rows: a change lists album ids, a snapshot a whole library.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.library_changes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 10000, 2097152, 67108864);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.library_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 1000, 2097152, 67108864);

-- One row per account.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.library_cache
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('-', 1, 33554432);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('-', 1, 8192);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.onboarding_progress
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('-', 1, 8192);
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.history_sync
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('-', 1, 8192);

-- Albums saved from the catalogue (#397), when that table exists already.
DO $$
BEGIN
  IF to_regclass('public.user_albums') IS NOT NULL THEN
    CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.user_albums
      FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 50000, 16384);
  END IF;
END $$;
