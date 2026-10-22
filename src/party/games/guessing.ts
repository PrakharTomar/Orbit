// Games about guessing what someone else made: Bluff, Draw & Guess, Emoji Charades, Word Chain, Fastest Finger.
import { add, allMoved, hasMoved, matchMoves, newMatch, reveal, rotate, rounds, standingsLine, stepIn, stepMoves, timer } from '../engine';
import { bluffFact } from '../content';
import { norm, sameTitle, sameWord, seeded, pickN } from '../text';
import { PartyCtx, PartyDef, PartyMove } from '../types';
import { roundsSetting, timerSetting } from './common';

const everyone = (c: PartyCtx) => c.players;

// ---------------------------------------------------------------------------
// Bluff: write a fake answer to a weird true fact, then find the truth.
// Steps per question: write -> pick -> reveal.
// ---------------------------------------------------------------------------

export type BluffOption = { key: string; text: string; authors: string[] };

/** The answers to pick from: everyone's fakes (identical ones merged) plus the truth, in a shuffled order. */
export function bluffOptions(c: PartyCtx, match: number): BluffOption[] {
  const fact = bluffFact(c.code, match);
  const byKey = new Map<string, BluffOption>();
  for (const m of matchMoves(c, match, 'fake')) {
    if (m.hidden || !m.value) continue;
    if (sameTitle(m.value, fact.a)) continue; // can't happen (the app refuses it), but never let a fake be the truth
    const key = `f:${norm(m.value)}`;
    const o = byKey.get(key) ?? { key, text: m.value.trim(), authors: [] };
    o.authors.push(m.user);
    byKey.set(key, o);
  }
  const all = [...byKey.values(), { key: 'truth', text: fact.a, authors: [] }];
  return pickN(all, all.length, seeded(`${c.code}|bluff-order|${match}`));
}

export const bluff: PartyDef = {
  id: 'bluff',
  name: 'Bluff',
  emoji: '🤥',
  tagline: 'Fake an answer. Find the truth.',
  howTo: [
    'You’ll see a weird but true fact with a word missing.',
    'Write a fake answer that sounds true, to fool your friends.',
    'Then everyone’s fakes and the real answer are shuffled together. Pick the one you think is true.',
    'The reveal shows the truth, and who fell for whose fake.',
  ],
  scoring: ['Pick the truth: 2 points.', 'Each friend who picks your fake: 1 point for you.'],
  minPlayers: 2,
  settings: [roundsSetting([3, 5, 7], 5, 'Questions'), timerSetting([60, 90, 120], 90)],
  first: (c) => ({ match: 1, step: 1, kind: 'write', users: everyone(c), seconds: timer(c) }),
  complete: (c) => (c.round.kind === 'write' || c.round.kind === 'pick') && allMoved(c),
  next(c) {
    if (c.round.kind === 'write') return stepIn(c, 'pick', everyone(c), { seconds: timer(c) });
    if (c.round.kind === 'pick') return reveal(c);
    return null;
  },
  nextMatch: (c) => (c.round.match < rounds(c, 5) ? newMatch(c, 'write', everyone(c), { seconds: timer(c) }) : null),
  scores(c, match) {
    const s: Record<string, number> = {};
    for (const p of c.players) s[p] = 0;
    const options = bluffOptions(c, match);
    for (const pick of matchMoves(c, match, 'pick')) {
      if (pick.value === 'truth') add(s, pick.user, 2);
      else {
        const o = options.find((x) => x.key === pick.value);
        for (const a of o?.authors ?? []) if (a !== pick.user) add(s, a, 1);
      }
    }
    return s;
  },
  summary: (c, nameOf) => standingsLine(bluff, c, nameOf),
};

// ---------------------------------------------------------------------------
// Make & guess (Draw & Guess, Emoji Charades): everyone makes one, then guesses everyone else's.
// Steps per round: make -> guess -> reveal (where makers can accept near-miss guesses).
// ---------------------------------------------------------------------------

type MakeGuessCfg = {
  makeKind: string; // the step where you make yours
  showKind: string; // what others see ('drawing' / 'emojis')
  answerKind: string; // the secret ('word' / 'title')
};

/** Who made one this round (you can see who, even before it's shown). */
export const makers = (c: PartyCtx, cfg: MakeGuessCfg, match = c.round.match) => [
  ...new Set(matchMoves(c, match, cfg.showKind).map((m) => m.user)),
];

