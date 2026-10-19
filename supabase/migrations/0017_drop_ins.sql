-- V4.3: drop-ins. "I'm at Hauz Khas Village, free till 7, come by."
--   Start one with a place, an optional note and how long (up to 4 hours). The group gets a push
--   (except anyone who has blocked you, or who turned plan notifications off).
--   Friends answer "I'm coming" or "Can't"; you get a push when someone's coming.
--   A drop-in ends on its own at its time, or when you end it. Starting a new one ends your old one.

create table public.drop_ins (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  place text not null check (char_length(place) between 1 and 60),
  note text check (note is null or char_length(note) <= 100),
  until timestamptz not null,
  ended boolean not null default false,
  created_at timestamptz not null default now()
);
create index drop_ins_group_idx on public.drop_ins (group_id, until desc);

create table public.drop_in_replies (
  drop_in_id uuid not null references public.drop_ins (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  coming boolean not null,
  updated_at timestamptz not null default now(),
  primary key (drop_in_id, user_id)
);

create or replace function private.drop_in_group(did uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select group_id from public.drop_ins where id = did;
$$;
revoke execute on function private.drop_in_group(uuid) from public, anon;
grant execute on function private.drop_in_group(uuid) to authenticated;

alter table public.drop_ins enable row level security;
alter table public.drop_in_replies enable row level security;
create policy "members see drop-ins" on public.drop_ins for select to authenticated
  using (private.is_member(group_id));
create policy "members see replies" on public.drop_in_replies for select to authenticated
  using (private.is_member(private.drop_in_group(drop_in_id)));
grant select on public.drop_ins, public.drop_in_replies to authenticated;

create or replace function public.start_drop_in(gid uuid, place text, note text, minutes int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  did uuid;
  who text;
  ends timestamptz;
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Group not found';
  end if;
  if place is null or trim(place) = '' then
    raise exception 'Say where you are';
  end if;
  if minutes is null or minutes < 15 or minutes > 240 then
    raise exception 'Pick between 15 minutes and 4 hours';
  end if;
  ends := now() + make_interval(mins => minutes);
  update public.drop_ins set ended = true where group_id = gid and user_id = uid and not ended and until > now();
  insert into public.drop_ins (group_id, user_id, place, note, until)
  values (gid, uid, trim(place), nullif(trim(coalesce(note, '')), ''), ends)
  returning id into did;

  select coalesce(name, 'Someone') into who from public.profiles where id = uid;
  perform private.push_to(
    array(select m.user_id from public.group_members m
           where m.group_id = gid and m.user_id <> uid
             and not exists (select 1 from public.blocks b where b.user_id = m.user_id and b.blocked_id = uid)),
    who || ' dropped in at ' || trim(place) || ' 📍',
    'Free till ' || to_char(ends at time zone 'Asia/Kolkata', 'FMHH12:MI am')
      || coalesce('. ' || nullif(trim(coalesce(note, '')), ''), '') || '. Coming?',
    jsonb_build_object('kind', 'plan', 'tab', 'today', 'groupId', gid)
  );
  return did;
end $$;

create or replace function public.end_drop_in(did uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.drop_ins set ended = true where id = did and user_id = (select auth.uid());
  if not found then
    raise exception 'Only the person who dropped in can end it';
  end if;
end $$;

create or replace function public.reply_drop_in(did uuid, is_coming boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  d public.drop_ins;
  was boolean;
  who text;
begin
  select * into d from public.drop_ins where id = did;
  if d.id is null or not private.is_member(d.group_id) then
    raise exception 'Drop-in not found';
  end if;
  if d.user_id = uid then
    raise exception 'That''s your own drop-in';
  end if;
  if d.ended or d.until <= now() then
    raise exception 'This drop-in has ended';
  end if;
  select coming into was from public.drop_in_replies where drop_in_id = did and user_id = uid;
  insert into public.drop_in_replies (drop_in_id, user_id, coming)
  values (did, uid, is_coming)
  on conflict (drop_in_id, user_id) do update set coming = excluded.coming, updated_at = now();
  if is_coming and was is distinct from true then
    select coalesce(name, 'Someone') into who from public.profiles where id = uid;
    perform private.push_to(
      array[d.user_id],
      who || ' is coming 🏃',
      'To ' || d.place || '.',
      jsonb_build_object('kind', 'plan', 'tab', 'today', 'groupId', d.group_id)
    );
  end if;
end $$;

revoke execute on function public.start_drop_in(uuid, text, text, int) from public, anon;
revoke execute on function public.end_drop_in(uuid) from public, anon;
revoke execute on function public.reply_drop_in(uuid, boolean) from public, anon;
grant execute on function public.start_drop_in(uuid, text, text, int) to authenticated;
grant execute on function public.end_drop_in(uuid) to authenticated;
grant execute on function public.reply_drop_in(uuid, boolean) to authenticated;

alter publication supabase_realtime add table public.drop_ins, public.drop_in_replies;
