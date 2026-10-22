// Games about the group: Would You Rather, Mind Meld, Secret Majority, One Sentence Story.
import { add, allMoved, matchMoves, matchRevealed, newMatch, reveal, revealedMatches, rounds, standingsLine, stepIn, timer } from '../engine';
import { majorityQuestion, MajorityQuestion, MAJORITY_CATEGORIES, MIND_MELD_CATEGORIES, mindMeldPrompt, NEVER_CATEGORIES, neverStatement, STORY_THEMES, wyrQuestion } from '../content';
import { sameWord, wordKey } from '../text';
import { PartyCtx, PartyDef } from '../types';
import { roundsSetting, sourceSetting, timerSetting } from './common';

const everyone = (c: PartyCtx) => c.players;
const custom = (c: PartyCtx) => c.round.settings?.source === 'custom';
const category = (c: PartyCtx) => String(c.round.settings?.source ?? 'Mixed');

// ---------------------------------------------------------------------------
// Would You Rather: one question at a time; answers show together, then the next one comes up by itself.
// Steps per question: answer -> reveal (8 seconds, then on to the next).
// ---------------------------------------------------------------------------

const WYR_PAUSE = 8;

export const wouldYouRather: PartyDef = {
  id: 'would-you-rather',
  name: 'Would You Rather',
  emoji: '🤔',
  tagline: 'Tough choices. See how the group splits.',
  howTo: [
    'A question with two options comes up. Pick one. Nobody sees your answer until everyone has picked.',
    'Then you see who picked what, and the next question comes up a few seconds later.',
    'At the end: who in the group thinks most alike.',
  ],
  scoring: [],
  minPlayers: 2,
  settings: [roundsSetting([5, 8, 10], 8, 'Questions'), timerSetting([15, 20, 30], 20)],
  first: (c) => ({ match: 1, step: 1, kind: 'answer', users: everyone(c), seconds: timer(c) }),
  complete: (c) => c.round.kind === 'answer' && allMoved(c),
  next: (c) => (c.round.kind === 'answer' ? reveal(c, WYR_PAUSE) : null),
  nextMatch: (c) => (c.round.match < rounds(c, 8) ? newMatch(c, 'answer', everyone(c), { seconds: timer(c) }) : null),
  summary(c, nameOf) {
    const ms = revealedMatches(c);
    if (!ms.length) return null;
    const pick = (m: number, u: string) => matchMoves(c, m, 'pick').find((x) => x.user === u)?.value;
    // The pair who agreed most often (on questions both answered).
    let best: { a: string; b: string; same: number; both: number } | null = null;
    for (let i = 0; i < c.players.length; i++) {
      for (let j = i + 1; j < c.players.length; j++) {
        const [a, b] = [c.players[i], c.players[j]];
        let same = 0;
        let both = 0;
        for (const m of ms) {
          const x = pick(m, a);
          const y = pick(m, b);
          if (x && y) {
            both++;
            if (x === y) same++;
          }
        }
        if (both && (!best || same / both > best.same / best.both || (same / both === best.same / best.both && both > best.both))) best = { a, b, same, both };
      }
    }
    const lines = [`🤔 Would You Rather: ${ms.length} questions done.`];
    if (best && best.same > 0) lines.push(`${nameOf(best.a)} & ${nameOf(best.b)} think most alike (${best.same}/${best.both} the same).`);
    // The question that split the group most evenly.
    let split: { m: number; gap: number } | null = null;
    for (const m of ms) {
      const picks = matchMoves(c, m, 'pick');
      if (picks.length < 2) continue;
      const a = picks.filter((p) => p.value === 'a').length;
      const gap = Math.abs(a - (picks.length - a));
      if (!split || gap < split.gap) split = { m, gap };
    }
    if (split) {
      const [x, y] = wyrQuestion(c.code, split.m);
      lines.push(`Most divided: “${x}” or “${y}”`);
    }
    return lines.join('\n');
  },
};

// ---------------------------------------------------------------------------
// Mind Meld: everyone answers a prompt with one word, hoping to match someone else.
// Steps per round: (prompt, if the host writes them) -> answer -> reveal.
// ---------------------------------------------------------------------------

