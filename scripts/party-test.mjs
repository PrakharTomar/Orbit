// Plays every party game through the local referee (src/party/local.ts, which follows the database's rules)
// and checks the flow, what each player can see, and the scoring. Usage: node scripts/party-test.mjs
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src', 'party');
const out = mkdtempSync(join(tmpdir(), 'orbit-party-'));
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(src).filter((f) => f.endsWith('.ts'))) {
  const js = ts.transpileModule(readFileSync(f, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const dest = join(out, relative(src, f)).replace(/\.ts$/, '.js');
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, js);
}
const P = require(join(out, 'index.js'));
const { LocalSession } = require(join(out, 'local.js'));
const E = require(join(out, 'engine.js'));
const G = require(join(out, 'games', 'guessing.js'));
const Gr = require(join(out, 'games', 'group.js'));
const T = require(join(out, 'text.js'));
const Gs = G;
const C = require(join(out, 'content.js'));
const Bots = require(join(out, 'bots.js'));

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) passed++;
  else {
    failed++;
    console.log('  FAIL', name, extra);
  }
}
const throws = (f) => {
  try {
    f();
    return false;
  } catch {
    return true;
  }
};

const [A, B, Cc, D] = ['a', 'b', 'c', 'd'];
const names = { a: 'Aman', b: 'Riya', c: 'Kabir', d: 'Dev' };
const nameOf = (u) => names[u];

function session(gameId, players = [A, B, Cc], settings) {
  const def = P.partyDef(gameId);
  const s = new LocalSession(gameId, 'CODE1234', A, players);
  const base = {};
  for (const x of def.settings) base[x.key] = x.default;
  const ctx = (viewer = A) => {
    const st = s.state(viewer);
    return { gameId, code: s.code, host: A, players: s.players, me: viewer, round: st.round, moves: st.moves, words: st.words, prompt: st.prompt, tally: st.tally };
  };
  s.round = { ...s.round, settings: { ...base, ...settings } }; // the lobby's chosen settings
  s.begin(A, { ...base, ...settings }, def.first(ctx()));
  /** Moves on if the step is complete (as every phone does). */
  const tick = (viewer = A) => {
    const c = ctx(viewer);
    if (!def.complete(c)) return false;
    const n = def.next(c);
    return n ? s.advance(viewer, c.round.match, c.round.step, n) : false;
  };
  /** The host (or anyone after the timer) moves on regardless. */
  const force = (viewer = A) => {
    const c = ctx(viewer);
    const n = c.round.kind === 'reveal' ? def.nextMatch(c) : def.next(c);
    return n ? s.advance(viewer, c.round.match, c.round.step, n) : false;
  };
  const scores = (m) => def.scores(ctx(), m);
  return { def, s, ctx, tick, force, scores };
}

// ---------------- text helpers ----------------
check('sameWord ignores case, plurals and spaces', T.sameWord('Samosas', 'samosa') && T.sameWord('Ice Cream', 'icecream') && T.sameWord('Dishes', 'dish'));
check('sameWord forgives one typo in long words', T.sameWord('elephnat', 'elephant') === false && T.sameWord('elephent', 'elephant'));
check('sameWord keeps short words strict', !T.sameWord('cat', 'car') && !T.sameWord('dog', 'cat'));
check('sameTitle ignores small words', T.sameTitle('lion king', 'The Lion King') && T.sameTitle('zindagi na milegi dobara', 'Zindagi Na Milegi Dobara'));
check('sameTitle is not fooled by one shared word', !T.sameTitle('lion', 'The Lion King') && !T.sameTitle('kal', 'Kal Ho Naa Ho'));
check('givesAway catches the word in a clue', T.givesAway('it goes underground metro style', 'Metro') && T.givesAway('metros everywhere', 'Metro') && !T.givesAway('underground', 'Metro'));
check('oneSentence', T.oneSentence('A dragon moved to Noida.') && T.oneSentence('Mr. Sharma laughed!') && !T.oneSentence('One. Two.') && !T.oneSentence('a\nb'));
check('emojiOnly', T.emojiOnly('🦁👑') && !T.emojiOnly('🦁 king') && !T.emojiOnly(' '));
check('content repeats nothing within a session', new Set([1, 2, 3, 4, 5].map((m) => C.bluffFact('X', m).q)).size === 5 && new Set([1, 2, 3, 4, 5, 6, 7, 8].map((m) => C.wyrQuestion('X', m)[0])).size === 8);
check('the lobby (match 0) never gets empty content', !!C.bluffFact('X', 0)?.q && !!C.wyrQuestion('X', 0) && !!C.majorityQuestion('X', 0, 'Mixed')?.q && !!C.likelyPrompt('X', 0) && !!C.neverStatement('X', 0, 'Mixed'));
check('every phone gets the same content', C.mindMeldPrompt('X', 2, 'Food') === C.mindMeldPrompt('X', 2, 'Food') && C.drawChoices('X', 1, 'a').length === 3);

