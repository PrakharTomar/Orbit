// Automatic updates. Each time Orbit comes to the foreground it checks for a newer version and downloads
// it quietly. Then a card shows what's new in it (added, improved, fixed) with a Restart button. "Later"
// shrinks it to a slim bar; if ignored, the update applies on the next launch anyway.
//
// When a new APK is out (phone-level changes), a card offers it instead: "Update now" downloads and
// installs it from inside Orbit where the phone supports that, otherwise the browser downloads it.
//
// What's new comes from public/release-notes.json. The app knows the newest release it was built with;
// the newer ones are fetched from the web copy of the same file (published with every update), so a
// phone running the old version can still show what the new one brings.
import React, { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Updates from 'expo-updates';
import bundled from '../../public/release-notes.json';
import { WEB_URL } from '../config';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { lang, tr } from '../lib/i18n';
import { ApkInfo, newerApk } from '../lib/appVersion';
import { installApk, installsInApp } from '../lib/installApk';

type Item = string | { en: string; hi?: string };
export type Release = { id: number; date: string; title?: Item; added?: Item[]; changed?: Item[]; fixed?: Item[] };

const BUILT_WITH = Math.max(0, ...(bundled.releases as Release[]).map((r) => r.id));
const say = (i: Item) => (typeof i === 'string' ? i : lang === 'hinglish' && i.hi ? i.hi : i.en);

/** Releases newer than this copy of the app, newest first (empty if offline). */
async function newerReleases(): Promise<Release[]> {
  try {
    const res = await fetch(`${WEB_URL}/release-notes.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const json = (await res.json()) as { releases?: Release[] };
    return (json.releases ?? []).filter((r) => r.id > BUILT_WITH).sort((a, b) => b.id - a.id);
  } catch {
    return [];
  }
}

export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const [notes, setNotes] = useState<Release[]>([]);
  const [small, setSmall] = useState(false);
  const [apk, setApk] = useState<ApkInfo | null>(null);
  const [apkLater, setApkLater] = useState(false);

  // A new APK: checked when the app opens, then at most every 6 hours when it comes back.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let last = 0;
    const look = () => {
      if (Date.now() - last < 6 * 3600 * 1000) return;
      last = Date.now();
      newerApk().then((a) => a && setApk(a));
    };
    look();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !Updates.isEnabled) return;
    let checking = false;
    let isReady = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        if (!isReady) {
          const result = await Updates.checkForUpdateAsync();
          if (result.isAvailable) {
            const fetched = await Updates.fetchUpdateAsync();
            if (fetched.isNew) {
              isReady = true;
              setReady(true);
            }
          }
        }
        // The notes are fetched again on each return to the app until they've arrived.
        if (isReady) {
          const found = await newerReleases();
          if (found.length) setNotes(found);
        }
      } catch {
        // No connection or no update server: try again next time the app opens.
      } finally {
        checking = false;
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  if (!ready) return apk && !apkLater ? <ApkUpdateCard apk={apk} onLater={() => setApkLater(true)} /> : null;
  return <UpdateCard notes={notes} small={small} onLater={() => setSmall(true)} onOpen={() => setSmall(false)} onRestart={() => Updates.reloadAsync()} />;
}

/** A new version of the app itself (a new APK): download and install it. */
export function ApkUpdateCard({ apk, onLater }: { apk: ApkInfo; onLater: () => void }) {
  const [state, setState] = useState<'idle' | 'downloading' | 'installing' | 'browser' | 'failed'>('idle');
  const [progress, setProgress] = useState(0);
  const inApp = installsInApp();
  const notes = apk.notes ?? [];

  async function update() {
    setState(inApp ? 'downloading' : 'browser');
    setProgress(0);
    try {
      const how = await installApk(apk.url, setProgress);
      setState(how === 'browser' ? 'browser' : 'installing');
    } catch {
      setState('failed');
    }
  }

  const busy = state === 'downloading';
  const label =
    state === 'downloading'
      ? progress >= 1
        ? tr('Opening the installer…')
        : tr('Downloading… {0}%', Math.round(progress * 100))
      : state === 'failed'
        ? tr('Try again')
        : state === 'installing'
          ? tr('Install again')
          : state === 'browser'
            ? tr('Download again')
          : inApp
            ? tr('Update now')
            : tr('Download update');
  return (
    <View style={[styles.card, sticker(5)]} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <Text style={styles.spark}>📲</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.heading}>{tr('New Orbit app: {0}', apk.version)}</Text>
          <Text style={type.small}>
            {apk.sizeMb ? tr('A quick install ({0} MB). Your groups and chats stay.', apk.sizeMb) : tr('A quick install. Your groups and chats stay.')}
          </Text>
        </View>
      </View>
      {notes.length > 0 && (
        <View style={{ gap: 6 }}>
          {notes.map((it, i) => (
            <View key={i} style={styles.item}>
              <Text style={styles.dot}>•</Text>
              <Text style={[type.body, { flex: 1 }]}>{say(it)}</Text>
            </View>
          ))}
        </View>
      )}
      {busy && (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
        </View>
      )}
      <Text style={type.small}>
        {state === 'failed'
          ? tr('The download didn’t finish. Check your internet and try again.')
          : state === 'installing'
            ? tr('Tap Update on the next screen. If Android asks, allow Orbit to install apps (only for its own updates), then come back.')
            : state === 'browser'
              ? tr('Your browser is downloading it. When it’s done, open the file and tap Update.')
              : inApp
                ? tr('Android asks you to confirm, then tap Open to start the new version.')
                : tr('Your browser downloads it, then you open the file and tap Update.')}
      </Text>
      <Pressable onPress={update} disabled={busy} style={[styles.restart, sticker(3), busy && { opacity: 0.7 }]} accessibilityRole="button">
        <Text style={styles.restartText}>{label}</Text>
      </Pressable>
      {!busy && (
        <Pressable onPress={onLater} style={styles.later} accessibilityRole="button" hitSlop={6}>
          <Text style={styles.laterText}>{tr('Later')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** The card itself (also used by the web preview of it). */
export function UpdateCard({
  notes,
  small,
  onLater,
  onOpen,
  onRestart,
}: {
  notes: Release[];
  small: boolean;
  onLater: () => void;
  onOpen: () => void;
  onRestart: () => void;
}) {
  const { height } = useWindowDimensions();
  if (small || notes.length === 0) {
    return (
      <View style={[styles.bar, sticker(3)]} accessibilityLiveRegion="polite">
        <Text style={styles.barText}>{tr('A new version of Orbit is ready.')}</Text>
        {notes.length > 0 && (
          <Pressable onPress={onOpen} hitSlop={6} accessibilityRole="button">
            <Text style={styles.barLink}>{tr('What’s new')}</Text>
          </Pressable>
        )}
        <Pressable onPress={onRestart} style={styles.barButton} accessibilityRole="button">
          <Text style={styles.barButtonText}>{tr('Restart')}</Text>
        </Pressable>
      </View>
    );
  }
  const sections: [keyof Release, string, string, string][] = [
    ['added', tr('New'), '✨', colors.tintMint],
    ['changed', tr('Better'), '🛠️', colors.tintSky],
    ['fixed', tr('Fixed'), '🩹', colors.tintPink],
  ];
  return (
    <View style={[styles.card, sticker(5), { maxHeight: Math.round(height * 0.62) }]} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <Text style={styles.spark}>🚀</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.heading}>{tr('A fresh Orbit is ready')}</Text>
          <Text style={type.small}>{tr('Here’s what changed. Restart to get it.')}</Text>
        </View>
      </View>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
        {notes.map((r) => (
          <View key={r.id} style={{ gap: 8 }}>
            {r.title ? <Text style={type.bodyStrong}>{say(r.title)}</Text> : null}
            {sections.map(([key, label, emoji, tint]) => {
              const items = (r[key] as Item[] | undefined) ?? [];
              if (!items.length) return null;
              return (
                <View key={key} style={{ gap: 6 }}>
                  <View style={[styles.chip, { backgroundColor: tint }]}>
                    <Text style={styles.chipText}>
                      {emoji} {label}
                    </Text>
                  </View>
                  {items.map((it, i) => (
                    <View key={i} style={styles.item}>
                      <Text style={styles.dot}>•</Text>
                      <Text style={[type.body, { flex: 1 }]}>{say(it)}</Text>
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>
      <Pressable onPress={onRestart} style={[styles.restart, sticker(3)]} accessibilityRole="button">
        <Text style={styles.restartText}>{tr('Restart and update')}</Text>
      </Pressable>
      <Pressable onPress={onLater} style={styles.later} accessibilityRole="button" hitSlop={6}>
        <Text style={styles.laterText}>{tr('Later')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.mint,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 20,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    zIndex: 40,
  },
  barText: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: onBright },
  barLink: { fontFamily: fonts.bodyBold, fontSize: 13, color: onBright, textDecorationLine: 'underline' },
  barButton: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  barButtonText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 92,
    backgroundColor: colors.card,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 26,
    padding: 16,
    gap: 12,
    zIndex: 40,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spark: { fontSize: 34 },
  chip: { alignSelf: 'flex-start', borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 12, color: onBright },
  item: { flexDirection: 'row', gap: 8, paddingLeft: 4 },
  dot: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 21, color: colors.violet },
  restart: { backgroundColor: colors.violet, borderWidth: outline, borderColor: colors.ink, borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
  restartText: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.onAccent },
  later: { alignSelf: 'center', paddingVertical: 2 },
  track: { height: 12, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.mint },
  laterText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.inkSoft },
});
