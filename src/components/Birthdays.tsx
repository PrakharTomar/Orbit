// Us → Birthdays: add yours, see the group's countdown, and run secret gift pools.
// A gift pool is never shown to the person it's for (the database hides it from them too).
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { GiftPool, Member, UNKNOWN_MEMBER } from '../state/types';
import { birthdayLabel, countdownLabel, daysInMonth, daysUntilBirthday, MONTHS } from '../lib/birthdays';
import { payByUpi, rupees } from '../lib/upi';
import { colors, fonts, onBright, type } from '../theme';
import { Avatar, Button, Card, Chip } from './ui';
import { tr } from '../lib/i18n';

export function BirthdaysSection() {
  const { members, me, today, giftPools, blocked } = useStore();
  const [poolFor, setPoolFor] = useState<string | null>(null);
  const people = members.filter((m) => !blocked.includes(m.id));
  const upcoming = useMemo(
    () =>
      people
        .filter((m) => m.birthday)
        .map((m) => ({ m, days: daysUntilBirthday(m.birthday!, today) }))
        .sort((a, b) => a.days - b.days),
    [people, today]
  );
  const missing = people.filter((m) => !m.birthday && m.id !== me.id);
  const poolFor_ = (id: string) => giftPools.find((p) => p.forId === id);
  const daysFor = (id: string) => upcoming.find((u) => u.m.id === id)?.days ?? 999;

  return (
    <View style={{ gap: 12 }}>
      <MyBirthday />

      {upcoming.length > 0 && (
        <Card style={{ gap: 4, paddingVertical: 8 }}>
          {upcoming.map(({ m, days }) => {
            const isMe = m.id === me.id;
            const pool = poolFor_(m.id);
            return (
              <View key={m.id} style={styles.personBlock}>
                <View style={styles.row}>
                  <Avatar member={m} size={34} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{isMe ? tr('You') : m.name}</Text>
                    <Text style={type.small}>{birthdayLabel(m.birthday!)}</Text>
                  </View>
                  <Chip label={countdownLabel(days)} color={days === 0 ? colors.pink : days <= 7 ? colors.sun : colors.card} />
                </View>
                {!isMe && !pool && poolFor !== m.id && days <= 45 && (
                  <Pressable onPress={() => setPoolFor(m.id)} accessibilityRole="button" style={{ paddingLeft: 44, paddingBottom: 6 }}>
                    <Text style={styles.link}>{tr('Start a secret gift pool')}</Text>
                  </Pressable>
                )}
                {poolFor === m.id && <StartPool member={m} onDone={() => setPoolFor(null)} />}
              </View>
            );
          })}
        </Card>
      )}
      {missing.length > 0 && (
        <Text style={type.small}>{tr('Not added yet: {0}. Nudge them to add theirs in Us → Birthdays.', missing.map((m) => m.name).join(', '))}</Text>
      )}

      {[...giftPools]
        .sort((a, b) => daysFor(a.forId) - daysFor(b.forId))
        .map((p) => (
          <PoolCard key={p.id} pool={p} days={daysFor(p.forId)} />
        ))}
    </View>
  );
}

