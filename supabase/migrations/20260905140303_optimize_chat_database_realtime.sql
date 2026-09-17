-- Chat performance: keep conversation lists fast when ordered by recent activity.
create index if not exists idx_conversations_last_message_at
  on public.conversations (last_message_at desc);

-- Secure the chat Data API surface: chat is authenticated-only.
revoke all on table public.conversations from anon;
revoke all on table public.conversation_participants from anon;
revoke all on table public.messages from anon;

-- Realtime was not enabled for the chat tables. Add them so live chat updates can arrive.
alter publication supabase_realtime add table public.conversations;
alter publication supabase_realtime add table public.conversation_participants;
alter publication supabase_realtime add table public.messages;

-- Keep the conversation preview/list sorted by the latest message automatically.
create or replace function private.touch_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id
    and last_message_at < new.created_at;
  return new;
end;
$$;

revoke execute on function private.touch_conversation_last_message() from public, anon, authenticated;

drop trigger if exists trg_touch_conversation_last_message on public.messages;
create trigger trg_touch_conversation_last_message
after insert on public.messages
for each row
execute function private.touch_conversation_last_message();

-- Refresh planner statistics for the chat tables after the schema changes.
analyze public.conversations;
analyze public.conversation_participants;
analyze public.messages;
analyze public.follows;
