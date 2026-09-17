create schema if not exists private;

create or replace function private.user_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cp.conversation_id
  from public.conversation_participants cp
  where cp.user_id = (select auth.uid())
$$;

create or replace function private.conversation_participant_ids(_conversation_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cp.user_id
  from public.conversation_participants cp
  where cp.conversation_id = _conversation_id
$$;

revoke execute on function private.user_conversation_ids() from public, anon, authenticated;
revoke execute on function private.conversation_participant_ids(uuid) from public, anon, authenticated;

-- The helper functions are used only from RLS policies; they do not need Data API execution privileges.

alter table public.conversation_participants enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
drop policy if exists "Participants can view participant list" on public.conversation_participants;
drop policy if exists "Users can add themselves as participant" on public.conversation_participants;
drop policy if exists "Authenticated users can create conversations" on public.conversations;
drop policy if exists "Participants can update their conversation" on public.conversations;
drop policy if exists "Participants can view their conversations" on public.conversations;
drop policy if exists "Mutual followers can send messages" on public.messages;
drop policy if exists "Participants can view messages" on public.messages;
drop policy if exists "Recipients can mark messages read" on public.messages;

create policy "Participants can view participant list"
on public.conversation_participants
for select
to authenticated
using (
  conversation_id in (select private.user_conversation_ids())
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
);

create policy "Users can add themselves as participant"
on public.conversation_participants
for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "Authenticated users can create conversations"
on public.conversations
for insert
to authenticated
with check (true);

create policy "Participants can update their conversation"
on public.conversations
for update
to authenticated
using (
  id in (select private.user_conversation_ids())
);

create policy "Participants can view their conversations"
on public.conversations
for select
to authenticated
using (
  id in (select private.user_conversation_ids())
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
);

create policy "Mutual followers can send messages"
on public.messages
for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and conversation_id in (select private.user_conversation_ids())
  and not exists (
    select 1
    from private.conversation_participant_ids(messages.conversation_id) cp_user
    where cp_user <> (select auth.uid())
      and not public.is_mutual_follow((select auth.uid()), cp_user)
  )
);

create policy "Participants can view messages"
on public.messages
for select
to authenticated
using (
  conversation_id in (select private.user_conversation_ids())
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
);

create policy "Recipients can mark messages read"
on public.messages
for update
to authenticated
using (
  conversation_id in (select private.user_conversation_ids())
);

-- These are internal helpers/triggers, not client-callable RPCs.
revoke execute on function public.check_mutual_follow_on_join() from public, anon, authenticated;
revoke execute on function public.is_mutual_follow(uuid, uuid) from public, anon, authenticated;

-- Keep the existing trigger: a second participant can join only when mutual follow exists.
