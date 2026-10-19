-- V3.7: group admin and safety.
-- Admins (the group's creator, plus anyone they promote) can rename the group, reset the invite code,
-- remove members, promote others and delete any message. Everyone can delete their own messages,
-- block someone (you stop seeing them and stop getting their pushes) and report something to the admins.
-- If the last admin leaves, the longest-standing member becomes admin.

create or replace function private.is_admin(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function private.is_admin(uuid) from public, anon;
grant execute on function private.is_admin(uuid) to authenticated;

create or replace function public.rename_group(gid uuid, new_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(gid) then
    raise exception 'Only admins can rename the group';
  end if;
  update public.groups set name = trim(new_name) where id = gid;
end $$;

create or replace function public.reset_invite(gid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  if not private.is_admin(gid) then
    raise exception 'Only admins can reset the invite code';
  end if;
  loop
    code := upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 6));
    exit when not exists (select 1 from public.groups where invite_code = code);
  end loop;
  update public.groups set invite_code = code where id = gid;
  return code;
end $$;

create or replace function public.remove_member(gid uuid, who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(gid) then
    raise exception 'Only admins can remove members';
  end if;
  if who = (select auth.uid()) then
    raise exception 'Use Leave group to leave';
  end if;
  delete from public.group_members where group_id = gid and user_id = who;
end $$;

create or replace function public.make_admin(gid uuid, who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(gid) then
    raise exception 'Only admins can do that';
  end if;
  update public.group_members set role = 'admin' where group_id = gid and user_id = who;
end $$;

revoke execute on function public.rename_group(uuid, text) from public, anon;
revoke execute on function public.reset_invite(uuid) from public, anon;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
revoke execute on function public.make_admin(uuid, uuid) from public, anon;
grant execute on function public.rename_group(uuid, text) to authenticated;
grant execute on function public.reset_invite(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.make_admin(uuid, uuid) to authenticated;

create or replace function private.keep_an_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members where group_id = old.group_id and role = 'admin') then
    update public.group_members set role = 'admin'
     where group_id = old.group_id
       and user_id = (select user_id from public.group_members where group_id = old.group_id order by joined_at, user_id limit 1);
  end if;
  return old;
end $$;
create trigger group_keeps_admin after delete on public.group_members
  for each row execute function private.keep_an_admin();

-- Deleting messages: your own, or any in the group if you're an admin.
create policy "delete own or as admin" on public.messages for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_admin(group_id));
grant delete on public.messages to authenticated;

-- Blocking ------------------------------------------------------------------------
create table public.blocks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);
alter table public.blocks enable row level security;
create policy "see own blocks" on public.blocks for select to authenticated using (user_id = (select auth.uid()));
create policy "block someone" on public.blocks for insert to authenticated with check (user_id = (select auth.uid()));
create policy "unblock someone" on public.blocks for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.blocks to authenticated;

-- Reports -------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  target_kind text not null check (target_kind in ('message', 'post', 'member')),
  target_id text not null check (char_length(target_id) <= 40),
  reason text not null check (char_length(reason) between 1 and 300),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
create policy "report as yourself" on public.reports for insert to authenticated
  with check (reporter = (select auth.uid()) and private.is_member(group_id));
create policy "see own reports or as admin" on public.reports for select to authenticated
  using (reporter = (select auth.uid()) or private.is_admin(group_id));
create policy "admins resolve reports" on public.reports for update to authenticated
  using (private.is_admin(group_id)) with check (private.is_admin(group_id));
grant select, insert, update on public.reports to authenticated;

create or replace function private.on_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  gname text;
begin
  select name into gname from public.groups where id = new.group_id;
  perform private.push_to(
    array(select user_id from public.group_members where group_id = new.group_id and role = 'admin' and user_id <> new.reporter),
    'New report in ' || coalesce(gname, 'your group'),
    'Someone flagged a ' || case new.target_kind when 'post' then 'photo' else new.target_kind end || '. Open Us → Group admin to review.',
    jsonb_build_object('kind', 'plan', 'tab', 'us', 'groupId', new.group_id)
  );
  return new;
end $$;
create trigger report_push after insert on public.reports
  for each row execute function private.on_report();

-- Chat pushes skip people who blocked the sender.
create or replace function private.push_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sender text;
  gname text;
  body text;
  payload jsonb;
begin
  select coalesce(p.name, 'Someone') into sender from public.profiles p where p.id = new.user_id;
  select g.name into gname from public.groups g where g.id = new.group_id;
  body := case new.kind
    when 'text' then left(new.body, 140)
    when 'plan' then 'Proposed a plan: ' || coalesce((select pl.title from public.plans pl where pl.id = new.plan_id), 'tap to see it')
    when 'pledge' then 'Made a pledge: ' || coalesce((select pl.body from public.pledges pl where pl.id = new.pledge_id), 'tap to bet on it')
    when 'voice' then 'Sent a voice note 🎙️'
    else 'New message'
  end;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', coalesce(sender, 'Someone') || ' · ' || coalesce(gname, 'Orbit'),
           'body', body,
           'sound', 'default',
           'channelId', 'chat',
           'priority', 'high',
           'data', jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', new.group_id)
         ))
    into payload
    from public.push_tokens t
    join public.group_members m on m.user_id = t.user_id and m.group_id = new.group_id
   where t.user_id is distinct from new.user_id
     and private.can_push(t.user_id, 'chat')
     and not exists (select 1 from public.blocks b where b.user_id = t.user_id and b.blocked_id = new.user_id);

  if payload is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := payload,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  return new;
exception when others then
  return new;
end $$;

alter publication supabase_realtime add table public.reports;
