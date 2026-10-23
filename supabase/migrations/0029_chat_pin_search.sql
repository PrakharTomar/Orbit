-- V5.3: pin a message to the top of the chat, and search the chat.
--
-- Pin: one pinned message per group (the plan's address, the booking time…). Anyone in the group can pin
-- a message or unpin it; pinning another replaces it. The pin goes if its message is deleted.
-- Search: finds messages and photo captions containing the words you type, newest first, across the
-- whole chat (not just what's loaded on the phone). Tapping a result that's too old to be on screen shows
-- it with a few messages around it (message_context).

create table public.chat_pins (
  group_id uuid primary key references public.groups (id) on delete cascade,
  message_id bigint not null references public.messages (id) on delete cascade,
  pinned_by uuid references public.profiles (id) on delete set null,
  pinned_at timestamptz not null default now()
);
alter table public.chat_pins enable row level security;
create policy "members see the pin" on public.chat_pins for select to authenticated using (private.is_member(group_id));
grant select on public.chat_pins to authenticated;

create or replace function public.pin_message(mid bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.messages;
begin
  select * into m from public.messages where id = mid;
  if m.id is null or not private.is_member(m.group_id) then
    raise exception 'That message is not in your group';
  end if;
  if m.kind not in ('text', 'photo', 'audio', 'plan', 'poll', 'pledge') then
    raise exception 'That can’t be pinned';
  end if;
  insert into public.chat_pins (group_id, message_id, pinned_by) values (m.group_id, mid, (select auth.uid()))
    on conflict (group_id) do update set message_id = excluded.message_id, pinned_by = excluded.pinned_by, pinned_at = now();
end $$;

create or replace function public.unpin_message(gid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(gid) then
    raise exception 'Only group members can do that';
  end if;
  delete from public.chat_pins where group_id = gid;
end $$;

-- Messages and captions containing the text (newest first, up to 50). Blocked people are left out.
create or replace function public.search_messages(gid uuid, q text)
returns table (id bigint, user_id uuid, kind text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id, m.kind, m.body, m.created_at
    from public.messages m
   where private.is_member(gid)
     and m.group_id = gid
     and m.kind in ('text', 'photo')
     and char_length(trim(coalesce(q, ''))) >= 2
     and m.body ilike '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
     and not exists (select 1 from public.blocks b where b.user_id = (select auth.uid()) and b.blocked_id = m.user_id)
   order by m.created_at desc
   limit 50;
$$;

-- A message with up to four messages before and after it.
create or replace function public.message_context(mid bigint)
returns table (id bigint, user_id uuid, kind text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with t as (select * from public.messages where id = mid and private.is_member(group_id))
  select x.id, x.user_id, x.kind, x.body, x.created_at from (
    (select m.* from public.messages m, t where m.group_id = t.group_id and m.created_at < t.created_at order by m.created_at desc limit 4)
    union all
    (select m.* from public.messages m, t where m.id = t.id)
    union all
    (select m.* from public.messages m, t where m.group_id = t.group_id and m.created_at > t.created_at order by m.created_at limit 4)
  ) x
  order by x.created_at;
$$;

revoke execute on function public.pin_message(bigint), public.unpin_message(uuid), public.search_messages(uuid, text), public.message_context(bigint) from public, anon;
grant execute on function public.pin_message(bigint), public.unpin_message(uuid), public.search_messages(uuid, text), public.message_context(bigint) to authenticated;

alter publication supabase_realtime add table public.chat_pins;
