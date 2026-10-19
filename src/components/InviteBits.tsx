// Small pieces for invite links and the web version: the "join this group?" prompt and the
// iPhone "Add to Home Screen" tip.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { canAddToHomeScreen } from '../lib/invite';
import { colors, fonts, outline, sticker, type } from '../theme';
import { Button } from './ui';
import { tr } from '../lib/i18n';

/** Shown when you open an invite link for a group you're not in yet. */
export function JoinPrompt({ code, onClose }: { code: string; onClose: () => void }) {
  const { joinGroup, busy } = useStore();
  return (
    <View style={[styles.prompt, sticker(4)]}>
      <Text style={type.heading}>{tr('You’ve been invited!')}</Text>
      <Text style={type.body}>{tr('Join the group with code {0}?', code)}</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Button
          label={busy ? tr('Joining…') : tr('Join group')}
          small
          disabled={busy}
          onPress={async () => {
            await joinGroup(code);
            onClose();
          }}
        />
        <Button label={tr('Not now')} small variant="secondary" onPress={onClose} />
      </View>
    </View>
  );
}

/** On an iPhone browser: how to put Orbit on the Home Screen so it opens like an app. */
export function HomeScreenTip() {
  const [hidden, setHidden] = useState(false);
  if (hidden || !canAddToHomeScreen()) return null;
  return (
    <View style={styles.tip}>
      <Text style={[type.small, { flex: 1, color: colors.ink }]}>
        <Text style={{ fontFamily: fonts.bodyBold }}>{tr('Make Orbit an app: ')}</Text>
        {tr('tap the Share button in Safari, then “Add to Home Screen”.')}
      </Text>
      <Pressable onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel="Hide tip" hitSlop={10}>
        <Text style={[type.small, { fontFamily: fonts.bodyBold, color: colors.ink }]}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  prompt: {
    position: 'absolute',
    top: 70,
    left: 16,
    right: 16,
    zIndex: 20,
    backgroundColor: colors.tintSky,
    borderRadius: 22,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 16,
    gap: 6,
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.tintGold,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
