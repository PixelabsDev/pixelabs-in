-- Keep security-definer functions on a fixed, trusted search path.
ALTER FUNCTION public.notify_on_like() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_reply() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_repost() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_follow() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_comment() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.send_push_on_notification() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_post_reaction() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.notify_on_post_reaction_update() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.get_recommended_posts(uuid, integer) SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.search_posts_semantic(public.vector, integer, double precision) SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.comments_moderation_request() SET search_path = pg_catalog, public, auth, extensions, net;
ALTER FUNCTION public.comments_moderation_sweep() SET search_path = pg_catalog, public, auth, extensions, net;

-- Trigger functions are invoked by their triggers; they do not need API EXECUTE
-- grants. Removing the default PUBLIC grants prevents direct RPC access.
REVOKE ALL ON FUNCTION public.capture_moderation_override() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.comments_moderation_request() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_comment() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_follow() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_like() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_post_reaction() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_post_reaction_update() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_reply() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_on_repost() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reports_to_moderation_feedback() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sanitize_call_signal() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.send_push_on_notification() FROM PUBLIC, anon, authenticated, service_role;

-- Only trusted server code should run the batch moderation sweep.
REVOKE ALL ON FUNCTION public.comments_moderation_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.comments_moderation_sweep() TO service_role;

-- Role checks are used by authenticated RLS policies, never by anonymous users.
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- The app calls this helper after authentication; do not expose follow-graph
-- membership checks to anonymous callers.
REVOKE EXECUTE ON FUNCTION public.is_mutual_follow(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_mutual_follow(uuid, uuid) TO authenticated, service_role;

-- A caller may request only their own personalized feed. The parameter remains
-- for API compatibility, but cannot be used to inspect another user's reactions.
CREATE OR REPLACE FUNCTION public.get_feed_for_user(
  p_user_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 30
)
RETURNS TABLE(
  id uuid,
  slug text,
  title text,
  excerpt text,
  cover_image_url text,
  cover_image_ai boolean,
  author_id uuid,
  category_name text,
  category_slug text,
  published_at timestamptz,
  created_at timestamptz,
  my_reaction smallint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions, net
AS $$
  WITH me AS (SELECT auth.uid() AS uid)
  SELECT p.id, p.slug, p.title, p.excerpt, p.cover_image_url, p.cover_image_ai,
         p.author_id, c.name AS category_name, c.slug AS category_slug,
         p.published_at, p.created_at, r.value AS my_reaction
  FROM public.posts p
  LEFT JOIN public.categories c ON c.id = p.category_id
  LEFT JOIN public.post_reactions r
    ON r.post_id = p.id AND r.user_id = (SELECT uid FROM me)
  WHERE (p_user_id IS NULL OR p_user_id = (SELECT uid FROM me))
    AND p.published = true
    AND p.is_private = false
  ORDER BY
    CASE WHEN COALESCE(r.value, 0) > 0 THEN 0
         WHEN COALESCE(r.value, 0) = 0 THEN 1
         ELSE 2 END,
    COALESCE(p.published_at, p.created_at) DESC
  LIMIT LEAST(COALESCE(NULLIF(p_limit, 0), 30), 100);
$$;

REVOKE ALL ON FUNCTION public.get_feed_for_user(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_feed_for_user(uuid, integer) TO authenticated, service_role;