function MyBirthday() {
  const { me, setBirthday, busy } = useStore();
  const [editing, setEditing] = useState(!me.birthday);
  const [month, setMonth] = useState<number | null>(me.birthday?.month ?? null);
  const [day, setDay] = useState(me.birthday ? String(me.birthday.day) : '');
  const d = Number(day);
  const valid = month !== null && Number.isInteger(d) && d >= 1 && d <= daysInMonth(month);

  if (!editing && me.birthday) {
    return (
      <View style={styles.row}>
        <Text style={[type.body, { flex: 1 }]}>
          {tr('Your birthday: ')}
          <Text style={{ fontFamily: fonts.bodyBold }}>{birthdayLabel(me.birthday)}</Text>
        </Text>
        <Button label={tr('Change')} small variant="secondary" onPress={() => setEditing(true)} />
      </View>
    );
  }
  return (
    <Card tint={colors.tintPink} style={{ gap: 10 }}>
      <Text style={type.bodyStrong}>{tr('When’s your birthday?')}</Text>
      <Text style={type.small}>{tr('Day and month only. Your group gets a heads-up the day before.')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {MONTHS.map((name, i) => (
          <Pressable
            key={name}
            onPress={() => setMonth(i + 1)}
            style={[styles.monthChip, month === i + 1 && { backgroundColor: colors.sun }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: month === i + 1 }}
          >
            <Text style={[styles.monthText, month === i + 1 && { color: onBright }]}>{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.row}>
        <TextInput
          value={day}
          onChangeText={(t) => setDay(t.replace(/[^0-9]/g, '').slice(0, 2))}
          keyboardType="number-pad"
          placeholder={tr('Day')}
          placeholderTextColor={colors.inkSoft}
          style={[styles.input, { width: 80 }]}
          accessibilityLabel="Day of the month"
        />
        <Button
          label={tr('Save')}
          small
          disabled={busy || !valid}
          onPress={async () => {
            await setBirthday({ month: month!, day: d });
            setEditing(false);
          }}
        />
        {me.birthday && <Button label={tr('Remove')} small variant="secondary" disabled={busy} onPress={() => setBirthday(null)} />}
      </View>
      {month !== null && day !== '' && !valid && <Text style={type.small}>{tr('{0} has {1} days.', MONTHS[month - 1], daysInMonth(month))}</Text>}
    </Card>
  );
}

function StartPool({ member, onDone }: { member: Member; onDone: () => void }) {
  const { startGiftPool, myUpi, busy } = useStore();
  const [idea, setIdea] = useState('');
  const [upi, setUpi] = useState(myUpi ?? '');
  const upiOk = upi.trim() === '' || /^[\w.-]+@[\w.-]+$/.test(upi.trim());
  return (
    <View style={{ gap: 8, paddingLeft: 44, paddingBottom: 10 }}>
      <TextInput
        value={idea}
        onChangeText={setIdea}
        maxLength={80}
        placeholder={tr('Gift idea for {0}', member.name)}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <TextInput
        value={upi}
        onChangeText={setUpi}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={tr('Your UPI ID, so friends can pay you (optional)')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <Text style={type.small}>{tr('Everyone except {0} gets told. They won’t see it in the app.', member.name)}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label={tr('Start pool')}
          small
          disabled={busy || !idea.trim() || !upiOk}
          onPress={async () => {
            if (await startGiftPool(member.id, idea.trim(), upi)) onDone();
          }}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onDone} />
      </View>
    </View>
  );
}

function PoolCard({ pool, days }: { pool: GiftPool; days: number }) {
  const { members, me, chipIn, markChipPaid, busy } = useStore();
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const forM = byId(pool.forId);
  const organizer = byId(pool.organizerId);
  const isOrganizer = pool.organizerId === me.id;
  const mine = pool.chips.find((c) => c.memberId === me.id);
  const [amount, setAmount] = useState(mine && mine.amount > 0 ? String(mine.amount) : '');
  const [note, setNote] = useState<string | null>(null);
  const chips = pool.chips.filter((c) => c.amount > 0);
  const total = chips.reduce((s, c) => s + c.amount, 0);
  const n = Number(amount);

  return (
    <Card tint={colors.tintLilac} style={{ gap: 10 }}>
      <View style={styles.row}>
        <Text style={[type.heading, { flex: 1 }]}>{tr('🎁 For {0}', forM.name)}</Text>
        {days < 999 && <Chip label={countdownLabel(days)} color={days <= 7 ? colors.sun : colors.card} />}
      </View>
      <Text style={type.body}>{pool.idea}</Text>
      <Text style={type.small}>
        {tr(
          'Organised by {0}. {1}',
          isOrganizer ? tr('you') : organizer.name,
          chips.length
            ? tr('{0} from {1} {2} so far.', rupees(total), chips.length, chips.length === 1 ? tr('person') : tr('people'))
            : tr('Nobody has chipped in yet.')
        )}
      </Text>

      {chips.length > 0 && (
        <View style={{ gap: 6 }}>
          {chips.map((c) => {
            const who = byId(c.memberId);
            const canTick = isOrganizer || c.memberId === me.id;
            return (
              <View key={c.memberId} style={styles.row}>
                <Avatar member={who} size={26} />
                <Text style={[type.body, { flex: 1 }]}>
                  {c.memberId === me.id ? tr('You') : who.name}: {rupees(c.amount)}
                </Text>
                {c.paid ? (
                  <Chip label={tr('Paid')} color={colors.mint} />
                ) : canTick ? (
                  <Button label={tr('Mark paid')} small variant="secondary" disabled={busy} onPress={() => markChipPaid(pool.id, c.memberId, true)} />
                ) : (
                  <Chip label={tr('Not yet')} color={colors.card} />
                )}
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.row}>
        <Text style={type.bodyStrong}>₹</Text>
        <TextInput
          value={amount}
          onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, '').slice(0, 5))}
          keyboardType="number-pad"
          placeholder={tr('Your share')}
          placeholderTextColor={colors.inkSoft}
          style={[styles.input, { flex: 1 }]}
          accessibilityLabel="Amount you'll put in"
        />
        <Button
          label={mine && mine.amount > 0 ? tr('Update') : tr('Chip in')}
          small
          disabled={busy || !n || n > 20000 || n === mine?.amount}
          onPress={() => chipIn(pool.id, n)}
        />
      </View>
      {!isOrganizer && pool.upiId && mine && mine.amount > 0 && !mine.paid && (
        <Button
          label={tr('Pay {0} {1} by UPI', organizer.name, rupees(mine.amount))}
          variant="sun"
          onPress={async () => {
            const how = await payByUpi(pool.upiId!, organizer.name, mine.amount, tr('Gift for {0}', forM.name));
            setNote(
              how === 'opened'
                ? tr('Paid? Tap “Mark paid” next to your name.')
                : tr('No UPI app found. {0} is copied, so paste it in your payment app.', pool.upiId)
            );
          }}
        />
      )}
      {note && <Text style={type.small}>{note}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  banner: {
    marginTop: 12,
    backgroundColor: colors.pink,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: { fontFamily: fonts.bodyBold, fontSize: 15, color: onBright },
  personBlock: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 6 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  monthChip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  monthText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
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

/** Today screen: a banner when it's someone's birthday (or yours). */
export function BirthdayBanner() {
  const { members, me, today, blocked } = useStore();
  const todays = members.filter((m) => m.birthday && !blocked.includes(m.id) && daysUntilBirthday(m.birthday, today) === 0);
  if (todays.length === 0) return null;
  const mine = todays.some((m) => m.id === me.id);
  const others = todays.filter((m) => m.id !== me.id).map((m) => m.name);
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>
        {mine ? tr('🎉 Happy birthday from Orbit!') : ''}
        {mine && others.length ? ' ' : ''}
        {others.length ? tr('🎂 It’s {0}’s birthday today! Say it in Chat.', others.join(' and ')) : ''}
      </Text>
    </View>
  );
}
