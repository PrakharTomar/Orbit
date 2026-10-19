// Settings the app needs before it draws anything (theme, language). They're saved in a tiny file on
// the phone (localStorage on the web) and read synchronously at start. Changing one restarts the
// app's screens, because screens set their colours and words once, when they load.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';

export function readStartupSetting<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const ok = (v: unknown): v is T => typeof v === 'string' && (allowed as readonly string[]).includes(v);
  try {
    if (Platform.OS === 'web') {
      const v = globalThis.localStorage?.getItem(`orbit.${name}.v1`);
      return ok(v) ? v : fallback;
    }
    const f = new File(Paths.document, `orbit-${name}.txt`);
    if (!f.exists) return fallback;
    const v = f.textSync().trim();
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Saves the setting and restarts the screens. Returns false if the app has to be reopened by hand. */
export async function applyStartupSetting(name: string, value: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(`orbit.${name}.v1`, value);
      window.location.reload();
      return true;
    }
    const f = new File(Paths.document, `orbit-${name}.txt`);
    if (!f.exists) f.create();
    f.writeSync(value);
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
