// Tests Spy Among Us word dealing across games (no repeats for a group). Setup copied from party.test.mjs.
// Tests the party games (Spy words, round secrets) and the bucket list against an in-process Postgres.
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
const D = '00000000-0000-0000-0000-00000000000d';
const X = '00000000-0000-0000-0000-0000000000ee'; // not in the group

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
const one = async (sql, params = []) => (await admin(sql, params)).rows[0];
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{"full_name":"Kabir"}')`, [A, B, C]);
const g = (await as(A, `select * from public.create_group('Spy Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select * from public.join_group($1)`, [g.invite_code]);

async function dealNewGame() {
  // finish any open game first (only a few can be open at once)
  await admin(`update public.game_rounds set status = 'done' where group_id = $1`, [g.id]);
  const s = (await as(A, `select * from public.start_round($1, 'spy')`, [g.id])).rows[0];
  await as(B, `select public.join_round($1)`, [s.id]);
  await as(C, `select public.join_round($1)`, [s.id]);
  await as(A, `select public.begin_party($1,'{"timer":60}',$2)`, [s.id, JSON.stringify({ match: 1, step: 1, kind: 'setup', users: [] })]);
  await as(A, `select public.spy_setup($1,null,null,null)`, [s.id]);
  const words = (await admin(`select word from public.round_words where round_id = $1`, [s.id])).rows.map((r) => r.word);
  return [...new Set(words)].sort().join(' / ');
}

const total = (await one(`select count(*)::int n from private.spy_pairs`)).n;
check('there are 221 word pairs', total === 221, String(total));
check('no pair is listed twice', (await one(`select count(*)::int n from (select a, b from private.spy_pairs group by a, b having count(*) > 1) d`)).n === 0);

const seen = new Set();
let repeat = false;
for (let i = 0; i < 40; i++) {
  const pair = await dealNewGame();
  if (seen.has(pair)) repeat = true;
  seen.add(pair);
}
check('40 games in a row: no pair comes up twice', !repeat && seen.size === 40, String(seen.size));
check('the group\'s used pairs are remembered', (await one(`select count(*)::int n from private.spy_used where group_id = $1`, [g.id])).n === 40);

// Every pair but one already played: the next game must deal that one.
const left = await one(`select a, b from private.spy_pairs p where not exists (select 1 from private.spy_used u where u.group_id = $1 and u.a = p.a and u.b = p.b) order by a limit 1`, [g.id]);
await admin(`insert into private.spy_used (group_id, a, b, used_at) select $1, a, b, now() - interval '1 day' from private.spy_pairs p where not (a = $2 and b = $3) on conflict (group_id, a, b) do nothing`, [g.id, left.a, left.b]);
check('the last unplayed pair is dealt next', (await dealNewGame()) === [left.a, left.b].sort().join(' / '));
// All played: the one played longest ago comes back first.
await admin(`update private.spy_used set used_at = now() - interval '30 days' where group_id = $1 and a = 'Fog'`, [g.id]);
check('then the pair played longest ago comes round again', (await dealNewGame()) === ['Fog', 'Smog'].sort().join(' / '));

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
