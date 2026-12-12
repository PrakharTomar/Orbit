// Which version of the Android app (APK) this phone has, and whether a newer APK is out.
//
// Everyday changes reach phones as automatic updates. Phone-level changes need a new APK; when one is
// out, public/release-notes.json says so in its "apk" entry (version, download link, what's new), and
// the app offers it (see ApkUpdateCard in UpdateBanner.tsx). Phones read the web copy of that file, so
// a phone on an old APK still finds out about the new one.
import { Platform } from 'react-native';
import * as Updates from 'expo-updates';
import bundled from '../../public/release-notes.json';
import { WEB_URL } from '../config';

export type Item = string | { en: string; hi?: string };
export type ApkInfo = { version: string; url: string; sizeMb?: number; notes?: Item[] };

const parse = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);

/** a > b, comparing "1.4.0"-style versions. */
export function newerThan(a: string, b: string): boolean {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

/** This phone's APK version ("1.3.3"), or null on the web or in development. */
export function installedVersion(): string | null {
  if (Platform.OS !== 'android') return null;
  const v = Updates.runtimeVersion ?? '';
  return /^\d+\.\d+\.\d+$/.test(v) ? v : null;
}

/** Whether this phone's APK is at least the given version. */
export const atLeast = (v: string) => {
  const mine = installedVersion();
  return mine !== null && !newerThan(v, mine);
};

/** The newest APK, as this copy of the app knows it (the web version uses this for its download button). */
export const bundledApk = (bundled as { apk?: ApkInfo }).apk ?? null;

// Emulator tests can pretend a newer APK is out (EXPO_PUBLIC_FAKE_APK=1); never set for real builds.
const FAKE: ApkInfo | null =
  process.env.EXPO_PUBLIC_FAKE_APK === '1'
    ? {
        version: '99.0.0',
        url: 'https://github.com/PrakharTomar/Orbit/releases/download/build-10/orbit-1.3.3-build-10.apk',
        sizeMb: 41,
        notes: ['Test release'],
      }
    : null;

/** The newest APK, if it's newer than the one on this phone (null when up to date, offline or on the web). */
export async function newerApk(): Promise<ApkInfo | null> {
  const mine = installedVersion();
  if (!mine) return null;
  if (FAKE) return FAKE;
  try {
    const res = await fetch(`${WEB_URL}/release-notes.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const apk = ((await res.json()) as { apk?: ApkInfo }).apk;
    return apk && apk.url && newerThan(apk.version, mine) ? apk : null;
  } catch {
    return null;
  }
}
