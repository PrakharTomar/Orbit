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
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{}'),($4,'d@x','{"full_name":"Dev"}')`, [A, B, C, D]);
const g = (await as(A, `select * from public.create_group('Bday Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(D, `select * from public.join_group($1)`, [g.invite_code]);
for (const [u, t] of [[A, 'aaa'], [B, 'bbb'], [D, 'ddd']]) await as(u, `select public.register_push_token($1)`, [`ExponentPushToken[${t}]`]);

// Birthdays
await as(B, `update public.profiles set birth_month = 2, birth_day = 29 where id = $1`, [B]);
check('you can save your birthday', (await admin(`select birth_month, birth_day from public.profiles where id=$1`, [B])).rows[0].birth_day === 29);
check('31 April is refused', await fails(A, `update public.profiles set birth_month = 4, birth_day = 31 where id = $1`, [A]));
check('month without day is refused', await fails(A, `update public.profiles set birth_month = 4, birth_day = null where id = $1`, [A]));
check('groupmates can see your birthday', (await as(A, `select birth_month from public.profiles where id=$1`, [B])).rows[0]?.birth_month === 2);
check('29 Feb counts on 28 Feb in a normal year', (await admin(`select private.is_birthday(2::smallint, 29::smallint, '2027-02-28') b`)).rows[0].b === true);
check('…but not in a leap year', (await admin(`select private.is_birthday(2::smallint, 29::smallint, '2028-02-28') b`)).rows[0].b === false);

// Gift pools
check('no pool for yourself', await fails(B, `select public.start_gift_pool($1,$2,'Sneakers',null)`, [g.id, B]));
check('outsiders cannot start one', await fails(C, `select public.start_gift_pool($1,$2,'Sneakers',null)`, [g.id, B]));
const n0 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
const pool = (await as(A, `select public.start_gift_pool($1,$2,'Concert tickets','aman@okicici') id`, [g.id, B])).rows[0].id;
const sent = (await admin(`select * from net.calls order by id`)).rows.slice(n0);
check('starting a pool pings everyone except the birthday person and organizer', sent.length === 1 && sent[0].body.length === 1 && sent[0].body[0].to === 'ExponentPushToken[ddd]');
check('one pool per person per year', await fails(D, `select public.start_gift_pool($1,$2,'Cake',null)`, [g.id, B]));
check('the birthday person cannot see their pool', (await as(B, `select * from public.gift_pools`)).rows.length === 0);
check('others can see it', (await as(D, `select idea from public.gift_pools`)).rows[0]?.idea === 'Concert tickets');
await as(D, `select public.chip_in($1, 500)`, [pool]);
await as(D, `select public.chip_in($1, 650)`, [pool]);
check('chipping in again updates your amount', (await admin(`select amount::text a from public.gift_chips where user_id=$1`, [D])).rows[0].a === '650.00');
check('the birthday person cannot chip into their own pool', await fails(B, `select public.chip_in($1, 100)`, [pool]));
check('the birthday person cannot see chips', (await as(B, `select * from public.gift_chips`)).rows.length === 0);
check('outsiders cannot chip in', await fails(C, `select public.chip_in($1, 100)`, [pool]));
check('negative amounts refused', await fails(A, `select public.chip_in($1, -5)`, [pool]));
await as(A, `select public.chip_in($1, 300)`, [pool]);
check('only you or the organizer can tick paid', await fails(D, `select public.mark_chip_paid($1,$2,true)`, [pool, A]));
await as(A, `select public.mark_chip_paid($1,$2,true)`, [pool, D]);
check('organizer can tick anyone paid', (await admin(`select paid from public.gift_chips where user_id=$1`, [D])).rows[0].paid === true);
check('pool UPI saved to organizer profile', (await admin(`select upi_id from public.profiles where id=$1`, [A])).rows[0].upi_id === 'aman@okicici');

// Morning messages
await admin(`update public.profiles set birth_month = extract(month from public.today_ist())::int, birth_day = extract(day from public.today_ist())::int where id = $1`, [D]);
await admin(`update public.profiles set birth_month = extract(month from public.today_ist() + 1)::int, birth_day = extract(day from public.today_ist() + 1)::int where id = $1`, [A]);
const n1 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await admin(`select private.birthday_pushes()`);
const morning = (await admin(`select * from net.calls order by id`)).rows.slice(n1);
const titles = morning.map((c) => c.body[0].title).sort();
check('birthday-today and birthday-tomorrow messages go out', titles.length === 2 && titles.includes("It's Dev's birthday today! 🎂") && titles.includes("Aman's birthday is tomorrow 🎈"));
check('the birthday person is not told about their own birthday', morning.every((c) => c.body.every((m) => m.to !== (c.body[0].title.includes('Dev') ? 'ExponentPushToken[ddd]' : 'ExponentPushToken[aaa]'))));
check('the morning job is scheduled', (await admin(`select count(*)::int n from cron.jobs where name = 'orbit-birthdays'`)).rows[0].n === 1);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
