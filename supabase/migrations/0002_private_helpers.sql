-- Moves the helper functions used by privacy rules into a private schema, so they can't be called
-- directly through the public API. The privacy rules keep working: they refer to the functions themselves,
-- not to their names. Trigger functions are made uncallable, and signed-out visitors can call nothing.

create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.is_member(uuid) set schema private;
alter function public.shares_group(uuid) set schema private;
alter function public.plan_group(uuid) set schema private;
alter function public.plan_open(uuid) set schema private;
alter function public.has_answered(uuid, date) set schema private;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- The leaderboard function referred to is_member by name, so it is recreated to point at the new home.
create or replace function public.group_scores(gid uuid)
returns table (user_id uuid, week_points int, total_points int, streak int)
language sql stable security definer set search_path = '' as $$
  select
    m.user_id,
    coalesce((
      select sum(p.points) from public.points_ledger p
      where p.group_id = gid and p.user_id = m.user_id
        and p.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
    ), 0)::int,
    coalesce((select sum(p.points) from public.points_ledger p where p.group_id = gid and p.user_id = m.user_id), 0)::int,
    public.photo_streak(gid, m.user_id)
  from public.group_members m
  where m.group_id = gid and private.is_member(gid);
$$;

revoke execute on function public.on_post() from public, anon, authenticated;
revoke execute on function public.on_answer() from public, anon, authenticated;
revoke execute on function public.on_game_entry() from public, anon, authenticated;
revoke execute on function public.on_plan_created() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.photo_streak(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.award(uuid, uuid, int, text, text) from public, anon, authenticated;
revoke execute on function public.create_group(text) from public, anon;
revoke execute on function public.join_group(text) from public, anon;
revoke execute on function public.group_scores(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.today_ist() from public, anon;
revoke execute on function public.planet_color(int) from public, anon;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.group_scores(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.today_ist() to authenticated;
