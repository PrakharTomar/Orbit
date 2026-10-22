// All party games, in the order they appear on the Play tab.
import { spy } from './games/spy';
import { bluff, drawGuess, emojiCharades, fastestFinger, wordChain } from './games/guessing';
import { mindMeld, mostLikely, neverHaveIEver, secretMajority, story, wouldYouRather } from './games/group';
import { PartyDef, PartyGameId } from './types';

export const PARTY_DEFS: PartyDef[] = [
  spy,
  mostLikely,
  neverHaveIEver,
  mindMeld,
  secretMajority,
  wordChain,
  fastestFinger,
  story,
  bluff,
  drawGuess,
  emojiCharades,
  wouldYouRather,
];

export const isPartyGame = (id: string): id is PartyGameId => PARTY_DEFS.some((d) => d.id === id);
export const partyDef = (id: PartyGameId): PartyDef => PARTY_DEFS.find((d) => d.id === id)!;

export * from './types';
