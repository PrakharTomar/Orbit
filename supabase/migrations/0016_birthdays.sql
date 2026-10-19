-- V4.1: birthdays and gift pools.
--   Everyone can add their birthday (day and month only, no year). The group sees a countdown.
--   At 9 am India time the group gets "X's birthday is tomorrow" and, on the day, "It's X's birthday today".
--   Anyone can start a gift pool for a friend: a gift idea and their UPI ID. Friends chip in an amount
--   and pay by UPI link, ticked off as they pay. The birthday person can never see their own pool.

alter table public.profiles add column birth_month smallint;
alter table public.profiles add column birth_day smallint;
alter table public.profiles add constraint profiles_birthday_valid check (
  (birth_month is null and birth_day is null)
  or (birth_month is not null and birth_day is not null
      and birth_month between 1 and 12 and birth_day between 1 and 31
      and birth_day <= extract(day from (make_date(2000, birth_month, 1) + interval '1 month - 1 day'))::int)
);

-- Gift pools -------------------------------------------------------------------
create table public.gift_pools (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  for_user uuid not null references public.profiles (id) on delete cascade,
  organizer uuid not null references public.profiles (id) on delete cascade,
  idea text not null check (char_length(idea) between 1 and 80),
  upi_id text check (upi_id is null or (char_length(upi_id) <= 60 and upi_id like '%@%')),
  year int not null,
  created_at timestamptz not null default now(),
  unique (group_id, for_user, year)
);
create table public.gift_chips (
  pool_id uuid not null references public.gift_pools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0 and amount <= 20000),
  paid boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (pool_id, user_id)
);

-- A pool is visible to the group's members, except the person it's for.
create or replace function private.can_see_pool(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gift_pools p
     where p.id = pid and p.for_user <> (select auth.uid()) and private.is_member(p.group_id)
  );
$$;
revoke execute on function private.can_see_pool(uuid) from public, anon;
grant execute on function private.can_see_pool(uuid) to authenticated;

alter table public.gift_pools enable row level security;
alter table public.gift_chips enable row level security;
create policy "members see pools, except their own" on public.gift_pools for select to authenticated
  using (for_user <> (select auth.uid()) and private.is_member(group_id));
create policy "members see chips, except on their own pool" on public.gift_chips for select to authenticated
  using (private.can_see_pool(pool_id));
grant select on public.gift_pools, public.gift_chips to authenticated;

create or replace function public.start_gift_pool(gid uuid, who uuid, idea text, upi text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  pid uuid;
  who_name text;
  org_name text;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Group not found';
  end if;
  if who = uid then
    raise exception 'You can''t start a gift pool for yourself';
  end if;
  if not exists (select 1 from public.group_members where group_id = gid and user_id = who) then
    raise exception 'They''re not in this group';
  end if;
  if idea is null or trim(idea) = '' then
    raise exception 'Add a gift idea';
  end if;
  if exists (select 1 from public.gift_pools where group_id = gid and for_user = who and year = extract(year from public.today_ist())::int) then
    raise exception 'A gift pool for them is already going';
  end if;
  if upi is not null and upi <> '' then
    update public.profiles set upi_id = upi where id = uid;
  end if;
  insert into public.gift_pools (group_id, for_user, organizer, idea, upi_id, year)
  values (gid, who, uid, trim(idea), nullif(upi, ''), extract(year from public.today_ist())::int)
  returning id into pid;

  select coalesce(name, 'your friend') into who_name from public.profiles where id = who;
  select coalesce(name, 'Someone') into org_name from public.profiles where id = uid;
  perform private.push_to(
    array(select m.user_id from public.group_members m where m.group_id = gid and m.user_id not in (who, uid)),
    'Gift pool for ' || who_name || ' 🎁',
    org_name || ' started one: ' || trim(idea) || '. Chip in from Us → Birthdays (shh, it''s a surprise).',
    jsonb_build_object('kind', 'plan', 'tab', 'us', 'groupId', gid)
  );
  return pid;
end $$;

-- Set how much you're putting in (0 means "not chipping in").
create or replace function public.chip_in(pid uuid, amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_see_pool(pid) then
    raise exception 'Gift pool not found';
  end if;
  if amount is null or amount < 0 or amount > 20000 then
    raise exception 'Enter an amount up to ₹20,000';
  end if;
  insert into public.gift_chips (pool_id, user_id, amount)
  values (pid, (select auth.uid()), round(amount, 2))
  on conflict (pool_id, user_id) do update set amount = excluded.amount, updated_at = now();
end $$;

-- The organizer, or the person who chipped in, can tick a chip as paid.
create or replace function public.mark_chip_paid(pid uuid, who uuid, is_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if not private.can_see_pool(pid)
     or not (who = uid or exists (select 1 from public.gift_pools where id = pid and organizer = uid)) then
    raise exception 'Only the organizer or that person can change this';
  end if;
  update public.gift_chips set paid = is_paid, updated_at = now() where pool_id = pid and user_id = who;
end $$;

revoke execute on function public.start_gift_pool(uuid, uuid, text, text) from public, anon;
revoke execute on function public.chip_in(uuid, numeric) from public, anon;
revoke execute on function public.mark_chip_paid(uuid, uuid, boolean) from public, anon;
grant execute on function public.start_gift_pool(uuid, uuid, text, text) to authenticated;
grant execute on function public.chip_in(uuid, numeric) to authenticated;
grant execute on function public.mark_chip_paid(uuid, uuid, boolean) to authenticated;

-- Birthday messages, every morning at 9 am India time ------------------------------
-- A 29 February birthday is celebrated on 28 February in other years.
create or replace function private.is_birthday(m smallint, d smallint, day date) returns boolean
language sql immutable set search_path = '' as $$
  select m = extract(month from day) and (
    d = extract(day from day)
    or (m = 2 and d = 29 and extract(day from day) = 28
        and extract(day from (make_date(extract(year from day)::int, 3, 1) - 1)) = 28)
  );
$$;

create or replace function private.birthday_pushes() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  today date := public.today_ist();
begin
  for r in
    select p.id, coalesce(p.name, 'A friend') as name, m.group_id, g.name as gname,
           private.is_birthday(p.birth_month, p.birth_day, today) as is_today
      from public.profiles p
      join public.group_members m on m.user_id = p.id
      join public.groups g on g.id = m.group_id
     where p.birth_month is not null
       and (private.is_birthday(p.birth_month, p.birth_day, today) or private.is_birthday(p.birth_month, p.birth_day, today + 1))
  loop
    perform private.push_to(
      array(select x.user_id from public.group_members x where x.group_id = r.group_id and x.user_id <> r.id),
      case when r.is_today then 'It''s ' || r.name || '''s birthday today! 🎂' else r.name || '''s birthday is tomorrow 🎈' end,
      case when r.is_today then 'Wish them in ' || r.gname || '.' else 'Plan something with ' || r.gname || ', or start a gift pool in Us.' end,
      jsonb_build_object('kind', 'plan', 'tab', case when r.is_today then 'chat' else 'us' end, 'groupId', r.group_id)
    );
  end loop;
end $$;
revoke execute on function private.birthday_pushes() from public, anon, authenticated;

select cron.schedule('orbit-birthdays', '30 3 * * *', 'select private.birthday_pushes()');

alter publication supabase_realtime add table public.gift_pools, public.gift_chips;
