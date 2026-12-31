-- Changes made by connected AI apps through the MCP server (#453).
-- NOT APPLIED. Apply only when switching the MCP feature on (steps in
-- docs/specs/2026-12-27-mcp-server-design.md).
--
-- One row per tool call that changed something, written BEFORE the change,
-- with the operations that reverse it (`undo`). Settings → Connected apps and
-- the undo_change tool read it. The server keeps each user's newest 200 rows.
-- Additive (new table only): code on production never reads it.

CREATE TABLE public.mcp_changes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_id text,
    client_name text,
    tool text NOT NULL,
    summary text NOT NULL,
    undo jsonb NOT NULL DEFAULT '[]'::jsonb,
    album_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    undone_at timestamptz
);

CREATE INDEX mcp_changes_user_created_idx ON public.mcp_changes (user_id, created_at DESC);

ALTER TABLE public.mcp_changes ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON public.mcp_changes
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Per-user limits (#450). A change is pruned to the newest 200 per user after
-- each write; one lists at most 500 albums, well under 1 MB.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.mcp_changes
    FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 1000, 1048576);
