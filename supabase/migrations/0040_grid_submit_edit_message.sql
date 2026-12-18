-- 1) Photo grids are sent on purpose. Filling the last square used to post the chat card straight away;
--    now the person reviews the grid and taps "Send to chat" (public.submit_grid).
-- 2) Text messages can be edited by their author for 15 minutes (messages.edited_at, public.edit_message).

-- The trigger stays (so nothing else changes) but no longer posts anything.
create or replace function private.grid_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  return new;
end $$;
revoke execute on function private.grid_done() from public, anon, authenticated;

-- Posts the finished-grid card, once. Daily games: d is the day. Alphabet Hunt: d is any day of the week.
create or replace function public.submit_grid(gid uuid, game text, d date)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  filled int;
  wk date;
  n int;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'not a member of this group';
  end if;
  if game in ('color-hunt', 'photo-bingo') then
    select count(distinct e.cell) into filled from public.game_entries e
     where e.group_id = gid and e.user_id = uid and e.day = d and e.game_id = game
       and e.photo_path is not null and e.photo_path <> 'expired';
    if filled < 9 then
      raise exception 'the grid is not finished yet';
    end if;
    insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
    values (gid, uid, 'grid', game, d, 'Finished ' || private.grid_label(game) || '! 📸')
    on conflict do nothing;
  elsif game = 'alphabet-hunt' then
    wk := d - ((extract(isodow from d)::int + 6) % 7);
    select count(distinct e.cell) into filled from public.game_entries e
     where e.group_id = gid and e.user_id = uid and e.game_id = 'alphabet-hunt'
       and e.day between wk and wk + 6 and e.photo_path is not null and e.photo_path <> 'expired';
    if filled < 26 then
      raise exception 'the grid is not finished yet';
    end if;
    insert into public.messages (group_id, user_id, kind, game_id, game_day, body)
    values (gid, uid, 'grid', 'alphabet-hunt', wk, 'Finished the Alphabet Hunt! 📸')
    on conflict do nothing;
  else
    raise exception 'not a photo grid game';
  end if;
  get diagnostics n = row_count;
  return n > 0; -- false: it was already sent
end $$;
revoke execute on function public.submit_grid(uuid, text, date) from public, anon;
grant execute on function public.submit_grid(uuid, text, date) to authenticated;

-- Editing a text message.
alter table public.messages add column edited_at timestamptz;

create or replace function public.edit_message(mid bigint, new_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text := btrim(coalesce(new_body, ''));
  m public.messages;
begin
  if char_length(t) < 1 or char_length(t) > 2000 then
    raise exception 'a message needs 1 to 2000 characters';
  end if;
  select * into m from public.messages where id = mid;
  if not found or m.user_id is distinct from (select auth.uid()) then
    raise exception 'you can only edit your own messages';
  end if;
  if m.kind <> 'text' then
    raise exception 'only text messages can be edited';
  end if;
  if m.created_at < now() - interval '15 minutes' then
    raise exception 'messages can be edited for 15 minutes';
  end if;
  if t <> m.body then
    update public.messages set body = t, edited_at = now() where id = mid;
  end if;
end $$;
revoke execute on function public.edit_message(bigint, text) from public, anon;
grant execute on function public.edit_message(bigint, text) to authenticated;
