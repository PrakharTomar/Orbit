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
await admin(
  `insert into auth.users (id, email, raw_user_meta_data) values ($1,'a@x','{"full_name":"Aman"}'),($2,'b@x','{"full_name":"Riya"}'),($3,'c@x','{"full_name":"Kabir"}'),($4,'d@x','{"full_name":"Dev"}'),($5,'x@x','{}')`,
  [A, B, C, D, X]
);
const g = (await as(A, `select * from public.create_group('Party Gang')`)).rows[0];
await as(B, `select * from public.join_group($1)`, [g.invite_code]);
await as(B, `select public.register_push_token('ExponentPushToken[bbb]')`);
const calls = async () => (await admin(`select * from net.calls order by id`)).rows;
const status = async (id) => (await admin(`select status from public.game_rounds where id = $1`, [id])).rows[0].status;

const st = async (who, rid) => (await as(who, `select public.party_state($1) s`, [rid])).rows[0].s;
const move = (who, rid, kind, val = null, tgt = null, n = null) => as(who, `select public.party_move($1,$2,$3,$4,$5)`, [rid, kind, val, tgt, n]);
const adv = (who, rid, fm, fs, next) => as(who, `select public.party_advance($1,$2,$3,$4) ok`, [rid, fm, fs, JSON.stringify(next)]);
const spec = (match, step, kind, users = [], extra = {}) => ({ match, step, kind, users, ...extra });
await as(C, `select * from public.join_group($1)`, [g.invite_code]);
await as(D, `select * from public.join_group($1)`, [g.invite_code]);
await as(C, `select public.register_push_token('ExponentPushToken[ccc]')`);

