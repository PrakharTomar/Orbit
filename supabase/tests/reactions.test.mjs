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
  `insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{}')`,
  [A, B, C]
);
const g = (await as(A, `select * from public.create_group('React Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
const g2 = (await as(C, `select * from public.create_group('Other')`)).rows[0];
await as(A, `select public.register_push_token('ExponentPushToken[aaa]')`);
const msg = (await as(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'Momos?') returning id`, [g.id, A])).rows[0].id;
const post = (await as(A, `insert into public.daily_posts (group_id, user_id, photo_path) values ($1,$2,'p.jpg') returning id`, [g.id, A])).rows[0]
  .id;
const before = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(B, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'message',$3,'🔥')`, [
  g.id,
  B,
  String(msg),
]);
const calls = (await admin(`select * from net.calls order by id`)).rows.slice(before);
check('author gets a reaction push', calls.length === 1 && calls[0].body[0].title === 'Riya reacted 🔥' && calls[0].body[0].body === 'to “Momos?”');
await as(
  B,
  `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'message',$3,'😂') on conflict (target_kind, target_id, user_id) do update set emoji = excluded.emoji`,
  [g.id, B, String(msg)]
);
check('one reaction per person, changeable', (await admin(`select emoji from public.reactions`)).rows.map((r) => r.emoji).join() === '😂');
check(
  'words instead of an emoji refused',
  await fails(B, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,'lol')`, [g.id, B, post])
);
check(
  'long junk refused',
  await fails(B, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,$4)`, [
    g.id,
    B,
    post,
    '🔥'.repeat(20),
  ])
);
await as(B, `update public.reactions set emoji = '🫶' where user_id = $1 and target_kind = 'message'`, [B]);
check('any emoji from the picker works', (await admin(`select emoji from public.reactions where target_kind='message'`)).rows[0].emoji === '🫶');
await as(B, `update public.reactions set emoji = '❤️‍🔥' where user_id = $1 and target_kind = 'message'`, [B]);
check('joined emojis (like ❤️‍🔥) work', (await admin(`select emoji from public.reactions where target_kind='message'`)).rows[0].emoji === '❤️‍🔥');
await as(B, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,'❤️')`, [g.id, B, post]);
check('photo reaction push opens Today', (await admin(`select * from net.calls order by id desc limit 1`)).rows[0].body[0].data.tab === 'today');
const n = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
await as(A, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,'❤️')`, [g.id, A, post]);
check('reacting to your own photo sends nothing', (await admin(`select count(*)::int n from net.calls`)).rows[0].n === n);
check(
  'outsiders cannot react',
  await fails(C, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,'❤️')`, [g.id, C, post])
);
check(
  'cannot react across groups',
  await fails(C, `insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,'❤️')`, [g2.id, C, post])
);
check('outsiders cannot see reactions', (await as(C, `select * from public.reactions`)).rows.length === 0);
check(
  'remove own reaction',
  !(await fails(B, `delete from public.reactions where user_id = $1 and target_kind='post'`, [B])) &&
    (await admin(`select count(*)::int n from public.reactions where target_kind='post'`)).rows[0].n === 1
);
const r = (
  await as(
    B,
    `insert into public.messages (group_id, user_id, body, reply_to, reply_post) values ($1,$2,'yes!',$3,$4) returning reply_to, reply_post`,
    [g.id, B, msg, post]
  )
).rows[0];
check('replies keep their link', String(r.reply_to) === String(msg) && r.reply_post === post);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