// ---------------- Spy Among Us ----------------
{
  const g = session('spy', [A, B, Cc, D], { timer: 60 });
  check('spy starts at setup', g.ctx().round.kind === 'setup' && g.def.next(g.ctx()) === null);
  const rolls = [0, 0.9, 0.99]; // pair 0 (Metro/Train), no swap, spy = last player (D)
  g.s.spySetup(A, null, null, null, () => rolls.shift() ?? 0);
  check('dealing starts clue round 1 for everyone', g.ctx().round.kind === 'clue1' && g.ctx().round.users.length === 4);
  const w = g.s.state(D).words;
  check('the spy sees only their own word, not that they are the spy', w.length === 1 && w[0].word === 'Train' && w[0].role === null);
  for (const u of [A, B, Cc, D]) g.s.move(u, 'clue', `clue from ${u}`);
  check('round 1 complete moves on to round 2', g.tick() && g.ctx().round.kind === 'clue2');
  g.s.move(B, 'vote', null, D); // catches the spy after round 1
  g.s.move(A, 'clue', 'x');
  g.s.move(Cc, 'clue', 'y');
  check('a vote is hidden from others', g.ctx(Cc).moves.find((m) => m.kind === 'vote').hidden);
  g.s.move(D, 'clue', 'z');
  g.tick();
  check('voters sit out round 3', g.ctx().round.kind === 'clue3' && g.ctx().round.users.join() === [A, Cc, D].join());
  g.s.move(Cc, 'vote', null, D); // after round 2
  g.s.move(D, 'vote', null, B); // the spy (not knowing) votes too
  g.s.move(A, 'clue', 'w');
  g.tick();
  check('after round 3 only the non-voters must vote', g.ctx().round.kind === 'vote' && g.ctx().round.users.join() === A);
  g.s.move(A, 'vote', null, Cc); // wrong
  g.tick();
  check('then the reveal', g.ctx().round.kind === 'reveal');
  const sc = g.scores(1);
  check('spy scoring: 3 after round 1, 2 after round 2, wrong 0, spy +1 per player who missed them', sc[B] === 3 && sc[Cc] === 2 && sc[A] === 0 && sc[D] === 1, JSON.stringify(sc));
  // Everyone votes in round 2 -> straight to the reveal.
  g.force();
  g.s.spySetup(B, 'Chai', 'Coffee', [Cc]); // Riya moderates
  check('the moderator sits out', g.ctx().round.users.join() === [A, Cc, D].join());
  check('the moderator sees who has what', g.s.state(B).words.filter((x) => x.match === 2).length === 4);
  check('moderators cannot clue', throws(() => g.s.move(B, 'clue', 'hot')));
  for (const u of [A, Cc, D]) g.s.move(u, 'clue', 'hot drink');
  g.tick();
  g.s.move(A, 'vote', null, Cc);
  g.s.move(D, 'vote', null, Cc);
  g.s.move(Cc, 'vote', null, A);
  g.tick();
  check('everyone voted in round 2: straight to the reveal', g.ctx().round.kind === 'reveal');
  const s2 = g.scores(2);
  check('moderated game scores (the moderator gets nothing)', s2[A] === 3 && s2[D] === 3 && s2[Cc] === 0 && !(B in s2), JSON.stringify(s2));
  const board = E.leaderboard(g.def, g.ctx());
  check('the leaderboard adds up games', board[0].user === D && board[0].points === 4 && board.find((r) => r.user === A).points === 3, JSON.stringify(board));
  check('standings line', /🏆 Spy Among Us \(2 rounds\): 🥇/.test(g.def.summary(g.ctx(), nameOf)));
}