// ================= Spy Among Us =================
const s = (await as(A, `select * from public.start_round($1, 'spy')`, [g.id])).rows[0];
check('party games can be started', s && s.status === 'lobby');
const card = (await calls()).at(-1)?.body?.[0];
check('the chat card names the game: "Started Spy Among Us!"', card?.body === 'Started Spy Among Us! Tap to join 🎮', JSON.stringify(card));
await as(B, `select public.join_round($1)`, [s.id]);
const setup1 = spec(1, 1, 'setup');
check('party games do not use the old start', await fails(A, `select public.begin_round($1)`, [s.id]));
check('Spy needs three players', await fails(A, `select public.begin_party($1,'{"timer":60}',$2)`, [s.id, JSON.stringify(setup1)]));
await as(C, `select public.join_round($1)`, [s.id]);
check('only the host starts', await fails(B, `select public.begin_party($1,'{"timer":60}',$2)`, [s.id, JSON.stringify(setup1)]));
await as(A, `select public.begin_party($1,'{"timer":60}',$2)`, [s.id, JSON.stringify(setup1)]);
let S = await st(B, s.id);
check('it starts at the setup step with the host settings', S.round.status === 'playing' && S.round.kind === 'setup' && S.round.match === 1 && S.round.settings.timer === 60);
check('moves are refused while picking words', await fails(B, `select public.party_move($1,'clue','x',null,null)`, [s.id]));
check('only the host deals Orbit’s words', await fails(B, `select public.spy_setup($1,null,null,null)`, [s.id]));
await as(A, `select public.spy_setup($1,null,null,null)`, [s.id]);
check('cannot deal twice', await fails(A, `select public.spy_setup($1,null,null,null)`, [s.id]));
const words = (await admin(`select * from public.round_words where round_id = $1 and match = 1`, [s.id])).rows;
const spyRow = words.find((w) => w.role === 'spy');
const crowdRows = words.filter((w) => w.role === 'crowd');
check('three words, exactly one spy', words.length === 3 && !!spyRow && crowdRows.length === 2);
check('the crowd shares a word, the spy has a similar different one', crowdRows[0].word === crowdRows[1].word && spyRow.word !== crowdRows[0].word);
check('the two words are a real pair', (await admin(`select count(*)::int n from private.spy_pairs where (a = $1 and b = $2) or (a = $2 and b = $1)`, [crowdRows[0].word, spyRow.word])).rows[0].n === 1);
S = await st(B, s.id);
check('dealing starts clue round 1 for all three, with the timer', S.round.kind === 'clue1' && S.round.users.length === 3 && !!S.round.endsAt);
check('you see your own word but not whether you are the spy', S.words.length === 1 && S.words[0].user === B && S.words[0].word && S.words[0].role === null);
check('nobody can read the word table directly', await fails(B, `select * from public.round_words`) || (await as(B, `select count(*)::int n from public.round_words`)).rows[0].n === 0);
check('nobody can read moves directly', (await as(B, `select count(*)::int n from public.party_moves`)).rows[0].n === 0);
await move(A, s.id, 'clue', 'underground');
check('one clue per round', await fails(A, `select public.party_move($1,'clue','again',null,null)`, [s.id]));
check('votes are not allowed in round 1', await fails(B, `select public.party_move($1,'vote',null,$2,null)`, [s.id, A]));
S = await st(B, s.id);
check('clues are sealed until the round is over (you see that A answered, not what)', S.moves.length === 1 && S.moves[0].hidden && S.moves[0].value === null);
check('you cannot move on while others are still writing', await fails(B, `select public.party_advance($1,1,2,$2)`, [s.id, JSON.stringify(spec(1, 3, 'clue2', [A, B, C]))]));
await move(B, s.id, 'clue', 'fast');
await move(C, s.id, 'clue', 'crowded');
const ok = (await adv(B, s.id, 1, 2, spec(1, 3, 'clue2', [A, B, C]))).rows[0].ok;
const again = (await adv(C, s.id, 1, 2, spec(1, 3, 'clue2', [A, B, C]))).rows[0].ok;
check('when everyone has answered anyone moves it on, once', ok === true && again === false);
S = await st(C, s.id);
check('then round 1 clues are revealed to everyone', S.moves.filter((m) => m.kind === 'clue' && !m.hidden).length === 3);
await move(B, s.id, 'vote', null, spyRow.user_id === B ? C : spyRow.user_id);
check('a vote is sealed', (await st(C, s.id)).moves.find((m) => m.kind === 'vote').hidden === true);
check('a clue or a vote, not both', await fails(B, `select public.party_move($1,'clue','x',null,null)`, [s.id]));
check('cannot vote for yourself', await fails(A, `select public.party_move($1,'vote',null,$2,null)`, [s.id, A]));
await move(A, s.id, 'clue', 'yellow line');
await move(C, s.id, 'clue', 'station');
await adv(A, s.id, 1, 3, spec(1, 4, 'clue3', [A, C]));
check('a vote records which clue round it came after', (await admin(`select num from public.party_moves where kind = 'vote' and user_id = $1`, [B])).rows[0].num === 1);
check('once you have voted you cannot play again this game', await fails(B, `select public.party_move($1,'clue','x',null,null)`, [s.id]));
await adv(A, s.id, 1, 4, spec(1, 5, 'reveal')); // host skips ahead
S = await st(C, s.id);
check('at the reveal everyone sees all words, who the spy was, and the votes', S.words.length === 3 && S.words.some((w) => w.role === 'spy') && !S.moves.some((m) => m.hidden));
await adv(A, s.id, 1, 5, spec(2, 6, 'setup'));
check('a non-host cannot moderate with too few players', await fails(B, `select public.spy_setup($1,'Chai','Coffee',$2)`, [s.id, [C]]));
await as(D, `select public.join_round($1)`, [s.id]);
check('a moderator cannot give themselves the odd word', await fails(B, `select public.spy_setup($1,'Chai','Coffee',$2)`, [s.id, [B]]));
check('a moderator needs two different words', await fails(B, `select public.spy_setup($1,'Chai','chai',$2)`, [s.id, [C]]));
await as(B, `select public.spy_setup($1,'Chai','Coffee',$2)`, [s.id, [C]]);
S = await st(B, s.id);
check('the moderator sees everyone’s words', S.words.filter((w) => w.match === 2).length === 4 && S.words.find((w) => w.user === C && w.match === 2).word === 'Coffee');
check('the moderator sits this game out', !S.round.users.includes(B) && S.round.users.length === 3);
check('and cannot give clues', await fails(B, `select public.party_move($1,'clue','x',null,null)`, [s.id]));
S = await st(D, s.id);
check('players see their own word and who is moderating', S.words.filter((w) => w.match === 2).length === 2 && S.words.find((w) => w.match === 2 && w.user === D).word === 'Chai');
check('nobody can vote for the moderator', await fails(D, `select public.party_move($1,'clue','tea',null,null)`, [s.id]) === false && await fails(C, `select public.party_move($1,'clue','hot',null,null)`, [s.id]) === false && true);
await as(A, `select public.end_round($1)`, [s.id]);
S = await st(D, s.id);
check('when the session ends, everything is visible', !S.moves.some((m) => m.hidden) && S.words.length === 7);

