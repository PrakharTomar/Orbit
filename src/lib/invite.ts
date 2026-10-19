// Invite links: https://orbit-delhi.expo.app/join?invite=ABC123 (or orbit://join?invite=ABC123).
// Opening one remembers the code (even through Google sign-in), then offers to join that group.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WEB_URL } from '../config';

const KEY = 'orbit.pendingInvite.v1';

export function inviteLink(code: string) {
  return `${WEB_URL}/join?invite=${encodeURIComponent(code)}`;
}

/** Pulls a 6-character invite code out of a link, or returns null. */
export function parseInvite(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /[?&]invite=([0-9A-Za-z]{6})(?:[&#]|$)/.exec(url);
  return m ? m[1].toUpperCase() : null;
}

/** The invite code the app was opened with (kept until it's used or dismissed). */
export function usePendingInvite(): [string | null, () => void] {
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const take = (url: string | null | undefined) => {
      const c = parseInvite(url);
      if (!c) return false;
      if (alive) setCode(c);
      AsyncStorage.setItem(KEY, c).catch(() => {});
      return true;
    };
    (async () => {
      let found = false;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        found = take(window.location.href);
        // Tidy the address bar so a refresh doesn't ask again.
        if (found) window.history.replaceState(null, '', '/');
      } else {
        found = take(await Linking.getInitialURL().catch(() => null));
      }
      if (!found) {
        const saved = await AsyncStorage.getItem(KEY).catch(() => null);
        if (saved && alive) setCode(saved);
      }
    })();
    const sub = Linking.addEventListener('url', ({ url }) => take(url));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const clear = useCallback(() => {
    setCode(null);
    AsyncStorage.removeItem(KEY).catch(() => {});
  }, []);

  return [code, clear];
}

/** True on an iPhone or iPad browser that hasn't been added to the Home Screen yet. */
export function canAddToHomeScreen(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = (navigator as any).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  return ios && !standalone;
}
