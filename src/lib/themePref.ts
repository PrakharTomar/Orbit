// Light, Dark or System: which colours Orbit uses. Saved on the phone and read the instant the app
// starts (before anything is drawn), so the right colours show from the first frame.
// Changing it restarts the app's screens, because every screen sets its colours once, at start.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';

export type ThemePref = 'light' | 'dark' | 'system';
export const DEFAULT_THEME: ThemePref = 'light';
const WEB_KEY = 'orbit.theme.v1';
const FILE_NAME = 'orbit-theme.txt';

const valid = (v: unknown): ThemePref | null => (v === 'light' || v === 'dark' || v === 'system' ? v : null);

export function readThemePref(): ThemePref {
  try {
    if (Platform.OS === 'web') return valid(globalThis.localStorage?.getItem(WEB_KEY)) ?? DEFAULT_THEME;
    const f = new File(Paths.document, FILE_NAME);
    return f.exists ? (valid(f.textSync().trim()) ?? DEFAULT_THEME) : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Saves the choice and restarts the screens. Returns false if the app has to be reopened by hand. */
export async function applyThemePref(pref: ThemePref): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_KEY, pref);
      window.location.reload();
      return true;
    }
    const f = new File(Paths.document, FILE_NAME);
    if (!f.exists) f.create();
    f.writeSync(pref);
  } catch {
    return false;
  }
  try {
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
}