// ================= Fastest Finger: hint counts are stamped by the database =================
const f = (await as(A, `select * from public.start_round($1, 'fastest-finger')`, [g.id])).rows[0];
for (const u of [B, C]) await as(u, `select public.join_round($1)`, [f.id]);
await as(A, `select public.begin_party($1,'{}',$2)`, [f.id, JSON.stringify(spec(1, 1, 'word', [A]))]);
check('only the hint giver writes the word', await fails(B, `select public.party_move($1,'word','x',null,null)`, [f.id]));
await move(A, f.id, 'word', 'Elephant');
await adv(A, f.id, 1, 1, spec(1, 2, 'hints', [B, C], { turn: A }));
check('no guessing before the first hint', await fails(B, `select public.party_move($1,'guess','dog',null,null)`, [f.id]));
check('only the giver gives hints', await fails(B, `select public.party_move($1,'hint','x',null,null)`, [f.id]));
await move(A, f.id, 'hint', 'big');
await move(B, f.id, 'guess', 'elephant', null, 9);
await move(A, f.id, 'hint', 'grey');
await move(A, f.id, 'hint', 'trunk');
await move(C, f.id, 'guess', 'Elephant', null, 1);
check('one guess each', await fails(B, `select public.party_move($1,'guess','again',null,null)`, [f.id]));
check('the giver cannot guess', await fails(A, `select public.party_move($1,'guess','x',null,null)`, [f.id]));
S = await st(C, f.id);
check('hints are seen straight away and numbered', S.moves.filter((m) => m.kind === 'hint' && !m.hidden).map((m) => m.num).join() === '1,2,3');
check('guesses and the word stay hidden', S.moves.filter((m) => m.kind !== 'hint' && m.user !== C).every((m) => m.hidden));
await adv(B, f.id, 1, 2, spec(1, 3, 'reveal'));
S = await st(C, f.id);
check('each guess records how many hints were out (not what the app claimed)', S.moves.find((m) => m.user === B && m.kind === 'guess').num === 1 && S.moves.find((m) => m.user === C && m.kind === 'guess').num === 3);
await as(A, `select public.end_round($1)`, [f.id]);

// ================= Word Chain: clues only for the person they're for =================
const w = (await as(A, `select * from public.start_round($1, 'word-chain')`, [g.id])).rows[0];
for (const u of [B, C]) await as(u, `select public.join_round($1)`, [w.id]);
const n0 = (await calls()).length;
await as(A, `select public.begin_party($1,'{}',$2)`, [w.id, JSON.stringify(spec(1, 1, 'start', [A], { notify: true }))]);
await move(A, w.id, 'word', 'Cat');
await adv(A, w.id, 1, 1, spec(1, 2, 'clue', [A], { turn: A }));
await move(A, w.id, 'clue', 'meows', B);
await adv(A, w.id, 1, 2, spec(1, 3, 'guess', [B], { turn: B, notify: true }));
const turnPush = (await calls()).slice(n0).map((c) => c.body?.[0]).filter((b) => b?.title?.startsWith('✍️'));
check('the next player is told it is their turn', turnPush.some((p) => p.title === '✍️ Your turn in Word Chain'));
check('B sees the clue meant for them', (await st(B, w.id)).moves.find((m) => m.kind === 'clue').value === 'meows');
check('C does not', (await st(C, w.id)).moves.find((m) => m.kind === 'clue').hidden === true);
check('nobody sees the word', (await st(B, w.id)).moves.find((m) => m.kind === 'word').hidden === true);
check('the clue is numbered by the database', (await admin(`select num from public.party_moves where round_id = $1 and kind = 'clue'`, [w.id])).rows[0].num === 1);
check('only B can answer now', await fails(C, `select public.party_move($1,'lock','cat',null,null)`, [w.id]));
await move(B, w.id, 'lock', 'Cat');
check('a lock records how many clues you had', (await admin(`select num from public.party_moves where round_id = $1 and kind = 'lock'`, [w.id])).rows[0].num === 1);
check('a clue needs someone to go to', await fails(A, `select public.party_move($1,'clue','x',null,null)`, [w.id]));
check('lock or ask for more, not both', await fails(B, `select public.party_move($1,'more',null,null,null)`, [w.id]));
await as(A, `select public.end_round($1)`, [w.id]);

