-- V5.5: quick feedback, app usage, the owner's stats page, and instant crash alerts.
--
-- Feedback: anyone can send a star rating and/or a few words from the bottom of the Us tab.
-- Usage: each phone adds up how often Orbit was opened and how long it was used (and on which tab),
--   one row per person per day. Nothing about what was looked at, only the tab and the minutes.
-- Owners: the people whose emails are listed in private.settings 'owner_emails' (comma-separated; set
--   outside the migrations so no email is in the code). Only they can open the stats page.
-- Alerts: a real crash or error report, and every new feedback, sends the owners a notification
--   straight away. Expected "you can't do that" messages and server hiccups don't.

-- ---------------------------------------------------------------- owners
create or replace function private.owner_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(u.id), '{}')
    from auth.users u
   where lower(u.email) = any (
     string_to_array(replace(lower(coalesce((select value from private.settings where key = 'owner_emails'), '')), ' ', ''), ','));
$$;
revoke execute on function private.owner_ids() from public, anon, authenticated;

create or replace function public.am_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (select auth.uid()) = any (private.owner_ids());
$$;
revoke execute on function public.am_owner() from public, anon;
grant execute on function public.am_owner() to authenticated;

-- Sends the owners a notification, whatever their quiet hours (they asked to hear about these).
create or replace function private.push_owners(title text, body text, data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', title, 'body', body,
           'sound', 'default', 'channelId', 'chat', 'priority', 'high', 'data', data))
    into payload
    from public.push_tokens t
   where t.user_id = any (private.owner_ids());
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
revoke execute on function private.push_owners(text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- feedback
create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  rating smallint check (rating between 1 and 5),
  body text check (char_length(body) between 1 and 1000),
  context text check (char_length(context) <= 100),
  created_at timestamptz not null default now(),
  check (rating is not null or body is not null)
);
alter table public.feedback enable row level security;
-- No policies: written only through send_feedback, read only by the owners' stats.

