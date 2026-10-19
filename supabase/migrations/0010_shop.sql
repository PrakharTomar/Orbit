-- V3.4: the points shop. Points now buy things:
--   Streak freeze (60)   covers one missed day so your photo streak survives. Up to 2 held at once;
--                        used automatically just after midnight when you missed the day.
--   A title (40 each)    a fun label shown with your name. Switch between the ones you own for free.
--   Pick tomorrow (100)  choose tomorrow's game for the whole group. First come, first served.
-- Spending goes through shop_buy, which checks your balance and writes a minus entry in points_ledger.

create table public.streak_freezes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  bought_at timestamptz not null default now(),
  used_on date
);
create index streak_freezes_member_idx on public.streak_freezes (group_id, user_id);

create table public.member_titles (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (title in (
    'Chai Sommelier', 'Plan Wizard', 'Night Owl', 'Meme Lord', 'Main Character',
    'Snack Scout', 'Metro Navigator', 'Hype Machine'
  )),
  active boolean not null default false,
  primary key (group_id, user_id, title)
);

create table public.game_picks (
  group_id uuid not null references public.groups (id) on delete cascade,
  day date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null check (game_id in (
    'color-hunt', 'most-likely', 'same-shot', 'two-truths', 'photo-bingo', 'caption-it', 'hum-it', 'whose-photo', 'know-me'
  )),
  created_at timestamptz not null default now(),
  primary key (group_id, day)
);

alter table public.streak_freezes enable row level security;
alter table public.member_titles enable row level security;
alter table public.game_picks enable row level security;
create policy "members see freezes" on public.streak_freezes for select to authenticated using (private.is_member(group_id));
create policy "members see titles" on public.member_titles for select to authenticated using (private.is_member(group_id));
create policy "members see picks" on public.game_picks for select to authenticated using (private.is_member(group_id));
grant select on public.streak_freezes, public.member_titles, public.game_picks to authenticated;
alter publication supabase_realtime add table public.member_titles, public.game_picks;

create or replace function public.shop_buy(gid uuid, item text, arg text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  price int;
  bal int;
  ref text;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Join the group first';
  end if;
  -- One purchase at a time per person, so two quick taps can't both spend the same points.
  perform pg_advisory_xact_lock(hashtext(gid::text || uid::text));

  if item = 'freeze' then
    price := 60;
    if (select count(*) from public.streak_freezes where group_id = gid and user_id = uid and used_on is null) >= 2 then
      raise exception 'You already hold 2 streak freezes';
    end if;
    ref := 'freeze:' || gen_random_uuid()::text;
  elsif item = 'title' then
    price := 40;
    if exists (select 1 from public.member_titles where group_id = gid and user_id = uid and title = arg) then
      raise exception 'You already own that title';
    end if;
    ref := 'title:' || arg;
  elsif item = 'pick' then
    price := 100;
    if exists (select 1 from public.game_picks where group_id = gid and day = public.today_ist() + 1) then
      raise exception 'Someone already picked tomorrow''s game';
    end if;
    ref := 'pick:' || (public.today_ist() + 1)::text;
  else
    raise exception 'Unknown item';
  end if;

  select coalesce(sum(points), 0) into bal from public.points_ledger where group_id = gid and user_id = uid;
  if bal < price then
    raise exception 'You need % points (you have %)', price, bal;
  end if;

  if item = 'freeze' then
    insert into public.streak_freezes (group_id, user_id) values (gid, uid);
  elsif item = 'title' then
    update public.member_titles set active = false where group_id = gid and user_id = uid;
    insert into public.member_titles (group_id, user_id, title, active) values (gid, uid, arg, true);
  else
    insert into public.game_picks (group_id, day, user_id, game_id) values (gid, public.today_ist() + 1, uid, arg);
  end if;
  insert into public.points_ledger (group_id, user_id, points, reason, ref) values (gid, uid, -price, 'shop', ref);
end $$;

-- Wear one of your titles, or none (t = null).
create or replace function public.set_title(gid uuid, t text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if t is not null and not exists (select 1 from public.member_titles where group_id = gid and user_id = uid and title = t) then
    raise exception 'Buy that title first';
  end if;
  update public.member_titles set active = coalesce(title = t, false) where group_id = gid and user_id = uid;
end $$;

-- Streaks count frozen days as posted.
create or replace function public.photo_streak(gid uuid, uid uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public.today_ist();
  n int := 0;
begin
  if not exists (select 1 from public.daily_posts where group_id = gid and user_id = uid and day = d) then
    d := d - 1;
  end if;
  while exists (select 1 from public.daily_posts where group_id = gid and user_id = uid and day = d)
     or exists (select 1 from public.streak_freezes where group_id = gid and user_id = uid and used_on = d) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end $$;

-- Just after midnight: anyone who missed yesterday, had a streak going and holds a freeze, uses one.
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
       and not exists (select 1 from public.daily_posts p where p.group_id = s.group_id and p.user_id = s.user_id and p.day = y)
       and (exists (select 1 from public.daily_posts p where p.group_id = s.group_id and p.user_id = s.user_id and p.day = y - 1)
            or exists (select 1 from public.streak_freezes s2 where s2.group_id = s.group_id and s2.user_id = s.user_id and s2.used_on = y - 1))
     order by s.group_id, s.user_id, s.bought_at
  loop
    update public.streak_freezes set used_on = y where id = f.id;
    used := used + 1;
  end loop;
  return used;
end $$;

revoke execute on function public.shop_buy(uuid, text, text) from public, anon;
revoke execute on function public.set_title(uuid, text) from public, anon;
revoke execute on function private.apply_streak_freezes() from public, anon, authenticated;
grant execute on function public.shop_buy(uuid, text, text) to authenticated;
grant execute on function public.set_title(uuid, text) to authenticated;

-- 00:05 IST every night (18:35 UTC).
select cron.schedule('orbit-streak-freezes', '35 18 * * *', 'select private.apply_streak_freezes()');
