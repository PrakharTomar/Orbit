-- V5.5.1: the stats page's feedback list says which groups each person is in (so it can be searched
-- by group, like the people list), and keeps the latest 500 instead of 50.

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
                   from (select fb.id, coalesce(p.name, 'Former member') name, fb.rating, fb.body, fb.context, fb.created_at at,
                                (select string_agg(gr.name, ', ' order by gr.name)
                                   from public.group_members gm join public.groups gr on gr.id = gm.group_id
                                  where gm.user_id = fb.user_id) groups
                           from public.feedback fb left join public.profiles p on p.id = fb.user_id
                          order by fb.created_at desc limit 500) f),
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
