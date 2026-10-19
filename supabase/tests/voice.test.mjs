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
const g = (await as(A, `select * from public.create_group('Voice Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
const ins = (uid, path, ms = 15000) => as(uid, `insert into public.voice_notes (group_id, user_id, audio_path, duration_ms) values ($1, $2, $3, $4)
  on conflict (group_id, user_id, day) do update set audio_path = excluded.audio_path, duration_ms = excluded.duration_ms`, [g.id, uid, path, ms]);
await ins(B, `${g.id}/${B}/v1.m4a`);
const cards = (await as(A, `select * from public.messages where kind = 'voice'`)).rows;
check('voice note drops one chat card', cards.length === 1 && cards[0].user_id === B);
const pts1 = (await as(B, `select coalesce(sum(points),0)::int s from public.points_ledger where user_id = $1 and reason = 'voice'`, [B])).rows[0].s;
check('voice note gives +5', pts1 === 5, String(pts1));
await ins(B, `${g.id}/${B}/v2.m4a`, 20000);
const cards2 = (await as(A, `select * from public.messages where kind = 'voice'`)).rows.length;
const pts2 = (await as(B, `select coalesce(sum(points),0)::int s from public.points_ledger where user_id = $1 and reason = 'voice'`, [B])).rows[0].s;
check('re-recording keeps one card and no extra points', cards2 === 1 && pts2 === 5, `${cards2} cards, ${pts2} pts`);
check('card still points at the note after re-recording', (await as(A, `select m.voice_id = v.id ok from public.messages m join public.voice_notes v on v.id = m.voice_id`)).rows[0]?.ok === true);
check('cannot backdate a voice note', await fails(B, `insert into public.voice_notes (group_id, user_id, day, audio_path, duration_ms) values ($1, $2, public.today_ist() - 1, 'x', 5000)`, [g.id, B]));
check('cannot post a voice note as someone else', await fails(B, `insert into public.voice_notes (group_id, user_id, audio_path, duration_ms) values ($1, $2, 'x', 5000)`, [g.id, A]));
check('notes longer than 61 s are refused', await fails(A, `insert into public.voice_notes (group_id, user_id, audio_path, duration_ms) values ($1, $2, 'x', 90000)`, [g.id, A]));
check('stranger cannot hear voice notes', (await as(C, 'select * from public.voice_notes')).rows.length === 0);
check('voice cards cannot be faked directly', await fails(B, `insert into public.messages (group_id, user_id, kind, voice_id) select group_id, user_id, 'voice', id from public.voice_notes limit 1`));
check('text messages still work', !(await fails(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'hi')`, [g.id, B])));
check('upload into own voice folder works', !(await fails(B, `insert into storage.objects (bucket_id, name) values ('voice', $1)`, [`${g.id}/${B}/v3.m4a`])));
check('cannot upload into someone else’s voice folder', await fails(B, `insert into storage.objects (bucket_id, name) values ('voice', $1)`, [`${g.id}/${A}/x.m4a`]));
check('stranger cannot hear group audio', (await as(C, `select * from storage.objects where bucket_id = 'voice'`)).rows.length === 0);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
