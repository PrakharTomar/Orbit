-- V2 slice 2: pledges with predictions, and the free-time radar.
--
-- Pledges: a member pledges to do something by a date ("Gym 4 times by Sunday"). Friends bet 10, 25 or 50
-- points on whether it happens. The stake leaves their balance when they bet; if they're right they get
-- double back. The person who pledged marks it done (+25) or gives up. If they say nothing, the pledge fails
-- automatically the day after its deadline. All betting and settling goes through functions, so nobody can
-- edit bets or payouts directly.
--
-- Free-time radar: members mark the lunch or evening slots they're free in the coming week.

-- ---------------------------------------------------------------------------
-- Pledges and predictions
-- ---------------------------------------------------------------------------

create table public.pledges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 3 and 120),
  deadline date not null,
  status text not null default 'open' check (status in ('open', 'done', 'failed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index pledges_group_idx on public.pledges (group_id, created_at desc);

create table public.predictions (
  pledge_id uuid not null references public.pledges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  will_happen boolean not null,
  stake int not null check (stake in (10, 25, 50)),
  created_at timestamptz not null default now(),
  primary key (pledge_id, user_id)
);

create or replace function private.pledge_group(pid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select group_id from public.pledges where id = pid;
$$;
revoke execute on function private.pledge_group(uuid) from public, anon;
grant execute on function private.pledge_group(uuid) to authenticated;

alter table public.pledges enable row level security;
alter table public.predictions enable row level security;

create policy "members see pledges" on public.pledges for select to authenticated
  using (private.is_member(group_id));
create policy "make own pledge" on public.pledges for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_member(group_id)
    and status = 'open'
    and deadline between public.today_ist() and public.today_ist() + 30
  );
create policy "members see predictions" on public.predictions for select to authenticated
  using (private.is_member(private.pledge_group(pledge_id)));

-- Settles one pledge: marks it, pays the winners double their stake, and gives the doer +25 if done.
create or replace function private.settle_pledge(pid uuid, done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pl public.pledges;
  p record;
begin
  update public.pledges
     set status = case when done then 'done' else 'failed' end, resolved_at = now()
   where id = pid and status = 'open'
  returning * into pl;
  if pl.id is null then
    return;
  end if;
  for p in select user_id, stake from public.predictions where pledge_id = pid and will_happen = done loop
    perform public.award(pl.group_id, p.user_id, 2 * p.stake, 'payout', pid::text);
  end loop;
  if done then
    perform public.award(pl.group_id, pl.user_id, 25, 'pledge', pid::text);
  end if;
end $$;
revoke execute on function private.settle_pledge(uuid, boolean) from public, anon, authenticated;

create or replace function public.predict(p_pledge uuid, p_yes boolean, p_stake int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  pl public.pledges;
  bal int;
begin
  if uid is null then
    raise exception 'Sign in first';
  end if;
  select * into pl from public.pledges where id = p_pledge for update;
  if pl.id is null or not private.is_member(pl.group_id) then
    raise exception 'Pledge not found';
  end if;
  if pl.user_id = uid then
    raise exception 'You can''t bet on your own pledge';
  end if;
  if pl.status <> 'open' or public.today_ist() > pl.deadline then
    raise exception 'Betting on this pledge has closed';
  end if;
  if p_stake not in (10, 25, 50) then
    raise exception 'Bets are 10, 25 or 50 points';
  end if;
  if exists (select 1 from public.predictions where pledge_id = p_pledge and user_id = uid) then
    raise exception 'You already bet on this pledge';
  end if;
  select coalesce(sum(points), 0) into bal from public.points_ledger where group_id = pl.group_id and user_id = uid;
  if bal < p_stake then
    raise exception 'You only have % points', bal;
  end if;
  insert into public.predictions (pledge_id, user_id, will_happen, stake) values (p_pledge, uid, p_yes, p_stake);
  perform public.award(pl.group_id, uid, -p_stake, 'stake', p_pledge::text);
end $$;

create or replace function public.resolve_pledge(p_pledge uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  pl public.pledges;
begin
  select * into pl from public.pledges where id = p_pledge for update;
  if pl.id is null or pl.user_id is distinct from uid then
    raise exception 'Only the person who pledged can mark it';
  end if;
  if pl.status <> 'open' then
    raise exception 'This pledge is already settled';
  end if;
  if p_done and public.today_ist() > pl.deadline + 1 then
    raise exception 'Too late to mark it done';
  end if;
  perform private.settle_pledge(p_pledge, p_done);
end $$;

-- Fails pledges nobody marked by the day after their deadline. The app calls this when a group loads.
create or replace function public.settle_pledges(gid uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  pid uuid;
  n int := 0;
begin
  if not private.is_member(gid) then
    return 0;
  end if;
  for pid in
    select id from public.pledges
     where group_id = gid and status = 'open' and public.today_ist() > deadline + 1
       for update skip locked
  loop
    perform private.settle_pledge(pid, false);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.predict(uuid, boolean, int) from public, anon;
revoke execute on function public.resolve_pledge(uuid, boolean) from public, anon;
revoke execute on function public.settle_pledges(uuid) from public, anon;
grant execute on function public.predict(uuid, boolean, int) to authenticated;
grant execute on function public.resolve_pledge(uuid, boolean) to authenticated;
grant execute on function public.settle_pledges(uuid) to authenticated;

-- A new pledge drops a card into the chat.
alter table public.messages add column pledge_id uuid references public.pledges (id) on delete cascade;
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'plan', 'voice', 'pledge'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  (kind = 'text' and body is not null)
  or (kind = 'plan' and plan_id is not null)
  or (kind = 'voice' and voice_id is not null)
  or (kind = 'pledge' and pledge_id is not null)
);

create or replace function public.on_pledge_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.messages (group_id, user_id, kind, pledge_id) values (new.group_id, new.user_id, 'pledge', new.id);
  return new;
end $$;
create trigger pledge_created after insert on public.pledges
  for each row execute function public.on_pledge_created();
revoke execute on function public.on_pledge_created() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Free-time radar
-- ---------------------------------------------------------------------------

create table public.availability (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('lunch', 'evening')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id, day, slot)
);

alter table public.availability enable row level security;

create policy "members see availability" on public.availability for select to authenticated
  using (private.is_member(group_id));
create policy "mark own free time" on public.availability for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_member(group_id)
    and day between public.today_ist() and public.today_ist() + 6
  );
create policy "unmark own free time" on public.availability for delete to authenticated
  using (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.pledges, public.predictions, public.availability;
