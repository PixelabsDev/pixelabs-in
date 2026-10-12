-- Keep the public read rule for visitors, and avoid overlapping SELECT rules
-- for signed-in users.
ALTER POLICY "Comments readable by all"
ON public.comments
TO anon;

ALTER POLICY "Authors and admins can read hidden comments"
ON public.comments
USING (
  is_hidden = false
  OR author_id = (SELECT auth.uid())
  OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);
