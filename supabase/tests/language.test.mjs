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
const D = '00000000-0000-0000-0000-00000000000d';
await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'d@x','{"full_name":"Dev"}')`, [A, B, D]);
const g = (await as(A, `select * from public.create_group('Lang Gang')`)).rows[0];
for (const u of [B, D]) await as(u, `select * from public.join_group($1)`, [g.invite_code]);
for (const [u, t] of [[A, 'aaa'], [B, 'bbb'], [D, 'ddd']]) await as(u, `select public.register_push_token($1)`, [`ExponentPushToken[${t}]`]);
await as(A, `update public.profiles set lang = 'hinglish' where id = $1`, [A]);
check('you can choose Hinglish', (await admin(`select lang from public.profiles where id=$1`, [A])).rows[0].lang === 'hinglish');
check('a made-up language is refused', await fails(A, `update public.profiles set lang = 'klingon' where id = $1`, [A]));
const calls = async (fn) => { const n0 = (await admin(`select count(*)::int n from net.calls`)).rows[0].n; await fn(); return (await admin(`select * from net.calls order by id`)).rows.slice(n0).flatMap((c) => c.body); };
const to = (msgs, t) => msgs.find((m) => m.to === `ExponentPushToken[${t}]`);

let m = await calls(() => as(B, `select public.start_drop_in($1,'Hauz Khas Village','Got a table',60)`, [g.id]));
check('Hinglish speaker gets the drop-in in Hinglish', to(m, 'aaa')?.title === 'Riya abhi Hauz Khas Village pe hai 📍' && /^\d{1,2}:\d\d [ap]m tak free\. Got a table\. Aa rahe ho\?$/.test(to(m, 'aaa')?.body), JSON.stringify(to(m, 'aaa')));
check('English speaker in the same group gets English', to(m, 'ddd')?.title === 'Riya dropped in at Hauz Khas Village 📍');

m = await calls(() => as(B, `select public.send_talk_signal($1, $2, 'company', null)`, [g.id, [A]]));
check('"Need to talk" in Hinglish, including "only you got this"', to(m, 'aaa')?.title === 'Riya ko kisi ka saath chahiye 🫂' && to(m, 'aaa')?.body === 'Bas tumhare beech · sirf tumhe mila hai.', JSON.stringify(to(m, 'aaa')));

const msg = (await as(A, `insert into public.messages (group_id, user_id, kind, body) values ($1,$2,'text','Chalo momos?') returning id`, [g.id, A])).rows[0].id;
m = await calls(() => as(B, `insert into public.messages (group_id, user_id, kind, body) values ($1,$2,'text','Haan bhai') returning id`, [g.id, B]));
check('chat text is never translated', to(m, 'aaa')?.body === 'Haan bhai' && to(m, 'aaa')?.title === 'Riya · Lang Gang');
m = await calls(() => as(B, `insert into public.reactions (group_id, target_kind, target_id, user_id, emoji) values ($1,'message',$2,$3,'😂')`, [g.id, String(msg), B]));
check('reactions in Hinglish', to(m, 'aaa')?.title === 'Riya ne 😂 react kiya' && to(m, 'aaa')?.body === '“Chalo momos?” pe', JSON.stringify(to(m, 'aaa')));

await admin(`update public.profiles set birth_month = extract(month from public.today_ist())::int, birth_day = extract(day from public.today_ist())::int where id = $1`, [B]);
m = await calls(() => admin(`select private.birthday_pushes()`));
check('birthday morning message in Hinglish', to(m, 'aaa')?.title === 'Aaj Riya ka birthday hai! 🎂' && to(m, 'aaa')?.body === 'Lang Gang mein wish karo.', JSON.stringify(to(m, 'aaa')));
check('…and in English for others', to(m, 'ddd')?.title === "It's Riya's birthday today! 🎂");
check('unknown messages pass through unchanged', (await admin(`select private.localize('Something new', 'hinglish') t`)).rows[0].t === 'Something new');
check('English is never rewritten', (await admin(`select private.localize('Riya is on the way 🚇', 'en') t`)).rows[0].t === 'Riya is on the way 🚇');
check('plan check-in pattern', (await admin(`select private.localize('Riya is on the way 🚇', 'hinglish') t`)).rows[0].t === 'Riya raaste mein hai 🚇');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