/** Whether a guess at someone's piece counts: the maker accepted it, or it matches the answer. */
export function guessRight(c: PartyCtx, cfg: MakeGuessCfg, g: PartyMove): boolean {
  if (!g.target) return false;
  if (matchMoves(c, g.match, 'accept').some((a) => a.user === g.target && a.target === g.user)) return true;
  const answer = matchMoves(c, g.match, cfg.answerKind).find((m) => m.user === g.target)?.value;
  return !!answer && sameTitle(g.value, answer);
}

function makeGuess(cfg: MakeGuessCfg) {
  const guessers = (c: PartyCtx) => {
    const made = makers(c, cfg);
    return c.players.filter((u) => made.some((m) => m !== u));
  };
  return {
    complete(c: PartyCtx) {
      if (c.round.kind === cfg.makeKind) return c.round.users.length > 0 && c.round.users.every((u) => hasMoved(c, u, cfg.showKind));
      if (c.round.kind === 'guess') {
        const made = makers(c, cfg);
        const guesses = stepMoves(c, 'guess');
        // (the target of someone else's guess is hidden, so count guesses instead)
        return c.round.users.every((u) => guesses.filter((g) => g.user === u).length >= made.filter((m) => m !== u).length);
      }
      return false;
    },
    next(c: PartyCtx) {
      if (c.round.kind === cfg.makeKind) {
        const g = guessers(c);
        return g.length ? stepIn(c, 'guess', g, { seconds: timer(c) ? 60 : null }) : reveal(c);
      }
      if (c.round.kind === 'guess') return reveal(c);
      return null;
    },
    nextMatch: (c: PartyCtx) =>
      c.round.match < rounds(c, 2) ? newMatch(c, cfg.makeKind, everyone(c), { seconds: timer(c) }) : null,
    scores(c: PartyCtx, match: number) {
      const s: Record<string, number> = {};
      for (const p of c.players) s[p] = 0;
      for (const g of matchMoves(c, match, 'guess')) {
        if (guessRight(c, cfg, g)) {
          add(s, g.user, 2);
          add(s, g.target!, 1);
        }
      }
      return s;
    },
  };
}

export const DRAW = { makeKind: 'draw', showKind: 'drawing', answerKind: 'word' };
const drawRules = makeGuess(DRAW);
export const drawGuess: PartyDef = {
  id: 'draw-guess',
  name: 'Draw & Guess',
  emoji: '🎨',
  tagline: 'Draw your secret word. Guess everyone else’s.',
  howTo: [
    'Pick one of three secret words and draw it on your screen. No letters or numbers!',
    'When everyone has drawn, the drawings appear. Guess what each one is.',
    'The reveal shows every word and every guess. If a guess was close enough (“tuk tuk” for “auto rickshaw”), the artist can tap to accept it.',
  ],
  scoring: ['Guess a drawing right: 2 points.', 'Each friend who guesses your drawing: 1 point for you.'],
  minPlayers: 2,
  settings: [roundsSetting([1, 2, 3], 2), timerSetting([60, 90, 120], 90, 'Time to draw')],
  first: (c) => ({ match: 1, step: 1, kind: 'draw', users: everyone(c), seconds: timer(c) }),
  ...drawRules,
  summary: (c, nameOf) => standingsLine(drawGuess, c, nameOf),
};

export const CHARADES = { makeKind: 'make', showKind: 'emojis', answerKind: 'title' };
const charadeRules = makeGuess(CHARADES);
export const emojiCharades: PartyDef = {
  id: 'emoji-charades',
  name: 'Emoji Charades',
  emoji: '🎬',
  tagline: 'A movie or song, told only in emojis.',
  howTo: [
    'Write the name of a movie or song (only you see it), then tell it using emojis only.',
    'When everyone has made one, the emojis appear. Guess each friend’s movie or song.',
    'Once everyone has guessed, it’s all revealed: every answer, and who guessed what.',
    'If a guess was close enough (“DDLJ” for the full name), its maker can tap to accept it.',
  ],
  scoring: ['Guess one right: 2 points.', 'Each friend who guesses yours: 1 point for you.'],
  minPlayers: 2,
  settings: [roundsSetting([1, 2, 3], 2), timerSetting([60, 120, 180], 120, 'Time to make yours')],
  first: (c) => ({ match: 1, step: 1, kind: 'make', users: everyone(c), seconds: timer(c) }),
  ...charadeRules,
  summary: (c, nameOf) => standingsLine(emojiCharades, c, nameOf),
};