// ---------------- Bluff ----------------
{
  const g = session('bluff', [A, B, Cc], { rounds: 3 });
  const fact = C.bluffFact('CODE1234', 1);
  g.s.move(A, 'fake', 'Pinkness');
  g.s.move(B, 'fake', 'Feather party');
  g.s.move(Cc, 'fake', 'feather party!'); // the same fake as Riya's
  check('fakes are sealed while writing', g.ctx(B).moves.filter((m) => m.user !== B).every((m) => m.hidden));
  g.tick();
  const opts = G.bluffOptions(g.ctx(), 1);
  check('identical fakes merge, truth is included', opts.length === 3 && opts.some((o) => o.key === 'truth' && o.text === fact.a) && opts.find((o) => o.authors.length === 2));
  const featherKey = opts.find((o) => o.authors.length === 2).key;
  g.s.move(A, 'pick', featherKey); // fooled by Riya and Kabir
  g.s.move(B, 'pick', 'truth');
  g.s.move(Cc, 'pick', opts.find((o) => o.authors.includes(A)).key); // fooled by Aman
  g.tick();
  const sc = g.scores(1);
  check('bluff: truth 2, each fooled friend 1 per author', sc[A] === 1 && sc[B] === 3 && sc[Cc] === 1, JSON.stringify(sc));
  check('next question until the chosen count', g.force() && g.ctx().round.match === 2);
  while (!(g.ctx().round.match === 3 && g.ctx().round.kind === 'reveal')) g.force();
  check('then the host ends it', g.ctx().round.match === 3 && g.ctx().round.kind === 'reveal' && g.def.nextMatch(g.ctx()) === null);
}

// ---------------- Draw & Guess / Emoji Charades ----------------
{
  const g = session('draw-guess', [A, B, Cc]);
  g.s.move(A, 'word', 'Kite');
  g.s.move(A, 'drawing', 'M1 1L2 2');
  g.s.move(B, 'word', 'Auto rickshaw');
  check('not complete until everyone has drawn (a chosen word is not enough)', !g.def.complete(g.ctx()));
  g.s.move(B, 'drawing', 'M1 1L2 2');
  g.s.move(Cc, 'word', 'Mango');
  // Kabir runs out of time: the host moves on.
  g.force();
  check('guessing: drawings show, words do not', g.ctx(Cc).moves.filter((m) => m.user === A).map((m) => `${m.kind}:${m.hidden}`).sort().join() === 'drawing:false,word:true');
  check('everyone with something to guess guesses', g.ctx().round.users.join() === [A, B, Cc].join());
  g.s.move(A, 'guess', 'tuk tuk', B);
  g.s.move(B, 'guess', 'kite', A);
  g.s.move(Cc, 'guess', 'kites', A);
  check('not complete until Kabir guesses both', !g.def.complete(g.ctx()));
  g.s.move(Cc, 'guess', 'auto', B);
  g.tick();
  g.s.move(B, 'accept', null, A); // "tuk tuk" is close enough
  const sc = g.scores(1);
  check('draw scoring: right guess 2, artist 1 per right guess, accepted near-miss counts', sc[A] === 2 + 2 && sc[B] === 2 + 1 && sc[Cc] === 2, JSON.stringify(sc));
  check('"auto" alone is not "auto rickshaw"', !G.guessRight(g.ctx(), G.DRAW, g.ctx().moves.find((m) => m.user === Cc && m.target === B)));
}
{
  const g = session('emoji-charades', [A, B]);
  g.s.move(A, 'title', 'Dilwale Dulhania Le Jayenge', null, 0);
  g.s.move(A, 'emojis', '❤️🚂🌻');
  g.s.move(B, 'title', 'Lion King', null, 0);
  g.s.move(B, 'emojis', '🦁👑');
  g.tick();
  g.s.move(A, 'guess', 'the lion king', B);
  check('your guess is hidden from the maker until everyone has guessed', g.ctx(B).moves.find((m) => m.kind === 'guess').hidden);
  g.s.move(B, 'guess', 'DDLJ', A);
  g.tick();
  check('all revealed once everyone has guessed', g.ctx().round.kind === 'reveal' && !g.ctx(B).moves.some((m) => m.hidden));
  let sc = g.scores(1);
  check('before accepting, DDLJ does not count', sc[A] === 2 && sc[B] === 1, JSON.stringify(sc));
  g.s.move(A, 'accept', null, B);
  sc = g.scores(1);
  check('after the maker accepts it, it does', sc[A] === 3 && sc[B] === 3, JSON.stringify(sc));
}

