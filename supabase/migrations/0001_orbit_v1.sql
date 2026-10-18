-- Orbit V1 database.
-- Every table is private: row-level security lets people see only the groups they belong to.
-- Points are awarded by the database itself (triggers), so nobody can give themselves points.
-- "Today" always means today in India (Asia/Kolkata), so the day flips at midnight IST.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.today_ist() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- ---------------------------------------------------------------------------
-- Profiles: one per signed-in person, created automatically on first sign-in
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'New friend' check (char_length(name) between 1 and 40),
  home_station text check (char_length(home_station) <= 60),
  work_station text check (char_length(work_station) <= 60),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    left(coalesce(
      nullif(split_part(new.raw_user_meta_data ->> 'full_name', ' ', 1), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'New friend'
    ), 40)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Groups and members (max 15 people per group)
-- ---------------------------------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique
    default upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 6)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  color text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create or replace function public.is_member(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = (select auth.uid())
  );
$$;

create or replace function public.shares_group(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

-- Planet colours, handed out in join order.
create or replace function public.planet_color(n int) returns text
language sql immutable set search_path = '' as $$
  select (array['#6B4EFF', '#FF5FA2', '#3DDC97', '#FF8A3D', '#4CC3FF', '#FFD23F'])[(n % 6) + 1];
$$;

create or replace function public.create_group(p_name text) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first';
  end if;
  insert into public.groups (name, created_by) values (trim(p_name), (select auth.uid())) returning * into g;
  insert into public.group_members (group_id, user_id, color, role)
  values (g.id, (select auth.uid()), public.planet_color(0), 'admin');
  return g;
end $$;

create or replace function public.join_group(p_code text) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  n int;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first';
  end if;
  select * into g from public.groups where invite_code = upper(trim(p_code));
  if g.id is null then
    raise exception 'No group has that invite code';
  end if;
  if exists (select 1 from public.group_members where group_id = g.id and user_id = (select auth.uid())) then
    return g;
  end if;
  -- Lock the group's member rows so two people can't both take the 15th spot.
  perform 1 from public.group_members where group_id = g.id for update;
  select count(*) into n from public.group_members where group_id = g.id;
  if n >= 15 then
    raise exception 'This group is full (15 members)';
  end if;
  insert into public.group_members (group_id, user_id, color)
  values (g.id, (select auth.uid()), public.planet_color(n));
  return g;
end $$;

-- ---------------------------------------------------------------------------
-- Daily photos
-- ---------------------------------------------------------------------------

create table public.daily_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  photo_path text not null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id, day)
);

-- ---------------------------------------------------------------------------
-- Plans, RSVPs and chat
-- ---------------------------------------------------------------------------

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  when_text text not null check (char_length(when_text) between 1 and 60),
  where_text text not null check (char_length(where_text) between 1 and 60),
  needed int not null default 4 check (needed between 2 and 15),
  fuse_ends_at timestamptz not null default now() + interval '48 hours',
  created_at timestamptz not null default now()
);
create index plans_group_idx on public.plans (group_id, created_at desc);

create table public.plan_rsvps (
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value text not null check (value in ('in', 'maybe', 'out')),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create or replace function public.plan_group(pid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select group_id from public.plans where id = pid;
$$;

-- A plan can still be voted on until its fuse burns out, or forever once it has locked in.
create or replace function public.plan_open(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.fuse_ends_at > now()
      or (select count(*) from public.plan_rsvps r where r.plan_id = p.id and r.value = 'in') >= p.needed
  from public.plans p where p.id = pid;
$$;

create table public.messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'plan')),
  body text check (char_length(body) between 1 and 2000),
  plan_id uuid references public.plans (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'text' and body is not null) or (kind = 'plan' and plan_id is not null))
);
create index messages_group_idx on public.messages (group_id, created_at desc);

-- Every new plan drops a card into the chat, and its proposer is automatically "in".
create or replace function public.on_plan_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.messages (group_id, user_id, kind, plan_id)
  values (new.group_id, new.created_by, 'plan', new.id);
  if new.created_by is not null then
    insert into public.plan_rsvps (plan_id, user_id, value) values (new.id, new.created_by, 'in');
  end if;
  return new;
end $$;

create trigger plan_created
  after insert on public.plans
  for each row execute function public.on_plan_created();

-- ---------------------------------------------------------------------------
-- Group reminders
-- ---------------------------------------------------------------------------

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 60),
  due_date date not null,
  repeat text not null default 'once' check (repeat in ('once', 'daily', 'weekly')),
  remind_at time not null default '21:00',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Daily question answers (you only see others' answers after you answer)
-- ---------------------------------------------------------------------------

create table public.daily_answers (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  body text not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id, day)
);

create or replace function public.has_answered(gid uuid, d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_answers
    where group_id = gid and user_id = (select auth.uid()) and day = d
  );
$$;

-- ---------------------------------------------------------------------------
-- Game entries (V1: Color Hunt and Photo Bingo use photos; votes and captions use text)
-- ---------------------------------------------------------------------------

create table public.game_entries (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  game_id text not null check (char_length(game_id) <= 40),
  cell smallint not null default 0 check (cell between 0 and 8),
  photo_path text,
  value text check (char_length(value) <= 280),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id, day, game_id, cell),
  check (photo_path is not null or value is not null)
);

-- ---------------------------------------------------------------------------
-- Points (only the database writes here)
-- ---------------------------------------------------------------------------

create table public.points_ledger (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  points int not null,
  reason text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id, reason, ref)
);