// ---------------------------------------------------------------------------
// Word Chain: A picks a word and gives clues to B (up to 3). B locks a guess, which becomes B's word, and B
// gives clues to C... Nothing is shown until the last player locks theirs.
// Steps: start -> clue -> guess -> (clue -> guess)* -> ... -> reveal.
// Step data carries who is giving clues to whom and how many clues they've had.
// If someone doesn't answer in time (or the host skips them):
//   - a giver with no clues out drops out; the receiver starts a fresh word for the rest of the chain;
//   - a giver who has given some clues: the receiver must lock now;
//   - a receiver drops out; the same giver clues the next person.
// ---------------------------------------------------------------------------

export const chainFor = (c: PartyCtx, match = c.round.match) => rotate(c.players, (match - 1) % Math.max(1, c.players.length));
const afterIn = (chain: string[], u: string) => chain[chain.indexOf(u) + 1] ?? null;

const startStep = (c: PartyCtx, writer: string, chain: string[], fresh = false) =>
  stepIn(c, 'start', [writer], { turn: writer, data: { writer, receiver: afterIn(chain, writer), fresh }, notify: true, seconds: timer(c) });
const clueStep = (c: PartyCtx, giver: string, receiver: string, clues: number) =>
  stepIn(c, 'clue', [giver], { turn: giver, data: { giver, receiver, clues }, notify: true, seconds: timer(c) });
const guessStep = (c: PartyCtx, giver: string, receiver: string, clues: number, final: boolean) =>
  stepIn(c, 'guess', [receiver], { turn: receiver, data: { giver, receiver, clues, final }, notify: true, seconds: timer(c) });

/** A player's word in a chain match: the one they started with, or the one they locked. */
export const chainWord = (c: PartyCtx, match: number, user: string) =>
  matchMoves(c, match, 'word').find((m) => m.user === user)?.value ?? matchMoves(c, match, 'lock').find((m) => m.user === user)?.value ?? null;

/** Who gave clues to this player (the last person whose clues were for them). */
export const chainGiver = (c: PartyCtx, match: number, user: string) =>
  [...matchMoves(c, match, 'clue')].reverse().find((m) => m.target === user)?.user ?? null;

export const wordChain: PartyDef = {
  id: 'word-chain',
  name: 'Word Chain',
  emoji: '🔗',
  tagline: 'Pass a word down the line, one clue at a time.',
  howTo: [
    'Players go in order. The first player writes a secret word, then gives the next player a one-line clue.',
    'The next player can lock a guess, or ask for another clue (3 clues at most; after the 3rd they must lock).',
    'Whatever they lock becomes their word, right or wrong, and they give clues about it to the next player.',
    'Nobody finds out who got what until the last player locks. Then the whole chain is revealed.',
  ],
  scoring: ['Lock the word right after 1 clue: 3 points. After 2 clues: 2. After 3 clues: 1.', 'Clues can’t contain the word.'],
  minPlayers: 2,
  settings: [timerSetting([60, 120, 300], null, 'Time per turn')],
  first(c) {
    const lobby = { ...c, round: { ...c.round, match: 1, step: 0 } }; // so the first step is match 1, step 1
    const chain = chainFor(lobby, 1);
    return startStep(lobby, chain[0], chain);
  },
  complete: (c) => ['start', 'clue', 'guess'].includes(c.round.kind ?? '') && allMoved(c),
  next(c) {
    const chain = chainFor(c);
    const d = c.round.data as { writer?: string; giver?: string; receiver?: string | null; clues?: number };
    if (c.round.kind === 'start') {
      const writer = d.writer!;
      const receiver = d.receiver ?? null;
      if (!receiver) return reveal(c);
      if (hasMoved(c, writer, 'word')) return clueStep(c, writer, receiver, 0);
      return afterIn(chain, receiver) ? startStep(c, receiver, chain, true) : reveal(c);
    }
    if (c.round.kind === 'clue') {
      const giver = d.giver!;
      const receiver = d.receiver!;
      const clues = d.clues ?? 0;
      if (hasMoved(c, giver, 'clue')) return guessStep(c, giver, receiver, clues + 1, clues + 1 >= 3);
      if (clues > 0) return guessStep(c, giver, receiver, clues, true);
      return afterIn(chain, receiver) ? startStep(c, receiver, chain, true) : reveal(c);
    }
    if (c.round.kind === 'guess') {
      const giver = d.giver!;
      const receiver = d.receiver!;
      const clues = d.clues ?? 0;
      const next = afterIn(chain, receiver);
      if (hasMoved(c, receiver, 'lock')) return next ? clueStep(c, receiver, next, 0) : reveal(c);
      if (hasMoved(c, receiver, 'more') && clues < 3) return clueStep(c, giver, receiver, clues);
      return next ? clueStep(c, giver, next, 0) : reveal(c); // the receiver dropped out
    }
    return null;
  },
  nextMatch(c) {
    const chain = chainFor(c, c.round.match + 1);
    const writer = chain[0];
    return newMatch(c, 'start', [writer], { turn: writer, data: { writer, receiver: chain[1] ?? null, fresh: false }, notify: true, seconds: timer(c) });
  },
  scores(c, match) {
    const s: Record<string, number> = {};
    for (const p of c.players) s[p] = 0;
    for (const lock of matchMoves(c, match, 'lock')) {
      const giver = chainGiver(c, match, lock.user);
      const clues = lock.num ?? 0;
      if (!giver || clues < 1) continue;
      if (sameWord(lock.value, chainWord(c, match, giver)) || sameTitle(lock.value, chainWord(c, match, giver))) add(s, lock.user, 4 - Math.min(clues, 3));
    }
    return s;
  },
  summary: (c, nameOf) => standingsLine(wordChain, c, nameOf),
};

