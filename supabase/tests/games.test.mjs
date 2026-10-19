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
const g = (await as(A, `select * from public.create_group('Game Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
const D2 = '00000000-0000-0000-0000-00000000000d';
await admin(`insert into auth.users (id, email) values ($1, 'dev@example.com')`, [D2]);
await as(D2, `select * from public.join_group($1)`, [g.invite_code]);
const gamePts = async (u) => (await admin(`select coalesce(sum(points),0)::int s from public.points_ledger where group_id = $1 and user_id = $2 and reason = 'game'`, [g.id, u])).rows[0].s;
const entry = (u, gameId, cell, value, photo = null) => as(u, `insert into public.game_entries (group_id, user_id, game_id, cell, value, photo_path) values ($1, $2, $3, $4, $5, $6)
  on conflict (group_id, user_id, day, game_id, cell) do update set value = excluded.value, photo_path = excluded.photo_path`, [g.id, u, gameId, cell, value, photo]);

// Play points
await entry(B, 'same-shot', 0, null, 'x.jpg');
check('Same Shot photo earns +10', (await gamePts(B)) === 10);
await entry(A, 'same-shot:vote', 0, B);
check('votes earn no play points', (await gamePts(A)) === 0);
await entry(A, 'two-truths', 0, 'I ate 6 momos'); await entry(A, 'two-truths', 1, 'I ran 5 km');
check('Two Truths: no points until all 3 statements', (await gamePts(A)) === 0);
await entry(A, 'two-truths', 2, 'I slept at 10');
check('Two Truths: +10 once all 3 are in', (await gamePts(A)) === 10);
await entry(A, 'two-truths', 2, 'I slept at 11');
check('Two Truths: editing does not pay twice', (await gamePts(A)) === 10);
for (const [i, L] of [[0, 'a'], [1, 'b'], [25, 'z']]) await entry(D2, 'alphabet-hunt', i, null, `${L}.jpg`);
check('Alphabet Hunt: letters up to Z (cell 25) allowed, +10 once per week', (await gamePts(D2)) === 10);
check('cells above 25 refused', await fails(D2, `insert into public.game_entries (group_id, user_id, game_id, cell, photo_path) values ($1, $2, 'alphabet-hunt', 26, 'x.jpg')`, [g.id, D2]));
await entry(B, 'secret-mission', 0, 'done');
await entry(B, 'secret-mission:spot', 0, A);
check('Secret Mission: done earns +10, spotting earns nothing extra', (await gamePts(B)) === 20);
const longId = 'two-truths:guess:' + A;
check('long guess ids (with a member id) are allowed', !(await fails(B, `insert into public.game_entries (group_id, user_id, game_id, cell, value) values ($1, $2, $3, 0, '1')`, [g.id, B, 'hum-it:guess:' + A])));

// Secrets
await as(A, `insert into public.game_secrets (group_id, user_id, game_id, secret) values ($1, $2, 'two-truths', '2')`, [g.id, A]);
check('nobody can read another person’s secret directly', (await as(B, 'select * from public.game_secrets')).rows.length === 0);
check('author can read their own secret', (await as(A, 'select * from public.game_secrets')).rows.length === 1);
const rev = async (u) => (await as(u, `select public.reveal_secret($1, $2, public.today_ist(), 'two-truths') s`, [g.id, A])).rows[0].s;
check('secret stays hidden before you guess', (await rev(B)) === null);
await entry(B, longId, 0, '1');
check('secret is revealed after you guess', (await rev(B)) === '2');
check('author sees their own secret', (await rev(A)) === '2');
check('strangers never see it', (await rev(C)) === null);
check('cannot keep a secret for someone else', await fails(B, `insert into public.game_secrets (group_id, user_id, game_id, secret) values ($1, $2, 'hum-it', 'x')`, [g.id, A]));
await admin(`insert into public.game_secrets (group_id, user_id, day, game_id, secret) values ($1, $2, public.today_ist() - 1, 'hum-it', 'Kesariya')`, [g.id, A]);
check('yesterday’s secrets are open to the group', (await as(D2, `select public.reveal_secret($1, $2, public.today_ist() - 1, 'hum-it') s`, [g.id, A])).rows[0].s === 'Kesariya');

// Know-me quiz
for (const [u, t] of [[A, 'A1'], [B, 'B1'], [D2, 'D1']]) await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1, $2, public.today_ist() - 3, $3)`, [g.id, u, t]);
for (const [u, t] of [[A, 'A2'], [B, 'B2']]) await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1, $2, public.today_ist() - 2, $3)`, [g.id, u, t]);
for (const [u, t] of [[B, 'B3'], [D2, 'D3']]) await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1, $2, public.today_ist() - 1, $3)`, [g.id, u, t]);
const quiz = (await as(B, `select * from public.know_me_quiz($1, public.today_ist())`, [g.id])).rows;
const featured = quiz[0]?.featured;
const days = [...new Set(quiz.map((r) => String(r.q_day)))];
const okShape = days.every((d) => quiz.filter((r) => String(r.q_day) === d && r.option_user === featured).length === 1);
check('quiz has one right answer per question', quiz.length > 0 && okShape, JSON.stringify(quiz.map((r) => [r.q_day, r.option_user === featured, r.body])));
check('quiz only uses days the featured member answered', quiz.every((r) => quiz.some((x) => String(x.q_day) === String(r.q_day) && x.option_user === featured)));
check('strangers get no quiz', (await as(C, `select * from public.know_me_quiz($1, public.today_ist())`, [g.id])).rows.length === 0);
const sameFeatured = (await as(D2, `select distinct featured from public.know_me_quiz($1, public.today_ist())`, [g.id])).rows;
check('everyone gets the same featured member', sameFeatured.length <= 1 && (!sameFeatured.length || sameFeatured[0].featured === featured));

// Secret missions
const mine = async (u) => (await as(u, `select * from public.my_mission($1)`, [g.id])).rows[0];
const ma = await mine(A), mb = await mine(B), md = await mine(D2);
const targets = [ma?.target, mb?.target, md?.target];
check('everyone gets a mission', targets.every(Boolean) && [ma, mb, md].every((m) => m.task && m.task.length > 5));
check('nobody targets themselves', ma.target !== A && mb.target !== B && md.target !== D2);
check('every member is someone’s target', new Set(targets).size === 3);
check('you only see your own mission', (await as(A, `select * from public.my_mission($1)`, [g.id])).rows.length === 1);
check('strangers get no mission', (await as(C, `select * from public.my_mission($1)`, [g.id])).rows.length === 0);
const reveal = (await as(A, `select * from public.mission_reveal($1)`, [g.id])).rows;
check('reveal lists every member’s mission for a week', reveal.length === 3 && reveal.every((r) => r.user_id !== r.target));
check('assignment helper is not callable directly', await fails(A, `select * from private.mission_assignments($1, current_date)`, [g.id]));
const solo = (await as(C, `select * from public.create_group('Solo')`)).rows[0];
check('a 1-person group gets no mission', (await as(C, `select * from public.my_mission($1)`, [solo.id])).rows.length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
