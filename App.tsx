// Orbit app entry: loads fonts, then shows sign-in, group setup, or the group with its five tabs.
import React, { useEffect, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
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
import { colors, isDark } from './src/theme';
import { onNotificationTap } from './src/lib/notifications';
import { installGlobalErrorReporting } from './src/lib/errors';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { JoinPrompt } from './src/components/InviteBits';
import { usePendingInvite } from './src/lib/invite';
import { LaunchLoader } from './src/components/LaunchLoader';

installGlobalErrorReporting();

function Main() {
  const { status, toast, switchGroup, groups, group } = useStore();
  const [tab, setTab] = useState<TabKey>('today');
  const [invite, clearInvite] = usePendingInvite();
  // The launch animation stays until your group has loaded, then fades out over the app.
  const [loaderGone, setLoaderGone] = useState(false);
  const invitedTo = invite ? groups.find((g) => g.inviteCode === invite) : undefined;

  // An invite link for a group you're already in just opens that group.
  useEffect(() => {
    if (status === 'ready' && invitedTo) {
      switchGroup(invitedTo.id);
      clearInvite();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, invitedTo?.id]);

  // Tapping a notification opens the right group and tab. When Orbit was closed, the tap arrives
  // before your groups have loaded, so the group is remembered and opened as soon as they're in.
  const [tappedGroup, setTappedGroup] = useState<string | null>(null);
  useEffect(
    () =>
      onNotificationTap((d) => {
        if (d.groupId) setTappedGroup(d.groupId);
        if (d.tab) setTab(d.tab);
      }),
    []
  );
  useEffect(() => {
    if (tappedGroup && groups.some((g) => g.id === tappedGroup)) {
      switchGroup(tappedGroup);
      setTappedGroup(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tappedGroup, groups]);

  // Android back button: from any tab other than Today, go back to Today; on Today it closes the app as usual.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (status === 'ready' && tab !== 'today') {
        setTab('today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [status, tab]);

  let body: React.ReactNode;
  if (status === 'loading') {
    body = null;
  } else if (status === 'signedOut') {
    body = <SignInScreen invited={!!invite} />;
  } else if (status === 'needsGroup') {
    body = <GroupSetupScreen initialCode={invite ?? undefined} onDone={clearInvite} />;
  } else {
    body = (
      <View style={{ flex: 1 }}>
        <Header />
        <View style={{ flex: 1 }}>
          {tab === 'today' && <TodayScreen />}
          {tab === 'chat' && <ChatScreen key={group?.id} onOpenPlans={() => setTab('plans')} onOpenPlay={() => setTab('play')} />}
          {tab === 'plans' && <PlansScreen />}
          {tab === 'play' && <PlayScreen onPlay={() => setTab('today')} />}
          {tab === 'us' && <UsScreen />}
        </View>
        <TabBar active={tab} onChange={setTab} />
        {invite && !invitedTo && <JoinPrompt code={invite} onClose={clearInvite} />}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {body}
      {!loaderGone && <LaunchLoader done={status !== 'loading'} onGone={() => setLoaderGone(true)} />}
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
  if (!loaded)
    return (
      <SafeAreaProvider>
        <View style={styles.root}>
          <LaunchLoader />
        </View>
      </SafeAreaProvider>
    );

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
});
