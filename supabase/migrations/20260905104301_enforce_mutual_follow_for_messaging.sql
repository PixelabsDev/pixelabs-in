
-- Helper: check if two users mutually follow each other
create or replace function public.is_mutual_follow(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.follows f1
    where f1.follower_id = user_a and f1.following_id = user_b
  )
  and exists (
    select 1 from public.follows f2
    where f2.follower_id = user_b and f2.following_id = user_a
  )
$$;

-- Trigger: when adding a participant to a conversation, they must mutually
-- follow every other existing participant in that conversation
create or replace function public.check_mutual_follow_on_join()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = new.conversation_id
      and cp.user_id <> new.user_id
      and not public.is_mutual_follow(new.user_id, cp.user_id)
  ) then
    raise exception 'Both users must follow each other to start a chat';
  end if;
  return new;
end;
$$;

create trigger trg_check_mutual_follow_on_join
before insert on public.conversation_participants
for each row execute function public.check_mutual_follow_on_join();

-- Also enforce at message-send time: if a user later unfollows, they can no
-- longer send messages in that conversation
drop policy if exists "Participants can send messages" on public.messages;
create policy "Mutual followers can send messages"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
  )
  and not exists (
    select 1 from public.conversation_participants cp2
    where cp2.conversation_id = messages.conversation_id
      and cp2.user_id <> auth.uid()
      and not public.is_mutual_follow(auth.uid(), cp2.user_id)
  )
);
