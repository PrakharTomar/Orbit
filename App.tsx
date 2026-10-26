// Orbit app entry: loads fonts, then shows sign-in, group setup, or the group with its five tabs.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, PanResponder, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { popupOpen } from './src/components/AppModal';
import { perfLabel, perfMark, renders } from './src/lib/perfMark';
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
import { TabVisit } from './src/lib/tabVisit';
import { pagerFrame, tabFrame, tourScroller } from './src/tour/spots';
import { CollagePreview, WeeklyCollageMaker } from './src/components/WeeklyCollage';
import { GridPictureMaker } from './src/components/GridDone';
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

// The five screens skip redrawing when the app frame around them redraws (they redraw for their own data).
const TodayM = React.memo(TodayScreen);
const ChatM = React.memo(ChatScreen);
const PlansM = React.memo(PlansScreen);
const PlayM = React.memo(PlayScreen);
const UsM = React.memo(UsScreen);

/** The tab bar, with the chat's unread count (worked out here, so only the bar redraws for new messages). */
function ChatBadgeTabBar({ active, onChange }: { active: TabKey; onChange: (t: TabKey) => void }) {
  const { messages, me, seenAt: seenMap } = useStore();
  const seenAt = seenMap[me.id] ?? null;
  const chatUnread = useMemo(() => unreadChat(messages, me.id, seenAt), [messages, me.id, seenAt]);
  return <TabBar active={active} onChange={onChange} badges={{ chat: chatUnread }} />;
}

function ToastHost() {
  const { toast } = useStore();
  return <ToastBanner toast={toast} />;
}

/**
 * One tab, as a page in a strip of five laid side by side (Today, Chat, Plans, Play, Us). The strip
 * follows your finger when you swipe, so the next tab slides in as you drag.
 *
 * Once opened, every tab stays laid out just off screen; switching only moves the strip. (Hiding a tab
 * and showing it again made the phone work out its whole layout again, which caused a pause of up to
 * half a second on each switch.) Tabs off screen are hidden from screen readers and can't be touched,
 * and they only redraw when their own data changes.
 */
function Tab({
  name,
  active,
  mounted,
  visit,
  pos,
  width,
  children,
}: {
  name: TabKey;
  active: TabKey;
  mounted: boolean;
  visit: number;
  pos: Animated.Value;
  width: number;
  children: React.ReactNode;
}) {
  const i = TAB_ORDER.indexOf(name);
  const x = useMemo(() => Animated.multiply(Animated.subtract(i, pos), width), [i, pos, width]);
  const on = name === active;
  if (!mounted && !on) return null;
  const style = width > 0 ? [StyleSheet.absoluteFill, { transform: [{ translateX: x }] }] : on ? { flex: 1 } : { display: 'none' as const };
  return (
    <Animated.View
      ref={tabFrame(name)}
      collapsable={false}
      style={style}
      pointerEvents={on ? 'auto' : 'none'}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!on}
    >
      <TabVisit.Provider value={visit}>{children}</TabVisit.Provider>
    </Animated.View>
  );
}

