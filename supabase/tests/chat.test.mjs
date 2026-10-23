// Tests pinning and searching the chat, in an in-process Postgres.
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
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create publication supabase_realtime;
grant usage on schema public, auth, storage, extensions to anon, authenticated;
`);
await db.exec(migration);
await db.exec(`
grant all on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
`);

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const X = '00000000-0000-0000-0000-0000000000ee';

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

await admin(
  `insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{"full_name":"Kabir"}'),($4,'x@x','{}')`,
  [A, B, C, X]
);
const g = (await as(A, `select * from public.create_group('Chat Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select * from public.join_group($1)`, [g.invite_code]);
const say = async (who, body, minutesAgo) =>
  (await admin(`insert into public.messages (group_id, user_id, kind, body, created_at) values ($1,$2,'text',$3, now() - ($4 || ' minutes')::interval) returning id`, [g.id, who, body, String(minutesAgo)])).rows[0].id;
const ids = [];
for (let i = 0; i < 12; i++) ids.push(await say(i % 2 ? A : B, `message ${i}`, 100 - i));
const addr = await say(A, 'Address: Momos place, Majnu ka Tilla, 7 pm', 50);
const pct = await say(B, 'Got 100% in the quiz', 40);
const late = await say(C, 'momos again?', 30);

// ================= Pin =================
await as(B, `select public.pin_message($1)`, [addr]);
const pin = async (who = C) => (await as(who, `select * from public.chat_pins where group_id = $1`, [g.id])).rows[0];
check('anyone in the group can pin a message, and everyone sees it', (await pin())?.message_id == addr && (await pin()).pinned_by === B);
check('outsiders cannot pin', await fails(X, `select public.pin_message($1)`, [addr]));
check('outsiders cannot see the pin', (await pin(X)) === undefined);
check('members cannot write pins directly', await fails(C, `insert into public.chat_pins (group_id, message_id) values ($1,$2)`, [g.id, late]));
await as(C, `select public.pin_message($1)`, [late]);
check('pinning another replaces it (one pin per group)', (await pin())?.message_id == late && (await admin(`select count(*)::int n from public.chat_pins`)).rows[0].n === 1);
await as(A, `select public.unpin_message($1)`, [g.id]);
check('anyone can unpin', (await pin()) === undefined);
check('outsiders cannot unpin', await fails(X, `select public.unpin_message($1)`, [g.id]));
await as(A, `select public.pin_message($1)`, [addr]);
await admin(`delete from public.messages where id = $1`, [addr]);
check('the pin goes when its message is deleted', (await pin()) === undefined);

// ================= Search =================
const search = async (q, who = A) => (await as(who, `select * from public.search_messages($1, $2)`, [g.id, q])).rows;
let r = await search('MOMOS');
check('search ignores capitals and finds every match, newest first', r.length === 1 && r[0].id == late);
check('needs at least 2 letters', (await search('m')).length === 0);
check('% is matched as a character, not a wildcard', (await search('100%')).length === 1 && (await search('%')).length === 0);
check('finds older messages too (not only what’s loaded)', (await search('message 0')).length === 1);
check('outsiders find nothing', (await search('message', X)).length === 0);
await admin(`insert into public.blocks (user_id, blocked_id) values ($1,$2)`, [A, C]);
check('people you blocked are left out', (await search('momos')).length === 0 && (await search('momos', B)).length === 1);

// ================= Context =================
const ctx = (await as(A, `select * from public.message_context($1)`, [ids[6]])).rows;
check('context: the message with four before and four after, in order', ctx.length === 9 && ctx[4].id == ids[6] && ctx[0].id == ids[2] && ctx[8].id == ids[10]);
check('outsiders get no context', (await as(X, `select * from public.message_context($1)`, [ids[6]])).rows.length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
