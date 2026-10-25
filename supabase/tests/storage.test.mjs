// Tests the nightly storage care: trimming old games, the 60-day chat voice notes, and storage alerts.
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
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, metadata jsonb);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create publication supabase_realtime;
grant usage on schema public, auth, storage, extensions to anon, authenticated;
`);
await db.exec(migration);
await db.exec(`grant all on all tables in schema public to authenticated; grant usage, select on all sequences in schema public to authenticated;`);

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ok  ', name); } else { failed++; console.log('  FAIL', name, extra); }
}
async function as(uid, sql, params = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.exec('set role authenticated');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function fails(uid, sql) { try { await as(uid, sql); return false; } catch { return true; } }
const admin = (sql, params = []) => db.query(sql, params);
const one = async (sql, params = []) => (await admin(sql, params)).rows[0];

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'owner@x.com','{"full_name":"Aman"}'),($2,'b@x.com','{"full_name":"Riya"}')`, [A, B]);
const g = (await as(A, `select * from public.create_group('Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);

// ---------------------------------------------------------------- trimming old games
async function round(status, ageDays, moves) {
  const r = await one(`insert into public.game_rounds (group_id, game_id, started_by, status, created_at) values ($1, 'story', $2, $3, now() - make_interval(days => $4)) returning id`, [g.id, A, status, ageDays]);
  for (let i = 0; i < moves; i++) await admin(`insert into public.party_moves (round_id, match, step, user_id, kind, value) values ($1, 1, $2, $3, 'sentence', 'once upon a time')`, [r.id, i, i % 2 ? A : B]);
  await admin(`insert into public.round_words (round_id, match, user_id, word, role) values ($1, 1, $2, 'mango', 'crowd')`, [r.id, A]);
  return r.id;
}
const recentDone = await round('done', 1, 3);      // still openable in the app: keep
const oldDone = await round('done', 4, 5);         // ended 4 days ago: trim
const oldOpen = await round('playing', 5, 2);      // unfinished, 5 days: keep for now
const ancientOpen = await round('playing', 9, 4);  // unfinished, 9 days: trim
const movesOf = async (id) => (await one(`select count(*)::int n from public.party_moves where round_id = $1`, [id])).n;
const wordsOf = async (id) => (await one(`select count(*)::int n from public.round_words where round_id = $1`, [id])).n;

check('people cannot run the trim themselves', await fails(A, `select private.trim_old_rounds()`));
const deleted = (await one(`select private.trim_old_rounds() n`)).n;
check('trim deletes the moves of old games only', deleted === 9, `deleted ${deleted}`);
check('a game from yesterday keeps its moves (its results can still be opened)', (await movesOf(recentDone)) === 3 && (await wordsOf(recentDone)) === 1);
check('a game that ended 4 days ago loses its moves and words', (await movesOf(oldDone)) === 0 && (await wordsOf(oldDone)) === 0);
check('an unfinished 5-day-old game is kept', (await movesOf(oldOpen)) === 2);
check('an abandoned 9-day-old game is trimmed', (await movesOf(ancientOpen)) === 0);
check('the move count is saved on the game first', (await one(`select move_count from public.game_rounds where id = $1`, [oldDone])).move_count === 5);
check('trimmed games themselves stay (stats and Wrapped still count them)', (await one(`select count(*)::int n from public.game_rounds where group_id = $1`, [g.id])).n === 4);
check('running it again changes nothing', (await one(`select private.trim_old_rounds() n`)).n === 0 && (await one(`select move_count from public.game_rounds where id = $1`, [oldDone])).move_count === 5);

// ---------------------------------------------------------------- chat voice notes: 60 days
await admin(`insert into public.messages (group_id, user_id, kind, audio_path, duration_ms, created_at) values
  ($1,$2,'audio','g/a/old.m4a',3000, now() - interval '61 days'),
  ($1,$2,'audio','g/a/new.m4a',3000, now() - interval '30 days')`, [g.id, A]);
const cand = (await admin(`select * from public.cleanup_candidates()`)).rows.map((r) => `${r.bucket}:${r.path}`);
check('a 61-day-old chat voice note is cleaned up', cand.includes('voice:g/a/old.m4a'));
check('a 30-day-old chat voice note is kept', !cand.includes('voice:g/a/new.m4a'));
await admin(`select public.mark_expired($1, $2)`, [[], ['g/a/old.m4a']]);
check('the expired note is marked so the chat can say so', (await one(`select audio_path from public.messages where duration_ms = 3000 and created_at < now() - interval '60 days'`)).audio_path === 'expired');

// ---------------------------------------------------------------- storage alerts
await admin(`insert into private.settings (key, value) values ('owner_emails', 'owner@x.com')`);
await as(A, `select public.register_push_token('ExponentPushToken[owner]')`);
await as(B, `select public.register_push_token('ExponentPushToken[riya]')`);
const pushes = async () => (await admin(`select body from net.calls where url like '%exp.host%' order by id`)).rows.flatMap((r) => r.body);
await admin(`delete from net.calls`);
await admin(`insert into private.settings (key, value) values ('db_limit_mb', '100000'), ('files_limit_mb', '1')`);
await admin(`insert into storage.objects (bucket_id, name, metadata) values ('voice','a.m4a','{"size": 650000}')`); // 62% of 1 MB
await admin(`select private.storage_alerts()`);
let p = await pushes();
check('files past 60% → the owner gets one push', p.length === 1 && p[0].to === 'ExponentPushToken[owner]' && /file storage is 62% full/.test(p[0].title), JSON.stringify(p));
check('the push opens the stats page', p[0]?.data?.open === 'stats');
check('the database (far from full) sends nothing', !p.some((x) => /database/.test(x.title)));
await admin(`select private.storage_alerts()`);
check('no repeat while it stays in the same band', (await pushes()).length === 1);
await admin(`insert into storage.objects (bucket_id, name, metadata) values ('voice','b.m4a','{"size": 120000}')`); // 73%
await admin(`select private.storage_alerts()`);
p = await pushes();
check('another push when it reaches 70%', p.length === 2 && /73% full/.test(p[1].title));
await admin(`delete from storage.objects`);
await admin(`select private.storage_alerts()`);
check('dropping below 50% resets the alert', (await one(`select value from private.settings where key = 'storage_alert_files'`)).value === '0');
await admin(`insert into storage.objects (bucket_id, name, metadata) values ('voice','c.m4a','{"size": 700000}')`);
await admin(`select private.storage_alerts()`);
check('…so climbing back past 60% alerts again', (await pushes()).length === 3);
check('people cannot trigger alerts themselves', await fails(A, `select private.storage_alerts()`));
check('the nightly job is scheduled', (await one(`select count(*)::int n from cron.jobs where name = 'orbit-storage-care' and cmd like '%storage_care%'`)).n === 1);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
