-- Replace coarse deny with fine-grained per-action deny policies
DROP POLICY IF EXISTS "Deny non-service writes on user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "Deny non-service inserts on user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "Deny non-service updates on user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "Deny non-service deletes on user_roles" ON public.user_roles;

CREATE POLICY "Deny non-service inserts on user_roles"
  ON public.user_roles
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

CREATE POLICY "Deny non-service updates on user_roles"
  ON public.user_roles
  AS RESTRICTIVE
  FOR UPDATE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY "Deny non-service deletes on user_roles"
  ON public.user_roles
  AS RESTRICTIVE
  FOR DELETE
  TO anon, authenticated
  USING (false);

-- Grant EXECUTE on read-only helper functions to authenticated
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_banned(uuid) TO authenticated;
