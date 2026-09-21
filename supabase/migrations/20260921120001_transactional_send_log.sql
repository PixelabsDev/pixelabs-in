-- H4: per-user hourly budget for the transactional email send route.
-- Service-role only: RLS is enabled with no policies, so nothing but the
-- service role (used by /lovable/email/transactional/send) can read or
-- write this log.

create table if not exists public.transactional_send_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  template text not null,
  recipient text not null,
  created_at timestamptz not null default now()
);

create index if not exists transactional_send_log_user_time_idx
  on public.transactional_send_log (user_id, created_at desc);

alter table public.transactional_send_log enable row level security;
