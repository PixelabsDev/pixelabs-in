-- Server-side rate limiting log shared by TanStack server functions (M3/M4/M7).
-- No RLS policies: service-role only (fail-closed helpers on the app side).
create table if not exists public.server_rate_log (
  id bigint generated always as identity primary key,
  bucket text not null,
  key text not null,
  created_at timestamptz not null default now()
);

create index if not exists server_rate_log_bucket_key_created
  on public.server_rate_log (bucket, key, created_at desc);

alter table public.server_rate_log enable row level security;

-- Nightly cleanup when pg_cron is available (2-day retention).
do $do$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'server-rate-log-cleanup',
      '17 3 * * *',
      $job$ delete from public.server_rate_log where created_at < now() - interval '2 days' $job$
    );
  end if;
exception when others then null;
end
$do$;
