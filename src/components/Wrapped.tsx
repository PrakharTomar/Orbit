// Group Wrapped: the group's month in numbers and awards, as a card you can share.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { useStore } from '../state/store';
import { UNKNOWN_MEMBER, Wrapped, WrappedPerson } from '../state/types';
import { addDays } from '../lib/daily';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { Avatar, Button } from './ui';
import { tr } from '../lib/i18n';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1];

/** A day in the previous month. */
const lastMonthDay = (today: string) => addDays(`${today.slice(0, 8)}01`, -1);

type Award = { title: string; key: keyof WrappedPerson; unit: (n: number) => string };
const AWARDS: Award[] = [
  { title: tr('MVP'), key: 'points', unit: (n) => tr('{0} points', n) },
  { title: tr('Shutterbug'), key: 'photos', unit: (n) => tr('{0} daily photos', n) },
  { title: tr('Longest streak'), key: 'bestRun', unit: (n) => tr('{0} days in a row', n) },
  { title: tr('Chatterbox'), key: 'messages', unit: (n) => tr('{0} messages', n) },
  { title: tr('Voice of the group'), key: 'voiceNotes', unit: (n) => tr('{0} voice notes', n) },
  { title: tr('Game master'), key: 'games', unit: (n) => tr('{0} games played', n) },
  { title: tr('Promise keeper'), key: 'pledgesKept', unit: (n) => tr('{0} pledge{1} kept', n, n === 1 ? '' : 's') },
];

// Wrapped numbers are refreshed at most every 10 minutes (not on every new message or photo). They're
// kept here between visits, so coming back to the Us tab shows them straight away.
const REFRESH = 10 * 60 * 1000;
const cache = new Map<string, { at: number; w: Wrapped | null }>();

export function WrappedSection() {
  const { today, loadWrapped, group } = useStore();
  // In the first week of a month, last month's Wrapped leads; otherwise this month so far.
  const early = Number(today.slice(8)) <= 7;
  const [which, setWhich] = useState<'this' | 'last'>(early ? 'last' : 'this');
  const day = which === 'this' ? today : lastMonthDay(today);
  const key = `${group?.id ?? ''}|${day.slice(0, 7)}`;
  const [data, setData] = useState<Wrapped | null | 'loading'>(() => cache.get(key)?.w ?? 'loading');
  // The store hands out a new loadWrapped whenever anything changes; only the latest one is used, and
  // a change on its own doesn't trigger a reload.
  const load = useRef(loadWrapped);
  load.current = loadWrapped;

  useEffect(() => {
    let live = true;
    const fetchNow = () =>
      load.current(day).then((got) => {
        const w = got ?? cache.get(key)?.w ?? null; // a failed refresh (no internet) keeps the last numbers
        cache.set(key, { at: Date.now(), w });
        if (live) setData(w);
      });
    const hit = cache.get(key);
    if (hit) setData(hit.w);
    else setData('loading');
    // Fetch now only if there's nothing yet or it's over 10 minutes old; then every 10 minutes while shown.
    let timer = setTimeout(function tick() {
      fetchNow().finally(() => {
        if (live) timer = setTimeout(tick, REFRESH);
      });
    }, hit ? Math.max(0, hit.at + REFRESH - Date.now()) : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, day]);

  const thisName = monthName(today.slice(0, 7));
  const lastName = monthName(lastMonthDay(today).slice(0, 7));
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.segment}>
        {(['last', 'this'] as const).map((k, i) => (
          <Pressable
            key={k}
            onPress={() => setWhich(k)}
            style={[styles.segBtn, i === 0 && styles.segDivider, which === k && { backgroundColor: colors.sun }]}
            accessibilityRole="button"
            accessibilityState={{ selected: which === k }}
          >
            <Text style={[styles.segText, which === k && { color: onBright }]}>{k === 'this' ? tr('{0} so far', thisName) : lastName}</Text>
          </Pressable>
        ))}
      </View>
      {data === 'loading' ? (
        <ActivityIndicator color={colors.violet} style={{ marginVertical: 24 }} />
      ) : !data || data.days === 0 ? (
        <Text style={type.body}>{tr('Nothing to show for this month.')}</Text>
      ) : (
        <WrappedCard w={data} partial={which === 'this'} />
      )}
    </View>
  );
}

