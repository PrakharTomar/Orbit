// Voice notes: recording settings, upload, and one shared player so only one note plays at a time.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { createAudioPlayer, AudioPlayer, RecordingOptions, RecordingPresets, setAudioModeAsync } from 'expo-audio';
import { db } from './supabase';
import { tr } from './i18n';

export const MAX_VOICE_MS = 60_000;

// Mono speech at 48 kbps: a 60-second note is about 0.36 MB, so voice fits easily in the free storage.
export const VOICE_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 48000,
};

export async function enableRecording() {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
}

export async function enablePlayback() {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
}

/** Uploads a recording and returns its storage path: <group>/<user>/<day>-<random>.m4a */
export async function uploadVoice(uri: string, groupId: string, userId: string, day: string): Promise<string> {
  const bytes = await new File(uri).arrayBuffer();
  const path = `${groupId}/${userId}/${day}-${Crypto.randomUUID().slice(0, 8)}.m4a`;
  const { error } = await db().storage.from('voice').upload(path, bytes, { contentType: 'audio/mp4', upsert: false });
  if (error) throw new Error(tr('Voice note upload failed: {0}', error.message));
  return path;
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Shared player
// ---------------------------------------------------------------------------

type Listener = (playingKey: string | null) => void;
let current: { key: string; player: AudioPlayer } | null = null;
const listeners = new Set<Listener>();

function notify() {
  const key = current?.key ?? null;
  listeners.forEach((l) => l(key));
}

export function onPlayingChange(l: Listener): () => void {
  listeners.add(l);
  l(current?.key ?? null);
  return () => listeners.delete(l);
}

export function stopPlayback() {
  if (current) {
    current.player.pause();
    current.player.remove();
    current = null;
    notify();
  }
}

/** Plays a note. `key` identifies what is playing (for highlighting); `onEnd` runs when it finishes. */
export async function play(key: string, url: string, onEnd?: () => void) {
  stopPlayback();
  await enablePlayback().catch(() => {});
  const player = createAudioPlayer(url);
  current = { key, player };
  player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish && current?.player === player) {
      player.remove();
      current = null;
      notify();
      onEnd?.();
    }
  });
  player.play();
  notify();
}

// ---------------------------------------------------------------------------
// Uploading a recording you already have (a WhatsApp voice note, a song clip...)
// ---------------------------------------------------------------------------

/** The voice storage takes up to 2 MB per clip (a minute of normal audio fits easily). */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Whether this phone can pick an audio file (the app's file picker, not on the web version). */
export const canPickAudio = () => Platform.OS !== 'web';

export type PickedAudio = { uri: string; ms: number } | { problem: string } | null;

/**
 * Lets you choose an audio file from your phone, copies it into the app, and works out how long it is.
 * Returns null if you cancelled, or a problem to show (too big, too long, unreadable).
 */
export async function pickAudioFile(maxMs: number): Promise<PickedAudio> {
  let picked: File | null = null;
  try {
    const res = await File.pickFileAsync({ mimeTypes: ['audio/*'] });
    if (res.canceled || !res.result) return null;
    picked = res.result;
  } catch (e) {
    if (String((e as Error)?.message ?? e).toLowerCase().includes('cancel')) return null;
    return { problem: tr('Couldn’t open your files. Try again.') };
  }
  try {
    const size = picked.size ?? 0;
    if (size > MAX_UPLOAD_BYTES) return { problem: tr('That file is over 2 MB. Pick a shorter clip.') };
    // Copy it into the app's cache, so it can be played and uploaded like a recording.
    const copy = new File(Paths.cache, `upload-${Date.now()}.audio`);
    await picked.copy(copy); // copying is asynchronous: wait for it before reading the file
    const ms = await audioLength(copy.uri);
    if (ms === null) return { problem: tr('Couldn’t read that file. Is it an audio clip?') };
    if (ms < 1000) return { problem: tr('That clip is too short.') };
    if (ms > maxMs + 500) return { problem: tr('That clip is {0} long. Pick one up to {1}.', formatDuration(ms), formatDuration(maxMs)) };
    return { uri: copy.uri, ms };
  } catch {
    return { problem: tr('Couldn’t read that file. Is it an audio clip?') };
  }
}

/** How long an audio file is, in milliseconds (null if it can't be read). */
function audioLength(uri: string): Promise<number | null> {
  return new Promise((resolve) => {
    let player: AudioPlayer | null = null;
    let done = false;
    const finish = (ms: number | null) => {
      if (done) return;
      done = true;
      clearInterval(poll);
      clearTimeout(timeout);
      try {
        player?.remove();
      } catch {
        // already gone
      }
      resolve(ms);
    };
    try {
      player = createAudioPlayer({ uri });
    } catch {
      resolve(null);
      return;
    }
    const poll = setInterval(() => {
      const d = player?.duration ?? 0;
      if (player?.isLoaded && d > 0) finish(Math.round(d * 1000));
    }, 100);
    const timeout = setTimeout(() => finish(null), 5000);
  });
}
