-- V4.9: play any game, any time, together ("live rounds").
--
-- Anyone can start a round of any daily game. A card drops into the group chat ("Kabir started Color Hunt!
-- Tap to join") and everyone gets a notification. Friends join; the starter taps Start; everyone plays the
-- real game; each player taps Done. Then the round ends (when everyone is done, or the starter ends it).
--
-- A round's moves are ordinary game_entries with game_id 'live:<code>:<game>' (votes and guesses add
-- ':vote' / ':guess:<author>' as usual). The colon means the daily-game points trigger skips them, so
-- rounds are just for fun and can't be farmed for points. Secrets (Two Truths, Hum It) use
-- 'live:<code>:<game>' in game_secrets and are revealed to everyone once the round is over.

create table public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  group_id uuid not null references public.groups (id) on delete cascade,
  game_id text not null check (game_id in
    ('color-hunt', 'photo-bingo', 'most-likely', 'caption-it', 'same-shot', 'two-truths', 'hum-it', 'know-me', 'whose-photo')),
  started_by uuid references public.profiles (id) on delete set null,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'done')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index game_rounds_group_idx on public.game_rounds (group_id, created_at desc);

create table public.round_players (
  round_id uuid not null references public.game_rounds (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (round_id, user_id)
);

alter table public.game_rounds enable row level security;
alter table public.round_players enable row level security;
create policy "members see rounds" on public.game_rounds for select to authenticated
  using (private.is_member(group_id));
create policy "members see players" on public.round_players for select to authenticated
  using (exists (select 1 from public.game_rounds r where r.id = round_id and private.is_member(r.group_id)));
grant select on public.game_rounds, public.round_players to authenticated;
-- All changes go through the functions below.

-- The chat card for a round.
alter table public.messages add column round_id uuid references public.game_rounds (id) on delete cascade;
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'plan', 'voice', 'pledge', 'photo', 'audio', 'round'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  (kind = 'text' and body is not null)
  or (kind = 'plan' and plan_id is not null)
  or (kind = 'voice' and voice_id is not null)
  or (kind = 'pledge' and pledge_id is not null)
  or (kind = 'photo' and photo_path is not null)
  or (kind = 'audio' and audio_path is not null and duration_ms is not null)
  or (kind = 'round' and round_id is not null)
);

create or replace function private.game_label(g text) returns text
language sql immutable set search_path = '' as $$
  select case g
    when 'color-hunt' then 'Color Hunt' when 'photo-bingo' then 'Photo Bingo' when 'most-likely' then 'Most Likely To'
    when 'caption-it' then 'Caption It' when 'same-shot' then 'Same Shot' when 'two-truths' then 'Two Truths and a Lie'
    when 'hum-it' then 'Hum It' when 'know-me' then 'How Well Do You Know Me' when 'whose-photo' then 'Whose Photo?'
    else g end;
$$;

-- Chat notifications for a round card read "Started Color Hunt! Tap to join 🎮".
create or replace function private.chat_text(m public.messages, lang text) returns text
language sql stable security definer set search_path = '' as $$
  select case m.kind
    when 'text' then left(m.body, 140)
    when 'photo' then private.localize('Sent a photo 📷', lang) || coalesce(': ' || left(m.body, 100), '')
    when 'audio' then private.localize('Sent a voice note 🎙️', lang)
    when 'round' then private.localize('Started ' || coalesce((select private.game_label(r.game_id) from public.game_rounds r where r.id = m.round_id), 'a game') || '! Tap to join 🎮', lang)
    when 'plan' then private.localize('Proposed a plan: ' || coalesce((select pl.title from public.plans pl where pl.id = m.plan_id), 'tap to see it'), lang)
    when 'pledge' then private.localize('Made a pledge: ' || coalesce((select pl.body from public.pledges pl where pl.id = m.pledge_id), 'tap to bet on it'), lang)
    when 'voice' then private.localize('Sent a voice note 🎙️', lang)
    else private.localize('New message', lang)
  end;
$$;
revoke execute on function private.chat_text(public.messages, text) from public, anon, authenticated;

insert into private.push_phrases (ord, pattern, hinglish) values
  (37, '^Started (.+)! Tap to join 🎮$', '\1 shuru kiya! Join karne ke liye tap karo 🎮'),
  (38, '^🎮 (.+) is on!$', '🎮 \1 shuru ho gaya!'),
  (39, '^Open Orbit and play\.$', 'Orbit kholo aur khelo.');

