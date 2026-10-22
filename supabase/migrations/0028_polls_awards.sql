-- V5.2: quick polls in chat, and weekly awards with the collage.
--
-- Polls: anyone asks a question with 2 to 6 options; it drops into the chat as a card (and notifies
-- everyone like a message). Everyone has one vote and can change it or take it back until the person
-- who asked (or an admin) closes the poll. Votes are open: you can see who picked what.
--
-- Weekly awards: when last week's collage is posted, the database works out the week's awards from what
-- actually happened (most-loved daily photo, who showed up most days, top scorer, chattiest, funniest)
-- and adds them under the collage. Ties are shared. The awards are also kept with the collage, so the
-- Memories page can show them.

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  question text not null check (char_length(question) between 1 and 140),
  options text[] not null check (cardinality(options) between 2 and 6),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index polls_group_idx on public.polls (group_id, created_at desc);

create table public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  option int check (option between 0 and 5), -- null: took the vote back
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
create policy "members see polls" on public.polls for select to authenticated using (private.is_member(group_id));
create policy "members see votes" on public.poll_votes for select to authenticated using (private.is_member(group_id));
grant select on public.polls, public.poll_votes to authenticated;
-- Changes go through the functions below.

alter table public.messages add column poll_id uuid references public.polls (id) on delete cascade;
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'plan', 'voice', 'pledge', 'photo', 'audio', 'round', 'poll'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  (kind = 'text' and body is not null)
  or (kind = 'plan' and plan_id is not null)
  or (kind = 'voice' and voice_id is not null)
  or (kind = 'pledge' and pledge_id is not null)
  or (kind = 'photo' and photo_path is not null)
  or (kind = 'audio' and audio_path is not null and duration_ms is not null)
  or (kind = 'round' and round_id is not null)
  or (kind = 'poll' and poll_id is not null)
);

