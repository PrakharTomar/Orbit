// Live rounds: play any game together, any time.
//   RoundCard   the card in the chat ("Kabir started Color Hunt · Join") and on the Play tab.
//   RoundSheet  the full-screen round: lobby → playing (the real game) → done, with results.
// Grid games (Color Hunt, Photo Bingo): when you tap "I'm done", your 3×3 grid is turned into one
// picture and posted to the chat, where anyone can save or share it.
import React, { useEffect, useRef, useState } from 'react';
import { Image, ImageSourcePropType, Platform, Pressable, ScrollView, StyleSheet, Text, View, ViewInstance } from 'react-native';
import { Modal } from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { useStore } from '../state/store';
import { RoundStoreProvider, roundGame } from '../state/roundStore';
import { RoundResults } from './RoundResults';
import { LiveRound, UNKNOWN_MEMBER } from '../state/types';
import { gameName, huntColorOf, isGridGame } from '../lib/daily';
import { shareImage } from '../lib/sharePhoto';
import { tr } from '../lib/i18n';
import { colors, fonts, onBright, outline, type } from '../theme';
import { Avatar, Button, Chip } from './ui';
import { GameCard } from './GameCard';
import { ToastBanner } from './Chrome';
import { ErrorBoundary } from './ErrorBoundary';
import { PartyRound } from './party/PartyRound';
import { isPartyGame, partyDef } from '../party';

const STATUS = {
  lobby: { label: () => tr('Waiting to start'), color: colors.sun },
  playing: { label: () => tr('Playing now'), color: colors.mint },
  done: { label: () => tr('Game over'), color: colors.card },
};

/** The round's card in the chat and on the Play tab. */
export function RoundCard({ roundId }: { roundId: string }) {
  const { rounds, me, members, joinRound, busy } = useStore();
  const [open, setOpen] = useState(false);
  const r = rounds.find((x) => x.id === roundId);
  if (!r) {
    return (
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Text style={type.small}>{tr('🎮 A group game (ended)')}</Text>
      </View>
    );
  }
  const name = (id: string | null) => (id === me.id ? tr('You') : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const joined = r.players.some((p) => p.id === me.id);
  const s = STATUS[r.status];
  const action = joined ? (r.status === 'done' ? tr('See results') : tr('Open')) : r.status === 'done' ? tr('See results') : tr('Join');
  return (
    <View style={[styles.card, { backgroundColor: colors.tintLilac }]}>
      <View style={styles.row}>
        <Text style={styles.kicker}>{isPartyGame(r.gameId) ? tr('🎉 Party game') : tr('🎮 Group game')}</Text>
        <Chip label={s.label()} color={s.color} />
      </View>
      <Text style={type.heading}>{roundName(r.gameId)}</Text>
      <Text style={type.small}>{tr('Started by {0}', name(r.startedBy))}</Text>
      <View style={[styles.row, { marginTop: 8 }]}>
        <View style={styles.faces}>
          {r.players.slice(0, 8).map((p, i) => (
            <View key={p.id} style={{ marginLeft: i ? -8 : 0 }}>
              <Avatar member={members.find((m) => m.id === p.id) ?? UNKNOWN_MEMBER} size={28} />
            </View>
          ))}
          <Text style={[type.small, { marginLeft: 8 }]}>{tr('{0} in', r.players.length)}</Text>
        </View>
        <Button
          label={action}
          small
          disabled={busy}
          onPress={async () => {
            if (!joined && r.status !== 'done') await joinRound(r.id);
            setOpen(true);
          }}
        />
      </View>
      {open && <RoundSheet roundId={r.id} onClose={() => setOpen(false)} />}
    </View>
  );
}

/** A round's game name ("🕵️ Spy Among Us" for party games). */
export function roundName(gameId: LiveRound['gameId']): string {
  if (isPartyGame(gameId)) {
    const d = partyDef(gameId);
    return `${d.emoji} ${d.name}`;
  }
  return gameName(gameId);
}

/** The round itself, full screen. */
export function RoundSheet({ roundId, onClose }: { roundId: string; onClose: () => void }) {
  const parent = useStore();
  const round = parent.rounds.find((x) => x.id === roundId);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        {round && isPartyGame(round.gameId) ? (
          <ErrorBoundary local onClose={onClose}>
            <PartyRound round={round} onClose={onClose} />
          </ErrorBoundary>
        ) : round ? (
          <ErrorBoundary local onClose={onClose}>
            <RoundStoreProvider round={round}>
              <RoundBody round={round} onClose={onClose} />
            </RoundStoreProvider>
          </ErrorBoundary>
        ) : (
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={type.body}>{tr('This game has ended.')}</Text>
            <Button label={tr('Close')} onPress={onClose} />
          </View>
        )}
        <ToastBanner toast={parent.toast} />
      </SafeAreaView>
    </Modal>
  );
}

