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

// Sign-up creates profiles from Google names
await admin(`insert into auth.users (id, email, raw_user_meta_data) values
  ($1, 'aman@example.com', '{"full_name":"Aman Verma"}'),
  ($2, 'riya@example.com', '{}'),
  ($3, 'stranger@example.com', '{"full_name":""}')`, [A, B, C]);
const profs = await admin('select id, name from public.profiles order by id');
check('profiles created on sign-up with first names', profs.rows.map((r) => r.name).join(',') === 'Aman,riya,stranger', JSON.stringify(profs.rows));

// Groups
const g = (await as(A, `select * from public.create_group('The Gang')`)).rows[0];
check('create_group returns a 6-character invite code', /^[0-9A-F]{6}$/.test(g.invite_code), g.invite_code);
check('stranger cannot see the group', (await as(C, 'select * from public.groups')).rows.length === 0);
await as(B, `select * from public.join_group($1)`, [g.invite_code.toLowerCase()]);
const members = (await as(B, 'select user_id, color, role from public.group_members order by joined_at')).rows;
check('join by invite code (any case) works, colours handed out in order', members.length === 2 && members[0].color === '#6B4EFF' && members[1].color === '#FF5FA2', JSON.stringify(members));
check('wrong invite code is rejected', await fails(C, `select * from public.join_group('ZZZZZZ')`));
check('members see each other’s profiles', (await as(B, 'select * from public.profiles')).rows.length === 2);
check('stranger sees only own profile', (await as(C, 'select * from public.profiles')).rows.length === 1);
check('cannot add yourself to a group directly', await fails(C, `insert into public.group_members (group_id, user_id, color) values ($1, $2, '#000')`, [g.id, C]));

// Daily photos and points
await as(B, `insert into public.daily_posts (group_id, user_id, photo_path) values ($1, $2, 'x.jpg')`, [g.id, B]);
await as(B, `insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1, $2, public.today_ist(), 'y.jpg')
             on conflict (group_id, user_id, day) do update set photo_path = excluded.photo_path`, [g.id, B]);
const bPoints = (await as(B, `select sum(points)::int s from public.points_ledger where user_id = $1`, [B])).rows[0].s;
check('daily photo gives +10 once, even when changed', bPoints === 10, String(bPoints));
check('cannot backdate a photo', await fails(B, `insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1, $2, public.today_ist() - 3, 'old.jpg')`, [g.id, B]));
check('cannot post as someone else', await fails(B, `insert into public.daily_posts (group_id, user_id, photo_path) values ($1, $2, 'x.jpg')`, [g.id, A]));
check('stranger cannot see posts', (await as(C, 'select * from public.daily_posts')).rows.length === 0);
check('cannot give yourself points', await fails(B, `insert into public.points_ledger (group_id, user_id, points, reason, ref) values ($1, $2, 1000, 'cheat', 'x')`, [g.id, B]));

// Daily question: answers stay hidden until you answer
await as(B, `insert into public.daily_answers (group_id, user_id, body) values ($1, $2, 'Standup where nobody stood up')`, [g.id, B]);
check('A cannot see B’s answer before answering', (await as(A, 'select * from public.daily_answers')).rows.length === 0);
await as(A, `insert into public.daily_answers (group_id, user_id, body) values ($1, $2, 'HR call')`, [g.id, A]);
check('A sees both answers after answering', (await as(A, 'select * from public.daily_answers')).rows.length === 2);

// Plans: chat card, proposer auto-in, fuse
const plan = (await as(A, `insert into public.plans (group_id, created_by, title, when_text, where_text) values ($1, $2, 'Momos', 'Sat 6 pm', 'Vidhan Sabha') returning *`, [g.id, A])).rows[0];
const card = (await as(B, `select * from public.messages where plan_id = $1`, [plan.id])).rows;
check('new plan posts a card in chat', card.length === 1 && card[0].kind === 'plan');
const aRsvp = (await as(B, `select value from public.plan_rsvps where plan_id = $1 and user_id = $2`, [plan.id, A])).rows[0]?.value;
check('proposer is automatically in', aRsvp === 'in');
await as(B, `insert into public.plan_rsvps (plan_id, user_id, value) values ($1, $2, 'maybe')`, [plan.id, B]);
await as(B, `update public.plan_rsvps set value = 'in' where plan_id = $1 and user_id = $2`, [plan.id, B]);
check('members can RSVP and change it', (await as(A, `select count(*)::int n from public.plan_rsvps where plan_id = $1 and value = 'in'`, [plan.id])).rows[0].n === 2);
await admin(`update public.plans set fuse_ends_at = now() - interval '1 hour' where id = $1`, [plan.id]);
check('RSVP is closed once the fuse has burned', await fails(B, `update public.plan_rsvps set value = 'out' where plan_id = $1 and user_id = $2`, [plan.id, B]) ||
  (await as(B, `select value from public.plan_rsvps where plan_id = $1 and user_id = $2`, [plan.id, B])).rows[0].value === 'in');
