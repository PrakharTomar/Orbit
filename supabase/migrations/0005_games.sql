-- V2 slice 3: the seven new games.
--
-- All games keep using game_entries. Conventions:
--   <game>                 the player's own entry (photo, text or voice-note path)
--   <game>:vote            a vote for another player's entry (value = member id)
--   <game>:guess:<author>  a guess about one author's entry (value = the guess)
--   alphabet-hunt          cells 0-25 are the letters A-Z
-- Votes and guesses never earn the +10 play points. Secrets (the lie in Two Truths, the song in Hum It)
-- live in game_secrets, which only the author can read; others see a secret once they've guessed,
-- or once the day is over.

alter table public.game_entries drop constraint game_entries_cell_check;
alter table public.game_entries add constraint game_entries_cell_check check (cell between 0 and 25);
alter table public.game_entries drop constraint game_entries_game_id_check;
alter table public.game_entries add constraint game_entries_game_id_check check (char_length(game_id) <= 80);

-- Monday of the week a date falls in.
create or replace function private.week_start(d date) returns date
language sql immutable set search_path = '' as $$
  select d - (extract(isodow from d)::int - 1);
$$;

-- ---------------------------------------------------------------------------
-- Play points
-- ---------------------------------------------------------------------------

create or replace function public.on_game_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  filled int;
begin
  if position(':' in new.game_id) > 0 then
    return new; -- votes and guesses
  end if;
  if new.game_id in ('color-hunt', 'photo-bingo') then
    select count(*) into filled from public.game_entries
     where group_id = new.group_id and user_id = new.user_id and day = new.day
       and game_id = new.game_id and photo_path is not null;
    if filled >= 9 then
      perform public.award(new.group_id, new.user_id, 10, 'game', new.day::text || ':' || new.game_id);
    end if;
  elsif new.game_id = 'two-truths' then
    select count(*) into filled from public.game_entries
     where group_id = new.group_id and user_id = new.user_id and day = new.day
       and game_id = 'two-truths' and value is not null;
    if filled >= 3 then
      perform public.award(new.group_id, new.user_id, 10, 'game', new.day::text || ':two-truths');
    end if;
  elsif new.game_id in ('alphabet-hunt', 'secret-mission') then
    perform public.award(new.group_id, new.user_id, 10, 'game', private.week_start(new.day)::text || ':' || new.game_id);
  else
    perform public.award(new.group_id, new.user_id, 10, 'game', new.day::text || ':' || new.game_id);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Secrets: Two Truths and a Lie, Hum It
-- ---------------------------------------------------------------------------

create table public.game_secrets (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  game_id text not null check (char_length(game_id) <= 40),
  secret text not null check (char_length(secret) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id, day, game_id)
);

alter table public.game_secrets enable row level security;

create policy "read own secrets" on public.game_secrets for select to authenticated
  using (user_id = (select auth.uid()));
create policy "keep own secret today" on public.game_secrets for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(group_id) and day = public.today_ist());
create policy "change own secret today" on public.game_secrets for update to authenticated
  using (user_id = (select auth.uid()) and day = public.today_ist())
  with check (user_id = (select auth.uid()) and day = public.today_ist());

