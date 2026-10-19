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
await admin(`insert into auth.users (id, email, raw_user_meta_data) values
  ($1, 'aman@example.com', '{"full_name":"Aman"}'), ($2, 'riya@example.com', '{}'), ($3, 'x@example.com', '{}')`, [A, B, C]);
const g = (await as(A, `select * from public.create_group('Wrap Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.id ? g.invite_code : '']);
const today = (await admin(`select public.today_ist()::text d`)).rows[0].d;
const first = today.slice(0, 8) + '01';
// Photos: A posts 3 days in a row ending today (if the month allows), B posts today.
const dayOff = (n) => admin(`select (public.today_ist() - $1::int)::text d`, [n]).then((r) => r.rows[0].d);
for (const n of [0, 1, 2]) {
  const d = await dayOff(n);
  if (d >= first) await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1, $2, $3, 'p.jpg')`, [g.id, A, d]);
}
await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1, $2, public.today_ist(), 'q.jpg')`, [g.id, B]);
await as(A, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'hi'), ($1, $2, 'yo')`, [g.id, A]);
await as(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'hey')`, [g.id, B]);
await as(B, `insert into public.game_entries (group_id, user_id, game_id, cell, value) values ($1, $2, 'most-likely', 0, $3), ($1, $2, 'caption-it:vote', 0, $3)`, [g.id, B, A]);
const w = (await as(A, `select public.group_wrapped($1, public.today_ist()) w`, [g.id])).rows[0].w;
console.log(JSON.stringify(w).slice(0, 600));
const pa = w.people.find((p) => p.user_id === A);
const pb = w.people.find((p) => p.user_id === B);
const aDays = [0, 1, 2].filter((n) => true).length; // at most 3
check('month is this month', w.month === today.slice(0, 7));
check('photos counted', w.photos === pa.photos + pb.photos && pb.photos === 1);
check('best run for A is the run of days posted', pa.best_run === pa.photos);
check('full house today counted', w.full_house_days >= 1);
check('text messages counted per person', pa.messages === 2 && pb.messages === 1 && w.messages === 3);
check('votes are not counted as games', pb.games === 1 && w.games === 1);
check('people sorted by points', w.people[0].points >= w.people[1].points);
check('outsiders get nothing', (await as(C, `select public.group_wrapped($1, public.today_ist()) w`, [g.id])).rows[0].w === null);
const past = (await as(A, `select public.group_wrapped($1, public.today_ist() - 400) w`, [g.id])).rows[0].w;
check('an old month is empty but works', past.photos === 0 && past.days > 27);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
