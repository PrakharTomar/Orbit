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
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{}'),($2,'b@x','{}'),($3,'c@x','{}')`, [A, B, C]);
const g = (await as(A, `select * from public.create_group('Shop Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
const give = (u, n, ref) => admin(`insert into public.points_ledger (group_id, user_id, points, reason, ref) values ($1,$2,$3,'test',$4)`, [g.id, u, n, ref]);
const bal = async (u) => (await admin(`select coalesce(sum(points),0)::int b from public.points_ledger where group_id=$1 and user_id=$2`, [g.id, u])).rows[0].b;
const base = await bal(A);
check('cannot buy without enough points', await fails(A, `select public.shop_buy($1,'pick','hum-it')`, [g.id]) || base >= 100);
await give(A, 300, 'x1');
const before = await bal(A);
check('buy a freeze', !(await fails(A, `select public.shop_buy($1,'freeze')`, [g.id])) && (await bal(A)) === before - 60);
await as(A, `select public.shop_buy($1,'freeze')`, [g.id]);
check('max 2 freezes held', await fails(A, `select public.shop_buy($1,'freeze')`, [g.id]));
check('buy a title, it becomes active', !(await fails(A, `select public.shop_buy($1,'title','Night Owl')`, [g.id])) && (await admin(`select active from public.member_titles where user_id=$1`, [A])).rows[0].active);
check('odd titles refused', await fails(A, `select public.shop_buy($1,'title','Emperor')`, [g.id]));
check('cannot wear a title you do not own', await fails(A, `select public.set_title($1,'Meme Lord')`, [g.id]));
await as(A, `select public.set_title($1, null)`, [g.id]);
check('can take the title off', (await admin(`select count(*)::int n from public.member_titles where active`)).rows[0].n === 0);
await give(B, 200, 'x2');
check('pick tomorrow', !(await fails(B, `select public.shop_buy($1,'pick','hum-it')`, [g.id])));
check('only one pick per day', await fails(A, `select public.shop_buy($1,'pick','same-shot')`, [g.id]));
check('members see the pick', (await as(A, `select game_id from public.game_picks`)).rows[0]?.game_id === 'hum-it');
check('outsiders see nothing', (await as(C, `select * from public.game_picks`)).rows.length === 0 && (await as(C, `select * from public.member_titles`)).rows.length === 0);
check('cannot buy for a group you are not in', await fails(C, `select public.shop_buy($1,'freeze')`, [g.id]));
check('cannot insert freezes directly', await fails(A, `insert into public.streak_freezes (group_id, user_id) values ($1,$2)`, [g.id, A]));
// Freeze rescue: A posted 2 days ago and 3 days ago, missed yesterday.
await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1,$2,public.today_ist()-2,'a'),($1,$2,public.today_ist()-3,'b')`, [g.id, A]);
check('streak broken before the freeze', (await admin(`select public.photo_streak($1,$2) s`, [g.id, A])).rows[0].s === 0);
const used = (await admin(`select private.apply_streak_freezes() n`)).rows[0].n;
check('freeze applied overnight', used === 1);
check('streak survives with the freeze', (await admin(`select public.photo_streak($1,$2) s`, [g.id, A])).rows[0].s === 3);
check('a second run does not use another', (await admin(`select private.apply_streak_freezes() n`)).rows[0].n === 0);
check('B (no streak) keeps nothing used', (await admin(`select count(*)::int n from public.streak_freezes where user_id=$1`, [B])).rows[0].n === 0);

// New titles: each has its own price; the old ones are gone; re-buying after the reset works.
await give(B, 200, 'b1');
let b0 = await bal(B);
check('Chai Sommelier costs 30', !(await fails(B, `select public.shop_buy($1,'title','Chai Sommelier')`, [g.id])) && (await bal(B)) === b0 - 30);
b0 = await bal(B);
check('Delulu CEO costs 120', !(await fails(B, `select public.shop_buy($1,'title','Delulu CEO')`, [g.id])) && (await bal(B)) === b0 - 120);
check('The Final Boss (250) needs enough points', await fails(B, `select public.shop_buy($1,'title','The Final Boss')`, [g.id]));
check('retired titles can’t be bought', await fails(B, `select public.shop_buy($1,'title','Meme Lord')`, [g.id]));
check('only the newest title is worn', (await admin(`select title from public.member_titles where user_id=$1 and active`, [B])).rows.map((r) => r.title).join() === 'Delulu CEO');
await admin(`delete from public.member_titles where user_id = $1 and title = 'Chai Sommelier'`, [B]);
check('a title bought before can be bought again after a reset', !(await fails(B, `select public.shop_buy($1,'title','Chai Sommelier')`, [g.id])));

// Reminders: the person who set it, or an admin, can cancel it.
const rem = async (who) => (await as(who, `insert into public.reminders (group_id, created_by, title, due_date) values ($1,$2,'Rent',current_date + 3) returning id`, [g.id, who])).rows[0].id;
const r1 = await rem(B);
check('others can’t cancel your reminder', (await as(C, `delete from public.reminders where id = $1 returning id`, [r1])).rows.length === 0);
check('you can cancel your own', (await as(B, `delete from public.reminders where id = $1 returning id`, [r1])).rows.length === 1);
const r2 = await rem(B);
check('an admin can cancel anyone’s', (await as(A, `delete from public.reminders where id = $1 returning id`, [r2])).rows.length === 1);
const r3 = await rem(A);
check('a member can’t cancel an admin’s', (await as(B, `delete from public.reminders where id = $1 returning id`, [r3])).rows.length === 0);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
