// Crash and error reports. When something breaks on someone's phone, a short report goes to the
// client_errors table so we can find and fix it. Nothing personal is sent: the error text, where it
// happened and the app version.
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { isLive } from '../config';
import { db } from './supabase';

const sent = new Set<string>();
let count = 0;

export function reportError(e: unknown, context: string) {
  try {
    if (!isLive || Platform.OS === 'web') return;
    const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : JSON.stringify(e));
    const message = err.message.slice(0, 500);
    // Network hiccups aren't bugs; and don't send the same report twice or flood the table.
    if (/network|fetch|timeout|no internet/i.test(message)) return;
    const key = `${context}|${message}`;
    if (sent.has(key) || count >= 20) return;
    sent.add(key);
    count += 1;
    const version = `${Constants.expoConfig?.version ?? '?'} ${Platform.OS}`;
    db()
      .auth.getSession()
      .then(({ data }) => {
        if (!data.session) return;
        db()
          .from('client_errors')
          .insert({ message, stack: (err.stack ?? '').slice(0, 4000), context: `${context} · ${version}`.slice(0, 200) })
          .then(() => {});
      });
  } catch {
    // Reporting must never cause a second problem.
  }
}

/** Catches errors nothing else caught, reports them, then lets the normal handling continue. */
export function installGlobalErrorReporting() {
  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler: () => (e: unknown, fatal?: boolean) => void;
      setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void;
    };
  };
  const utils = g.ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    reportError(e, fatal ? 'crash' : 'uncaught');
    previous(e, fatal);
  });
}
