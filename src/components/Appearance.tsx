// Us → Appearance: colours (Light, Dark or System) and language (English or Hinglish).
// Both are read when the app starts, so switching reloads the screens for a second.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { applyThemePref, ThemePref } from '../lib/themePref';
import { applyLang, Lang, lang, tr } from '../lib/i18n';
import { colors, fonts, themePref, type } from '../theme';
import { Card } from './ui';

const THEMES: { key: ThemePref; label: string }[] = [
  { key: 'light', label: tr('Light') },
  { key: 'dark', label: tr('Dark') },
  { key: 'system', label: tr('System') },
];
// Each language is named in itself, so you can find yours whichever one is showing.
const LANGS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'hinglish', label: 'Hinglish' },
];

function Segmented<K extends string>({ options, value, onPick }: { options: { key: K; label: string }[]; value: K; onPick: (k: K) => void }) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => !on && onPick(o.key)}
            style={[styles.option, on && styles.optionOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.label, on && { color: colors.onAccent }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AppearanceCard() {
  const [note, setNote] = useState<string | null>(null);
  const switching = async (apply: () => Promise<boolean>) => {
    setNote(tr('Switching…'));
    if (!(await apply())) setNote(tr('Saved. Close and reopen Orbit to see it.'));
  };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={type.small}>{tr('Colours')}</Text>
      <Segmented options={THEMES} value={themePref} onPick={(k) => switching(() => applyThemePref(k))} />
      <Text style={[type.small, { marginTop: 4 }]}>{tr('Language')}</Text>
      <Segmented options={LANGS} value={lang} onPick={(k) => switching(() => applyLang(k))} />
      <Text style={type.small}>
        {note ??
          (themePref === 'system' ? tr('Colours follow your phone’s light or dark setting.') : tr('The app reloads for a second when you switch.'))}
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
