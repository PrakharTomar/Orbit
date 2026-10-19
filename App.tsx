// Orbit app entry: loads fonts, then shows sign-in, group setup, or the group with its five tabs.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
// Only the five weights Orbit uses are imported, which keeps the app download small.
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { StoreProvider, useStore } from './src/state/store';
import { Header, TabBar, TabKey, ToastBanner } from './src/components/Chrome';
import { UpdateBanner } from './src/components/UpdateBanner';
import { SignInScreen } from './src/screens/SignInScreen';
import { GroupSetupScreen } from './src/screens/GroupSetupScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { PlansScreen } from './src/screens/PlansScreen';
import { PlayScreen } from './src/screens/PlayScreen';
import { UsScreen } from './src/screens/UsScreen';
import { colors, isDark, type } from './src/theme';
import { onNotificationTap } from './src/lib/notifications';
import { installGlobalErrorReporting } from './src/lib/errors';
import { ErrorBoundary } from './src/components/ErrorBoundary';

installGlobalErrorReporting();

function Main() {
  const { status, toast, switchGroup, groups } = useStore();
  const [tab, setTab] = useState<TabKey>('today');

  // Tapping a notification opens the right group and tab.
  const nav = useRef({ switchGroup, groups });
  nav.current = { switchGroup, groups };
  useEffect(
    () =>
      onNotificationTap((d) => {
        if (d.groupId && nav.current.groups.some((g) => g.id === d.groupId)) nav.current.switchGroup(d.groupId);
        if (d.tab) setTab(d.tab);
      }),
    []
  );

  let body: React.ReactNode;
  if (status === 'loading') {
    body = (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.violet} />
        <Text style={type.small}>Loading your group…</Text>
      </View>
    );
  } else if (status === 'signedOut') {
    body = <SignInScreen />;
  } else if (status === 'needsGroup') {
    body = <GroupSetupScreen />;
  } else {
    body = (
      <View style={{ flex: 1 }}>
        <Header />
        <View style={{ flex: 1 }}>
          {tab === 'today' && <TodayScreen />}
          {tab === 'chat' && <ChatScreen onOpenPlans={() => setTab('plans')} onOpenPlay={() => setTab('play')} />}
          {tab === 'plans' && <PlansScreen />}
          {tab === 'play' && <PlayScreen onPlay={() => setTab('today')} />}
          {tab === 'us' && <UsScreen />}
        </View>
        <TabBar active={tab} onChange={setTab} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {body}
      <UpdateBanner />
      <ToastBanner toast={toast} />
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });
  if (!loaded) return <View style={styles.root} />;

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <View style={styles.root}>
          {/* On a wide screen the app sits in a phone-width column. */}
          <SafeAreaView style={styles.column} edges={['top', 'bottom']}>
            <ErrorBoundary>
              <Main />
            </ErrorBoundary>
          </SafeAreaView>
        </View>
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper, alignItems: 'center' },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.paper,
    ...(Platform.OS === 'web' ? { height: '100%' } : null),
  },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
