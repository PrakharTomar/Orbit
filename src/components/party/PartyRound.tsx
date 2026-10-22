// A party game session, full screen: the lobby (how to play, who's in, the host's settings), then the game
// with its timer, who has moved, the leaderboard and the host's controls, then the final results.
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../../state/store';
import { LiveRound, UNKNOWN_MEMBER } from '../../state/types';
import { partyDef } from '../../party';
import { defaults } from '../../party/games/common';
import { PartyGameId, PartyDef, Setting } from '../../party/types';
import { tr } from '../../lib/i18n';
import { colors, fonts, onBright, type } from '../../theme';
import { Avatar, Button } from '../ui';
import { Countdown, HowTo, Leaderboard, Panel, PlayerStrip, ScrollLock, Waiting } from './kit';
import { PartyHandle, usePartySession } from './usePartySession';
import { SpyGame } from './games/SpyGame';
import { BluffGame } from './games/BluffGame';
import { MakeGuessGame } from './games/MakeGuessGame';
import { FastestFingerGame, WordChainGame } from './games/ChainGames';
import { MindMeldGame, MostLikelyGame, NeverGame, SecretMajorityGame, WouldYouRatherGame } from './games/GroupGames';
import { StoryGame } from './games/StoryGame';

const STEP_LABEL: Record<string, string> = {
  setup: 'Picking the words',
  clue1: 'Clue round 1 of 3',
  clue2: 'Clue round 2 of 3',
  clue3: 'Clue round 3 of 3',
  vote: 'Final vote',
  pick: 'Pick one',
  draw: 'Drawing',
  make: 'Making yours',
  guess: 'Guessing',
  answer: 'Answering',
  start: 'Picking the first word',
  clue: 'Clue time',
  hints: 'Hints',
  word: 'Picking a word',
  prompt: 'Writing the prompt',
  question: 'Writing the question',
  predict: 'Predicting',
  reveal: 'The reveal',
};

function stepLabel(def: PartyDef, kind: string | null): string {
  if (!kind) return '';
  if (kind === 'write') return def.id === 'story' ? tr('Writing') : tr('Write a fake');
  if (kind === 'pick' && def.id === 'bluff') return tr('Find the truth');
  if (kind === 'vote' && def.id === 'likely') return tr('Voting');
  return tr(STEP_LABEL[kind] ?? kind);
}

function matchLabel(def: PartyDef, h: PartyHandle): string {
  const m = h.ctx.round.match;
  const total = Number(h.ctx.round.settings?.rounds) || 0;
  if (def.id === 'spy') return tr('Game {0}', m);
  if (def.id === 'story') return tr('Story {0}', m);
  if (def.id === 'would-you-rather') return tr('Question {0} of {1}', m, total || 8);
  if (def.id === 'likely') return tr('Question {0} of {1}', m, total || 10);
  if (def.id === 'word-chain') return tr('Chain {0}', m);
  return total ? tr('Round {0} of {1}', m, total) : tr('Round {0}', m);
}

function GameArea({ h }: { h: PartyHandle }) {
  switch (h.def.id) {
    case 'spy':
      return <SpyGame h={h} />;
    case 'bluff':
      return <BluffGame h={h} />;
    case 'draw-guess':
      return <MakeGuessGame h={h} mode="draw" />;
    case 'emoji-charades':
      return <MakeGuessGame h={h} mode="charades" />;
    case 'word-chain':
      return <WordChainGame h={h} />;
    case 'fastest-finger':
      return <FastestFingerGame h={h} />;
    case 'mind-meld':
      return <MindMeldGame h={h} />;
    case 'secret-majority':
      return <SecretMajorityGame h={h} />;
    case 'would-you-rather':
      return <WouldYouRatherGame h={h} />;
    case 'story':
      return <StoryGame h={h} />;
    case 'likely':
      return <MostLikelyGame h={h} />;
    case 'never':
      return <NeverGame h={h} />;
  }
}