// ---------------- Would You Rather ----------------
{
  const g = session('would-you-rather', [A, B, Cc], { rounds: 5 });
  for (let m = 1; m <= 5; m++) {
    g.s.move(A, 'pick', 'a');
    g.s.move(B, 'pick', m < 5 ? 'a' : 'b');
    g.s.move(Cc, 'pick', 'b');
    g.tick();
    check(`question ${m}: reveal runs a short timer`, g.ctx().round.kind === 'reveal' && !!g.ctx().round.endsAt);
    if (m < 5) g.force();
  }
  check('after the last question there is no next', g.def.nextMatch(g.ctx()) === null);
  const sum = g.def.summary(g.ctx(), nameOf);
  check('summary names who thinks alike', /Aman & Riya think most alike \(4\/5 the same\)/.test(sum), sum);
}

// ---------------- Word Chain ----------------
{
  const g = session('word-chain', [A, B, Cc, D]);
  check('A starts', g.ctx().round.kind === 'start' && g.ctx().round.turn === A);
  g.s.move(A, 'word', 'Cat');
  g.tick();
  g.s.move(A, 'clue', 'meows', B);
  g.tick();
  check('B sees the clue for them, C does not', g.ctx(B).moves.find((m) => m.kind === 'clue').value === 'meows' && g.ctx(Cc).moves.find((m) => m.kind === 'clue').hidden);
  g.s.move(B, 'more');
  g.tick();
  check('asking for more goes back to A', g.ctx().round.kind === 'clue' && g.ctx().round.turn === A && g.ctx().round.data.clues === 1);
  g.s.move(A, 'clue', 'whiskers', B);
  g.tick();
  g.s.move(B, 'lock', 'cats');
  g.tick();
  check('then B clues C', g.ctx().round.kind === 'clue' && g.ctx().round.data.giver === B && g.ctx().round.data.receiver === Cc);
  g.s.move(B, 'clue', 'barks', Cc); // B thinks of cats, but this clue is a bad one
  g.tick();
  g.s.move(Cc, 'more');
  g.tick();
  g.s.move(B, 'clue', 'pet', Cc);
  g.tick();
  g.s.move(Cc, 'more');
  g.tick();
  g.s.move(B, 'clue', 'furry', Cc);
  g.tick();
  check('after the 3rd clue, C must lock', g.ctx().round.data.final === true && g.ctx().round.data.clues === 3);
  check('the database refuses a 4th clue', throws(() => g.s.move(B, 'clue', 'one more', Cc)));
  g.s.move(Cc, 'lock', 'Dog');
  g.tick();
  g.s.move(Cc, 'clue', 'woof', D);
  g.tick();
  g.s.move(D, 'lock', 'dog');
  g.tick();
  check('after the last lock, the chain is revealed', g.ctx().round.kind === 'reveal' && !g.ctx(D).moves.some((m) => m.hidden));
  const sc = g.scores(1);
  check('chain scoring: right after 2 clues 2, wrong 0, right after 1 clue 3', sc[B] === 2 && sc[Cc] === 0 && sc[D] === 3 && sc[A] === 0, JSON.stringify(sc));
  // Next chain starts with B; C goes quiet when guessing and is skipped.
  g.force();
  check('the next chain starts with the next player', g.ctx().round.turn === B);
  g.s.move(B, 'word', 'Mango');
  g.tick();
  g.s.move(B, 'clue', 'yellow fruit', Cc);
  g.tick();
  g.force(); // the host skips Kabir
  check('a skipped receiver drops out; the same giver clues the next person', g.ctx().round.kind === 'clue' && g.ctx().round.data.giver === B && g.ctx().round.data.receiver === D);
}

