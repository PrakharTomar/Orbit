-- Chat notifications: each phone registers its push address; when someone posts in the chat,
-- the database asks Expo's free push service to notify everyone else in the group.
-- pg_net sends the request in the background, so posting a message never waits for it.

create extension if not exists pg_net;

create table public.push_tokens (
  token text primary key check (char_length(token) <= 200),
  user_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
create policy "see own push tokens" on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));

-- A phone can switch accounts, so the token moves to whoever registers it last.
create or replace function public.register_push_token(t text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_tokens (token, user_id)
  select t, (select auth.uid())
  where (select auth.uid()) is not null and t like 'ExponentPushToken[%]'
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
$$;

create or replace function public.unregister_push_token(t text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = t and user_id = (select auth.uid());
$$;

revoke execute on function public.register_push_token(text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- Builds the notification for a new chat row and sends it to everyone else in the group.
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
   where t.user_id is distinct from new.user_id;

  if payload is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := payload,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  return new;
exception when others then
  -- A notification problem must never stop the message itself.
  return new;
end $$;

create trigger messages_push after insert on public.messages
  for each row execute function private.push_chat();
