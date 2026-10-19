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
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@x.com', '{}')`, [A]);
const secret = (await admin(`select value from private.settings where key = 'backup_secret'`)).rows[0]?.value;
check('a backup secret is made', typeof secret === 'string' && secret.length === 48);

async function asService(sql, params = []) {
  await db.exec('set role service_role');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
let denied = false;
try { await asService(`select public.backup_dump('wrong')`); } catch { denied = true; }
check('a wrong secret is refused', denied);
check('signed-in users cannot call it', await fails(A, `select public.backup_dump($1)`, [secret]));

await admin(`insert into public.push_tokens (user_id, token) values ($1, 'ExponentPushToken[x]')`, [A]);
const dump = (await asService(`select public.backup_dump($1) as d`, [secret])).rows[0].d;
check('it includes profiles', Array.isArray(dump.tables.profiles) && dump.tables.profiles.some((p) => p.id === A));
check('it includes every app table', ['groups', 'messages', 'plans', 'points_ledger', 'reports', 'blocks'].every((t) => t in dump.tables));
check('push tokens are left out', !('push_tokens' in dump.tables));
check('it is stamped with a time', !!dump.taken_at);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
