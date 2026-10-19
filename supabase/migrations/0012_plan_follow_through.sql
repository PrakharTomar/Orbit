-- V3.5: plans that follow through.
--   A plan can carry a real date and time (happens_on, starts_at) so phones can remind people on the day.
--   On the day, people tap "On my way" / "I'm here" (plan_checkins); everyone who's in gets a push.
--   Afterwards, everyone drops their photos into the plan (plan_photos, +5 points for your first).
--   Whoever paid can split the bill: equal shares, paid back by UPI link, ticked off as people pay.

alter table public.plans add column happens_on date;
alter table public.plans add column starts_at time;
alter table public.profiles add column upi_id text check (upi_id is null or (char_length(upi_id) <= 60 and upi_id like '%@%'));

-- On the day -----------------------------------------------------------------
create table public.plan_checkins (
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('on_way', 'arrived')),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
alter table public.plan_checkins enable row level security;
create policy "members see check-ins" on public.plan_checkins for select to authenticated
  using (private.is_member(private.plan_group(plan_id)));
create policy "check in yourself" on public.plan_checkins for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(private.plan_group(plan_id)));
create policy "update own check-in" on public.plan_checkins for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "undo own check-in" on public.plan_checkins for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.plan_checkins to authenticated;

-- Photo dump -------------------------------------------------------------------
create table public.plan_photos (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  photo_path text not null check (char_length(photo_path) <= 200),
  created_at timestamptz not null default now()
);
create index plan_photos_plan_idx on public.plan_photos (plan_id, created_at);
alter table public.plan_photos enable row level security;
create policy "members see plan photos" on public.plan_photos for select to authenticated
  using (private.is_member(private.plan_group(plan_id)));
create policy "add own plan photos" on public.plan_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(private.plan_group(plan_id)));
create policy "remove own plan photos" on public.plan_photos for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.plan_photos to authenticated;

create or replace function private.on_plan_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.award(private.plan_group(new.plan_id), new.user_id, 5, 'plan-photo', new.plan_id::text);
  return new;
end $$;
create trigger plan_photo_points after insert on public.plan_photos
  for each row execute function private.on_plan_photo();

-- Bill split -------------------------------------------------------------------
create table public.plan_splits (
  plan_id uuid primary key references public.plans (id) on delete cascade,
  payer uuid not null references public.profiles (id) on delete cascade,
  total numeric(10, 2) not null check (total > 0 and total <= 200000),
  upi_id text check (upi_id is null or char_length(upi_id) <= 60),
  created_at timestamptz not null default now()
);
create table public.split_shares (
  plan_id uuid not null references public.plan_splits (plan_id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0),
  paid boolean not null default false,
  primary key (plan_id, user_id)
);
alter table public.plan_splits enable row level security;
alter table public.split_shares enable row level security;
create policy "members see splits" on public.plan_splits for select to authenticated
  using (private.is_member(private.plan_group(plan_id)));
create policy "members see shares" on public.split_shares for select to authenticated
  using (private.is_member(private.plan_group(plan_id)));
grant select on public.plan_splits, public.split_shares to authenticated;

-- Equal shares for the people who came. The payer's own share counts as paid. Re-splitting replaces it.
create or replace function public.split_bill(pid uuid, amount numeric, people uuid[], upi text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  gid uuid := private.plan_group(pid);
  each_share numeric(10, 2);
  n int;
begin
  if uid is null or gid is null or not private.is_member(gid) then
    raise exception 'Plan not found';
  end if;
  if exists (select 1 from public.plan_splits where plan_id = pid and payer <> uid) then
    raise exception 'Someone else already split this bill';
  end if;
  people := array(select distinct x from unnest(array_append(people, uid)) x
                  where exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = x));
  n := coalesce(array_length(people, 1), 0);
  if n < 2 then
    raise exception 'Pick at least one friend to split with';
  end if;
  if amount is null or amount <= 0 or amount > 200000 then
    raise exception 'Enter the bill amount';
  end if;
  each_share := round(amount / n, 2);
  if upi is not null and upi <> '' then
    update public.profiles set upi_id = upi where id = uid;
  end if;
  delete from public.plan_splits where plan_id = pid;
  insert into public.plan_splits (plan_id, payer, total, upi_id)
  values (pid, uid, amount, nullif(upi, ''));
  insert into public.split_shares (plan_id, user_id, amount, paid)
  select pid, x, each_share, x = uid from unnest(people) x;
