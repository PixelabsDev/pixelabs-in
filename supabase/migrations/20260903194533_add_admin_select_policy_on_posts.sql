create policy "Admins can view all posts"
on public.posts
for select
to authenticated
using (has_role(auth.uid(), 'admin'::app_role));
