// App usage, for the owner's stats page: how often Orbit is opened, how long it's used, and on which tab.
// Only counts and seconds are sent, never what was on screen. They're added up on the phone and sent
// every couple of minutes and whenever Orbit goes to the background.
import { AppState, AppStateStatus, Platform } from 'react-native';
import Constants from 'expo-constants';
import { db } from './supabase';

type Tab = 'today' | 'chat' | 'plans' | 'play' | 'us';

const EVERY = 2 * 60 * 1000; // send at most every 2 minutes while open
const MAX_GAP = 10 * 60 * 1000; // a gap longer than this between counts means the phone slept: don't count it

let started = false;
let tab: Tab = 'today';
let activeSince: number | null = null; // when this stretch of use began (null while in the background)
let tabSince = 0;
let opens = 0;
let seconds = 0;
let tabs: Partial<Record<Tab, number>> = {};
let timer: ReturnType<typeof setInterval> | null = null;

/** Adds the time since the last count to the total and to the current tab. */
function count(now: number) {
  if (activeSince === null) return;
  const s = now - activeSince;
  const t = now - tabSince;
  if (s > 0 && s < MAX_GAP) seconds += s / 1000;
  if (t > 0 && t < MAX_GAP) tabs[tab] = (tabs[tab] ?? 0) + t / 1000;
  activeSince = now;
  tabSince = now;
}

function send() {
  count(Date.now());
  if (opens === 0 && seconds < 1) return;
  const payload = {
    n_opens: opens,
    n_seconds: Math.round(seconds),
    tab_seconds: Object.fromEntries(Object.entries(tabs).map(([k, v]) => [k, Math.round(v ?? 0)])),
    app_version: `${Constants.expoConfig?.version ?? '?'} ${Platform.OS}`,
  };
  opens = 0;
  seconds = 0;
  tabs = {};
  // Best effort: if it fails (no internet), those few minutes just aren't counted.
  db()
    .rpc('log_usage', payload)
    .then(
      () => {},
      () => {}
    );
}

function onChange(state: AppStateStatus) {
  const now = Date.now();
  if (state === 'active') {
    if (activeSince !== null) return;
    activeSince = now;
    tabSince = now;
    opens += 1;
    timer ??= setInterval(send, EVERY);
  } else if (activeSince !== null) {
    send();
    activeSince = null;
    if (timer) clearInterval(timer);
    timer = null;
  }
}

/** Starts counting (once you're signed in to the real app). Safe to call more than once. */
export function startUsage() {
  if (started) return;
  started = true;
  AppState.addEventListener('change', onChange);
  if (AppState.currentState === 'active' || Platform.OS === 'web') onChange('active');
}

/** The tab you're on now. */
export function usageTab(next: Tab) {
  if (next === tab) return;
  count(Date.now());
  tab = next;
}
