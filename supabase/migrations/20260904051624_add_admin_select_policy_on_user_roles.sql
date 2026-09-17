create policy "Admins can view all user roles"
on public.user_roles
for select
to authenticated
using (has_role(auth.uid(), 'admin'::app_role));
