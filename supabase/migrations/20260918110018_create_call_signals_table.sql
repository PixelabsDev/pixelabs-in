create table if not exists public.call_signals (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  recipient uuid not null references auth.users(id) on delete cascade,
  sender uuid not null references auth.users(id) on delete cascade,
  call_id text not null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb
);

create index if not exists call_signals_recipient_id_idx on public.call_signals (recipient, id);
create index if not exists call_signals_created_at_idx on public.call_signals (created_at);

alter table public.call_signals enable row level security;

create policy "call signals select own inbox"
  on public.call_signals for select
  to authenticated
  using (recipient = auth.uid());

create policy "call signals insert as sender"
  on public.call_signals for insert
  to authenticated
  with check (sender = auth.uid());

create policy "call signals delete own rows"
  on public.call_signals for delete
  to authenticated
  using (sender = auth.uid() or recipient = auth.uid());
