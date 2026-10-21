// Small text helpers for the party games: comparing answers fairly, checking clues, seeded picks.

/** A seeded random number generator, so every phone in a session picks the same things. */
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

/** n items from a list in a random (seeded) order, without repeats. */
export function pickN<T>(list: T[], n: number, rand: () => number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

/** Lowercase letters and digits only, single spaces. "Gulab-Jamun!" -> "gulab jamun" */
export function norm(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The forms an answer can be matched in: normalised, spaces dropped, and without a plural "s"/"es". */
export function wordKeys(s: string | null | undefined): string[] {
  const k = norm(s).replace(/ /g, '');
  const out = [k];
  if (k.length > 3 && k.endsWith('s') && !k.endsWith('ss')) out.push(k.slice(0, -1));
  if (k.length > 4 && k.endsWith('es')) out.push(k.slice(0, -2));
  return out;
}

/** One form of an answer, for showing and sorting (normalised, spaces dropped). */
export const wordKey = (s: string | null | undefined): string => norm(s).replace(/ /g, '');

/** Edit distance, for forgiving one typo in longer words. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Whether two one-word answers are the same word: case, spaces, plurals and (for 5+ letters) one typo don't matter. */
export function sameWord(a: string | null | undefined, b: string | null | undefined): boolean {
  const xs = wordKeys(a);
  const ys = wordKeys(b);
  if (!xs[0] || !ys[0]) return false;
  if (xs.some((x) => ys.includes(x))) return true;
  return xs.some((x) => ys.some((y) => Math.min(x.length, y.length) >= 5 && distance(x, y) <= 1));
}

/** Whether a guess at a title (movie, song, drawing) is right: the same words, ignoring small words,
 *  or close enough (one typo, or most of the words). */
export function sameTitle(guess: string | null | undefined, answer: string | null | undefined): boolean {
  if (sameWord(guess, answer)) return true;
  const small = new Set(['the', 'a', 'an', 'of', 'and', 'ka', 'ki', 'ke', 'se', 'na', 'ho', 'hai']);
  const words = (s: string | null | undefined) => norm(s).split(' ').filter((w) => w && !small.has(w));
  const g = words(guess);
  const a = words(answer);
  if (!g.length || !a.length) return false;
  if (g.join('') === a.join('')) return true;
  const hit = a.filter((w) => g.some((x) => sameWord(x, w))).length;
  return a.length >= 2 && hit / a.length >= 0.75;
}

/** Whether a clue gives the word away (contains it, or a part of it of 4+ letters). */
export function givesAway(clue: string, word: string | null | undefined): boolean {
  if (!word) return false;
  const c = norm(clue).split(' ');
  const w = norm(word).split(' ').filter((x) => x.length >= 3);
  const joined = wordKey(clue);
  return w.some((x) => c.some((y) => sameWord(x, y)) || (x.length >= 4 && joined.includes(x))) || (wordKey(word).length >= 4 && joined.includes(wordKey(word)));
}

/** Exactly one sentence: no line breaks, and no sentence ending (. ! ?) before the end. */
export function oneSentence(text: string): boolean {
  const t = text.trim();
  if (t.length < 2 || /\n/.test(t)) return false;
  const body = t.replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|etc)\./gi, '$1').replace(/[.!?…"”’')\s]+$/, '');
  return !/[.!?…]\s+\S/.test(body);
}

/** Only emojis (and spaces): no letters or digits. */
export function emojiOnly(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && !/[\p{L}\p{N}]/u.test(t);
}
