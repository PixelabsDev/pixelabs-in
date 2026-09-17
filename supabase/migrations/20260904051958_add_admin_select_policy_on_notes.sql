create policy "Admins can view all notes"
on public.notes
for select
to authenticated
using (has_role(auth.uid(), 'admin'::app_role));
