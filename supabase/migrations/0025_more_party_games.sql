-- V4.11: two more party games, and a speed bonus in Fastest Finger.
--
-- Most Likely To (live): pick 10, 15 or 20 prompts; each round everyone votes for the friend who fits
--   best (votes sealed until everyone has voted). Whoever gets the most votes takes the title.
-- Never Have I Ever: each round a statement; everyone secretly answers "I have" or "Never", and guesses
--   how many of the group have. Answers show together (or, if the host chose anonymous, only the count:
--   then nobody, not even through the app's data, can see who answered what).
-- Fastest Finger: a guess is now also stamped with how long after the latest hint it was locked, so
--   quick fingers earn a bonus. (The word now comes from the app; the hint giver only gives hints.)

create or replace function private.is_party(g text) returns boolean
language sql immutable set search_path = '' as $$
  select g in ('spy', 'bluff', 'draw-guess', 'emoji-charades', 'would-you-rather', 'word-chain', 'fastest-finger',
               'mind-meld', 'story', 'secret-majority', 'likely', 'never');
$$;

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
    when 'likely' then 'Most Likely To' when 'never' then 'Never Have I Ever'
    else g end;
$$;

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
    when 'likely/vote' then array['vote']
    when 'never/answer' then array['answer']
    else array[]::text[] end;
$$;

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
    when g = 'likely' and k = 'vote' then 'step'
    when g = 'never' and k = 'answer' then 'step'
    when g = 'word-chain' and k = 'clue' then 'audience'
    else 'match' end;
$$;

-- How long after the latest hint a Fastest Finger guess was locked (milliseconds), stamped by the database.
alter table public.party_moves add column ms int;

create or replace function public.party_move(rid uuid, kind text, val text, tgt uuid, n int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.game_rounds;
  hints int;
  num int := n;
  ms int;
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
      -- and how long after the latest hint you locked it (for the speed bonus)
      select (extract(epoch from now() - max(p.created_at)) * 1000)::int into ms
        from public.party_moves p where p.round_id = rid and p.match = r.match and p.kind = 'hint';
    end if;
  end if;
  if kind = 'accept' and not exists (
    select 1 from public.party_moves p
     where p.round_id = rid and p.match = r.match and p.kind = 'guess' and p.user_id = tgt and p.target = uid
  ) then
    raise exception 'Only the person who made it can accept a guess';
  end if;
  if r.game_id = 'never' and kind = 'answer' and (val not in ('have', 'never') or num is null or num < 0 or num > 15) then
    raise exception 'Pick an answer and a number';
  end if;
  insert into public.party_moves (round_id, match, step, user_id, kind, target, value, num, ms)
    values (rid, r.match, r.step, uid, kind, tgt, val, num, ms);
  update public.game_rounds set version = version + 1 where id = rid;
exception when unique_violation then
  raise exception 'Already locked in';
end $$;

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
          'value', case when v.ok and not v.anon then p.value end,
          'num', case when v.ok then p.num end,
          'ms', case when v.ok then p.ms end) order by p.id)
        from public.party_moves p
        cross join lateral (
          select p.user_id = uid or over or case private.party_reveal(r.game_id, p.kind)
            when 'now' then true
            when 'step' then (p.match, p.step) < (r.match, r.step)
            when 'audience' then p.target = uid or p.match < r.match or (p.match = r.match and r.step_kind = 'reveal')
            else p.match < r.match or (p.match = r.match and r.step_kind = 'reveal')
          end as ok,
          -- Never Have I Ever played anonymously: nobody ever sees who answered what, only the count.
          (r.game_id = 'never' and p.kind = 'answer' and p.user_id <> uid and r.settings ->> 'names' = 'hidden') as anon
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
    -- Never Have I Ever: per round, how many said "I have" (once that round's answers are out).
    'tally', case when r.game_id = 'never' then coalesce((
      select jsonb_object_agg(t.match::text, jsonb_build_object('have', t.have, 'total', t.total))
        from (
          select p.match, count(*) filter (where p.value = 'have') as have, count(*) as total
            from public.party_moves p
           where p.round_id = rid and p.kind = 'answer'
             and (over or (p.match, p.step) < (r.match, r.step))
           group by p.match
        ) t
    ), '{}') end,
    -- One Sentence Story: the writer whose turn it is sees the latest sentence, and only that one.
    'prompt', case when r.game_id = 'story' and r.step_kind = 'write' and uid = any (r.step_users) then (
      select p.value from public.party_moves p
       where p.round_id = rid and p.match = r.match and p.kind = 'sentence'
       order by p.step desc limit 1) end
  );
end $$;

