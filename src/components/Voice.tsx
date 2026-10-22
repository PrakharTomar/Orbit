// Voice diary: record a note about your day (up to 60 s), hear everyone else's, and play the week as one episode.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { requestRecordingPermissionsAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useStore } from '../state/store';
import { UNKNOWN_MEMBER, VoiceNote } from '../state/types';
import { canPickAudio, enableRecording, formatDuration, MAX_VOICE_MS, onPlayingChange, pickAudioFile, play, stopPlayback, VOICE_RECORDING } from '../lib/voice';
import { colors, fonts, onBright, onBrightFill, outline, type } from '../theme';
import { Avatar, Button, Card } from './ui';
import { tr } from '../lib/i18n';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
export const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

function usePlayingKey() {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => onPlayingChange(setKey), []);
  return key;
}

function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {playing ? (
        <>
          <Rect x={6} y={5} width={4} height={14} rx={1} fill={onBright} />
          <Rect x={14} y={5} width={4} height={14} rx={1} fill={onBright} />
        </>
      ) : (
        <Path d="M8 5.5v13l11-6.5z" fill={colors.ink} stroke={colors.ink} strokeWidth={1.5} strokeLinejoin="round" />
      )}
    </Svg>
  );
}

/** A round play/stop button for one note. */
export function PlayButton({ playKey, url, label }: { playKey: string; url: string | null; label: string }) {
  const playing = usePlayingKey() === playKey;
  return (
    <Pressable
      disabled={!url}
      onPress={() => (playing ? stopPlayback() : url && play(playKey, url))}
      style={[styles.playBtn, playing && { backgroundColor: colors.sun }, !url && { opacity: 0.4 }]}
      accessibilityRole="button"
      accessibilityLabel={playing ? `Stop ${label}` : `Play ${label}`}
    >
      <PlayIcon playing={playing} />
    </Pressable>
  );
}

function NoteRow({ note }: { note: VoiceNote }) {
  const { members, me } = useStore();
  const m = members.find((x) => x.id === note.memberId) ?? UNKNOWN_MEMBER;
  const name = m.id === me.id ? 'You' : m.name;
  return (
    <View style={styles.noteRow}>
      <Avatar member={m} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{name}</Text>
        <Text style={type.small}>
          {formatDuration(note.durationMs)}, {note.time}
        </Text>
      </View>
      <PlayButton playKey={note.id} url={note.url} label={tr("{0}'s voice note", name)} />
    </View>
  );
}

/** Today's voice diary: record yours, then hear the group's. */
export function VoiceDiaryCard() {
  const { voiceSupported, voiceNotes, today, me, postVoice } = useStore();
  const todays = voiceNotes.filter((n) => n.day === today);
  const mine = todays.find((n) => n.memberId === me.id);
  const others = todays.filter((n) => n.memberId !== me.id);
  const [rerecord, setRerecord] = useState(false);

  return (
    <Card tint={colors.tintSky}>
      <Text style={type.heading}>{tr('How was your day?')}</Text>
      {!voiceSupported ? (
        <Text style={[type.body, { marginTop: 6 }]}>
          {tr(
            'Voice notes work in the Orbit app on your phone. Record up to a minute about your day, and on Sunday the week plays back as one episode.'
          )}
        </Text>
      ) : mine && !rerecord ? (
        <View style={{ marginTop: 10, gap: 10 }}>
          <NoteRow note={mine} />
          <Pressable onPress={() => setRerecord(true)} accessibilityRole="button">
            <Text style={styles.link}>{tr('Record it again')}</Text>
          </Pressable>
        </View>
      ) : (
        <Recorder
          onSend={async (uri, ms) => {
            await postVoice(uri, ms);
            setRerecord(false);
          }}
          onCancel={mine ? () => setRerecord(false) : undefined}
        />
      )}
      {others.length > 0 && (
        <View style={{ marginTop: 14, gap: 10 }}>
          <Text style={type.small}>{others.length === 1 ? tr('1 friend recorded today') : tr('{0} friends recorded today', others.length)}</Text>
          {others.map((n) => (
            <NoteRow key={n.id} note={n} />
          ))}
        </View>
      )}
    </Card>
  );
}