function WrappedCard({ w, partial }: { w: Wrapped; partial: boolean }) {
  const { members, me, group } = useStore();
  const card = useRef<ViewInstance>(null);
  const [sharing, setSharing] = useState(false);
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const nameOf = (id: string) => (id === me.id ? 'You' : byId(id).name);

  const awards = AWARDS.map((a) => {
    const top = [...w.people].sort((x, y) => (y[a.key] as number) - (x[a.key] as number))[0];
    return top && (top[a.key] as number) > 0 ? { ...a, who: top.memberId, n: top[a.key] as number } : null;
  }).filter(Boolean) as (Award & { who: string; n: number })[];

  const voiceMin = Math.round(w.voiceMs / 60000);
  const stats: [string, string][] = [
    [String(w.photos), tr('daily photos')],
    [String(w.fullHouseDays), w.fullHouseDays === 1 ? tr('day everyone posted') : tr('days everyone posted')],
    [`${w.plansLocked}/${w.plans}`, tr('plans locked in')],
    [String(w.messages), tr('messages')],
    [String(w.games), tr('games played')],
    [voiceMin ? tr('{0} min', voiceMin) : String(w.voiceNotes), voiceMin ? tr('of voice notes') : tr('voice notes')],
  ];
  if (w.pledges) stats.push([`${w.pledgesKept}/${w.pledges}`, tr('pledges kept')]);

  async function share() {
    setSharing(true);
    try {
      const uri = await captureRef(card.current as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${group?.name ?? 'Orbit'} Wrapped` });
    } catch {
      // The share sheet was closed or the phone couldn't share; nothing to do.
    } finally {
      setSharing(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View ref={card} collapsable={false} style={[styles.card, sticker(5)]}>
        <Text style={styles.kicker}>{tr('{0} · Orbit Wrapped', group?.name ?? tr('Your group'))}</Text>
        <Text style={styles.month}>
          {monthName(w.month)}
          {partial ? tr(' so far') : ''}
        </Text>
        <View style={styles.statGrid}>
          {stats.map(([n, label]) => (
            <View key={label} style={styles.stat}>
              <Text style={styles.statNum}>{n}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
        {awards.length > 0 && (
          <View style={{ gap: 8, marginTop: 6 }}>
            <Text style={styles.awardsHead}>{tr('Awards')}</Text>
            {awards.map((a) => (
              <View key={a.title} style={styles.award}>
                <Avatar member={byId(a.who)} size={34} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.awardTitle}>{a.title}</Text>
                  <Text style={styles.awardWho}>
                    {nameOf(a.who)}, {a.unit(a.n)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
        <Text style={styles.footer}>{partial ? tr('{0} days in. Keep it going.', w.days) : tr('See you next month.')}</Text>
      </View>
      {Platform.OS !== 'web' && (
        <Button
          label={sharing ? tr('Getting it ready…') : tr('Share as image')}
          small
          variant="sun"
          disabled={sharing}
          onPress={share}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  segBtn: { flex: 1, paddingVertical: 9, alignItems: 'center' },
  segDivider: { borderRightWidth: 2, borderRightColor: colors.ink },
  segText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  card: { backgroundColor: colors.violet, borderRadius: 26, borderWidth: outline, borderColor: colors.ink, padding: 18, gap: 10 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onAccentSoft },
  month: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: colors.onAccent, letterSpacing: -0.5 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '48%', backgroundColor: colors.sun, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, padding: 10 },
  statNum: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: onBright },
  statLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: onBright },
  awardsHead: { fontFamily: fonts.display, fontSize: 20, color: colors.onAccent },
  award: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    padding: 10,
  },
  awardTitle: { fontFamily: fonts.display, fontSize: 15, color: colors.ink },
  awardWho: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.inkSoft },
  footer: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onAccentSoft, marginTop: 4 },
});