export function meldPrompt(c: PartyCtx, match: number): string {
  if (custom(c)) {
    const own = matchMoves(c, match, 'prompt')[0]?.value?.trim();
    if (own) return own;
    return mindMeldPrompt(c.code, match, 'Mixed'); // the host didn't write one in time
  }
  return mindMeldPrompt(c.code, match, category(c));
}

/** Answers grouped by matching word, biggest group first. */
export function meldGroups(c: PartyCtx, match: number): { key: string; word: string; users: string[] }[] {
  const groups: { key: string; word: string; users: string[] }[] = [];
  for (const m of matchMoves(c, match, 'word')) {
    if (!wordKey(m.value)) continue;
    const g = groups.find((x) => sameWord(x.word, m.value));
    if (g) g.users.push(m.user);
    else groups.push({ key: wordKey(m.value), word: (m.value ?? '').trim(), users: [m.user] });
  }
  return groups.sort((a, b) => b.users.length - a.users.length);
}

const meldStart = (c: PartyCtx, first: boolean) => {
  const base = first ? { ...c, round: { ...c.round, match: 0, step: 0 } } : c;
  return custom(c) && c.host
    ? newMatch(base, 'prompt', [c.host], { turn: c.host })
    : newMatch(base, 'answer', everyone(c), { seconds: timer(c) });
};

export const mindMeld: PartyDef = {
  id: 'mind-meld',
  name: 'Mind Meld',
  emoji: '🧠',
  tagline: 'Think alike. Score together.',
  howTo: [
    'Everyone sees the same prompt, like “A street food”.',
    'Each person secretly answers with one word. Answers stay hidden until everyone has answered or time runs out.',
    'Then all answers are shown together, grouped by matching words.',
    'The host can pick a category, or write their own prompt each round.',
  ],
  scoring: [
    'Your word matches at least one other person’s: 2 points.',
    'Everyone wrote the same word: 3 bonus points each.',
    'No answer in time: you sit that round out.',
  ],
  minPlayers: 2,
  settings: [
    roundsSetting([3, 5, 7], 5),
    timerSetting([20, 30, 45, 60], 30),
    sourceSetting(MIND_MELD_CATEGORIES, 'Host writes them'),
  ],
  first: (c) => meldStart(c, true),
  complete: (c) => (c.round.kind === 'prompt' || c.round.kind === 'answer') && allMoved(c),
  next(c) {
    if (c.round.kind === 'prompt') return stepIn(c, 'answer', everyone(c), { seconds: timer(c) });
    if (c.round.kind === 'answer') return reveal(c);
    return null;
  },
  nextMatch: (c) => (c.round.match < rounds(c, 5) ? meldStart(c, false) : null),
  scores(c, match) {
    const s: Record<string, number> = {};
    const groups = meldGroups(c, match);
    const answered = groups.flatMap((g) => g.users);
    for (const u of answered) s[u] = 0;
    for (const g of groups) if (g.users.length >= 2) for (const u of g.users) add(s, u, 2);
    if (answered.length >= 2 && groups.length === 1) for (const u of answered) add(s, u, 3);
    return s;
  },
  summary: (c, nameOf) => standingsLine(mindMeld, c, nameOf),
};

// ---------------------------------------------------------------------------
// Secret Majority: predict which answer the group will vote for most (and how many votes it gets),
// then vote for your own favourite.
// Steps per round: (question, if the host writes them) -> predict -> vote -> reveal.
// ---------------------------------------------------------------------------

/** The question for a round: the host's own, or one from the bank. */
export function majorityFor(c: PartyCtx, match: number): MajorityQuestion {
  if (custom(c)) {
    const raw = matchMoves(c, match, 'question')[0]?.value;
    if (raw) {
      try {
        const q = JSON.parse(raw);
        const options = Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 4) : [];
        if (typeof q?.q === 'string' && q.q.trim() && options.length >= 2) return { q: q.q.trim(), options };
      } catch {
        // fall through to the bank
      }
    }
    return majorityQuestion(c.code, match, 'Mixed');
  }
  return majorityQuestion(c.code, match, category(c));
}

