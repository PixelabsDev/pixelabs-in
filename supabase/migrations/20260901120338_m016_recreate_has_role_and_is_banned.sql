-- Recreate has_role and is_user_banned with IMMUTABLE search_path
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_user_banned(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_sanctions
    WHERE user_id = _user_id
      AND type IN ('temp_ban','perm_ban')
      AND lifted_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  )
$$;

-- Grant EXECUTE to authenticated
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_banned(uuid) TO authenticated;

-- Re-add the "Users see own roles" policy (was dropped during recreation)
DROP POLICY IF EXISTS "Users see own roles" ON public.user_roles;
CREATE POLICY "Users see own roles" ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Re-add "Users see own sanctions"
DROP POLICY IF EXISTS "Users see own sanctions" ON public.user_sanctions;
CREATE POLICY "Users see own sanctions" ON public.user_sanctions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