end $$;

-- The person who owes, or the payer, can tick a share as paid (or untick it).
create or replace function public.mark_paid(pid uuid, who uuid, is_paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.plan_splits s where s.plan_id = pid and (s.payer = uid or who = uid)) then
    raise exception 'Only the payer or that person can change this';
  end if;
  update public.split_shares set paid = is_paid where plan_id = pid and user_id = who;
end $$;

revoke execute on function public.split_bill(uuid, numeric, uuid[], text) from public, anon;
revoke execute on function public.mark_paid(uuid, uuid, boolean) from public, anon;
grant execute on function public.split_bill(uuid, numeric, uuid[], text) to authenticated;
grant execute on function public.mark_paid(uuid, uuid, boolean) to authenticated;

-- Pushes -------------------------------------------------------------------------
create or replace function private.push_to(users uuid[], title text, body text, data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', t.token, 'title', title, 'body', body, 'sound', 'default', 'channelId', 'chat', 'data', data))
    into payload
    from public.push_tokens t where t.user_id = any (users);
  if payload is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := payload,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
exception when others then
  null; -- a notification problem must never block the action itself
end $$;

create or replace function private.on_checkin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  p public.plans;
begin
  select * into p from public.plans where id = new.plan_id;
  select coalesce(name, 'Someone') into who from public.profiles where id = new.user_id;
  perform private.push_to(
    array(select r.user_id from public.plan_rsvps r where r.plan_id = new.plan_id and r.value = 'in' and r.user_id <> new.user_id),
    case when new.status = 'arrived' then who || ' has arrived 📍' else who || ' is on the way 🚇' end,
    p.title || ' · ' || p.where_text,
    jsonb_build_object('kind', 'plan', 'tab', 'plans', 'groupId', p.group_id)
  );
  return new;
end $$;
create trigger plan_checkin_push after insert or update of status on public.plan_checkins
  for each row execute function private.on_checkin();

create or replace function private.on_split() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.plan_splits;
  p public.plans;
  who text;
begin
  if new.paid then
    return new;
  end if;
  select * into s from public.plan_splits where plan_id = new.plan_id;
  select * into p from public.plans where id = new.plan_id;
  select coalesce(name, 'Someone') into who from public.profiles where id = s.payer;
  perform private.push_to(
    array[new.user_id],
    who || ' split the bill 💸',
    'Your share for ' || p.title || ' is ₹' || trim(to_char(new.amount, 'FM9999990.00')),
    jsonb_build_object('kind', 'plan', 'tab', 'plans', 'groupId', p.group_id)
  );
  return new;
end $$;
create trigger split_share_push after insert on public.split_shares
  for each row execute function private.on_split();

alter publication supabase_realtime add table public.plan_checkins, public.plan_photos, public.plan_splits, public.split_shares;

-- The nightly clean-up also clears plan photos after a year.
create or replace function public.cleanup_candidates(max_items int default 500)
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  (select 'photos', e.photo_path from public.game_entries e
    where e.photo_path is not null and e.photo_path <> 'expired' and e.day < public.today_ist() - 7)
  union
  (select 'voice', e.value from public.game_entries e
    where e.game_id = 'hum-it' and e.value like '%.m4a' and e.day < public.today_ist() - 7)
  union
  (select 'voice', v.audio_path from public.voice_notes v
    where v.audio_path <> 'expired' and v.day < public.today_ist() - 28)
  union
  (select 'photos', p.photo_path from public.daily_posts p
    where p.photo_path <> 'expired' and p.day < public.today_ist() - 365)
  union
  (select 'photos', pp.photo_path from public.plan_photos pp
    where pp.photo_path <> 'expired' and pp.created_at < now() - interval '365 days')
  limit max_items;
$$;

create or replace function public.mark_expired(photo_paths text[], voice_paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.game_entries set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.daily_posts set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.plan_photos set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.voice_notes set audio_path = 'expired' where audio_path = any (voice_paths);
  update public.game_entries set value = 'expired' where game_id = 'hum-it' and value = any (voice_paths);
end $$;
