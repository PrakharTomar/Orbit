// A party session kept in memory, following the same rules as the database (supabase/migrations/0024).
// Used for the demo app (with pretend friends) and for testing the game rules.
import { SPY_PAIRS } from './content';
import { PartyGameId, PartyMove, PartyRoundState, PartyState, PartyWord, StepSpec } from './types';

const KINDS: Record<string, string[]> = {
  'spy/clue1': ['clue'],
  'spy/clue2': ['clue', 'vote'],
  'spy/clue3': ['clue', 'vote'],
  'spy/vote': ['vote'],
  'bluff/write': ['fake'],
  'bluff/pick': ['pick'],
  'draw-guess/draw': ['word', 'drawing'],
  'draw-guess/guess': ['guess'],
  'draw-guess/reveal': ['accept'],
  'emoji-charades/make': ['title', 'emojis'],
  'emoji-charades/guess': ['guess'],
  'emoji-charades/reveal': ['accept'],
  'would-you-rather/answer': ['pick'],
  'word-chain/start': ['word'],
  'word-chain/clue': ['clue'],
  'word-chain/guess': ['lock', 'more'],
  'fastest-finger/word': ['word'],
  'fastest-finger/hints': ['hint', 'guess'],
  'mind-meld/prompt': ['prompt'],
  'mind-meld/answer': ['word'],
  'story/write': ['sentence'],
  'secret-majority/question': ['question'],
  'secret-majority/predict': ['predict'],
  'secret-majority/vote': ['vote'],
  'likely/vote': ['vote'],
  'never/answer': ['answer'],
};

function revealRule(g: string, k: string): 'now' | 'step' | 'match' | 'audience' {
  if (['hint', 'more', 'prompt', 'question', 'accept'].includes(k)) return 'now';
  if (g === 'spy' && k === 'clue') return 'step';
  if (g === 'bluff' && k === 'fake') return 'step';
  if ((g === 'draw-guess' || g === 'emoji-charades') && (k === 'drawing' || k === 'emojis')) return 'step';
  if (g === 'would-you-rather' && k === 'pick') return 'step';
  if (g === 'mind-meld' && k === 'word') return 'step';
  if (g === 'secret-majority' && k === 'vote') return 'step';
  if ((g === 'likely' && k === 'vote') || (g === 'never' && k === 'answer')) return 'step';
  if (g === 'word-chain' && k === 'clue') return 'audience';
  return 'match';
}

type Row = Omit<PartyMove, 'hidden'>;
type WordRow = { match: number; user: string; word: string | null; role: 'crowd' | 'spy' | 'moderator' };

export class LocalSession {
  round: PartyRoundState = { status: 'lobby', settings: {}, match: 0, step: 0, kind: null, users: [], turn: null, data: {}, endsAt: null, version: 0 };
  rows: Row[] = [];
  wordRows: WordRow[] = [];
  private nextId = 1;
  /** Milliseconds "now", replaceable in tests. */
  now = () => Date.now();

  constructor(
    public gameId: PartyGameId,
    public code: string,
    public host: string,
    public players: string[]
  ) {}

  private fail(msg: string): never {
    throw new Error(msg);
  }

  private setStep(spec: StepSpec) {
    const r = this.round;
    if (spec.match < r.match || spec.step <= r.step || spec.match > r.match + 1) this.fail('That is not the next step');
    const users = spec.users ?? [];
    if (users.some((u) => !this.players.includes(u))) this.fail('Only players can take part');
    this.round = {
      ...r,
      match: spec.match,
      step: spec.step,
      kind: spec.kind,
      users,
      turn: spec.turn ?? null,
      data: spec.data ?? {},
      endsAt: spec.seconds ? new Date(this.now() + spec.seconds * 1000).toISOString() : null,
      version: r.version + 1,
    };
  }

  begin(user: string, settings: Record<string, any>, first: StepSpec) {
    if (user !== this.host) this.fail('Only the person who started the game can start it');
    if (this.players.length < 2) this.fail('Wait for at least one friend to join');
    if (this.gameId === 'spy' && this.players.length < 3) this.fail('Spy Among Us needs at least 3 players');
    this.round = { ...this.round, status: 'playing', settings };
    this.setStep(first);
  }

  join(user: string) {
    if (this.round.status === 'done') this.fail('That game is over');
    if (!this.players.includes(user)) this.players = [...this.players, user];
  }