/** Votes per answer, and which answers are tied on top (none if nobody voted). */
export function majorityResult(c: PartyCtx, match: number) {
  const q = majorityFor(c, match);
  const counts = q.options.map(() => 0);
  for (const v of matchMoves(c, match, 'vote')) {
    const i = Number(v.value);
    if (Number.isInteger(i) && i >= 0 && i < counts.length) counts[i]++;
  }
  const top = Math.max(0, ...counts);
  const winners = top > 0 ? counts.map((n, i) => (n === top ? i : -1)).filter((i) => i >= 0) : [];
  return { q, counts, top, winners };
}

const majorityStart = (c: PartyCtx, first: boolean) => {
  const base = first ? { ...c, round: { ...c.round, match: 0, step: 0 } } : c;
  return custom(c) && c.host
    ? newMatch(base, 'question', [c.host], { turn: c.host })
    : newMatch(base, 'predict', everyone(c), { seconds: timer(c) });
};

export const secretMajority: PartyDef = {
  id: 'secret-majority',
  name: 'Secret Majority',
  emoji: '🗳️',
  tagline: 'Predict the crowd, then join it (or don’t).',
  howTo: [
    'A question comes up with a few answers.',
    'First, secretly predict which answer will get the most votes, and how many votes it will get. Predictions lock.',
    'Then everyone secretly votes for their own favourite answer.',
    'The reveal shows the votes for each answer, the winner (or tied winners), and everyone’s predictions.',
  ],
  scoring: [
    'You predicted the answer with the most votes (or one of the tied ones): 2 points.',
    'You also got its exact number of votes: 1 bonus point.',
    'Miss the prediction or the vote in time and you sit that part out.',
  ],
  minPlayers: 2,
  settings: [
    roundsSetting([3, 5, 7], 5),
    timerSetting([20, 30, 45, 60], 30),
    sourceSetting(MAJORITY_CATEGORIES, 'Host writes them'),
  ],
  first: (c) => majorityStart(c, true),
  complete: (c) => ['question', 'predict', 'vote'].includes(c.round.kind ?? '') && allMoved(c),
  next(c) {
    if (c.round.kind === 'question') return stepIn(c, 'predict', everyone(c), { seconds: timer(c) });
    if (c.round.kind === 'predict') return stepIn(c, 'vote', everyone(c), { seconds: timer(c) });
    if (c.round.kind === 'vote') return reveal(c);
    return null;
  },
  nextMatch: (c) => (c.round.match < rounds(c, 5) ? majorityStart(c, false) : null),
  scores(c, match) {
    const s: Record<string, number> = {};
    const { counts, winners } = majorityResult(c, match);
    for (const p of matchMoves(c, match, 'predict')) {
      s[p.user] = 0;
      const i = Number(p.value);
      if (!winners.includes(i)) continue;
      add(s, p.user, 2);
      if (p.num === counts[i]) add(s, p.user, 1);
    }
    return s;
  },
  summary: (c, nameOf) => standingsLine(secretMajority, c, nameOf),
};

// ---------------------------------------------------------------------------
// One Sentence Story: players take turns in a fixed order, each adding one sentence while seeing only
// the sentence before theirs. A turn that runs out of time is skipped. Then the whole story is revealed.
// Steps per story: write (turn 1) -> write (turn 2) -> ... -> reveal. The first writer rotates each story.
// ---------------------------------------------------------------------------

export const storyTurns = (c: PartyCtx) => Math.max(2, Math.min(30, Number(c.round.settings?.turns) || 6));
export const storyWriter = (c: PartyCtx, match: number, turn: number) =>
  c.players[(turn - 1 + (match - 1)) % Math.max(1, c.players.length)];

const writeStep = (c: PartyCtx, match: number, turn: number, newStory: boolean) => {
  const w = storyWriter(c, match, turn);
  const opts = { turn: w, data: { turn }, notify: true, seconds: timer(c) };
  return newStory ? newMatch(c, 'write', [w], opts) : stepIn(c, 'write', [w], opts);
};

