-- V5.1: the weekly collage, shorter-lived daily photos, and games that were left open.
--
-- Weekly collage: every Monday (IST) the first phone in the group to open Orbit makes a collage of last
-- week's daily photos (Monday to Sunday) and posts it to the chat. The database hands the job to one phone
-- at a time (collage_job); if that phone gives up, another can take over after 10 minutes. finish_collage
-- posts the picture to the chat and marks the week done, so it is posted once.
--
-- Daily photos: once a week's collage is in the chat the separate photos aren't needed, so they are now
-- cleaned up after 2 weeks (instead of a year). That leaves room for "Whose Photo?" (last week's photos).
-- If a week never got a collage its photos are kept a little longer (4 weeks) in case someone opens the
-- app late. The collage itself is a chat photo, kept for a year like other chat photos.
--
-- Open games: a game nobody started within 3 hours, or that has been going for 12 hours, is closed
-- automatically when someone starts a new one, so forgotten games don't block new ones.

create table public.weekly_collages (
  group_id uuid not null references public.groups (id) on delete cascade,
  week_start date not null, -- the Monday
  status text not null default 'making' check (status in ('making', 'done')),
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz not null default now(),
  preset int,
  photo_path text check (char_length(photo_path) <= 200),
  message_id bigint references public.messages (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, week_start)
);
alter table public.weekly_collages enable row level security;
create policy "members see collages" on public.weekly_collages for select to authenticated
  using (private.is_member(group_id));
grant select on public.weekly_collages to authenticated;
-- Changes go through the functions below.

-- The Monday of the week before this one (IST).
create or replace function private.last_week_start() returns date
language sql stable set search_path = '' as $$
  select (date_trunc('week', public.today_ist()::timestamp)::date - 7);
$$;

-- Should this phone make last week's collage now? Returns the week's Monday if so (and claims the job),
-- or null: already made, someone else is making it, or nobody posted a photo that week.
create or replace function public.collage_job(gid uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  wk date := private.last_week_start();
  c public.weekly_collages;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Only group members can do that';
  end if;
  if not exists (
    select 1 from public.daily_posts p
    where p.group_id = gid and p.day between wk and wk + 6 and p.photo_path <> 'expired'
  ) then
    return null;
  end if;
  select * into c from public.weekly_collages where group_id = gid and week_start = wk for update;
  if c.group_id is null then
    insert into public.weekly_collages (group_id, week_start, claimed_by) values (gid, wk, uid)
      on conflict do nothing;
    if not found then
      return null; -- another phone got there at the same moment
    end if;
    return wk;
  end if;
  if c.status = 'done' then
    return null;
  end if;
  if c.claimed_by is distinct from uid and c.claimed_at > now() - interval '10 minutes' then
    return null;
  end if;
  update public.weekly_collages set claimed_by = uid, claimed_at = now() where group_id = gid and week_start = wk;
  return wk;
end $$;

-- The photos for a week's collage (the maker's phone signs links for them like any group photo).
create or replace function public.collage_photos(gid uuid, wk date)
returns table (user_id uuid, day date, photo_path text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.day, p.photo_path from public.daily_posts p
  where private.is_member(gid) and p.group_id = gid and p.day between wk and wk + 6 and p.photo_path <> 'expired'
  order by p.day, p.created_at;
$$;

-- Post the finished collage to the chat (once) and mark the week done.
create or replace function public.finish_collage(gid uuid, wk date, path text, preset int, caption text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c public.weekly_collages;
  mid bigint;
begin
  select * into c from public.weekly_collages where group_id = gid and week_start = wk for update;
  if c.group_id is null or not private.is_member(gid) or c.claimed_by is distinct from uid then
    raise exception 'This collage isn’t yours to post';
  end if;
  if c.status = 'done' then
    return;
  end if;
  if path is null or path not like gid::text || '/' || uid::text || '/%' then
    raise exception 'That photo isn’t in your folder';
  end if;
  insert into public.messages (group_id, user_id, kind, body, photo_path)
    values (gid, uid, 'photo', left(coalesce(nullif(trim(caption), ''), '🖼️ Last week’s collage'), 200), path)
    returning id into mid;
  update public.weekly_collages
    set status = 'done', photo_path = path, preset = finish_collage.preset, message_id = mid
    where group_id = gid and week_start = wk;
end $$;

revoke execute on function public.collage_job(uuid), public.collage_photos(uuid, date),
  public.finish_collage(uuid, date, text, int, text) from public, anon;
grant execute on function public.collage_job(uuid), public.collage_photos(uuid, date),
  public.finish_collage(uuid, date, text, int, text) to authenticated;
revoke execute on function private.last_week_start() from public, anon, authenticated;

-- Daily photos: 2 weeks once their week's collage is posted (4 weeks if it never was).
create or replace function public.cleanup_candidates(max_items int default 500)
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  (select 'photos', e.photo_path from public.game_entries e
    where e.photo_path is not null and e.photo_path <> 'expired' and e.day < public.today_ist() - 7)
  union
  (select 'voice', e.value from public.game_entries e
    where e.value like '%.m4a' and e.day < public.today_ist() - 7)
  union
  (select 'voice', v.audio_path from public.voice_notes v
    where v.audio_path <> 'expired' and v.day < public.today_ist() - 28)
  union
  (select 'photos', p.photo_path from public.daily_posts p
    where p.photo_path <> 'expired' and (
      p.day < public.today_ist() - 28
      or (p.day < public.today_ist() - 14 and exists (
        select 1 from public.weekly_collages w
        where w.group_id = p.group_id and w.status = 'done' and p.day between w.week_start and w.week_start + 6))))
  union
  (select 'photos', pp.photo_path from public.plan_photos pp
    where pp.photo_path <> 'expired' and pp.created_at < now() - interval '365 days')
  union
  (select 'photos', m.photo_path from public.messages m
    where m.photo_path is not null and m.photo_path <> 'expired' and m.created_at < now() - interval '365 days')
  union
  (select 'voice', m.audio_path from public.messages m
    where m.audio_path is not null and m.audio_path <> 'expired' and m.created_at < now() - interval '365 days')
  union
  (select 'photos', b.photo_path from public.bucket_items b
    where b.photo_path is not null and b.photo_path <> 'expired' and b.done_at < now() - interval '365 days')
  limit max_items;
$$;

-- Starting a game closes forgotten ones first: lobbies older than 3 hours and games older than 12 hours.
create or replace function public.start_round(gid uuid, game text) returns public.game_rounds
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Only group members can start a game';
  end if;
  update public.game_rounds set status = 'done', finished_at = now()
    where group_id = gid and status <> 'done' and (
      (status = 'lobby' and created_at < now() - interval '3 hours')
      or created_at < now() - interval '12 hours');
  if (select count(*) from public.game_rounds where group_id = gid and status <> 'done') >= 3 then
    raise exception 'Three games are already open. End one under “Playing now” first.';
  end if;
  insert into public.game_rounds (group_id, game_id, started_by) values (gid, game, uid) returning * into r;
  insert into public.round_players (round_id, user_id) values (r.id, uid);
  insert into public.messages (group_id, user_id, kind, round_id) values (gid, uid, 'round', r.id);
  return r;
end $$;

-- Streaks: a day counts if you did any one of the day's three things (posted your photo, played the
-- game of the day, answered the question), not only the photo. Frozen days still count too.
create or replace function private.active_on(gid uuid, uid uuid, d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.daily_posts where group_id = gid and user_id = uid and day = d)
      or exists (select 1 from public.daily_answers where group_id = gid and user_id = uid and day = d)
      or exists (select 1 from public.game_entries where group_id = gid and user_id = uid and day = d and game_id not like 'live:%');
$$;
revoke execute on function private.active_on(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.photo_streak(gid uuid, uid uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public.today_ist();
  n int := 0;
begin
  if not private.active_on(gid, uid, d) then
    d := d - 1;
  end if;
  while private.active_on(gid, uid, d)
     or exists (select 1 from public.streak_freezes where group_id = gid and user_id = uid and used_on = d) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end $$;

-- Just after midnight: anyone who did nothing yesterday, had a streak going and holds a freeze, uses one.
create or replace function private.apply_streak_freezes() returns int
language plpgsql security definer set search_path = '' as $$
declare
  y date := public.today_ist() - 1;
  used int := 0;
  f record;
begin
  for f in
    select distinct on (s.group_id, s.user_id) s.id, s.group_id, s.user_id
      from public.streak_freezes s
     where s.used_on is null
       and not exists (select 1 from public.streak_freezes s3 where s3.group_id = s.group_id and s3.user_id = s.user_id and s3.used_on = y)
       and not private.active_on(s.group_id, s.user_id, y)
       and (private.active_on(s.group_id, s.user_id, y - 1)
            or exists (select 1 from public.streak_freezes s2 where s2.group_id = s.group_id and s2.user_id = s.user_id and s2.used_on = y - 1))
     order by s.group_id, s.user_id, s.bought_at
  loop
    update public.streak_freezes set used_on = y where id = f.id;
    used := used + 1;
  end loop;
  return used;
end $$;
