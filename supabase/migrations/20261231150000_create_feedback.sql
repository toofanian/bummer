-- Messages people send from Settings → Send feedback (#512), so someone who
-- hit a problem can say so without a GitHub account. The health dashboard
-- reads them by user_id next to that person's recent errors.
-- Additive (new table only): code on production never reads it.

CREATE TABLE public.feedback (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 4000),
    -- Where it was sent from: the screen, the app build and phone/desktop.
    page text CHECK (char_length(page) <= 100),
    app_build text CHECK (char_length(app_build) <= 100),
    device text CHECK (char_length(device) <= 20),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX feedback_created_idx ON public.feedback (created_at DESC);
CREATE INDEX feedback_user_idx ON public.feedback (user_id, created_at DESC);

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_isolation ON public.feedback
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Per-user limits (#450): every user table has this trigger.
CREATE TRIGGER enforce_user_limits BEFORE INSERT OR UPDATE ON public.feedback
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_limits('user_id', 1000, 8192);
