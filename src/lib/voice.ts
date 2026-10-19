// Voice notes: recording settings, upload, and one shared player so only one note plays at a time.
import { File } from 'expo-file-system';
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
