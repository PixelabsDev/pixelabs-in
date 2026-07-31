CREATE OR REPLACE FUNCTION public.is_mutual_follow(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.follows WHERE follower_id = _a AND following_id = _b)
     AND EXISTS (SELECT 1 FROM public.follows WHERE follower_id = _b AND following_id = _a)
$$;