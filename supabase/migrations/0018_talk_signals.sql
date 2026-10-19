-- V4.4: "Need to talk?" A quiet signal to one, two or three chosen friends.
--   Kinds: 'call' (can you call me?), 'vent' (need to vent), 'company' (just want company), plus an optional note.
--   Only the sender and the chosen friends can see it: not the rest of the group, not admins.
--   Friends reply 'calling', 'free' or 'later'; the sender is told. It fades after 6 hours or when the
--   sender says they're okay. People who have blocked the sender are skipped. No points, on purpose.

create table public.talk_signals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('call', 'vent', 'company')),
  note text check (note is null or char_length(note) <= 140),
  until timestamptz not null default now() + interval '6 hours',
  ended boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.talk_signal_to (
  signal_id uuid not null references public.talk_signals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reply text check (reply is null or reply in ('calling', 'free', 'later')),
  replied_at timestamptz,
  primary key (signal_id, user_id)
);

-- Visible to the sender and the chosen friends only.
create or replace function private.can_see_signal(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.talk_signals s where s.id = sid and s.user_id = (select auth.uid()))
      or exists (select 1 from public.talk_signal_to t where t.signal_id = sid and t.user_id = (select auth.uid()));
$$;
revoke execute on function private.can_see_signal(uuid) from public, anon;
grant execute on function private.can_see_signal(uuid) to authenticated;

alter table public.talk_signals enable row level security;
alter table public.talk_signal_to enable row level security;
create policy "sender and chosen friends see a signal" on public.talk_signals for select to authenticated
  using (private.can_see_signal(id));
create policy "sender and chosen friends see who got it" on public.talk_signal_to for select to authenticated
  using (private.can_see_signal(signal_id));
grant select on public.talk_signals, public.talk_signal_to to authenticated;

create or replace function public.send_talk_signal(gid uuid, people uuid[], kind text, note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  sid uuid;
  who text;
  targets uuid[];
begin
  if uid is null or not private.is_member(gid) then
    raise exception 'Group not found';
  end if;
  if kind is null or kind not in ('call', 'vent', 'company') then
    raise exception 'Pick what you need';
  end if;
  targets := array(
    select distinct x from unnest(people) x
     where x <> uid
       and exists (select 1 from public.group_members m where m.group_id = gid and m.user_id = x)
       and not exists (select 1 from public.blocks b where b.user_id = x and b.blocked_id = uid)
  );
  if coalesce(array_length(people, 1), 0) > 3 then
    raise exception 'Pick up to 3 friends';
  end if;
  if coalesce(array_length(targets, 1), 0) = 0 then
    raise exception 'Pick at least one friend';
  end if;
  -- One open signal at a time: a new one replaces your last.
  update public.talk_signals set ended = true where user_id = uid and group_id = gid and not ended;
  insert into public.talk_signals (group_id, user_id, kind, note)
  values (gid, uid, kind, nullif(trim(coalesce(note, '')), ''))
  returning id into sid;
  insert into public.talk_signal_to (signal_id, user_id) select sid, x from unnest(targets) x;

  select coalesce(name, 'A friend') into who from public.profiles where id = uid;
  perform private.push_to(
    targets,
    case kind
      when 'call' then who || ' asked if you can call 📞'
      when 'vent' then who || ' could use someone to talk to 💬'
      else who || ' would love some company 🫂'
    end,
    coalesce(nullif(trim(coalesce(note, '')), ''), 'Just between you') || ' · only ' ||
      case when array_length(targets, 1) = 1 then 'you got this.' else 'you and ' || (array_length(targets, 1) - 1) || ' other got this.' end,
    jsonb_build_object('kind', 'chat', 'tab', 'today', 'groupId', gid)
  );
  return sid;
end $$;

create or replace function public.reply_talk_signal(sid uuid, answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s public.talk_signals;
  who text;
begin
  if answer is null or answer not in ('calling', 'free', 'later') then
    raise exception 'Pick a reply';
  end if;
  select * into s from public.talk_signals where id = sid;
  if s.id is null or not exists (select 1 from public.talk_signal_to where signal_id = sid and user_id = uid) then
    raise exception 'Not found';
  end if;
  if s.ended or s.until <= now() then
    raise exception 'They said they''re okay now';
  end if;
  update public.talk_signal_to set reply = answer, replied_at = now() where signal_id = sid and user_id = uid;
  select coalesce(name, 'Your friend') into who from public.profiles where id = uid;
  perform private.push_to(
    array[s.user_id],
    case answer
      when 'calling' then who || ' is calling you now 📞'
      when 'free' then who || ' is free to talk 💬'
      else who || ' will reach out later today'
    end,
    'You reached out, and they answered.',
    jsonb_build_object('kind', 'chat', 'tab', 'today', 'groupId', s.group_id)
  );
end $$;

create or replace function public.end_talk_signal(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.talk_signals set ended = true where id = sid and user_id = (select auth.uid());
  if not found then
    raise exception 'Not found';
  end if;
end $$;

revoke execute on function public.send_talk_signal(uuid, uuid[], text, text) from public, anon;
revoke execute on function public.reply_talk_signal(uuid, text) from public, anon;
revoke execute on function public.end_talk_signal(uuid) from public, anon;
grant execute on function public.send_talk_signal(uuid, uuid[], text, text) to authenticated;
grant execute on function public.reply_talk_signal(uuid, text) to authenticated;
grant execute on function public.end_talk_signal(uuid) to authenticated;

alter publication supabase_realtime add table public.talk_signals, public.talk_signal_to;