// ---------------- Fastest Finger ----------------
{
  const g = session('fastest-finger', [A, B, Cc, D]);
  g.s.move(A, 'word', 'Elephant');
  g.tick();
  check('guessers wait for hints', g.ctx().round.kind === 'hints' && g.ctx().round.users.join() === [B, Cc, D].join());
  let now = Date.now();
  g.s.now = () => now;
  g.s.move(A, 'hint', 'big');
  now += 3000;
  g.s.move(B, 'guess', 'elephants', null, 99); // the claimed number is ignored; 3 s after the hint
  now += 20000;
  g.s.move(A, 'hint', 'grey');
  now += 20000;
  g.s.move(A, 'hint', 'trunk');
  now += 1000;
  g.s.move(Cc, 'guess', 'mammoth');
  now += 11000;
  g.s.move(D, 'guess', 'elephant'); // 12 s after hint 3
  g.tick();
  const sc = g.scores(1);
  check('fastest finger: 1 hint & quick = 5+2, 3 hints & 12 s = 3+1, wrong -1', sc[B] === 7 && sc[D] === 4 && sc[Cc] === -1 && sc[A] === 0, JSON.stringify(sc));
  check('speed bonus bands', Gs.ffSpeedBonus(5000) === 2 && Gs.ffSpeedBonus(5001) === 1 && Gs.ffSpeedBonus(15000) === 1 && Gs.ffSpeedBonus(16000) === 0 && Gs.ffSpeedBonus(null) === 0);
  g.force();
  check('the hint giver rotates', g.ctx().round.turn === B);
}

// ---------------- Mind Meld ----------------
{
  const g = session('mind-meld', [A, B, Cc, D], { rounds: 3 });
  check('category prompt', !!Gr.meldPrompt(g.ctx(), 1));
  g.s.move(A, 'word', 'Samosa');
  g.s.move(B, 'word', 'samosas');
  g.s.move(Cc, 'word', 'momos');
  check('answers are sealed until all are in', g.ctx(A).moves.filter((m) => m.user !== A).every((m) => m.hidden));
  g.force(); // Dev ran out of time
  check('reveal when time is up', g.ctx().round.kind === 'reveal');
  const sc = g.scores(1);
  check('mind meld: matching 2 each, no match 0, no answer left out', sc[A] === 2 && sc[B] === 2 && sc[Cc] === 0 && !(D in sc), JSON.stringify(sc));
  g.force();
  for (const u of [A, B, Cc, D]) g.s.move(u, 'word', 'Chai');
  g.tick();
  const s2 = g.scores(2);
  check('everyone the same: 2 + 3 bonus each', [A, B, Cc, D].every((u) => s2[u] === 5), JSON.stringify(s2));
  const c2 = session('mind-meld', [A, B], { source: 'custom' });
  check('custom prompts: the host writes first', c2.ctx().round.kind === 'prompt' && c2.ctx().round.users.join() === A);
  c2.s.move(A, 'prompt', 'Something in Kabir’s bag');
  c2.tick();
  check('then everyone answers it', c2.ctx().round.kind === 'answer' && Gr.meldPrompt(c2.ctx(), 1) === 'Something in Kabir’s bag');
}

