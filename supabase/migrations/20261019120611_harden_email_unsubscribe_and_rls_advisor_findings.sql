-- Retire the legacy, client-accessible unsubscribe table. The active unsubscribe
-- flow uses email_unsubscribe_tokens through server routes instead.
DROP POLICY IF EXISTS "Anyone can check unsubscribe status" ON public.email_unsubscribes;
DROP POLICY IF EXISTS "Anyone can unsubscribe" ON public.email_unsubscribes;
REVOKE ALL ON TABLE public.email_unsubscribes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_unsubscribes TO service_role;

-- Public bucket objects remain downloadable by their known public URLs. Listing
-- is unnecessary and reveals every object path, so remove the broad list policy.
DROP POLICY IF EXISTS "Anyone can read post images" ON storage.objects;

-- Avoid redundant permissive SELECT policies on tables whose rows are already
-- publicly readable. Keep the owner checks for writes.
DROP POLICY IF EXISTS "Users manage own comment reactions" ON public.comment_reactions;
CREATE POLICY "Users insert own comment reactions" ON public.comment_reactions
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users update own comment reactions" ON public.comment_reactions
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users delete own comment reactions" ON public.comment_reactions
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users manage own post reactions" ON public.post_reactions;
CREATE POLICY "Users insert own post reactions" ON public.post_reactions
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users update own post reactions" ON public.post_reactions
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users delete own post reactions" ON public.post_reactions
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Post authors manage tags" ON public.post_tags;
CREATE POLICY "Post authors insert tags" ON public.post_tags
  FOR INSERT TO authenticated WITH CHECK (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_tags.post_id AND p.author_id = (SELECT auth.uid())
  ));
CREATE POLICY "Post authors update tags" ON public.post_tags
  FOR UPDATE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_tags.post_id AND p.author_id = (SELECT auth.uid())
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_tags.post_id AND p.author_id = (SELECT auth.uid())
  ));
CREATE POLICY "Post authors delete tags" ON public.post_tags
  FOR DELETE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_tags.post_id AND p.author_id = (SELECT auth.uid())
  ));

