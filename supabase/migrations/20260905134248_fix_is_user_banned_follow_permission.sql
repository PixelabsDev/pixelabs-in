create or replace function public.is_user_banned(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_sanctions
    where user_id = _user_id
      and type in ('temp_ban','perm_ban')
      and lifted_at is null
      and (expires_at is null or expires_at > now())
  )
$$;

revoke execute on function public.is_user_banned(uuid) from public, anon;
grant execute on function public.is_user_banned(uuid) to authenticated;