function RoundBody({ round, onClose }: { round: LiveRound; onClose: () => void }) {
  const { me, members, busy, joinRound, beginRound, finishMyRound, endRound, sendPhoto, sendMessage, gameState } = useStore();
  const game = roundGame(round);
  const joined = round.players.some((p) => p.id === me.id);
  const starter = round.startedBy === me.id;
  const myDone = round.players.find((p) => p.id === me.id)?.doneAt != null;
  const grid = isGridGame(round.gameId);
  const filled = gameState.myCells.filter(Boolean).length;
  const memberOf = (id: string | null) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const shot = useRef<ViewInstance>(null);
  const [posting, setPosting] = useState(false);

  // When the round ends, the person who started it posts the result to the chat (once).
  const wasDone = useRef(round.status === 'done');
  useEffect(() => {
    if (round.status === 'done' && !wasDone.current && starter) {
      const text = roundSummary(round, game, (id) => memberOf(id).name);
      if (text) sendMessage(text);
    }
    wasDone.current = round.status === 'done';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.status]);

  async function imDone() {
    if (grid && filled > 0) {
      setPosting(true);
      try {
        if (Platform.OS !== 'web' && shot.current) {
          const uri = await captureRef(shot.current, { format: 'jpg', quality: 0.9, result: 'tmpfile' });
          await sendPhoto(
            uri,
            gridCaption(
              game,
              ownerName(me.name),
              huntColorOf(
                game,
                members.map((m) => m.id),
                me.id
              ).name
            )
          );
        }
      } catch {
        // If the picture can't be made, the round still finishes.
      }
      setPosting(false);
    }
    await finishMyRound(round.id);
  }

  async function saveGrid() {
    if (!shot.current || Platform.OS === 'web') return;
    try {
      const uri = await captureRef(shot.current, { format: 'jpg', quality: 0.9, result: 'tmpfile' });
      await shareImage(uri);
    } catch {
      // nothing to do
    }
  }

  const s = STATUS[round.status];
  return (
    <>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={type.small}>{tr('Group game')}</Text>
          <Text style={type.title}>{game.name}</Text>
        </View>
        <Chip label={s.label()} color={s.color} />
        <Button label={tr('Close')} small variant="secondary" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={styles.players}>
          {round.players.map((p) => (
            <View key={p.id} style={styles.player}>
              <Avatar member={memberOf(p.id)} size={34} />
              <Text style={styles.playerName} numberOfLines={1}>
                {p.id === me.id ? tr('You') : memberOf(p.id).name}
              </Text>
              {p.doneAt && <Text style={styles.tick}>✓</Text>}
            </View>
          ))}
        </View>

        {round.status === 'lobby' && (
          <View style={styles.box}>
            <Text style={type.heading}>{tr('Waiting for friends to join')}</Text>
            <Text style={type.body}>
              {starter
                ? tr('Everyone got a notification. Start when your people are in ({0} so far).', round.players.length)
                : joined
                  ? tr('You’re in! {0} will start the game soon.', memberOf(round.startedBy).name)
                  : tr('{0} started this. Join to play.', memberOf(round.startedBy).name)}
            </Text>
            {starter ? (
              <Button
                label={tr('Start game')}
                disabled={busy || round.players.length < 2}
                onPress={() => beginRound(round.id)}
                style={{ marginTop: 8 }}
              />
            ) : (
              !joined && <Button label={tr('Join')} disabled={busy} onPress={() => joinRound(round.id)} style={{ marginTop: 8 }} />
            )}
            {starter && round.players.length < 2 && <Text style={type.small}>{tr('You need at least one friend to start.')}</Text>}
          </View>
        )}

        {round.status !== 'lobby' && !joined && round.status === 'playing' && (
          <View style={styles.box}>
            <Text style={type.body}>{tr('This game has started. You can still jump in.')}</Text>
            <Button label={tr('Join')} disabled={busy} onPress={() => joinRound(round.id)} style={{ marginTop: 8 }} />
          </View>
        )}

        {/* Once it's over: everyone's results (tap a name to see what they did). */}
        {round.status === 'done' && <RoundResults round={round} />}
        {round.status === 'playing' && joined && <GameCard />}

        {round.status === 'playing' && joined && (
          <View style={styles.box}>
            {myDone ? (
              <Text style={type.body}>{tr('You’re done! Waiting for the others to finish.')}</Text>
            ) : (
              <>
                <Text style={type.small}>
                  {grid
                    ? tr('Happy with your grid? Tap Done and it goes to the chat as one picture.')
                    : tr('Played everything you want to? Tap Done.')}
                </Text>
                <Button
                  label={posting ? tr('Posting your grid…') : tr('I’m done')}
                  disabled={busy || posting || (grid && filled === 0)}
                  onPress={imDone}
                  style={{ marginTop: 8 }}
                />
              </>
            )}
            {starter && (
              <Pressable onPress={() => endRound(round.id)} accessibilityRole="button" style={{ marginTop: 10 }}>
                <Text style={styles.link}>{tr('End the game for everyone')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {grid && joined && filled > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={type.bodyStrong}>{tr('Your grid')}</Text>
            <GridPicture
              ref={shot}
              title={gridCaption(
                game,
                ownerName(me.name),
                huntColorOf(
                  game,
                  members.map((m) => m.id),
                  me.id
                ).name
              )}
              cells={gameState.myCells}
              accent={
                game.id === 'color-hunt'
                  ? huntColorOf(
                      game,
                      members.map((m) => m.id),
                      me.id
                    ).hex
                  : colors.violet
              }
            />
            {Platform.OS !== 'web' && <Button label={tr('Save / share grid')} small variant="secondary" onPress={saveGrid} />}
          </View>
        )}
      </ScrollView>
    </>
  );
}

// The demo user is called "You", which would read "You’s Color Hunt".
const ownerName = (name: string): string | null => (name === 'You' || name === tr('You') ? null : name);

/** "🎨 Riya’s Color Hunt: red" (or "My Color Hunt" without a name) */
function gridCaption(game: ReturnType<typeof roundGame>, who: string | null, color: string) {
  if (game.id === 'color-hunt') return who ? tr('🎨 {0}’s Color Hunt: {1}', who, color) : tr('🎨 My Color Hunt: {0}', color);
  if (game.id === 'alphabet-live') return who ? tr('🔤 {0}’s Alphabet Hunt', who) : tr('🔤 My Alphabet Hunt');
  return who ? tr('🧩 {0}’s Photo Bingo', who) : tr('🧩 My Photo Bingo');
}

/** The 3×3 grid as one picture (what gets posted to the chat). */
export const GridPicture = React.forwardRef<ViewInstance, { title: string; cells: (ImageSourcePropType | null)[]; accent: string }>(
  function GridPicture({ title, cells, accent }, ref) {
    return (
      <View ref={ref} collapsable={false} style={[styles.picture, { borderColor: colors.ink }]}>
        <View style={[styles.pictureBand, { backgroundColor: accent }]}>
          <Text style={styles.pictureTitle}>{title}</Text>
        </View>
        <View style={styles.pictureGrid}>
          {cells.map((c, i) => (
            <View key={i} style={styles.pictureCell}>
              {c ? <Image source={c} style={{ width: '100%', height: '100%' }} /> : <View style={{ flex: 1, backgroundColor: colors.paper }} />}
            </View>
          ))}
        </View>
        <Text style={styles.pictureFoot}>Orbit</Text>
      </View>
    );
  }
);

/** A one-line result posted to the chat when a round ends (vote games); null for others. */
export function roundSummary(round: LiveRound, game: ReturnType<typeof roundGame>, nameOf: (id: string) => string): string | null {
  const tally = (gameId: string) => {
    const t = new Map<string, number>();
    for (const e of round.entries) if (e.gameId === gameId && e.value) t.set(e.value, (t.get(e.value) ?? 0) + 1);
    return [...t.entries()].sort((a, b) => b[1] - a[1]);
  };
  if (game.id === 'most-likely') {
    const top = tally('most-likely')[0];
    return top ? tr('🏆 {0} {1}: {2} ({3} votes)', game.name, game.prompt, nameOf(top[0]), top[1]) : null;
  }
  if (game.id === 'caption-it') {
    const top = tally('caption-it:vote')[0];
    const caption = top && round.entries.find((e) => e.gameId === 'caption-it' && e.memberId === top[0])?.value;
    return top && caption ? tr('🏆 Best caption: “{0}” by {1}', caption, nameOf(top[0])) : null;
  }
  if (game.id === 'same-shot') {
    const top = tally('same-shot:vote')[0];
    return top ? tr('🏆 Same Shot winner: {0} ({1} votes)', nameOf(top[0]), top[1]) : null;
  }
  if (isGridGame(game.id)) return null; // each player's grid is already in the chat
  return tr('🎮 {0} is over! Tap the card to see how everyone did.', game.name);
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 14, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  faces: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  modal: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 480, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  players: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  player: { alignItems: 'center', width: 58 },
  playerName: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.ink, marginTop: 2 },
  tick: { position: 'absolute', top: -4, right: 6, fontFamily: fonts.bodyBold, fontSize: 14, color: colors.mint },
  box: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, padding: 14, gap: 4 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.danger, textDecorationLine: 'underline' },
  picture: { width: 300, alignSelf: 'center', backgroundColor: '#FFFFFF', borderWidth: 3, borderRadius: 18, overflow: 'hidden' },
  pictureBand: { paddingVertical: 10, paddingHorizontal: 12 },
  pictureTitle: { fontFamily: fonts.display, fontSize: 18, color: onBright },
  pictureGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  pictureCell: { width: '33.333%', aspectRatio: 1, padding: 3 },
  pictureFoot: { fontFamily: fonts.display, fontSize: 13, color: '#1A1446', textAlign: 'right', paddingHorizontal: 10, paddingBottom: 6 },
});
