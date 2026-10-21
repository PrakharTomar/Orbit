-- V4.10: party games, and the group bucket list.
--
-- PARTY GAMES are played as live rounds ("sessions"): someone starts one, friends join from the chat card,
-- the host sets it up and starts. A session is a run of matches (a Spy game, a Bluff question, a story...),
-- each made of steps (give a clue, vote, reveal...). The host keeps going until they end it; the app adds
-- up a leaderboard as it goes and posts the final standings to the chat.
--
-- The database is the referee:
--   * every move is a row in party_moves, written only through party_move(), and can never be changed;
--   * a move is stamped with the match and step it was made in (and, for Fastest Finger guesses, how many
--     hints had been given), so nobody can claim they answered earlier than they did;
--   * moves are read only through party_state(), which hides what you're not allowed to see yet: e.g.
--     answers stay sealed until the step closes, votes until the match is revealed, Word Chain clues are
--     seen only by the person they were given to, and a story writer sees only the sentence before theirs;
--   * a step closes when everyone it's waiting for has moved, when its timer runs out (anyone's phone can
--     then move the game on, so one person dropping out never stalls it), or when the host skips ahead.
-- The order of steps is worked out by the app (the same code on every phone), and the database checks
-- each move against the current step.
--
-- BUCKET LIST: things the group wants to do together. Anyone adds an item; ticking it off needs a photo,
-- which also goes to the group chat.

-- ---------------------------------------------------------------------------
-- Which games exist
-- ---------------------------------------------------------------------------

create or replace function private.is_party(g text) returns boolean
language sql immutable set search_path = '' as $$
  select g in ('spy', 'bluff', 'draw-guess', 'emoji-charades', 'would-you-rather', 'word-chain', 'fastest-finger',
               'mind-meld', 'story', 'secret-majority');
$$;

alter table public.game_rounds drop constraint game_rounds_game_id_check;
alter table public.game_rounds add constraint game_rounds_game_id_check check (
  game_id in ('color-hunt', 'photo-bingo', 'most-likely', 'caption-it', 'same-shot', 'two-truths', 'hum-it', 'know-me', 'whose-photo')
  or private.is_party(game_id)
);

create or replace function private.game_label(g text) returns text
language sql immutable set search_path = '' as $$
  select case g
    when 'color-hunt' then 'Color Hunt' when 'photo-bingo' then 'Photo Bingo' when 'most-likely' then 'Most Likely To'
    when 'caption-it' then 'Caption It' when 'same-shot' then 'Same Shot' when 'two-truths' then 'Two Truths and a Lie'
    when 'hum-it' then 'Hum It' when 'know-me' then 'How Well Do You Know Me' when 'whose-photo' then 'Whose Photo?'
    when 'spy' then 'Spy Among Us' when 'bluff' then 'Bluff' when 'draw-guess' then 'Draw & Guess'
    when 'emoji-charades' then 'Emoji Charades' when 'would-you-rather' then 'Would You Rather'
    when 'word-chain' then 'Word Chain' when 'fastest-finger' then 'Fastest Finger' when 'mind-meld' then 'Mind Meld'
    when 'story' then 'One Sentence Story' when 'secret-majority' then 'Secret Majority'
    else g end;
$$;

-- ---------------------------------------------------------------------------
-- Session state (on the round) and moves
-- ---------------------------------------------------------------------------

