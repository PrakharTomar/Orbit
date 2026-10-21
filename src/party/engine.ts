// Helpers shared by every party game's rules: reading moves, building the next step, and the leaderboard.
import { PartyCtx, PartyDef, PartyMove, StepData, StepSpec } from './types';

export const cur = (c: PartyCtx) => c.round;

/** Moves in the current step (optionally of one kind). */
export const stepMoves = (c: PartyCtx, kind?: string): PartyMove[] =>
  c.moves.filter((m) => m.match === c.round.match && m.step === c.round.step && (!kind || m.kind === kind));

/** Moves in a match (optionally of one kind). */
export const matchMoves = (c: PartyCtx, match: number, kind?: string): PartyMove[] =>
  c.moves.filter((m) => m.match === match && (!kind || m.kind === kind));

/** Whether this person has moved in the current step (optionally a move of one kind). */
export const hasMoved = (c: PartyCtx, user: string, kind?: string) => stepMoves(c, kind).some((m) => m.user === user);

/** Everyone the step is waiting for has moved (at least one move of `kind`). */
export function allMoved(c: PartyCtx, kind?: string): boolean {
  return c.round.users.length > 0 && c.round.users.every((u) => hasMoved(c, u, kind));
}

/** The next step in the same match. */
export function stepIn(
  c: PartyCtx,
  kind: string,
  users: string[] = [],
  opts: { seconds?: number | null; turn?: string | null; data?: StepData; notify?: boolean } = {}
): StepSpec {
  return { match: c.round.match, step: c.round.step + 1, kind, users, ...opts };
}

/** The first step of the next match. */
export function newMatch(
  c: PartyCtx,
  kind: string,
  users: string[] = [],
  opts: { seconds?: number | null; turn?: string | null; data?: StepData; notify?: boolean } = {}
): StepSpec {
  return { match: c.round.match + 1, step: c.round.step + 1, kind, users, ...opts };
}

export const reveal = (c: PartyCtx, seconds?: number | null): StepSpec => stepIn(c, 'reveal', [], { seconds: seconds ?? null });

/** The timer setting (null when off). */
export const timer = (c: PartyCtx, key = 'timer'): number | null => {
  const v = c.round.settings?.[key];
  return typeof v === 'number' && v > 0 ? v : null;
};
/** How many matches the host picked (rounds, questions...). */
export const rounds = (c: PartyCtx, fallback: number, key = 'rounds'): number => {
  const v = c.round.settings?.[key];
  return typeof v === 'number' && v > 0 ? v : fallback;
};

/** Whether everything in a match can be shown (it's at its reveal, or later, or the session is over). */
export function matchRevealed(c: PartyCtx, match: number): boolean {
  return c.round.status === 'done' || match < c.round.match || (match === c.round.match && c.round.kind === 'reveal');
}

/** Matches that have been revealed so far. */
export function revealedMatches(c: PartyCtx): number[] {
  const out: number[] = [];
  for (let m = 1; m <= c.round.match; m++) if (matchRevealed(c, m)) out.push(m);
  return out;
}

/** Points so far, best first. Everyone who played appears, even on 0. */
export function leaderboard(def: PartyDef, c: PartyCtx): { user: string; points: number }[] {
  const total: Record<string, number> = {};
  for (const p of c.players) total[p] = 0;
  if (def.scores) {
    for (const m of revealedMatches(c)) {
      for (const [u, n] of Object.entries(def.scores(c, m))) total[u] = (total[u] ?? 0) + n;
    }
  }
  return Object.entries(total)
    .map(([user, points]) => ({ user, points }))
    .sort((a, b) => b.points - a.points || c.players.indexOf(a.user) - c.players.indexOf(b.user));
}

/** "🏆 Spy Among Us: Riya 9 · Kabir 7 · Aman 4" */
export function standingsLine(def: PartyDef, c: PartyCtx, nameOf: (id: string) => string): string | null {
  const played = revealedMatches(c).length;
  if (!played) return null;
  const board = leaderboard(def, c);
  const medals = ['🥇', '🥈', '🥉'];
  const list = board.map((r, i) => `${medals[i] ?? `${i + 1}.`} ${nameOf(r.user)} ${r.points}`).join(' · ');
  return `🏆 ${def.name} (${played} ${played === 1 ? 'round' : 'rounds'}): ${list}`;
}

/** Adds n points to someone. */
export const add = (s: Record<string, number>, u: string, n: number) => {
  s[u] = (s[u] ?? 0) + n;
};

/** Players in a fixed order starting from position `start` (wrapping round). */
export const rotate = (players: string[], start: number): string[] =>
  players.length ? players.map((_, i) => players[(i + start) % players.length]) : [];
