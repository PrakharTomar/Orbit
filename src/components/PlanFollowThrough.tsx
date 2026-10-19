// What happens after a plan locks in: "On my way" on the day, a shared photo dump, and splitting the bill.
import React, { useState } from 'react';
import { Image, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useStore } from '../state/store';
import { CheckIn, Plan, UNKNOWN_MEMBER } from '../state/types';
import { pickPhoto } from '../lib/pickPhoto';
import { colors, fonts, onBright, type } from '../theme';
import { Avatar, Button } from './ui';
import { Grid } from './Grid';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function PlanFollowThrough({ plan, past }: { plan: Plan; past?: boolean }) {
  const { today } = useStore();
  const onTheDay = !past && (!plan.happensOn || plan.happensOn === today);
  const afterwards = !plan.happensOn || plan.happensOn <= today;
  return (
    <View style={{ gap: 14, marginTop: 14 }}>
      {onTheDay && <OnTheDay plan={plan} />}
      {afterwards && <PhotoDump plan={plan} />}
      <BillSplitBox plan={plan} />
    </View>
  );
}

function OnTheDay({ plan }: { plan: Plan }) {
  const { me, members, checkIn, busy } = useStore();
  const going = members.filter((m) => plan.rsvps[m.id] === 'in');
  const mine = plan.checkins?.[me.id] ?? null;
  const set = (s: CheckIn) => checkIn(plan.id, mine === s ? null : s);
  return (
    <View style={styles.box}>
      <Text style={type.bodyStrong}>On the day</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          disabled={busy}
          onPress={() => set('on_way')}
          style={[styles.toggle, mine === 'on_way' && { backgroundColor: colors.sky }]}
          accessibilityRole="button"
          accessibilityState={{ selected: mine === 'on_way' }}
        >
          <Text style={[styles.toggleText, mine === 'on_way' && { color: onBright }]}>🚇 On my way</Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => set('arrived')}
          style={[styles.toggle, mine === 'arrived' && { backgroundColor: colors.mint }]}
          accessibilityRole="button"
          accessibilityState={{ selected: mine === 'arrived' }}
        >
          <Text style={[styles.toggleText, mine === 'arrived' && { color: onBright }]}>📍 I’m here</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {going.map((m) => {
          const s = plan.checkins?.[m.id];
          return (
            <View key={m.id} style={{ alignItems: 'center', width: 56 }}>
              <Avatar member={m} size={34} />
              <Text style={styles.tiny} numberOfLines={1}>
                {s === 'arrived' ? '📍 here' : s === 'on_way' ? '🚇 coming' : m.id === me.id ? 'You' : m.name}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function PhotoDump({ plan }: { plan: Plan }) {
  const { addPlanPhoto, busy, members, me } = useStore();
  const [open, setOpen] = useState<number | null>(null);
  const list = plan.photos ?? [];
  const shown = list[open ?? -1];
  return (
    <View style={styles.box}>
      <View style={styles.rowBetween}>
        <Text style={type.bodyStrong}>Photo dump{list.length ? ` (${list.length})` : ''}</Text>
        <Button
          label={busy ? 'Adding…' : '+ Add'}
          small
          variant="secondary"
          disabled={busy}
          onPress={async () => {
            const uri = await pickPhoto();
            if (uri) await addPlanPhoto(plan.id, uri);
          }}
        />
      </View>
      {list.length === 0 ? (
        <Text style={type.small}>Everyone drops their photos from the day here. First one gets +5.</Text>
      ) : (
        <Grid columns={4} gap={6}>
          {list.map((ph, i) => (
            <Pressable key={ph.id} onPress={() => setOpen(i)} style={styles.thumb} accessibilityRole="button" accessibilityLabel="Open photo">
              <Image source={ph.photo} style={{ width: '100%', height: '100%' }} />
            </Pressable>
          ))}
        </Grid>
      )}
      <Modal visible={!!shown} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.viewer} onPress={() => setOpen(null)} accessibilityRole="button" accessibilityLabel="Close photo">
          {shown && <Image source={shown.photo} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
          {shown && (
            <Text style={[type.bodyStrong, { color: colors.onAccent }]}>
              From {shown.memberId === me.id ? 'you' : (members.find((m) => m.id === shown.memberId) ?? UNKNOWN_MEMBER).name} · tap to close
            </Text>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

function BillSplitBox({ plan }: { plan: Plan }) {
  const { me, members, splitBill, markPaid, myUpi, busy } = useStore();
  const [form, setForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [upi, setUpi] = useState(myUpi ?? '');
  const [people, setPeople] = useState<string[]>(members.filter((m) => m.id !== me.id && plan.rsvps[m.id] === 'in').map((m) => m.id));
  const nameOf = (id: string) => (id === me.id ? 'You' : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const split = plan.split;

  if (split && !form) {
    const payer = members.find((m) => m.id === split.payerId) ?? UNKNOWN_MEMBER;
    const each = split.shares[0]?.amount ?? 0;
    const owed = split.shares.filter((s) => !s.paid).length;
    return (
      <View style={styles.box}>
        <Text style={type.bodyStrong}>
          💸 {nameOf(split.payerId)} paid {rupees(split.total)} · {rupees(each)} each
        </Text>
        <Text style={type.small}>{owed === 0 ? 'Everyone’s settled up. Nice.' : `${owed} still to pay back.`}</Text>
        {split.shares
          .filter((s) => s.memberId !== split.payerId)
          .map((s) => {
            const mine = s.memberId === me.id;
            const canTick = mine || split.payerId === me.id;
            return (
              <View key={s.memberId} style={styles.shareRow}>
                <Text style={[type.body, { flex: 1 }]}>
                  {nameOf(s.memberId)} · {rupees(s.amount)}
                </Text>
                {s.paid ? (
                  <Pressable disabled={!canTick || busy} onPress={() => markPaid(plan.id, s.memberId, false)} accessibilityRole="button">
                    <Text style={styles.paid}>Paid ✓</Text>
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {mine && split.upiId && (
                      <Button
                        label={`Pay ${rupees(s.amount)}`}
                        small
                        onPress={async () => {
                          const url = `upi://pay?pa=${encodeURIComponent(split.upiId!)}&pn=${encodeURIComponent(payer.name)}&am=${s.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Orbit: ${plan.title}`.slice(0, 50))}`;
                          try {
                            await Linking.openURL(url);
                          } catch {
                            await Clipboard.setStringAsync(split.upiId!);
                          }
                        }}
                      />
                    )}
                    {canTick && (
                      <Button label="Mark paid" small variant="secondary" disabled={busy} onPress={() => markPaid(plan.id, s.memberId, true)} />
                    )}
                  </View>
                )}
              </View>
            );
          })}
        {split.upiId && <Text style={type.small}>UPI: {split.upiId}</Text>}
        {split.payerId === me.id && (
          <Pressable onPress={() => setForm(true)} accessibilityRole="button">
            <Text style={styles.link}>Change the split</Text>
          </Pressable>
        )}
      </View>
    );
  }

  if (!form) {
    return (
      <Pressable onPress={() => setForm(true)} style={[styles.box, styles.rowBetween]} accessibilityRole="button">
        <Text style={type.bodyStrong}>💸 Paid for everyone? Split the bill</Text>
        <Text style={styles.link}>Split</Text>
      </Pressable>
    );
  }

  const total = Number(amount.replace(/[^0-9.]/g, ''));
  const count = people.length + 1;
  return (
    <View style={styles.box}>
      <Text style={type.bodyStrong}>Split the bill</Text>
      <TextInput
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="Total you paid, e.g. 1800"
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <Text style={type.small}>Who’s in on it (you’re included)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {members
          .filter((m) => m.id !== me.id)
          .map((m) => {
            const on = people.includes(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => setPeople((p) => (on ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                style={[styles.chip, on && { backgroundColor: colors.violetSoft }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Text style={styles.toggleText}>{m.name}</Text>
              </Pressable>
            );
          })}
      </View>
      <TextInput
        value={upi}
        onChangeText={setUpi}
        autoCapitalize="none"
        placeholder="Your UPI ID, e.g. name@okaxis"
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      {total > 0 && count > 1 && (
        <Text style={type.bodyStrong}>
          {rupees(Math.round((total / count) * 100) / 100)} each, for {count} people
        </Text>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label={busy ? 'Splitting…' : 'Split it'}
          small
          disabled={busy || !(total > 0) || people.length === 0 || (upi.trim() !== '' && !upi.includes('@'))}
          onPress={async () => (await splitBill(plan.id, total, people, upi)) && setForm(false)}
        />
        <Button label="Cancel" small variant="secondary" onPress={() => setForm(false)} />
      </View>
      <Text style={type.small}>Friends get a “Pay” button that opens their UPI app with your ID and the amount filled in.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, backgroundColor: colors.card, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, padding: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  toggle: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
  },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper },
  toggleText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  tiny: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.ink, marginTop: 2 },
  thumb: { flex: 1, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: colors.ink },
  viewer: { flex: 1, backgroundColor: 'rgba(26,20,70,0.95)', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paid: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.success },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