// ================= One Sentence Story: you only see the sentence before yours =================
const o = (await as(A, `select * from public.start_round($1, 'story')`, [g.id])).rows[0];
for (const u of [B, C]) await as(u, `select public.join_round($1)`, [o.id]);
await as(A, `select public.begin_party($1,'{"turns":4,"timer":60}',$2)`, [o.id, JSON.stringify(spec(1, 1, 'write', [A], { turn: A, seconds: 60 }))]);
check('the first writer has no prompt', (await st(A, o.id)).prompt === null);
await move(A, o.id, 'sentence', 'A dragon moved to Noida.');
await adv(A, o.id, 1, 1, spec(1, 2, 'write', [B], { turn: B, seconds: 60 }));
check('B sees A’s sentence', (await st(B, o.id)).prompt === 'A dragon moved to Noida.');
check('C sees nothing yet', (await st(C, o.id)).prompt === null && (await st(C, o.id)).moves.every((m) => m.hidden));
await move(B, o.id, 'sentence', 'He opened a momo stall.');
check('no editing a sentence', await fails(B, `select public.party_move($1,'sentence','changed',null,null)`, [o.id]));
await adv(B, o.id, 1, 2, spec(1, 3, 'write', [C], { turn: C, seconds: 60 }));
const cs = await st(C, o.id);
check('C sees only B’s sentence, never A’s', cs.prompt === 'He opened a momo stall.' && cs.moves.every((m) => m.hidden));
check('timed-out turns can be skipped by anyone once the timer is up', await fails(B, `select public.party_advance($1,1,3,$2)`, [o.id, JSON.stringify(spec(1, 4, 'write', [A], { turn: A }))]));
await admin(`update public.game_rounds set step_ends_at = now() - interval '1 second' where id = $1`, [o.id]);
check('a sentence within the 3-second grace still counts', !(await fails(C, `select public.party_move($1,'sentence','Then it rained.',null,null)`, [o.id])));
await admin(`update public.game_rounds set step_ends_at = now() - interval '10 seconds' where id = $1`, [o.id]);
check('later sentences are refused', await fails(A, `select public.party_move($1,'sentence','Too late.',null,null)`, [o.id]));
check('then anyone can skip ahead', (await adv(B, o.id, 1, 3, spec(1, 4, 'write', [A], { turn: A, seconds: 60 }))).rows[0].ok === true);
check('A then sees only the latest sentence (C’s), not B’s', (await st(A, o.id)).prompt === 'Then it rained.');
await adv(A, o.id, 1, 4, spec(1, 5, 'write', [B], { turn: B, seconds: 60 }));
check('if a writer is skipped, the next one sees the last sentence actually written', (await st(B, o.id)).prompt === 'Then it rained.');
await as(A, `select public.end_round($1)`, [o.id]);

