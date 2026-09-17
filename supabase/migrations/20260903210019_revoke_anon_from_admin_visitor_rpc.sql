REVOKE EXECUTE ON FUNCTION public.admin_get_visitor_sessions(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_get_visitor_sessions(integer) TO authenticated;
