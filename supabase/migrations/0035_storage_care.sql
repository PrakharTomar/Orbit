-- Keeping Orbit inside the free plan as it grows. Runs every night (pg_cron, 02:10 IST):
--
-- 1. Old games are trimmed. A party game stores every single move (each vote, clue, sentence) so its
--    results screen can be rebuilt. The app only opens games from the last 2 days, so once a game ended
--    more than 3 days ago (or was started more than 7 days ago and never finished) its moves and secret
--    words are deleted. The number of moves is kept on the game first (game_rounds.move_count), so stats
--    stay right. Points, the leaderboard and Wrapped never read moves, so nothing anyone sees changes.
-- 2. Voice notes in the chat now last 60 days (they were kept a year); the nightly clean-up removes the
--    file and the chat shows "This voice note has expired".
-- 3. The owners get a push when the database or file storage passes 60% of the plan (again at 70%, 80%...).
--    Limits default to the free plan (500 MB database, 1 GB files); change private.settings
--    'db_limit_mb' / 'files_limit_mb' after an upgrade.

-- ---------------------------------------------------------------- 1. trim old games
alter table public.game_rounds add column if not exists move_count int;

create or replace function private.trim_old_rounds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  ids uuid[];
  n int;
begin
  select coalesce(array_agg(r.id), '{}') into ids
    from public.game_rounds r
   where ((r.status = 'done' and r.created_at < now() - interval '3 days') or r.created_at < now() - interval '7 days')
     and (exists (select 1 from public.party_moves p where p.round_id = r.id)
          or exists (select 1 from public.round_words w where w.round_id = r.id));
  if cardinality(ids) = 0 then
    return 0;
  end if;
  update public.game_rounds g
     set move_count = coalesce(g.move_count, 0) + c.n
    from (select p.round_id, count(*)::int as n from public.party_moves p where p.round_id = any (ids) group by p.round_id) c
   where g.id = c.round_id;
  delete from public.party_moves where round_id = any (ids);
  get diagnostics n = row_count;
  delete from public.round_words where round_id = any (ids);
  return n;
end $$;
revoke execute on function private.trim_old_rounds() from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. chat voice notes: 60 days
create or replace function public.cleanup_candidates(max_items int default 500)
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  (select 'photos', e.photo_path from public.game_entries e
    where e.photo_path is not null and e.photo_path <> 'expired' and e.day < public.today_ist() - 7)
  union
  (select 'voice', e.value from public.game_entries e
    where e.value like '%.m4a' and e.day < public.today_ist() - 7)
  union
  (select 'voice', v.audio_path from public.voice_notes v
    where v.audio_path <> 'expired' and v.day < public.today_ist() - 28)
  union
  (select 'photos', p.photo_path from public.daily_posts p
    where p.photo_path <> 'expired' and (
      p.day < public.today_ist() - 28
      or (p.day < public.today_ist() - 14 and exists (
        select 1 from public.weekly_collages w
        where w.group_id = p.group_id and w.status = 'done' and p.day between w.week_start and w.week_start + 6))))
  union
  (select 'photos', pp.photo_path from public.plan_photos pp
    where pp.photo_path <> 'expired' and pp.created_at < now() - interval '365 days')
  union
  (select 'photos', m.photo_path from public.messages m
    where m.photo_path is not null and m.photo_path <> 'expired' and m.created_at < now() - interval '365 days')
  union
  (select 'voice', m.audio_path from public.messages m
    where m.audio_path is not null and m.audio_path <> 'expired' and m.created_at < now() - interval '60 days')
  union
  (select 'photos', b.photo_path from public.bucket_items b
    where b.photo_path is not null and b.photo_path <> 'expired' and b.done_at < now() - interval '365 days')
  limit max_items;
$$;
grant execute on function public.cleanup_candidates(int) to service_role;

-- ---------------------------------------------------------------- 3. storage alerts for the owners
create or replace function private.storage_alerts() returns void
language plpgsql security definer set search_path = '' as $$
declare
  db_pct numeric;
  files_pct numeric;
  db_limit numeric := coalesce((select value::numeric from private.settings where key = 'db_limit_mb'), 500);
  files_limit numeric := coalesce((select value::numeric from private.settings where key = 'files_limit_mb'), 1024);
  k text;
  pct numeric;
  lvl int;
  last int;
begin
  db_pct := pg_database_size(current_database()) / (db_limit * 1048576.0) * 100;
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) / (files_limit * 1048576.0) * 100 into files_pct from storage.objects o;
  foreach k in array array['db', 'files'] loop
    pct := case k when 'db' then db_pct else files_pct end;
    lvl := case when pct >= 60 then least(100, floor(pct / 10) * 10)::int else 0 end;
    last := coalesce((select value::int from private.settings where key = 'storage_alert_' || k), 0);
    if lvl > last then
      perform private.push_owners(
        case k when 'db' then 'Orbit''s database is ' else 'Orbit''s file storage is ' end || round(pct) || '% full',
        'Open Settings → Stats to see what''s using it.',
        jsonb_build_object('open', 'stats'));
      insert into private.settings (key, value) values ('storage_alert_' || k, lvl::text)
        on conflict (key) do update set value = excluded.value;
    elsif pct < 50 and last > 0 then
      -- back to comfortable: alert again if it ever climbs past 60% later
      update private.settings set value = '0' where key = 'storage_alert_' || k;
    end if;
  end loop;
end $$;
revoke execute on function private.storage_alerts() from public, anon, authenticated;

create or replace function private.storage_care() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.trim_old_rounds();
  perform private.storage_alerts();
end $$;
revoke execute on function private.storage_care() from public, anon, authenticated;

select cron.schedule('orbit-storage-care', '40 20 * * *', 'select private.storage_care()');
