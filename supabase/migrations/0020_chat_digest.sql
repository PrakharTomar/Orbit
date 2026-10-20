-- V4.6: one chat notification per group, like WhatsApp.
--   Every chat push now carries a tag ("chat-<group id>"), so a new message replaces the group's
--   notification on the phone instead of adding another one. The notification lists what you
--   haven't seen yet, newest first (up to 4 lines, then "+N more"), with the count in the title.
--   "Seen" means: you opened the chat (the app calls mark_chat_seen) or you sent a message there.

alter table public.group_members add column chat_seen_at timestamptz;

-- The app calls this while you're looking at a group's chat.
create or replace function public.mark_chat_seen(gid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.group_members set chat_seen_at = now() where group_id = gid and user_id = auth.uid();
$$;
revoke execute on function public.mark_chat_seen(uuid) from public, anon;
grant execute on function public.mark_chat_seen(uuid) to authenticated;

-- One line of a message as it reads in a notification, in the reader's language.
create or replace function private.chat_text(m public.messages, lang text) returns text
language sql stable security definer set search_path = '' as $$
  select case m.kind
    when 'text' then left(m.body, 140)
    when 'plan' then private.localize('Proposed a plan: ' || coalesce((select pl.title from public.plans pl where pl.id = m.plan_id), 'tap to see it'), lang)
    when 'pledge' then private.localize('Made a pledge: ' || coalesce((select pl.body from public.pledges pl where pl.id = m.pledge_id), 'tap to bet on it'), lang)
    when 'voice' then private.localize('Sent a voice note 🎙️', lang)
    else private.localize('New message', lang)
  end;
$$;
revoke execute on function private.chat_text(public.messages, text) from public, anon, authenticated;

insert into private.push_phrases (ord, pattern, hinglish) values
  (34, '^([0-9]+) new messages$', '\1 naye messages'),
  (35, '^\+([0-9]+) more$', '+\1 aur');

create or replace function private.push_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sender text;
  gname text;
  tag text := 'chat-' || new.group_id;
  payload jsonb;
begin
  select coalesce(p.name, 'Someone') into sender from public.profiles p where p.id = new.user_id;
  select g.name into gname from public.groups g where g.id = new.group_id;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', case when u.n <= 1 then coalesce(sender, 'Someone') || ' · ' || coalesce(gname, 'Orbit')
                         else coalesce(gname, 'Orbit') || ' · ' || private.localize(u.n || ' new messages', p.lang) end,
           'body', case when u.n <= 1 then private.chat_text(new, p.lang)
                        else u.lines || case when u.n > 4 then E'\n' || private.localize('+' || (u.n - 4) || ' more', p.lang) else '' end end,
           'tag', tag,
           'collapseId', tag,
           'sound', 'default',
           'channelId', 'chat',
           'priority', 'high',
           'data', jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', new.group_id)
         ))
    into payload
    from public.push_tokens t
    join public.group_members m on m.user_id = t.user_id and m.group_id = new.group_id
    left join public.profiles p on p.id = t.user_id
    -- What this reader hasn't seen: others' messages since they last opened the chat or wrote in it
    -- (and at most the last two days), skipping people they've blocked.
    cross join lateral (
      select greatest(
               m.chat_seen_at,
               (select max(o.created_at) from public.messages o where o.group_id = new.group_id and o.user_id = t.user_id),
               now() - interval '2 days'
             ) as since
    ) s
    cross join lateral (
      select count(*)::int as n,
             (select string_agg(l.line, E'\n' order by l.created_at desc)
                from (select coalesce(sp.name, 'Someone') || ': ' || private.chat_text(x, p.lang) as line, x.created_at
                        from public.messages x
                        left join public.profiles sp on sp.id = x.user_id
                       where x.group_id = new.group_id
                         and x.user_id is distinct from t.user_id
                         and x.created_at > s.since
                         and not exists (select 1 from public.blocks b where b.user_id = t.user_id and b.blocked_id = x.user_id)
                       order by x.created_at desc
                       limit 4) l) as lines
        from public.messages y
       where y.group_id = new.group_id
         and y.user_id is distinct from t.user_id
         and y.created_at > s.since
         and not exists (select 1 from public.blocks b where b.user_id = t.user_id and b.blocked_id = y.user_id)
    ) u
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
