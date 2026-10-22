// Pretend friends for the demo app: they make plausible moves in every party game, so a session can be
// played (and tested) without real people. They play through the same local referee as everyone else.
import { CHARADE_IDEAS, DRAW_WORDS, drawChoices, FF_WORDS } from './content';
import { matchMoves } from './engine';
import { bluffOptions } from './games/guessing';
import { majorityFor } from './games/group';
import { LocalSession } from './local';
import { PartyCtx } from './types';

const pick = <T>(list: T[], rand: () => number): T => list[Math.floor(rand() * list.length)];

const CLUES = ['you see it every day', 'people love it', 'it can get crowded', 'I use it a lot', 'very Delhi', 'quick', 'it has a smell', 'cheap', 'always there'];
const FAKES = ['a sneeze', 'marshmallows', 'seven', 'purple', 'cheese', 'a tiny hat', 'Tuesday', 'their ears', 'Bhopal'];
const STORY = [
  'Suddenly, the auto driver started singing opera.',
  'Nobody noticed that the cat was wearing sunglasses.',
  'Then the metro stopped and everyone clapped.',
  'Her mother called, as mothers always do at the worst time.',
  'It turned out the samosa was the real villain.',
  'By evening, the whole colony knew the secret.',
  'He swore he would never eat momos again.',
];
const MELD = ['Samosa', 'Chai', 'Momos', 'Pizza', 'Metro', 'Red', 'Phone'];
const SCRIBBLE = (rand: () => number) => {
  const pts = Array.from({ length: 12 }, () => `${Math.round(30 + rand() * 240)},${Math.round(30 + rand() * 240)}`);
  return `#1A1446|6|${pts.join(' ')}`;
};

/** The context a bot sees. */
export function botCtx(s: LocalSession, bot: string): PartyCtx {
  const st = s.state(bot);
  return { gameId: s.gameId, code: s.code, host: s.host, players: s.players, me: bot, round: st.round, moves: st.moves, words: st.words, prompt: st.prompt, tally: st.tally };
}

