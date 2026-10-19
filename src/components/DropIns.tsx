// Today → Drop-ins: "I'm at Hauz Khas Village, free till 7, come by."
// Shows the group's live drop-ins (each disappears when its time is up) and lets you start one.
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { DropIn, UNKNOWN_MEMBER } from '../state/types';
import { timeLabel } from '../lib/dates';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { Avatar, Button } from './ui';
import { tr } from '../lib/i18n';

const DURATIONS: [number, string][] = [
  [30, tr('30 min')],
  [60, tr('1 hour')],
  [120, tr('2 hours')],
  [180, tr('3 hours')],
];

function left(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return tr('{0} min left', mins);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? tr('{0}h {1}m left', h, m) : tr('{0}h left', h);
}

// "Kabir", "Kabir and you", "Kabir, Zoya and you" (capitalised at the start).
function names(list: string[]): string {
  const text = list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const mapsSearch = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place}, Delhi`)}`;

export function DropInsSection() {
  const { dropIns, me, blocked } = useStore();
  const [now, setNow] = useState(Date.now());
  const [starting, setStarting] = useState(false);
  // Re-check every 30 seconds so ended drop-ins disappear and "time left" stays right.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const live = dropIns.filter((d) => d.until > now && !blocked.includes(d.memberId));
  const mineLive = live.some((d) => d.memberId === me.id);

  return (
    <View style={{ marginTop: 12, gap: 10 }}>
      {live.map((d) => (
        <DropInCard key={d.id} drop={d} now={now} />
      ))}
      {starting ? (
        <StartDropIn onDone={() => setStarting(false)} />
      ) : (
        !mineLive && (
          <Pressable onPress={() => setStarting(true)} style={styles.starter} accessibilityRole="button">
            <Text style={styles.starterText}>{tr('📍 Out somewhere? Drop in')}</Text>
          </Pressable>
        )
      )}
    </View>
  );
}

function DropInCard({ drop, now }: { drop: DropIn; now: number }) {
  const { members, me, endDropIn, replyDropIn, busy } = useStore();
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const who = byId(drop.memberId);
  const mine = drop.memberId === me.id;
  const iAmComing = drop.coming.includes(me.id);
  const iCant = drop.cant.includes(me.id);
  const coming = drop.coming.map(byId);

  return (
    <View style={[styles.card, sticker(4)]}>
      <View style={styles.row}>
        <Avatar member={who} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={type.bodyStrong}>
            {mine ? tr('You’re') : tr('{0} is', who.name)} {tr('at')}{' '}
            <Text style={styles.place} onPress={() => Linking.openURL(mapsSearch(drop.place))} accessibilityRole="link">
              {drop.place}
            </Text>
          </Text>
          <Text style={type.small}>{tr('Till {0} · {1}', timeLabel(new Date(drop.until).toISOString()), left(drop.until - now))}</Text>
        </View>
      </View>
      {drop.note && <Text style={[type.body, { marginTop: 8 }]}>“{drop.note}”</Text>}
      <Text style={[type.small, { marginTop: 8 }]}>
        {coming.length === 0
          ? mine
            ? tr('Nobody’s said they’re coming yet.')
            : tr('Be the first to go.')
          : tr(
              '{0} {1} coming.',
              names(coming.map((m) => (m.id === me.id ? 'you' : m.name))),
              coming.length === 1 && coming[0].id !== me.id ? tr('is') : tr('are')
            )}
      </Text>
      <View style={[styles.row, { marginTop: 10 }]}>
        {mine ? (
          <Button label={tr('End it')} small variant="secondary" disabled={busy} onPress={() => endDropIn(drop.id)} />
        ) : (
          <>
            <Pressable
              disabled={busy}
              onPress={() => replyDropIn(drop.id, true)}
              style={[styles.choice, iAmComing && { backgroundColor: colors.mint }]}
              accessibilityRole="button"
              accessibilityState={{ selected: iAmComing }}
            >
              <Text style={[styles.choiceText, iAmComing && { color: onBright }]}>{tr('🏃 I’m coming')}</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => replyDropIn(drop.id, false)}
              style={[styles.choice, iCant && { backgroundColor: colors.tintRed }]}
              accessibilityRole="button"
              accessibilityState={{ selected: iCant }}
            >
              <Text style={styles.choiceText}>{tr('Can’t')}</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

function StartDropIn({ onDone }: { onDone: () => void }) {
  const { startDropIn, me, busy } = useStore();
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState(60);
  const nearby = [me.homeStation, me.workStation].filter((s): s is string => !!s).map((s) => `Near ${s} metro`);

  return (
    <View style={[styles.card, { gap: 10 }]}>
      <Text style={type.bodyStrong}>{tr('Where are you?')}</Text>
      <TextInput
        value={place}
        onChangeText={setPlace}
        maxLength={60}
        placeholder={tr('e.g. Hauz Khas Village')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
        accessibilityLabel="Where you are"
      />
      {nearby.length > 0 && (
        <View style={styles.wrap}>
          {nearby.map((n) => (
            <Pressable key={n} onPress={() => setPlace(n)} style={styles.chip} accessibilityRole="button">
              <Text style={styles.chipText}>{n}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <TextInput
        value={note}
        onChangeText={setNote}
        maxLength={100}
        placeholder={tr('Anything to add? (optional)')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
        accessibilityLabel="Note"
      />
      <Text style={type.small}>{tr('Free for')}</Text>
      <View style={styles.wrap}>
        {DURATIONS.map(([m, label]) => (
          <Pressable
            key={m}
            onPress={() => setMinutes(m)}
            style={[styles.chip, minutes === m && { backgroundColor: colors.sun }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: minutes === m }}
          >
            <Text style={[styles.chipText, minutes === m && { color: onBright }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={type.small}>{tr('Everyone in the group gets a notification. It disappears when the time’s up.')}</Text>
      <View style={styles.row}>
        <Button
          label={busy ? tr('Dropping in…') : tr('Drop in')}
          small
          disabled={busy || !place.trim()}
          onPress={async () => {
            if (await startDropIn(place.trim(), note, minutes)) onDone();
          }}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tintMint, borderRadius: 20, borderWidth: outline, borderColor: colors.ink, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  place: { color: colors.violet, textDecorationLine: 'underline' },
  starter: {
    alignSelf: 'flex-start',
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.card,
  },
  starterText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  choice: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.card },
  choiceText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  chip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
});
