// Turns a game's raw rows into what the screens need: my grid, my answer, everyone's progress.
// Shared by the live and practice stores so both behave the same way.
import { isGridGame, TodayGame } from '../lib/daily';
import { ImageSourcePropType } from 'react-native';
import { GameEntry } from './types';

export function deriveGame(game: TodayGame, entries: GameEntry[], meId: string) {
  const base = entries.filter((e) => e.gameId === game.id);
  const mine = base.filter((e) => e.memberId === meId);
  const grid = isGridGame(game.id);

  const myCells: (ImageSourcePropType | null)[] = Array(9).fill(null);
  if (grid) for (const e of mine) if (e.photo && e.cell < 9) myCells[e.cell] = e.photo;
  const myValue = mine.find((e) => e.cell === 0 && e.value)?.value ?? null;

  // progress: squares filled for grid games; otherwise 1 once someone has played.
  const counts: Record<string, number> = {};
  for (const e of base) {
    if (grid) counts[e.memberId] = (counts[e.memberId] ?? 0) + (e.photo ? 1 : 0);
    else counts[e.memberId] = (counts[e.memberId] ?? 0) + 1;
  }
  const progress: Record<string, number> = {};
  for (const [id, n] of Object.entries(counts)) {
    if (grid) progress[id] = n;
    else if (game.id === 'two-truths') progress[id] = n >= 3 ? 1 : 0;
    else progress[id] = n > 0 ? 1 : 0;
  }

  // Answers to vote and caption games stay hidden until you've played.
  const results = myValue
    ? base.filter((e) => e.cell === 0 && e.value).map((e) => ({ memberId: e.memberId, value: e.value as string }))
    : [];

  return { myCells, myValue, progress, results };
}

/** True once a member has played today's game (grid games need all 9 squares). */
export function hasPlayed(game: TodayGame, progress: Record<string, number>, memberId: string): boolean {
  const n = progress[memberId] ?? 0;
  return isGridGame(game.id) ? n >= 9 : n > 0;
}

/** The latest photo per cell for a member over the week (Alphabet Hunt can be re-shot on another day). */
export function latestCells(entries: GameEntry[], gameId: string, memberId: string): Map<number, GameEntry> {
  const out = new Map<number, GameEntry>();
  for (const e of entries) {
    if (e.gameId !== gameId || e.memberId !== memberId || !e.photo) continue;
    const prev = out.get(e.cell);
    if (!prev || prev.day <= e.day) out.set(e.cell, e);
  }
  return out;
}

/** Normalises a song name for comparing guesses: lowercase letters and digits only. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether a Hum It guess matches the song: same words, one inside the other, or most words in common. */
export function guessMatches(guess: string, answer: string): boolean {
  const g = norm(guess);
  const a = norm(answer);
  if (!g || !a) return false;
  if (g === a) return true;
  if (g.length >= 4 && (a.includes(g) || g.includes(a))) return true;
  const gw = new Set(g.split(' ').filter((w) => w.length > 1));
  const aw = a.split(' ').filter((w) => w.length > 1);
  if (!aw.length) return false;
  const common = aw.filter((w) => gw.has(w)).length;
  return common / aw.length >= 0.6;
}

/** A small seeded random number generator, so everyone's phone picks the same rounds. */
export function seeded(seedText: string) {
  let a = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    a ^= seedText.charCodeAt(i);
    a = Math.imul(a, 16777619);
  }
  a >>>= 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
