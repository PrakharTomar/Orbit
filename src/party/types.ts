// The shapes the party games work with. A "session" is one live round of a party game; it runs a series
// of matches (a Spy game, a Bluff question, a story...), each made of steps.

export type PartyGameId =
  | 'spy'
  | 'bluff'
  | 'draw-guess'
  | 'emoji-charades'
  | 'would-you-rather'
  | 'word-chain'
  | 'fastest-finger'
  | 'mind-meld'
  | 'story'
  | 'secret-majority'
  | 'likely'
  | 'never';

/** One move, as you're allowed to see it. Hidden moves show who moved and what kind, but not what. */
export type PartyMove = {
  id: number;
  match: number;
  step: number;
  user: string;
  kind: string;
  at: string;
  hidden: boolean;
  target: string | null;
  value: string | null;
  num: number | null;
  ms?: number | null; // Fastest Finger: how long after the latest hint a guess was locked
};

/** A Spy Among Us word. `role` is null while it's secret (your own word doesn't say if you're the spy). */
export type PartyWord = { match: number; user: string; word: string | null; role: 'crowd' | 'spy' | 'moderator' | null };

export type StepData = Record<string, string | number | boolean | null>;

/** Where the session is now. */
export type PartyRoundState = {
  status: 'lobby' | 'playing' | 'done';
  settings: Record<string, any>;
  match: number;
  step: number;
  kind: string | null;
  users: string[]; // who this step is waiting for
  turn: string | null; // whose turn it is
  data: StepData;
  endsAt: string | null; // when the timer runs out
  version: number;
};

export type PartyState = {
  round: PartyRoundState;
  moves: PartyMove[];
  words: PartyWord[];
  prompt: string | null; // One Sentence Story: the sentence before yours, when it's your turn
  tally?: Tally; // Never Have I Ever: per round, how many said "I have"
  clockOffset: number; // server time minus this phone's time, in ms
};

export type Tally = Record<string, { have: number; total: number }>;

/** The next step, as the app asks the database to move to it. */
export type StepSpec = {
  match: number;
  step: number;
  kind: string;
  users?: string[];
  seconds?: number | null;
  turn?: string | null;
  data?: StepData;
  notify?: boolean; // tell the people whose turn it is
};

/** Everything a game's rules need to decide what happens next. */
export type PartyCtx = {
  gameId: PartyGameId;
  code: string; // the session's code: seeds the questions so every phone agrees
  host: string | null;
  players: string[]; // in the order they joined
  me: string;
  round: PartyRoundState;
  moves: PartyMove[];
  words: PartyWord[];
  prompt: string | null;
  tally?: Tally;
};

export type SettingOption = { value: string | number | null; label: string };
export type Setting =
  | { key: string; label: string; type: 'choice'; options: SettingOption[]; default: string | number | null }
  | { key: string; label: string; type: 'number'; min: number; max: number; default: number }
  | { key: string; label: string; type: 'text'; placeholder: string; default: string; max: number; suggestions?: string[] };

export type PartyDef = {
  id: PartyGameId;
  name: string;
  emoji: string;
  tagline: string;
  howTo: string[]; // how to play, step by step
  scoring: string[]; // how points work (empty for games without points)
  minPlayers: number;
  settings: Setting[];
  /** The first step (the lobby is match 0, step 0). */
  first(ctx: PartyCtx): StepSpec;
  /** Whether the current step has everything it needs, so the app moves on straight away. */
  complete(ctx: PartyCtx): boolean;
  /** The step after the current one (when it's complete or its timer ran out). Null: the host decides. */
  next(ctx: PartyCtx): StepSpec | null;
  /** From a reveal: the next match, or null when the session has run its course. */
  nextMatch(ctx: PartyCtx): StepSpec | null;
  /** Points per player for one match (only called once that match is revealed). */
  scores?(ctx: PartyCtx, match: number): Record<string, number>;
  /** The line posted to the chat when the session ends (null for nothing). */
  summary(ctx: PartyCtx, nameOf: (id: string) => string): string | null;
};
