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
const g = (await as(A, `select * from public.create_group('Admin Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(D, `select * from public.join_group($1)`, [g.invite_code]);
check('members cannot rename', await fails(B, `select public.rename_group($1,'Hacked')`, [g.id]));
await as(A, `select public.rename_group($1,'  The Orbiters ')`, [g.id]);
check('admin renames (trimmed)', (await admin(`select name from public.groups where id=$1`, [g.id])).rows[0].name === 'The Orbiters');
const code = (await as(A, `select public.reset_invite($1) c`, [g.id])).rows[0].c;
check('admin resets invite code', code !== g.invite_code && code.length === 6);
check('old code no longer works', await fails(C, `select * from public.join_group($1)`, [g.invite_code]));
check('members cannot remove others', await fails(B, `select public.remove_member($1,$2)`, [g.id, D]));
await as(A, `select public.remove_member($1,$2)`, [g.id, D]);
check('admin removes a member', (await admin(`select count(*)::int n from public.group_members where group_id=$1`, [g.id])).rows[0].n === 2);
const m = (await as(B, `insert into public.messages (group_id, user_id, body) values ($1,$2,'oops') returning id`, [g.id, B])).rows[0].id;
const m2 = (await as(B, `insert into public.messages (group_id, user_id, body) values ($1,$2,'rude') returning id`, [g.id, B])).rows[0].id;
await as(B, `delete from public.messages where id=$1`, [m]);
check('delete your own message', (await admin(`select count(*)::int n from public.messages where id=$1`, [m])).rows[0].n === 0);
await as(A, `delete from public.messages where id=$1`, [m2]);
check('admin deletes any message', (await admin(`select count(*)::int n from public.messages where id=$1`, [m2])).rows[0].n === 0);
const m3 = (await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'admin msg') returning id`, [g.id, A])).rows[0].id;
await as(B, `delete from public.messages where id=$1`, [m3]);
check('members cannot delete others’ messages', (await admin(`select count(*)::int n from public.messages where id=$1`, [m3])).rows[0].n === 1);
await as(A, `select public.register_push_token('ExponentPushToken[aaa]')`);
await as(A, `insert into public.blocks (user_id, blocked_id) values ($1,$2)`, [A, B]);
const n = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(B, `insert into public.messages (group_id, user_id, body) values ($1,$2,'hey aman')`, [g.id, B]);
check('blocked sender: no push to the blocker', (await admin(`select count(*)::int n from net.calls`)).rows[0].n === n);
check('cannot block yourself', await fails(A, `insert into public.blocks (user_id, blocked_id) values ($1,$1)`, [A]));
check('blocks are private', (await as(B, `select * from public.blocks`)).rows.length === 0);
const n2 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(B, `insert into public.reports (group_id, target_kind, target_id, reason) values ($1,'message',$2,'spam')`, [g.id, String(m3)]);
check('admins get a push about reports', (await admin(`select count(*)::int n from net.calls`)).rows[0].n === n2 + 1);
check('admin sees the report', (await as(A, `select * from public.reports`)).rows.length === 1);
check('outsiders cannot report into the group', await fails(C, `insert into public.reports (group_id, target_kind, target_id, reason) values ($1,'member',$2,'x')`, [g.id, A]));
await as(A, `delete from public.group_members where group_id=$1 and user_id=$2`, [g.id, A]);
check('when the last admin leaves, someone becomes admin', (await admin(`select role from public.group_members where group_id=$1 and user_id=$2`, [g.id, B])).rows[0].role === 'admin');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
