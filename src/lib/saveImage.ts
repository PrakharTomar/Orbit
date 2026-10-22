// Save a picture straight to the phone (no share sheet). On Android the first save asks you to pick a
// folder once (Pictures is suggested); Orbit remembers it and saves there from then on, where the gallery
// picks it up. On the web it opens the picture in a new tab.
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { tr } from './i18n';

const KEY = 'orbit.saveFolder';

function ask(): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      tr('Pick where to save'),
      tr('Choose a folder for Orbit’s photos once. Pictures is a good one: open it, then tap “Use this folder”. Orbit saves there from now on and the photos show up in your gallery.'),
      [
        { text: tr('Cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: tr('Pick folder'), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  );
}

async function folder(fresh: boolean): Promise<Directory | null> {
  if (!fresh) {
    const saved = await AsyncStorage.getItem(KEY).catch(() => null);
    if (saved) return new Directory(saved);
  }
  if (!(await ask())) return null;
  // Start the picker in Pictures (the phone may ignore this and start elsewhere).
  const start = 'content://com.android.externalstorage.documents/document/primary%3APictures';
  const dir = await Directory.pickDirectoryAsync(start);
  AsyncStorage.setItem(KEY, dir.uri).catch(() => {});
  return dir;
}

// Online photos are downloaded to the phone's cache first, and their bytes read.
async function readBytes(src: string): Promise<Uint8Array> {
  if (!/^https?:/i.test(src)) return new File(src).bytes();
  const target = new File(Paths.cache, `save-${Date.now()}.jpg`);
  const local = await File.downloadFileAsync(src, target, { idempotent: true });
  try {
    return await local.bytes();
  } finally {
    local.delete();
  }
}

// A new file in the chosen folder (removed again if writing fails).
async function writeInto(dir: Directory, name: string, bytes: Uint8Array) {
  const file = dir.createFile(name, 'image/jpeg');
  try {
    await file.write(bytes);
  } catch (e) {
    try {
      file.delete();
    } catch {
      // nothing more to tidy
    }
    throw e;
  }
}

/** Saves the picture; 'saved', 'cancelled' (you closed the picker) or 'failed'. */
export async function saveImage(src: string): Promise<'saved' | 'cancelled' | 'failed'> {
  const name = `Orbit-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.jpg`;
  try {
    if (Platform.OS === 'web') {
      window.open(src, '_blank');
      return 'saved';
    }
    if (Platform.OS !== 'android') return 'failed';
    let dir = await folder(false);
    if (!dir) return 'cancelled';
    const bytes = await readBytes(src);
    try {
      await writeInto(dir, name, bytes);
    } catch {
      // The folder may be gone or its permission taken back: ask once more.
      dir = await folder(true);
      if (!dir) return 'cancelled';
      await writeInto(dir, name, bytes);
    }
    return 'saved';
  } catch (e) {
    if (String(e).toLowerCase().includes('cancel')) return 'cancelled';
    return 'failed';
  }
}
