// Orbit app entry: loads fonts, then shows sign-in, group setup, or the group with its five tabs.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, PanResponder, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { popupOpen } from './src/components/AppModal';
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
import { unreadChat } from './src/state/unread';
import { Header, TabBar, TabKey, ToastBanner } from './src/components/Chrome';
import { Release, UpdateBanner, UpdateCard } from './src/components/UpdateBanner';
import releaseNotes from './public/release-notes.json';
import { SignInScreen } from './src/screens/SignInScreen';
import { GroupSetupScreen } from './src/screens/GroupSetupScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { PlansScreen } from './src/screens/PlansScreen';
import { PlayScreen } from './src/screens/PlayScreen';
import { UsScreen } from './src/screens/UsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TourOverlay } from './src/tour/TourOverlay';
import { finishTour, tourNeeded } from './src/tour/api';
import { colors, isDark } from './src/theme';
import { onNotificationTap } from './src/lib/notifications';
import { installGlobalErrorReporting } from './src/lib/errors';
import { startUsage, usageTab } from './src/lib/usage';
import { OwnerStatsPage, SAMPLE_OWNER_STATS } from './src/components/OwnerStats';
import { requestStats } from './src/lib/owner';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { JoinPrompt } from './src/components/InviteBits';
import { usePendingInvite } from './src/lib/invite';
import { LaunchLoader } from './src/components/LaunchLoader';
import { Freeze } from './src/components/Freeze';
import { TabVisit } from './src/lib/tabVisit';
import { CollagePreview, WeeklyCollageMaker } from './src/components/WeeklyCollage';
import { initialMembers, ME, photos as samplePhotos } from './src/data/sample';
import { OrbitRing } from './src/components/OrbitRing';

installGlobalErrorReporting();

const TAB_ORDER: TabKey[] = ['today', 'chat', 'plans', 'play', 'us'];

// Emulator test copies only: an invisible label naming the code version they're running, so the test can
// wait until the newest test update has arrived before it starts (see .github/widget-test/warmup.py).
const TEST_MARKER =
  process.env.EXPO_PUBLIC_SAMPLE_APP === '1' || process.env.EXPO_PUBLIC_WIDGET_DEMO === '1'
    ? `bundle-${process.env.EXPO_PUBLIC_TEST_SHA || 'embedded'}`
    : null;

/** One tab: mounted on first visit, then kept (frozen while you're on another tab). Switching is instant. */
function Tab({ name, active, seen, visit, children }: { name: TabKey; active: TabKey; seen: Set<TabKey>; visit: number; children: React.ReactNode }) {
  if (name !== active && !seen.has(name)) return null;
  const on = name === active;
  return (
    <View style={on ? { flex: 1 } : { display: 'none' }}>
      <Freeze freeze={!on}>
        <TabVisit.Provider value={visit}>{children}</TabVisit.Provider>
      </Freeze>
    </View>
  );
}