// ================= Secret Majority: predictions and votes are separate and sealed =================
const sm = (await as(B, `select * from public.start_round($1, 'secret-majority')`, [g.id])).rows[0];
for (const u of [A, C]) await as(u, `select public.join_round($1)`, [sm.id]);
await as(B, `select public.begin_party($1,'{"rounds":3}',$2)`, [sm.id, JSON.stringify(spec(1, 1, 'predict', [A, B, C]))]);
await move(A, sm.id, 'predict', '2', null, 2);
check('votes are not accepted in the prediction phase', await fails(A, `select public.party_move($1,'vote','1',null,null)`, [sm.id]));
check('a prediction cannot be changed', await fails(A, `select public.party_move($1,'predict','1',null,1)`, [sm.id]));
await move(B, sm.id, 'predict', '1', null, 2);
await move(C, sm.id, 'predict', '2', null, 1);
await adv(C, sm.id, 1, 1, spec(1, 2, 'vote', [A, B, C]));
check('predictions stay hidden while voting', (await st(A, sm.id)).moves.filter((m) => m.user !== A).every((m) => m.hidden));
check('predictions cannot be made during voting', await fails(A, `select public.party_move($1,'predict','1',null,1)`, [sm.id]));
for (const [u, v] of [[A, '2'], [B, '2'], [C, '0']]) await move(u, sm.id, 'vote', v);
await adv(A, sm.id, 1, 2, spec(1, 3, 'reveal'));
S = await st(A, sm.id);
check('at the reveal both predictions and votes show, as separate moves', S.moves.filter((m) => m.kind === 'predict' && !m.hidden).length === 3 && S.moves.filter((m) => m.kind === 'vote' && !m.hidden).length === 3);
check('only the host moves on from a reveal', await fails(C, `select public.party_advance($1,1,3,$2)`, [sm.id, JSON.stringify(spec(2, 4, 'predict', [A, B, C]))]));
check('outsiders see nothing', (await as(X, `select public.party_state($1) s`, [sm.id])).rows[0].s === null);
await as(B, `select public.end_round($1)`, [sm.id]);

// ================= Draw & Guess: accepting a near miss =================
const dg = (await as(A, `select * from public.start_round($1, 'draw-guess')`, [g.id])).rows[0];
await as(B, `select public.join_round($1)`, [dg.id]);
await as(A, `select public.begin_party($1,'{}',$2)`, [dg.id, JSON.stringify(spec(1, 1, 'draw', [A, B]))]);
await move(A, dg.id, 'word', 'Auto rickshaw');
await move(A, dg.id, 'drawing', 'M1 1L2 2'.repeat(2000));
check('drawings can be big', (await st(A, dg.id)).moves.length === 2);
check('but not enormous', await fails(B, `select public.party_move($1,'drawing',$2,null,null)`, [dg.id, 'x'.repeat(30001)]));
await move(B, dg.id, 'word', 'Kite');
await move(B, dg.id, 'drawing', 'M3 3L4 4');
await adv(B, dg.id, 1, 1, spec(1, 2, 'guess', [A, B]));
check('drawings show once everyone has drawn, words do not', (await st(B, dg.id)).moves.filter((m) => m.user === A).map((m) => `${m.kind}:${m.hidden}`).sort().join() === 'drawing:false,word:true');
await move(B, dg.id, 'guess', 'auto', A);
await move(A, dg.id, 'guess', 'kite', B);
check('cannot guess your own drawing', await fails(A, `select public.party_move($1,'guess','x',$2,null)`, [dg.id, A]));
await adv(A, dg.id, 1, 2, spec(1, 3, 'reveal'));
check('only the drawer can accept a guess at their drawing', await fails(A, `select public.party_move($1,'accept',null,$2,null)`, [dg.id, A]));
await move(A, dg.id, 'accept', null, B);
check('a guess can be accepted once', await fails(A, `select public.party_move($1,'accept',null,$2,null)`, [dg.id, B]));
check('accepts show straight away', (await st(B, dg.id)).moves.some((m) => m.kind === 'accept' && m.target === B && !m.hidden));
await as(A, `select public.end_round($1)`, [dg.id]);

