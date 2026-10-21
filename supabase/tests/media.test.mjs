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
const g = (await as(A, `select * from public.create_group('Media Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
const mine = (who, name) => `${g.id}/${who}/${name}`;

// Chat photos and voice notes
const before = (await admin(`select count(*)::int n from net.calls`)).rows[0].n;
check(
  'send a photo with a caption',
  !(await fails(A, `insert into public.messages (group_id, user_id, kind, photo_path, body) values ($1,$2,'photo',$3,'Look!')`, [
    g.id,
    A,
    mine(A, 'x.jpg'),
  ]))
);
const push = (await admin(`select * from net.calls order by id`)).rows.slice(before).at(-1)?.body?.[0];
check('photo push reads "Sent a photo 📷: caption"', push?.body === 'Sent a photo 📷: Look!', JSON.stringify(push));
check(
  'send a photo without a caption',
  !(await fails(A, `insert into public.messages (group_id, user_id, kind, photo_path) values ($1,$2,'photo',$3)`, [g.id, A, mine(A, 'y.jpg')]))
);
check(
  'send a voice note',
  !(await fails(A, `insert into public.messages (group_id, user_id, kind, audio_path, duration_ms) values ($1,$2,'audio',$3,4200)`, [
    g.id,
    A,
    mine(A, 'v.m4a'),
  ]))
);
check(
  'voice note needs a length',
  await fails(A, `insert into public.messages (group_id, user_id, kind, audio_path) values ($1,$2,'audio',$3)`, [g.id, A, mine(A, 'w.m4a')])
);
check(
  "cannot send someone else's file",
  await fails(A, `insert into public.messages (group_id, user_id, kind, photo_path) values ($1,$2,'photo',$3)`, [g.id, A, mine(B, 'x.jpg')])
);
check(
  'cannot post plan cards by hand',
  await fails(A, `insert into public.messages (group_id, user_id, kind, body) values ($1,$2,'plan','x')`, [g.id, A])
);
check(
  'outsiders cannot send photos',
  await fails(C, `insert into public.messages (group_id, user_id, kind, photo_path) values ($1,$2,'photo',$3)`, [g.id, C, mine(C, 'x.jpg')])
);
check('text still works', !(await fails(A, `insert into public.messages (group_id, user_id, body) values ($1,$2,'hi')`, [g.id, A])));

// Secret Mission proof: hidden from others until Sunday; earlier weeks' proof is visible.
await as(A, `insert into public.game_entries (group_id, user_id, game_id, photo_path) values ($1,$2,'secret-mission:proof',$3)`, [
  g.id,
  A,
  mine(A, 'proof.jpg'),
]);
await admin(
  `insert into public.game_entries (group_id, user_id, day, game_id, photo_path) values ($1,$2,public.today_ist() - 8,'secret-mission:proof',$3)`,
  [g.id, A, mine(A, 'old.jpg')]
);
const sunday = (await admin(`select extract(isodow from public.today_ist())::int d`)).rows[0].d === 7;
const seenByB = (await as(B, `select photo_path from public.game_entries where game_id = 'secret-mission:proof'`)).rows.map((r) => r.photo_path);
check(
  sunday ? "on Sunday, this week's proof is revealed" : "this week's proof is hidden from others until Sunday",
  sunday ? seenByB.includes(mine(A, 'proof.jpg')) : !seenByB.includes(mine(A, 'proof.jpg')),
  JSON.stringify(seenByB)
);
check("last week's proof is visible", seenByB.includes(mine(A, 'old.jpg')));
check(
  'you always see your own proof',
  (await as(A, `select count(*)::int n from public.game_entries where game_id = 'secret-mission:proof'`)).rows[0].n === 2
);
check('other game entries stay visible', !(await fails(B, `select * from public.game_entries`)));
check('proof earns no extra points', (await admin(`select count(*)::int n from public.points_ledger where reason = 'game'`)).rows[0].n === 0);

// Clean-up knows about chat media
await admin(`update public.messages set created_at = now() - interval '400 days' where photo_path = $1`, [mine(A, 'x.jpg')]);
const paths = (await admin(`select path from public.cleanup_candidates(500)`)).rows.map((r) => r.path);
check('year-old chat photos are cleaned up', paths.includes(mine(A, 'x.jpg')));
check('recent chat photos are kept', !paths.includes(mine(A, 'y.jpg')));
await admin(`select public.mark_expired(array[$1], array[]::text[])`, [mine(A, 'x.jpg')]);
check('expired chat photos are marked', (await admin(`select count(*)::int n from public.messages where photo_path = 'expired'`)).rows[0].n === 1);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
