-- Lock down user_roles: revoke write privileges from anon/authenticated; only service_role can write
REVOKE INSERT, UPDATE, DELETE ON public.user_roles FROM anon, authenticated, PUBLIC;

-- Add explicit restrictive deny policies so even if grants change, writes from non-service roles are denied
DROP POLICY IF EXISTS "Deny non-service writes on user_roles" ON public.user_roles;
CREATE POLICY "Deny non-service writes on user_roles"
  ON public.user_roles
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Lock down auth_request_log: only service_role can read/write
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.auth_request_log FROM anon, authenticated, PUBLIC;

DROP POLICY IF EXISTS "Deny non-service access on auth_request_log" ON public.auth_request_log;
CREATE POLICY "Deny non-service access on auth_request_log"
  ON public.auth_request_log
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