export function PartyRound({ round, onClose }: { round: LiveRound; onClose: () => void }) {
  const def = partyDef(round.gameId as PartyGameId);
  const { handle: h, begin, finish } = usePartySession(round);
  const [scrollOn, setScrollOn] = useState(true);
  const [settings, setSettings] = useState<Record<string, any>>(() => defaults(def.settings));
  const status = h?.ctx.round.status ?? round.status;
  const chip = status === 'lobby' ? { label: tr('Waiting to start'), color: colors.sun } : status === 'playing' ? { label: tr('Playing now'), color: colors.mint } : { label: tr('Game over'), color: colors.card };

  return (
    <>
      <View style={styles.head}>
        <Text style={styles.emoji}>{def.emoji}</Text>
        <View style={{ flex: 1 }}>
          <View style={styles.subRow}>
            <View style={[styles.dot, { backgroundColor: chip.color }]} />
            <Text style={type.small}>{chip.label}</Text>
          </View>
          <Text style={[type.title, { fontSize: 21, lineHeight: 25 }]} numberOfLines={2}>
            {def.name}
          </Text>
        </View>
        <Button label={tr('Close')} small variant="secondary" onPress={onClose} />
      </View>
      <ScrollLock.Provider value={(locked) => setScrollOn(!locked)}>
        <ScrollView scrollEnabled={scrollOn} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          {status === 'lobby' ? (
            <Lobby def={def} round={round} settings={settings} setSettings={setSettings} />
          ) : h && h.ctx.round.match === 0 ? (
            <Waiting text={tr('This game was cancelled before it started.')} />
          ) : h ? (
            <Playing h={h} finish={finish} />
          ) : (
            <Waiting text={tr('Loading the game…')} />
          )}
        </ScrollView>
      </ScrollLock.Provider>
      {status === 'lobby' && <LobbyActions def={def} round={round} onStart={() => begin(settings)} />}
      {h && status === 'playing' && h.ctx.round.kind === 'reveal' && <RevealActions h={h} finish={finish} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------

function Lobby({
  def,
  round,
  settings,
  setSettings,
}: {
  def: PartyDef;
  round: LiveRound;
  settings: Record<string, any>;
  setSettings: (s: Record<string, any>) => void;
}) {
  const { me, members, endRound } = useStore();
  const host = round.startedBy === me.id;
  const enough = round.players.length >= def.minPlayers;
  const hostName = (members.find((m) => m.id === round.startedBy) ?? UNKNOWN_MEMBER).name;
  return (
    <View style={{ gap: 14 }}>
      <Text style={[type.body, { fontFamily: fonts.bodyMedium }]}>{tr(def.tagline)}</Text>
      <Panel>
        <Text style={type.heading}>{tr('Who’s in ({0})', round.players.length)}</Text>
        <View style={styles.people}>
          {round.players.map((p) => {
            const m = members.find((x) => x.id === p.id) ?? UNKNOWN_MEMBER;
            return (
              <View key={p.id} style={styles.person}>
                <Avatar member={m} size={38} />
                <Text style={styles.personName} numberOfLines={1}>
                  {p.id === me.id ? tr('You') : m.name}
                </Text>
              </View>
            );
          })}
        </View>
        <Text style={type.small}>
          {enough ? tr('Friends can still join from the chat card.') : tr('Needs at least {0} players. Everyone got a notification to join.', def.minPlayers)}
        </Text>
      </Panel>
      {def.settings.length > 0 && (
        <Panel>
          <Text style={type.heading}>{tr('Settings')}</Text>
          {host ? (
            <SettingsForm settings={def.settings} value={settings} onChange={setSettings} />
          ) : (
            <Text style={type.body}>{tr('{0} is choosing the settings.', hostName)}</Text>
          )}
        </Panel>
      )}
      <HowTo def={def} />
      {host && (
        <Pressable onPress={() => endRound(round.id)} accessibilityRole="button">
          <Text style={styles.link}>{tr('Cancel this game')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Pinned under a reveal: the host carries on (or finishes); everyone else sees who they're waiting for. */
function RevealActions({ h, finish }: { h: PartyHandle; finish: () => Promise<void> }) {
  const { busy } = useStore();
  const hasNext = !!h.def.nextMatch(h.ctx);
  const scored = !!h.def.scores;
  if (!h.isHost) {
    if (h.def.id === 'would-you-rather' || h.def.id === 'likely') return null;
    return (
      <View style={styles.footer}>
        <Waiting text={tr('Waiting for {0} to carry on…', h.nameOf(h.round.startedBy))} />
      </View>
    );
  }
  const nextLabel =
    h.def.id === 'story'
      ? tr('Write another story')
      : h.def.id === 'would-you-rather' || h.def.id === 'likely'
        ? tr('Next question')
        : h.def.id === 'spy'
          ? tr('Next game')
          : tr('Next round');
  return (
    <View style={[styles.footer, styles.footerRow]}>
      <Button label={scored ? tr('Finish & post') : tr('Finish')} variant={hasNext ? 'secondary' : 'primary'} onPress={finish} disabled={busy} style={{ flex: 1 }} />
      {hasNext && <Button label={nextLabel} onPress={h.skip} disabled={busy} style={{ flex: 1.3 }} />}
    </View>
  );
}

/** Pinned under the lobby, so Start / Join is always in reach. */
function LobbyActions({ def, round, onStart }: { def: PartyDef; round: LiveRound; onStart: () => void }) {
  const { me, members, joinRound, busy } = useStore();
  const host = round.startedBy === me.id;
  const joined = round.players.some((p) => p.id === me.id);
  const enough = round.players.length >= def.minPlayers;
  const hostName = (members.find((m) => m.id === round.startedBy) ?? UNKNOWN_MEMBER).name;
  return (
    <View style={styles.footer}>
      {host ? (
        <Button label={enough ? tr('Start game') : tr('Need {0} players to start', def.minPlayers)} disabled={!enough || busy} onPress={onStart} />
      ) : joined ? (
        <Waiting text={tr('You’re in! {0} will start the game soon.', hostName)} />
      ) : (
        <Button label={tr('Join')} disabled={busy} onPress={() => joinRound(round.id)} />
      )}
    </View>
  );
}

function SettingsForm({ settings, value, onChange }: { settings: Setting[]; value: Record<string, any>; onChange: (v: Record<string, any>) => void }) {
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <View style={{ gap: 12 }}>
      {settings.map((s) => (
        <View key={s.key} style={{ gap: 6 }}>
          <Text style={type.bodyStrong}>{tr(s.label)}</Text>
          {s.type === 'choice' && (
            <View style={styles.chips}>
              {s.options.map((o) => (
                <Pill key={String(o.value)} label={tr(o.label)} on={value[s.key] === o.value} onPress={() => set(s.key, o.value)} />
              ))}
            </View>
          )}
          {s.type === 'number' && (
            <View style={styles.chips}>
              {[3, 5, 7, 10].filter((n) => n >= s.min && n <= s.max).map((n) => (
                <Pill key={n} label={String(n)} on={value[s.key] === n} onPress={() => set(s.key, n)} />
              ))}
              <View style={styles.stepper}>
                <Pill label="−" on={false} onPress={() => set(s.key, Math.max(s.min, Number(value[s.key]) - 1))} />
                <Text style={styles.stepValue}>{value[s.key]}</Text>
                <Pill label="+" on={false} onPress={() => set(s.key, Math.min(s.max, Number(value[s.key]) + 1))} />
              </View>
            </View>
          )}
          {s.type === 'text' && (
            <>
              <TextInput
                value={value[s.key] ?? ''}
                onChangeText={(t) => set(s.key, t)}
                maxLength={s.max}
                placeholder={tr(s.placeholder)}
                placeholderTextColor={colors.inkSoft}
                style={styles.input}
              />
              {s.suggestions && (
                <View style={styles.chips}>
                  {s.suggestions.map((x) => (
                    <Pill key={x} label={tr(x)} on={value[s.key] === x} onPress={() => set(s.key, value[s.key] === x ? '' : x)} />
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      ))}
    </View>
  );
}

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.pill, on && { backgroundColor: colors.sun }]}>
      <Text style={[styles.pillText, on && { color: onBright }]}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Playing and done
// ---------------------------------------------------------------------------

function Playing({ h, finish }: { h: PartyHandle; finish: () => Promise<void> }) {
  const { joinRound, busy } = useStore();
  const r = h.ctx.round;
  const done = r.status === 'done';
  const reveal = r.kind === 'reveal';
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [rules, setRules] = useState(false);
  const scored = !!h.def.scores;
  const canSkip = !reveal && !done && r.kind !== 'setup' && !!h.def.next(h.ctx);

  // The timer bar's full length: the most seconds seen for this step.
  const total = useRef({ key: '', max: 0 });
  const key = `${r.match}:${r.step}`;
  if (total.current.key !== key) total.current = { key, max: 0 };
  if (h.secondsLeft !== null) total.current.max = Math.max(total.current.max, h.secondsLeft);

  return (
    <View style={{ gap: 14 }}>
      {!done && (
        <Panel tint={colors.tintLilac}>
          <View style={styles.statusRow}>
            <Text style={styles.matchLabel}>{matchLabel(h.def, h)}</Text>
            <Text style={styles.stepLabel}>{stepLabel(h.def, r.kind)}</Text>
          </View>
          <Countdown secondsLeft={h.secondsLeft} total={total.current.max || null} />
          <PlayerStrip h={h} />
        </Panel>
      )}
      {done && (
        <Panel tint={colors.tintMint}>
          <Text style={type.title}>{tr('Game over!')}</Text>
          <Text style={type.body}>{scored ? tr('Final scores below. The results are in the chat.') : tr('Thanks for playing!')}</Text>
        </Panel>
      )}

      {!h.joined && !done && (
        <Panel>
          <Text style={type.body}>{tr('This game is on. Jump in: you’ll play from the next step.')}</Text>
          <Button label={tr('Join')} disabled={busy} onPress={() => joinRound(h.round.id)} />
        </Panel>
      )}

      <GameArea h={h} />

      {scored && (r.match > 1 || reveal || done) && <Leaderboard h={h} title={done ? tr('Final scores') : tr('Leaderboard')} highlight={reveal ? r.match : undefined} />}

      {!done && (
        <View style={{ gap: 10 }}>
          <Pressable onPress={() => setRules((x) => !x)} accessibilityRole="button">
            <Text style={styles.softLink}>{rules ? tr('Hide how to play') : tr('How to play')}</Text>
          </Pressable>
          {rules && <HowTo def={h.def} />}
          {h.isHost && (
            <View style={styles.hostRow}>
              {canSkip && (
                <Pressable onPress={h.skip} accessibilityRole="button" style={styles.hostBtn}>
                  <Text style={styles.hostText}>{tr('Skip ahead')}</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => (confirmEnd ? finish() : setConfirmEnd(true))}
                accessibilityRole="button"
                style={[styles.hostBtn, confirmEnd && { backgroundColor: colors.tintRed }]}
              >
                <Text style={[styles.hostText, { color: colors.danger }]}>{confirmEnd ? tr('Tap again to end the game') : tr('End game')}</Text>
              </Pressable>
            </View>
          )}
          {h.isHost && canSkip && <Text style={type.small}>{tr('Skip ahead moves on without whoever hasn’t answered yet.')}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  emoji: { fontSize: 30 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: colors.ink },
  page: { padding: 16, paddingBottom: 48, gap: 14 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  person: { alignItems: 'center', width: 58 },
  personName: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.ink, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  pill: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepValue: { fontFamily: fonts.display, fontSize: 20, color: colors.ink, minWidth: 28, textAlign: 'center' },
  input: {
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: 2, borderTopColor: colors.line, backgroundColor: colors.paper },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.danger, textDecorationLine: 'underline', textAlign: 'center' },
  softLink: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  matchLabel: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  stepLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  hostRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  hostBtn: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  hostText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