// ---------------------------------------------------------------------------
// Fastest Finger: one player picks a secret word and gives hints, one at a time. Everyone else locks one
// guess whenever they're ready. Fewer hints = more points; a wrong guess loses a point.
// Steps per round: word -> hints -> reveal. The hint giver rotates every round.
// ---------------------------------------------------------------------------

export const ffGiver = (c: PartyCtx, match = c.round.match) => c.players[(match - 1) % Math.max(1, c.players.length)];
/** Points for a right guess: fewer hints = more, plus a speed bonus for locking soon after the latest hint. */
export const ffBase = (hints: number) => Math.max(1, 6 - hints);
export const ffSpeedBonus = (ms: number | null | undefined) => (ms == null ? 0 : ms <= 5000 ? 2 : ms <= 15000 ? 1 : 0);
export const ffPoints = (hints: number, ms?: number | null) => ffBase(hints) + ffSpeedBonus(ms);

export const fastestFinger: PartyDef = {
  id: 'fastest-finger',
  name: 'Fastest Finger',
  emoji: '⚡',
  tagline: 'Guess the word in as few hints as you dare.',
  howTo: [
    'Each round, one player (it takes turns) is the hint giver. Orbit gives them a secret word; they can swap it once or twice if it’s too hard.',
    'They give hints one at a time. Everyone sees each hint the moment it comes.',
    'Lock your guess whenever you’re ready: you only get one. Fewer hints and a faster finger mean more points, but a wrong guess costs you.',
    'When everyone has locked (or the hint giver reveals), the word and all guesses are shown.',
  ],
  scoring: [
    'Right after 1 hint: 5 points. After 2: 4. After 3: 3. After 4: 2. After 5 or more: 1.',
    'Speed bonus: lock it within 5 seconds of the latest hint: +2. Within 15 seconds: +1.',
    'Wrong: −1 point.',
    'Hints can’t contain the word. The app records when you locked (and after which hint), so nobody can fake it.',
  ],
  minPlayers: 2,
  settings: [],
  first(c) {
    const giver = c.players[0];
    return { match: 1, step: 1, kind: 'word', users: [giver], turn: giver, data: { giver }, notify: true };
  },
  complete: (c) => (c.round.kind === 'word' || c.round.kind === 'hints') && allMoved(c),
  next(c) {
    const giver = ffGiver(c);
    if (c.round.kind === 'word') {
      return hasMoved(c, giver, 'word') ? stepIn(c, 'hints', c.players.filter((p) => p !== giver), { turn: giver, data: { giver } }) : reveal(c);
    }
    if (c.round.kind === 'hints') return reveal(c);
    return null;
  },
  nextMatch(c) {
    const giver = ffGiver(c, c.round.match + 1);
    return newMatch(c, 'word', [giver], { turn: giver, data: { giver }, notify: true });
  },
  scores(c, match) {
    const s: Record<string, number> = {};
    for (const p of c.players) s[p] = 0;
    const word = matchMoves(c, match, 'word')[0]?.value;
    if (!word) return s;
    for (const g of matchMoves(c, match, 'guess')) {
      add(s, g.user, sameWord(g.value, word) || sameTitle(g.value, word) ? ffPoints(g.num ?? 99, g.ms) : -1);
    }
    return s;
  },
  summary: (c, nameOf) => standingsLine(fastestFinger, c, nameOf),
};