function Main() {
  // Main only reads what decides the layout; the screens, the tab bar's chat badge and toasts read their
  // own parts of the store, so a new message or a toast doesn't redraw every tab.
  const { status, switchGroup, groups, group, mode } = useStore();
  const [tab, setTab] = useState<TabKey>('today');
  const [settingsOpen, setSettingsOpen] = useState(false); // the Settings page (⚙️ in the top bar)
  // Swiping between tabs, like Instagram: the strip of tabs follows your finger (you see the next tab
  // coming in), and when you let go it glides to the next tab if you swiped far or fast enough, or
  // back if not. `pos` is the tab position on screen (2.5 = halfway between Plans and Play); the
  // movement runs on the phone's animation thread. Clearly sideways drags only; anything that scrolls
  // sideways itself (rows of chips), swipe-to-reply on a chat message, and pop-ups come first.
  const pos = useRef(new Animated.Value(0)).current;
  const [pageW, setPageW] = useState(0);
  const pageWRef = useRef(0);
  pageWRef.current = pageW;
  const index = TAB_ORDER.indexOf(tab);
  const indexRef = useRef(index);
  indexRef.current = index;
  const dragging = useRef(false);
  const [gliding, setGliding] = useState<TabKey | null>(null); // where the tab bar points during a glide
  useLayoutEffect(() => {
    if (!dragging.current) pos.setValue(index);
  }, [index, pos]);
  const goTo = useCallback(
    (t: TabKey) => {
      perfMark(`tap to ${t}`);
      pos.stopAnimation();
      dragging.current = false;
      setGliding(null);
      pos.setValue(TAB_ORDER.indexOf(t));
      setTab(t);
    },
    [pos]
  );
  const pager = useMemo(() => {
    const finish = (dx: number, vx: number) => {
      const w = pageWRef.current || 1;
      const i = indexRef.current;
      let target = i;
      if (dx < -w * 0.3 || (dx < -20 && vx < -0.3)) target = i + 1;
      else if (dx > w * 0.3 || (dx > 20 && vx > 0.3)) target = i - 1;
      target = Math.max(0, Math.min(TAB_ORDER.length - 1, target));
      const here = i - dx / w;
      const left = Math.abs(target - here) * w; // pixels still to travel
      const speed = Math.max(Math.abs(vx), 1.4); // px per ms: a fast flick finishes fast
      const duration = Math.max(110, Math.min(280, left / speed));
      if (target !== i) setGliding(TAB_ORDER[target]);
      perfMark(`glide to ${TAB_ORDER[target]}`);
      Animated.timing(pos, { toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        dragging.current = false;
        setGliding(null);
        if (finished && target !== indexRef.current) {
          perfMark(`switch to ${TAB_ORDER[target]}`);
          setTab(TAB_ORDER[target]);
        }
      });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) =>
        !popupOpen() && pageWRef.current > 0 && Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
      onPanResponderGrant: () => {
        perfMark('drag', 2000);
        dragging.current = true;
        pos.stopAnimation();
      },
      onPanResponderMove: (_e, g) => {
        const w = pageWRef.current || 1;
        const i = indexRef.current;
        let dx = g.dx;
        // Past the first or last tab it stretches a little, then stops.
        if ((i === 0 && dx > 0) || (i === TAB_ORDER.length - 1 && dx < 0)) dx = dx * 0.25;
        pos.setValue(i - dx / w);
      },
      onPanResponderRelease: (_e, g) => finish(g.dx, g.vx),
      onPanResponderTerminate: () => finish(0, 0),
      onPanResponderTerminationRequest: () => false,
    });
  }, [pos]);
  // Shortly after opening, the other tabs are set up one by one (nearest first) in the quiet moments, so
  // the first swipe to each is already smooth; opening Orbit itself isn't slowed down.
  const [mounted, setMounted] = useState<Set<TabKey>>(() => new Set(['today']));
  useEffect(() => {
    if (status !== 'ready') return;
    let alive = true;
    const order = [...TAB_ORDER].sort((a, b) => Math.abs(TAB_ORDER.indexOf(a) - index) - Math.abs(TAB_ORDER.indexOf(b) - index));
    let k = 0;
    const next = () => {
      if (!alive) return;
      const t = order.find((o, j) => j >= k && !mountedRef.current.has(o));
      if (!t) return;
      k = order.indexOf(t) + 1;
      setMounted((m) => new Set([...m, t]));
      timer = setTimeout(next, 450);
    };
    let timer = setTimeout(next, 900);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const mountedRef = useRef(mounted);
  mountedRef.current = mounted;
  const [touring, setTouring] = useState(false); // the app tour (new people, or replayed from Settings)
  const { markChatSeen } = useStore();
  const openPlans = useCallback(() => goTo('plans'), [goTo]);
  const openPlay = useCallback(() => goTo('play'), [goTo]);
  const openToday = useCallback(() => goTo('today'), [goTo]);
  // Each return to the chat tab is a new visit (the chat uses it to place its unread line and jump to
  // the newest message); leaving it counts everything there as read. Counted while rendering, so the
  // chat already knows it's a new visit when it appears.
  const [chatVisit, setChatVisit] = useState(0);
  const [visitTab, setVisitTab] = useState(tab);
  if (visitTab !== tab) {
    setVisitTab(tab);
    if (tab === 'chat') setChatVisit((v) => v + 1);
  }
  // Every other tab starts fresh at the top: the one you leave is scrolled back up while it's off
  // screen (directly, without redrawing it), so it slides back in already fresh.
  const leftTab = useRef(tab);
  useEffect(() => {
    if (leftTab.current !== tab) tourScroller(leftTab.current)?.scrollTo(0, false);
    leftTab.current = tab;
  }, [tab]);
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
  // The tab you open is set up straight away if it wasn't yet.
  useEffect(() => setMounted((m) => (m.has(tab) ? m : new Set([...m, tab]))), [tab]);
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
        <View ref={pagerFrame} collapsable={false} style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setPageW(Math.round(e.nativeEvent.layout.width))} {...pager.panHandlers}>
          {/* Tabs stay alive (asleep) once opened, so switching between them is instant. */}
          <Tab name="today" active={tab} mounted={mounted.has('today')} visit={0} pos={pos} width={pageW}>
            <TodayM />
          </Tab>
          <Tab name="chat" active={tab} mounted={mounted.has('chat')} visit={chatVisit} pos={pos} width={pageW}>
            <ChatM
              key={group?.id}
              active={tab === 'chat'}
              visit={chatVisit}
              isOpen={chatOpen}
              onOpenPlans={openPlans}
              onOpenPlay={openPlay}
            />
          </Tab>
          <Tab name="plans" active={tab} mounted={mounted.has('plans')} visit={0} pos={pos} width={pageW}>
            <PlansM />
          </Tab>
          <Tab name="play" active={tab} mounted={mounted.has('play')} visit={0} pos={pos} width={pageW}>
            <PlayM onPlay={openToday} />
          </Tab>
          <Tab name="us" active={tab} mounted={mounted.has('us')} visit={0} pos={pos} width={pageW}>
            <UsM />
          </Tab>
        </View>
        <ChatBadgeTabBar active={gliding ?? tab} onChange={goTo} />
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
        <GridPictureMaker demo={mode !== 'live'} />
        {invite && !invitedTo && <JoinPrompt code={invite} onClose={clearInvite} />}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {body}
      <UpdateBanner />
      <ToastHost />
    </View>
  );
}

