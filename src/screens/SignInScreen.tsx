// First screen: sign in once with Google, then you stay signed in.
// In the sample preview the button is simulated.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G } from 'react-native-svg';
import { Button } from '../components/ui';
import { HomeScreenTip } from '../components/InviteBits';
import { useStore } from '../state/store';
import { colors, fonts, type } from '../theme';
import { tr } from '../lib/i18n';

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
              : tr('Got an invite code? Sign in first, then enter it.')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24, paddingBottom: 24, justifyContent: 'space-between' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  word: { fontFamily: fonts.display, fontSize: 64, lineHeight: 66, color: colors.ink, letterSpacing: -2, marginTop: 8 },
  line: { fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink, marginTop: 4, textAlign: 'center' },
  sub: { textAlign: 'center', marginTop: 8, maxWidth: 300, color: colors.inkSoft },
  actions: { gap: 12 },
});
