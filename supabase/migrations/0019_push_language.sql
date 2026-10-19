-- V4.5: notifications in each person's language (English or Hinglish).
--   The app saves your language on your profile. Every push the server sends goes through push_to,
--   push_chat or push_reaction, which now rewrite the message for Hinglish speakers using the
--   sentence patterns in private.push_phrases (English stays as it is). A mixed group gets both.

alter table public.profiles add column lang text not null default 'en' check (lang in ('en', 'hinglish'));

create table private.push_phrases (
  ord int primary key,
  pattern text not null,     -- a whole-message regular expression, anchored with ^ and $
  hinglish text not null     -- the replacement; \1, \2 are the parts the pattern captured
);

insert into private.push_phrases (ord, pattern, hinglish) values
  (1,  '^(.+) is on the way 🚇$', '\1 raaste mein hai 🚇'),
  (2,  '^(.+) has arrived 📍$', '\1 pahunch gaya 📍'),
  (3,  '^(.+) split the bill 💸$', '\1 ne bill split kiya 💸'),
  (4,  '^Your share for (.+) is ₹(.+)$', '\1 ke liye tumhara hissa ₹\2'),
  (5,  '^New report in (.+)$', '\1 mein naya report'),
  (6,  '^Someone flagged a (.+)\. Open Us → Group admin to review\.$', 'Kisi ne ek \1 flag kiya. Us → Group admin mein dekho.'),
  (7,  '^(.+) reacted (.+)$', '\1 ne \2 react kiya'),
  (8,  '^to your photo$', 'tumhari photo pe'),
  (9,  '^to “(.*)”$', '“\1” pe'),
  (10, '^Proposed a plan: (.*)$', 'Plan propose kiya: \1'),
  (11, '^Made a pledge: (.*)$', 'Pledge liya: \1'),
  (12, '^Sent a voice note 🎙️$', 'Voice note bheja 🎙️'),
  (13, '^New message$', 'Naya message'),
  (14, '^Gift pool for (.+) 🎁$', '\1 ke liye gift pool 🎁'),
  (15, '^(.+) started one: (.+)\. Chip in from Us → Birthdays \(shh, it''s a surprise\)\.$', '\1 ne shuru kiya: \2. Us → Birthdays se chip in karo (shh, surprise hai).'),
  (16, '^It''s (.+)''s birthday today! 🎂$', 'Aaj \1 ka birthday hai! 🎂'),
  (17, '^(.+)''s birthday is tomorrow 🎈$', 'Kal \1 ka birthday hai 🎈'),
  (18, '^Wish them in (.+)\.$', '\1 mein wish karo.'),
  (19, '^Plan something with (.+), or start a gift pool in Us\.$', '\1 ke saath kuch plan karo, ya Us mein gift pool shuru karo.'),
  (20, '^(.+) dropped in at (.+) 📍$', '\1 abhi \2 pe hai 📍'),
  (21, '^Free till ([0-9:]+ [ap]m)(.*)\. Coming\?$', '\1 tak free\2. Aa rahe ho?'),
  (22, '^(.+) is coming 🏃$', '\1 aa raha hai 🏃'),
  (23, '^To (.+)\.$', '\1 pe.'),
  (24, '^(.+) asked if you can call 📞$', '\1 pooch rahe hain, call kar sakte ho? 📞'),
  (25, '^(.+) could use someone to talk to 💬$', '\1 ko kisi se baat karni hai 💬'),
  (26, '^(.+) would love some company 🫂$', '\1 ko kisi ka saath chahiye 🫂'),
  (27, '^Just between you( · .*)$', 'Bas tumhare beech\1'),
  (28, '^(.*) · only you got this\.$', '\1 · sirf tumhe mila hai.'),
  (29, '^(.*) · only you and ([0-9]+) other got this\.$', '\1 · sirf tumhe aur \2 aur ko mila hai.'),
  (30, '^(.+) is calling you now 📞$', '\1 abhi call kar rahe hain 📞'),
  (31, '^(.+) is free to talk 💬$', '\1 baat karne ko free hain 💬'),
  (32, '^(.+) will reach out later today$', '\1 aaj baad mein baat karenge'),
  (33, '^You reached out, and they answered\.$', 'Tumne haath badhaya, aur unhone jawab diya.');

create or replace function private.localize(t text, lang text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  if t is null or lang is distinct from 'hinglish' then
    return t;
  end if;
  for r in select pattern, hinglish from private.push_phrases order by ord loop
    t := regexp_replace(t, r.pattern, r.hinglish);
  end loop;
  return t;
exception when others then
  return t;
end $$;
revoke execute on function private.localize(text, text) from public, anon, authenticated;

-- Plans, check-ins, splits, birthdays, gift pools, drop-ins, "Need to talk?" and reports.
create or replace function private.push_to(users uuid[], title text, body text, data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', private.localize(title, p.lang),
           'body', private.localize(body, p.lang),
           'sound', 'default', 'channelId', 'chat', 'data', data))
    into payload
    from public.push_tokens t
    left join public.profiles p on p.id = t.user_id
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

-- Chat: same as before (settings, blocks), with the body in the reader's language.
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
           'body', case when new.kind = 'text' then body else private.localize(body, p.lang) end,
           'sound', 'default',
           'channelId', 'chat',
           'priority', 'high',
           'data', jsonb_build_object('kind', 'chat', 'tab', 'chat', 'groupId', new.group_id)
         ))
    into payload
    from public.push_tokens t
    join public.group_members m on m.user_id = t.user_id and m.group_id = new.group_id
    left join public.profiles p on p.id = t.user_id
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

-- Reactions: same as before, in the owner's language.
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
           'title', private.localize(reactor || ' reacted ' || new.emoji, p.lang),
           'body', private.localize('to ' || what, p.lang),
           'sound', 'default',
           'channelId', 'chat',
           'data', jsonb_build_object('kind', 'reaction', 'tab', case when new.target_kind = 'post' then 'today' else 'chat' end, 'groupId', new.group_id)
         ))
    into payload
    from public.push_tokens t
    left join public.profiles p on p.id = t.user_id
   where t.user_id = owner;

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
