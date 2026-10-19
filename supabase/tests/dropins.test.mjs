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
const g = (await as(A, `select * from public.create_group('Drop Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(D, `select * from public.join_group($1)`, [g.invite_code]);
for (const [u, t] of [[A, 'aaa'], [B, 'bbb'], [D, 'ddd']]) await as(u, `select public.register_push_token($1)`, [`ExponentPushToken[${t}]`]);
// Dev has blocked Riya: Dev shouldn't hear about Riya's drop-ins.
await as(D, `insert into public.blocks (user_id, blocked_id) values ($1,$2)`, [D, B]);

check('outsiders cannot drop in', await fails(C, `select public.start_drop_in($1,'HKV',null,60)`, [g.id]));
check('a place is needed', await fails(B, `select public.start_drop_in($1,'  ',null,60)`, [g.id]));
check('more than 4 hours is refused', await fails(B, `select public.start_drop_in($1,'HKV',null,300)`, [g.id]));
const n0 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
const d1 = (await as(B, `select public.start_drop_in($1,'Hauz Khas Village','Got a table',120) id`, [g.id])).rows[0].id;
let sent = (await admin(`select * from net.calls order by id`)).rows.slice(n0);
check('the group is told, except people who blocked you', sent.length === 1 && sent[0].body.length === 1 && sent[0].body[0].to === 'ExponentPushToken[aaa]');
check('push says where and till when', sent[0].body[0].title === 'Riya dropped in at Hauz Khas Village 📍' && /^Free till \d{1,2}:\d\d [ap]m\. Got a table\. Coming\?$/.test(sent[0].body[0].body));
const until = (await admin(`select extract(epoch from until - created_at)::int s from public.drop_ins where id=$1`, [d1])).rows[0].s;
check('it lasts the chosen time', until === 7200);
check('members can see it', (await as(A, `select place from public.drop_ins`)).rows[0]?.place === 'Hauz Khas Village');
check('outsiders cannot see it', (await as(C, `select * from public.drop_ins`)).rows.length === 0);

const n1 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(A, `select public.reply_drop_in($1, true)`, [d1]);
await as(A, `select public.reply_drop_in($1, true)`, [d1]);
sent = (await admin(`select * from net.calls order by id`)).rows.slice(n1);
check('"coming" pings the person once, not on repeat taps', sent.length === 1 && sent[0].body[0].to === 'ExponentPushToken[bbb]' && sent[0].body[0].title === 'Aman is coming 🏃');
await as(A, `select public.reply_drop_in($1, false)`, [d1]);
check('you can change your mind', (await admin(`select coming from public.drop_in_replies where user_id=$1`, [A])).rows[0].coming === false);
check('you cannot reply to your own', await fails(B, `select public.reply_drop_in($1, true)`, [d1]));
check('outsiders cannot reply', await fails(C, `select public.reply_drop_in($1, true)`, [d1]));

const d2 = (await as(B, `select public.start_drop_in($1,'CP','',30) id`, [g.id])).rows[0].id;
check('a new drop-in ends your old one', (await admin(`select ended from public.drop_ins where id=$1`, [d1])).rows[0].ended === true);
check('an empty note is stored as none', (await admin(`select note from public.drop_ins where id=$1`, [d2])).rows[0].note === null);
check('others cannot end it', await fails(A, `select public.end_drop_in($1)`, [d2]));
await as(B, `select public.end_drop_in($1)`, [d2]);
check('you can end it', (await admin(`select ended from public.drop_ins where id=$1`, [d2])).rows[0].ended === true);
check('no replies after it ends', await fails(A, `select public.reply_drop_in($1, true)`, [d2]));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
