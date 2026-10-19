// Today: one row of quick actions under your photo button. "Drop in" (tell the group where you are)
// and "Need to talk?" (quietly reach 1-3 friends). Each opens its form right below the row.
// A button hides while you already have one going (its card is shown at the top of Today).
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { tr } from '../lib/i18n';
import { colors, fonts } from '../theme';
import { StartDropIn } from './DropIns';
import { SendForm } from './TalkSignals';

export function QuickActions() {
  const { dropIns, talkSignals, me } = useStore();
  const [open, setOpen] = useState<'drop' | 'talk' | null>(null);
  const now = Date.now();
  const dropping = dropIns.some((d) => d.memberId === me.id && d.until > now);
  const talking = talkSignals.some((t) => t.fromId === me.id && t.until > now);
  if (dropping && talking && !open) return null;

  return (
    <View style={{ marginTop: 14, gap: 10 }}>
      <View style={styles.row}>
        {!dropping && (
          <Pressable
            onPress={() => setOpen(open === 'drop' ? null : 'drop')}
            style={[styles.pill, open === 'drop' && styles.pillOn]}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === 'drop' }}
          >
            <Text style={[styles.pillText, open === 'drop' && { color: colors.onAccent }]}>{tr('📍 Drop in')}</Text>
          </Pressable>
        )}
        {!talking && (
          <Pressable
            onPress={() => setOpen(open === 'talk' ? null : 'talk')}
            style={[styles.pill, open === 'talk' && styles.pillOn]}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === 'talk' }}
          >
            <Text style={[styles.pillText, open === 'talk' && { color: colors.onAccent }]}>{tr('💬 Need to talk?')}</Text>
          </Pressable>
        )}
      </View>
      {open === 'drop' && <StartDropIn onDone={() => setOpen(null)} />}
      {open === 'talk' && <SendForm onDone={() => setOpen(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pill: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.card,
  },
  pillOn: { backgroundColor: colors.violet, borderStyle: 'solid' },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
