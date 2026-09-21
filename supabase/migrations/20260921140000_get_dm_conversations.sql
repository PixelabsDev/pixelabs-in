-- M11: conversation list for the Messages screen (one row per partner:
-- last visible message + unread count). Replaces the client-side scan of
-- the last 500 direct_messages rows on every render. security invoker, so
-- the caller's RLS on direct_messages still applies; auth.uid() has no
-- session for anon callers, so they get zero rows.
create or replace function public.get_dm_conversations()
returns table (
  partner_id uuid,
  last_ciphertext text,
  last_iv text,
  last_e2ee boolean,
  last_deleted_at timestamptz,
  last_at timestamptz,
  unread bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select
      case when sender_id = auth.uid() then recipient_id else sender_id end as partner_id,
      id, ciphertext, iv, e2ee, created_at, read_at, sender_id, deleted_for, deleted_at
    from public.direct_messages
    where sender_id = auth.uid() or recipient_id = auth.uid()
  ),
  visible as (
    select * from mine
    where not (auth.uid() = any(coalesce(deleted_for, '{}'::uuid[])))
  ),
  last_msg as (
    select distinct on (partner_id) partner_id, ciphertext, iv, e2ee, deleted_at, created_at
    from visible
    order by partner_id, created_at desc
  ),
  unread_counts as (
    select partner_id, count(*) as unread
    from visible
    where sender_id <> auth.uid() and read_at is null
    group by partner_id
  )
  select last_msg.partner_id, last_msg.ciphertext, last_msg.iv, last_msg.e2ee,
         last_msg.deleted_at, last_msg.created_at,
         coalesce(unread_counts.unread, 0)
  from last_msg
  left join unread_counts on unread_counts.partner_id = last_msg.partner_id
  order by last_msg.created_at desc
  limit 50;
$$;

revoke all on function public.get_dm_conversations() from public, anon;
grant execute on function public.get_dm_conversations() to authenticated;
