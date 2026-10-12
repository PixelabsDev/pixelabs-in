-- Public comment reads must not invoke the authenticated-only has_role RPC.
ALTER POLICY "Comments readable by all"
ON public.comments
USING (is_hidden = false);

-- Authors and admins may also read comments hidden by moderation.
CREATE POLICY "Authors and admins can read hidden comments"
ON public.comments
FOR SELECT
TO authenticated
USING (
  author_id = (SELECT auth.uid())
  OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);
