// Pledges: say what you'll do by when, and friends bet points on whether you will.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { Pledge, UNKNOWN_MEMBER } from '../state/types';
import { dayIST, daysUntil, shortDate, weekdayIndex, weekdayShort } from '../lib/dates';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { Avatar, Button, Card, Chip } from './ui';
import { tr } from '../lib/i18n';

const STAKES = [10, 25, 50];

function deadlineOptions(): { label: string; day: string }[] {
  const toSunday = (7 - weekdayIndex(dayIST(0))) % 7;
  const opts = [
    { label: tr('Today'), day: dayIST(0) },
    { label: tr('Tomorrow'), day: dayIST(1) },
    { label: toSunday >= 2 ? tr('This Sunday') : tr('Next Sunday'), day: dayIST(toSunday >= 2 ? toSunday : toSunday + 7) },
    { label: tr('In 2 weeks'), day: dayIST(14) },
  ];
  return opts.filter((o, i) => opts.findIndex((x) => x.day === o.day) === i);
}

export function byLabel(day: string) {
  const d = daysUntil(day);
  if (d === 0) return tr('by tonight');
  if (d === 1) return tr('by tomorrow');
  return tr('by {0} {1}', weekdayShort(day), shortDate(day));
}

export function PledgesSection() {
  const { pledges } = useStore();
  const [composing, setComposing] = useState(false);
  const open = pledges.filter((p) => p.status === 'open');
  const settled = pledges.filter((p) => p.status !== 'open').slice(0, 4);

  return (
    <View style={{ gap: 12 }}>
      <Text style={type.body}>{tr('Say what you’ll do and by when. Friends bet points on whether you will. Right bets pay double.')}</Text>
      {composing ? (
        <PledgeComposer onDone={() => setComposing(false)} />
      ) : (
        <Button label={tr('Make a pledge')} variant="sun" onPress={() => setComposing(true)} />
      )}
      {open.map((p) => (
        <PledgeCard key={p.id} pledge={p} />
      ))}
      {open.length === 0 && !composing && <Text style={type.small}>{tr('No open pledges right now.')}</Text>}
      {settled.length > 0 && (
        <View style={{ gap: 8, marginTop: 6 }}>
          <Text style={type.bodyStrong}>{tr('Recently settled')}</Text>
          {settled.map((p) => (
            <SettledRow key={p.id} pledge={p} />
          ))}
        </View>
      )}
    </View>
  );
}

