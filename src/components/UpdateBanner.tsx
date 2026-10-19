// Automatic updates. Each time Orbit comes to the foreground it checks for a newer version,
// downloads it quietly, then offers a one-tap restart. If ignored, the update applies on the next launch.
import React, { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { colors, fonts, onBright, outline, sticker } from '../theme';
import { tr } from '../lib/i18n';

export function UpdateBanner() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' || !Updates.isEnabled) return;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) setReady(true);
        }
      } catch {
        // No connection or no update server: try again next time the app opens.
      } finally {
        checking = false;
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  if (!ready) return null;
  return (
    <View style={[styles.banner, sticker(3)]} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{tr('A new version of Orbit is ready.')}</Text>
      <Pressable onPress={() => Updates.reloadAsync()} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>{tr('Restart')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.mint,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 20,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    zIndex: 40,
  },
  text: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: onBright },
  button: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  buttonText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
