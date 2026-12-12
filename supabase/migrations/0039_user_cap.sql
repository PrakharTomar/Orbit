-- A limit on how many people can use Orbit (1,000 to start), so a launch can't outgrow the free plans.
--
-- Anyone can still sign in. The first 1,000 accounts (by when their profile was made, i.e. sign-up) can start or join groups as
-- usual; anyone after that is on the waiting list: the app shows "Orbit is full right now", and the
-- database refuses to add them to a group. Raising the limit lets the next people in straight away:
--   update private.settings set value = '2000' where key = 'user_cap';
-- People already in a group are never affected.
--
-- The owners get a notification at sign-up milestones, when 100 spots are left, when the limit is
-- reached, and as the waiting list grows.

insert into private.settings (key, value) values ('user_cap', '1000') on conflict (key) do nothing;

create or replace function private.user_cap() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select value::int from private.settings where key = 'user_cap'), 1000);
$$;
revoke execute on function private.user_cap() from public, anon, authenticated;

/** Whether this person is past the limit and not in any group yet. */
create or replace function private.on_waitlist(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null
     and not exists (select 1 from public.group_members m where m.user_id = uid)
     and (select count(*) from public.profiles p, public.profiles me
           where me.id = uid and (p.created_at, p.id) < (me.created_at, me.id)) >= private.user_cap();
$$;
revoke execute on function private.on_waitlist(uuid) from public, anon, authenticated;

-- Covers starting a group and joining one, whichever way the request comes in.
create or replace function private.check_user_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.on_waitlist(new.user_id) then
    raise exception 'Orbit is full right now. You’re on the waiting list and can join as soon as there’s room.';
  end if;
  return new;
end $$;

drop trigger if exists group_members_user_cap on public.group_members;
create trigger group_members_user_cap
  before insert on public.group_members
  for each row execute function private.check_user_cap();

/** For the app: is the signed-in person on the waiting list? */
create or replace function public.my_waitlist() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('waiting', private.on_waitlist((select auth.uid())), 'cap', private.user_cap());
$$;
revoke execute on function public.my_waitlist() from public, anon;
grant execute on function public.my_waitlist() to authenticated;

-- Milestone notifications for the owners. Never allowed to get in the way of a sign-up.
create or replace function private.signup_milestones() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  cap int;
begin
  begin
    n := (select count(*) from public.profiles);
    cap := private.user_cap();
    if n in (25, 50, 100, 200, 300, 500, 750) and n < cap - 100 then
      perform private.push_owners('Orbit: ' || n || ' people 🎉', (cap - n) || ' spots left before the limit of ' || cap || '.', '{}'::jsonb);
    elsif n = cap - 100 then
      perform private.push_owners('Orbit: 100 spots left', n || ' of ' || cap || ' people. To let more in, raise user_cap.', '{}'::jsonb);
    elsif n = cap then
      perform private.push_owners('Orbit is full', 'All ' || cap || ' spots are taken. New people go on the waiting list.', '{}'::jsonb);
    elsif n - cap in (25, 100, 250, 500, 1000) then
      perform private.push_owners('Orbit: ' || (n - cap) || ' people waiting', 'Raise user_cap to let them in.', '{}'::jsonb);
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists profiles_signup_milestones on public.profiles;
create trigger profiles_signup_milestones
  after insert on public.profiles
  for each row execute function private.signup_milestones();