  private expired() {
    return !!this.round.endsAt && this.now() >= Date.parse(this.round.endsAt);
  }

  advance(user: string, fm: number, fs: number, next: StepSpec): boolean {
    const r = this.round;
    if (!this.players.includes(user)) this.fail('You are not in that game');
    if (r.status !== 'playing' || r.match !== fm || r.step !== fs) return false;
    const complete = r.users.length > 0 && r.users.every((u) => this.rows.some((m) => m.match === r.match && m.step === r.step && m.user === u));
    if (!(complete || this.expired() || user === this.host || r.turn === user)) this.fail('Still waiting for others');
    this.setStep(next);
    return true;
  }

  move(user: string, kind: string, value: string | null = null, target: string | null = null, n: number | null = null) {
    const r = this.round;
    const g = this.gameId;
    if (!this.players.includes(user)) this.fail('You are not in that game');
    if (r.status !== 'playing') this.fail('That game is not on');
    if (!(KINDS[`${g}/${r.kind}`] ?? []).includes(kind)) this.fail('You can’t do that right now');
    if (!(r.users.includes(user) || r.turn === user || r.kind === 'reveal')) this.fail('It’s not your turn');
    if (r.endsAt && this.now() > Date.parse(r.endsAt) + 3000) this.fail('Time’s up');
    if (value && value.length > (kind === 'drawing' ? 30000 : 400)) this.fail('That’s too long');
    if (target && !this.players.includes(target)) this.fail('They are not in this game');
    if (target === user && ['vote', 'guess', 'pick', 'accept'].includes(kind)) this.fail('Not yourself!');
    const inStep = this.rows.filter((m) => m.match === r.match && m.step === r.step && m.user === user);
    if ((g === 'spy' || g === 'word-chain') && inStep.length) this.fail('Already locked in');
    if (kind !== 'hint' && inStep.some((m) => m.kind === kind && (m.target ?? '') === (target ?? ''))) this.fail('Already locked in');
    let num = n;
    let ms: number | null = null;
    if (g === 'spy') {
      if (!this.wordRows.some((w) => w.match === r.match && w.user === user && w.role !== 'moderator')) this.fail('You are not playing this game');
      if (this.rows.some((m) => m.match === r.match && m.user === user && m.kind === 'vote')) this.fail('You have already voted');
      if (kind === 'vote') {
        if (!target || !this.wordRows.some((w) => w.match === r.match && w.user === target && w.role !== 'moderator')) this.fail('Vote for someone playing');
        num = r.kind === 'clue2' ? 1 : r.kind === 'clue3' ? 2 : 3;
      }
    }
    if (g === 'word-chain') {
      if (kind === 'clue') {
        if (!target) this.fail('Who is the clue for?');
        const given = this.rows.filter((m) => m.match === r.match && m.kind === 'clue' && m.user === user && m.target === target).length;
        if (given >= 3) this.fail('That’s 3 clues already');
        num = given + 1;
      } else if (kind === 'lock') {
        num = this.rows.filter((m) => m.match === r.match && m.kind === 'clue' && m.target === user).length;
      }
    }
    if (g === 'fastest-finger') {
      const hints = this.rows.filter((m) => m.match === r.match && m.kind === 'hint').length;
      if (kind === 'hint') {
        if (r.turn !== user) this.fail('Only the hint giver gives hints');
        if (hints >= 10) this.fail('That’s 10 hints already');
        num = hints + 1;
      } else if (kind === 'guess') {
        if (user === r.turn) this.fail('You know the word!');
        if (!hints) this.fail('Wait for the first hint');
        num = hints;
        const last = Math.max(...this.rows.filter((m) => m.match === r.match && m.kind === 'hint').map((m) => Date.parse(m.at)));
        ms = Math.round(this.now() - last);
      }
    }
    if (kind === 'accept' && !this.rows.some((m) => m.match === r.match && m.kind === 'guess' && m.user === target && m.target === user)) {
      this.fail('Only the person who made it can accept a guess');
    }
    if (g === 'never' && kind === 'answer' && (!['have', 'never'].includes(value ?? '') || num === null || num < 0 || num > 15)) {
      this.fail('Pick an answer and a number');
    }
    this.rows.push({ id: this.nextId++, match: r.match, step: r.step, user, kind, target, value, num, ms, at: new Date(this.now()).toISOString() });
    this.round = { ...r, version: r.version + 1 };
  }

