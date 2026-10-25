// Today → Throwback: the group's photos from a day like "1 month ago today". Tap one to see it big.
import React, { useState } from 'react';
import { Image, ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal } from './AppModal';
import { useStore } from '../state/store';
import { UNKNOWN_MEMBER } from '../state/types';
import { shortDate, weekdayShort } from '../lib/dates';
import { colors, fonts, outline, sticker, textOn, type } from '../theme';
import { Button } from './ui';
import { weekRange } from './WeeklyCollage';
import { tr } from '../lib/i18n';

export function ThrowbackCard() {
  const { throwback, members, me, blocked } = useStore();
  const [open, setOpen] = useState<{ image: ImageSourcePropType; name: string } | null>(null);
  if (!throwback) return null;
  const photos = throwback.photos.filter((p) => !blocked.includes(p.memberId));
  if (photos.length === 0 && !throwback.collage) return null;
  const nameOf = (id: string) => (id === me.id ? 'You' : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const colorOf = (id: string) => (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).color;

  return (
    <View style={[styles.card, sticker(4)]}>
      <Text style={type.heading}>📸 {throwback.label}</Text>
      {photos.length === 0 && throwback.collage ? (
        <>
          <Text style={type.small}>{tr('That week’s collage · {0}', weekRange(throwback.week ?? throwback.day))}</Text>
          <Pressable
            onPress={() => setOpen({ image: throwback.collage!, name: tr('That week’s collage') })}
            accessibilityRole="imagebutton"
            accessibilityLabel={tr('That week’s collage')}
          >
            <Image source={throwback.collage} style={styles.collage} />
          </Pressable>
        </>
      ) : (
        <>
          <Text style={type.small}>
            {tr(
              '{0} {1} · {2} {3} from the group',
              weekdayShort(throwback.day),
              shortDate(throwback.day),
              photos.length,
              photos.length === 1 ? tr('photo') : tr('photos')
            )}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 12 }}>
            {photos.map((p) => (
              <Pressable
                key={p.memberId}
                onPress={() => setOpen({ image: p.image, name: nameOf(p.memberId) })}
                accessibilityRole="imagebutton"
                accessibilityLabel={`${nameOf(p.memberId)}'s photo from ${throwback.label}`}
              >
                <Image source={p.image} style={styles.photo} />
                <View style={[styles.name, { backgroundColor: colorOf(p.memberId) }]}>
                  <Text style={[styles.nameText, { color: textOn(colorOf(p.memberId)) }]}>{nameOf(p.memberId)}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(null)} accessibilityLabel="Close">
          {open && (
            <View style={styles.big}>
              <Image source={open.image} style={styles.bigPhoto} resizeMode="contain" />
              <Text style={[type.bodyStrong, { color: colors.onAccent, textAlign: 'center' }]}>
                {open.name} · {throwback.label}
              </Text>
              <Button label={tr('Close')} small variant="secondary" onPress={() => setOpen(null)} style={{ alignSelf: 'center' }} />
            </View>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 24, backgroundColor: colors.tintSky, borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 16 },
  collage: {
    marginTop: 12,
    width: '100%',
    aspectRatio: 0.8,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  photo: { width: 132, height: 164, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  name: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  nameText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(10, 8, 30, 0.88)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  big: { width: '100%', maxWidth: 420, gap: 12 },
  bigPhoto: { width: '100%', aspectRatio: 4 / 5, borderRadius: 18 },
});
