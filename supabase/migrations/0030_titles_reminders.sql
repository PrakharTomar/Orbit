-- V5.4: a new set of titles with their own prices, and cancelling group reminders.
--
-- Titles: the old eight are retired and everyone's titles are cleared (people buy again from the new
-- list). Each title now has its own price, from 30 to 250 points. The app asks before buying.
-- Reminders: the person who set a reminder could already remove it; group admins can now too.

delete from public.member_titles;
alter table public.member_titles drop constraint member_titles_title_check;

create or replace function private.title_price(t text) returns int
language sql immutable set search_path = '' as $$
  select case t
    when 'Chai Sommelier' then 30 when 'Night Owl' then 30 when 'Snack Bandit' then 30
    when 'Meme Dealer' then 40 when 'Metro Navigator' then 40
    when 'Professional Overthinker' then 50 when 'Certified Yapper' then 50 when 'Plan Dodger' then 50
    when 'Reply Pending' then 60 when 'Side Quest Specialist' then 60 when 'Ghost Mode' then 60
    when 'Last Seen Legend' then 70
    when 'Plot Twist' then 80 when 'Night Shift Legend' then 80
    when 'Main Character Energy' then 100 when 'Chaos Coordinator' then 100
    when 'Delulu CEO' then 120 when 'The Lore Keeper' then 120
    when 'Certified Menace' then 150
    when 'Unhinged Royalty' then 180
    when 'The Final Boss' then 250
  end;
$$;
revoke execute on function private.title_price(text) from public, anon, authenticated;

alter table public.member_titles add constraint member_titles_title_check check (private.title_price(title) is not null);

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
    price := private.title_price(arg);
    if price is null then
      raise exception 'That title isn’t in the shop';
    end if;
    if exists (select 1 from public.member_titles where group_id = gid and user_id = uid and title = arg) then
      raise exception 'You already own that title';
    end if;
    ref := 'title:' || arg || ':' || gen_random_uuid()::text;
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

create policy "admins remove reminders" on public.reminders for delete to authenticated
  using (exists (select 1 from public.group_members m where m.group_id = reminders.group_id and m.user_id = (select auth.uid()) and m.role = 'admin'));