/** Records a voice note, lets you listen back, then hands it to onSend. Used by the voice diary and Hum It. */
export function Recorder({
  onSend,
  onCancel,
  maxMs = MAX_VOICE_MS,
  intro = tr('Tap the button and talk for up to a minute.'),
  sendLabel = tr('Send to group'),
  canSend = true,
  children,
}: {
  onSend: (uri: string, ms: number) => Promise<void>;
  onCancel?: () => void;
  maxMs?: number;
  intro?: string;
  sendLabel?: string;
  canSend?: boolean; // e.g. Hum It waits for the song name
  children?: React.ReactNode; // extra fields shown while reviewing
}) {
  const { busy } = useStore();
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const state = useAudioRecorderState(recorder);
  const [review, setReview] = useState<{ uri: string; ms: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stopping = useRef(false);

  async function start() {
    setProblem(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setProblem(tr('Orbit needs microphone access to record. Allow it in your phone’s settings for Orbit, then try again.'));
      return;
    }
    stopPlayback();
    await enableRecording();
    await recorder.prepareToRecordAsync();
    recorder.record();
  }

  async function stop() {
    if (stopping.current) return;
    stopping.current = true;
    const ms = state.durationMillis;
    await recorder.stop();
    stopping.current = false;
    if (!recorder.uri || ms < 1000) {
      setProblem(tr('That was too short. Hold on for at least a second.'));
      return;
    }
    setReview({ uri: recorder.uri, ms });
  }

  // Or use a recording you already have.
  const [picking, setPicking] = useState(false);
  async function upload() {
    setProblem(null);
    setPicking(true);
    const got = await pickAudioFile(maxMs);
    setPicking(false);
    if (!got) return;
    if ('problem' in got) setProblem(got.problem);
    else setReview(got);
  }

  // Stop automatically at one minute.
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= maxMs) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isRecording, state.durationMillis]);

  if (review) {
    return (
      <View style={{ marginTop: 10, gap: 12 }}>
        <View style={styles.noteRow}>
          <PlayButton playKey="preview" url={review.uri} label={tr('your recording')} />
          <Text style={[type.body, { flex: 1 }]}>{tr('Your clip, {0}', formatDuration(review.ms))}</Text>
        </View>
        {children}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label={busy ? tr('Sending…') : sendLabel}
            small
            disabled={busy || !canSend}
            onPress={async () => {
              stopPlayback();
              await onSend(review.uri, review.ms);
              setReview(null);
            }}
          />
          <Button label={tr('Change')} small variant="secondary" onPress={() => setReview(null)} />
        </View>
      </View>
    );
  }

  const recording = state.isRecording;
  const left = Math.max(0, maxMs - state.durationMillis);
  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      <Text style={type.body}>{recording ? tr('Recording… tap to stop.') : intro}</Text>
      <View style={styles.recordRow}>
        <Pressable
          onPress={recording ? stop : start}
          style={[styles.recordBtn, recording && { backgroundColor: colors.pink }]}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        >
          {recording ? <View style={styles.stopSquare} /> : <View style={styles.recordDot} />}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.timer}>{formatDuration(state.durationMillis)}</Text>
          {recording && <Text style={type.small}>{tr('{0} seconds left', Math.ceil(left / 1000))}</Text>}
        </View>
        {onCancel && !recording && <Button label={tr('Cancel')} small variant="secondary" onPress={onCancel} />}
      </View>
      {!recording && canPickAudio() && (
        <Pressable onPress={upload} disabled={picking} accessibilityRole="button" style={styles.uploadBtn}>
          <Text style={styles.uploadText}>{picking ? tr('Opening your files…') : tr('📁 Or upload a recording from your phone (up to {0})', formatDuration(maxMs))}</Text>
        </Pressable>
      )}
      {problem && <Text style={[type.small, { color: colors.danger }]}>{problem}</Text>}
    </View>
  );
}