/**
 * Emulator test copies only: counts how smoothly the app's JavaScript keeps up (frames drawn, frames
 * that took too long, the worst one), as hidden text the speed test reads before and after its work.
 */
function JsFrameMeter() {
  const [text, setText] = useState('jsframes 0 long 0 worst 0');
  const [slowText, setSlowText] = useState('slow');
  useEffect(() => {
    const slow: Record<string, number> = {};
    let frames = 0;
    let long = 0;
    let worst = 0;
    let last = 0;
    let alive = true;
    let raf = 0;
    const loop = (t: number) => {
      if (last) {
        const gap = t - last;
        frames += 1;
        if (gap > 34) {
          long += 1;
          const l = perfLabel();
          slow[l] = (slow[l] ?? 0) + Math.round(gap - 16.7);
        }
        if (gap > worst) worst = gap;
      }
      last = t;
      if (alive) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const tick = setInterval(() => {
      setText(`jsframes ${frames} long ${long} worst ${Math.round(worst)} renders ${renders.n}`);
      setSlowText(
        'slow ' +
          Object.entries(slow)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${k}=${v}`)
            .join('; ')
      );
    }, 1000);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(tick);
    };
  }, []);
  return (
    <>
      <Text style={[styles.testMarker, { left: 120 }]}>{text}</Text>
      <Text style={[styles.testMarker, { left: 240 }]}>{slowText}</Text>
    </>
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
        {TEST_MARKER && <Text style={styles.testMarker}>{TEST_MARKER}</Text>}
        {TEST_MARKER && <JsFrameMeter />}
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
  testMarker: { position: 'absolute', bottom: 0, left: 0, fontSize: 8, color: colors.paper }, // blends into the background
  root: { flex: 1, backgroundColor: colors.paper, alignItems: 'center' },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.paper,
    ...(Platform.OS === 'web' ? { height: '100%' } : null),
  },
});