alter table public.game_rounds
  add column settings jsonb not null default '{}',   -- chosen by the host in the lobby: rounds, timer, category...
  add column match int not null default 0,           -- which match of the session (1, 2, ...)
  add column step int not null default 0,            -- which step of the session (always goes up)
  add column step_kind text check (char_length(step_kind) <= 20),
  add column step_users uuid[] not null default '{}', -- who this step is waiting for
  add column turn_user uuid,                         -- whose turn it is (Word Chain, Story, Fastest Finger's hint giver)
  add column step_data jsonb not null default '{}',  -- anything else the app needs about the step (e.g. who gives clues to whom)
  add column step_ends_at timestamptz,               -- when the step's timer runs out (null: no timer)
  add column version int not null default 0;         -- goes up with every move, so phones know to refresh

create table public.party_moves (
  id bigint generated always as identity primary key,
  round_id uuid not null references public.game_rounds (id) on delete cascade,
  match int not null,
  step int not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (char_length(kind) <= 20),
  target uuid,           -- who it's about: a vote, a guess at someone's drawing, the next person in the chain
  value text,            -- the clue, answer, sentence, drawing...
  num int,               -- a number: predicted votes, the hint number a guess was made after...
  created_at timestamptz not null default now()
);
create index party_moves_round_idx on public.party_moves (round_id, match, step);
-- One move of each kind per step (and per person it's about). Fastest Finger hints are the exception.
create unique index party_moves_once on public.party_moves
  (round_id, match, step, user_id, kind, coalesce(target, '00000000-0000-0000-0000-000000000000'::uuid))
  where kind <> 'hint';

alter table public.party_moves enable row level security;
-- No policies: moves are written by party_move() and read through party_state() only.

-- Spy Among Us: each match's secret words. Read only through party_state().
create table public.round_words (
  round_id uuid not null references public.game_rounds (id) on delete cascade,
  match int not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  word text check (char_length(word) <= 40),
  role text not null check (role in ('crowd', 'spy', 'moderator')),
  primary key (round_id, match, user_id)
);
alter table public.round_words enable row level security;

-- Word pairs for Spy Among Us: different things that are very easy to confuse.
create table private.spy_pairs (a text not null, b text not null);
insert into private.spy_pairs (a, b) values
  ('Metro', 'Train'), ('Chai', 'Coffee'), ('Samosa', 'Kachori'), ('Gulab Jamun', 'Rasgulla'), ('Zomato', 'Swiggy'),
  ('Ola', 'Uber'), ('Biryani', 'Pulao'), ('Dosa', 'Uttapam'), ('Lassi', 'Chaas'), ('Jalebi', 'Imarti'),
  ('Momos', 'Dim sum'), ('Paneer', 'Tofu'), ('Auto rickshaw', 'E-rickshaw'), ('Scooty', 'Bike'), ('Lift', 'Escalator'),
  ('Earphones', 'Headphones'), ('Sunglasses', 'Spectacles'), ('Kurta', 'Sherwani'), ('Saree', 'Lehenga'),
  ('Wedding', 'Engagement'), ('Birthday party', 'Farewell party'), ('Netflix', 'Prime Video'), ('WhatsApp', 'Telegram'),
  ('Instagram', 'Snapchat'), ('Pen', 'Pencil'), ('Gym', 'Yoga class'), ('Mall', 'Sarojini market'),
  ('Cinema hall', 'Theatre play'), ('Doctor', 'Dentist'), ('Teacher', 'Tuition sir'), ('Laptop', 'Tablet'),
  ('Cricket', 'Gully cricket'), ('Holi', 'Diwali'), ('Mango', 'Papaya'), ('Parle-G', 'Marie biscuit'), ('Maggi', 'Pasta'),
  ('Pani puri', 'Dahi puri'), ('Rajma chawal', 'Chole chawal'), ('Goa trip', 'Manali trip'),
  ('India Gate', 'Gateway of India'), ('Hostel', 'PG'), ('Exam', 'Viva'), ('Internship', 'Job interview'),
  ('Selfie', 'Group photo'), ('Ice cream', 'Kulfi'), ('Pizza', 'Garlic bread'), ('Thali', 'Buffet'), ('Umbrella', 'Raincoat'),
  ('Rickshaw', 'Tonga'), ('Bournvita', 'Horlicks'), ('Pav bhaji', 'Vada pav'), ('Lucknow', 'Kanpur'), ('Shimla', 'Mussoorie'),
  ('Ludo', 'Snakes and ladders'), ('Carrom', 'Pool'), ('Badminton', 'Tennis'), ('Swimming pool', 'Water park'),
  ('Library', 'Bookshop'), ('Hospital', 'Clinic'), ('Bank', 'ATM'), ('Fridge', 'Freezer'), ('Cooler', 'AC'),
  ('Mehendi', 'Haldi'), ('Rakhi', 'Bhai Dooj'), ('Dhaba', 'Food court'), ('Train ticket', 'Flight ticket');

-- What each step lets you do: '<game>/<step kind>' -> the kinds of move allowed.
create or replace function private.party_kinds(g text, sk text) returns text[]
language sql immutable set search_path = '' as $$
  select case g || '/' || coalesce(sk, '')
    when 'spy/clue1' then array['clue']
    when 'spy/clue2' then array['clue', 'vote']
    when 'spy/clue3' then array['clue', 'vote']
    when 'spy/vote' then array['vote']
    when 'bluff/write' then array['fake']
    when 'bluff/pick' then array['pick']
    when 'draw-guess/draw' then array['word', 'drawing']
    when 'draw-guess/guess' then array['guess']
    when 'draw-guess/reveal' then array['accept']
    when 'emoji-charades/make' then array['title', 'emojis']
    when 'emoji-charades/guess' then array['guess']
    when 'emoji-charades/reveal' then array['accept']
    when 'would-you-rather/answer' then array['pick']
    when 'word-chain/start' then array['word']
    when 'word-chain/clue' then array['clue']
    when 'word-chain/guess' then array['lock', 'more']
    when 'fastest-finger/word' then array['word']
    when 'fastest-finger/hints' then array['hint', 'guess']
    when 'mind-meld/prompt' then array['prompt']
    when 'mind-meld/answer' then array['word']
    when 'story/write' then array['sentence']
    when 'secret-majority/question' then array['question']
    when 'secret-majority/predict' then array['predict']
    when 'secret-majority/vote' then array['vote']
    else array[]::text[] end;
$$;

-- When others may see a move:
--   now       straight away
--   step      once the step it was made in is over (sealed answers)
--   match     once the match is revealed (votes, guesses, secret words)
--   audience  straight away to the person it was given to (target), everyone else at the reveal
create or replace function private.party_reveal(g text, k text) returns text
language sql immutable set search_path = '' as $$
  select case
    when k in ('hint', 'more', 'prompt', 'question', 'accept') then 'now'
    when g = 'spy' and k = 'clue' then 'step'
    when g = 'bluff' and k = 'fake' then 'step'
    when g in ('draw-guess', 'emoji-charades') and k in ('drawing', 'emojis') then 'step'
    when g = 'would-you-rather' and k = 'pick' then 'step'
    when g = 'mind-meld' and k = 'word' then 'step'
    when g = 'secret-majority' and k = 'vote' then 'step'
    when g = 'word-chain' and k = 'clue' then 'audience'
    else 'match' end;
$$;

create or replace function private.round_player(rid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.round_players where round_id = rid and user_id = uid);
$$;

-- The host (who started it) or a group admin.
create or replace function private.round_host(r public.game_rounds, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.started_by = uid
      or exists (select 1 from public.group_members where group_id = r.group_id and user_id = uid and role = 'admin');
$$;

-- Moves the session on to a step. `spec` (from the app): {match, step, kind, users[], seconds, turn, data, notify}.
create or replace function private.set_step(rid uuid, spec jsonb, uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.game_rounds;
  us uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(spec -> 'users', '[]')) x), '{}');
  secs int := nullif(spec ->> 'seconds', '')::int;
  turn uuid := nullif(spec ->> 'turn', '')::uuid;
  m int := (spec ->> 'match')::int;
  s int := (spec ->> 'step')::int;
  k text := spec ->> 'kind';
  told uuid[];
begin
  select * into r from public.game_rounds where id = rid;
  if m is null or s is null or k is null or m < r.match or s <= r.step or m > r.match + 1 then
    raise exception 'That is not the next step';
  end if;
  if exists (select 1 from unnest(us) u where not private.round_player(rid, u))
     or (turn is not null and not private.round_player(rid, turn)) then
    raise exception 'Only players can take part';
  end if;
  if secs is not null and (secs < 5 or secs > 900) then
    raise exception 'Timers run from 5 seconds to 15 minutes';
  end if;
  if length(coalesce(spec -> 'data', '{}')::text) > 500 then
    raise exception 'Bad step';
  end if;
  update public.game_rounds
     set match = m, step = s, step_kind = k, step_users = us, turn_user = turn, step_data = coalesce(spec -> 'data', '{}'),
         step_ends_at = case when secs is null then null else now() + make_interval(secs => secs) end,
         version = version + 1
   where id = rid;
  if coalesce((spec ->> 'notify')::boolean, false) then
    select array_agg(u) into told from unnest(us || coalesce(array[turn], '{}')) u where u <> uid;
    if coalesce(array_length(told, 1), 0) > 0 then
      perform private.push_to(told, '✍️ Your turn in ' || private.game_label(r.game_id), 'Open Orbit and play.',
        jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', r.group_id));
    end if;
  end if;
end $$;
revoke execute on function private.set_step(uuid, jsonb, uuid), private.round_player(uuid, uuid),
  private.round_host(public.game_rounds, uuid) from public, anon, authenticated;

insert into private.push_phrases (ord, pattern, hinglish) values
  (40, '^✍️ Your turn in (.+)$', '✍️ \1 mein tumhari baari');

-- Party games start with begin_party (with the host's settings), not begin_round.
create or replace function public.begin_party(rid uuid, s jsonb, first jsonb) returns void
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
  if not private.is_party(r.game_id) then
    raise exception 'Not a party game';
  end if;
  if r.status <> 'lobby' then
    return;
  end if;
  select array_agg(user_id) into others from public.round_players where round_id = rid and user_id <> uid;
  if coalesce(array_length(others, 1), 0) < 1 then
    raise exception 'Wait for at least one friend to join';
  end if;
  if r.game_id = 'spy' and array_length(others, 1) < 2 then
    raise exception 'Spy Among Us needs at least 3 players';
  end if;
  if s is null or jsonb_typeof(s) <> 'object' or length(s::text) > 2000 then
    raise exception 'Bad settings';
  end if;
  update public.game_rounds set status = 'playing', started_at = now(), settings = s where id = rid;
  perform private.set_step(rid, first, uid);
  perform private.push_to(others, '🎮 ' || private.game_label(r.game_id) || ' is on!', 'Open Orbit and play.',
    jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', r.group_id));
end $$;

-- The old start keeps working for daily games only.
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
  if private.is_party(r.game_id) then
    raise exception 'Party games start with begin_party';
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

-- Move on from step (fm, fs) to `next`. Anyone playing can do it once the step is over (everyone it was
-- waiting for has moved, or its timer ran out); the host (or a group admin), or the person whose turn it is,
-- can also move on early, e.g. to skip someone who has gone quiet or to start the next match.
create or replace function public.party_advance(rid uuid, fm int, fs int, next jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  complete boolean;
begin
  select * into r from public.game_rounds where id = rid for update;
  if r.id is null or not private.round_player(rid, uid) then
    raise exception 'You are not in that game';
  end if;
  if r.status <> 'playing' or r.match <> fm or r.step <> fs then
    return false; -- someone else already moved it on
  end if;
  complete := cardinality(r.step_users) > 0 and not exists (
    select 1 from unnest(r.step_users) u
     where not exists (select 1 from public.party_moves p where p.round_id = rid and p.match = r.match and p.step = r.step and p.user_id = u)
  );
  if not (complete or (r.step_ends_at is not null and now() >= r.step_ends_at)
          or private.round_host(r, uid) or r.turn_user is not distinct from uid) then
    raise exception 'Still waiting for others';
  end if;
  perform private.set_step(rid, next, uid);
  return true;
end $$;

-- Make a move in the current step.
create or replace function public.party_move(rid uuid, kind text, val text, tgt uuid, n int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  hints int;
  num int := n;
begin
  select * into r from public.game_rounds where id = rid;
  if r.id is null or not private.round_player(rid, uid) then
    raise exception 'You are not in that game';
  end if;
  if r.status <> 'playing' then
    raise exception 'That game is not on';
  end if;
  if not (kind = any (private.party_kinds(r.game_id, r.step_kind))) then
    raise exception 'You can''t do that right now';
  end if;
  if not (uid = any (r.step_users) or r.turn_user is not distinct from uid or r.step_kind = 'reveal') then
    raise exception 'It''s not your turn';
  end if;
  if r.step_ends_at is not null and now() > r.step_ends_at + interval '3 seconds' then
    raise exception 'Time''s up';
  end if;
  if char_length(val) > (case when kind = 'drawing' then 30000 else 400 end) then
    raise exception 'That''s too long';
  end if;
  if tgt is not null and not private.round_player(rid, tgt) then
    raise exception 'They are not in this game';
  end if;
  if tgt = uid and kind in ('vote', 'guess', 'pick', 'accept') then
    raise exception 'Not yourself!';
  end if;
  -- One answer per step in Spy (a clue or a vote) and Word Chain (lock it or ask for another clue).
  if r.game_id in ('spy', 'word-chain') and exists (
    select 1 from public.party_moves p where p.round_id = rid and p.match = r.match and p.step = r.step and p.user_id = uid
  ) then
    raise exception 'Already locked in';
  end if;
  if r.game_id = 'spy' then
    if not exists (select 1 from public.round_words w where w.round_id = rid and w.match = r.match and w.user_id = uid and w.role <> 'moderator') then
      raise exception 'You are not playing this game';
    end if;
    if exists (select 1 from public.party_moves p where p.round_id = rid and p.match = r.match and p.user_id = uid and p.kind = 'vote') then
      raise exception 'You have already voted';
    end if;
    if kind = 'vote' and (tgt is null or not exists (
      select 1 from public.round_words w where w.round_id = rid and w.match = r.match and w.user_id = tgt and w.role <> 'moderator'
    )) then
      raise exception 'Vote for someone playing';
    end if;
    if kind = 'vote' then
      num := case r.step_kind when 'clue2' then 1 when 'clue3' then 2 else 3 end; -- voted after clue round 1, 2 or 3
    end if;
  end if;
  if r.game_id = 'word-chain' then
    if kind = 'clue' then
      if tgt is null then
        raise exception 'Who is the clue for?';
      end if;
      select count(*) into hints from public.party_moves p
       where p.round_id = rid and p.match = r.match and p.kind = 'clue' and p.user_id = uid and p.target = tgt;
      if hints >= 3 then
        raise exception 'That''s 3 clues already';
      end if;
      num := hints + 1;
    elsif kind = 'lock' then
      -- stamped with how many clues you had been given
      select count(*) into num from public.party_moves p where p.round_id = rid and p.match = r.match and p.kind = 'clue' and p.target = uid;
    end if;
  end if;
  if r.game_id = 'fastest-finger' then
    select count(*) into hints from public.party_moves p where p.round_id = rid and p.match = r.match and p.kind = 'hint';
    if kind = 'hint' then
      if r.turn_user is distinct from uid then
        raise exception 'Only the hint giver gives hints';
      end if;
      if hints >= 10 then
        raise exception 'That''s 10 hints already';
      end if;
      num := hints + 1;
    elsif kind = 'guess' then
      if uid = r.turn_user then
        raise exception 'You know the word!';
      end if;
      if hints = 0 then
        raise exception 'Wait for the first hint';
      end if;
      num := hints; -- the guess is stamped with how many hints you had seen
    end if;
  end if;
  if kind = 'accept' and not exists (
    select 1 from public.party_moves p
     where p.round_id = rid and p.match = r.match and p.kind = 'guess' and p.user_id = tgt and p.target = uid
  ) then
    raise exception 'Only the person who made it can accept a guess';
  end if;
  insert into public.party_moves (round_id, match, step, user_id, kind, target, value, num)
    values (rid, r.match, r.step, uid, kind, tgt, val, num);
  update public.game_rounds set version = version + 1 where id = rid;
exception when unique_violation then
  raise exception 'Already locked in';
end $$;

-- Spy Among Us: set up the words for the next match, then the first clue round begins.
--   Orbit's words (crowd and odd null): a random pair, one random spy. Only the host does this.
--   A moderator (the caller) types both words and picks the spy or spies; they sit this match out.
create or replace function public.spy_setup(rid uuid, crowd text, odd text, spies uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  players uuid[];
  spy uuid;
  a text;
  b text;
  secs int;
begin
  select * into r from public.game_rounds where id = rid for update;
  if r.id is null or not private.round_player(rid, uid) then
    raise exception 'You are not in that game';
  end if;
  if r.game_id <> 'spy' or r.status <> 'playing' or r.step_kind <> 'setup' then
    raise exception 'Not time to pick words';
  end if;
  if exists (select 1 from public.round_words where round_id = rid and match = r.match) then
    raise exception 'Words are already picked';
  end if;
  select array_agg(user_id order by joined_at) into players from public.round_players where round_id = rid;
  if crowd is null then
    if not private.round_host(r, uid) then
      raise exception 'Only the host can deal Orbit''s words';
    end if;
    -- A pair not used yet this session (if there's one left).
    select p.a, p.b into a, b from private.spy_pairs p
     order by exists (select 1 from public.round_words w where w.round_id = rid and w.word in (p.a, p.b)), random()
     limit 1;
    if random() < 0.5 then
      select b, a into a, b;
    end if;
    spy := players[1 + floor(random() * array_length(players, 1))::int];
    insert into public.round_words (round_id, match, user_id, word, role)
      select rid, r.match, u, case when u = spy then b else a end, case when u = spy then 'spy' else 'crowd' end
        from unnest(players) u;
  else
    crowd := btrim(crowd);
    odd := btrim(odd);
    if crowd = '' or odd = '' or char_length(crowd) > 40 or char_length(odd) > 40 or lower(crowd) = lower(odd) then
      raise exception 'Type two different words';
    end if;
    if coalesce(cardinality(spies), 0) < 1 or uid = any (spies) or exists (select 1 from unnest(spies) s where not (s = any (players))) then
      raise exception 'Pick who gets the odd word';
    end if;
    if cardinality(players) - 1 - cardinality(spies) < 2 then
      raise exception 'At least two players need the main word';
    end if;
    insert into public.round_words (round_id, match, user_id, word, role)
      select rid, r.match, u,
             case when u = uid then null when u = any (spies) then odd else crowd end,
             case when u = uid then 'moderator' when u = any (spies) then 'spy' else 'crowd' end
        from unnest(players) u;
  end if;
  secs := nullif(r.settings ->> 'timer', '')::int;
  perform private.set_step(rid, jsonb_build_object(
    'match', r.match, 'step', r.step + 1, 'kind', 'clue1', 'seconds', secs,
    'data', jsonb_build_object('round', 1, 'base', r.step + 1), -- clue round n is step base + n - 1
    'users', (select jsonb_agg(w.user_id) from public.round_words w where w.round_id = rid and w.match = r.match and w.role <> 'moderator')
  ), uid);
end $$;

-- Everything you may see in a session, in one go.
create or replace function public.party_state(rid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  over boolean;
begin
  select * into r from public.game_rounds where id = rid;
  if r.id is null or not private.is_member(r.group_id) then
    return null;
  end if;
  over := r.status = 'done';
  return jsonb_build_object(
    'now', now(),
    'round', jsonb_build_object(
      'status', r.status, 'settings', r.settings, 'match', r.match, 'step', r.step, 'kind', r.step_kind,
      'users', to_jsonb(r.step_users), 'turn', r.turn_user, 'data', r.step_data, 'endsAt', r.step_ends_at, 'version', r.version),
    'moves', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'match', p.match, 'step', p.step, 'user', p.user_id, 'kind', p.kind, 'at', p.created_at,
          'hidden', not v.ok,
          'target', case when v.ok then p.target end,
          'value', case when v.ok then p.value end,
          'num', case when v.ok then p.num end) order by p.id)
        from public.party_moves p
        cross join lateral (
          select p.user_id = uid or over or case private.party_reveal(r.game_id, p.kind)
            when 'now' then true
            when 'step' then (p.match, p.step) < (r.match, r.step)
            when 'audience' then p.target = uid or p.match < r.match or (p.match = r.match and r.step_kind = 'reveal')
            else p.match < r.match or (p.match = r.match and r.step_kind = 'reveal')
          end as ok
        ) v
       where p.round_id = rid
    ), '[]'),
    -- Spy words: your own straight away (not whether you're the spy); everyone's once the match is revealed
    -- (or straight away if you're its moderator).
    'words', coalesce((
      select jsonb_agg(jsonb_build_object('match', w.match, 'user', w.user_id, 'word', w.word,
          'role', case when over or w.match < r.match or (w.match = r.match and r.step_kind = 'reveal') or mod.ok then w.role
                       when w.role = 'moderator' then 'moderator' else null end))
        from public.round_words w
        cross join lateral (
          select exists (select 1 from public.round_words m where m.round_id = rid and m.match = w.match and m.user_id = uid and m.role = 'moderator') as ok
        ) mod
       where w.round_id = rid
         and (w.user_id = uid or w.role = 'moderator' or over or w.match < r.match or (w.match = r.match and r.step_kind = 'reveal') or mod.ok)
    ), '[]'),
    -- One Sentence Story: the writer whose turn it is sees the latest sentence, and only that one.
    'prompt', case when r.game_id = 'story' and r.step_kind = 'write' and uid = any (r.step_users) then (
      select p.value from public.party_moves p
       where p.round_id = rid and p.match = r.match and p.kind = 'sentence'
       order by p.step desc limit 1) end
  );
end $$;

revoke execute on function public.begin_party(uuid, jsonb, jsonb), public.party_advance(uuid, int, int, jsonb),
  public.party_move(uuid, text, text, uuid, int), public.spy_setup(uuid, text, text, uuid[]), public.party_state(uuid)
  from public, anon;
grant execute on function public.begin_party(uuid, jsonb, jsonb), public.party_advance(uuid, int, int, jsonb),
  public.party_move(uuid, text, text, uuid, int), public.spy_setup(uuid, text, text, uuid[]), public.party_state(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Bucket list
-- ---------------------------------------------------------------------------

create table public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  photo_path text check (char_length(photo_path) <= 200),
  check ((done_at is null) = (photo_path is null))
);
create index bucket_items_group_idx on public.bucket_items (group_id, created_at desc);

alter table public.bucket_items enable row level security;
create policy "members see the bucket list" on public.bucket_items for select to authenticated
  using (private.is_member(group_id));
create policy "members add to the bucket list" on public.bucket_items for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(group_id) and done_at is null and photo_path is null);
create policy "remove your own open item" on public.bucket_items for delete to authenticated
  using (
    done_at is null and private.is_member(group_id)
    and (created_by = (select auth.uid())
      or exists (select 1 from public.group_members m where m.group_id = bucket_items.group_id and m.user_id = (select auth.uid()) and m.role = 'admin'))
  );
grant select, insert, delete on public.bucket_items to authenticated;

-- Tick an item off with a photo (already uploaded to your folder). The photo goes to the chat too.
create or replace function public.complete_bucket_item(bid uuid, path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bucket_items;
begin
  select * into b from public.bucket_items where id = bid for update;
  if b.id is null or not private.is_member(b.group_id) then
    raise exception 'That item is not in your group';
  end if;
  if b.done_at is not null then
    raise exception 'Already ticked off';
  end if;
  if path is null or path not like b.group_id::text || '/' || uid::text || '/%' or char_length(path) > 200 then
    raise exception 'Add a photo to tick it off';
  end if;
  update public.bucket_items set done_at = now(), done_by = uid, photo_path = path where id = bid;
  insert into public.messages (group_id, user_id, kind, body, photo_path)
    values (b.group_id, uid, 'photo', '✅ Bucket list: ' || b.title, path);
end $$;
revoke execute on function public.complete_bucket_item(uuid, text) from public, anon;
grant execute on function public.complete_bucket_item(uuid, text) to authenticated;

-- Bucket list photos are kept for a year, like chat photos.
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
    where p.photo_path <> 'expired' and p.day < public.today_ist() - 365)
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

create or replace function public.mark_expired(photo_paths text[], voice_paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.game_entries set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.daily_posts set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.plan_photos set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.voice_notes set audio_path = 'expired' where audio_path = any (voice_paths);
  update public.game_entries set value = 'expired' where value = any (voice_paths);
  update public.messages set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.messages set audio_path = 'expired' where audio_path = any (voice_paths);
  update public.bucket_items set photo_path = 'expired' where photo_path = any (photo_paths);
end $$;

alter publication supabase_realtime add table public.bucket_items;
