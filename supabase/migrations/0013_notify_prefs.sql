-- V3.6: notification controls. Each person chooses which pushes they get (chat, reactions, plan updates)
-- and can set quiet hours (India time). Pushes during quiet hours are skipped; the message is still in the app.
-- Reminders scheduled on the phone follow the same settings on the phone itself.

alter table public.profiles add column notify_prefs jsonb not null default '{}'::jsonb
  check (jsonb_typeof(notify_prefs) = 'object' and pg_column_size(notify_prefs) < 2000);

-- kind: 'chat' | 'reaction' | 'plan'. Missing settings mean "on" and "no quiet hours".
create or replace function private.can_push(uid uuid, kind text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  p jsonb;
  now_t time := (now() at time zone 'Asia/Kolkata')::time;
  q_from time;
  q_to time;
  key text := case kind when 'reaction' then 'reactions' when 'plan' then 'plans' else 'chat' end;
begin
  select notify_prefs into p from public.profiles where id = uid;
  if p is null then
    return true;
  end if;
  if (p ->> key) = 'false' then
    return false;
  end if;
  if p ? 'quietFrom' and p ? 'quietTo' and p ->> 'quietFrom' is not null and p ->> 'quietTo' is not null then
    q_from := (p ->> 'quietFrom')::time;
    q_to := (p ->> 'quietTo')::time;
    if (q_from < q_to and now_t >= q_from and now_t < q_to)
       or (q_from > q_to and (now_t >= q_from or now_t < q_to)) then
      return false;
    end if;
  end if;
  return true;
exception when others then
  return true;
end $$;
revoke execute on function private.can_push(uuid, text) from public, anon, authenticated;

-- Chat pushes respect each person's settings.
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
     and private.can_push(t.user_id, 'chat');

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
  if owner is null or owner = new.user_id or not private.can_push(owner, 'reaction') then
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

-- Plan pushes (check-ins, bill splits) go through push_to, which now checks settings too.
create or replace function private.push_to(users uuid[], title text, body text, data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', t.token, 'title', title, 'body', body, 'sound', 'default', 'channelId', 'chat', 'data', data))
    into payload
    from public.push_tokens t
   where t.user_id = any (users)
     and private.can_push(t.user_id, coalesce(data ->> 'kind', 'plan'));
  if payload is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := payload,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
exception when others then
  null;
end $$;
