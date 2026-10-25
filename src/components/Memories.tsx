// Memories: every weekly collage the group has made, newest first, with that week's awards. Tap one to
// see it big, save it to the phone or share it.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Modal } from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { Memory } from '../state/types';
import { colors, fonts, outline, sticker, type } from '../theme';
import { Button } from './ui';
import { COLLAGE_H, COLLAGE_W, CollageCanvas, weekRange } from './WeeklyCollage';
import { imageUri, SaveImageButton } from './SaveImage';
import { shareImage } from '../lib/sharePhoto';
import { tr } from '../lib/i18n';

/** The Today-screen card that opens Memories. */
export function MemoriesCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.card, sticker(4)]} accessibilityRole="button" accessibilityLabel={tr('Open Memories')}>
        <Text style={styles.cardEmoji}>🗂️</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.heading}>{tr('Memories')}</Text>
          <Text style={type.small}>{tr('Every week’s collage and awards, all in one place.')}</Text>
        </View>
        <Text style={type.bodyStrong}>›</Text>
      </Pressable>
      {open && <MemoriesPage onClose={() => setOpen(false)} />}
    </>
  );
}

function Collage({ m, width }: { m: Memory; width: number }) {
  const { members, group } = useStore();
  if (m.photo) return <Image source={m.photo} style={{ width, height: (width * COLLAGE_H) / COLLAGE_W, borderRadius: 12 }} resizeMode="cover" />;
  if (!m.demo) return <View style={{ width, height: (width * COLLAGE_H) / COLLAGE_W, borderRadius: 12, backgroundColor: colors.card }} />;
  // The demo draws its collages on the spot, shrunk to fit.
  const scale = width / COLLAGE_W;
  return (
    <View style={{ width, height: COLLAGE_H * scale, overflow: 'hidden', borderRadius: 12 }}>
      <View
        style={{
          width: COLLAGE_W,
          height: COLLAGE_H,
          transform: [{ translateX: (width - COLLAGE_W) / 2 }, { translateY: (COLLAGE_H * scale - COLLAGE_H) / 2 }, { scale }],
        }}
      >
        <CollageCanvas
          week={m.week}
          photos={m.demo.photos}
          preset={m.demo.preset}
          groupName={group?.name ?? 'Orbit'}
          nameOf={(id) => members.find((x) => x.id === id)?.name ?? ''}
        />
      </View>
    </View>
  );
}

export function MemoriesPage({ onClose }: { onClose: () => void }) {
  const { loadMemories } = useStore();
  const [list, setList] = useState<Memory[] | null>(null);
  const [viewing, setViewing] = useState<Memory | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const pageW = Math.min(width, 440);
  const tileW = (pageW - 16 * 2 - 12) / 2;

  useEffect(() => {
    let alive = true;
    loadMemories().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uri = viewing ? imageUri(viewing.photo) : null;
  return (
    <Modal visible animationType="slide" onRequestClose={viewing ? () => setViewing(null) : onClose}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={type.title}>{viewing ? weekRange(viewing.week) : tr('🗂️ Memories')}</Text>
            {!viewing && <Text style={type.small}>{tr('A new collage arrives every Monday.')}</Text>}
          </View>
          <Button label={viewing ? tr('Back') : tr('Close')} small variant="secondary" onPress={viewing ? () => setViewing(null) : onClose} />
        </View>

        {viewing ? (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            <Collage m={viewing} width={pageW - 32} />
            {(uri || note) && (
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
                <SaveImageButton uri={uri} style={styles.btn} onNote={setNote} />
                {uri && (
                  <Pressable
                    onPress={async () => {
                      const ok = await shareImage(uri);
                      if (!ok) setNote(tr('Couldn’t open sharing on this phone.'));
                    }}
                    style={styles.btn}
                    accessibilityRole="button"
                  >
                    <Text style={type.bodyStrong}>{tr('Share')}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {note && <Text style={[type.small, { textAlign: 'center' }]}>{note}</Text>}
            {viewing.awards ? (
              <View style={[styles.awards, sticker(3)]}>
                {viewing.awards.split('\n').map((line, i) => (
                  <Text key={i} style={i === 0 ? type.heading : type.body}>
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}
          </ScrollView>
        ) : list === null ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.violet} />
        ) : list.length === 0 ? (
          <View style={styles.empty}>
            <Text style={{ fontSize: 48 }}>🖼️</Text>
            <Text style={[type.heading, { textAlign: 'center' }]}>{tr('No collages yet')}</Text>
            <Text style={[type.body, { textAlign: 'center' }]}>
              {tr('Post your daily photos this week. On Monday they become your group’s first collage.')}
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.grid}>
            {list.map((m) => (
              <Pressable
                key={m.week}
                onPress={() => setViewing(m)}
                style={{ width: tileW, gap: 6 }}
                accessibilityRole="imagebutton"
                accessibilityLabel={tr('Week of {0}', weekRange(m.week))}
              >
                <Collage m={m} width={tileW} />
                <Text style={styles.tileLabel}>
                  {weekRange(m.week)}
                  {m.awards ? '  🏅' : ''}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.tintLilac,
    borderRadius: 22,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 16,
  },
  cardEmoji: { fontSize: 30 },
  page: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 440, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16 },
  tileLabel: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  btn: { backgroundColor: colors.card, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 14, paddingVertical: 8 },
  awards: { backgroundColor: colors.tintCream, borderRadius: 18, borderWidth: outline, borderColor: colors.ink, padding: 14, gap: 4 },
  empty: { alignItems: 'center', gap: 10, padding: 32, marginTop: 20 },
});
