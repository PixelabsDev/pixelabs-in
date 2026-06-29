
-- 1. Roles
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "Users see own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- 2. Support tickets
DO $$ BEGIN
  CREATE TYPE public.ticket_category AS ENUM ('question','bug','pulse','data_deletion','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ticket_status AS ENUM ('open','awaiting_user','resolved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category public.ticket_category NOT NULL DEFAULT 'question',
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  status public.ticket_status NOT NULL DEFAULT 'open',
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.support_tickets TO anon;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO authenticated;
GRANT ALL ON public.support_tickets TO service_role;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public tickets readable by anyone" ON public.support_tickets
  FOR SELECT TO anon, authenticated
  USING (is_public = true AND category IN ('question','bug'));
CREATE POLICY "Author can read own tickets" ON public.support_tickets
  FOR SELECT TO authenticated USING (auth.uid() = author_id);
CREATE POLICY "Admin can read all tickets" ON public.support_tickets
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Author can create tickets" ON public.support_tickets
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);
CREATE POLICY "Author can update own ticket title/body" ON public.support_tickets
  FOR UPDATE TO authenticated USING (auth.uid() = author_id) WITH CHECK (auth.uid() = author_id);
CREATE POLICY "Admin can update any ticket" ON public.support_tickets
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.support_ticket_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.support_ticket_replies TO anon;
GRANT SELECT, INSERT ON public.support_ticket_replies TO authenticated;
GRANT ALL ON public.support_ticket_replies TO service_role;
ALTER TABLE public.support_ticket_replies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Replies follow ticket visibility (public)" ON public.support_ticket_replies
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.support_tickets t
            WHERE t.id = ticket_id AND t.is_public = true AND t.category IN ('question','bug'))
  );
CREATE POLICY "Replies readable by ticket author" ON public.support_ticket_replies
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.author_id = auth.uid())
  );
CREATE POLICY "Admin reads all replies" ON public.support_ticket_replies
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Author can reply to own ticket" ON public.support_ticket_replies
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = author_id AND is_admin = false AND
    EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.author_id = auth.uid())
  );
CREATE POLICY "Admin can reply to any ticket" ON public.support_ticket_replies
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = author_id AND is_admin = true AND public.has_role(auth.uid(),'admin')
  );

-- 3. Sanctions & moderation log
DO $$ BEGIN
  CREATE TYPE public.sanction_type AS ENUM ('temp_ban','perm_ban','age_restrict','warning');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_sanctions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type public.sanction_type NOT NULL,
  reason text,
  expires_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  lifted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_sanctions TO authenticated;
GRANT ALL ON public.user_sanctions TO service_role;
ALTER TABLE public.user_sanctions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see own sanctions" ON public.user_sanctions
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage sanctions" ON public.user_sanctions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.is_user_banned(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_sanctions
    WHERE user_id = _user_id
      AND type IN ('temp_ban','perm_ban')
      AND lifted_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  )
$$;

CREATE TABLE IF NOT EXISTS public.moderation_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.moderation_log TO authenticated;
GRANT ALL ON public.moderation_log TO service_role;
ALTER TABLE public.moderation_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read moderation log" ON public.moderation_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- 4. Profile age_restricted
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS age_restricted boolean NOT NULL DEFAULT false;

-- 5. Block banned users from writing posts/comments/reactions
CREATE POLICY "Banned users cannot insert posts" ON public.posts
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Banned users cannot update posts" ON public.posts
  AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Banned users cannot insert comments" ON public.comments
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Banned users cannot react on posts" ON public.post_reactions
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Banned users cannot react on comments" ON public.comment_reactions
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_user_banned(auth.uid()));

-- 6. Admin moderation reach: allow admins to delete any post/comment + read all reports
CREATE POLICY "Admins can delete any post" ON public.posts
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins can delete any comment" ON public.comments
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins read all reports" ON public.reports
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins update reports" ON public.reports
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- 7. Updated_at trigger for tickets
DROP TRIGGER IF EXISTS support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- 8. Seed first admin
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::public.app_role FROM auth.users WHERE lower(email) = 'akhileshsingh65804@gmail.com'
ON CONFLICT (user_id, role) DO NOTHING;
