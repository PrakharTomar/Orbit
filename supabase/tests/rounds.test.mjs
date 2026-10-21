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
async function fails(uid, sql, params = []) {
  try {
    await as(uid, sql, params);
    return false;
  } catch {
    return true;
  }
}
const admin = (sql, params = []) => db.query(sql, params);
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{}')`, [A, B, C]);
const g = (await as(A, `select * from public.create_group('Round Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
const calls = async () => (await admin(`select * from net.calls order by id`)).rows;

// Start: lobby, starter is in, a card goes to chat and the group is notified.
let n0 = (await calls()).length;
const r = (await as(A, `select * from public.start_round($1, 'color-hunt')`, [g.id])).rows[0];
check('a round starts in the lobby', r.status === 'lobby' && r.code.length === 8);
check('the starter is a player', (await admin(`select count(*)::int n from public.round_players where round_id = $1`, [r.id])).rows[0].n === 1);
const card = (await admin(`select * from public.messages where kind = 'round'`)).rows[0];
check('a round card goes to the chat', card && card.round_id === r.id && card.user_id === A);
const push = (await calls()).slice(n0).at(-1)?.body?.[0];
check('friends are told: "Started Color Hunt! Tap to join 🎮"', push?.body === 'Started Color Hunt! Tap to join 🎮' && push?.to === 'ExponentPushToken[bbb]', JSON.stringify(push));
check('outsiders cannot start rounds in your group', await fails(C, `select * from public.start_round($1, 'color-hunt')`, [g.id]));
check('unknown games are refused', await fails(A, `select * from public.start_round($1, 'chess')`, [g.id]));
check('members see rounds, outsiders do not', (await as(B, `select count(*)::int n from public.game_rounds`)).rows[0].n === 1 && (await as(C, `select count(*)::int n from public.game_rounds`)).rows[0].n === 0);
check('nobody can write rounds directly', await fails(B, `update public.game_rounds set status = 'done' where id = $1`, [r.id]) || (await admin(`select status from public.game_rounds where id = $1`, [r.id])).rows[0].status === 'lobby');

// Start needs a friend; only the starter can start.
check('cannot start alone', await fails(A, `select public.begin_round($1)`, [r.id]));
check('outsiders cannot join', await fails(C, `select public.join_round($1)`, [r.id]));
await as(B, `select public.join_round($1)`, [r.id]);
await as(B, `select public.join_round($1)`, [r.id]); // twice is fine
check('friends join once', (await admin(`select count(*)::int n from public.round_players where round_id = $1`, [r.id])).rows[0].n === 2);
check('only the starter can start', await fails(B, `select public.begin_round($1)`, [r.id]));
n0 = (await calls()).length;
await as(A, `select public.begin_round($1)`, [r.id]);
check('starting makes it playing', (await admin(`select status from public.game_rounds where id = $1`, [r.id])).rows[0].status === 'playing');
const go = (await calls()).slice(n0).at(-1)?.body?.[0];
check('players get "🎮 Color Hunt is on!"', go?.title === '🎮 Color Hunt is on!' && go?.to === 'ExponentPushToken[bbb]', JSON.stringify(go));

// Moves are ordinary game rows that earn no daily points.
const gid = `live:${r.code}:color-hunt`;
for (let i = 0; i < 9; i++) await as(A, `insert into public.game_entries (group_id, user_id, game_id, cell, photo_path) values ($1,$2,$3,$4,$5)`, [g.id, A, gid, i, `${g.id}/${A}/c${i}.jpg`]);
check('9 round photos earn no daily points', (await admin(`select count(*)::int n from public.points_ledger where reason = 'game'`)).rows[0].n === 0);

// Secrets: hidden until you guess, revealed to all once the round is over.
const tt = `live:${r.code}:two-truths`;
await as(B, `insert into public.game_secrets (group_id, user_id, game_id, secret) values ($1,$2,$3,'2')`, [g.id, B, tt]);
const peek = async () => (await as(A, `select public.reveal_secret($1,$2,public.today_ist(),$3) s`, [g.id, B, tt])).rows[0].s;
check('a round secret stays hidden while playing', (await peek()) === null);

// Finishing: each player is done; when all are, the round ends.
await as(A, `select public.finish_my_round($1)`, [r.id]);
check('still playing while someone is not done', (await admin(`select status from public.game_rounds where id = $1`, [r.id])).rows[0].status === 'playing');
check('outsiders cannot finish', await fails(C, `select public.finish_my_round($1)`, [r.id]));
await as(B, `select public.finish_my_round($1)`, [r.id]);
check('everyone done ends the round', (await admin(`select status from public.game_rounds where id = $1`, [r.id])).rows[0].status === 'done');
check('round secrets are revealed once it is over', (await peek()) === '2');
check('cannot join a finished round', await fails(B, `select public.join_round($1)`, [r.id]));

// Ending early, and the open-round limit.
const r2 = (await as(B, `select * from public.start_round($1, 'most-likely')`, [g.id])).rows[0];
check('only the starter (or an admin) can end a round', !(await fails(A, `select public.end_round($1)`, [r2.id])));
check('admin ended it', (await admin(`select status from public.game_rounds where id = $1`, [r2.id])).rows[0].status === 'done');
for (const game of ['hum-it', 'same-shot', 'caption-it']) await as(A, `select * from public.start_round($1, $2)`, [g.id, game]);
check('at most three open games at once', await fails(A, `select * from public.start_round($1, 'know-me')`, [g.id]));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
