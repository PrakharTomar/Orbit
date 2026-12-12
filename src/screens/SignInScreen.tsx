// First screen: sign in once with Google, then you stay signed in.
// In the sample preview the button is simulated.
// On the web it's two doors: use Orbit right here in the browser, or get the Android app.
import React, { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G } from 'react-native-svg';
import { Button } from '../components/ui';
import { HomeScreenTip } from '../components/InviteBits';
import { useStore } from '../state/store';
import { colors, fonts, outline, sticker, type } from '../theme';
import { tr } from '../lib/i18n';
import { bundledApk } from '../lib/appVersion';

function OrbitMark() {
  return (
    <Svg width={260} height={220} viewBox="0 0 260 220">
      <G stroke={colors.ink} strokeWidth={2.5} fill="none" strokeDasharray="2 8" strokeLinecap="round">
        <Ellipse cx={130} cy={110} rx={118} ry={56} transform="rotate(-14 130 110)" />
        <Ellipse cx={130} cy={110} rx={84} ry={92} transform="rotate(30 130 110)" />
      </G>
      <Circle cx={130} cy={110} r={46} fill={colors.sun} stroke={colors.ink} strokeWidth={3} />
      <Circle cx={18} cy={136} r={14} fill={colors.pink} stroke={colors.ink} strokeWidth={2.5} />
      <Circle cx={236} cy={80} r={17} fill={colors.mint} stroke={colors.ink} strokeWidth={2.5} />
      <Circle cx={92} cy={30} r={11} fill={colors.sky} stroke={colors.ink} strokeWidth={2.5} />
      <Circle cx={178} cy={192} r={12} fill={colors.orange} stroke={colors.ink} strokeWidth={2.5} />
      <Circle cx={60} cy={186} r={9} fill={colors.violet} stroke={colors.ink} strokeWidth={2.5} />
    </Svg>
  );
}

export function SignInScreen({ invited }: { invited?: boolean }) {
  const { signIn, mode, busy } = useStore();
  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <OrbitMark />
        <Text style={styles.word}>{tr('orbit')}</Text>
        <Text style={styles.line}>{tr('Keep your friends in orbit.')}</Text>
        <Text style={[type.body, styles.sub]}>{tr('One photo a day, one game a day, and plans that actually happen.')}</Text>
      </View>
      <View style={styles.actions}>
        <HomeScreenTip />
        <Button label={busy ? tr('Opening Google…') : tr('Continue with Google')} onPress={signIn} disabled={busy} />
        <Text style={[type.small, { textAlign: 'center', marginTop: 4 }]}>
          {mode === 'sample'
            ? tr('Preview: sign-in is simulated and opens a sample group.')
            : invited
              ? tr('Sign in and you’ll join your friend’s group next.')
              : Platform.OS === 'web'
                ? tr('Use Orbit right here in your browser. Got an invite code? Sign in first.')
                : tr('Got an invite code? Sign in first, then enter it.')}
        </Text>
        {Platform.OS === 'web' && mode !== 'sample' && <GetTheApp />}
      </View>
    </View>
  );
}

/** The web version's second door: download the Android app, with how to install it. */
function GetTheApp() {
  const [steps, setSteps] = useState(false);
  const apk = bundledApk;
  if (!apk) return null;
  const android = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  return (
    <View style={[styles.app, sticker(3)]}>
      <View style={styles.appRow}>
        <Text style={styles.appIcon}>📲</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>{tr('Get the Android app')}</Text>
          <Text style={type.small}>
            {android
              ? tr('Widget, notifications and camera. {0} MB, free.', apk.sizeMb ?? 40)
              : tr('On your Android phone, open this page and tap Download.')}
          </Text>
        </View>
        <Pressable
          onPress={() => Linking.openURL(apk.url)}
          style={({ pressed }) => [styles.download, pressed ? sticker(0) : sticker(2)]}
          accessibilityRole="button"
        >
          <Text style={styles.downloadText}>{tr('Download')}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => setSteps((v) => !v)} accessibilityRole="button" hitSlop={6}>
        <Text style={styles.how}>{steps ? tr('Hide steps') : tr('How to install')}</Text>
      </Pressable>
      {steps && (
        <View style={{ gap: 4 }}>
          <Text style={type.small}>{tr('1. Tap Download. Your browser saves the file.')}</Text>
          <Text style={type.small}>{tr('2. Open it. If Android asks, allow your browser to install apps.')}</Text>
          <Text style={type.small}>{tr('3. Tap Install. If it warns about an unknown app, tap More details, then Install anyway.')}</Text>
          <Text style={[type.small, { color: colors.inkSoft }]}>{tr('Orbit isn’t on the Play Store yet, so Android shows this warning for any app from the web.')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { marginTop: 6, backgroundColor: colors.tintMint, borderWidth: outline, borderColor: colors.ink, borderRadius: 20, padding: 12, gap: 8 },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appIcon: { fontSize: 26 },
  download: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  downloadText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  how: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  page: { flex: 1, paddingHorizontal: 24, paddingBottom: 24, justifyContent: 'space-between' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  word: { fontFamily: fonts.display, fontSize: 64, lineHeight: 66, color: colors.ink, letterSpacing: -2, marginTop: 8 },
  line: { fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink, marginTop: 4, textAlign: 'center' },
  sub: { textAlign: 'center', marginTop: 8, maxWidth: 300, color: colors.inkSoft },
  actions: { gap: 12 },
});
