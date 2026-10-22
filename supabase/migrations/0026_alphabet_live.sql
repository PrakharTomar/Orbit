-- V4.12: Alphabet Hunt can be played live, any time (9 random letters, like a Color Hunt grid).
-- Moves are ordinary game entries ('live:<code>:alphabet-live'), which earn no daily points.

alter table public.game_rounds drop constraint game_rounds_game_id_check;
alter table public.game_rounds add constraint game_rounds_game_id_check check (
  game_id in ('color-hunt', 'photo-bingo', 'most-likely', 'caption-it', 'same-shot', 'two-truths', 'hum-it', 'know-me',
              'whose-photo', 'alphabet-live')
  or private.is_party(game_id)
);

create or replace function private.game_label(g text) returns text
language sql immutable set search_path = '' as $$
  select case g
    when 'color-hunt' then 'Color Hunt' when 'photo-bingo' then 'Photo Bingo' when 'most-likely' then 'Most Likely To'
    when 'caption-it' then 'Caption It' when 'same-shot' then 'Same Shot' when 'two-truths' then 'Two Truths and a Lie'
    when 'hum-it' then 'Hum It' when 'know-me' then 'How Well Do You Know Me' when 'whose-photo' then 'Whose Photo?'
    when 'alphabet-live' then 'Alphabet Hunt'
    when 'spy' then 'Spy Among Us' when 'bluff' then 'Bluff' when 'draw-guess' then 'Draw & Guess'
    when 'emoji-charades' then 'Emoji Charades' when 'would-you-rather' then 'Would You Rather'
    when 'word-chain' then 'Word Chain' when 'fastest-finger' then 'Fastest Finger' when 'mind-meld' then 'Mind Meld'
    when 'story' then 'One Sentence Story' when 'secret-majority' then 'Secret Majority'
    when 'likely' then 'Most Likely To' when 'never' then 'Never Have I Ever'
    else g end;
$$;
