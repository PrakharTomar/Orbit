// Tests the app tour flag, in an in-process Postgres.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';

const migration = readFileSync(process.argv[2], 'utf8');
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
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
`);
// An account made before the tour existed: load the migrations up to 0033, add the person, then the rest.
const cut = migration.indexOf('-- 0034_app_tour.sql');
await db.exec(migration.slice(0, cut));
const OLD = '00000000-0000-0000-0000-0000000000a1';
const NEW = '00000000-0000-0000-0000-0000000000b2';
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'old@x', '{"full_name":"Old"}')`, [OLD]);
await db.exec(migration.slice(cut));
await db.exec(`grant all on all tables in schema public to authenticated;`);
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'new@x', '{"full_name":"New"}')`, [NEW]);

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log('  ok  ', name);
  } else {
    failed++;
    console.log('  FAIL', name, extra);
  }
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
const needed = async (uid) => (await as(uid, `select public.tour_needed() n`)).rows[0].n;

check('people who already use Orbit skip the tour', (await needed(OLD)) === false);
check('a new person gets the tour', (await needed(NEW)) === true);
await as(NEW, `select public.finish_tour()`);
check('once finished (or skipped), not again', (await needed(NEW)) === false);
check('signed out: no tour', (await needed(null)) === false);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
