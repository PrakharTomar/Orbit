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
const D = '00000000-0000-0000-0000-00000000000d';
const E = '00000000-0000-0000-0000-00000000000e';
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{}'),($4,'d@x','{"full_name":"Dev"}'),($5,'e@x','{"full_name":"Esha"}')`, [A, B, C, D, E]);
const g = (await as(A, `select * from public.create_group('Talk Gang')`)).rows[0];
for (const u of [B, D, E]) await as(u, `select * from public.join_group($1)`, [g.invite_code]);
for (const [u, t] of [[A, 'aaa'], [B, 'bbb'], [D, 'ddd'], [E, 'eee']]) await as(u, `select public.register_push_token($1)`, [`ExponentPushToken[${t}]`]);
await as(E, `insert into public.blocks (user_id, blocked_id) values ($1,$2)`, [E, B]); // Esha blocked Riya

check('pick at least one friend', await fails(B, `select public.send_talk_signal($1, $2, 'vent', null)`, [g.id, []]));
check('up to 3 friends', await fails(B, `select public.send_talk_signal($1, $2, 'vent', null)`, [g.id, [A, D, E, C]]));
check('outsiders cannot send', await fails(C, `select public.send_talk_signal($1, $2, 'vent', null)`, [g.id, [A]]));
check('someone who blocked you cannot be the only one', await fails(B, `select public.send_talk_signal($1, $2, 'vent', null)`, [g.id, [E]]));
const n0 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
const sid = (await as(B, `select public.send_talk_signal($1, $2, 'call', 'Rough day') id`, [g.id, [A, E]])).rows[0].id;
let sent = (await admin(`select * from net.calls order by id`)).rows.slice(n0);
check('only the chosen friends are told (and not someone who blocked you)', sent.length === 1 && sent[0].body.length === 1 && sent[0].body[0].to === 'ExponentPushToken[aaa]');
check('the push is gentle and private', sent[0].body[0].title === 'Riya asked if you can call 📞' && sent[0].body[0].body === 'Rough day · only you got this.');
check('the chosen friend can see it', (await as(A, `select kind from public.talk_signals`)).rows[0]?.kind === 'call');
check('the rest of the group cannot', (await as(D, `select * from public.talk_signals`)).rows.length === 0 && (await as(D, `select * from public.talk_signal_to`)).rows.length === 0);
const fromDev = (await as(D, `select public.send_talk_signal($1, $2, 'vent', null) id`, [g.id, [B]])).rows[0].id;
check('the group admin cannot see a signal not sent to them', (await as(A, `select count(*)::int n from public.group_members where user_id=$1 and role='admin'`, [A])).rows[0].n === 1 && (await as(A, `select * from public.talk_signals where id=$1`, [fromDev])).rows.length === 0 && (await as(A, `select * from public.talk_signal_to where signal_id=$1`, [fromDev])).rows.length === 0);
check('outsiders cannot', (await as(C, `select * from public.talk_signals`)).rows.length === 0);
check('the sender sees who got it', (await as(B, `select user_id from public.talk_signal_to where signal_id=$1`, [sid])).rows.length === 1);

const n1 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(A, `select public.reply_talk_signal($1, 'calling')`, [sid]);
sent = (await admin(`select * from net.calls order by id`)).rows.slice(n1);
check('the sender hears the reply', sent.length === 1 && sent[0].body[0].to === 'ExponentPushToken[bbb]' && sent[0].body[0].title === 'Aman is calling you now 📞');
check('people it was not sent to cannot reply', await fails(D, `select public.reply_talk_signal($1, 'free')`, [sid]));
check('a made-up reply is refused', await fails(A, `select public.reply_talk_signal($1, 'nah')`, [sid]));

const sid2 = (await as(B, `select public.send_talk_signal($1, $2, 'company', '') id`, [g.id, [D]])).rows[0].id;
check('a new signal replaces your last', (await admin(`select ended from public.talk_signals where id=$1`, [sid])).rows[0].ended === true);
check('an empty note is stored as none', (await admin(`select note from public.talk_signals where id=$1`, [sid2])).rows[0].note === null);
check('others cannot end it', await fails(D, `select public.end_talk_signal($1)`, [sid2]));
await as(B, `select public.end_talk_signal($1)`, [sid2]);
check('"I\'m okay now" ends it', (await admin(`select ended from public.talk_signals where id=$1`, [sid2])).rows[0].ended === true);
check('no replies after it ends', await fails(D, `select public.reply_talk_signal($1, 'free')`, [sid2]));
check('it fades after 6 hours', (await admin(`select extract(epoch from until - created_at)::int s from public.talk_signals where id=$1`, [sid2])).rows[0].s === 21600);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
