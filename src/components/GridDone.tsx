// "Riya finished Photo Bingo": the chat card the group gets when someone fills a whole photo grid (the
// daily Photo Bingo or Color Hunt, or all 26 letters of the weekly Alphabet Hunt). It shows their photos
// in a mini grid; tapping opens them full screen with each square's prompt, letter or colour.
// The database posts the card (see migration 0036), so it arrives exactly once.
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Modal } from './AppModal';
import { FitPhoto } from './FitPhoto';
import { Avatar, Button, Chip } from './ui';
import { useStore } from '../state/store';
import { GridPhoto, UNKNOWN_MEMBER } from '../state/types';
import { gameOfTheDay, huntColorOf } from '../lib/daily';
import { shortDate, todayIST } from '../lib/dates';
import { tr } from '../lib/i18n';
import { colors, fonts, outline, type } from '../theme';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const NAMES: Record<string, string> = { 'photo-bingo': 'Photo Bingo', 'color-hunt': 'Color Hunt', 'alphabet-hunt': 'Alphabet Hunt' };

// Photos already fetched, so scrolling the chat doesn't fetch them again (signed links last an hour).
const cache = new Map<string, { at: number; photos: GridPhoto[] }>();

function useGrid(memberId: string, gameId: string, gameDay: string) {
  const { loadGrid } = useStore();
  const key = `${memberId}|${gameId}|${gameDay}`;
  const fresh = cache.get(key);
  const [photos, setPhotos] = useState<GridPhoto[] | null>(fresh && Date.now() - fresh.at < 30 * 60_000 ? fresh.photos : null);
  useEffect(() => {
    if (photos) return;
    let live = true;
    loadGrid(memberId, gameId, gameDay)
      .then((p) => {
        cache.set(key, { at: Date.now(), photos: p });
        if (live) setPhotos(p);
      })
      .catch(() => live && setPhotos([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return photos;
}

/** What each square was for: Photo Bingo's prompts, the Alphabet Hunt's letters (Color Hunt: one colour). */
function useLabels(memberId: string, gameId: string, gameDay: string) {
  const { group, members } = useStore();
  const gid = group?.id ?? '';
  if (gameId === 'alphabet-hunt') return { labelOf: (cell: number) => LETTERS[cell] ?? '', colour: null };
  if (gameId === 'photo-bingo') {
    const g = gameOfTheDay(gid, gameDay, undefined, 'photo-bingo');
    return { labelOf: (cell: number) => (g.id === 'photo-bingo' ? (g.prompts[cell] ?? '') : ''), colour: null };
  }
  const colour = huntColorOf(gameOfTheDay(gid, gameDay, undefined, 'color-hunt'), members.map((m) => m.id), memberId);
  return { labelOf: () => '', colour };
}

export function GridDoneCard({ memberId, gameId, gameDay }: { memberId: string; gameId: string; gameDay: string }) {
  const { members, me } = useStore();
  const who = members.find((m) => m.id === memberId) ?? UNKNOWN_MEMBER;
  const photos = useGrid(memberId, gameId, gameDay);
  const { colour } = useLabels(memberId, gameId, gameDay);
  const [open, setOpen] = useState(false);
  const weekly = gameId === 'alphabet-hunt';
  const total = weekly ? 26 : 9;
  const shown = (photos ?? []).filter((p) => p.photo);
  const expired = photos !== null && shown.length === 0;
  const thumbs = shown.slice(0, weekly ? 8 : 9);
  const name = memberId === me.id ? tr('You') : who.name;
  const when = weekly ? tr('This week') : gameDay === todayIST() ? tr('Today') : shortDate(gameDay);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.kicker}>{tr('📸 Photo game')}</Text>
        <Chip label={when} color={colors.card} />
      </View>
      <View style={[styles.row, { justifyContent: 'flex-start', marginTop: 4 }]}>
        <Avatar member={who} size={34} />
        <Text style={[type.heading, { flex: 1 }]} numberOfLines={2}>
          {tr('{0} finished {1}', name, tr(NAMES[gameId] ?? gameId))}
        </Text>
      </View>
      {colour?.name ? (
        <View style={[styles.row, { justifyContent: 'flex-start', marginTop: 2 }]}>
          <View style={[styles.swatch, { backgroundColor: colour.hex }]} />
          <Text style={type.small}>{tr('Their colour: {0}', colour.name)}</Text>
        </View>
      ) : null}

      {expired ? (
        <Text style={[type.small, { marginTop: 8 }]}>{tr('These photos have expired (game photos are kept for a week).')}</Text>
      ) : (
        <Pressable onPress={() => setOpen(true)} style={styles.thumbs} accessibilityRole="button" accessibilityLabel={tr('See {0}’s photos', name)}>
          {(photos === null ? Array.from({ length: 9 }, () => null) : thumbs).map((p, i) => (
            <View key={i} style={styles.thumbCell}>
              <View style={styles.thumb}>{p?.photo ? <Image source={p.photo} style={StyleSheet.absoluteFill} /> : null}</View>
            </View>
          ))}
          {weekly && shown.length > 8 ? (
            <View style={styles.thumbCell}>
              <View style={[styles.thumb, styles.more]}>
                <Text style={styles.moreText}>+{shown.length - 8}</Text>
              </View>
            </View>
          ) : null}
        </Pressable>
      )}
      {!expired && (
        <View style={[styles.row, { marginTop: 6 }]}>
          <Text style={type.small}>{tr('{0} of {1} squares', shown.length || total, total)}</Text>
          <Button label={tr('See photos')} small onPress={() => setOpen(true)} />
        </View>
      )}
      {open && photos && <GridSheet memberId={memberId} gameId={gameId} gameDay={gameDay} photos={photos} onClose={() => setOpen(false)} />}
    </View>
  );
}

function GridSheet({ memberId, gameId, gameDay, photos, onClose }: { memberId: string; gameId: string; gameDay: string; photos: GridPhoto[]; onClose: () => void }) {
  const { members, me } = useStore();
  const who = members.find((m) => m.id === memberId) ?? UNKNOWN_MEMBER;
  const { labelOf, colour } = useLabels(memberId, gameId, gameDay);
  const [big, setBig] = useState<number | null>(null);
  const list = photos.filter((p) => p.photo);
  const name = memberId === me.id ? tr('You') : who.name;
  const cols = gameId === 'alphabet-hunt' ? 4 : 3;
  const current = big !== null ? list[big] : null;

  return (
    <Modal visible animationType="slide" onRequestClose={() => (big !== null ? setBig(null) : onClose())}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Avatar member={who} size={32} />
          <View style={{ flex: 1 }}>
            <Text style={type.heading}>{tr(NAMES[gameId] ?? gameId)}</Text>
            <Text style={type.small}>{colour?.name ? tr('{0} · their colour: {1}', name, colour.name) : name}</Text>
          </View>
          <Button label={big !== null ? tr('Back') : tr('Close')} small variant="secondary" onPress={() => (big !== null ? setBig(null) : onClose())} />
        </View>
        {current?.photo ? (
          <View style={{ flex: 1, padding: 16, gap: 12 }}>
            {labelOf(current.cell) ? <Text style={styles.bigLabel}>{labelOf(current.cell)}</Text> : null}
            <FitPhoto source={current.photo} style={styles.bigPhoto} />
            <View style={[styles.row, { marginTop: 'auto' }]}>
              <Button label={tr('‹ Previous')} small variant="secondary" disabled={big === 0} onPress={() => setBig((b) => Math.max(0, (b ?? 0) - 1))} />
              <Text style={type.small}>
                {(big ?? 0) + 1} / {list.length}
              </Text>
              <Button label={tr('Next ›')} small variant="secondary" disabled={big === list.length - 1} onPress={() => setBig((b) => Math.min(list.length - 1, (b ?? 0) + 1))} />
            </View>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.sheetGrid}>
            {list.map((p, i) => (
              <Pressable key={p.cell} style={{ width: `${100 / cols}%`, padding: 4 }} onPress={() => setBig(i)} accessibilityRole="button" accessibilityLabel={labelOf(p.cell) || tr('Photo {0}', i + 1)}>
                <View style={[styles.sheetCell, colour?.hex ? { borderColor: colour.hex } : null]}>
                  {p.photo ? <Image source={p.photo} style={StyleSheet.absoluteFill} /> : null}
                  {labelOf(p.cell) ? (
                    <View style={styles.tag}>
                      <Text style={styles.tagText} numberOfLines={2}>
                        {labelOf(p.cell)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 14, gap: 2, backgroundColor: colors.tintMint },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, marginHorizontal: -3 },
  thumbCell: { width: '33.333%', aspectRatio: 1, padding: 3 },
  thumb: { flex: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink },
  more: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet },
  moreText: { fontFamily: fonts.display, fontSize: 24, color: colors.onAccent },
  modal: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 480, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  sheetGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12 },
  sheetCell: { aspectRatio: 1, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  tag: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: 'rgba(20,16,46,0.72)' },
  tagText: { fontFamily: fonts.bodyBold, fontSize: 11, color: '#FFFFFF' },
  bigLabel: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  bigPhoto: { width: '100%', borderRadius: 18, borderWidth: outline, borderColor: colors.ink },
});
