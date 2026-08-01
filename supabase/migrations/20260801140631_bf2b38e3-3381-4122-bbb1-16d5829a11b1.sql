CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$$;
REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;

-- Repoint policies to the private helper
DROP POLICY "Admin can read all tickets" ON public.support_tickets;
CREATE POLICY "Admin can read all tickets" ON public.support_tickets FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admin can update any ticket" ON public.support_tickets;
CREATE POLICY "Admin can update any ticket" ON public.support_tickets FOR UPDATE USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admin reads all replies" ON public.support_ticket_replies;
CREATE POLICY "Admin reads all replies" ON public.support_ticket_replies FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admin can reply to any ticket" ON public.support_ticket_replies;
CREATE POLICY "Admin can reply to any ticket" ON public.support_ticket_replies FOR INSERT WITH CHECK ((auth.uid() = author_id) AND (is_admin = true) AND private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins manage sanctions" ON public.user_sanctions;
CREATE POLICY "Admins manage sanctions" ON public.user_sanctions FOR ALL USING (private.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins read moderation log" ON public.moderation_log;
CREATE POLICY "Admins read moderation log" ON public.moderation_log FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins can delete any post" ON public.posts;
CREATE POLICY "Admins can delete any post" ON public.posts FOR DELETE USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins can delete any comment" ON public.comments;
CREATE POLICY "Admins can delete any comment" ON public.comments FOR DELETE USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins read all reports" ON public.reports;
CREATE POLICY "Admins read all reports" ON public.reports FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins update reports" ON public.reports;
CREATE POLICY "Admins update reports" ON public.reports FOR UPDATE USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins can delete any note" ON public.notes;
CREATE POLICY "Admins can delete any note" ON public.notes FOR DELETE USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins can view all subscriptions" ON public.subscriptions;
CREATE POLICY "Admins can view all subscriptions" ON public.subscriptions FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));
DROP POLICY "Admins can view subscription events" ON public.subscription_events;
CREATE POLICY "Admins can view subscription events" ON public.subscription_events FOR SELECT USING (private.has_role(auth.uid(), 'admin'::app_role));

DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role);

-- Storage: images are served via signed URLs; restrict direct object reads to owners
DROP POLICY IF EXISTS "Anyone can read post images" ON storage.objects;
CREATE POLICY "Owners can read their post images"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'post-images' AND (storage.foldername(name))[1] = (auth.uid())::text);