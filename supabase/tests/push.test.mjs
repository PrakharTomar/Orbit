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
await admin(
  `insert into auth.users (id, email, raw_user_meta_data) values
  ($1, 'aman@example.com', '{"full_name":"Aman"}'), ($2, 'riya@example.com', '{"full_name":"Riya"}'), ($3, 'x@example.com', '{}')`,
  [A, B, C]
);
const g = (await as(A, `select * from public.create_group('Push Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(A, `select public.register_push_token('ExponentPushToken[aaa]')`);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
await as(C, `select public.register_push_token('ExponentPushToken[ccc]')`);
await as(A, `select public.register_push_token('not-a-token')`);
check('junk tokens are ignored', (await admin(`select count(*)::int n from public.push_tokens`)).rows[0].n === 3);
check('you only see your own tokens', (await as(A, `select * from public.push_tokens`)).rows.length === 1);
await as(A, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'Momos tonight?')`, [g.id, A]);
let calls = (await admin(`select * from net.calls order by id`)).rows;
check('one push request per message', calls.length === 1);
const to = calls[0].body.map((m) => m.to);
check('goes to other members only (not the sender, not outsiders)', to.length === 1 && to[0] === 'ExponentPushToken[bbb]');
check('title has sender and group', calls[0].body[0].title === 'Aman · Push Gang', calls[0].body[0].title);
check('body is the message', calls[0].body[0].body === 'Momos tonight?');
check('opens the chat tab', calls[0].body[0].data.tab === 'chat' && calls[0].body[0].channelId === 'chat');
// token moves when the phone switches account
await as(C, `select public.register_push_token('ExponentPushToken[bbb]')`);
await as(A, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'Anyone?')`, [g.id, A]);
calls = (await admin(`select * from net.calls order by id`)).rows;
check('a token that moved to an outsider gets no group pushes', calls.length === 1);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
await as(B, `select public.unregister_push_token('ExponentPushToken[aaa]')`);
check(
  'cannot remove someone else’s token',
  (await admin(`select count(*)::int n from public.push_tokens where token = 'ExponentPushToken[aaa]'`)).rows[0].n === 1
);
await as(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, $3)`, [g.id, B, 'x'.repeat(300)]);
calls = (await admin(`select * from net.calls order by id`)).rows;
check('long messages are cut to 140 characters', calls.at(-1).body[0].body.length === 140 && calls.at(-1).body[0].to === 'ExponentPushToken[aaa]');
// One notification per group: every chat push carries the group's tag, and unseen messages stack up in it.
const tag = `chat-${g.id}`;
check('chat pushes carry the group tag (one notification per group)', calls.at(-1).body[0].tag === tag && calls.at(-1).body[0].collapseId === tag);
await as(B, `select public.mark_chat_seen($1)`, [g.id]);
const toB = async (text) => {
  await as(A, `insert into public.messages (group_id, user_id, body) values ($1, $2, $3)`, [g.id, A, text]);
  return (await admin(`select * from net.calls order by id`)).rows.at(-1).body.find((m) => m.to === 'ExponentPushToken[bbb]');
};
let n = await toB('first');
check('one unseen message: sender in the title, message as the body', n.title === 'Aman · Push Gang' && n.body === 'first', JSON.stringify(n));
n = await toB('second');
check('two unseen: group and count in the title', n.title === 'Push Gang · 2 new messages', n.title);
check('…newest first, with names', n.body === 'Aman: second\nAman: first', JSON.stringify(n.body));
for (const t of ['3', '4', '5']) n = await toB(t);
check(
  'more than four: last four plus "+N more"',
  n.title === 'Push Gang · 5 new messages' && n.body === 'Aman: 5\nAman: 4\nAman: 3\nAman: second\n+1 more',
  JSON.stringify(n.body)
);
await as(B, `select public.mark_chat_seen($1)`, [g.id]);
n = await toB('fresh');
check('opening the chat starts the count again', n.title === 'Aman · Push Gang' && n.body === 'fresh', JSON.stringify(n));
await as(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'on my way')`, [g.id, B]);
n = await toB('cool');
check('writing in the chat counts as seen too', n.body === 'cool', JSON.stringify(n));
check(
  'cannot mark chat seen for a group you are not in',
  (await as(C, `select public.mark_chat_seen($1)`, [g.id])) &&
    (await admin(`select count(*)::int n from public.group_members where user_id = $1`, [C])).rows[0].n === 0
);
await admin(`drop function net.http_post(text, jsonb, jsonb)`);
check(
  'message still saves if the push fails',
  !(await fails(A, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'still here')`, [g.id, A]))
);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
