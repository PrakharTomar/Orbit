-- V2 slice 1: voice diary and the Sunday episode.
-- Each person can keep one voice note a day per group (re-recording replaces it). Every new note drops a
-- card into the chat and earns +5 once a day. Audio lives in a private "voice" bucket, laid out like photos:
-- <group_id>/<user_id>/<file>.m4a.

create table public.voice_notes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.today_ist(),
  audio_path text not null,
  duration_ms int not null check (duration_ms between 1000 and 61000),
  created_at timestamptz not null default now(),
  unique (group_id, user_id, day)
);
create index voice_notes_group_day_idx on public.voice_notes (group_id, day);

alter table public.voice_notes enable row level security;

create policy "members hear voice notes" on public.voice_notes for select to authenticated
  using (private.is_member(group_id));
create policy "record own voice note today" on public.voice_notes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(group_id) and day = public.today_ist());
create policy "re-record own voice note today" on public.voice_notes for update to authenticated
  using (user_id = (select auth.uid()) and day = public.today_ist())
  with check (user_id = (select auth.uid()) and day = public.today_ist());

-- Chat cards for voice notes.
alter table public.messages add column voice_id uuid references public.voice_notes (id) on delete cascade;
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'plan', 'voice'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  (kind = 'text' and body is not null)
  or (kind = 'plan' and plan_id is not null)
  or (kind = 'voice' and voice_id is not null)
);

create or replace function public.on_voice_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A re-recording keeps its existing chat card; only the first note of the day posts one.
  if tg_op = 'INSERT' then
    insert into public.messages (group_id, user_id, kind, voice_id)
    values (new.group_id, new.user_id, 'voice', new.id);
  end if;
  perform public.award(new.group_id, new.user_id, 5, 'voice', new.day::text);
  return new;
end $$;
create trigger voice_note_posted
  after insert or update on public.voice_notes
  for each row execute function public.on_voice_note();

revoke execute on function public.on_voice_note() from public, anon, authenticated;

-- Private audio storage, 2 MB max per note (a 60-second note is about 0.4 MB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 2097152, array['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac'])
on conflict (id) do nothing;

create policy "members hear group voice" on storage.objects for select to authenticated
  using (bucket_id = 'voice' and private.is_member(((storage.foldername(name))[1])::uuid));
create policy "upload own voice" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'voice'
    and private.is_member(((storage.foldername(name))[1])::uuid)
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );
create policy "delete own voice" on storage.objects for delete to authenticated
  using (bucket_id = 'voice' and (storage.foldername(name))[2] = (select auth.uid())::text);

alter publication supabase_realtime add table public.voice_notes;