-- Ask a poll: it goes to the chat (which notifies everyone).
create or replace function public.create_poll(gid uuid, q text, opts text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  clean text[];
  pid uuid;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Only group members can ask a poll';
  end if;
  select coalesce(array_agg(left(trim(o), 60) order by i), '{}') into clean
    from unnest(opts) with ordinality as t(o, i) where trim(o) <> '';
  if cardinality(clean) < 2 or cardinality(clean) > 6 then
    raise exception 'A poll needs 2 to 6 options';
  end if;
  if (select count(distinct lower(c)) from unnest(clean) c) <> cardinality(clean) then
    raise exception 'Two options are the same';
  end if;
  if coalesce(trim(q), '') = '' then
    raise exception 'Write the question first';
  end if;
  insert into public.polls (group_id, created_by, question, options) values (gid, uid, left(trim(q), 140), clean) returning id into pid;
  insert into public.messages (group_id, user_id, kind, poll_id) values (gid, uid, 'poll', pid);
  return pid;
end $$;

-- Vote (or change your vote); opt = null takes your vote back.
create or replace function public.vote_poll(pid uuid, opt int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.polls;
begin
  select * into p from public.polls where id = pid;
  if p.id is null or not private.is_member(p.group_id) then
    raise exception 'That poll is not in your group';
  end if;
  if p.closed_at is not null then
    raise exception 'This poll is closed';
  end if;
  if opt is not null and (opt < 0 or opt >= cardinality(p.options)) then
    raise exception 'That option is not in the poll';
  end if;
  insert into public.poll_votes (poll_id, group_id, user_id, option) values (pid, p.group_id, uid, opt)
    on conflict (poll_id, user_id) do update set option = excluded.option, voted_at = now();
end $$;

-- The person who asked (or an admin) closes the poll; the votes stay.
create or replace function public.close_poll(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.polls;
begin
  select * into p from public.polls where id = pid;
  if p.id is null or not private.is_member(p.group_id) then
    raise exception 'That poll is not in your group';
  end if;
  if p.created_by is distinct from uid and not exists (
    select 1 from public.group_members where group_id = p.group_id and user_id = uid and role = 'admin'
  ) then
    raise exception 'Only the person who asked can close it';
  end if;
  update public.polls set closed_at = now() where id = pid and closed_at is null;
end $$;

revoke execute on function public.create_poll(uuid, text, text[]), public.vote_poll(uuid, int), public.close_poll(uuid) from public, anon;
grant execute on function public.create_poll(uuid, text, text[]), public.vote_poll(uuid, int), public.close_poll(uuid) to authenticated;

-- How a poll reads in a notification.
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
    when 'poll' then '📊 ' || coalesce((select po.question from public.polls po where po.id = m.poll_id), 'Poll')
    else private.localize('New message', lang)
  end;
$$;
revoke execute on function private.chat_text(public.messages, text) from public, anon, authenticated;

alter publication supabase_realtime add table public.polls, public.poll_votes;

-- ---------------------------------------------------------------------------------------------------
-- Weekly awards

alter table public.weekly_collages add column awards text check (char_length(awards) <= 1000);

-- "Aman", "Aman & Riya", "Aman, Riya & Kabir" (at most three names).
create or replace function private.name_list(ids uuid[]) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  names text[];
  n int;
begin
  select array_agg(p.name order by t.i) into names
    from unnest(ids[1:3]) with ordinality as t(id, i) join public.profiles p on p.id = t.id;
  n := coalesce(cardinality(names), 0);
  if n = 0 then
    return 'Someone';
  elsif n = 1 then
    return names[1];
  end if;
  return array_to_string(names[1:n - 1], ', ') || ' & ' || names[n];
end $$;

-- The week's awards as lines of text (empty when nothing happened). wk is the Monday.
create or replace function private.week_awards(gid uuid, wk date) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  t0 timestamptz := (wk::timestamp at time zone 'Asia/Kolkata');
  t1 timestamptz := ((wk + 7)::timestamp at time zone 'Asia/Kolkata');
  lines text[] := '{}';
  ids uuid[];
  best int;
begin
  -- 📸 Photo of the week: the daily photo with the most reactions.
  select array_agg(user_id), max(n) into ids, best from (
    select p.user_id, count(r.*)::int n, rank() over (order by count(r.*) desc) rk
      from public.daily_posts p
      join public.reactions r on r.target_kind = 'post' and r.target_id = p.id::text
     where p.group_id = gid and p.day between wk and wk + 6
     group by p.id, p.user_id
  ) x where rk = 1;
  if best > 0 then
    lines := lines || ('📸 Photo of the week: ' || private.name_list(ids) || ' (' || best || case when best = 1 then ' reaction)' else ' reactions)' end);
  end if;

  -- 🔥 Showed up most: days with any of the day's three things done.
  select array_agg(user_id), max(n) into ids, best from (
    select m.user_id, count(*)::int n, rank() over (order by count(*) desc) rk
      from public.group_members m
      cross join generate_series(wk, wk + 6, interval '1 day') d
     where m.group_id = gid and private.active_on(gid, m.user_id, d::date)
     group by m.user_id
  ) x where rk = 1;
  if best > 0 then
    lines := lines || (case when best = 7 then '🔥 Every single day: ' else '🔥 Showed up most: ' end || private.name_list(ids) || ' (' || best || '/7 days)');
  end if;

  -- 🏆 Top scorer: points earned that week (not counting the shop).
  select array_agg(user_id), max(n) into ids, best from (
    select p.user_id, sum(p.points)::int n, rank() over (order by sum(p.points) desc) rk
      from public.points_ledger p
     where p.group_id = gid and p.reason <> 'shop' and p.points > 0 and p.created_at >= t0 and p.created_at < t1
     group by p.user_id
  ) x where rk = 1;
  if best > 0 then
    lines := lines || ('🏆 Top scorer: ' || private.name_list(ids) || ' (' || best || ' pts)');
  end if;

  -- 💬 Chatterbox: most messages sent.
  select array_agg(user_id), max(n) into ids, best from (
    select m.user_id, count(*)::int n, rank() over (order by count(*) desc) rk
      from public.messages m
     where m.group_id = gid and m.user_id is not null and m.kind in ('text', 'photo', 'audio') and m.created_at >= t0 and m.created_at < t1
     group by m.user_id
  ) x where rk = 1;
  if best >= 5 then
    lines := lines || ('💬 Chatterbox: ' || private.name_list(ids) || ' (' || best || ' messages)');
  end if;

  -- 😂 Funniest: most 😂 on their messages (from others).
  select array_agg(user_id), max(n) into ids, best from (
    select m.user_id, count(*)::int n, rank() over (order by count(*) desc) rk
      from public.reactions r
      join public.messages m on r.target_kind = 'message' and r.target_id = m.id::text
     where m.group_id = gid and r.emoji = '😂' and r.user_id <> m.user_id and m.created_at >= t0 and m.created_at < t1
     group by m.user_id
  ) x where rk = 1;
  if best >= 2 then
    lines := lines || ('😂 Funniest: ' || private.name_list(ids) || ' (' || best || ' 😂)');
  end if;

  if cardinality(lines) = 0 then
    return null;
  end if;
  return '🏅 Last week’s awards' || E'\n' || array_to_string(lines, E'\n');
end $$;
revoke execute on function private.name_list(uuid[]), private.week_awards(uuid, date) from public, anon, authenticated;

-- Posting the collage now adds the week's awards under it (and keeps them with the collage).
create or replace function public.finish_collage(gid uuid, wk date, path text, preset int, caption text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c public.weekly_collages;
  mid bigint;
  aw text;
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
  aw := private.week_awards(gid, wk);
  insert into public.messages (group_id, user_id, kind, body, photo_path)
    values (gid, uid, 'photo',
            left(coalesce(nullif(trim(caption), ''), '🖼️ Last week’s collage'), 200) || coalesce(E'\n\n' || aw, ''),
            path)
    returning id into mid;
  update public.weekly_collages
    set status = 'done', photo_path = path, preset = finish_collage.preset, message_id = mid, awards = aw
    where group_id = gid and week_start = wk;
end $$;