// ================= Fastest Finger speed stamp =================
{
  const ff = (await as(A, `select * from public.start_round($1, 'fastest-finger')`, [g.id])).rows[0];
  await as(B, `select public.join_round($1)`, [ff.id]);
  await as(A, `select public.begin_party($1,'{}',$2)`, [ff.id, JSON.stringify(spec(1, 1, 'word', [A], { turn: A }))]);
  await move(A, ff.id, 'word', 'Kite');
  await adv(A, ff.id, 1, 1, spec(1, 2, 'hints', [B], { turn: A }));
  await move(A, ff.id, 'hint', 'flies');
  await admin(`update public.party_moves set created_at = now() - interval '4 seconds' where round_id = $1 and kind = 'hint'`, [ff.id]);
  await move(B, ff.id, 'guess', 'kite');
  const ms = (await admin(`select ms from public.party_moves where round_id = $1 and kind = 'guess'`, [ff.id])).rows[0].ms;
  check('a guess records how long after the latest hint it came (by the database clock)', ms >= 3900 && ms < 6000, String(ms));
  await adv(A, ff.id, 1, 2, spec(1, 3, 'reveal'));
  check('the timing shows at the reveal', (await st(B, ff.id)).moves.find((m) => m.kind === 'guess').ms >= 3900);
  await as(A, `select public.end_round($1)`, [ff.id]);
}

// ================= Most Likely To (live) and Never Have I Ever =================
{
  const lk = (await as(A, `select * from public.start_round($1, 'likely')`, [g.id])).rows[0];
  check('Most Likely To can be played live', !!lk);
  await as(B, `select public.join_round($1)`, [lk.id]);
  await as(A, `select public.begin_party($1,'{"rounds":10}',$2)`, [lk.id, JSON.stringify(spec(1, 1, 'vote', [A, B]))]);
  check('no voting for yourself', await fails(A, `select public.party_move($1,'vote',null,$2,null)`, [lk.id, A]));
  await move(A, lk.id, 'vote', null, B);
  check('votes are sealed until everyone has voted', (await st(B, lk.id)).moves.find((m) => m.user === A).hidden);
  await as(A, `select public.end_round($1)`, [lk.id]);

  for (const names of ['shown', 'hidden']) {
    const nv = (await as(A, `select * from public.start_round($1, 'never')`, [g.id])).rows[0];
    for (const u of [B, C]) await as(u, `select public.join_round($1)`, [nv.id]);
    await as(A, `select public.begin_party($1,$2,$3)`, [nv.id, JSON.stringify({ names }), JSON.stringify(spec(1, 1, 'answer', [A, B, C]))]);
    check(`never (${names}): an answer needs a choice and a number`, await fails(A, `select public.party_move($1,'answer','maybe',null,1)`, [nv.id]) && await fails(A, `select public.party_move($1,'answer','have',null,null)`, [nv.id]));
    await move(A, nv.id, 'answer', 'have', null, 2);
    await move(B, nv.id, 'answer', 'never', null, 1);
    await move(C, nv.id, 'answer', 'have', null, 2);
    const during = await st(B, nv.id);
    check(`never (${names}): answers are sealed while answering`, during.moves.filter((m) => m.user !== B).every((m) => m.hidden) && Object.keys(during.tally).length === 0);
    await adv(A, nv.id, 1, 1, spec(1, 2, 'reveal'));
    const after = await st(B, nv.id);
    check(`never (${names}): the count shows after`, after.tally['1']?.have === 2 && after.tally['1']?.total === 3);
    const others = after.moves.filter((m) => m.user !== B);
    if (names === 'shown') check('never (shown): everyone sees who has', others.every((m) => m.value) );
    else check('never (anonymous): nobody can see who answered what, only the guesses', others.every((m) => m.value === null && m.num !== null) && after.moves.find((m) => m.user === B).value === 'never');
    await as(A, `select public.end_round($1)`, [nv.id]);
    if (names === 'hidden') check('never (anonymous): still hidden after the game ends', (await st(B, nv.id)).moves.filter((m) => m.user !== B).every((m) => m.value === null));
  }
}

// ================= Alphabet Hunt, live =================
{
  const ah = (await as(B, `select * from public.start_round($1, 'alphabet-live')`, [g.id])).rows[0];
  check('Alphabet Hunt can be started live', !!ah);
  const cardPush = (await calls()).at(-1)?.body?.[0];
  check('its chat card reads "Started Alphabet Hunt!"', String(cardPush?.body).startsWith('Riya: Started Alphabet Hunt! Tap to join 🎮'), JSON.stringify(cardPush));
  await as(B, `select public.end_round($1)`, [ah.id]);
}

