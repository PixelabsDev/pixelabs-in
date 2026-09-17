alter table public.conversations
  add column if not exists created_by uuid default auth.uid();

create index if not exists idx_conversations_created_by
  on public.conversations(created_by);

drop policy if exists "Participants can view their conversations" on public.conversations;

create policy "Participants can view their conversations"
on public.conversations
for select
to authenticated
using (
  created_by = (select auth.uid())
  or id in (select private.user_conversation_ids())
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
);
