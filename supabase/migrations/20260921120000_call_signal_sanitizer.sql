-- H7: call signalling identity enforcement.
-- The client controls the whole payload JSON (from / name / avatar), and
-- any user could ring any other user. RLS already pins the `sender`
-- column to auth.uid(); this trigger makes the payload match it, sources
-- the display name / avatar from the sender's profile, and rejects calls
-- between users who do not mutually follow each other (the same rule DMs
-- already enforce).

create or replace function public.sanitize_call_signal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sender_name text;
  sender_avatar text;
begin
  if new.recipient is null or new.sender is null or new.recipient = new.sender then
    raise exception 'invalid call signal';
  end if;

  if not exists (
    select 1 from follows a
    where a.follower_id = new.sender
      and a.following_id = new.recipient
      and exists (
        select 1 from follows b
        where b.follower_id = new.recipient
          and b.following_id = new.sender
      )
  ) then
    raise exception 'calls require a mutual follow';
  end if;

  select display_name, avatar_url into sender_name, sender_avatar
  from profiles where id = new.sender;

  new.payload := jsonb_set(
    jsonb_set(
      jsonb_set(coalesce(new.payload, '{}'::jsonb), '{from}', to_jsonb(new.sender::text)),
      '{name}', to_jsonb(coalesce(sender_name, 'Member'))
    ),
    '{avatar}',
    case when sender_avatar is null then 'null'::jsonb else to_jsonb(sender_avatar) end
  );
  return new;
end;
$$;

drop trigger if exists call_signal_sanitize on public.call_signals;
create trigger call_signal_sanitize
before insert on public.call_signals
for each row execute function public.sanitize_call_signal();
