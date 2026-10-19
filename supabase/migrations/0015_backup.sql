-- V3.8: weekly backup.
-- backup_dump returns every row of every app table as one JSON document. Only the server
-- (service_role) can call it, and only with the backup secret, which lives here and in GitHub.
-- The `backup` Edge Function hands it to the weekly GitHub job, which stores it encrypted.
-- Device push tokens are left out: they're useless in a restore and phones re-register anyway.

insert into private.settings (key, value)
values ('backup_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

create or replace function public.backup_dump(t text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  rows jsonb;
  out jsonb := jsonb_build_object('taken_at', now(), 'tables', '{}'::jsonb);
begin
  if not exists (select 1 from private.settings where key = 'backup_secret' and value = t) then
    raise exception 'Not allowed';
  end if;
  for r in
    select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'push_tokens'
     order by table_name
  loop
    execute format('select coalesce(jsonb_agg(x), ''[]''::jsonb) from public.%I x', r.table_name) into rows;
    out := jsonb_set(out, array['tables', r.table_name::text], rows);
  end loop;
  return out;
end $$;

revoke execute on function public.backup_dump(text) from public, anon, authenticated;
grant execute on function public.backup_dump(text) to service_role;
