// Follows one party session: loads what you may see, keeps it fresh, and moves the game on when a step is
// over (everyone has moved, or the timer ran out). Every phone in the session does this; the database
// makes sure the move only happens once.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { LiveRound, UNKNOWN_MEMBER } from '../../state/types';
import { partyDef } from '../../party';
import { PartyCtx, PartyDef, PartyGameId, PartyState, StepSpec } from '../../party/types';
import { tr } from '../../lib/i18n';

export type PartyHandle = {
  def: PartyDef;
  round: LiveRound;
  ctx: PartyCtx;
  state: PartyState;
  me: string;
  isHost: boolean;
  joined: boolean;
  nameOf: (id: string | null | undefined) => string; // "You" for you
  realName: (id: string | null | undefined) => string; // for the chat
  /** Seconds left on the current step's timer (null: no timer). */
  secondsLeft: number | null;
  busy: boolean;
  move: (kind: string, value?: string | null, target?: string | null, num?: number | null) => Promise<boolean>;
  spySetup: (crowd: string | null, odd: string | null, spies: string[] | null) => Promise<boolean>;
  /** Host (or whose turn it is): move on now. */
  skip: () => Promise<void>;
  reload: () => void;
};

export function usePartySession(round: LiveRound): { handle: PartyHandle | null; begin: (settings: Record<string, unknown>) => Promise<boolean>; finish: () => Promise<void> } {
  const store = useStore();
  const { party, me, members, busy } = store;
  const def = partyDef(round.gameId as PartyGameId);
  const [state, setState] = useState<PartyState | null>(null);
  const alive = useRef(true);
  const loading = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    // One load at a time; if more changes arrive meanwhile, load once more after.
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        again.current = false;
        const st = await party.load(round.id);
        if (alive.current && st) setState(st);
      } while (again.current && alive.current);
    } finally {
      loading.current = false;
    }
  }, [party, round.id]);

  useEffect(() => {
    alive.current = true;
    load();
    const stop = party.watch(round.id, () => load());
    const poll = setInterval(load, 15_000); // in case a live update is missed
    return () => {
      alive.current = false;
      stop();
      clearInterval(poll);
    };
  }, [party, round.id, load]);

  // Players joining or the round starting/ending also come through the app's round list.
  const playersKey = round.players.map((p) => p.id).join(',') + round.status;
  useEffect(() => {
    load();
  }, [playersKey, load]);

  // A clock for the timer.
  const [now, setNow] = useState(Date.now());
  const ticking = !!state?.round.endsAt && state.round.status === 'playing';
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [ticking]);

  const ctx = useMemo<PartyCtx | null>(
    () =>
      state && {
        gameId: def.id,
        code: round.code,
        host: round.startedBy,
        players: round.players.map((p) => p.id),
        me: me.id,
        round: state.round,
        moves: state.moves,
        words: state.words,
        prompt: state.prompt,
        tally: state.tally,
      },
    [state, def.id, round.code, round.startedBy, round.players, me.id]
  );

  const serverNow = now + (state?.clockOffset ?? 0);
  const endsAt = state?.round.endsAt ? Date.parse(state.round.endsAt) : null;
  const secondsLeft = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - serverNow) / 1000));
  const expired = endsAt !== null && serverNow >= endsAt;

  // Move on when the step is over. Each step is tried once per phone (and again a little later if the
  // database said it isn't time yet, e.g. a clock difference).
  const tried = useRef('');
  useEffect(() => {
    if (!ctx || ctx.round.status !== 'playing') return;
    const k = ctx.round.kind;
    let next: StepSpec | null = null;
    if (k === 'reveal') next = expired ? def.nextMatch(ctx) : null;
    else if (k && (def.complete(ctx) || expired)) next = def.next(ctx);
    if (!next) return;
    const key = `${ctx.round.match}:${ctx.round.step}`;
    if (tried.current === key) return;
    tried.current = key;
    const from = { m: ctx.round.match, s: ctx.round.step };
    const go = next;
    setTimeout(
      async () => {
        const moved = await party.advance(round.id, from.m, from.s, go);
        if (!alive.current) return;
        load();
        if (!moved) setTimeout(() => tried.current === key && (tried.current = ''), 3000);
      },
      expired ? Math.random() * 700 : 200 + Math.random() * 500
    );
  }, [ctx, expired, def, party, round.id, load]);

  const nameOf = useCallback(
    (id: string | null | undefined) => (id === me.id ? tr('You') : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name),
    [members, me.id]
  );
  const realName = useCallback((id: string | null | undefined) => (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name, [members]);

  const begin = useCallback(
    async (settings: Record<string, unknown>) => {
      const lobby: PartyCtx = {
        gameId: def.id,
        code: round.code,
        host: round.startedBy,
        players: round.players.map((p) => p.id),
        me: me.id,
        round: { status: 'lobby', settings, match: 0, step: 0, kind: null, users: [], turn: null, data: {}, endsAt: null, version: 0 },
        moves: [],
        words: [],
        prompt: null,
      };
      const ok = await party.begin(round.id, settings, def.first(lobby));
      load();
      return ok;
    },
    [def, party, round, me.id, load]
  );

  // The host ends the session and posts the final standings (or the story) to the chat.
  const finish = useCallback(async () => {
    // Show "Game over" straight away; the database catches up a moment later.
    setState((s) => (s ? { ...s, round: { ...s.round, status: 'done' } } : s));
    await store.endRound(round.id);
    const st = await party.load(round.id);
    if (!st) return;
    setState(st);
    const final: PartyCtx = {
      gameId: def.id,
      code: round.code,
      host: round.startedBy,
      players: round.players.map((p) => p.id),
      me: me.id,
      round: { ...st.round, status: 'done' },
      moves: st.moves,
      words: st.words,
      prompt: null,
      tally: st.tally,
    };
    const text = def.summary(final, realName);
    if (text) store.sendMessage(text); // in the background
  }, [store, round, party, def, me.id, realName]);

  if (!state || !ctx) return { handle: null, begin, finish };
  const handle: PartyHandle = {
    def,
    round,
    ctx,
    state,
    me: me.id,
    isHost: round.startedBy === me.id,
    joined: round.players.some((p) => p.id === me.id),
    nameOf,
    realName,
    secondsLeft,
    busy,
    move: async (kind, value, target, num) => {
      const ok = await party.move(round.id, kind, value ?? null, target ?? null, num ?? null);
      load();
      return ok;
    },
    spySetup: async (crowd, odd, spies) => {
      const ok = await party.spySetup(round.id, crowd, odd, spies);
      load();
      return ok;
    },
    skip: async () => {
      const next = ctx.round.kind === 'reveal' ? def.nextMatch(ctx) : def.next(ctx);
      if (next) await party.advance(round.id, ctx.round.match, ctx.round.step, next);
      load();
    },
    reload: load,
  };
  return { handle, begin, finish };
}