create or replace function public.award(gid uuid, uid uuid, pts int, why text, ref text) returns void
language sql security definer set search_path = '' as $$
  insert into public.points_ledger (group_id, user_id, points, reason, ref)
  values (gid, uid, pts, why, ref)
  on conflict (group_id, user_id, reason, ref) do nothing;
$$;

create or replace function public.on_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.award(new.group_id, new.user_id, 10, 'photo', new.day::text);
  return new;
end $$;
create trigger post_points after insert on public.daily_posts
  for each row execute function public.on_post();

create or replace function public.on_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.award(new.group_id, new.user_id, 5, 'answer', new.day::text);
  return new;
end $$;
create trigger answer_points after insert on public.daily_answers
  for each row execute function public.on_answer();

-- Photo grid games pay out once all 9 squares are filled; text games pay out on the first entry.
create or replace function public.on_game_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  filled int;
begin
  if new.game_id in ('color-hunt', 'photo-bingo') then
    select count(*) into filled from public.game_entries
    where group_id = new.group_id and user_id = new.user_id and day = new.day
      and game_id = new.game_id and photo_path is not null;
    if filled >= 9 then
      perform public.award(new.group_id, new.user_id, 10, 'game', new.day::text || ':' || new.game_id);
    end if;
  else
    perform public.award(new.group_id, new.user_id, 10, 'game', new.day::text || ':' || new.game_id);
  end if;
  return new;
end $$;
create trigger game_points after insert or update on public.game_entries
  for each row execute function public.on_game_entry();

-- Consecutive days with a daily photo, counting today if posted, otherwise up to yesterday.
create or replace function public.photo_streak(gid uuid, uid uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public.today_ist();
  n int := 0;
begin
  if not exists (select 1 from public.daily_posts where group_id = gid and user_id = uid and day = d) then
    d := d - 1;
  end if;
  while exists (select 1 from public.daily_posts where group_id = gid and user_id = uid and day = d) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end $$;

-- Leaderboard: this week's points (week starts Monday, India time), all-time points and streak.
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
  where m.group_id = gid and public.is_member(gid);
$$;

-- Deleting your account removes your profile and everything that belongs to it.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = (select auth.uid());
end $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.daily_posts enable row level security;
alter table public.plans enable row level security;
alter table public.plan_rsvps enable row level security;
alter table public.messages enable row level security;
alter table public.reminders enable row level security;
alter table public.daily_answers enable row level security;
alter table public.game_entries enable row level security;
alter table public.points_ledger enable row level security;

create policy "see self and groupmates" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_group(id));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see group" on public.groups for select to authenticated
  using (public.is_member(id));

create policy "members see members" on public.group_members for select to authenticated
  using (public.is_member(group_id));
create policy "leave a group" on public.group_members for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "members see posts" on public.daily_posts for select to authenticated
  using (public.is_member(group_id));
create policy "post own photo today" on public.daily_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(group_id) and day = public.today_ist());
create policy "change own photo today" on public.daily_posts for update to authenticated
  using (user_id = (select auth.uid()) and day = public.today_ist())
  with check (user_id = (select auth.uid()) and day = public.today_ist());

create policy "members see plans" on public.plans for select to authenticated
  using (public.is_member(group_id));
create policy "members propose plans" on public.plans for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_member(group_id)
              and fuse_ends_at <= now() + interval '48 hours 1 minute');

create policy "members see rsvps" on public.plan_rsvps for select to authenticated
  using (public.is_member(public.plan_group(plan_id)));
create policy "rsvp while open" on public.plan_rsvps for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(public.plan_group(plan_id)) and public.plan_open(plan_id));
create policy "change rsvp while open" on public.plan_rsvps for update to authenticated
  using (user_id = (select auth.uid()) and public.plan_open(plan_id))
  with check (user_id = (select auth.uid()) and public.plan_open(plan_id));

create policy "members see messages" on public.messages for select to authenticated
  using (public.is_member(group_id));
create policy "members send text" on public.messages for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(group_id) and kind = 'text');

create policy "members see reminders" on public.reminders for select to authenticated
  using (public.is_member(group_id));
create policy "members add reminders" on public.reminders for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_member(group_id));
create policy "creator removes reminder" on public.reminders for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "see answers after answering" on public.daily_answers for select to authenticated
  using (public.is_member(group_id) and (user_id = (select auth.uid()) or public.has_answered(group_id, day)));
create policy "answer today" on public.daily_answers for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(group_id) and day = public.today_ist());

create policy "members see game entries" on public.game_entries for select to authenticated
  using (public.is_member(group_id));
create policy "play today" on public.game_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(group_id) and day = public.today_ist());
create policy "change own entry today" on public.game_entries for update to authenticated
  using (user_id = (select auth.uid()) and day = public.today_ist())
  with check (user_id = (select auth.uid()) and day = public.today_ist());

create policy "members see points" on public.points_ledger for select to authenticated
  using (public.is_member(group_id));

-- Functions people may call directly; the rest are internal. Signed-out visitors can call none of them.
revoke execute on all functions in schema public from anon;
revoke execute on function public.photo_streak(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.award(uuid, uuid, int, text, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.create_group(text) from public, anon;
revoke execute on function public.join_group(text) from public, anon;
revoke execute on function public.group_scores(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.group_scores(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Photo storage: a private bucket, one folder per group, then one per person.
-- Path: <group_id>/<user_id>/<file>.jpg. Max 2 MB, JPEG only.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy "members view group photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "upload own photos" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'photos'
    and public.is_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );
create policy "replace own photos" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[2] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Live updates: the app listens to these tables so changes appear instantly.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.messages, public.daily_posts, public.plans, public.plan_rsvps,
  public.reminders, public.daily_answers, public.game_entries, public.group_members, public.points_ledger;
