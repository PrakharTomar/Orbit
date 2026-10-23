// Runs the normal game screens inside a live round. It wraps the app's store and swaps the game parts:
// the game (its colour or prompts are picked from the round's code, so every phone agrees), the moves
// (only this round's, saved as 'live:<code>:<game>'), and the secrets. Everything else (members, chat,
// uploads) is the real store, so a move in a round is saved exactly like a daily one.
import React, { useMemo } from 'react';
import { gameOfTheDay, GameId, TodayGame } from '../lib/daily';
import { StoreContext, useStore } from './context';
import { deriveGame } from './gameDerive';
import { LiveRound, Store } from './types';

/** The game for a round: same rules as the daily game, settings seeded by the round's code. */
export function roundGame(round: Pick<LiveRound, 'code' | 'gameId'>): TodayGame {
  const g = gameOfTheDay(round.code, round.code, undefined, round.gameId as GameId);
  // Same Shot normally opens at 5 pm; in a round it's open as soon as you start.
  return g.id === 'same-shot' ? { ...g, opensAt: '00:00' } : g;
}

export function RoundStoreProvider({ round, children }: { round: LiveRound; children: React.ReactNode }) {
  const parent = useStore();
  const value = useMemo<Store>(() => {
    const prefix = `live:${round.code}:`;
    const game = roundGame(round);
    const derived = deriveGame(game, round.entries, parent.me.id);
    const revealed: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(parent.revealed)) if (k.startsWith(prefix)) revealed[k.slice(prefix.length)] = v;
    // Rounds don't give points, so "+10" is dropped from any success message.
    const calm = (t?: string) => t?.replace(/^\+\d+\s+/, '') || undefined;
    return {
      ...parent,
      liveRound: round,
      practice: false,
      gameState: {
        ...parent.gameState,
        game,
        ...derived,
        entries: round.entries,
        pickedBy: undefined,
        captionPhoto: parent.gameState.captionPhoto ?? parent.yesterday[0],
      },
      fillCell: async (index, uri) => {
        await parent.playEntry({ gameId: prefix + game.id, cell: index, photoUri: uri });
      },
      playValue: async (value) => {
        await parent.playEntry({ gameId: prefix + game.id, cell: 0, value });
      },
      playEntry: (input) => parent.playEntry({ ...input, gameId: prefix + input.gameId, toast: calm(input.toast) }),
      revealSecret: (gameId, authorId, day) => parent.revealSecret(prefix + gameId, authorId, day),
      revealed,
    };
  }, [parent, round]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
