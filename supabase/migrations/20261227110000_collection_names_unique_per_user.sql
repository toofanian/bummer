-- Tag names (stored in collections) are unique per account, not across all
-- accounts (#451). The baseline schema had UNIQUE (name), so a tag name one
-- account used could not be used by any other.
-- Backward-compatible: the new constraint is looser than the old one, and no
-- account has two tags with the same name (the old constraint ruled it out).
ALTER TABLE public.collections DROP CONSTRAINT IF EXISTS collections_name_key;
ALTER TABLE public.collections
  ADD CONSTRAINT collections_user_id_name_key UNIQUE (user_id, name);
