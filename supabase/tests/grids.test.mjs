// Tests that finished photo grids (daily Photo Bingo / Color Hunt, weekly Alphabet Hunt) post a chat card.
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

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x.com','{"full_name":"Aman"}'),($2,'b@x.com','{"full_name":"Riya"}')`, [A, B]);
const g = (await as(A, `select * from public.create_group('Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(B, `select public.register_push_token('ExponentPushToken[riya]')`);
const cards = async (uid, game) => (await one(`select count(*)::int n from public.messages where kind = 'grid' and user_id = $1 and game_id = $2`, [uid, game])).n;
const snap = (uid, game, cell, day = 'public.today_ist()') =>
  as(uid, `insert into public.game_entries (group_id, user_id, day, game_id, cell, photo_path) values ($1, $2, ${day}, $3, $4::int, 'g/p' || $4::text || '.jpg')
           on conflict (group_id, user_id, day, game_id, cell) do update set photo_path = excluded.photo_path`, [g.id, uid, game, cell]);

// ---------------------------------------------------------------- daily Photo Bingo
for (let c = 0; c < 8; c++) await snap(A, 'photo-bingo', c);
check('8 of 9 squares: no card yet', (await cards(A, 'photo-bingo')) === 0);
await admin(`delete from net.calls`);
await snap(A, 'photo-bingo', 8);
check('the 9th square posts a card to the chat', (await cards(A, 'photo-bingo')) === 1);
const m = await one(`select * from public.messages where kind = 'grid' and user_id = $1`, [A]);
check('the card says which game and day', m.game_id === 'photo-bingo' && m.game_day !== null && m.group_id === g.id);
check('…and has plain text for older app versions', m.body === 'Finished Photo Bingo! 📸');
const push = (await admin(`select body from net.calls where url like '%exp.host%'`)).rows.flatMap((r) => r.body);
check('the group gets a notification', push.some((p) => p.to === 'ExponentPushToken[riya]' && /Finished Photo Bingo! Tap to see the photos/.test(p.body)), JSON.stringify(push));
await snap(A, 'photo-bingo', 4); // re-shooting a square
check('re-shooting a square does not post a second card', (await cards(A, 'photo-bingo')) === 1);
check('friends can see the card', (await as(B, `select count(*)::int n from public.messages where kind = 'grid'`)).rows[0].n === 1);

// ---------------------------------------------------------------- daily Color Hunt, someone else
for (let c = 0; c < 9; c++) await snap(B, 'color-hunt', c);
check('Color Hunt posts a card too', (await cards(B, 'color-hunt')) === 1);

// ---------------------------------------------------------------- weekly Alphabet Hunt: 26 letters across the week
const monday = (await one(`select public.today_ist() - ((extract(isodow from public.today_ist())::int + 6) % 7) as d`)).d;
for (let c = 0; c < 25; c++) await admin(`insert into public.game_entries (group_id, user_id, day, game_id, cell, photo_path) values ($1,$2,$3::date + ($4::int % 2),'alphabet-hunt',$4::int,'g/a.jpg')`, [g.id, B, monday, c]);
check('25 letters: no card', (await cards(B, 'alphabet-hunt')) === 0);
await admin(`insert into public.game_entries (group_id, user_id, day, game_id, cell, photo_path) values ($1,$2,$3,'alphabet-hunt',25,'g/z.jpg')`, [g.id, B, monday]);
check('the 26th letter (on any day of the week) posts a card', (await cards(B, 'alphabet-hunt')) === 1);
check('the weekly card is dated to the Monday', String((await one(`select game_day from public.messages where game_id = 'alphabet-hunt'`)).game_day) === String(monday));

// ---------------------------------------------------------------- other games don't post cards
await as(A, `insert into public.game_entries (group_id, user_id, game_id, cell, value) values ($1,$2,'most-likely',0,$3)`, [g.id, A, B]);
check('a vote game posts nothing', (await one(`select count(*)::int n from public.messages where kind = 'grid'`)).n === 3);
check('the Hinglish notification text exists', (await one(`select private.localize('Finished Photo Bingo! Tap to see the photos 📸', 'hinglish') t`)).t.startsWith('Photo Bingo complete kar liya'));

// ---------------------------------------------------------------- the card's one picture
const mid = (await one(`select id from public.messages where kind = 'grid' and user_id = $1 and game_id = 'photo-bingo'`, [A])).id;
let refused = false;
try { await as(B, `select public.set_grid_picture($1, 'g/b/x.jpg')`, [mid]); } catch { refused = true; }
const after = (await one(`select photo_path from public.messages where id = $1`, [mid])).photo_path;
check('someone else cannot put a picture on your card', after === null);
await as(A, `select public.set_grid_picture($1, 'g/a/grid.jpg')`, [mid]);
check('you can attach your grid picture to your card', (await one(`select photo_path from public.messages where id = $1`, [mid])).photo_path === 'g/a/grid.jpg');
await as(A, `select public.set_grid_picture($1, 'g/a/other.jpg')`, [mid]);
check('…once (it is not replaced afterwards)', (await one(`select photo_path from public.messages where id = $1`, [mid])).photo_path === 'g/a/grid.jpg');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
