CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'admin'::public.app_role
  )
$$;

REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated, service_role;

CREATE TABLE public.visitor_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ip text,
  country text,
  region text,
  city text,
  timezone text,
  latitude double precision,
  longitude double precision,
  accuracy_m double precision,
  precise boolean NOT NULL DEFAULT false,
  consent boolean NOT NULL DEFAULT false,
  user_agent text,
  path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX visitor_locations_created_at_idx ON public.visitor_locations (created_at DESC);
CREATE INDEX visitor_locations_user_id_idx ON public.visitor_locations (user_id);

GRANT SELECT ON public.visitor_locations TO authenticated;
GRANT ALL ON public.visitor_locations TO service_role;

ALTER TABLE public.visitor_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read visitor locations"
ON public.visitor_locations FOR SELECT TO authenticated
USING (public.is_admin(auth.uid()));