/** A story's sentences in order. */
export const storySentences = (c: PartyCtx, match: number) =>
  matchMoves(c, match, 'sentence')
    .filter((m) => !m.hidden && m.value)
    .sort((a, b) => a.step - b.step);

export const story: PartyDef = {
  id: 'story',
  name: 'One Sentence Story',
  emoji: '📖',
  tagline: 'Write a story together, one blind sentence at a time.',
  howTo: [
    'Players take turns in a fixed order, going round until the story has as many turns as the host chose.',
    'On your turn you see only the sentence just before yours, never the rest of the story. Add exactly one sentence.',
    'If your time runs out, your turn is skipped and the next person carries on.',
    'At the end the whole story is revealed, sentence by sentence, with who wrote what.',
  ],
  scoring: [],
  minPlayers: 2,
  settings: [
    { key: 'turns', label: 'Turns', type: 'number', min: 2, max: 30, default: 6 },
    timerSetting([30, 60, 90, 120], 60, 'Time per turn', false),
    { key: 'theme', label: 'Theme (optional)', type: 'text', placeholder: 'e.g. Spooky, or a first line idea', default: '', max: 40, suggestions: STORY_THEMES },
  ],
  first: (c) => writeStep({ ...c, round: { ...c.round, match: 0, step: 0 } }, 1, 1, true),
  complete: (c) => c.round.kind === 'write' && allMoved(c),
  next(c) {
    if (c.round.kind !== 'write') return null;
    const turn = Number(c.round.data?.turn) || 1;
    return turn < storyTurns(c) ? writeStep(c, c.round.match, turn + 1, false) : reveal(c);
  },
  nextMatch: (c) => writeStep(c, c.round.match + 1, 1, true),
  summary(c, nameOf) {
    const done = revealedMatches(c).filter((m) => matchRevealed(c, m));
    const parts = done
      .map((m) => storySentences(c, m).map((s) => (s.value ?? '').trim()).join(' '))
      .filter(Boolean)
      .map((text, i, all) => (all.length > 1 ? `📖 Story ${i + 1}: ${text}` : `📖 Our story: ${text}`));
    if (!parts.length) return null;
    const text = parts.join('\n\n');
    return text.length > 1900 ? `${text.slice(0, 1890)}…` : text;
  },
};

// ---------------------------------------------------------------------------
// Most Likely To (live): 10, 15 or 20 prompts. Everyone votes for the friend who fits best; votes show
// together. Whoever gets the most votes takes the title (ties share it). Most titles wins the crown.
// Steps per prompt: vote -> reveal (a few seconds, then the next prompt comes up by itself).
// ---------------------------------------------------------------------------

const LIKELY_PAUSE = 10;

/** Votes per person for a round, most first, and who took the title. */
export function likelyResult(c: PartyCtx, match: number) {
  const counts = new Map<string, string[]>();
  for (const v of matchMoves(c, match, 'vote')) {
    if (!v.target) continue;
    counts.set(v.target, [...(counts.get(v.target) ?? []), v.user]);
  }
  const rows = [...counts.entries()].map(([user, voters]) => ({ user, voters })).sort((a, b) => b.voters.length - a.voters.length);
  const top = rows[0]?.voters.length ?? 0;
  return { rows, winners: top ? rows.filter((r) => r.voters.length === top).map((r) => r.user) : [] };
}

