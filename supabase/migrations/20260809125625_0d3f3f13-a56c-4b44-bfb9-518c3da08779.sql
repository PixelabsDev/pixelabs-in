DROP POLICY "Admins can read visitor locations" ON public.visitor_locations;
DROP FUNCTION public.is_admin(uuid);

CREATE POLICY "Admins can read visitor locations"
ON public.visitor_locations FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_roles ur
  WHERE ur.user_id = auth.uid() AND ur.role = 'admin'::public.app_role
));