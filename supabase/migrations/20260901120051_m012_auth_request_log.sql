CREATE TABLE public.auth_request_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_request_log_email_action_created_idx
  ON public.auth_request_log (email, action, created_at DESC);

GRANT ALL ON public.auth_request_log TO service_role;

ALTER TABLE public.auth_request_log ENABLE ROW LEVEL SECURITY;

-- No policies = no anon/authenticated access. Only service_role via server fn.