  spySetup(user: string, crowd: string | null, odd: string | null, spies: string[] | null, rand = Math.random) {
    const r = this.round;
    if (this.gameId !== 'spy' || r.status !== 'playing' || r.kind !== 'setup') this.fail('Not time to pick words');
    if (this.wordRows.some((w) => w.match === r.match)) this.fail('Words are already picked');
    if (crowd === null) {
      if (user !== this.host) this.fail('Only the host can deal Orbit’s words');
      const used = new Set(this.wordRows.map((w) => w.word));
      const fresh = SPY_PAIRS.filter(([a, b]) => !used.has(a) && !used.has(b));
      let [a, b] = (fresh.length ? fresh : SPY_PAIRS)[Math.floor(rand() * (fresh.length || SPY_PAIRS.length))];
      if (rand() < 0.5) [a, b] = [b, a];
      const spy = this.players[Math.floor(rand() * this.players.length)];
      for (const u of this.players) this.wordRows.push({ match: r.match, user: u, word: u === spy ? b : a, role: u === spy ? 'spy' : 'crowd' });
    } else {
      const c = crowd.trim();
      const o = (odd ?? '').trim();
      if (!c || !o || c.toLowerCase() === o.toLowerCase()) this.fail('Type two different words');
      if (!spies?.length || spies.includes(user) || spies.some((s) => !this.players.includes(s))) this.fail('Pick who gets the odd word');
      if (this.players.length - 1 - spies.length < 2) this.fail('At least two players need the main word');
      for (const u of this.players) {
        this.wordRows.push({
          match: r.match,
          user: u,
          word: u === user ? null : spies.includes(u) ? o : c,
          role: u === user ? 'moderator' : spies.includes(u) ? 'spy' : 'crowd',
        });
      }
    }
    const active = this.wordRows.filter((w) => w.match === r.match && w.role !== 'moderator').map((w) => w.user);
    this.setStep({
      match: r.match,
      step: r.step + 1,
      kind: 'clue1',
      users: active,
      seconds: Number(r.settings.timer) || null,
      data: { round: 1, base: r.step + 1 },
    });
  }

  end() {
    this.round = { ...this.round, status: 'done', version: this.round.version + 1 };
  }

  /** What one player may see (the same rules as party_state in the database). */
  state(viewer: string): PartyState {
    const r = this.round;
    const over = r.status === 'done';
    const matchOpen = (m: number) => m < r.match || (m === r.match && r.kind === 'reveal');
    const moves: PartyMove[] = this.rows.map((m) => {
      const rule = revealRule(this.gameId, m.kind);
      const ok =
        m.user === viewer ||
        over ||
        (rule === 'now'
          ? true
          : rule === 'step'
            ? m.match < r.match || (m.match === r.match && m.step < r.step)
            : rule === 'audience'
              ? m.target === viewer || matchOpen(m.match)
              : matchOpen(m.match));
      const anon = this.gameId === 'never' && m.kind === 'answer' && m.user !== viewer && r.settings?.names === 'hidden';
      return ok ? { ...m, hidden: false, value: anon ? null : m.value } : { ...m, hidden: true, target: null, value: null, num: null, ms: null };
    });
    const isMod = (m: number) => this.wordRows.some((w) => w.match === m && w.user === viewer && w.role === 'moderator');
    const words: PartyWord[] = this.wordRows
      .filter((w) => w.user === viewer || w.role === 'moderator' || over || matchOpen(w.match) || isMod(w.match))
      .map((w) => ({ ...w, role: over || matchOpen(w.match) || isMod(w.match) || w.role === 'moderator' ? w.role : null }));
    let prompt: string | null = null;
    if (this.gameId === 'story' && r.kind === 'write' && r.users.includes(viewer)) {
      const last = this.rows.filter((m) => m.match === r.match && m.kind === 'sentence').sort((a, b) => b.step - a.step)[0];
      prompt = last?.value ?? null;
    }
    let tally: PartyState['tally'];
    if (this.gameId === 'never') {
      tally = {};
      for (const m of this.rows) {
        if (m.kind !== 'answer' || !(over || m.match < r.match || (m.match === r.match && m.step < r.step))) continue;
        const t = (tally[String(m.match)] ??= { have: 0, total: 0 });
        t.total++;
        if (m.value === 'have') t.have++;
      }
    }
    return { round: { ...r }, moves, words, prompt, tally, clockOffset: 0 };
  }
}
