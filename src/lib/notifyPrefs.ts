// Which notifications you want, and quiet hours. Kept on the phone (for reminders the phone schedules)
// and copied to your profile (so the server skips chat, reaction and plan pushes you've turned off).
import AsyncStorage from '@react-native-async-storage/async-storage';

export type NotifyPrefs = {
  game: boolean; // 8 am game, Same Shot at 5 pm
  photo: boolean; // 1 pm photo nudge
  question: boolean; // 8 pm question
  lastCall: boolean; // 9:30 pm last call
  weekly: boolean; // Monday weekly game, Sunday episode
  reminders: boolean; // group reminders
  plans: boolean; // plan day-of reminders, check-ins, bill splits
  chat: boolean; // chat messages
  reactions: boolean; // someone reacted to you
  quietFrom: string | null; // "23:00"
  quietTo: string | null; // "08:00"
};

export const DEFAULT_PREFS: NotifyPrefs = {
  game: true,
  photo: true,
  question: true,
  lastCall: true,
  weekly: true,
  reminders: true,
  plans: true,
  chat: true,
  reactions: true,
  quietFrom: null,
  quietTo: null,
};

const KEY = 'orbit.notifyPrefs.v1';

export async function loadPrefs(): Promise<NotifyPrefs> {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function savePrefs(p: NotifyPrefs) {
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}

/** The part the server needs. */
export function serverPrefs(p: NotifyPrefs) {
  return { chat: p.chat, reactions: p.reactions, plans: p.plans, quietFrom: p.quietFrom, quietTo: p.quietTo };
}

/** Whether "HH:MM" falls inside quiet hours (which may run past midnight). */
export function inQuietHours(hhmm: string, p: NotifyPrefs): boolean {
  const { quietFrom: a, quietTo: b } = p;
  if (!a || !b || a === b) return false;
  return a < b ? hhmm >= a && hhmm < b : hhmm >= a || hhmm < b;
}
