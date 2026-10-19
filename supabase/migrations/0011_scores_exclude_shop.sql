-- Spending in the points shop shouldn't drop you down the weekly leaderboard or Wrapped:
-- both now count points earned, leaving out shop purchases. (Your spendable total still includes them.)

create or replace function public.group_scores(gid uuid)
returns table (user_id uuid, week_points int, total_points int, streak int)
language sql stable security definer set search_path = '' as $$
  select
    m.user_id,
    coalesce((
      select sum(p.points) from public.points_ledger p
      where p.group_id = gid and p.user_id = m.user_id and p.reason <> 'shop'
        and p.created_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
    ), 0)::int,
    coalesce((select sum(p.points) from public.points_ledger p where p.group_id = gid and p.user_id = m.user_id), 0)::int,
    public.photo_streak(gid, m.user_id)
  from public.group_members m
  where m.group_id = gid and private.is_member(gid);
$$;

create or replace function public.group_wrapped(gid uuid, m date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  first_day date := date_trunc('month', m)::date;
  last_day date := least((date_trunc('month', m) + interval '1 month - 1 day')::date, public.today_ist());
  t0 timestamptz := (date_trunc('month', m)::timestamp at time zone 'Asia/Kolkata');
  t1 timestamptz := ((date_trunc('month', m) + interval '1 month')::timestamp at time zone 'Asia/Kolkata');
  n_members int;
  result jsonb;
begin
  if not private.is_member(gid) then
    return null;
  end if;
  select count(*) into n_members from public.group_members where group_id = gid;

  with posts as (
    select user_id, day from public.daily_posts where group_id = gid and day between first_day and last_day
  ), runs as (
    -- longest run of days in a row with a photo, per person
    select user_id, max(len) as best
      from (
        select user_id, count(*) as len
          from (select user_id, day, day - (row_number() over (partition by user_id order by day))::int as grp from posts) x
         group by user_id, grp
      ) y
     group by user_id
  ), people as (
    select gm.user_id,
           (select count(*) from posts p where p.user_id = gm.user_id) as photos,
           coalesce((select best from runs r where r.user_id = gm.user_id), 0) as best_run,
           (select coalesce(sum(points), 0) from public.points_ledger l
             where l.group_id = gid and l.user_id = gm.user_id and l.created_at >= t0 and l.created_at < t1 and l.reason <> 'shop') as points,
           (select count(*) from public.messages mm
             where mm.group_id = gid and mm.user_id = gm.user_id and mm.kind = 'text' and mm.created_at >= t0 and mm.created_at < t1) as messages,
           (select count(*) from public.voice_notes v
             where v.group_id = gid and v.user_id = gm.user_id and v.day between first_day and last_day) as voice_notes,
           (select count(distinct (e.day, e.game_id)) from public.game_entries e
             where e.group_id = gid and e.user_id = gm.user_id and e.day between first_day and last_day
               and position(':' in e.game_id) = 0) as games,
           (select count(*) from public.pledges pl
             where pl.group_id = gid and pl.user_id = gm.user_id and pl.status = 'done' and pl.deadline between first_day and last_day) as pledges_kept,
           (select count(*) from public.daily_answers a
             where a.group_id = gid and a.user_id = gm.user_id and a.day between first_day and last_day) as answers
      from public.group_members gm
     where gm.group_id = gid
  ), plan_stats as (
    select pl.id,
           (select count(*) from public.plan_rsvps r where r.plan_id = pl.id and r.value = 'in') >= pl.needed as locked
      from public.plans pl
     where pl.group_id = gid and pl.created_at >= t0 and pl.created_at < t1
  ), day_counts as (
    select day, count(*) as n from posts group by day
  )
  select jsonb_build_object(
    'month', to_char(first_day, 'YYYY-MM'),
    'days', greatest(0, last_day - first_day + 1),
    'members', n_members,
    'photos', (select count(*) from posts),
    'full_house_days', (select count(*) from day_counts where n >= n_members and n_members > 1),
    'best_day', (select to_char(day, 'YYYY-MM-DD') from day_counts order by n desc, day limit 1),
    'messages', (select count(*) from public.messages mm where mm.group_id = gid and mm.kind = 'text' and mm.created_at >= t0 and mm.created_at < t1),
    'voice_notes', (select count(*) from public.voice_notes v where v.group_id = gid and v.day between first_day and last_day),
    'voice_ms', (select coalesce(sum(duration_ms), 0) from public.voice_notes v where v.group_id = gid and v.day between first_day and last_day),
    'plans', (select count(*) from plan_stats),
    'plans_locked', (select count(*) from plan_stats where locked),
    'pledges', (select count(*) from public.pledges pl where pl.group_id = gid and pl.deadline between first_day and last_day and pl.status <> 'open'),
    'pledges_kept', (select count(*) from public.pledges pl where pl.group_id = gid and pl.deadline between first_day and last_day and pl.status = 'done'),
    'games', (select coalesce(sum(games), 0) from people),
    'people', (select coalesce(jsonb_agg(to_jsonb(people) order by points desc), '[]'::jsonb) from people)
  ) into result;
  return result;
end $$;

