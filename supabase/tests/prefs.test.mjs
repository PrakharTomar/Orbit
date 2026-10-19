// Tests the Orbit migration against an in-process Postgres with stand-ins for Supabase's auth and storage schemas.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';

const migration = readFileSync(process.argv[2], 'utf8');
const db = new PGlite({ extensions: { pgcrypto } });

const stubs = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create publication supabase_realtime;
grant usage on schema public, auth, storage, extensions to anon, authenticated;
`;

await db.exec(stubs);
await db.exec(migration);
await db.exec(`
grant all on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on storage.objects, storage.buckets to authenticated;
alter table storage.objects enable row level security;
`);

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ok  ', name); }
  else { failed++; console.log('  FAIL', name, extra); }
}

async function as(uid, sql, params = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.exec('set role authenticated');
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
  }
}
async function fails(uid, sql, params = []) {
  try { await as(uid, sql, params); return false; } catch { return true; }
}
const admin = (sql, params = []) => db.query(sql, params);
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}')`, [A, B]);
const g = (await as(A, `select * from public.create_group('Quiet Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
const count = async () => (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
let n = await count();
await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'hi')`, [g.id, A]);
check('chat push by default', (await count()) === n + 1);
await as(B, `update public.profiles set notify_prefs = '{"chat": false}' where id = $1`, [B]);
n = await count();
await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'hello?')`, [g.id, A]);
check('chat off: no push', (await count()) === n);
// Quiet hours covering now (IST): from one hour ago to one hour ahead.
const now = (await admin(`select to_char((now() at time zone 'Asia/Kolkata') - interval '1 hour','HH24:MI') f, to_char((now() at time zone 'Asia/Kolkata') + interval '1 hour','HH24:MI') t`)).rows[0];
await as(B, `update public.profiles set notify_prefs = jsonb_build_object('quietFrom', $2::text, 'quietTo', $3::text) where id = $1`, [B, now.f, now.t]);
n = await count();
await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'late night')`, [g.id, A]);
check('quiet hours: no push', (await count()) === n);
await as(B, `update public.profiles set notify_prefs = '{"quietFrom": "03:00", "quietTo": "03:01"}' where id = $1`, [B]);
n = await count();
await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'daytime')`, [g.id, A]);
check('outside quiet hours: push', (await count()) === n + 1 || (await admin(`select to_char(now() at time zone 'Asia/Kolkata','HH24:MI') t`)).rows[0].t === '03:00');
await as(A, `update public.profiles set notify_prefs = '{"reactions": false}' where id = $1`, [A]);
await as(A, `select public.register_push_token('ExponentPushToken[aaa]')`);
const msg = (await admin(`select id from public.messages where user_id=$1 order by id desc limit 1`, [A])).rows[0].id;
n = await count();
await as(B, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'message',$3,'🔥')`, [g.id, B, String(msg)]);
check('reactions off: no push', (await count()) === n);
check('settings must be an object', await fails(B, `update public.profiles set notify_prefs = '[1]' where id = $1`, [B]));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
