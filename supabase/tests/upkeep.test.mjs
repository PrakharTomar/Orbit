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
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@x.com', '{}'), ($2, 'b@x.com', '{}')`, [A, B]);
const g = (await as(A, `select * from public.create_group('Keep')`)).rows[0];
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, cell, photo_path) values ($1,$2,public.today_ist()-8,'color-hunt',0,'old.jpg'),($1,$2,public.today_ist()-2,'color-hunt',1,'new.jpg')`, [g.id, A]);
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, cell, value) values ($1,$2,public.today_ist()-9,'hum-it',0,'g/a/hum.m4a'),($1,$2,public.today_ist()-9,'most-likely',0,'x')`, [g.id, A]);
await admin(`insert into public.voice_notes (group_id, user_id, day, audio_path, duration_ms) values ($1,$2,public.today_ist()-30,'g/a/v.m4a',5000),($1,$2,public.today_ist()-3,'g/a/v2.m4a',5000)`, [g.id, A]);
await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1,$2,public.today_ist()-400,'ancient.jpg'),($1,$2,public.today_ist()-10,'recent.jpg')`, [g.id, A]);
const c = (await admin(`select * from public.cleanup_candidates()`)).rows.map(r => `${r.bucket}:${r.path}`).sort();
console.log(c);
check('only old media is picked', JSON.stringify(c) === JSON.stringify(['photos:ancient.jpg','photos:old.jpg','voice:g/a/hum.m4a','voice:g/a/v.m4a']));
await admin(`select public.mark_expired($1, $2)`, [['old.jpg','ancient.jpg'], ['g/a/hum.m4a','g/a/v.m4a']]);
check('nothing left to clean after marking', (await admin(`select count(*)::int n from public.cleanup_candidates()`)).rows[0].n === 0);
check('rows are kept, paths expired', (await admin(`select count(*)::int n from public.game_entries where photo_path = 'expired' or value = 'expired'`)).rows[0].n === 2);
check('signed-in users cannot list candidates', await fails(A, `select * from public.cleanup_candidates()`));
check('signed-in users cannot read the secret check', await fails(A, `select public.cleanup_check('x')`));
const secret = (await admin(`select value from private.settings where key='cleanup_secret'`)).rows[0].value;
check('secret check works', (await admin(`select public.cleanup_check($1) ok`, [secret])).rows[0].ok === true && (await admin(`select public.cleanup_check('nope') ok`)).rows[0].ok === false);
check('cron job scheduled', (await admin(`select count(*)::int n from cron.jobs where name='orbit-cleanup'`)).rows[0].n === 1);
check('can report own error', !(await fails(A, `insert into public.client_errors (message) values ('boom')`)));
check('cannot report as someone else', await fails(A, `insert into public.client_errors (user_id, message) values ($1, 'x')`, [B]));
check('cannot read errors', (await as(A, `select * from public.client_errors`).catch(() => ({ rows: [] }))).rows.length === 0);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
