// Us → Appearance: Light, Dark or System (follow the phone).
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { applyThemePref, ThemePref } from '../lib/themePref';
import { colors, fonts, themePref, type } from '../theme';
import { Card } from './ui';

const OPTIONS: { key: ThemePref; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

export function AppearanceCard() {
  const [note, setNote] = useState<string | null>(null);
  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.row} accessibilityRole="radiogroup">
        {OPTIONS.map((o) => {
          const on = o.key === themePref;
          return (
            <Pressable
              key={o.key}
              onPress={async () => {
                if (on) return;
                setNote('Switching…');
                if (!(await applyThemePref(o.key))) setNote('Saved. Close and reopen Orbit to see it.');
              }}
              style={[styles.option, on && styles.optionOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.label, on && { color: colors.onAccent }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={type.small}>
        {note ?? (themePref === 'system' ? 'Follows your phone’s light or dark setting.' : 'The app reloads for a second when you switch.')}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  optionOn: { backgroundColor: colors.violet },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
