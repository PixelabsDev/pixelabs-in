REVOKE EXECUTE ON FUNCTION public.admin_get_visitor_sessions(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_visitor_sessions(integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.ensure_auth_tokens_not_null() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_user_banned(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
