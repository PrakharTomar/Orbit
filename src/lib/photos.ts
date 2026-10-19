// Shrinks a photo and uploads it to the group's private photo folder.
// Photos are resized to 1080 px wide and compressed to roughly 150-250 KB,
// which keeps a whole group inside Supabase's free 1 GB for about a year.
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import { db } from './supabase';

export async function shrink(uri: string): Promise<string> {
  const context = ImageManipulator.ImageManipulator.manipulate(uri, { maxWidth: 1080 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.6 });
  return saved.uri;
}

/** Uploads a photo and returns its storage path: <group>/<user>/<day>-<random>.jpg */
export async function uploadPhoto(uri: string, groupId: string, userId: string, day: string): Promise<string> {
  const small = await shrink(uri);
  const bytes = await new File(small).arrayBuffer();
  const path = `${groupId}/${userId}/${day}-${Crypto.randomUUID().slice(0, 8)}.jpg`;
  const { error } = await db().storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
  return path;
}

const urlCache = new Map<string, { url: string; expires: number }>();

/** Turns private storage paths into temporary links (valid for an hour), with caching. */
export async function viewUrls(paths: string[], bucket: 'photos' | 'voice' = 'photos'): Promise<Record<string, string>> {
  const now = Date.now();
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const p of paths) {
    const hit = urlCache.get(`${bucket}:${p}`);
    if (hit && hit.expires > now + 60_000) out[p] = hit.url;
    else missing.push(p);
  }
  if (missing.length) {
    const { data, error } = await db().storage.from(bucket).createSignedUrls(missing, 3600);
    if (error) throw new Error(`Could not load ${bucket === 'voice' ? 'voice notes' : 'photos'}: ${error.message}`);
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) {
        urlCache.set(`${bucket}:${item.path}`, { url: item.signedUrl, expires: now + 3600_000 });
        out[item.path] = item.signedUrl;
      }
    }
  }
  return out;
}
