-- 1. Make has_role SECURITY DEFINER so admin-gated RLS policies work for legitimate admins
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- 2. Add expiry to unsubscribe tokens (default 60 days from issue)
ALTER TABLE public.email_unsubscribe_tokens
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '60 days');

CREATE INDEX IF NOT EXISTS idx_unsubscribe_tokens_expires_at
  ON public.email_unsubscribe_tokens (expires_at);