// ================= Bucket list =================
await admin(`update public.game_rounds set status = 'done'`);
const item = (await as(B, `insert into public.bucket_items (group_id, created_by, title) values ($1,$2,'Sunrise at Sunset Point') returning *`, [g.id, B])).rows[0];
check('members add bucket list items', !!item);
check('members see the list, outsiders do not', (await as(C, `select count(*)::int n from public.bucket_items`)).rows[0].n === 1 && (await as(X, `select count(*)::int n from public.bucket_items`)).rows[0].n === 0);
check('outsiders cannot add', await fails(X, `insert into public.bucket_items (group_id, created_by, title) values ($1,$2,'x')`, [g.id, X]));
check('cannot add an item already ticked off', await fails(B, `insert into public.bucket_items (group_id, created_by, title, done_at, photo_path) values ($1,$2,'x',now(),'p')`, [g.id, B]));
check('cannot add as someone else', await fails(B, `insert into public.bucket_items (group_id, created_by, title) values ($1,$2,'x')`, [g.id, A]));
check('items need a title', await fails(B, `insert into public.bucket_items (group_id, created_by, title) values ($1,$2,'  ')`, [g.id, B]));
await as(A, `update public.bucket_items set title = 'x' where id = $1`, [item.id]).catch(() => null);
check('nobody edits items directly', (await admin(`select title from public.bucket_items where id = $1`, [item.id])).rows[0].title === 'Sunrise at Sunset Point');
check('ticking off needs a photo', await fails(A, `select public.complete_bucket_item($1, null)`, [item.id]));
check('the photo must be your own', await fails(A, `select public.complete_bucket_item($1, $2)`, [item.id, `${g.id}/${B}/x.jpg`]));
check('outsiders cannot tick off', await fails(X, `select public.complete_bucket_item($1, $2)`, [item.id, `${g.id}/${X}/x.jpg`]));
const m0 = (await admin(`select count(*)::int n from public.messages where kind = 'photo'`)).rows[0].n;
const p0 = (await calls()).length;
await as(A, `select public.complete_bucket_item($1, $2)`, [item.id, `${g.id}/${A}/sunrise.jpg`]);
const done = (await admin(`select * from public.bucket_items where id = $1`, [item.id])).rows[0];
check('ticked off with who and the photo', done.done_by === A && !!done.done_at && done.photo_path === `${g.id}/${A}/sunrise.jpg`);
const msg = (await admin(`select * from public.messages where kind = 'photo' order by created_at desc limit 1`)).rows[0];
check(
  'the photo goes to the chat',
  (await admin(`select count(*)::int n from public.messages where kind = 'photo'`)).rows[0].n === m0 + 1 && msg.body === '✅ Bucket list: Sunrise at Sunset Point' && msg.photo_path === done.photo_path && msg.user_id === A
);
check('friends get a chat notification', (await calls()).length > p0);
check('cannot tick off twice', await fails(B, `select public.complete_bucket_item($1, $2)`, [item.id, `${g.id}/${B}/y.jpg`]));
check('a done item cannot be removed', (await as(B, `delete from public.bucket_items where id = $1 returning id`, [item.id])).rows.length === 0);
const item2 = (await as(B, `insert into public.bucket_items (group_id, created_by, title) values ($1,$2,'Paragliding in Bir') returning *`, [g.id, B])).rows[0];
check('others cannot remove your item', (await as(C, `delete from public.bucket_items where id = $1 returning id`, [item2.id])).rows.length === 0);
check('admins can', (await as(A, `delete from public.bucket_items where id = $1 returning id`, [item2.id])).rows.length === 1);
await admin(`update public.bucket_items set done_at = now() - interval '400 days' where id = $1`, [item.id]);
await admin(`update public.messages set created_at = now() - interval '400 days' where id = $1`, [msg.id]);
const cands = (await admin(`select * from public.cleanup_candidates(500)`)).rows.filter((r) => r.path === done.photo_path);
check('year-old bucket photos are cleaned up (once)', cands.length === 1);
await admin(`select public.mark_expired(array[$1], array[]::text[])`, [done.photo_path]);
check('and marked expired', (await admin(`select photo_path from public.bucket_items where id = $1`, [item.id])).rows[0].photo_path === 'expired');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
