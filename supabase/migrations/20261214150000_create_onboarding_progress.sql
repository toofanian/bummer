-- Onboarding wizard (#239): remember which Spotify-setup step a user is on,
-- so they can leave and come back (also on another device).
-- Additive (new table only), so it is backward-compatible with production.
-- Only the backend (service role) reads and writes it, like music_tokens.

CREATE TABLE public.onboarding_progress (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    step text NOT NULL,
    client_id text,             -- Spotify Client ID (public identifier, never the secret)
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS on with no policies: no access through PostgREST/supabase-js.
ALTER TABLE public.onboarding_progress ENABLE ROW LEVEL SECURITY;
