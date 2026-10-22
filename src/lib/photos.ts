// Shrinks a photo and uploads it to the group's private photo folder.
// Photos are resized to 1080 px wide and compressed to roughly 150-250 KB,
// which keeps a whole group inside Supabase's free 1 GB for about a year.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import { db } from './supabase';
import { tr } from './i18n';

export async function shrink(uri: string, compress = 0.6): Promise<string> {
  const context = ImageManipulator.ImageManipulator.manipulate(uri, { maxWidth: 1080 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress });
  return saved.uri;
}

/** Uploads a photo and returns its storage path: <group>/<user>/<day>-<random>.jpg */
export async function uploadPhoto(uri: string, groupId: string, userId: string, day: string, compress = 0.6): Promise<string> {
  const small = await shrink(uri, compress);
  // In a browser the shrunk photo is a blob link, which fetch reads; on phones it's a file.
  const bytes = Platform.OS === 'web' ? await (await fetch(small)).arrayBuffer() : await new File(small).arrayBuffer();
  const path = `${groupId}/${userId}/${day}-${Crypto.randomUUID().slice(0, 8)}.jpg`;
  const { error } = await db().storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(tr('Photo upload failed: {0}', error.message));
  return path;
}

// Photo and voice links are signed for 7 days and remembered on the phone, so the same link is reused
// across app opens. The phone's image cache then keeps the picture, and it isn't downloaded again
// (which keeps us well inside the free download allowance).
const LINK_DAYS = 7;
const REUSE_UNTIL = 24 * 3600_000; // get a fresh link once less than a day is left
const CACHE_KEY = 'orbit.links.v1';
const urlCache = new Map<string, { url: string; expires: number }>();
let loaded: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadCache() {
  if (!loaded) {
    loaded = AsyncStorage.getItem(CACHE_KEY)
      .then((raw) => {
        const now = Date.now();
        for (const [k, v] of Object.entries(JSON.parse(raw ?? '{}') as Record<string, { url: string; expires: number }>)) {
          if (v.expires > now + REUSE_UNTIL) urlCache.set(k, v);
        }
      })
      .catch(() => {});
  }
  return loaded;
}

function saveSoon() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(urlCache))).catch(() => {});
  }, 1000);
}

/** Turns private storage paths into links the app can show, reusing remembered links when possible. */
export async function viewUrls(paths: string[], bucket: 'photos' | 'voice' = 'photos'): Promise<Record<string, string>> {
  await loadCache();
  const now = Date.now();
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const p of paths) {
    if (p === 'expired') continue; // cleaned up after its time (see the storage clean-up job)
    const hit = urlCache.get(`${bucket}:${p}`);
    if (hit && hit.expires > now + REUSE_UNTIL) out[p] = hit.url;
    else missing.push(p);
  }
  if (missing.length) {
    const { data, error } = await db()
      .storage.from(bucket)
      .createSignedUrls([...new Set(missing)], LINK_DAYS * 86400);
    if (error) throw new Error(tr('Could not load {0}: {1}', bucket === 'voice' ? tr('voice notes') : tr('photos'), error.message));
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) {
        urlCache.set(`${bucket}:${item.path}`, { url: item.signedUrl, expires: now + LINK_DAYS * 86400_000 });
        out[item.path] = item.signedUrl;
      }
    }
    saveSoon();
  }
  return out;
}