create or replace function public.reveal_secret(gid uuid, author uuid, d date, gname text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s text;
begin
  if uid is null or not private.is_member(gid) then
    return null;
  end if;
  if author <> uid and d >= public.today_ist() and not exists (
    select 1 from public.game_entries
     where group_id = gid and user_id = uid and day = d and game_id = gname || ':guess:' || author::text
  ) then
    return null;
  end if;
  select secret into s from public.game_secrets where group_id = gid and user_id = author and day = d and game_id = gname;
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- How Well Do You Know Me: a quiz built from one member's past daily answers
-- ---------------------------------------------------------------------------

-- Returns up to 4 past questions about today's featured member. For each question day: the featured
-- member's answer plus up to 3 other answers from that day. featured = member order rotates daily.
create or replace function public.know_me_quiz(gid uuid, d date)
returns table (featured uuid, q_day date, option_user uuid, body text)
language plpgsql stable security definer set search_path = '' as $$
declare
  f uuid;
  n int;
begin
  if not private.is_member(gid) then
    return;
  end if;
  select count(*) into n from public.group_members where group_id = gid;
  if n < 2 then
    return;
  end if;
  select m.user_id into f from public.group_members m
   where m.group_id = gid
   order by m.joined_at, m.user_id
  offset ((d - date '1970-01-01') % n) limit 1;
  return query
    with days as (
      select a.day from public.daily_answers a
       where a.group_id = gid and a.user_id = f and a.day < d
         and exists (select 1 from public.daily_answers o where o.group_id = gid and o.day = a.day and o.user_id <> f)
       order by a.day desc
       limit 4
    ), opts as (
      select a.day, a.user_id, a.body,
             row_number() over (partition by a.day order by (a.user_id = f) desc, md5(a.user_id::text || a.day::text)) as rn
        from public.daily_answers a
        join days on days.day = a.day
       where a.group_id = gid
    )
    select f, opts.day, opts.user_id, opts.body
      from opts
     where opts.rn <= 4
     order by opts.day, md5(opts.user_id::text || d::text);
end $$;

-- ---------------------------------------------------------------------------
-- Secret Mission: each week everyone gets a secret target and task
-- ---------------------------------------------------------------------------

create or replace function private.mission_assignments(gid uuid, wk date)
returns table (user_id uuid, target uuid, task text)
language sql stable security definer set search_path = '' as $$
  with m as (
    select gm.user_id,
           row_number() over (order by md5(gm.user_id::text || wk::text)) as rn,
           count(*) over () as n
      from public.group_members gm
     where gm.group_id = gid
  ), t as (
    select array[
      'Get them to send you a selfie',
      'Make them say "banana" in the group chat',
      'Get them to share a song with you',
      'Make them laugh out loud in a voice note',
      'Get them to send you a photo of their lunch',
      'Make them use the word "legend" in the chat',
      'Get them to call you, just because',
      'Get them to recommend you a movie',
      'Make them reply to a message with only emojis',
      'Get them to say "chalo milte hain"',
      'Get them to compliment your outfit',
      'Make them send a voice note singing anything'
    ] as tasks
  )
  select a.user_id,
         b.user_id,
         t.tasks[1 + ((hashtext(a.user_id::text || wk::text) % array_length(t.tasks, 1)) + array_length(t.tasks, 1)) % array_length(t.tasks, 1)]
    from m a
    join m b on b.rn = (a.rn % a.n) + 1
    cross join t
   where a.n >= 2;
$$;
revoke execute on function private.mission_assignments(uuid, date) from public, anon, authenticated;

-- Your own mission for this week.
create or replace function public.my_mission(gid uuid)
returns table (target uuid, task text, week_start date)
language plpgsql stable security definer set search_path = '' as $$
declare
  wk date := private.week_start(public.today_ist());
begin
  if not private.is_member(gid) then
    return;
  end if;
  return query
    select a.target, a.task, wk from private.mission_assignments(gid, wk) a where a.user_id = (select auth.uid());
end $$;

-- Everyone's missions: this week's on Sunday (reveal day), otherwise last week's.
create or replace function public.mission_reveal(gid uuid)
returns table (user_id uuid, target uuid, task text, week_start date)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := public.today_ist();
  wk date := private.week_start(today) - case when extract(isodow from today) = 7 then 0 else 7 end;
begin
  if not private.is_member(gid) then
    return;
  end if;
  return query select a.user_id, a.target, a.task, wk from private.mission_assignments(gid, wk) a;
end $$;

revoke execute on function public.reveal_secret(uuid, uuid, date, text) from public, anon;
revoke execute on function public.know_me_quiz(uuid, date) from public, anon;
revoke execute on function public.my_mission(uuid) from public, anon;
revoke execute on function public.mission_reveal(uuid) from public, anon;
grant execute on function public.reveal_secret(uuid, uuid, date, text) to authenticated;
grant execute on function public.know_me_quiz(uuid, date) to authenticated;
grant execute on function public.my_mission(uuid) to authenticated;
grant execute on function public.mission_reveal(uuid) to authenticated;
