// "Riya finished Photo Bingo": the chat card the group gets when someone fills a whole photo grid (the
// daily Photo Bingo or Color Hunt, or all 26 letters of the weekly Alphabet Hunt). The database posts
// the card (migration 0036); the finisher's phone then draws their grid as ONE picture and attaches it
// (migration 0037), like the Play tab's Color Hunt posts. The card shows just that one picture: no
// separate photos, nothing to open, so the chat stays light and smooth.
import React, { forwardRef, memo, useEffect, useRef, useState } from 'react';
import { Image, ImageSourcePropType, Platform, StyleSheet, Text, View, ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Avatar, Chip } from './ui';
import { imageUri, SaveImageButton } from './SaveImage';
import { useStore } from '../state/store';
import { GameEntry, Message, UNKNOWN_MEMBER } from '../state/types';
import { addDays, gameOfTheDay, huntColorOf } from '../lib/daily';
import { shortDate, todayIST } from '../lib/dates';
import { tr } from '../lib/i18n';
import { reportError } from '../lib/errors';
import { colors, fonts, outline, type } from '../theme';

type GridMsg = Extract<Message, { type: 'grid' }>;
const NAMES: Record<string, string> = { 'photo-bingo': 'Photo Bingo', 'color-hunt': 'Color Hunt', 'alphabet-hunt': 'Alphabet Hunt' };

// The picture's fixed shape, so the card can reserve its space before the image arrives (no jumping).
const PIC_W = 300;
const BAND = 44;
const FOOT = 26;
const colsFor = (gameId: string) => (gameId === 'alphabet-hunt' ? 6 : 3);
const slotsFor = (gameId: string) => (gameId === 'alphabet-hunt' ? 30 : 9);
const picHeight = (gameId: string) => {
  const cols = colsFor(gameId);
  return BAND + (PIC_W / cols) * Math.ceil(slotsFor(gameId) / cols) + FOOT;
};

export const GridDoneCard = memo(function GridDoneCard({ msg }: { msg: GridMsg }) {
  const { members, me } = useStore();
  const who = members.find((m) => m.id === msg.memberId) ?? UNKNOWN_MEMBER;
  const weekly = msg.gameId === 'alphabet-hunt';
  const name = msg.memberId === me.id ? tr('You') : who.name;
  const when = weekly ? tr('This week') : msg.gameDay === todayIST() ? tr('Today') : shortDate(msg.gameDay);
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Avatar member={who} size={30} />
        <Text style={[type.bodyStrong, { flex: 1 }]} numberOfLines={1}>
          {tr('{0} finished {1}', name, tr(NAMES[msg.gameId] ?? msg.gameId))}
        </Text>
        <Chip label={when} color={colors.card} />
        <SaveImageButton uri={imageUri(msg.photo)} style={styles.save} />
      </View>
      {msg.photo ? (
        <Image source={msg.photo} style={[styles.pic, { aspectRatio: PIC_W / picHeight(msg.gameId) }]} resizeMode="cover" />
      ) : (
        <Text style={[type.small, { marginTop: 6 }]}>{tr('📸 Their photos are on the way…')}</Text>
      )}
    </View>
  );
});

