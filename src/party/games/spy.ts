// Spy Among Us.
// A session is a run of games. Each game: words are dealt (by Orbit, or typed by a moderator who sits out),
// then up to three clue rounds. In rounds 2 and 3 you may lock a vote instead of giving a clue; voting
// takes you out of the clue rounds. After round 3, whoever hasn't voted must vote. Then the reveal.
//
// Steps: setup -> clue1 -> clue2 -> clue3 -> vote -> reveal. (The database deals words at setup and
// stamps each vote with the clue round it came after, which decides its points.)
import { add, allMoved, matchMoves, newMatch, standingsLine, stepIn, timer } from '../engine';
import { PartyCtx, PartyDef } from '../types';
import { timerSetting } from './common';

export const spy: PartyDef = {
  id: 'spy',
  name: 'Spy Among Us',
  emoji: '🕵️',
  tagline: 'Everyone has the same word. Except the spy.',
  howTo: [
    'Everyone gets a secret word. One player, the spy, gets a different but very similar word (like Metro and Train). Nobody knows who the spy is. Not even the spy!',
    'Round 1: everyone writes a short clue about their word. Clues show once everyone has written.',
    'Rounds 2 and 3: give another clue, or lock your vote for the spy. Once you vote, you sit out the clue rounds.',
    'After round 3, everyone who hasn’t voted must vote. Then the words and the spy are revealed.',
    'Before each game: the host deals Orbit’s words, or anyone becomes the moderator. The moderator types the two words, picks who gets the odd one, and sits that game out.',
  ],
  scoring: [
    'Catch the spy after round 1: 3 points. After round 2: 2 points. After round 3: 1 point.',
    'The spy gets 1 point for every player who didn’t vote for them.',
    'A clue can’t contain your word.',
  ],
  minPlayers: 3,
  settings: [timerSetting([30, 45, 60, 90], 60, 'Time per round')],

  first: () => ({ match: 1, step: 1, kind: 'setup' }),

  complete: (c) => ['clue1', 'clue2', 'clue3', 'vote'].includes(c.round.kind ?? '') && allMoved(c),

  next(c) {
    const k = c.round.kind;
    const base = Number(c.round.data?.base) || c.round.step;
    if (k === 'clue1') return stepIn(c, 'clue2', c.round.users, { seconds: timer(c), data: { round: 2, base } });
    if (k === 'clue2' || k === 'clue3') {
      const voted = new Set(matchMoves(c, c.round.match, 'vote').map((m) => m.user));
      const left = c.round.users.filter((u) => !voted.has(u));
      if (!left.length) return stepIn(c, 'reveal', [], { data: { base } });
      return stepIn(c, k === 'clue2' ? 'clue3' : 'vote', left, { seconds: timer(c), data: { round: k === 'clue2' ? 3 : 4, base } });
    }
    if (k === 'vote') return stepIn(c, 'reveal', [], { data: { base } });
    return null; // setup (words are dealt by the database) and reveal (the host decides)
  },

  nextMatch: (c) => newMatch(c, 'setup'),

  scores(c, match) {
    const s: Record<string, number> = {};
    const words = c.words.filter((w) => w.match === match);
    const spies = words.filter((w) => w.role === 'spy').map((w) => w.user);
    const crowd = words.filter((w) => w.role === 'crowd').map((w) => w.user);
    for (const u of [...spies, ...crowd]) s[u] = 0;
    const votes = matchMoves(c, match, 'vote');
    for (const v of votes) {
      if (crowd.includes(v.user) && v.target && spies.includes(v.target)) add(s, v.user, Math.max(1, 4 - (v.num ?? 3)));
    }
    for (const spy of spies) {
      for (const p of crowd) if (!votes.some((v) => v.user === p && v.target === spy)) add(s, spy, 1);
    }
    return s;
  },

  summary: (c, nameOf) => standingsLine(spy, c, nameOf),
};

/** Which clue round (1-3) a Spy move was made in. Clue round n is step base + n - 1 (base is set when words are dealt). */
export function spyRoundOf(c: PartyCtx, step: number, match = c.round.match): number {
  const moves = matchMoves(c, match);
  const base = match === c.round.match && c.round.data?.base ? Number(c.round.data.base) : Math.min(...moves.map((m) => m.step));
  return step - base + 1;
}
