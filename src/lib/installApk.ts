// Getting a new APK onto the phone. This app version can't install it by itself, so it opens the
// download in the browser: the browser downloads it, then the person opens the file and taps Update.
import { Linking } from 'react-native';

/** Whether this phone can download and install the new APK without leaving Orbit. */
export const installsInApp = () => false;

export async function installApk(url: string, _onProgress?: (fraction: number) => void): Promise<'browser'> {
  await Linking.openURL(url);
  return 'browser';
}