// ---------------- Secret Majority ----------------
{
  const g = session('secret-majority', [A, B, Cc, D], { rounds: 3 });
  g.s.move(A, 'predict', '0', null, 2);
  g.s.move(B, 'predict', '1', null, 1);
  g.s.move(Cc, 'predict', '2', null, 2);
  g.force(); // Dev doesn't predict in time
  check('voting comes after predictions lock', g.ctx().round.kind === 'vote' && throws(() => g.s.move(D, 'predict', '1', null, 2)));
  check('predictions stay hidden during voting', g.ctx(B).moves.filter((m) => m.kind === 'predict' && m.user !== B).every((m) => m.hidden));
  for (const [u, v] of [[A, '0'], [B, '1'], [Cc, '0'], [D, '1']]) g.s.move(u, 'vote', v);
  g.tick();
  const r = Gr.majorityResult(g.ctx(), 1);
  check('ties: both top answers win', r.winners.join() === '0,1' && r.top === 2);
  const sc = g.scores(1);
  check('majority: predicted a winner 2, exact count +1, wrong 0, no prediction left out', sc[A] === 3 && sc[B] === 2 && sc[Cc] === 0 && !(D in sc), JSON.stringify(sc));
  g.force();
  for (const u of [A, B]) g.s.move(u, 'predict', '0', null, 0);
  g.force();
  g.force(); // nobody votes
  check('no votes: nobody wins', Gr.majorityResult(g.ctx(), 2).winners.length === 0 && Object.values(g.scores(2)).every((n) => n === 0));
}

// ---------------- One Sentence Story ----------------
{
  let now = Date.now();
  const g = session('story', [A, B, Cc], { turns: 4, timer: 60 });
  g.s.now = () => now;
  check('turn 1: Aman, no prompt', g.ctx().round.turn === A && g.s.state(A).prompt === null);
  g.s.move(A, 'sentence', 'A dragon moved to Noida.');
  g.tick();
  check('turn 2: Riya sees only the previous sentence', g.s.state(B).prompt === 'A dragon moved to Noida.' && g.s.state(Cc).prompt === null);
  g.s.move(B, 'sentence', 'He opened a momo stall.');
  g.tick();
  check('turn 3: Kabir sees only Riya’s, never Aman’s', g.s.state(Cc).prompt === 'He opened a momo stall.' && g.ctx(Cc).moves.every((m) => m.hidden));
  now += 70_000; // Kabir runs out of time
  check('late sentences are refused', throws(() => g.s.move(Cc, 'sentence', 'Too late.')));
  check('anyone can move on after the timer', g.s.advance(B, 1, 3, g.def.next(g.ctx(B))));
  check('turn 4: Aman again, seeing the last sentence written', g.ctx().round.turn === A && g.s.state(A).prompt === 'He opened a momo stall.');
  g.s.move(A, 'sentence', 'Business was hot.');
  g.tick();
  check('after the chosen number of turns, the story is revealed', g.ctx().round.kind === 'reveal');
  const story = Gr.storySentences(g.ctx(), 1).map((s) => s.value);
  check('in order, without the skipped turn', story.join(' ') === 'A dragon moved to Noida. He opened a momo stall. Business was hot.');
  check('the story goes to the chat', g.def.summary(g.ctx(), nameOf).startsWith('📖 Our story: A dragon'));
  g.force();
  check('the next story starts with the next writer', g.ctx().round.turn === B && g.ctx().round.match === 2);
}