/** The grid as one picture (the same look as the Play tab's grid games). */
const GridDonePicture = forwardRef<ViewInstance, { title: string; accent: string; gameId: string; cells: (ImageSourcePropType | null)[]; onImage: () => void }>(
  function GridDonePicture({ title, accent, gameId, cells, onImage }, ref) {
    const cols = colsFor(gameId);
    const size = PIC_W / cols;
    return (
      <View ref={ref} collapsable={false} style={[styles.picture, { height: picHeight(gameId) }]}>
        <View style={[styles.band, { backgroundColor: accent }]}>
          <Text style={[styles.bandText, { color: inkOn(accent) }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={styles.grid}>
          {cells.map((c, i) => (
            <View key={i} style={{ width: size, height: size, padding: 3 }}>
              {c ? <Image source={c} style={styles.cell} onLoadEnd={onImage} /> : <View style={[styles.cell, { backgroundColor: colors.paper }]} />}
            </View>
          ))}
        </View>
        <Text style={styles.foot}>Orbit</Text>
      </View>
    );
  }
);

/**
 * Off screen, after the app settles: if you finished a grid and your card has no picture yet, draw your
 * grid, take a picture of it and attach it (once). In the demo group it does this for anyone's card.
 */
export function GridPictureMaker({ demo }: { demo?: boolean }) {
  const { status, messages, me, members, group, gameState, weekly, attachGridPicture } = useStore();
  const [job, setJob] = useState<{ id: string; title: string; accent: string; gameId: string; cells: (ImageSourcePropType | null)[] } | null>(null);
  const tried = useRef(new Set<string>());
  const shot = useRef<ViewInstance | null>(null);
  const loaded = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' || status !== 'ready' || job) return;
    const next = messages.find(
      (m): m is GridMsg => m.type === 'grid' && !m.photo && (demo || m.memberId === me.id) && !tried.current.has(m.id)
    );
    if (!next) return;
    const t = setTimeout(() => {
      tried.current.add(next.id);
      const cells = cellsFor(next, next.gameId === 'alphabet-hunt' ? weekly.entries : gameState.entries);
      const need = next.gameId === 'alphabet-hunt' ? 26 : 9;
      if (cells.filter(Boolean).length < need) return; // the photos aren't here (or have expired)
      const who = members.find((m) => m.id === next.memberId) ?? UNKNOWN_MEMBER;
      const gid = group?.id ?? '';
      let title = tr('🧩 {0}’s Photo Bingo', who.name);
      let accent: string = colors.sun;
      if (next.gameId === 'color-hunt') {
        const c = huntColorOf(gameOfTheDay(gid, next.gameDay, undefined, 'color-hunt'), members.map((m) => m.id), who.id);
        title = tr('🎨 {0}’s Color Hunt: {1}', who.name, c.name);
        accent = c.hex;
      } else if (next.gameId === 'alphabet-hunt') {
        title = tr('🔤 {0}’s Alphabet Hunt', who.name);
        accent = colors.orange;
      }
      loaded.current = 0;
      done.current = false;
      setJob({ id: next.id, title, accent, gameId: next.gameId, cells: [...cells, ...Array(slotsFor(next.gameId) - cells.length).fill(null)] });
    }, 3000); // let the app settle first
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, messages, job]);

  async function finish() {
    if (!job || done.current) return;
    done.current = true;
    await new Promise((r) => setTimeout(r, 300));
    try {
      if (shot.current) {
        const uri = await captureRef(shot.current, { format: 'jpg', quality: 0.85, result: 'tmpfile', width: 900 });
        await attachGridPicture(job.id, uri);
      }
    } catch (e) {
      reportError(e, 'grid picture');
    } finally {
      setJob(null);
    }
  }
  useEffect(() => {
    if (!job) return;
    const t = setTimeout(finish, 15_000); // whatever has loaded by then
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);

  if (!job) return null;
  const want = job.cells.filter(Boolean).length;
  return (
    <View style={styles.offscreen} pointerEvents="none">
      <GridDonePicture
        ref={shot}
        title={job.title}
        accent={job.accent}
        gameId={job.gameId}
        cells={job.cells}
        onImage={() => {
          loaded.current += 1;
          if (loaded.current >= want) finish();
        }}
      />
    </View>
  );
}

const inkOn = (hex: string) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#1A1446' : '#FFFFFF';
};

/** The newest photo for each square of that person's grid, in order. */
function cellsFor(msg: GridMsg, entries: GameEntry[]): (ImageSourcePropType | null)[] {
  const weekly = msg.gameId === 'alphabet-hunt';
  const n = weekly ? 26 : 9;
  const best = new Map<number, GameEntry>();
  for (const e of entries) {
    if (e.memberId !== msg.memberId || e.gameId !== msg.gameId || !e.photo) continue;
    if (weekly ? e.day < msg.gameDay || e.day > addDays(msg.gameDay, 6) : e.day !== msg.gameDay) continue;
    const had = best.get(e.cell);
    if (!had || had.day <= e.day) best.set(e.cell, e);
  }
  return Array.from({ length: n }, (_, i) => best.get(i)?.photo ?? null);
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 12, gap: 8, backgroundColor: colors.tintMint },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  save: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  pic: { width: '100%', borderRadius: 14, backgroundColor: colors.card },
  offscreen: { position: 'absolute', left: -5000, top: 0 },
  picture: { width: PIC_W, backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden' },
  band: { height: BAND, paddingHorizontal: 12, justifyContent: 'center' },
  bandText: { fontFamily: fonts.display, fontSize: 18, color: '#1A1446' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '100%', height: '100%', borderRadius: 8 },
  foot: { height: FOOT, fontFamily: fonts.display, fontSize: 13, color: '#1A1446', textAlign: 'right', paddingHorizontal: 10, paddingTop: 4 },
});