function Main() {
  const { status, toast, switchGroup, groups, group, messages, me, members, mode } = useStore();
  const chatUnread = useMemo(() => unreadChat(messages, me.id, members.find((m) => m.id === me.id)?.chatSeenAt ?? null), [messages, me.id, members]);
  const [tab, setTab] = useState<TabKey>('today');
  const [settingsOpen, setSettingsOpen] = useState(false); // the Settings page (⚙️ in the top bar)
  // Swipe left or right anywhere on a tab to go to the next or previous one (like Instagram). It only
  // takes clearly sideways swipes, and gives way to anything that scrolls sideways itself (rows of
  // chips) or uses the swipe (replying to a chat message), and to pop-ups.
  const tabNowForSwipe = useRef(tab);
  tabNowForSwipe.current = tab;
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => !popupOpen() && Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2.2,
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_e, g) => {
          const far = Math.abs(g.dx) > 70;
          const flick = Math.abs(g.dx) > 35 && Math.abs(g.vx) > 0.45;
          if (!far && !flick) return;
          const i = TAB_ORDER.indexOf(tabNowForSwipe.current) + (g.dx < 0 ? 1 : -1);
          if (i >= 0 && i < TAB_ORDER.length) setTab(TAB_ORDER[i]);
        },
      }),
    []
  );
  const [touring, setTouring] = useState(false); // the app tour (new people, or replayed from Settings)
  const { markChatSeen } = useStore();
  // Each return to the chat tab is a new visit; leaving it counts everything there as read.
  // (Counted while rendering, so the chat already knows it's a new visit when it appears.)
  // Every tab counts its visits: coming back to one starts it fresh (at the top; the chat at the newest message).
  const [visits, setVisits] = useState<Record<TabKey, number>>({ today: 0, chat: 0, plans: 0, play: 0, us: 0 });
  const [visitTab, setVisitTab] = useState(tab);
  if (visitTab !== tab) {
    setVisitTab(tab);
    setVisits((v) => ({ ...v, [tab]: v[tab] + 1 }));
  }
  const chatVisit = visits.chat;
  const prevTab = useRef(tab);
  const tabNow = useRef(tab);
  tabNow.current = tab;
  const chatOpen = useCallback(() => tabNow.current === 'chat', []);
  useEffect(() => {
    if (tab !== 'chat' && prevTab.current === 'chat') markChatSeen(true);
    prevTab.current = tab;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  // Switching to another group always opens its Today tab (unless a notification chose a tab).
  // Worked out while rendering, so the new group never flashes up on the old tab.
  const keepTabOnSwitch = useRef(false);
  const [shownGroup, setShownGroup] = useState(group?.id);
  if (group?.id !== shownGroup) {
    setShownGroup(group?.id);
    if (shownGroup && group?.id && !keepTabOnSwitch.current && tab !== 'today') setTab('today');
    if (shownGroup && settingsOpen) setSettingsOpen(false); // e.g. after leaving a group from Settings
    keepTabOnSwitch.current = false;
  }
  // Usage for the owner's stats page: opens, minutes, and time on each tab (real accounts only).
  useEffect(() => {
    if (status === 'ready' && mode === 'live') startUsage();
  }, [status, mode]);
  useEffect(() => usageTab(tab), [tab]);
  // Tabs opened so far (each stays mounted after its first visit).
  const [seen, setSeen] = useState<Set<TabKey>>(() => new Set(['today']));
  useEffect(() => setSeen((s) => (s.has(tab) ? s : new Set([...s, tab]))), [tab]);
  const [invite, clearInvite] = usePendingInvite();
  // The launch animation stays until your group has loaded, then fades out over the app.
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
        if (d.open === 'stats') {
          // A crash or feedback alert (owners only): the stats button is on the Settings page.
          setSettingsOpen(true);
          requestStats();
        } else if (d.tab) setSettingsOpen(false);
        if (d.tab) {
          if (d.groupId) keepTabOnSwitch.current = true; // a notification picks its own tab, even in another group
          setTab(d.tab);
        }
      }),
    []
  );
  useEffect(() => {
    if (tappedGroup && groups.some((g) => g.id === tappedGroup)) {
      if (tappedGroup === group?.id) keepTabOnSwitch.current = false; // already there: no switch to protect
      switchGroup(tappedGroup);
      setTappedGroup(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tappedGroup, groups]);

  // Android back button: from any tab other than Today, go back to Today; on Today it closes the app as usual.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (status === 'ready' && settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (status === 'ready' && tab !== 'today') {
        setTab('today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [status, tab, settingsOpen]);
  // Signing out (or leaving your last group) closes Settings and the tour.
  useEffect(() => {
    if (status !== 'ready') {
      setSettingsOpen(false);
      setTouring(false);
    }
  }, [status]);
  // New people get the tour once, a second after they first land in a group.
  useEffect(() => {
    if (status !== 'ready' || mode !== 'live') return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    tourNeeded().then((needed) => {
      if (needed && alive) timer = setTimeout(() => alive && setTouring(true), 1000);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [status, mode]);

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
        <Header onSettings={() => setSettingsOpen(true)} />
        <View style={{ flex: 1 }} {...swipe.panHandlers}>
          {/* Tabs stay alive (asleep) once opened, so switching between them is instant. */}
          <Tab name="today" active={tab} seen={seen} visit={visits.today}>
            <TodayScreen />
          </Tab>
          <Tab name="chat" active={tab} seen={seen} visit={visits.chat}>
            <ChatScreen
              key={group?.id}
              active={tab === 'chat'}
              visit={chatVisit}
              isOpen={chatOpen}
              onOpenPlans={() => setTab('plans')}
              onOpenPlay={() => setTab('play')}
            />
          </Tab>
          <Tab name="plans" active={tab} seen={seen} visit={visits.plans}>
            <PlansScreen />
          </Tab>
          <Tab name="play" active={tab} seen={seen} visit={visits.play}>
            <PlayScreen onPlay={() => setTab('today')} />
          </Tab>
          <Tab name="us" active={tab} seen={seen} visit={visits.us}>
            <UsScreen />
          </Tab>
        </View>
        <TabBar active={tab} onChange={setTab} badges={{ chat: chatUnread }} />
        {settingsOpen && (
          <SettingsScreen
            onClose={() => setSettingsOpen(false)}
            onTour={() => {
              setSettingsOpen(false);
              setTouring(true);
            }}
          />
        )}
        {touring && (
          <TourOverlay
            onTab={setTab}
            onDone={() => {
              setTouring(false);
              setTab('today');
              finishTour();
            }}
          />
        )}
        <WeeklyCollageMaker />
        {invite && !invitedTo && <JoinPrompt code={invite} onClose={clearInvite} />}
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

/** Tells the app when your group has loaded, so the launch animation can fade away. */
function ReadySignal({ onReady }: { onReady: () => void }) {
  const { status } = useStore();
  useEffect(() => {
    if (status !== 'loading') onReady();
  }, [status, onReady]);
  return null;
}

export default function App() {
  const [loaded] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });
  // One launch animation from the very first frame until your group is ready (it's never swapped for
  // another copy, so it can't jump), then it fades away over Today.
  const [ready, setReady] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  // Web only: the Today ring with everyone posted (for checking the orbit animation).
  if (loaded && Platform.OS === 'web' && typeof location !== 'undefined' && location.search.includes('ring-preview')) {
    const all = initialMembers.map((m) => ({ ...m, photo: m.photo ?? samplePhotos.chai }));
    return (
      <View style={[styles.root, { justifyContent: 'center' }]}>
        <OrbitRing members={all} meId={ME} />
      </View>
    );
  }

  // Web only: the "what's new" update card with this version's notes (for checking the design).
  if (loaded && Platform.OS === 'web' && typeof location !== 'undefined' && location.search.includes('whatsnew-preview')) {
    return (
      <View style={[styles.root, { justifyContent: 'flex-end' }]}>
        <View style={{ width: '100%', maxWidth: 440, flex: 1 }}>
          <UpdateCard notes={[...releaseNotes.releases].reverse() as Release[]} small={false} onLater={() => {}} onOpen={() => {}} onRestart={() => {}} />
        </View>
      </View>
    );
  }

  // Web only: the owner's stats page with made-up numbers (for checking the design).
  if (loaded && Platform.OS === 'web' && typeof location !== 'undefined' && location.search.includes('stats-preview')) {
    return (
      <SafeAreaProvider>
        <OwnerStatsPage onClose={() => {}} sample={SAMPLE_OWNER_STATS} />
      </SafeAreaProvider>
    );
  }

  // Web only: every weekly-collage look with sample photos (for checking the designs).
  if (loaded && Platform.OS === 'web' && typeof location !== 'undefined' && location.search.includes('collage-preview')) {
    return (
      <ScrollView>
        <CollagePreview photos={Object.values(samplePhotos)} />
      </ScrollView>
    );
  }

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        {TEST_MARKER && <View accessible accessibilityLabel={TEST_MARKER} style={styles.testMarker} />}
        {loaded && (
          <StoreProvider>
            {/* On a wide screen the app sits in a phone-width column. */}
            <SafeAreaView style={styles.column} edges={['top', 'bottom']}>
              <ErrorBoundary>
                <Main />
              </ErrorBoundary>
            </SafeAreaView>
            <ReadySignal onReady={onReady} />
            <StatusBar style={isDark ? 'light' : 'dark'} />
          </StoreProvider>
        )}
        {!loaderGone && <LaunchLoader done={loaded && ready} onGone={() => setLoaderGone(true)} />}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  testMarker: { position: 'absolute', top: 0, left: 0, width: 2, height: 2, opacity: 0.01 },
  root: { flex: 1, backgroundColor: colors.paper, alignItems: 'center' },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.paper,
    ...(Platform.OS === 'web' ? { height: '100%' } : null),
  },
});
