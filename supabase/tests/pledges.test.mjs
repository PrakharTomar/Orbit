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
const g = (await as(A, `select * from public.create_group('Bet Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
const D2 = '00000000-0000-0000-0000-00000000000d';
await admin(`insert into auth.users (id, email) values ($1, 'dev@example.com')`, [D2]);
await as(D2, `select * from public.join_group($1)`, [g.invite_code]);
// Give B and D some points to bet with.
await admin(`insert into public.points_ledger (group_id, user_id, points, reason, ref) values ($1, $2, 60, 'seed', 'x'), ($1, $3, 20, 'seed', 'x')`, [g.id, B, D2]);
const bal = async (u) => (await admin(`select coalesce(sum(points),0)::int s from public.points_ledger where group_id = $1 and user_id = $2`, [g.id, u])).rows[0].s;

// Making pledges
const pl = (await as(A, `insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Gym 4 times', public.today_ist() + 3) returning *`, [g.id, A])).rows[0];
check('member can make a pledge', !!pl?.id);
check('pledge drops a chat card', (await as(B, `select * from public.messages where kind = 'pledge' and pledge_id = $1`, [pl.id])).rows.length === 1);
check('deadline more than 30 days away is refused', await fails(A, `insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Far', public.today_ist() + 40)`, [g.id, A]));
check('deadline in the past is refused', await fails(A, `insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Past', public.today_ist() - 1)`, [g.id, A]));
check('cannot pledge for someone else', await fails(B, `insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Not me', public.today_ist())`, [g.id, A]));
check('cannot create a pledge already marked done', await fails(A, `insert into public.pledges (group_id, user_id, body, deadline, status) values ($1, $2, 'Cheat', public.today_ist(), 'done')`, [g.id, A]));
check('stranger cannot see pledges', (await as(C, 'select * from public.pledges')).rows.length === 0);

// Betting
await as(B, `select public.predict($1, true, 25)`, [pl.id]);
check('bet takes the stake from the balance', (await bal(B)) === 35, String(await bal(B)));
check('cannot bet twice', await fails(B, `select public.predict($1, false, 10)`, [pl.id]));
check('cannot bet on your own pledge', await fails(A, `select public.predict($1, true, 10)`, [pl.id]));
check('cannot bet more than your balance', await fails(D2, `select public.predict($1, false, 25)`, [pl.id]));
await as(D2, `select public.predict($1, false, 10)`, [pl.id]);
check('only 10, 25 or 50 allowed', await fails(D2, `select public.predict($1, false, 7)`, [pl.id]));
check('stranger cannot bet', await fails(C, `select public.predict($1, true, 10)`, [pl.id]));
check('bets cannot be written directly', await fails(B, `insert into public.predictions (pledge_id, user_id, will_happen, stake) values ($1, $2, true, 50)`, [pl.id, C]));
check('pledge status cannot be edited directly', (await as(A, `update public.pledges set status = 'done' where id = $1 returning id`, [pl.id])).rows.length === 0);
check('members see who bet what', (await as(A, `select * from public.predictions where pledge_id = $1`, [pl.id])).rows.length === 2);

// Resolving
check('only the doer can mark it', await fails(B, `select public.resolve_pledge($1, true)`, [pl.id]));
const aBefore = await bal(A);
await as(A, `select public.resolve_pledge($1, true)`, [pl.id]);
check('right bet pays double the stake', (await bal(B)) === 85, String(await bal(B)));
check('wrong bet loses the stake', (await bal(D2)) === 10, String(await bal(D2)));
check('doer gets +25 for doing it', (await bal(A)) === aBefore + 25);
check('cannot resolve twice', await fails(A, `select public.resolve_pledge($1, false)`, [pl.id]));
check('betting closes once settled', await fails(D2, `select public.predict($1, true, 10)`, [pl.id]));

// Automatic failure after the deadline
const old = (await admin(`insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Wake at 6', public.today_ist() - 2) returning *`, [g.id, A])).rows[0];
await admin(`insert into public.predictions (pledge_id, user_id, will_happen, stake) values ($1, $2, false, 10)`, [old.id, D2]);
check('too late to mark an expired pledge done', await fails(A, `select public.resolve_pledge($1, true)`, [old.id]));
const settled = (await as(B, `select public.settle_pledges($1) n`, [g.id])).rows[0].n;
check('expired pledge fails automatically', settled === 1 && (await admin(`select status from public.pledges where id = $1`, [old.id])).rows[0].status === 'failed');
check('"won’t happen" bettors get paid on a failure', (await bal(D2)) === 30, String(await bal(D2)));
check('settling again changes nothing', (await as(B, `select public.settle_pledges($1) n`, [g.id])).rows[0].n === 0 && (await bal(D2)) === 30);
check('strangers cannot settle a group', (await as(C, `select public.settle_pledges($1) n`, [g.id])).rows[0].n === 0);
const graceP = (await admin(`insert into public.pledges (group_id, user_id, body, deadline) values ($1, $2, 'Grace', public.today_ist() - 1) returning *`, [g.id, A])).rows[0];
await as(B, `select public.settle_pledges($1)`, [g.id]);
check('a pledge stays open on the day after its deadline', (await admin(`select status from public.pledges where id = $1`, [graceP.id])).rows[0].status === 'open');
await as(A, `select public.resolve_pledge($1, true)`, [graceP.id]);
check('and can still be marked done that day', (await admin(`select status from public.pledges where id = $1`, [graceP.id])).rows[0].status === 'done');

// Free-time radar
check('mark own free time today', !(await fails(B, `insert into public.availability (group_id, user_id, day, slot) values ($1, $2, public.today_ist(), 'evening')`, [g.id, B])));
check('mark a slot 6 days ahead', !(await fails(B, `insert into public.availability (group_id, user_id, day, slot) values ($1, $2, public.today_ist() + 6, 'lunch')`, [g.id, B])));
check('7 days ahead is refused', await fails(B, `insert into public.availability (group_id, user_id, day, slot) values ($1, $2, public.today_ist() + 7, 'lunch')`, [g.id, B]));
check('cannot mark someone else free', await fails(B, `insert into public.availability (group_id, user_id, day, slot) values ($1, $2, public.today_ist(), 'lunch')`, [g.id, A]));
check('only lunch or evening', await fails(B, `insert into public.availability (group_id, user_id, day, slot) values ($1, $2, public.today_ist(), 'night')`, [g.id, B]));
check('members see free times', (await as(A, 'select * from public.availability')).rows.length === 2);
check('stranger cannot see free times', (await as(C, 'select * from public.availability')).rows.length === 0);
check('cannot unmark someone else', (await as(A, `delete from public.availability where user_id = $1 returning user_id`, [B])).rows.length === 0);
check('unmark own free time', (await as(B, `delete from public.availability where user_id = $1 and slot = 'lunch' returning user_id`, [B])).rows.length === 1);
check('text messages still work', !(await fails(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'hi')`, [g.id, B])));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
