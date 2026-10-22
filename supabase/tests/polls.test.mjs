// Tests quick polls and the weekly awards, in an in-process Postgres.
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
const g = (await as(A, `select * from public.create_group('Poll Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select * from public.join_group($1)`, [g.invite_code]);
await admin(`update public.profiles set name = 'Aman' where id = $1`, [A]);
await admin(`update public.profiles set name = 'Riya' where id = $1`, [B]);
await admin(`update public.profiles set name = 'Kabir' where id = $1`, [C]);

// ================= Polls =================
const poll = (who, q, opts) => as(who, `select public.create_poll($1, $2, $3::text[]) id`, [g.id, q, opts]);
const pid = (await poll(A, '  Where on Saturday? ', ['Momos', ' Chaat ', '', 'Pizza'])).rows[0].id;
const p = (await as(B, `select * from public.polls where id = $1`, [pid])).rows[0];
check('a poll is created with tidy options (blanks dropped)', p.question === 'Where on Saturday?' && JSON.stringify(p.options) === '["Momos","Chaat","Pizza"]', JSON.stringify(p));
const card = (await admin(`select * from public.messages where poll_id = $1`, [pid])).rows;
check('it drops into the chat as a poll card', card.length === 1 && card[0].kind === 'poll' && card[0].user_id === A);
check('the notification reads "📊 Where on Saturday?"', (await admin(`select private.chat_text(m, 'en') t from public.messages m where poll_id = $1`, [pid])).rows[0].t === '📊 Where on Saturday?');
check('needs at least 2 options', await fails(A, `select public.create_poll($1, 'x', array['only'])`, [g.id]));
check('at most 6 options', await fails(A, `select public.create_poll($1, 'x', array['1','2','3','4','5','6','7'])`, [g.id]));
check('no duplicate options', await fails(A, `select public.create_poll($1, 'x', array['Chai','chai'])`, [g.id]));
check('needs a question', await fails(A, `select public.create_poll($1, '  ', array['a','b'])`, [g.id]));
check('outsiders cannot ask', await fails(X, `select public.create_poll($1, 'x', array['a','b'])`, [g.id]));
check('members cannot post poll cards directly', await fails(B, `insert into public.messages (group_id, user_id, kind, poll_id) values ($1,$2,'poll',$3)`, [g.id, B, pid]));

const vote = (who, opt) => as(who, `select public.vote_poll($1, $2)`, [pid, opt]);
const votes = async (who = A) => (await as(who, `select user_id, option from public.poll_votes where poll_id = $1 order by user_id`, [pid])).rows;
await vote(B, 1);
await vote(C, 1);
check('votes are counted, one each', JSON.stringify((await votes()).map((v) => v.option)) === '[1,1]');
await vote(B, 0);
check('you can change your vote', (await votes()).find((v) => v.user_id === B).option === 0);
await vote(C, null);
check('and take it back', (await votes()).find((v) => v.user_id === C).option === null);
check('only real options', await fails(B, `select public.vote_poll($1, 3)`, [pid]));
check('outsiders cannot vote', await fails(X, `select public.vote_poll($1, 0)`, [pid]));
check('outsiders see no votes', (await votes(X)).length === 0);
check('members cannot write votes directly', await fails(B, `insert into public.poll_votes (poll_id, group_id, user_id, option) values ($1,$2,$3,2)`, [pid, g.id, C]));
check('only the asker closes it', await fails(B, `select public.close_poll($1)`, [pid]));
await as(A, `select public.close_poll($1)`, [pid]);
check('closed polls take no more votes', await fails(C, `select public.vote_poll($1, 2)`, [pid]));
check('closing keeps the votes', (await votes()).length === 2);
const pid2 = (await poll(B, 'Movie?', ['Yes', 'No'])).rows[0].id;
check('a member cannot close someone else’s poll', await fails(C, `select public.close_poll($1)`, [pid2]));
await as(A, `select public.close_poll($1)`, [pid2]);
check('an admin can', !!(await admin(`select closed_at from public.polls where id = $1`, [pid2])).rows[0].closed_at);

// ================= Weekly awards =================
const wk = (await admin(`select private.last_week_start()::text d`)).rows[0].d;
const at = (dayOffset, hh = '12') => `(private.last_week_start() + ${dayOffset})::timestamp + interval '${hh} hours'`;
const awards = async () => (await admin(`select private.week_awards($1, $2::date) a`, [g.id, wk])).rows[0].a;
check('a quiet week has no awards', (await awards()) === null);
// Photos: Riya's photo gets 3 reactions, Aman's 1.
const post = async (uid, day) =>
  (await admin(`insert into public.daily_posts (group_id, user_id, day, photo_path) values ($1,$2,private.last_week_start() + $3::int,$4) returning id`, [g.id, uid, day, `${g.id}/${uid}/${day}.jpg`])).rows[0].id;
const rp = await post(B, 1);
const ap = await post(A, 2);
for (const [who, target, emoji] of [[A, rp, '❤️'], [C, rp, '🔥'], [B, rp, '😂'], [B, ap, '❤️']])
  await admin(`insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'post',$3,$4)`, [g.id, who, String(target), emoji]);
// Showing up: Kabir answers every day; Aman 2 days (photo + one answer).
for (let d = 0; d < 7; d++) await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1,$2,private.last_week_start() + $3::int,'x')`, [g.id, C, d]);
await admin(`insert into public.daily_answers (group_id, user_id, day, body) values ($1,$2,private.last_week_start() + 5,'x')`, [g.id, A]);
// Points: Aman 30, Riya 30 (a tie), Kabir 20 + a shop purchase that doesn't count; and points from this week don't count.
for (const [who, pts, reason, when] of [[A, 30, 'photo', at(1)], [B, 30, 'photo', at(2)], [C, 20, 'answer', at(3)], [C, 500, 'shop', at(3)], [C, 99, 'photo', `now()`]])
  await admin(`insert into public.points_ledger (group_id, user_id, points, reason, ref, created_at) values ($1,$2,$3,$4,gen_random_uuid()::text, ${when})`, [g.id, who, pts, reason]);
// Messages: Riya sends 6 (one gets two 😂 from others), Aman 2.
const msgIds = [];
for (let i = 0; i < 6; i++) msgIds.push((await admin(`insert into public.messages (group_id, user_id, kind, body, created_at) values ($1,$2,'text','hi',${at(i % 7, '10')}) returning id`, [g.id, B])).rows[0].id);
for (let i = 0; i < 2; i++) await admin(`insert into public.messages (group_id, user_id, kind, body, created_at) values ($1,$2,'text','yo',${at(i, '11')})`, [g.id, A]);
for (const who of [A, C, B]) await admin(`insert into public.reactions (group_id, user_id, target_kind, target_id, emoji) values ($1,$2,'message',$3,'😂')`, [g.id, who, String(msgIds[0])]);
const aw = await awards();
console.log(aw);
check('photo of the week: the most-loved daily photo', aw.includes('📸 Photo of the week: Riya (3 reactions)'));
check('every single day: Kabir answered all 7 days', aw.includes('🔥 Every single day: Kabir (7/7 days)'));
check('top scorer: a tie is shared, shop and this week left out', aw.includes('🏆 Top scorer: Aman & Riya (30 pts)'));
check('chatterbox: most messages', aw.includes('💬 Chatterbox: Riya (6 messages)'));
check('funniest: 😂 from others only (own laugh not counted)', aw.includes('😂 Funniest: Riya (2 😂)'));

// The collage brings the awards with it.
const job = (await as(B, `select public.collage_job($1)::text d`, [g.id])).rows[0].d;
await as(B, `select public.finish_collage($1,$2::date,$3,3,'🖼️ Last week in Orbit')`, [g.id, job, `${g.id}/${B}/collage.jpg`]);
const msg = (await admin(`select body from public.messages where kind = 'photo' order by id desc limit 1`)).rows[0];
check('the collage caption carries the awards', msg.body.startsWith('🖼️ Last week in Orbit\n\n🏅 Last week’s awards\n📸 Photo of the week'), msg.body);
const row = (await as(A, `select awards from public.weekly_collages where group_id = $1`, [g.id])).rows[0];
check('and the awards are kept with the collage (for Memories)', row.awards === aw);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
