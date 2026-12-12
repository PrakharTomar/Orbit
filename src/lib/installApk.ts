// Getting a new APK onto the phone.
//
// From app version 1.4.0 Orbit does it itself: it downloads the APK (with progress), then hands it to
// Android's installer, which asks the person to confirm. The first time, Android also asks to allow
// Orbit to install apps. Android only accepts the file as an update if it's signed with the same key as
// the installed Orbit, so a tampered download can't replace it.
//
// Older versions can't install by themselves, so they open the download in the browser instead.
import { Linking } from 'react-native';
import { DownloadTask, File, Paths } from 'expo-file-system';
import { atLeast } from './appVersion';

/** Whether this phone can download and install the new APK without leaving Orbit. */
export const installsInApp = () => atLeast('1.4.0');

export async function installApk(url: string, onProgress?: (fraction: number) => void): Promise<'browser' | 'installer'> {
  if (!installsInApp()) {
    await Linking.openURL(url);
    return 'browser';
  }
  const IntentLauncher = await import('expo-intent-launcher');
  // One file per download link, so tapping Update again after cancelling doesn't download it twice.
  const name = `orbit-update-${url.replace(/[^a-z0-9]+/gi, '-').slice(-60)}.apk`;
  const file = new File(Paths.cache, name);
  if (!file.exists) {
    // Download under a temporary name and rename only when complete, so a broken download is never used.
    const part = new File(Paths.cache, `${name}.part`);
    if (part.exists) part.delete();
    const task = new DownloadTask(url, part, {
      onProgress: (p) => {
        if (p.totalBytes > 0) onProgress?.(Math.min(0.99, p.bytesWritten / p.totalBytes));
      },
    });
    const done = await task.downloadAsync();
    if (!done || done.size < 1_000_000) throw new Error('Download incomplete');
    done.rename(name);
  }
  onProgress?.(1);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION: lets the installer read the file
  });
  return 'installer';
}