export const mostLikely: PartyDef = {
  id: 'likely',
  name: 'Most Likely To',
  emoji: '👉',
  tagline: 'Who in the group fits best? Vote, then see what everyone thinks.',
  howTo: [
    'A prompt comes up, like “Who is most likely to cancel plans at the last minute?”.',
    'Everyone secretly votes for one friend (not yourself). Votes show together, with who voted for whom.',
    'Whoever gets the most votes takes the title. The next prompt comes up a few seconds later.',
    'The host picks how many prompts: 10, 15 or 20.',
  ],
  scoring: ['Get the most votes on a prompt: you take the title (1 point; ties share it).', 'Most titles at the end wins the crown 👑.'],
  minPlayers: 3,
  settings: [roundsSetting([10, 15, 20], 10, 'Questions'), timerSetting([15, 20, 30], 20)],
  first: (c) => ({ match: 1, step: 1, kind: 'vote', users: everyone(c), seconds: timer(c) }),
  complete: (c) => c.round.kind === 'vote' && allMoved(c),
  next: (c) => (c.round.kind === 'vote' ? reveal(c, LIKELY_PAUSE) : null),
  nextMatch: (c) => (c.round.match < rounds(c, 10) ? newMatch(c, 'vote', everyone(c), { seconds: timer(c) }) : null),
  scores(c, match) {
    const s: Record<string, number> = {};
    for (const w of likelyResult(c, match).winners) add(s, w, 1);
    return s;
  },
  summary(c, nameOf) {
    const line = standingsLine(mostLikely, c, nameOf);
    return line ? line.replace('🏆 Most Likely To', '👑 Most Likely To titles') : null;
  },
};

// ---------------------------------------------------------------------------
// Never Have I Ever: each round a statement. Everyone secretly answers "I have" or "Never" and guesses
// how many of the group have. Then the answers show (or, played anonymously, just the count).
// Steps per round: answer -> reveal (the host moves on).
// ---------------------------------------------------------------------------

export const neverFor = (c: PartyCtx, match: number) => neverStatement(c.code, match, category(c) === 'custom' ? 'Mixed' : category(c));

/** How many said "I have" in a round (and how many answered). */
export function neverCount(c: PartyCtx, match: number): { have: number; total: number } {
  const t = c.tally?.[String(match)];
  if (t) return t;
  const answers = matchMoves(c, match, 'answer').filter((m) => !m.hidden);
  return { have: answers.filter((m) => m.value === 'have').length, total: answers.length };
}

export const neverHaveIEver: PartyDef = {
  id: 'never',
  name: 'Never Have I Ever',
  emoji: '🙊',
  tagline: 'Confess (or don’t), and guess how many of you have.',
  howTo: [
    'A statement comes up, like “Never have I ever… stalked my ex on Instagram”.',
    'Secretly tap “I have 🙋” or “Never 🙅”, and guess how many of the group have done it (count yourself too).',
    'When everyone has answered, the answers show together.',
    'The host can choose to keep it anonymous: then only the count shows, never who.',
  ],
  scoring: ['Guess the exact number of people who have: 2 points. Off by one: 1 point.'],
  minPlayers: 3,
  settings: [
    roundsSetting([10, 15, 20], 10),
    {
      key: 'source',
      label: 'Statements',
      type: 'choice',
      options: [{ value: 'Mixed', label: 'Mixed' }, ...NEVER_CATEGORIES.map((x) => ({ value: x, label: x }))],
      default: 'Mixed',
    },
    {
      key: 'names',
      label: 'Show who answered what?',
      type: 'choice',
      options: [
        { value: 'shown', label: 'Show names' },
        { value: 'hidden', label: 'Keep it anonymous' },
      ],
      default: 'shown',
    },
    timerSetting([20, 30, 45], 30),
  ],
  first: (c) => ({ match: 1, step: 1, kind: 'answer', users: everyone(c), seconds: timer(c) }),
  complete: (c) => c.round.kind === 'answer' && allMoved(c),
  next: (c) => (c.round.kind === 'answer' ? reveal(c) : null),
  nextMatch: (c) => (c.round.match < rounds(c, 10) ? newMatch(c, 'answer', everyone(c), { seconds: timer(c) }) : null),
  scores(c, match) {
    const s: Record<string, number> = {};
    const { have } = neverCount(c, match);
    for (const a of matchMoves(c, match, 'answer')) {
      const off = Math.abs((a.num ?? -99) - have);
      s[a.user] = off === 0 ? 2 : off === 1 ? 1 : 0;
    }
    return s;
  },
  summary: (c, nameOf) => standingsLine(neverHaveIEver, c, nameOf),
};
