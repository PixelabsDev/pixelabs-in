CREATE TABLE public.auth_otp_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  short_token TEXT NOT NULL CHECK (short_token ~ '^[0-9]{6}$'),
  full_token TEXT NOT NULL,
  action_type TEXT NOT NULL DEFAULT 'magiclink',
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT ALL ON public.auth_otp_aliases TO service_role;

ALTER TABLE public.auth_otp_aliases ENABLE ROW LEVEL SECURITY;

CREATE INDEX auth_otp_aliases_lookup_idx
  ON public.auth_otp_aliases (email, created_at DESC)
  WHERE used_at IS NULL;

CREATE INDEX auth_otp_aliases_expires_at_idx
  ON public.auth_otp_aliases (expires_at);