create or replace function public.send_feedback(stars int, words text, ctx text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  msg text := nullif(btrim(coalesce(words, '')), '');
  who text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'Sign in first';
  end if;
  if stars is not null and stars not between 1 and 5 then
    raise exception 'Pick 1 to 5 stars';
  end if;
  if stars is null and msg is null then
    raise exception 'Pick some stars or write a few words';
  end if;
  if char_length(msg) > 1000 then
    raise exception 'That’s a bit long. Keep it under 1000 characters';
  end if;
  if (select count(*) from public.feedback where user_id = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Thanks, that’s plenty for today! Send more tomorrow';
  end if;
  insert into public.feedback (user_id, rating, body, context) values (uid, stars, msg, left(ctx, 100));

  select coalesce(p.name, 'Someone') into who from public.profiles p where p.id = uid;
  perform private.push_owners(
    '💬 Orbit feedback from ' || who,
    coalesce(repeat('⭐', stars) || ' ', '') || coalesce(left(msg, 140), ''),
    jsonb_build_object('kind', 'owner', 'tab', 'us', 'open', 'stats'));
end $$;
revoke execute on function public.send_feedback(int, text, text) from public, anon;
grant execute on function public.send_feedback(int, text, text) to authenticated;

-- ---------------------------------------------------------------- usage
create table public.usage_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  opens int not null default 0,
  seconds int not null default 0,
  tabs jsonb not null default '{}'::jsonb, -- seconds on each tab
  version text check (char_length(version) <= 40),
  primary key (user_id, day)
);
create index usage_days_day_idx on public.usage_days (day);
alter table public.usage_days enable row level security;
-- No policies: written only through log_usage, read only by the owners' stats.

-- The phone sends what it added up since last time: opens, seconds in the app, seconds per tab.
create or replace function public.log_usage(n_opens int, n_seconds int, tab_seconds jsonb, app_version text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  clean jsonb := '{}'::jsonb;
  k text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    return;
  end if;
  n_opens := least(greatest(coalesce(n_opens, 0), 0), 20);
  n_seconds := least(greatest(coalesce(n_seconds, 0), 0), 3 * 3600);
  if jsonb_typeof(tab_seconds) = 'object' then
    for k in select jsonb_object_keys(tab_seconds) loop
      if k in ('today', 'chat', 'plans', 'play', 'us') and jsonb_typeof(tab_seconds -> k) = 'number' then
        clean := clean || jsonb_build_object(k, least(greatest(round((tab_seconds ->> k)::numeric)::int, 0), 3 * 3600));
      end if;
    end loop;
  end if;
  if n_opens = 0 and n_seconds = 0 then
    return;
  end if;

  insert into public.usage_days as u (user_id, opens, seconds, tabs, version)
  values (uid, n_opens, n_seconds, clean, left(app_version, 40))
  on conflict (user_id, day) do update set
    opens = least(u.opens + excluded.opens, 1000),
    seconds = least(u.seconds + excluded.seconds, 86400),
    tabs = (select coalesce(jsonb_object_agg(s.key, least(s.total, 86400)), '{}'::jsonb)
              from (select t.key, sum(t.value::int)::int total
                      from (select key, value from jsonb_each_text(u.tabs)
                            union all
                            select key, value from jsonb_each_text(excluded.tabs)) t
                     group by t.key) s),
    version = coalesce(excluded.version, u.version);
end $$;
revoke execute on function public.log_usage(int, int, jsonb, text) from public, anon;
grant execute on function public.log_usage(int, int, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- crash alerts
-- Expected refusals (raised by Orbit's own checks, code P0001) and server hiccups aren't bugs.
create or replace function private.is_real_error(message text) returns boolean
language sql immutable set search_path = '' as $$
  select message not like '%"code":"P0001"%'
     and message !~* '(bad gateway|gateway time-?out|service unavailable|\m50[234]\M|jwt expired|failed to fetch|network request failed)';
$$;
revoke execute on function private.is_real_error(text) from public, anon, authenticated;

create or replace function private.alert_error() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  crashed boolean := coalesce(new.context, '') ~ '^(screen|crash)';
begin
  if not private.is_real_error(new.message) then
    return new;
  end if;
  -- The same problem again within the hour: one alert is enough. And never more than 10 an hour.
  if exists (select 1 from public.client_errors e
              where e.id <> new.id and e.message = new.message and e.created_at > now() - interval '1 hour') then
    return new;
  end if;
  if (select count(*) from public.client_errors e
       where e.created_at > now() - interval '1 hour' and private.is_real_error(e.message)) > 10 then
    return new;
  end if;
  select coalesce(p.name, 'Someone') into who from public.profiles p where p.id = new.user_id;
  perform private.push_owners(
    case when crashed then '🚨 Orbit crashed for ' else '⚠️ Orbit error for ' end || coalesce(who, 'someone'),
    left(new.message, 120) || ' · ' || left(coalesce(new.context, ''), 60),
    jsonb_build_object('kind', 'owner', 'tab', 'us', 'open', 'stats'));
  return new;
exception when others then
  return new;
end $$;

create trigger client_errors_alert after insert on public.client_errors
  for each row execute function private.alert_error();

-- ---------------------------------------------------------------- the owners' stats page
create or replace function public.owner_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t date := public.today_ist();
  r jsonb;
begin
  if not public.am_owner() then
    raise exception 'Only Orbit’s owner can see this';
  end if;

  select jsonb_build_object(
    'today', t,
    'people', (select count(*) from public.profiles),
    'new_people_7', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
    'groups', (select count(*) from public.groups),
    'active_today', (select count(*) from public.usage_days where day = t),
    'active_7', (select count(distinct user_id) from public.usage_days where day > t - 7),
    'active_30', (select count(distinct user_id) from public.usage_days where day > t - 30),
    'opens_7', (select coalesce(sum(opens), 0) from public.usage_days where day > t - 7),
    'minutes_7', (select coalesce(round(sum(seconds) / 60.0), 0) from public.usage_days where day > t - 7),
    'days', (select jsonb_agg(jsonb_build_object(
                      'day', d.day,
                      'people', coalesce(x.people, 0),
                      'opens', coalesce(x.opens, 0),
                      'minutes', coalesce(x.minutes, 0)) order by d.day)
               from (select t - i as day from generate_series(0, 13) i) d
               left join (select day, count(*) people, sum(opens) opens, round(sum(seconds) / 60.0) minutes
                            from public.usage_days where day > t - 14 group by day) x on x.day = d.day),
    'tabs', (select coalesce(jsonb_object_agg(s.key, s.minutes), '{}'::jsonb)
               from (select e.key, round(sum(e.value::numeric) / 60.0) minutes
                       from public.usage_days u, jsonb_each_text(u.tabs) e
                      where u.day > t - 30 group by e.key) s),
    -- Games in the last 30 days: daily plays (a person playing that day) and live rounds started.
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'daily', g.daily, 'rounds', g.rounds, 'players', g.players)
                                        order by g.daily + g.players desc, g.rounds desc), '[]'::jsonb)
                from (select coalesce(a.id, b.id) id, coalesce(a.daily, 0) daily, coalesce(b.rounds, 0) rounds, coalesce(b.players, 0) players
                        from (select split_part(e.game_id, ':', 1) id, count(distinct (e.user_id, e.group_id, e.day)) daily
                                from public.game_entries e
                               where e.day > t - 30 and e.game_id not like 'live:%'
                               group by 1) a
                        full join (select r.game_id id, count(*) rounds,
                                          coalesce(sum((select count(*) from public.round_players p where p.round_id = r.id)), 0) players
                                     from public.game_rounds r
                                    where r.created_at > now() - interval '30 days'
                                    group by r.game_id) b on b.id = a.id) g),
    'week', jsonb_build_object(
      'messages', (select count(*) from public.messages where created_at > now() - interval '7 days'),
      'photos', (select count(*) from public.daily_posts where day > t - 7),
      'answers', (select count(*) from public.daily_answers where day > t - 7),
      'plans', (select count(*) from public.plans where created_at > now() - interval '7 days'),
      'rounds', (select count(*) from public.game_rounds where created_at > now() - interval '7 days')),
    'members', (select coalesce(jsonb_agg(m order by m.last_active desc nulls last, m.name), '[]'::jsonb)
                  from (select p.id, p.name,
                               (select string_agg(gr.name, ', ' order by gr.name)
                                  from public.group_members gm join public.groups gr on gr.id = gm.group_id
                                 where gm.user_id = p.id) groups,
                               (select u.created_at from auth.users u where u.id = p.id) joined,
                               (select max(d.day) from public.usage_days d where d.user_id = p.id) last_active,
                               (select count(*) from public.usage_days d where d.user_id = p.id and d.day > t - 30) days_30,
                               (select coalesce(round(sum(d.seconds) / 60.0), 0) from public.usage_days d
                                 where d.user_id = p.id and d.day > t - 30) minutes_30,
                               (select d.version from public.usage_days d where d.user_id = p.id order by d.day desc limit 1) version
                          from public.profiles p) m),
    'rating', (select jsonb_build_object('average', round(avg(rating), 1), 'count', count(rating))
                 from public.feedback),
    'feedback', (select coalesce(jsonb_agg(f order by f.at desc), '[]'::jsonb)
                   from (select fb.id, coalesce(p.name, 'Former member') name, fb.rating, fb.body, fb.context, fb.created_at at
                           from public.feedback fb left join public.profiles p on p.id = fb.user_id
                          order by fb.created_at desc limit 50) f),
    'errors_7', (select count(*) from public.client_errors e
                  where e.created_at > now() - interval '7 days' and private.is_real_error(e.message)),
    'refusals_7', (select count(*) from public.client_errors e
                    where e.created_at > now() - interval '7 days' and not private.is_real_error(e.message)),
    'errors', (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb)
                 from (select e.id, coalesce(p.name, 'Someone') name, e.message, e.context, e.created_at at
                         from public.client_errors e left join public.profiles p on p.id = e.user_id
                        where private.is_real_error(e.message)
                        order by e.created_at desc limit 30) x),
    'storage', jsonb_build_object(
      'database_mb', round(pg_database_size(current_database()) / 1048576.0),
      'files_mb', (select coalesce(round(sum((o.metadata ->> 'size')::bigint) / 1048576.0), 0) from storage.objects o))
  ) into r;
  return r;
end $$;
revoke execute on function public.owner_stats() from public, anon;
grant execute on function public.owner_stats() to authenticated;