/** The week's voice notes played back to back, oldest first. */
export function EpisodeCard({ sunday }: { sunday?: boolean }) {
  const { voiceNotes, members, me } = useStore();
  const playable = voiceNotes.filter((n) => n.url);
  const playingKey = usePlayingKey();
  const [index, setIndex] = useState<number | null>(null);
  const totalMs = playable.reduce((s, n) => s + n.durationMs, 0);
  const speakers = new Set(playable.map((n) => n.memberId)).size;

  useEffect(() => {
    // If something else started playing, the episode is no longer running.
    if (index !== null && playingKey !== `ep-${playable[index]?.id}`) setIndex(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingKey]);

  function playFrom(i: number) {
    const n = playable[i];
    if (!n?.url) {
      setIndex(null);
      return;
    }
    setIndex(i);
    play(`ep-${n.id}`, n.url, () => playFrom(i + 1));
  }

  const now = index !== null ? playable[index] : null;
  const nowMember = now ? (members.find((m) => m.id === now.memberId) ?? UNKNOWN_MEMBER) : null;

  return (
    <Card tint={colors.tintLilac} style={{ gap: 8 }}>
      <Text style={type.heading}>{sunday ? tr('The Sunday episode is ready') : tr('This week’s episode')}</Text>
      {playable.length === 0 ? (
        <Text style={type.body}>{tr('No voice notes this week yet. Record one on the Today tab and it becomes part of Sunday’s episode.')}</Text>
      ) : (
        <>
          <Text style={type.body}>
            {tr(
              '{0} note{1} from {2} {3}, {4} in all.',
              playable.length,
              playable.length === 1 ? '' : 's',
              speakers,
              speakers === 1 ? tr('person') : tr('people'),
              formatDuration(totalMs)
            )}
          </Text>
          {now && nowMember && (
            <View style={styles.noteRow}>
              <Avatar member={nowMember} size={34} />
              <Text style={[type.bodyStrong, { flex: 1 }]}>
                {tr('{0}, {1} ({2} of {3})', nowMember.id === me.id ? tr('You') : nowMember.name, weekday(now.day), index! + 1, playable.length)}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {now ? (
              <Button label={tr('Stop')} small variant="secondary" onPress={stopPlayback} />
            ) : (
              <Button label={tr('Play episode')} small onPress={() => playFrom(0)} />
            )}
            {now && index! + 1 < playable.length && <Button label={tr('Skip')} small variant="secondary" onPress={() => playFrom(index! + 1)} />}
          </View>
        </>
      )}
    </Card>
  );
}

/** Voice note card inside the chat. */
export function VoiceBubble({ note, mine }: { note: VoiceNote | undefined; mine: boolean }) {
  if (!note) return <Text style={type.small}>{tr('Voice note')}</Text>;
  return (
    <View style={styles.bubbleRow}>
      <PlayButton playKey={`chat-${note.id}`} url={note.url} label={tr('voice note')} />
      <View>
        <Text style={[type.bodyStrong, mine && { color: colors.onAccent }]}>{tr('Voice diary, {0}', weekday(note.day))}</Text>
        <Text style={[type.small, mine && { color: colors.onAccentSoft }]}>{formatDuration(note.durationMs)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  uploadBtn: { alignSelf: 'flex-start', borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  uploadText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  recordBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: outline,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.pink, borderWidth: 2, borderColor: colors.ink },
  stopSquare: { width: 22, height: 22, borderRadius: 4, backgroundColor: onBrightFill, borderWidth: 2, borderColor: onBright },
  timer: { fontFamily: fonts.display, fontSize: 28, color: colors.ink },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  bubbleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
