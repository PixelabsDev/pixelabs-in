-- Admin-only visitor/session read API backed by Supabase Auth session data.
CREATE OR REPLACE FUNCTION public.admin_get_visitor_sessions(p_limit integer DEFAULT 100)
RETURNS TABLE (
  user_id uuid,
  display_name text,
  username text,
  email text,
  ip inet,
  user_agent text,
  session_created_at timestamptz,
  session_updated_at timestamptz,
  last_refreshed_at timestamp,
  is_anonymous boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    s.user_id,
    COALESCE(p.display_name, p.username, u.email, 'Unknown visitor') AS display_name,
    p.username,
    u.email,
    s.ip,
    s.user_agent,
    s.created_at,
    s.updated_at,
    s.refreshed_at,
    COALESCE(u.is_anonymous, false)
  FROM auth.sessions AS s
  LEFT JOIN auth.users AS u ON u.id = s.user_id
  LEFT JOIN public.profiles AS p ON p.id = s.user_id
  WHERE u.deleted_at IS NULL
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 500));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_visitor_sessions(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_visitor_sessions(integer) TO authenticated;

-- These helper functions are only needed internally by RLS/policies and must not be callable as public RPCs.
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_user_banned(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ensure_auth_tokens_not_null() FROM anon, authenticated;
