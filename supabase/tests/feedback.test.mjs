// Tests feedback, usage tracking, the owner's stats page and crash alerts, in an in-process Postgres.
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
await db.exec(`
grant all on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
`);

const A = '00000000-0000-0000-0000-00000000000a'; // the owner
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
const calls = async () => (await admin(`select * from net.calls order by id`)).rows;
const clearCalls = () => admin(`delete from net.calls`);

await admin(
  `insert into auth.users (id, email, raw_user_meta_data) values ($1,'Owner@X.com','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{"full_name":"Kabir"}')`,
  [A, B, C]
);
const g = (await as(A, `select * from public.create_group('Stats Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select * from public.join_group($1)`, [g.invite_code]);
await admin(`update public.profiles set name = 'Aman' where id = $1`, [A]);
await admin(`update public.profiles set name = 'Riya' where id = $1`, [B]);
await admin(`update public.profiles set name = 'Kabir' where id = $1`, [C]);
await as(A, `select public.register_push_token('ExponentPushToken[owner]')`);
await as(B, `select public.register_push_token('ExponentPushToken[riya]')`);

// ================= Owners =================
check('nobody is the owner until an email is set', (await as(A, `select public.am_owner() o`)).rows[0].o === false);
check('so nobody can see the stats', await fails(A, `select public.owner_stats()`));
await admin(`insert into private.settings (key, value) values ('owner_emails', 'someone@else.com, owner@x.com')`);
check('the owner email matches (any case, in a list)', (await as(A, `select public.am_owner() o`)).rows[0].o === true);
check('others are not owners', (await as(B, `select public.am_owner() o`)).rows[0].o === false);
check('signed-out is not an owner', (await as(null, `select public.am_owner() o`)).rows[0].o === false);
check('others cannot see the stats', await fails(B, `select public.owner_stats()`));

// ================= Feedback =================
await clearCalls();
await as(B, `select public.send_feedback(4, '  Love the games, chat is a bit slow  ', 'Us tab · 1.3.3 android')`);
const fb = (await admin(`select * from public.feedback`)).rows;
check('feedback is saved, tidied', fb.length === 1 && fb[0].rating === 4 && fb[0].body === 'Love the games, chat is a bit slow' && fb[0].user_id === B);
let c = await calls();
check('the owner gets a notification straight away', c.length === 1 && c[0].body.length === 1 && c[0].body[0].to === 'ExponentPushToken[owner]', JSON.stringify(c));
check('it says who and what', c[0]?.body[0].title === '💬 Orbit feedback from Riya' && c[0]?.body[0].body === '⭐⭐⭐⭐ Love the games, chat is a bit slow', JSON.stringify(c[0]?.body[0]));
check('tapping it opens the stats', c[0]?.body[0].data.open === 'stats' && c[0]?.body[0].data.tab === 'us');
await as(C, `select public.send_feedback(null, 'Add dark mode pls')`);
await as(C, `select public.send_feedback(5, null)`);
check('just words, or just stars, are fine', (await admin(`select count(*)::int n from public.feedback where user_id = $1`, [C])).rows[0].n === 2);
check('needs stars or words', await fails(C, `select public.send_feedback(null, '   ')`));
check('stars are 1 to 5', await fails(C, `select public.send_feedback(6, 'wow')`));
check('not too long', await fails(C, `select public.send_feedback(3, repeat('a', 1001))`));
await as(C, `select public.send_feedback(3, 'three')`);
await as(C, `select public.send_feedback(3, 'four')`);
await as(C, `select public.send_feedback(3, 'five')`);
check('at most 5 a day each', await fails(C, `select public.send_feedback(3, 'six')`));
check('people cannot read feedback directly', (await as(B, `select * from public.feedback`)).rows.length === 0);
check('or write it directly', await fails(B, `insert into public.feedback (user_id, rating) values ($1, 5)`, [B]));
check('signed-out cannot send', await fails(null, `select public.send_feedback(5, 'x')`));

// ================= Usage =================
const log = (who, o, s, tabs, v = '1.3.3 android') => as(who, `select public.log_usage($1, $2, $3::jsonb, $4)`, [o, s, JSON.stringify(tabs), v]);
await log(B, 1, 120, { today: 60, chat: 60 });
await log(B, 0, 300, { chat: 240, play: 60, hacker: 999, us: 'x' });
const u = (await admin(`select * from public.usage_days where user_id = $1`, [B])).rows[0];
check('usage adds up through the day', u.opens === 1 && u.seconds === 420, JSON.stringify(u));
check('tab time adds up, unknown tabs ignored', JSON.stringify(u.tabs) === JSON.stringify({ chat: 300, play: 60, today: 60 }), JSON.stringify(u.tabs));
await log(B, 999, 999999, { chat: 999999 });
const u2 = (await admin(`select * from public.usage_days where user_id = $1`, [B])).rows[0];
check('silly numbers are capped', u2.opens === 21 && u2.seconds === 420 + 3 * 3600 && u2.tabs.chat === 300 + 3 * 3600, JSON.stringify(u2));
await log(C, 2, 600, { play: 600 });
await admin(`insert into public.usage_days (user_id, day, opens, seconds, tabs) values ($1, public.today_ist() - 3, 3, 900, '{"today": 900}')`, [A]);
await admin(`insert into public.usage_days (user_id, day, opens, seconds) values ($1, public.today_ist() - 40, 1, 60)`, [C]);
check('people cannot read usage directly', (await as(B, `select * from public.usage_days`)).rows.length === 0);
check('or write it directly', await fails(B, `insert into public.usage_days (user_id, opens) values ($1, 5)`, [B]));
await log(null, 1, 10, {});
check('signed-out usage is ignored', (await admin(`select count(*)::int n from public.usage_days`)).rows[0].n === 4);

// ================= Crash alerts =================
await clearCalls();
const report = (who, message, context) => as(who, `insert into public.client_errors (message, context) values ($1, $2)`, [message, context]);
await report(C, "Cannot read property 'q' of undefined", 'screen at BluffGame · 1.3.3 android');
c = await calls();
check('a crash alerts the owner straight away', c.length === 1 && c[0].body[0].to === 'ExponentPushToken[owner]');
check('it says what crashed, for whom', c[0]?.body[0].title === '🚨 Orbit crashed for Kabir' && c[0]?.body[0].body.startsWith("Cannot read property 'q' of undefined · screen at BluffGame"), JSON.stringify(c[0]?.body[0]));
await report(B, "Cannot read property 'q' of undefined", 'screen at BluffGame · 1.3.3 android');
check('the same problem again within the hour: no second alert', (await calls()).length === 1);
await report(B, 'undefined is not a function', 'action · 1.3.3 android');
c = await calls();
check('other errors alert too, as "error"', c.length === 2 && c[1].body[0].title === '⚠️ Orbit error for Riya');
await report(B, '{"code":"P0001","details":null,"hint":null,"message":"Three games are already open"}', 'action · 1.3.3 android');
await report(B, '{"message":"<html><head><title>502 Bad Gateway</title></head>"}', 'load group · 1.3.3 android');
check('expected refusals and server hiccups do not alert', (await calls()).length === 2);
await admin(`update public.push_tokens set user_id = $1 where token = 'ExponentPushToken[owner]'`, [B]);
await report(C, 'brand new problem', 'crash · 1.3.3 android');
check('no owner phone, no alert (and the report is still saved)', (await calls()).length === 2 && (await admin(`select count(*)::int n from public.client_errors where message = 'brand new problem'`)).rows[0].n === 1);
await admin(`update public.push_tokens set user_id = $1 where token = 'ExponentPushToken[owner]'`, [A]);

// ================= Stats =================
await admin(`insert into public.game_entries (group_id, user_id, game_id, value) values ($1,$2,'most-likely','x'),($1,$2,'most-likely:vote','y'),($1,$3,'most-likely:vote','z'),($1,$3,'caption-it','c'),($1,$2,'live:abc:caption-it','l')`, [g.id, B, C]);
const r = (await admin(`insert into public.game_rounds (group_id, game_id, started_by, status) values ($1, 'spy', $2, 'done') returning id`, [g.id, B])).rows[0];
await admin(`insert into public.round_players (round_id, user_id) values ($1,$2),($1,$3),($1,$4)`, [r.id, A, B, C]);
await admin(`insert into storage.objects (bucket_id, name, metadata) values ('photos', 'a.jpg', '{"size": 3145728}')`);
const s = (await as(A, `select public.owner_stats() s`)).rows[0].s;
check('counts people and groups', s.people === 3 && s.groups === 1 && s.new_people_7 === 3, JSON.stringify([s.people, s.groups, s.new_people_7]));
check('active today / 7 days / 30 days', s.active_today === 2 && s.active_7 === 3 && s.active_30 === 3, JSON.stringify([s.active_today, s.active_7, s.active_30]));
check('14 days of usage, oldest first, empty days as 0', s.days.length === 14 && s.days[13].people === 2 && s.days[10].minutes === 15 && s.days[0].people === 0, JSON.stringify(s.days.slice(9)));
check('minutes per tab', s.tabs.chat === 185 && s.tabs.play === 11 && s.tabs.today === 16, JSON.stringify(s.tabs));
const games = Object.fromEntries(s.games.map((x) => [x.id, x]));
check('daily games: one play per person per day (votes count as playing)', games['most-likely']?.daily === 2 && games['caption-it']?.daily === 1, JSON.stringify(s.games));
check('live rounds: rounds and players (round moves are not daily plays)', games.spy?.rounds === 1 && games.spy?.players === 3 && games['caption-it']?.rounds === 0, JSON.stringify(s.games));
check('most played first', s.games[0].id === 'spy' && s.games[1].id === 'most-likely', JSON.stringify(s.games.map((x) => x.id)));
const kabir = s.members.find((m) => m.name === 'Kabir');
check('each person: groups, last active, days and minutes this month', kabir.groups === 'Stats Gang' && kabir.days_30 === 1 && kabir.minutes_30 === 10 && kabir.version === '1.3.3 android', JSON.stringify(kabir));
check('feedback, newest first, with groups and the average', s.feedback.length === 6 && s.feedback[0].name === 'Kabir' && s.feedback[0].groups === 'Stats Gang' && s.rating.count === 5 && Number(s.rating.average) === 3.6, JSON.stringify(s.rating));
check('real errors only in the list', s.errors.length === 4 && s.errors_7 === 4 && s.refusals_7 === 2 && !s.errors.some((e) => e.message.includes('P0001')), JSON.stringify([s.errors.length, s.errors_7, s.refusals_7]));
check('storage used', s.storage.files_mb === 3 && s.storage.database_mb > 0, JSON.stringify(s.storage));
check('and this week in numbers', s.week.rounds === 1 && s.week.messages >= 0, JSON.stringify(s.week));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
