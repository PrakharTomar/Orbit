// Tests the weekly collage job, daily-photo clean-up and closing forgotten games, in an in-process Postgres.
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
const g = (await as(A, `select * from public.create_group('Collage Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select * from public.join_group($1)`, [g.invite_code]);

const wk = (await admin(`select private.last_week_start()::text d, public.today_ist()::text t, extract(isodow from private.last_week_start())::int dow`)).rows[0];
check('last week starts on a Monday, 7 to 13 days ago', wk.dow === 1 && Date.parse(wk.t) - Date.parse(wk.d) >= 7 * 86400_000 && Date.parse(wk.t) - Date.parse(wk.d) <= 13 * 86400_000, JSON.stringify(wk));

const job = async (who) => (await as(who, `select public.collage_job($1)::text d`, [g.id])).rows[0].d;
check('no photos last week: no collage', (await job(A)) === null);
check('outsiders cannot ask', await fails(X, `select public.collage_job($1)`, [g.id]));

// Photos last Monday, Wednesday and Sunday, plus one this week and one the week before.
const post = (uid, offset, name) =>
  admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1,$2,private.last_week_start() + $3::int,$4)`, [g.id, uid, offset, `${g.id}/${uid}/${name}.jpg`]);
await post(A, 0, 'mon');
await post(B, 2, 'wed');
await post(C, 6, 'sun');
await post(A, 7, 'this-week');
await post(B, -1, 'week-before');

check('the first phone gets the job', (await job(B)) === wk.d);
check('others are told no while it is being made', (await job(A)) === null && (await job(C)) === null);
check('the same phone can ask again (e.g. after a restart)', (await job(B)) === wk.d);
const photos = (await as(B, `select * from public.collage_photos($1, $2::date)`, [g.id, wk.d])).rows;
check('the week’s photos, Monday to Sunday only', photos.length === 3 && photos.map((p) => p.photo_path.split('/')[2]).join(',') === 'mon.jpg,wed.jpg,sun.jpg', JSON.stringify(photos));
check('outsiders see no photos', (await as(X, `select * from public.collage_photos($1, $2::date)`, [g.id, wk.d])).rows.length === 0);

// The maker gives up; after 10 minutes someone else can take over.
await admin(`update public.weekly_collages set claimed_at = now() - interval '11 minutes'`);
check('a stalled job can be taken over', (await job(C)) === wk.d);
check('the first phone can no longer post it', await fails(B, `select public.finish_collage($1,$2::date,$3,4,'x')`, [g.id, wk.d, `${g.id}/${B}/collage.jpg`]));
check('it must be a photo in your own folder', await fails(C, `select public.finish_collage($1,$2::date,$3,4,'x')`, [g.id, wk.d, `${g.id}/${A}/collage.jpg`]));
const before = (await admin(`select count(*)::int n from public.messages where kind = 'photo'`)).rows[0].n;
await as(C, `select public.finish_collage($1,$2::date,$3,4,'🖼️ Week of 6–12 Oct · 3 photos')`, [g.id, wk.d, `${g.id}/${C}/collage.jpg`]);
await as(C, `select public.finish_collage($1,$2::date,$3,4,'again')`, [g.id, wk.d, `${g.id}/${C}/collage.jpg`]);
const msgs = (await admin(`select * from public.messages where kind = 'photo' order by id`)).rows;
check('the collage goes to the chat once, with its caption', msgs.length === before + 1 && msgs.at(-1).body.startsWith('🖼️ Week of 6–12 Oct · 3 photos') && msgs.at(-1).user_id === C);
const row = (await as(A, `select * from public.weekly_collages where group_id = $1`, [g.id])).rows[0];
check('members see it is done, with the preset and message', row?.status === 'done' && row.preset === 4 && row.message_id === msgs.at(-1).id);
check('no second collage that week', (await job(A)) === null);
check('members cannot change collages directly', (await as(A, `update public.weekly_collages set status = 'making' returning *`)).rows.length === 0 || (await fails(A, `update public.weekly_collages set status = 'making'`)));

// Clean-up: photos go 2 weeks after their day once the collage is posted; otherwise after 4 weeks.
const cands = async () => (await admin(`select path from public.cleanup_candidates(500)`)).rows.map((r) => r.path.split('/')[2]);
let c = await cands();
check('recent daily photos are kept', !c.includes('mon.jpg') && !c.includes('this-week.jpg'));
await admin(`update public.weekly_collages set week_start = week_start - 14`);
await admin(`update public.daily_posts set day = day - 14 where photo_path not like '%this-week%'`);
c = await cands();
check('2+ weeks old with the collage posted: cleaned up', c.includes('mon.jpg') && c.includes('wed.jpg') && c.includes('sun.jpg'), JSON.stringify(c));
check('2+ weeks old without a collage: kept for now', !c.includes('week-before.jpg'));
await admin(`update public.daily_posts set day = day - 14 where photo_path like '%week-before%'`);
check('4+ weeks old: cleaned up anyway', (await cands()).includes('week-before.jpg'));
check('the collage itself (a chat photo) is kept', !(await cands()).includes('collage.jpg'));

// Forgotten games are closed when a new one starts.
const start = async (who, game) => (await as(who, `select * from public.start_round($1, $2)`, [g.id, game])).rows[0];
const r1 = await start(A, 'color-hunt');
const r2 = await start(B, 'photo-bingo');
const r3 = await start(C, 'caption-it');
check('three open games is the most', await fails(A, `select public.start_round($1, 'hum-it')`, [g.id]));
await admin(`update public.game_rounds set created_at = now() - interval '4 hours' where id = $1`, [r1.id]);
await admin(`update public.game_rounds set status = 'playing', created_at = now() - interval '4 hours' where id = $1`, [r2.id]);
const r4 = await start(A, 'hum-it');
const st = async (id) => (await admin(`select status from public.game_rounds where id = $1`, [id])).rows[0].status;
check('a lobby left for 3 hours is closed to make room', !!r4 && (await st(r1.id)) === 'done');
check('a game being played for 4 hours is left alone', (await st(r2.id)) === 'playing' && (await st(r3.id)) === 'lobby');
await admin(`update public.game_rounds set created_at = now() - interval '13 hours' where id = $1`, [r2.id]);
const r5 = await start(B, 'know-me');
check('a game going for 12+ hours is closed', !!r5 && (await st(r2.id)) === 'done');

// Streaks: any one of the day's three things keeps it going.
const streak = async (uid) => (await admin(`select public.photo_streak($1,$2) s`, [g.id, uid])).rows[0].s;
const day = (n) => `public.today_ist() - ${n}`;
await db.exec(`delete from public.daily_posts; delete from public.daily_answers; delete from public.game_entries`);
check('nothing done: no streak', (await streak(A)) === 0);
// A: photo 3 days ago, the question 2 days ago, the game yesterday, nothing yet today.
await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1,$2,${day(3)},'p')`, [g.id, A]);
await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1,$2,${day(2)},'chai')`, [g.id, A]);
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, value) values ($1,$2,${day(1)},'most-likely','x')`, [g.id, A]);
check('photo, then just the question, then just the game: a 3-day streak', (await streak(A)) === 3);
await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1,$2,${day(0)},'samosa')`, [g.id, A]);
check('only answering today adds today', (await streak(A)) === 4);
// B played only live rounds (just for fun) yesterday: that doesn't count.
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, value) values ($1,$2,${day(1)},'live:abc:color-hunt','x')`, [g.id, B]);
check('live rounds alone don’t count', (await streak(B)) === 0);
// A freeze covers a day with nothing done, after a day with just the game.
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, value) values ($1,$2,${day(2)},'most-likely','x')`, [g.id, C]);
await admin(`insert into public.streak_freezes (group_id, user_id) values ($1,$2)`, [g.id, C]);
check('the freeze is used when the day before was only a game', (await admin(`select private.apply_streak_freezes() n`)).rows[0].n === 1 && (await streak(C)) === 2);
await admin(`insert into public.streak_freezes (group_id, user_id) values ($1,$2)`, [g.id, A]);
check('no freeze used for someone who did something yesterday', (await admin(`select private.apply_streak_freezes() n`)).rows[0].n === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
