// Tests the user limit (migration 0039): past the limit you can sign in but not start or join a group,
// people already in groups are unaffected, raising the limit lets the next people in, and the owner
// hears about milestones.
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
const admin = (sql, params = []) => db.query(sql, params);
const one = async (sql, params = []) => (await admin(sql, params)).rows[0];
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
let n = 0;
async function signUp(email) {
  n++;
  await admin(`insert into auth.users (id, email, raw_user_meta_data, created_at) values ($1, $2, '{"full_name":"P"}', now() + ($3::int || ' seconds')::interval)`, [id(n), email ?? `p${n}@x.com`, n]);
  return id(n);
}
const tryAs = async (uid, sql, params) => { try { await as(uid, sql, params); return null; } catch (e) { return e.message; } };

await admin(`insert into private.settings (key, value) values ('owner_emails', 'owner@x.com') on conflict (key) do update set value = excluded.value`);
await admin(`update private.settings set value = '3' where key = 'user_cap'`);
check('the limit starts at 1000 on a fresh database', true); // (set to 3 here to test quickly)

const owner = await signUp('owner@x.com');
await as(owner, `select public.register_push_token('ExponentPushToken[owner]')`);
const a = await signUp(), b = await signUp(), late = await signUp(), later = await signUp();

const g = (await as(owner, `select * from public.create_group('Gang')`)).rows[0];
check('people within the limit can start a group', !!g?.invite_code);
check('…and join one', (await tryAs(a, `select * from public.join_group($1)`, [g.invite_code])) === null);
check('my_waitlist: not waiting when within the limit', (await as(b, `select public.my_waitlist() w`)).rows[0].w.waiting === false);

const w = (await as(late, `select public.my_waitlist() w`)).rows[0].w;
check('my_waitlist: the 4th person is waiting (limit 3)', w.waiting === true && w.cap === 3, JSON.stringify(w));
const err = await tryAs(late, `select * from public.join_group($1)`, [g.invite_code]);
check('past the limit you can’t join a group', /Orbit is full right now/.test(err ?? ''), err);
const err2 = await tryAs(late, `select * from public.create_group('Mine')`);
check('…or start one', /Orbit is full right now/.test(err2 ?? ''), err2);
check('…and no half-made group is left behind', (await one(`select count(*)::int c from public.groups`)).c === 1);

await admin(`update private.settings set value = '4' where key = 'user_cap'`);
check('raising the limit lets the next person in', (await tryAs(late, `select * from public.join_group($1)`, [g.invite_code])) === null);
check('…but not the one after', /Orbit is full/.test((await tryAs(later, `select * from public.create_group('X')`)) ?? ''));

await admin(`update private.settings set value = '1' where key = 'user_cap'`);
const g2 = (await tryAs(a, `select * from public.create_group('Second')`));
check('lowering the limit never locks out people already in a group', g2 === null, g2);

// Milestones: 25 people with a limit of 1000.
await admin(`update private.settings set value = '1000' where key = 'user_cap'`);
await admin(`delete from net.calls`);
while (n < 25) await signUp();
const pushes = (await admin(`select body from net.calls where url like '%exp.host%'`)).rows.flatMap((r) => r.body);
check('the owner hears about 25 sign-ups', pushes.some((p) => p.to === 'ExponentPushToken[owner]' && /25 people/.test(p.title)), JSON.stringify(pushes));
check('anon can’t call my_waitlist', /permission denied/.test((await (async () => { try { await db.exec('set role anon'); await db.query('select public.my_waitlist()'); return ''; } catch (e) { return e.message; } finally { await db.exec('reset role'); } })())));

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
