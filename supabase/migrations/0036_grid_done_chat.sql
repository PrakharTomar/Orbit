-- Finished photo grids go to the chat, like live games from the Play tab do.
--
-- The daily Photo Bingo and Color Hunt (9 squares) and the weekly Alphabet Hunt (26 letters) only ever
-- showed "Riya has 6/9": nobody could see anyone else's photos. Now, the moment someone fills their last
-- square, a "Riya finished Photo Bingo" card goes to the chat (which notifies the group); it opens their
-- photos. Written by the database, so it happens exactly once even if the app closes straight after.
--
-- For the weekly game, game_day is the Monday of the week; for the daily games it's the day.

alter table public.messages add column game_id text check (char_length(game_id) <= 40);
alter table public.messages add column game_day date;
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'plan', 'voice', 'pledge', 'photo', 'audio', 'round', 'poll', 'grid'));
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
  or (kind = 'grid' and game_id is not null and game_day is not null)
);
-- One card per person per game (per day, or per week for the weekly game).
create unique index messages_grid_once on public.messages (group_id, user_id, game_id, game_day) where kind = 'grid';

create or replace function private.grid_label(g text) returns text
language sql immutable set search_path = '' as $$
  select case g when 'alphabet-hunt' then 'the Alphabet Hunt' else private.game_label(g) end;
$$;

-- Posts the card once a grid is full. (The body is plain text for app versions that don't know the card yet.)
create or replace function private.grid_done() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  filled int;
  wk date;
begin
  if new.photo_path is null or new.photo_path = 'expired' then
    return new;
  end if;
  if new.game_id in ('color-hunt', 'photo-bingo') then
    select count(distinct e.cell) into filled from public.game_entries e
     where e.group_id = new.group_id and e.user_id = new.user_id and e.day = new.day
       and e.game_id = new.game_id and e.photo_path is not null;
    if filled >= 9 then
      insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
      values (new.group_id, new.user_id, 'grid', new.game_id, new.day, 'Finished ' || private.grid_label(new.game_id) || '! 📸')
      on conflict do nothing;
    end if;
  elsif new.game_id = 'alphabet-hunt' then
    wk := new.day - ((extract(isodow from new.day)::int + 6) % 7);
    select count(distinct e.cell) into filled from public.game_entries e
     where e.group_id = new.group_id and e.user_id = new.user_id and e.game_id = 'alphabet-hunt'
       and e.day between wk and wk + 6 and e.photo_path is not null;
    if filled >= 26 then
      insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
      values (new.group_id, new.user_id, 'grid', 'alphabet-hunt', wk, 'Finished the Alphabet Hunt! 📸')
      on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.grid_done() from public, anon, authenticated;
create trigger grid_done after insert or update on public.game_entries
  for each row execute function private.grid_done();

-- How the card reads in a notification.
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
    when 'grid' then private.localize('Finished ' || private.grid_label(m.game_id) || '! Tap to see the photos 📸', lang)
    else private.localize('New message', lang)
  end;
$$;
revoke execute on function private.chat_text(public.messages, text) from public, anon, authenticated;

insert into private.push_phrases (ord, pattern, hinglish) values
  (41, '^Finished (.+)! Tap to see the photos 📸$', '\1 complete kar liya! Photos dekhne ke liye tap karo 📸')
on conflict (ord) do nothing;

-- Grids already finished today (and this week's Alphabet Hunt) get their card now.
insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
select e.group_id, e.user_id, 'grid', e.game_id, e.day, 'Finished ' || private.grid_label(e.game_id) || '! 📸'
  from public.game_entries e
 where e.game_id in ('color-hunt', 'photo-bingo') and e.day = public.today_ist() and e.photo_path is not null
 group by e.group_id, e.user_id, e.game_id, e.day
having count(distinct e.cell) >= 9
on conflict do nothing;
insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
select e.group_id, e.user_id, 'grid', 'alphabet-hunt', w.wk, 'Finished the Alphabet Hunt! 📸'
  from public.game_entries e
 cross join (select public.today_ist() - ((extract(isodow from public.today_ist())::int + 6) % 7) as wk) w
 where e.game_id = 'alphabet-hunt' and e.day between w.wk and w.wk + 6 and e.photo_path is not null
 group by e.group_id, e.user_id, w.wk
having count(distinct e.cell) >= 26
on conflict do nothing;