-- Start a round: it opens in the lobby with you in it, and the card goes to chat (which notifies everyone).
create or replace function public.start_round(gid uuid, game text) returns public.game_rounds
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Only group members can start a game';
  end if;
  if (select count(*) from public.game_rounds where group_id = gid and status <> 'done' and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Three games are already open. Finish one first.';
  end if;
  insert into public.game_rounds (group_id, game_id, started_by) values (gid, game, uid) returning * into r;
  insert into public.round_players (round_id, user_id) values (r.id, uid);
  insert into public.messages (group_id, user_id, kind, round_id) values (gid, uid, 'round', r.id);
  return r;
end $$;

-- Join a round that's waiting or already being played.
create or replace function public.join_round(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.game_rounds;
begin
  select * into r from public.game_rounds where id = rid;
  if r.id is null or not private.is_member(r.group_id) then
    raise exception 'That game is not in your group';
  end if;
  if r.status = 'done' then
    raise exception 'That game is over';
  end if;
  insert into public.round_players (round_id, user_id) values (rid, (select auth.uid())) on conflict do nothing;
end $$;

-- The starter starts the game once at least one friend has joined; everyone in it gets a nudge.
create or replace function public.begin_round(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  others uuid[];
begin
  select * into r from public.game_rounds where id = rid;
  if r.id is null or r.started_by is distinct from uid then
    raise exception 'Only the person who started the game can start it';
  end if;
  if r.status <> 'lobby' then
    return;
  end if;
  select array_agg(user_id) into others from public.round_players where round_id = rid and user_id <> uid;
  if coalesce(array_length(others, 1), 0) < 1 then
    raise exception 'Wait for at least one friend to join';
  end if;
  update public.game_rounds set status = 'playing', started_at = now() where id = rid;
  perform private.push_to(others, '🎮 ' || private.game_label(r.game_id) || ' is on!', 'Open Orbit and play.',
    jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', r.group_id));
end $$;

-- You're done playing. When everyone in the round is done, the round ends.
create or replace function public.finish_my_round(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  update public.round_players set done_at = coalesce(done_at, now()) where round_id = rid and user_id = uid;
  if not found then
    raise exception 'You are not in that game';
  end if;
  if not exists (select 1 from public.round_players where round_id = rid and done_at is null) then
    update public.game_rounds set status = 'done', finished_at = now() where id = rid and status <> 'done';
  end if;
end $$;

-- The starter (or a group admin) can end a round for everyone.
create or replace function public.end_round(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
begin
  select * into r from public.game_rounds where id = rid;
  if r.id is null or not private.is_member(r.group_id) then
    raise exception 'That game is not in your group';
  end if;
  if r.started_by is distinct from uid and not exists (
    select 1 from public.group_members where group_id = r.group_id and user_id = uid and role = 'admin'
  ) then
    raise exception 'Only the person who started the game can end it';
  end if;
  update public.game_rounds set status = 'done', finished_at = now() where id = rid and status <> 'done';
end $$;

revoke execute on function public.start_round(uuid, text), public.join_round(uuid), public.begin_round(uuid),
  public.finish_my_round(uuid), public.end_round(uuid) from public, anon;
grant execute on function public.start_round(uuid, text), public.join_round(uuid), public.begin_round(uuid),
  public.finish_my_round(uuid), public.end_round(uuid) to authenticated;

-- Secrets in a finished round are revealed to the whole group.
create or replace function public.reveal_secret(gid uuid, author uuid, d date, gname text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s text;
  round_over boolean := gname like 'live:%' and exists (
    select 1 from public.game_rounds r where r.group_id = gid and r.status = 'done' and gname like 'live:' || r.code || ':%'
  );
begin
  if uid is null or not private.is_member(gid) then
    return null;
  end if;
  if author <> uid and d >= public.today_ist() and not round_over and not exists (
    select 1 from public.game_entries
     where group_id = gid and user_id = uid and day = d and game_id = gname || ':guess:' || author::text
  ) then
    return null;
  end if;
  select secret into s from public.game_secrets where group_id = gid and user_id = author and day = d and game_id = gname;
  return s;
end $$;

alter publication supabase_realtime add table public.game_rounds, public.round_players;
