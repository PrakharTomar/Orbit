// Today → "Need to talk?": a quiet signal to 1-3 chosen friends. Only they see it (the database
// enforces that), they answer "Calling you", "Free to talk" or "Later today", and it fades after 6 hours.
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { TalkKind, TalkReply, TalkSignal, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, onBright, outline, type } from '../theme';
import { Avatar, Button } from './ui';
import { tr } from '../lib/i18n';

const KINDS: { key: TalkKind; label: string; hint: string }[] = [
  { key: 'call', label: tr('📞 Can you call me?'), hint: tr('A quick call would help') },
  { key: 'vent', label: tr('💬 Need to vent'), hint: tr('Someone to listen') },
  { key: 'company', label: tr('🫂 Just want company'), hint: tr('Chai, a walk, anything') },
];
const REPLIES: { key: TalkReply; label: string; said: string }[] = [
  { key: 'calling', label: tr('📞 Calling you now'), said: tr('Calling now') },
  { key: 'free', label: tr('💬 I’m free to talk'), said: tr('Free to talk') },
  { key: 'later', label: tr('Later today'), said: tr('Later today') },
];

const titleFor = (kind: TalkKind, name: string) =>
  kind === 'call'
    ? tr('{0} asked if you can call 📞', name)
    : kind === 'vent'
      ? tr('{0} could use someone to talk to 💬', name)
      : tr('{0} would love some company 🫂', name);

function names(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

export function TalkSection() {
  const { talkSignals, me, blocked } = useStore();
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const live = talkSignals.filter((t) => t.until > now && !blocked.includes(t.fromId));
  const incoming = live.filter((t) => t.fromId !== me.id && t.to.some((r) => r.memberId === me.id));
  const mine = live.find((t) => t.fromId === me.id);

  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      {incoming.map((t) => (
        <Incoming key={t.id} signal={t} />
      ))}
      {mine && <Mine signal={mine} />}
      {open ? (
        <SendForm onDone={() => setOpen(false)} />
      ) : (
        !mine && (
          <Pressable onPress={() => setOpen(true)} style={styles.starter} accessibilityRole="button">
            <Text style={styles.starterText}>{tr('💬 Need to talk?')}</Text>
          </Pressable>
        )
      )}
    </View>
  );
}

function Incoming({ signal }: { signal: TalkSignal }) {
  const { members, me, replyTalk, busy } = useStore();
  const from = members.find((m) => m.id === signal.fromId) ?? UNKNOWN_MEMBER;
  const myReply = signal.to.find((r) => r.memberId === me.id)?.reply ?? null;
  const others = signal.to.length - 1;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Avatar member={from} size={36} />
        <Text style={[type.bodyStrong, { flex: 1 }]}>{titleFor(signal.kind, from.name)}</Text>
      </View>
      {signal.note && <Text style={[type.body, { marginTop: 8 }]}>“{signal.note}”</Text>}
      <Text style={[type.small, { marginTop: 6 }]}>
        {tr('🔒 Only you{0} got this.', others ? tr(' and {0} other friend{1}', others, others === 1 ? '' : 's') : '')}
      </Text>
      <View style={[styles.wrap, { marginTop: 10 }]}>
        {REPLIES.map((r) => (
          <Pressable
            key={r.key}
            disabled={busy}
            onPress={() => replyTalk(signal.id, r.key)}
            style={[styles.choice, myReply === r.key && { backgroundColor: colors.mint }]}
            accessibilityRole="button"
            accessibilityState={{ selected: myReply === r.key }}
          >
            <Text style={[styles.choiceText, myReply === r.key && { color: onBright }]}>{r.label}</Text>
          </Pressable>
        ))}
      </View>
      {myReply && <Text style={[type.small, { marginTop: 8 }]}>{tr('{0} has been told. 💜', from.name)}</Text>}
    </View>
  );
}

function Mine({ signal }: { signal: TalkSignal }) {
  const { members, endTalk, busy } = useStore();
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  return (
    <View style={styles.card}>
      <Text style={type.bodyStrong}>{tr('You reached out to {0}', names(signal.to.map((r) => byId(r.memberId).name)))}</Text>
      <View style={{ gap: 6, marginTop: 8 }}>
        {signal.to.map((r) => (
          <View key={r.memberId} style={styles.row}>
            <Avatar member={byId(r.memberId)} size={26} />
            <Text style={[type.body, { flex: 1 }]}>
              {byId(r.memberId).name}: {r.reply ? REPLIES.find((x) => x.key === r.reply)!.said : tr('no reply yet')}
            </Text>
          </View>
        ))}
      </View>
      <Button
        label={tr('I’m okay now')}
        small
        variant="secondary"
        disabled={busy}
        onPress={() => endTalk(signal.id)}
        style={{ alignSelf: 'flex-start', marginTop: 10 }}
      />
    </View>
  );
}

function SendForm({ onDone }: { onDone: () => void }) {
  const { members, me, blocked, sendTalk, busy } = useStore();
  const [kind, setKind] = useState<TalkKind | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const friends = members.filter((m) => m.id !== me.id && !blocked.includes(m.id));
  const toggle = (id: string) => setPeople((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));

  return (
    <View style={[styles.card, { gap: 10 }]}>
      <Text style={type.bodyStrong}>{tr('What would help?')}</Text>
      <View style={{ gap: 8 }}>
        {KINDS.map((k) => (
          <Pressable
            key={k.key}
            onPress={() => setKind(k.key)}
            style={[styles.kind, kind === k.key && { backgroundColor: colors.violetSoft, borderColor: colors.violet }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: kind === k.key }}
          >
            <Text style={styles.kindLabel}>{k.label}</Text>
            <Text style={type.small}>{k.hint}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={type.bodyStrong}>{tr('Who? (up to 3)')}</Text>
      <View style={styles.wrap}>
        {friends.map((m) => {
          const on = people.includes(m.id);
          return (
            <Pressable
              key={m.id}
              onPress={() => toggle(m.id)}
              style={[styles.person, on && { backgroundColor: colors.sun }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={m.name}
            >
              <Avatar member={m} size={24} />
              <Text style={[styles.choiceText, on && { color: onBright }]}>{m.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={note}
        onChangeText={setNote}
        maxLength={140}
        placeholder={tr('Want to add anything? (optional)')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
        accessibilityLabel="Note"
      />
      <Text style={type.small}>{tr('🔒 Only the friends you pick are told. Nobody else in the group sees it, not even admins.')}</Text>
      <View style={styles.row}>
        <Button
          label={busy ? tr('Sending…') : tr('Send quietly')}
          small
          disabled={busy || !kind || people.length === 0}
          onPress={async () => {
            if (await sendTalk(people, kind!, note)) onDone();
          }}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onDone} />
      </View>
      <Text style={type.small}>
        {tr('If it’s urgent or you don’t feel safe, Tele-MANAS is free and open 24×7:')}{' '}
        <Text style={styles.tel} onPress={() => Linking.openURL('tel:14416')} accessibilityRole="link">
          14416
        </Text>
        {tr('. Emergency:')}{' '}
        <Text style={styles.tel} onPress={() => Linking.openURL('tel:112')} accessibilityRole="link">
          112
        </Text>
        .
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tintLilac, borderRadius: 20, borderWidth: outline, borderColor: colors.ink, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  choice: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  choiceText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  kind: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, padding: 10, backgroundColor: colors.card },
  kindLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    backgroundColor: colors.card,
  },
  tel: { fontFamily: fonts.bodyBold, color: colors.violet, textDecorationLine: 'underline' },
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
