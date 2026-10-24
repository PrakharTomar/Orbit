// Feedback from the Us tab, and the owner's stats page (only the people listed as Orbit's owners can
// open it; the database checks that, not the app).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { db } from './supabase';
import { tr, trMessage } from './i18n';

export type OwnerStats = {
  today: string;
  people: number;
  new_people_7: number;
  groups: number;
  active_today: number;
  active_7: number;
  active_30: number;
  opens_7: number;
  minutes_7: number;
  days: { day: string; people: number; opens: number; minutes: number }[];
  tabs: Partial<Record<'today' | 'chat' | 'plans' | 'play' | 'us', number>>; // minutes, last 30 days
  games: { id: string; daily: number; rounds: number; players: number }[];
  week: { messages: number; photos: number; answers: number; plans: number; rounds: number };
  members: {
    id: string;
    name: string | null;
    groups: string | null;
    joined: string | null;
    last_active: string | null;
    days_30: number;
    minutes_30: number;
    version: string | null;
  }[];
  rating: { average: number | null; count: number };
  feedback: { id: number; name: string; rating: number | null; body: string | null; context: string | null; at: string; groups?: string | null }[];
  errors_7: number;
  refusals_7: number;
  errors: { id: number; name: string; message: string; context: string | null; at: string }[];
  storage: { database_mb: number; files_mb: number };
};

function message(e: unknown): string {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/network|fetch/i.test(m)) return tr('No internet connection. Check it and try again.');
  return trMessage(m);
}

/** Sends feedback. Returns null when it went, or the problem in plain words. */
export async function sendFeedback(stars: number | null, words: string): Promise<string | null> {
  try {
    const ctx = `Settings · ${Constants.expoConfig?.version ?? '?'} ${Platform.OS}`;
    const { error } = await db().rpc('send_feedback', { stars, words, ctx });
    return error ? message(error) : null;
  } catch (e) {
    return message(e);
  }
}

export async function amOwner(): Promise<boolean> {
  try {
    const { data, error } = await db().rpc('am_owner');
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function loadOwnerStats(): Promise<{ stats: OwnerStats | null; error: string | null }> {
  try {
    const { data, error } = await db().rpc('owner_stats');
    if (error) return { stats: null, error: message(error) };
    return { stats: data as OwnerStats, error: null };
  } catch (e) {
    return { stats: null, error: message(e) };
  }
}

// A crash or feedback notification opens the stats page. The tap can come before the Us tab exists,
// so it's remembered until the page is ready to open.
let wanted = false;
const listeners = new Set<() => void>();
export function requestStats() {
  wanted = true;
  listeners.forEach((l) => l());
}
export function takeStatsRequest(): boolean {
  const w = wanted;
  wanted = false;
  return w;
}
export function onStatsRequest(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
