-- M10: feed counts. The feed used to fetch every like, repost, reply, and
-- comment row for the visible page and count them in the browser. Two
-- security-invoker RPCs now do the counting in the database under the
-- caller's own RLS, returning one row per id. Granted to anon as well
-- because the signed-out feed shows the same public counts.

create or replace function public.get_note_counts(p_ids uuid[])
returns table (note_id uuid, like_count bigint, reply_count bigint, repost_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select n.id,
         (select count(*) from public.note_likes l where l.note_id = n.id),
         (select count(*) from public.notes r where r.parent_id = n.id),
         (select count(*) from public.reposts rp where rp.note_id = n.id)
  from unnest(p_ids) as n(id)
$$;

create or replace function public.get_post_comment_counts(p_ids uuid[])
returns table (post_id uuid, comment_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id,
         (select count(*) from public.comments c where c.post_id = p.id)
  from unnest(p_ids) as p(id)
$$;

revoke all on function public.get_note_counts(uuid[]) from public;
grant execute on function public.get_note_counts(uuid[]) to anon, authenticated;
revoke all on function public.get_post_comment_counts(uuid[]) from public;
grant execute on function public.get_post_comment_counts(uuid[]) to anon, authenticated;
