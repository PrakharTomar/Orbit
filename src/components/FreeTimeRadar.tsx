// Free-time radar: everyone taps the lunch or evening slots they're free this week.
// When friends overlap, Orbit points it out and offers to turn it into a plan.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { FreeSlot, UNKNOWN_MEMBER } from '../state/types';
import { dayIST, dayName, weekdayShort } from '../lib/dates';
import { colors, fonts, outline, type } from '../theme';
import { Button, Card } from './ui';
import { tr } from '../lib/i18n';

const SLOTS: { key: FreeSlot; label: string }[] = [
  { key: 'lunch', label: 'Lunch' },
  { key: 'evening', label: 'Evening' },
];

export function slotPhrase(day: string, slot: FreeSlot): string {
  const name = dayName(day);
  if (name === 'Today') return slot === 'evening' ? tr('Tonight') : tr('Today, lunch');
  return slot === 'evening' ? tr('{0} evening', tr(name)) : tr('{0} lunch', tr(name));
}

/** The same moment, worded to sit inside a sentence: "tonight", "tomorrow evening", "Saturday lunch". */
function slotInSentence(day: string, slot: FreeSlot): string {
  const name = dayName(day);
  if (name === 'Today') return slot === 'evening' ? tr('tonight') : tr('at lunch today');
  if (name === 'Tomorrow') return tr('tomorrow {0}', slot === 'evening' ? tr('evening') : tr('at lunch'));
  return slot === 'evening' ? tr('{0} evening', tr(name)) : tr('{0} at lunch', tr(name));
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function FreeTimeRadar({ onPlan }: { onPlan: (when: string, day: string, slot: FreeSlot) => void }) {
  const { freeTimes, toggleFree, members, me } = useStore();
  const days = Array.from({ length: 7 }, (_, i) => dayIST(i));
  const who = (day: string, slot: FreeSlot) => freeTimes.filter((f) => f.day === day && f.slot === slot).map((f) => f.memberId);

  // The best overlap: most people free, earliest first, at least two people.
  let best: { day: string; slot: FreeSlot; ids: string[] } | null = null;
  for (const day of days) {
    for (const { key } of SLOTS) {
      const ids = who(day, key);
      if (ids.length >= 2 && (!best || ids.length > best.ids.length)) best = { day, slot: key, ids };
    }
  }
  const bestNames = best
    ? best.ids
        .map((id) => (id === me.id ? 'you' : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name))
        .sort((a, b) => (a === 'you' ? 1 : b === 'you' ? -1 : 0))
    : [];

  return (
    <Card style={{ gap: 12 }}>
      <Text style={type.heading}>{tr('When are you free?')}</Text>
      <Text style={type.small}>{tr('Tap the times you’re free this week. Numbers show how many of the group are free then.')}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
        <View style={styles.labels}>
          <View style={styles.dayHead} />
          {SLOTS.map((s) => (
            <View key={s.key} style={styles.labelCell}>
              <Text style={type.small}>{s.label}</Text>
            </View>
          ))}
        </View>
        {days.map((day, i) => (
          <View key={day} style={styles.column}>
            <View style={styles.dayHead}>
              <Text style={styles.dayName}>{i === 0 ? tr('Today') : weekdayShort(day)}</Text>
              <Text style={type.small}>{Number(day.slice(8))}</Text>
            </View>
            {SLOTS.map(({ key }) => {
              const ids = who(day, key);
              const mine = ids.includes(me.id);
              const hot = ids.length >= 2;
              return (
                <Pressable
                  key={key}
                  onPress={() => toggleFree(day, key)}
                  style={[styles.cell, hot && styles.cellHot, mine && styles.cellMine]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mine }}
                  accessibilityLabel={`${slotPhrase(day, key)}: ${ids.length} free${mine ? ', including you' : ''}`}
                >
                  <Text style={[styles.count, mine && { color: colors.onAccent }]}>{ids.length || ''}</Text>
                  {mine && <Text style={styles.you}>{tr('you')}</Text>}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {best ? (
        <View style={styles.match}>
          <Text style={type.bodyStrong}>
            {tr(
              '{0} {1} free {2}.',
              joinNames(bestNames.map((n, i) => (i === 0 ? n[0].toUpperCase() + n.slice(1) : n))),
              bestNames.length > 1 ? tr('are') : tr('is'),
              slotInSentence(best.day, best.slot)
            )}
          </Text>
          <Button
            label={tr('Plan it')}
            small
            onPress={() => onPlan(slotPhrase(best!.day, best!.slot), best!.day, best!.slot)}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      ) : (
        <Text style={type.small}>{tr('When two or more of you are free at the same time, Orbit suggests a plan here.')}</Text>
      )}
    </Card>
  );
}

const CELL = 52;
const styles = StyleSheet.create({
  labels: { gap: 8 },
  labelCell: { height: CELL, justifyContent: 'center' },
  column: { gap: 8, alignItems: 'center' },
  dayHead: { height: 36, alignItems: 'center', justifyContent: 'center' },
  dayName: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellHot: { borderStyle: 'solid', backgroundColor: colors.tintMint },
  cellMine: { borderStyle: 'solid', backgroundColor: colors.violet, borderWidth: outline },
  count: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  you: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.onAccent, marginTop: -2 },
  match: { backgroundColor: colors.tintMint, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, padding: 12, gap: 10 },
});
