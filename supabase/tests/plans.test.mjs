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
const g = (await as(A, `select * from public.create_group('Plan Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(D, `select * from public.join_group($1)`, [g.invite_code]);
for (const [u,t] of [[A,'aaa'],[B,'bbb'],[D,'ddd']]) await as(u, `select public.register_push_token($1)`, [`ExponentPushToken[${t}]`]);
const plan = (await as(A, `insert into public.plans (group_id, created_by, title, when_text, where_text, needed, happens_on, starts_at) values ($1,$2,'Momos','Sat 6 pm','Vidhan Sabha metro',2,public.today_ist(),'18:00') returning id`, [g.id, A])).rows[0].id;
await as(B, `insert into public.plan_rsvps (plan_id, user_id, value) values ($1,$2,'in')`, [plan, B]);
check('plan keeps its date and time', (await admin(`select starts_at::text s from public.plans where id=$1`, [plan])).rows[0].s === '18:00:00');
const n0 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(B, `insert into public.plan_checkins (plan_id, user_id, status) values ($1,$2,'on_way')`, [plan, B]);
let last = (await admin(`select * from net.calls order by id desc limit 1`)).rows[0];
check('on my way pings the others who are in', (await admin(`select count(*)::int n from net.calls`)).rows[0].n === n0 + 1 && last.body.length === 1 && last.body[0].to === 'ExponentPushToken[aaa]' && last.body[0].title === 'Riya is on the way 🚇');
await as(B, `update public.plan_checkins set status='arrived' where plan_id=$1 and user_id=$2`, [plan, B]);
last = (await admin(`select * from net.calls order by id desc limit 1`)).rows[0];
check('arrived pings too', last.body[0].title === 'Riya has arrived 📍');
check('outsiders cannot check in', await fails(C, `insert into public.plan_checkins (plan_id, user_id, status) values ($1,$2,'on_way')`, [plan, C]));
await as(B, `insert into public.plan_photos (plan_id, user_id, photo_path) values ($1,$2,'x.jpg'),($1,$2,'y.jpg')`, [plan, B]);
check('+5 once for your plan photos', (await admin(`select coalesce(sum(points),0)::int s from public.points_ledger where user_id=$1 and reason='plan-photo'`, [B])).rows[0].s === 5);
check('outsiders cannot see plan photos', (await as(C, `select * from public.plan_photos`)).rows.length === 0);
const n1 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(A, `select public.split_bill($1, 900, $2, 'aman@okicici')`, [plan, [B, D, C]]);
const shares = (await admin(`select user_id, amount::text a, paid from public.split_shares order by user_id`)).rows;
check('equal shares for people in the group only (outsider dropped)', shares.length === 3 && shares.every((s) => s.a === '300.00'));
check('payer share marked paid', shares.find((s) => s.user_id === A).paid === true);
check('UPI id saved to payer profile', (await admin(`select upi_id from public.profiles where id=$1`, [A])).rows[0].upi_id === 'aman@okicici');
const pushes = (await admin(`select * from net.calls order by id`)).rows.slice(n1);
check('each person who owes gets one push', pushes.length === 2 && pushes.every((c) => c.body[0].body === 'Your share for Momos is ₹300.00'));
check('someone else cannot re-split', await fails(B, `select public.split_bill($1, 100, $2, null)`, [plan, [A]]));
await as(B, `select public.mark_paid($1,$2,true)`, [plan, B]);
check('you can mark your own share paid', (await admin(`select paid from public.split_shares where user_id=$1`, [B])).rows[0].paid === true);
check('others cannot mark someone else paid', await fails(B, `select public.mark_paid($1,$2,true)`, [plan, D]));
await as(A, `select public.mark_paid($1,$2,true)`, [plan, D]);
check('payer can mark anyone paid', (await admin(`select paid from public.split_shares where user_id=$1`, [D])).rows[0].paid === true);
check('bad UPI id refused', await fails(A, `update public.profiles set upi_id='nope' where id=$1`, [A]));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