function PledgeComposer({ onDone }: { onDone: () => void }) {
  const { makePledge, busy } = useStore();
  const options = deadlineOptions();
  const [body, setBody] = useState('');
  const [day, setDay] = useState(options[2]?.day ?? options[0].day);
  const ready = body.trim().length >= 3;

  return (
    <Card tint={colors.tintCream} style={{ gap: 10 }}>
      <Text style={type.heading}>{tr('I will…')}</Text>
      <TextInput
        value={body}
        onChangeText={setBody}
        maxLength={120}
        placeholder={tr('e.g. Go to the gym 4 times')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <Text style={type.bodyStrong}>{tr('By')}</Text>
      <View style={styles.chipRow}>
        {options.map((o) => {
          const on = o.day === day;
          return (
            <Pressable
              key={o.day}
              onPress={() => setDay(o.day)}
              style={[styles.option, on && styles.optionOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.optionText, on && { color: colors.onAccent }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={type.small}>{tr('You’ll have until the end of the next day to mark it done.')}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label={busy ? tr('Posting…') : tr('Post pledge')}
          small
          disabled={!ready || busy}
          onPress={async () => {
            await makePledge(body.trim(), day);
            onDone();
          }}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onDone} />
      </View>
    </Card>
  );
}

export function PledgeCard({ pledge }: { pledge: Pledge }) {
  const { members, me } = useStore();
  const doer = members.find((m) => m.id === pledge.memberId) ?? UNKNOWN_MEMBER;
  const mineToDo = pledge.memberId === me.id;
  const myBet = pledge.predictions.find((p) => p.memberId === me.id);
  const yes = pledge.predictions.filter((p) => p.willHappen);
  const no = pledge.predictions.filter((p) => !p.willHappen);
  const yesPts = yes.reduce((s, p) => s + p.stake, 0);
  const noPts = no.reduce((s, p) => s + p.stake, 0);
  const total = yesPts + noPts;
  const betsOpen = pledge.status === 'open' && daysUntil(pledge.deadline) >= 0;

  return (
    <View style={[styles.card, sticker(4)]}>
      <View style={styles.head}>
        <Avatar member={doer} size={34} />
        <View style={{ flex: 1 }}>
          <Text style={type.small}>{mineToDo ? tr('You pledged') : tr('{0} pledged', doer.name)}</Text>
          <Text style={type.small}>{byLabel(pledge.deadline)}</Text>
        </View>
      </View>
      <Text style={styles.body}>{pledge.body}</Text>

      <View style={styles.meter} accessibilityLabel={`${yesPts} points say it will happen, ${noPts} say it won’t`}>
        {total === 0 ? (
          <View style={[styles.meterPart, { flex: 1, backgroundColor: colors.card }]} />
        ) : (
          <>
            {yesPts > 0 && <View style={[styles.meterPart, { flex: yesPts, backgroundColor: colors.mint }]} />}
            {noPts > 0 && <View style={[styles.meterPart, { flex: noPts, backgroundColor: colors.tintRed }]} />}
          </>
        )}
      </View>
      <View style={styles.tallyRow}>
        <Text style={type.small}>{tr('{0} say it’ll happen ({1} pts)', yes.length, yesPts)}</Text>
        <Text style={type.small}>{tr('{0} say no chance ({1} pts)', no.length, noPts)}</Text>
      </View>

      {mineToDo ? (
        <DoerActions pledge={pledge} />
      ) : myBet ? (
        <Chip
          label={tr('You bet {0} on “{1}”', myBet.stake, myBet.willHappen ? tr('it’ll happen') : tr('no chance'))}
          color={myBet.willHappen ? colors.mint : colors.tintRed}
          style={{ marginTop: 4 }}
        />
      ) : betsOpen ? (
        <BetPicker pledgeId={pledge.id} />
      ) : (
        <Text style={type.small}>{tr('Betting has closed. Waiting for {0} to mark it.', doer.name)}</Text>
      )}
    </View>
  );
}

function BetPicker({ pledgeId }: { pledgeId: string }) {
  const { predict, me, busy } = useStore();
  const [side, setSide] = useState<boolean | null>(null);
  const [stake, setStake] = useState(10);
  const canAfford = (s: number) => me.total >= s;

  return (
    <View style={{ gap: 10, marginTop: 4 }}>
      <View style={styles.sideRow}>
        <Pressable
          onPress={() => setSide(true)}
          style={[styles.side, side === true && { backgroundColor: colors.mint }]}
          accessibilityRole="button"
          accessibilityState={{ selected: side === true }}
        >
          <Text style={[styles.sideText, side === true && { color: onBright }]}>{tr('It’ll happen')}</Text>
        </Pressable>
        <Pressable
          onPress={() => setSide(false)}
          style={[styles.side, side === false && { backgroundColor: colors.tintRed }]}
          accessibilityRole="button"
          accessibilityState={{ selected: side === false }}
        >
          <Text style={styles.sideText}>{tr('No chance')}</Text>
        </Pressable>
      </View>
      {side !== null && (
        <>
          <View style={styles.chipRow}>
            {STAKES.map((s) => {
              const on = s === stake;
              const ok = canAfford(s);
              return (
                <Pressable
                  key={s}
                  disabled={!ok}
                  onPress={() => setStake(s)}
                  style={[styles.option, on && styles.optionOn, !ok && { opacity: 0.4 }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: !ok }}
                >
                  <Text style={[styles.optionText, on && { color: colors.onAccent }]}>{tr('{0} pts', s)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Button
            label={busy ? tr('Placing…') : tr('Bet {0} points', stake)}
            small
            disabled={busy || !canAfford(stake)}
            onPress={() => predict(pledgeId, side, stake)}
            style={{ alignSelf: 'flex-start' }}
          />
          <Text style={type.small}>{tr('You have {0} points. Win and you get {1} back.', me.total, stake * 2)}</Text>
        </>
      )}
    </View>
  );
}

function DoerActions({ pledge }: { pledge: Pledge }) {
  const { resolvePledge, busy } = useStore();
  const [confirm, setConfirm] = useState<null | 'done' | 'quit'>(null);
  const lateness = -daysUntil(pledge.deadline); // 1 = the day after the deadline

  if (confirm) {
    return (
      <View style={{ gap: 8, marginTop: 4 }}>
        <Text style={type.bodyStrong}>{confirm === 'done' ? tr('Did you really do it? Friends are watching.') : tr('Give up on this pledge?')}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label={confirm === 'done' ? tr('Yes, I did it') : tr('Give up')}
            small
            disabled={busy}
            onPress={() => resolvePledge(pledge.id, confirm === 'done')}
          />
          <Button label={tr('Back')} small variant="secondary" onPress={() => setConfirm(null)} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      {lateness === 1 && <Text style={[type.small, { color: colors.danger }]}>{tr('Deadline passed. Mark it today or it fails at midnight.')}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label={tr('I did it')} small onPress={() => setConfirm('done')} />
        <Button label={tr('Give up')} small variant="secondary" onPress={() => setConfirm('quit')} />
      </View>
    </View>
  );
}

function SettledRow({ pledge }: { pledge: Pledge }) {
  const { members, me } = useStore();
  const doer = members.find((m) => m.id === pledge.memberId) ?? UNKNOWN_MEMBER;
  const done = pledge.status === 'done';
  const myBet = pledge.predictions.find((p) => p.memberId === me.id);
  const won = myBet ? myBet.willHappen === done : null;
  return (
    <Card style={styles.settled}>
      <Avatar member={doer} size={30} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong} numberOfLines={2}>
          {pledge.memberId === me.id ? tr('You') : doer.name}: {pledge.body}
        </Text>
        {won !== null && <Text style={type.small}>{won ? tr('You won {0} points', myBet!.stake * 2) : tr('You lost {0} points', myBet!.stake)}</Text>}
      </View>
      <Chip label={done ? tr('Kept') : tr('Broken')} color={done ? colors.mint : colors.tintRed} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 16, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  body: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: colors.ink },
  meter: { flexDirection: 'row', height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden', marginTop: 4 },
  meterPart: { height: '100%' },
  tallyRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  sideRow: { flexDirection: 'row', gap: 10 },
  side: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  sideText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14, backgroundColor: colors.card },
  optionOn: { backgroundColor: colors.violet },
  optionText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  settled: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
});