-- Combine identical role/action cases while preserving owner and administrator
-- access. Keep public reads as separate anon policies where appropriate.
DROP POLICY IF EXISTS "Admins can delete any comment" ON public.comments;
DROP POLICY IF EXISTS "Authors delete own comments" ON public.comments;
CREATE POLICY "Authors and admins delete comments" ON public.comments
  FOR DELETE TO authenticated USING (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can update comments (moderation)" ON public.comments;
DROP POLICY IF EXISTS "Authors update own comments" ON public.comments;
CREATE POLICY "Authors and admins update comments" ON public.comments
  FOR UPDATE TO authenticated USING (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  ) WITH CHECK (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can delete any note" ON public.notes;
DROP POLICY IF EXISTS "Users can delete their own notes" ON public.notes;
CREATE POLICY "Authors and admins delete notes" ON public.notes
  FOR DELETE TO authenticated USING (
    author_id = (SELECT auth.uid()) OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can view all notes" ON public.notes;
DROP POLICY IF EXISTS "Public notes are readable by anyone" ON public.notes;
CREATE POLICY "Public notes readable by anonymous users" ON public.notes
  FOR SELECT TO anon USING (is_private = false);
CREATE POLICY "Authors and admins read notes" ON public.notes
  FOR SELECT TO authenticated USING (
    is_private = false OR author_id = (SELECT auth.uid())
    OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can update any note" ON public.notes;
DROP POLICY IF EXISTS "Users can update their own notes" ON public.notes;
CREATE POLICY "Authors and admins update notes" ON public.notes
  FOR UPDATE TO authenticated USING (
    author_id = (SELECT auth.uid()) OR has_role((SELECT auth.uid()), 'admin'::app_role)
  ) WITH CHECK (
    author_id = (SELECT auth.uid()) OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can delete any post" ON public.posts;
DROP POLICY IF EXISTS "Authors can delete their posts" ON public.posts;
CREATE POLICY "Authors and admins delete posts" ON public.posts
  FOR DELETE TO authenticated USING (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can view all posts" ON public.posts;
DROP POLICY IF EXISTS "Posts visible based on privacy" ON public.posts;
CREATE POLICY "Public posts readable by anonymous users" ON public.posts
  FOR SELECT TO anon USING (published = true AND is_private = false);
CREATE POLICY "Authors and admins read posts" ON public.posts
  FOR SELECT TO authenticated USING (
    (published = true AND is_private = false) OR (SELECT auth.uid()) = author_id
    OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can update any post" ON public.posts;
DROP POLICY IF EXISTS "Authors can update their posts" ON public.posts;
CREATE POLICY "Authors and admins update posts" ON public.posts
  FOR UPDATE TO authenticated USING (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  ) WITH CHECK (
    (SELECT auth.uid()) = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins read all reports" ON public.reports;
DROP POLICY IF EXISTS "Reporters can view their reports" ON public.reports;
CREATE POLICY "Reporters and admins read reports" ON public.reports
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = reporter_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admin can reply to any ticket" ON public.support_ticket_replies;
DROP POLICY IF EXISTS "Author can reply to own ticket" ON public.support_ticket_replies;
CREATE POLICY "Authors and admins can reply to tickets" ON public.support_ticket_replies
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT auth.uid()) = author_id AND (
      (is_admin = true AND has_role((SELECT auth.uid()), 'admin'::app_role)) OR
      (is_admin = false AND EXISTS (
        SELECT 1 FROM public.support_tickets t
        WHERE t.id = support_ticket_replies.ticket_id AND t.author_id = (SELECT auth.uid())
      ))
    )
  );

DROP POLICY IF EXISTS "Replies follow ticket visibility (public)" ON public.support_ticket_replies;
DROP POLICY IF EXISTS "Replies readable by ticket author" ON public.support_ticket_replies;
DROP POLICY IF EXISTS "Admin reads all replies" ON public.support_ticket_replies;
CREATE POLICY "Public ticket replies readable by anyone" ON public.support_ticket_replies
  FOR SELECT TO anon USING (EXISTS (
    SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id
      AND t.is_public = true AND t.category IN ('question'::ticket_category, 'bug'::ticket_category)
  ));
CREATE POLICY "Authors and admins read replies" ON public.support_ticket_replies
  FOR SELECT TO authenticated USING (
    has_role((SELECT auth.uid()), 'admin'::app_role) OR EXISTS (
      SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND (
        t.author_id = (SELECT auth.uid()) OR
        (t.is_public = true AND t.category IN ('question'::ticket_category, 'bug'::ticket_category))
      )
    )
  );

DROP POLICY IF EXISTS "Public tickets readable by anyone" ON public.support_tickets;
DROP POLICY IF EXISTS "Author can read own tickets" ON public.support_tickets;
DROP POLICY IF EXISTS "Admin can read all tickets" ON public.support_tickets;
CREATE POLICY "Public tickets readable by anonymous users" ON public.support_tickets
  FOR SELECT TO anon USING (is_public = true AND category IN ('question'::ticket_category, 'bug'::ticket_category));
CREATE POLICY "Authors and admins read tickets" ON public.support_tickets
  FOR SELECT TO authenticated USING (
    auth.uid() = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role) OR
    (is_public = true AND category IN ('question'::ticket_category, 'bug'::ticket_category))
  );

DROP POLICY IF EXISTS "Admin can update any ticket" ON public.support_tickets;
DROP POLICY IF EXISTS "Author can update own ticket title/body" ON public.support_tickets;
CREATE POLICY "Authors and admins update tickets" ON public.support_tickets
  FOR UPDATE TO authenticated USING (
    auth.uid() = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  ) WITH CHECK (
    auth.uid() = author_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can view all user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users see own roles" ON public.user_roles;
CREATE POLICY "Users and admins read user roles" ON public.user_roles
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins manage sanctions" ON public.user_sanctions;
DROP POLICY IF EXISTS "Users see own sanctions" ON public.user_sanctions;
CREATE POLICY "Users and admins read sanctions" ON public.user_sanctions
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = user_id OR has_role((SELECT auth.uid()), 'admin'::app_role)
  );
CREATE POLICY "Admins insert sanctions" ON public.user_sanctions
  FOR INSERT TO authenticated WITH CHECK (has_role((SELECT auth.uid()), 'admin'::app_role));
CREATE POLICY "Admins update sanctions" ON public.user_sanctions
  FOR UPDATE TO authenticated USING (has_role((SELECT auth.uid()), 'admin'::app_role))
  WITH CHECK (has_role((SELECT auth.uid()), 'admin'::app_role));
CREATE POLICY "Admins delete sanctions" ON public.user_sanctions
  FOR DELETE TO authenticated USING (has_role((SELECT auth.uid()), 'admin'::app_role));