/** The move a bot makes now (or null if it has nothing to do). Run it to make the move. */
export function botMove(s: LocalSession, bot: string, rand: () => number = Math.random): (() => void) | null {
  const c = botCtx(s, bot);
  const r = c.round;
  if (r.status !== 'playing' || !r.kind) return null;
  const mine = (kind?: string) => c.moves.some((m) => m.match === r.match && m.step === r.step && m.user === bot && (!kind || m.kind === kind));
  const waiting = r.users.includes(bot);
  const g = s.gameId;

  if (g === 'fastest-finger' && r.kind === 'hints' && r.turn === bot) {
    const hints = matchMoves(c, r.match, 'hint').length;
    return hints < 5 ? () => s.move(bot, 'hint', pick(CLUES, rand)) : null;
  }
  if (waiting && r.kind === 'guess' && (g === 'draw-guess' || g === 'emoji-charades')) {
    const show = g === 'draw-guess' ? 'drawing' : 'emojis';
    const answerKind = g === 'draw-guess' ? 'word' : 'title';
    const todo = matchMoves(c, r.match, show).map((m) => m.user).filter((u) => u !== bot && !c.moves.some((m) => m.match === r.match && m.kind === 'guess' && m.user === bot && m.target === u));
    if (!todo.length) return null;
    const target = todo[0];
    const real = s.rows.find((m) => m.match === r.match && m.kind === answerKind && m.user === target)?.value ?? '';
    return () => s.move(bot, 'guess', rand() < 0.5 ? real : pick(DRAW_WORDS, rand), target);
  }
  if (!waiting || mine()) {
    // Makers in Draw & Guess / Emoji Charades make two moves (word + drawing): finish the second.
    if (waiting && g === 'draw-guess' && r.kind === 'draw' && !mine('drawing')) return () => s.move(bot, 'drawing', SCRIBBLE(rand));
    if (waiting && g === 'emoji-charades' && r.kind === 'make' && !mine('emojis')) {
      const kind = s.rows.find((m) => m.match === r.match && m.kind === 'title' && m.user === bot)?.num ?? 0;
      return () => s.move(bot, 'emojis', kind ? '🎵💃🔥' : '🎬🦁👑', null, kind);
    }
    return null;
  }

  switch (`${g}/${r.kind}`) {
    case 'spy/clue1':
      return () => s.move(bot, 'clue', pick(CLUES, rand));
    case 'spy/clue2':
    case 'spy/clue3':
    case 'spy/vote': {
      const active = r.users.length ? s.wordRows.filter((w) => w.match === r.match && w.role !== 'moderator').map((w) => w.user) : [];
      const suspects = active.filter((u) => u !== bot);
      if (r.kind === 'vote' || rand() < 0.4) return () => s.move(bot, 'vote', null, pick(suspects, rand));
      return () => s.move(bot, 'clue', pick(CLUES, rand));
    }
    case 'bluff/write':
      return () => s.move(bot, 'fake', pick(FAKES, rand));
    case 'bluff/pick': {
      const opts = bluffOptions(c, r.match).filter((o) => !o.authors.includes(bot));
      return () => s.move(bot, 'pick', pick(opts, rand).key);
    }
    case 'draw-guess/draw':
      return () => s.move(bot, 'word', pick(drawChoices(c.code, r.match, bot), rand));
    case 'emoji-charades/make': {
      const idea = pick(CHARADE_IDEAS, rand);
      return () => s.move(bot, 'title', idea.title, null, idea.kind === 'song' ? 1 : 0);
    }
    case 'would-you-rather/answer':
      return () => s.move(bot, 'pick', rand() < 0.5 ? 'a' : 'b');
    case 'word-chain/start':
      return () => s.move(bot, 'word', pick(['Cat', 'Mango', 'Train', 'Rain', 'Phone', 'Chai'], rand));
    case 'word-chain/clue':
      return () => s.move(bot, 'clue', pick(CLUES, rand), String(r.data.receiver));
    case 'word-chain/guess': {
      if (!r.data.final && Number(r.data.clues) < 3 && rand() < 0.4) return () => s.move(bot, 'more');
      const giver = String(r.data.giver);
      const real = s.rows.find((m) => m.match === r.match && (m.kind === 'word' || m.kind === 'lock') && m.user === giver)?.value ?? 'Cat';
      return () => s.move(bot, 'lock', rand() < 0.6 ? real : pick(['Dog', 'Apple', 'Bus'], rand));
    }
    case 'fastest-finger/word':
      return () => s.move(bot, 'word', pick(FF_WORDS, rand));
    case 'fastest-finger/hints': {
      const hints = matchMoves(c, r.match, 'hint').length;
      if (!hints || rand() < 0.5) return null; // waits for another hint
      const real = s.rows.find((m) => m.match === r.match && m.kind === 'word')?.value ?? '';
      return () => s.move(bot, 'guess', rand() < 0.6 ? real : 'Giraffe');
    }
    case 'mind-meld/answer':
      return () => s.move(bot, 'word', pick(MELD.slice(0, 3), rand));
    case 'secret-majority/predict': {
      const q = majorityFor(c, r.match);
      return () => s.move(bot, 'predict', String(Math.floor(rand() * q.options.length)), null, Math.floor(rand() * c.players.length) + 1);
    }
    case 'secret-majority/vote': {
      const q = majorityFor(c, r.match);
      return () => s.move(bot, 'vote', String(Math.floor(rand() * q.options.length)));
    }
    case 'likely/vote':
      return () => s.move(bot, 'vote', null, pick(c.players.filter((p) => p !== bot), rand));
    case 'never/answer':
      return () => s.move(bot, 'answer', rand() < 0.4 ? 'have' : 'never', null, Math.floor(rand() * (c.players.length + 1)));
    case 'story/write':
      return () => s.move(bot, 'sentence', pick(STORY, rand));
    default:
      return null;
  }
}
