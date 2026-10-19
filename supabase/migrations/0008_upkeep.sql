-- V3.1: keeping Orbit inside the free plan.
-- 1. A nightly clean-up removes old media so photo storage stays under 1 GB:
--      game photos and Hum It recordings after 7 days, voice diary notes after 28 days,
--      daily photos after a year. The rows stay (points, Wrapped and history still count);
--      their file path becomes 'expired'.
--    pg_cron starts it at 03:30 IST; the "cleanup" Edge Function deletes the files through the
--    Storage API (deleting storage rows in SQL would leave the files behind).
-- 2. client_errors: the app reports crashes here so we hear about problems on friends' phones.

create extension if not exists pg_cron;

create table if not exists private.settings (
  key text primary key,
  value text not null
);
insert into private.settings (key, value)
values ('cleanup_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- Only the clean-up function (service role) may call these three.
create or replace function public.cleanup_check(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.settings where key = 'cleanup_secret' and value = t);
$$;

create or replace function public.cleanup_candidates(max_items int default 500)
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  (select 'photos', e.photo_path from public.game_entries e
    where e.photo_path is not null and e.photo_path <> 'expired' and e.day < public.today_ist() - 7)
  union
  (select 'voice', e.value from public.game_entries e
    where e.game_id = 'hum-it' and e.value like '%.m4a' and e.day < public.today_ist() - 7)
  union
  (select 'voice', v.audio_path from public.voice_notes v
    where v.audio_path <> 'expired' and v.day < public.today_ist() - 28)
  union
  (select 'photos', p.photo_path from public.daily_posts p
    where p.photo_path <> 'expired' and p.day < public.today_ist() - 365)
  limit max_items;
$$;

create or replace function public.mark_expired(photo_paths text[], voice_paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.game_entries set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.daily_posts set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.voice_notes set audio_path = 'expired' where audio_path = any (voice_paths);
  update public.game_entries set value = 'expired' where game_id = 'hum-it' and value = any (voice_paths);
end $$;

revoke execute on function public.cleanup_check(text) from public, anon, authenticated;
revoke execute on function public.cleanup_candidates(int) from public, anon, authenticated;
revoke execute on function public.mark_expired(text[], text[]) from public, anon, authenticated;
grant execute on function public.cleanup_check(text) to service_role;
grant execute on function public.cleanup_candidates(int) to service_role;
grant execute on function public.mark_expired(text[], text[]) to service_role;

-- Nightly at 03:30 IST (22:00 UTC).
select cron.schedule(
  'orbit-cleanup',
  '0 22 * * *',
  $$select net.http_post(
      url := 'https://fgnkucmkghyedenorczs.supabase.co/functions/v1/cleanup',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select value from private.settings where key = 'cleanup_secret'))
    )$$
);

-- Crash reports from the app. Anyone signed in can add their own; nobody can read them through the app.
create table public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  message text not null check (char_length(message) <= 500),
  stack text check (char_length(stack) <= 4000),
  context text check (char_length(context) <= 200),
  created_at timestamptz not null default now()
);
alter table public.client_errors enable row level security;
create policy "report own errors" on public.client_errors for insert to authenticated
  with check (user_id = (select auth.uid()));
grant insert on public.client_errors to authenticated;
