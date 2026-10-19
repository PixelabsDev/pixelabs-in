-- Keep SECURITY DEFINER implementations in the non-exposed private schema.
-- Public RPCs become SECURITY INVOKER wrappers and answer only for auth.uid().

CREATE OR REPLACE FUNCTION private.get_current_uid()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.id
  FROM auth.users AS u
  WHERE u.id = auth.uid()
    AND (u.banned_until IS NULL OR u.banned_until < now())
$$;

REVOKE ALL ON FUNCTION private.get_current_uid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_current_uid() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = _user_id
        AND ur.role = _role
    )
$$;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_user_banned(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_sanctions AS s
      WHERE s.user_id = _user_id
        AND s.type IN ('temp_ban', 'perm_ban')
        AND s.lifted_at IS NULL
        AND (s.expires_at IS NULL OR s.expires_at > now())
    )
$$;

REVOKE ALL ON FUNCTION private.is_user_banned(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_user_banned(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_mutual_follow(_user_a uuid, _user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_a = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.follows AS f1
      WHERE f1.follower_id = _user_a AND f1.following_id = _user_b
    )
    AND EXISTS (
      SELECT 1 FROM public.follows AS f2
      WHERE f2.follower_id = _user_b AND f2.following_id = _user_a
    )
$$;

REVOKE ALL ON FUNCTION private.is_mutual_follow(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_mutual_follow(uuid, uuid) TO authenticated, service_role;

-- The participant-join trigger must compare pairs that can include a user
-- other than the caller. Keep this broader helper callable only by its owner.
CREATE OR REPLACE FUNCTION private.check_mutual_follow_any(_user_a uuid, _user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.follows AS f1
    WHERE f1.follower_id = _user_a AND f1.following_id = _user_b
  )
  AND EXISTS (
    SELECT 1 FROM public.follows AS f2
    WHERE f2.follower_id = _user_b AND f2.following_id = _user_a
  )
$$;

REVOKE ALL ON FUNCTION private.check_mutual_follow_any(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_current_uid()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.get_current_uid()
$$;

REVOKE ALL ON FUNCTION public.get_current_uid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_uid() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.has_role(_user_id, _role)
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_user_banned(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.is_user_banned(_user_id)
$$;

REVOKE ALL ON FUNCTION public.is_user_banned(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_banned(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_mutual_follow(user_a uuid, user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.is_mutual_follow(user_a, user_b)
$$;

REVOKE ALL ON FUNCTION public.is_mutual_follow(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_mutual_follow(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_mutual_follow_on_join()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.conversation_participants AS cp
    WHERE cp.conversation_id = NEW.conversation_id
      AND cp.user_id <> NEW.user_id
      AND NOT private.check_mutual_follow_any(NEW.user_id, cp.user_id)
  ) THEN
    RAISE EXCEPTION 'Both users must follow each other to start a chat';
  END IF;
  RETURN NEW;
END;
$$;
