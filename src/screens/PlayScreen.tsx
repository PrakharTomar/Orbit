// Play: today's game and how everyone is doing, plus the full games library.
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar, Button, Chip, SectionTitle } from '../components/ui';
import { LockIcon } from '../components/Icons';
import { PledgesSection } from '../components/Pledges';
import { useStore } from '../state/store';
import { colors, fonts, outline, sticker, type } from '../theme';

const LIBRARY = [
  { id: 'color-hunt', name: 'Color Hunt', blurb: 'Fill a 3×3 grid with 9 photos of one colour.', live: true },
  { id: 'photo-bingo', name: 'Photo Bingo', blurb: 'Snap a photo for every prompt on the card.', live: true },
  { id: 'most-likely', name: 'Most Likely To', blurb: 'Vote on who in the group fits today’s prompt.', live: true },
  { id: 'caption-it', name: 'Caption It', blurb: 'One group photo, everyone writes a caption.', live: true },
  { id: 'same-shot', name: 'Same Shot', blurb: 'Everyone photographs the same thing at the same time.', live: false },
  { id: 'whose-photo', name: 'Whose Photo?', blurb: 'Guess whose zoomed-in photo this is.', live: false },
  { id: 'know-me', name: 'How Well Do You Know Me', blurb: 'A quiz built from a friend’s past answers.', live: false },
  { id: 'two-truths', name: 'Two Truths and a Lie', blurb: 'Spot the lie in a friend’s week.', live: false },
  { id: 'hum-it', name: 'Hum It', blurb: 'Hum a song in a voice note; others guess.', live: false },
  { id: 'secret-mission', name: 'Secret Mission', blurb: 'A secret task on a secret target, revealed Sunday. Weekly.', live: false },
  { id: 'alphabet-hunt', name: 'Alphabet Hunt', blurb: 'Photograph A to Z over the week. Weekly.', live: false },
];

const TILE_TINTS = ['#FFE7D6', '#E4DEFF', '#D6F7E8', '#FFE0EE'];

export function PlayScreen({ onPlay }: { onPlay: () => void }) {
  const { members, me, gameState } = useStore();
  const { game, progress } = gameState;
  const grid = game.id === 'color-hunt' || game.id === 'photo-bingo';
  const rows = members.map((m) => ({ m, n: progress[m.id] ?? 0 })).sort((a, b) => b.n - a.n);
  const myDone = grid ? (progress[me.id] ?? 0) >= 9 : (progress[me.id] ?? 0) > 0;
  const description =
    game.id === 'color-hunt'
      ? `Today’s colour is ${game.colorName}. Find 9 things in it.`
      : game.id === 'photo-bingo'
        ? 'Snap a photo for all 9 prompts on today’s card.'
        : game.id === 'most-likely'
          ? game.prompt
          : 'Write the best caption for one photo from the group.';

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Text style={type.hero}>Play</Text>

      <View style={[styles.today, sticker(5)]}>
        <Text style={type.small}>Game of the day, picked at 8 am</Text>
        <Text style={type.title}>{game.name}</Text>
        <Text style={[type.body, { marginTop: 2 }]}>{description} Everyone plays before midnight.</Text>
        <View style={{ gap: 8, marginTop: 14 }}>
          {rows.map(({ m, n }) => (
            <View key={m.id} style={styles.progressRow}>
              <Avatar member={m} size={28} />
              {grid ? (
                <>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${(n / 9) * 100}%`, backgroundColor: m.color }]} />
                  </View>
                  <Text style={styles.progressText}>{n}/9</Text>
                </>
              ) : (
                <>
                  <Text style={[type.body, { flex: 1 }]}>{m.id === me.id ? 'You' : m.name}</Text>
                  <Chip label={n ? 'Played' : 'Not yet'} color={n ? colors.mint : colors.card} />
                </>
              )}
            </View>
          ))}
        </View>
        <Button label={myDone ? 'You’ve played today' : 'Play now'} onPress={onPlay} style={{ marginTop: 16 }} disabled={myDone} />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title="Pledges" />
        <PledgesSection />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title="All games" action={<Chip label="4 live, 7 coming" color={colors.card} />} />
        <Text style={[type.small, { marginBottom: 12 }]}>One game is picked each day. The same game never comes back within 4 days.</Text>
        <View style={styles.library}>
          {LIBRARY.map((g, i) => (
            <View key={g.id} style={[styles.gameTile, g.live ? { backgroundColor: TILE_TINTS[i % TILE_TINTS.length] } : styles.gameLocked]}>
              <Text style={[styles.gameName, !g.live && { color: colors.inkSoft }]}>{g.name}</Text>
              <Text style={[styles.gameBlurb, !g.live && { color: colors.inkSoft }]}>{g.blurb}</Text>
              {!g.live && (
                <View style={styles.lockRow}>
                  <LockIcon size={14} />
                  <Text style={styles.lockText}>Joins in V2</Text>
                </View>
              )}
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  today: { marginTop: 16, backgroundColor: '#FFE7D6', borderRadius: 26, borderWidth: outline, borderColor: colors.ink, padding: 18 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card, overflow: 'hidden' },
  fill: { height: '100%' },
  progressText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink, width: 30, textAlign: 'right' },
  library: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gameTile: { width: '48%', flexGrow: 1, minHeight: 120, borderRadius: 18, borderWidth: outline, borderColor: colors.ink, padding: 12, gap: 4 },
  gameLocked: { backgroundColor: colors.paper, borderStyle: 'dashed' },
  gameName: { fontFamily: fonts.display, fontSize: 17, lineHeight: 20, color: colors.ink },
  gameBlurb: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: colors.ink },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' },
  lockText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
});