// ---------------- Most Likely To (live) ----------------
{
  const g = session('likely', [A, B, Cc, D], { rounds: 10 });
  g.s.move(A, 'vote', null, B);
  g.s.move(B, 'vote', null, Cc);
  g.s.move(Cc, 'vote', null, B);
  check('votes are sealed until everyone has voted', g.ctx(B).moves.filter((m) => m.user !== B).every((m) => m.hidden));
  g.s.move(D, 'vote', null, Cc);
  g.tick();
  check('reveal with a short timer, then the next prompt', g.ctx().round.kind === 'reveal' && !!g.ctx().round.endsAt);
  const r = Gr.likelyResult(g.ctx(), 1);
  check('a tie shares the title', r.winners.sort().join() === [B, Cc].sort().join());
  const sc = g.scores(1);
  check('titles: 1 each for tied winners', sc[B] === 1 && sc[Cc] === 1 && !sc[A], JSON.stringify(sc));
  check('a prompt a round, no repeats', new Set(Array.from({ length: 20 }, (_, i) => C.likelyPrompt('X', i + 1))).size === 20);
  check('questions setting decides the length', (() => { const c = g.ctx(); return g.def.nextMatch({ ...c, round: { ...c.round, match: 10 } }) === null && !!g.def.nextMatch(c); })());
}

// ---------------- Never Have I Ever ----------------
for (const names of ['shown', 'hidden']) {
  const g = session('never', [A, B, Cc, D], { names });
  g.s.move(A, 'answer', 'have', null, 2);
  g.s.move(B, 'answer', 'never', null, 1);
  g.s.move(Cc, 'answer', 'have', null, 3);
  check(`never (${names}): a choice and a number are needed`, throws(() => g.s.move(D, 'answer', 'maybe', null, 1)));
  g.s.move(D, 'answer', 'never', null, 0);
  g.tick();
  const c = g.ctx(B);
  check(`never (${names}): the count`, Gr.neverCount(c, 1).have === 2 && Gr.neverCount(c, 1).total === 4);
  const sc = g.scores(1);
  check(`never (${names}): exact 2, off by one 1, further 0`, sc[A] === 2 && sc[B] === 1 && sc[Cc] === 1 && sc[D] === 0, JSON.stringify(sc));
  const visible = c.moves.filter((m) => m.user !== B && m.value !== null).length;
  check(`never (${names}): ${names === 'shown' ? 'names show' : 'nobody sees who'}`, names === 'shown' ? visible === 3 : visible === 0);
}
check('never: 20 statements without repeats in each category', C.NEVER_CATEGORIES.every((cat) => new Set(Array.from({ length: 20 }, (_, i) => C.neverStatement('X', i + 1, cat))).size === 20));

// ---------------- Every game plays through to the end with pretend friends ----------------
for (const def of P.PARTY_DEFS) {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const players = [A, B, Cc, D];
  const s = new LocalSession(def.id, 'BOTS0001', A, players);
  const ctx = () => Bots.botCtx(s, A);
  const settings = {};
  for (const x of def.settings) settings[x.key] = x.default;
  s.round = { ...s.round, settings };
  s.begin(A, settings, def.first(ctx()));
  let reveals = 0;
  for (let i = 0; i < 2000 && reveals < 2; i++) {
    const c = ctx();
    if (c.round.kind === 'setup') s.spySetup(A, null, null, null, rand);
    else if (c.round.kind === 'reveal') {
      reveals++;
      const n = def.nextMatch(c);
      if (n) s.advance(A, c.round.match, c.round.step, n);
    } else if (def.complete(c)) s.advance(A, c.round.match, c.round.step, def.next(c));
    else {
      let acted = false;
      for (const p of players) {
        const act = Bots.botMove(s, p, rand);
        if (act) {
          try {
            act();
            acted = true;
          } catch {}
        }
      }
      if (!acted && def.id === 'fastest-finger' && c.round.kind === 'hints' && i % 50 === 49) s.advance(A, c.round.match, c.round.step, def.next(c));
    }
  }
  check(`${def.name} plays through two rounds with pretend friends`, reveals >= 2, JSON.stringify(ctx().round));
  if (def.scores) check(`${def.name} scores add up`, E.leaderboard(def, ctx()).length === 4);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
