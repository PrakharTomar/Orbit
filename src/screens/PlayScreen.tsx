// Play: today's game and how everyone is doing, this week's game, pledges, and every game to try.
import React, { useRef, useState } from 'react';
import { useKeyboardScroll } from '../lib/useKeyboardScroll';
import { useScrollTopOnVisit } from '../lib/tabVisit';
import { ScrollView, ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { Modal } from '../components/AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Chip, SectionTitle } from '../components/ui';
import { PledgesSection } from '../components/Pledges';
import { RoundCard, RoundSheet } from '../components/LiveRound';
import { GameCard, WeeklyCard } from '../components/GameCard';
import { gameDescription } from '../components/games/shared';
import { ToastBanner } from '../components/Chrome';
import { useStore } from '../state/store';
import { SampleStoreProvider } from '../state/sampleStore';
import { hasPlayed } from '../state/gameDerive';
import { GAME_LIBRARY, GameId, huntColorOf, isGridGame, WeeklyGameId } from '../lib/daily';
import { colors, fonts, outline, sticker, type } from '../theme';
import { tr } from '../lib/i18n';
import { PARTY_DEFS } from '../party';
import { PartyDef } from '../party/types';
import { HowTo } from '../components/party/kit';
import { spot, useTourScroll } from '../tour/spots';

const TILE_TINTS = [colors.tintPeach, colors.tintLilac, colors.tintMint, colors.tintPink, colors.tintSky, colors.tintCream];

type PracticeGame = { id: GameId | WeeklyGameId; name: string; weekly: boolean };

export function PlayScreen({ onPlay }: { onPlay: () => void }) {
  const scroll = useRef<ScrollViewInstance>(null);
  useScrollTopOnVisit(scroll);
  const offset = useRef(0);
  const keyboardRoom = useKeyboardScroll(scroll, offset); // room for the keyboard under a text box
  useTourScroll('play', scroll, offset);
  const { members, me, gameState, rounds, startRound } = useStore();
  const [openRound, setOpenRound] = useState<string | null>(null);
  const live = rounds.filter((r) => r.status !== 'done');
  const { game, progress } = gameState;
  const grid = isGridGame(game.id);
  const [practice, setPractice] = useState<PracticeGame | null>(null);
  const [rules, setRules] = useState<PartyDef | null>(null);
  // Only the tile you tapped shows it's starting (the others stay as they are).
  const [starting, setStarting] = useState<string | null>(null);
  async function start(gameId: Parameters<typeof startRound>[0], tile: string = gameId) {
    if (starting) return; // one at a time
    setStarting(tile);
    try {
      const id = await startRound(gameId);
      if (id) setOpenRound(id);
    } finally {
      setStarting(null);
    }
  }
  const rows = members.map((m) => ({ m, n: progress[m.id] ?? 0 })).sort((a, b) => b.n - a.n);
  const myDone = hasPlayed(game, progress, me.id);

  return (
    <ScrollView ref={scroll} onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Text style={type.hero}>{tr('Play')}</Text>

      {live.length > 0 && (
        <View style={{ marginTop: 16, gap: 10 }}>
          <SectionTitle title={tr('Playing now')} />
          {live.map((r) => (
            <RoundCard key={r.id} roundId={r.id} />
          ))}
        </View>
      )}

      <View ref={spot('play.today')} collapsable={false} style={[styles.today, sticker(5)]}>
        <Text style={type.small}>{tr('Game of the day, picked at 8 am')}</Text>
        <Text style={type.title}>{game.name}</Text>
        <Text style={[type.body, { marginTop: 2 }]}>{tr('{0} Everyone plays before midnight.', gameDescription(game, huntColorOf(game, members.map((m) => m.id), me.id).name))}</Text>
        <View style={{ gap: 8, marginTop: 14 }}>
          {rows.map(({ m, n }) => (
            <View key={m.id} style={styles.progressRow}>
              <Avatar member={m} size={28} />
              {grid ? (
                <>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${(Math.min(n, 9) / 9) * 100}%`, backgroundColor: m.color }]} />
                  </View>
                  <Text style={styles.progressText}>{n}/9</Text>
                </>
              ) : (
                <>
                  <Text style={[type.body, { flex: 1 }]}>{m.id === me.id ? tr('You') : m.name}</Text>
                  <Chip label={n ? tr('Played') : tr('Not yet')} color={n ? colors.mint : colors.card} />
                </>
              )}
            </View>
          ))}
        </View>
        <Button label={myDone ? tr('You’ve played today') : tr('Play today’s game')} onPress={onPlay} style={{ marginTop: 16 }} disabled={myDone} />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('This week')} />
        <WeeklyCard />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Pledges')} />
        <PledgesSection />
      </View>

      <View style={{ marginTop: 28 }}>
        <View ref={spot('play.party')} collapsable={false}>
          <SectionTitle title={tr('Party games')} action={<Chip label={tr('{0} games', PARTY_DEFS.length)} color={colors.card} />} />
          <Text style={[type.small, { marginBottom: 12 }]}>
            {tr('Play together, live, as many rounds as you like. Start one and everyone gets a notification and a card in the chat to join. Scores add up until the host ends it, then the results go to the chat.')}
          </Text>
        </View>
        <View style={styles.library}>
          {PARTY_DEFS.map((d, i) => (
            <View key={d.id} style={[styles.gameTile, { backgroundColor: TILE_TINTS[(i + 2) % TILE_TINTS.length] }]}>
              <Text style={styles.partyEmoji}>{d.emoji}</Text>
              <Text style={styles.gameName}>{d.name}</Text>
              <Text style={styles.gameBlurb}>{tr(d.tagline)}</Text>
              <Text style={styles.note}>{tr('{0}+ players', d.minPlayers)}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 'auto' }}>
                <Button label={starting === d.id ? tr('Starting…') : tr('Play now')} small onPress={() => start(d.id)} />
                <Button label={tr('Rules')} small variant="secondary" onPress={() => setRules(d)} />
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('All games')} action={<Chip label={tr('{0} games', GAME_LIBRARY.length)} color={colors.card} />} />
        <Text style={[type.small, { marginBottom: 12 }]}>
          {tr(
            'The daily games. Tap “Play now” to start one with your group any time; one is also picked each day. “Try it” is a practice round on your own.'
          )}
        </Text>
        <View style={styles.library}>
          {GAME_LIBRARY.map((g, i) => (
            <View key={g.id} style={[styles.gameTile, { backgroundColor: TILE_TINTS[i % TILE_TINTS.length] }]}>
              <Text style={styles.gameName}>{g.name}</Text>
              <Text style={styles.gameBlurb}>{g.blurb}</Text>
              {(g.weekly || g.history) && <Text style={styles.note}>{g.weekly ? tr('Weekly') : tr('Joins once the group is 2 weeks old')}</Text>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 'auto' }}>
                {(!g.weekly || g.id === 'alphabet-hunt') && (
                  <Button
                    label={starting === g.id ? tr('Starting…') : tr('Play now')}
                    small
                    // Most Likely To is played live as the party version (10, 15 or 20 questions), and
                    // Alphabet Hunt (normally a weekly game) as a 9-letter live version.
                    onPress={() => start(g.id === 'most-likely' ? 'likely' : g.id === 'alphabet-hunt' ? 'alphabet-live' : (g.id as GameId), g.id)}
                  />
                )}
                <Button label={tr('Try it')} small variant="secondary" onPress={() => setPractice(g)} />
              </View>
            </View>
          ))}
        </View>
      </View>

      {openRound && <RoundSheet roundId={openRound} onClose={() => setOpenRound(null)} />}

      <Modal visible={!!rules} animationType="slide" onRequestClose={() => setRules(null)}>
        {rules && (
          <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
            <View style={styles.modalHead}>
              <Text style={styles.partyEmoji}>{rules.emoji}</Text>
              <Text style={[type.title, { flex: 1 }]}>{rules.name}</Text>
              <Button label={tr('Close')} small variant="secondary" onPress={() => setRules(null)} />
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
              <Text style={type.body}>{tr(rules.tagline)}</Text>
              <HowTo def={rules} />
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>

      <Modal visible={!!practice} animationType="slide" onRequestClose={() => setPractice(null)}>
        {practice && <PracticeRound game={practice} onClose={() => setPractice(null)} />}
      </Modal>
      <View style={{ height: keyboardRoom }} />
    </ScrollView>
  );
}

/** A practice round: the game with a pretend group. Nothing is saved and no points are given. */
function PracticeRound({ game, onClose }: { game: PracticeGame; onClose: () => void }) {
  return (
    <SampleStoreProvider practice={game.weekly ? { weekly: game.id as WeeklyGameId } : { game: game.id as GameId }}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.modalHead}>
          <View style={{ flex: 1 }}>
            <Text style={type.small}>{tr('Practice round')}</Text>
            <Text style={type.title}>{game.name}</Text>
          </View>
          <Button label={tr('Done')} small onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={type.small}>{tr('You’re playing with a pretend group. Nothing is shared and no points are given.')}</Text>
          {game.weekly ? <WeeklyCard /> : <GameCard />}
        </ScrollView>
        <PracticeToast />
      </SafeAreaView>
    </SampleStoreProvider>
  );
}

function PracticeToast() {
  const { toast } = useStore();
  return <ToastBanner toast={toast} />;
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  today: { marginTop: 16, backgroundColor: colors.tintPeach, borderRadius: 26, borderWidth: outline, borderColor: colors.ink, padding: 18 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card, overflow: 'hidden' },
  fill: { height: '100%' },
  progressText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink, width: 30, textAlign: 'right' },
  library: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gameTile: { width: '48%', minHeight: 150, borderRadius: 18, borderWidth: outline, borderColor: colors.ink, padding: 12, gap: 6 },
  gameName: { fontFamily: fonts.display, fontSize: 17, lineHeight: 20, color: colors.ink },
  gameBlurb: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: colors.ink },
  note: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  partyEmoji: { fontSize: 26 },
  modal: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 440, alignSelf: 'center' },
  modalHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
});