check('fuse longer than 48 hours is rejected', await fails(A, `insert into public.plans (group_id, created_by, title, when_text, where_text, fuse_ends_at) values ($1, $2, 'x', 'y', 'z', now() + interval '10 days')`, [g.id, A]));
check('only text messages can be sent directly', await fails(B, `insert into public.messages (group_id, user_id, kind, plan_id) values ($1, $2, 'plan', $3)`, [g.id, B, plan.id]));
await as(B, `insert into public.messages (group_id, user_id, body) values ($1, $2, 'In!')`, [g.id, B]);
check('stranger cannot read chat', (await as(C, 'select * from public.messages')).rows.length === 0);

// Color Hunt: +10 only after 9 squares
for (let i = 0; i < 8; i++) {
  await as(B, `insert into public.game_entries (group_id, user_id, game_id, cell, photo_path) values ($1, $2, 'color-hunt', $3, 'c.jpg')`, [g.id, B, i]);
}
const before = (await as(B, `select count(*)::int n from public.points_ledger where user_id = $1 and reason = 'game'`, [B])).rows[0].n;
await as(B, `insert into public.game_entries (group_id, user_id, game_id, cell, photo_path) values ($1, $2, 'color-hunt', 8, 'c.jpg')`, [g.id, B]);
const after = (await as(B, `select count(*)::int n from public.points_ledger where user_id = $1 and reason = 'game'`, [B])).rows[0].n;
check('Color Hunt pays +10 only when all 9 are filled', before === 0 && after === 1, `${before} -> ${after}`);

// Leaderboard
const scores = (await as(A, `select * from public.group_scores($1) order by total_points desc`, [g.id])).rows;
check('leaderboard shows both members with points and streak', scores.length === 2 && scores[0].user_id === B && scores[0].total_points === 25 && scores[0].streak === 1, JSON.stringify(scores));
check('stranger gets an empty leaderboard', (await as(C, `select * from public.group_scores($1)`, [g.id])).rows.length === 0);
check('helpers are not callable directly', await fails(C, 'select public.is_member(gen_random_uuid())'));
check('photo_streak cannot be called directly', await fails(C, `select public.photo_streak($1, $2)`, [g.id, B]));

// Reminders
await as(A, `insert into public.reminders (group_id, created_by, title, due_date, repeat, remind_at) values ($1, $2, 'DBMS exam', current_date + 25, 'daily', '21:00')`, [g.id, A]);
check('members see reminders', (await as(B, 'select * from public.reminders')).rows.length === 1);
check('only the creator can delete a reminder', (await as(B, 'delete from public.reminders returning id')).rows.length === 0);

// Storage
const ok = !(await fails(B, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${g.id}/${B}/today.jpg`]));
check('upload into your own folder in your group works', ok);
check('cannot upload into someone else’s folder', await fails(B, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${g.id}/${A}/fake.jpg`]));
check('stranger cannot upload into the group', await fails(C, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${g.id}/${C}/x.jpg`]));
check('stranger cannot see group photos', (await as(C, `select * from storage.objects`)).rows.length === 0);
check('members can see group photos', (await as(A, `select * from storage.objects`)).rows.length === 1);

// 15-member cap
for (let i = 0; i < 13; i++) {
  const id = `00000000-0000-0000-0001-${String(i).padStart(12, '0')}`;
  await admin(`insert into auth.users (id, email) values ($1, $2)`, [id, `f${i}@example.com`]);
  await as(id, `select * from public.join_group($1)`, [g.invite_code]);
}
check('group now has 15 members', (await as(A, 'select count(*)::int n from public.group_members')).rows[0].n === 15);
check('the 16th person is turned away', await fails(C, `select * from public.join_group($1)`, [g.invite_code]));

// Leaving and account deletion
await as(B, 'delete from public.group_members where user_id = $1', [B]);
check('B can leave the group', (await as(B, 'select * from public.groups')).rows.length === 0);
await as(C, 'select public.delete_my_account()');
check('delete_my_account removes the person and their profile', (await admin('select count(*)::int n from public.profiles where id = $1', [C])).rows[0].n === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
