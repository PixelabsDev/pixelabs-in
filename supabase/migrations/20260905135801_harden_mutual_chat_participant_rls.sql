create or replace function private.is_mutual_follow(_user_a uuid, _user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.follows f1
    where f1.follower_id = _user_a and f1.following_id = _user_b
  )
  and exists (
    select 1 from public.follows f2
    where f2.follower_id = _user_b and f2.following_id = _user_a
  );
$$;

revoke all on function private.is_mutual_follow(uuid, uuid) from public, anon;
grant execute on function private.is_mutual_follow(uuid, uuid) to authenticated;

drop policy if exists "Users can join mutual conversations" on public.conversation_participants;
create policy "Users can join mutual conversations"
on public.conversation_participants
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  or (
    user_id <> (select auth.uid())
    and conversation_id in (
      select c.id from public.conversations c
      where c.id = conversation_participants.conversation_id
        and c.created_by = (select auth.uid())
    )
    and private.is_mutual_follow((select auth.uid()), user_id)
  )
);

drop policy if exists "Mutual followers can send messages" on public.messages;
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
      and not private.is_mutual_follow((select auth.uid()), cp_user)
  )
);
