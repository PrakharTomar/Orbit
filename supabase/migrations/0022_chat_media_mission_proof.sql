-- V4.8: photos and voice notes in chat, and proof for Secret Missions.
--
-- Chat: a message can now be a photo (with an optional caption in body) or a voice note. Files live in
-- the same private buckets as daily photos and voice notes, under <group>/<you>/..., so the existing
-- storage rules already let only group members see them and only you upload them.
--
-- Secret Mission: after doing your mission you add proof (a photo or a voice note) and tap "I did it".
-- Proof is stored as a game entry 'secret-mission:proof', and other people's proof stays hidden by the
-- database until Sunday of that week, when every mission is revealed.

alter table public.messages add column photo_path text check (char_length(photo_path) <= 200);
alter table public.messages add column audio_path text check (char_length(audio_path) <= 200);
alter table public.messages add column duration_ms int check (duration_ms between 500 and 181000);

alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'plan', 'voice', 'pledge', 'photo', 'audio'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  (kind = 'text' and body is not null)
  or (kind = 'plan' and plan_id is not null)
  or (kind = 'voice' and voice_id is not null)
  or (kind = 'pledge' and pledge_id is not null)
  or (kind = 'photo' and photo_path is not null)
  or (kind = 'audio' and audio_path is not null and duration_ms is not null)
);

-- Members can send text, photos and voice notes, as themselves, with files from their own folder.
drop policy "members send text" on public.messages;
create policy "members send messages" on public.messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_member(group_id)
    and kind in ('text', 'photo', 'audio')
    and (photo_path is null or photo_path like group_id::text || '/' || (select auth.uid())::text || '/%')
    and (audio_path is null or audio_path like group_id::text || '/' || (select auth.uid())::text || '/%')
  );

-- How a photo or voice note reads in a notification.
create or replace function private.chat_text(m public.messages, lang text) returns text
language sql stable security definer set search_path = '' as $$
  select case m.kind
    when 'text' then left(m.body, 140)
    when 'photo' then private.localize('Sent a photo 📷', lang) || coalesce(': ' || left(m.body, 100), '')
    when 'audio' then private.localize('Sent a voice note 🎙️', lang)
    when 'plan' then private.localize('Proposed a plan: ' || coalesce((select pl.title from public.plans pl where pl.id = m.plan_id), 'tap to see it'), lang)
    when 'pledge' then private.localize('Made a pledge: ' || coalesce((select pl.body from public.pledges pl where pl.id = m.pledge_id), 'tap to bet on it'), lang)
    when 'voice' then private.localize('Sent a voice note 🎙️', lang)
    else private.localize('New message', lang)
  end;
$$;
revoke execute on function private.chat_text(public.messages, text) from public, anon, authenticated;

insert into private.push_phrases (ord, pattern, hinglish) values
  (36, '^Sent a photo 📷$', 'Photo bheji 📷');

-- Secret Mission proof stays hidden from everyone but its owner until that week's Sunday.
drop policy "members see game entries" on public.game_entries;
create policy "members see game entries" on public.game_entries for select to authenticated
  using (
    private.is_member(group_id)
    and (
      game_id <> 'secret-mission:proof'
      or user_id = (select auth.uid())
      or private.week_start(day) < private.week_start(public.today_ist())
      or extract(isodow from public.today_ist()) = 7
    )
  );

-- Nightly clean-up: chat photos and voice notes are kept for a year (like daily photos), and voice
-- notes inside games (Hum It, mission proof, live rounds) are cleared after a week like game photos.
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
    where p.photo_path <> 'expired' and p.day < public.today_ist() - 365)
  union
  (select 'photos', pp.photo_path from public.plan_photos pp
    where pp.photo_path <> 'expired' and pp.created_at < now() - interval '365 days')
  union
  (select 'photos', m.photo_path from public.messages m
    where m.photo_path is not null and m.photo_path <> 'expired' and m.created_at < now() - interval '365 days')
  union
  (select 'voice', m.audio_path from public.messages m
    where m.audio_path is not null and m.audio_path <> 'expired' and m.created_at < now() - interval '365 days')
  limit max_items;
$$;

create or replace function public.mark_expired(photo_paths text[], voice_paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.game_entries set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.daily_posts set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.plan_photos set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.voice_notes set audio_path = 'expired' where audio_path = any (voice_paths);
  update public.game_entries set value = 'expired' where value = any (voice_paths);
  update public.messages set photo_path = 'expired' where photo_path = any (photo_paths);
  update public.messages set audio_path = 'expired' where audio_path = any (voice_paths);
end $$;
