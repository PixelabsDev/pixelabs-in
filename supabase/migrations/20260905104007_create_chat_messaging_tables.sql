
-- Conversations table
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

-- Who is part of which conversation
create table public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- Messages
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index idx_messages_conversation on public.messages(conversation_id, created_at);
create index idx_participants_user on public.conversation_participants(user_id);

-- Enable RLS
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;

-- Conversations: visible only to participants, or admins
create policy "Participants can view their conversations"
on public.conversations for select
to authenticated
using (
  exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = conversations.id and cp.user_id = auth.uid()
  )
  or has_role(auth.uid(), 'admin'::app_role)
);

create policy "Authenticated users can create conversations"
on public.conversations for insert
to authenticated
with check (true);

create policy "Participants can update their conversation"
on public.conversations for update
to authenticated
using (
  exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = conversations.id and cp.user_id = auth.uid()
  )
);

-- Participants: visible to participants of that conversation, or admins
create policy "Participants can view participant list"
on public.conversation_participants for select
to authenticated
using (
  exists (
    select 1 from public.conversation_participants cp2
    where cp2.conversation_id = conversation_participants.conversation_id and cp2.user_id = auth.uid()
  )
  or has_role(auth.uid(), 'admin'::app_role)
);

create policy "Users can add themselves as participant"
on public.conversation_participants for insert
to authenticated
with check (user_id = auth.uid());

-- Messages: only participants can read/send, or admins can read
create policy "Participants can view messages"
on public.messages for select
to authenticated
using (
  exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
  )
  or has_role(auth.uid(), 'admin'::app_role)
);

create policy "Participants can send messages"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
  )
);

create policy "Recipients can mark messages read"
on public.messages for update
to authenticated
using (
  exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
  )
);
