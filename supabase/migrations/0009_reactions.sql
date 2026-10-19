-- V3.3: reactions and replies.
-- Everyone can react to a chat message or a daily photo with one emoji (tap again to change or remove it).
-- Chat messages can reply to another message or to someone's daily photo.
-- The person reacted to gets a push ("Riya reacted ❤️ to your photo").

create table public.reactions (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_kind text not null check (target_kind in ('message', 'post')),
  target_id text not null check (char_length(target_id) <= 40),
  emoji text not null check (emoji in ('❤️', '😂', '🔥', '😮', '😢', '👏')),
  created_at timestamptz not null default now(),
  primary key (target_kind, target_id, user_id)
);
create index reactions_group_idx on public.reactions (group_id, created_at desc);

alter table public.reactions enable row level security;
create policy "members see reactions" on public.reactions for select to authenticated
  using (private.is_member(group_id));
create policy "react as yourself" on public.reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(group_id));
create policy "change own reaction" on public.reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_member(group_id));
create policy "remove own reaction" on public.reactions for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.reactions to authenticated;

-- The target must belong to the same group (so nobody can react across groups).
create or replace function private.check_reaction_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.target_kind = 'message' and not exists (
    select 1 from public.messages m where m.id::text = new.target_id and m.group_id = new.group_id
  ) then
    raise exception 'That message is not in this group';
  end if;
  if new.target_kind = 'post' and not exists (
    select 1 from public.daily_posts p where p.id::text = new.target_id and p.group_id = new.group_id
  ) then
    raise exception 'That photo is not in this group';
  end if;
  return new;
end $$;
create trigger reactions_target before insert or update on public.reactions
  for each row execute function private.check_reaction_target();

alter table public.reactions replica identity full;
alter publication supabase_realtime add table public.reactions;

-- Replies
alter table public.messages add column reply_to bigint references public.messages (id) on delete set null;
alter table public.messages add column reply_post uuid references public.daily_posts (id) on delete set null;

-- Push to the person whose message or photo got a reaction.
create or replace function private.push_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  what text;
  reactor text;
  payload jsonb;
begin
  if new.target_kind = 'message' then
    select m.user_id, '“' || left(coalesce(m.body, 'your message'), 60) || '”' into owner, what
      from public.messages m where m.id::text = new.target_id;
  else
    select p.user_id, 'your photo' into owner, what from public.daily_posts p where p.id::text = new.target_id;
  end if;
  if owner is null or owner = new.user_id then
    return new;
  end if;
  select coalesce(name, 'Someone') into reactor from public.profiles where id = new.user_id;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', reactor || ' reacted ' || new.emoji,
           'body', 'to ' || what,
           'sound', 'default',
           'channelId', 'chat',
           'data', jsonb_build_object('kind', 'reaction', 'tab', case when new.target_kind = 'post' then 'today' else 'chat' end, 'groupId', new.group_id)
         ))
    into payload
    from public.push_tokens t where t.user_id = owner;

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
create trigger reactions_push after insert on public.reactions
  for each row execute function private.push_reaction();
