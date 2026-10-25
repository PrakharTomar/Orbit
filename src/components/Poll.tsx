// Quick polls in the chat: ask a question with 2 to 6 options, everyone taps one. Tap your choice
// again to take your vote back. The person who asked can close it; the winner is then marked.
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Modal } from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, outline, sticker, type } from '../theme';
import { Avatar, Button } from './ui';
import { tap } from '../lib/haptics';
import { tr } from '../lib/i18n';

export function PollCard({ pollId, askedBy }: { pollId: string; askedBy: string }) {
  const { polls, votePoll, closePoll, me, members, isAdmin } = useStore();
  const [showVoters, setShowVoters] = useState(false);
  const poll = polls[pollId];
  if (!poll) return null;
  const nameOf = (id: string) => (id === me.id ? tr('You') : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const mine = poll.votes[me.id];
  const voters = Object.entries(poll.votes);
  const total = voters.length;
  const counts = poll.options.map((_, i) => voters.filter(([, o]) => o === i).length);
  const top = Math.max(0, ...counts);
  const canClose = !poll.closed && (poll.createdBy === me.id || isAdmin);

  return (
    <View style={[styles.card, sticker(4)]} accessibilityLabel={tr('Poll: {0}', poll.question)}>
      <Text style={type.small}>
        {tr('📊 {0} asked', askedBy === me.id ? tr('You') : nameOf(askedBy))}
        {poll.closed ? ` · ${tr('closed')}` : ''}
      </Text>
      <Text style={[type.heading, { marginTop: 2 }]}>{poll.question}</Text>
      <View style={{ gap: 8, marginTop: 10 }}>
        {poll.options.map((o, i) => {
          const n = counts[i];
          const share = total ? n / total : 0;
          const picked = mine === i;
          const winner = poll.closed && n === top && top > 0;
          const who = voters.filter(([, v]) => v === i).map(([id]) => id);
          return (
            <Pressable
              key={i}
              disabled={poll.closed}
              onPress={() => {
                tap();
                votePoll(poll.id, picked ? null : i);
              }}
              style={[styles.option, picked && styles.optionMine]}
              accessibilityRole="button"
              accessibilityState={{ selected: picked, disabled: poll.closed }}
              accessibilityLabel={`${o}, ${n === 1 ? tr('1 vote') : tr('{0} votes', n)}`}
            >
              <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }, winner && { backgroundColor: colors.mint }]} />
              <View style={styles.optionRow}>
                <View style={[styles.radio, picked && styles.radioOn]}>{picked && <Text style={styles.tick}>✓</Text>}</View>
                <Text style={[styles.optionText, winner && { fontFamily: fonts.bodyBold }]} numberOfLines={2}>
                  {winner ? '🏆 ' : ''}
                  {o}
                </Text>
                <View style={styles.faces}>
                  {who.slice(0, 3).map((id) => (
                    <View key={id} style={{ marginLeft: -6 }}>
                      <Avatar member={members.find((m) => m.id === id) ?? UNKNOWN_MEMBER} size={20} />
                    </View>
                  ))}
                </View>
                <Text style={styles.count}>{n}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.footer}>
        <Pressable onPress={() => setShowVoters((s) => !s)} disabled={!total} accessibilityRole="button">
          <Text style={[type.small, total ? styles.link : null]}>
            {total === 1 ? tr('1 vote') : tr('{0} votes', total)}
            {total ? ` · ${showVoters ? tr('hide') : tr('who voted')}` : ''}
          </Text>
        </Pressable>
        {!poll.closed && mine === undefined && <Text style={type.small}>{tr('Tap one to vote')}</Text>}
        {canClose && <Button label={tr('Close poll')} small variant="secondary" onPress={() => closePoll(poll.id)} />}
      </View>
      {showVoters && (
        <View style={{ marginTop: 8, gap: 2 }}>
          {poll.options.map((o, i) => {
            const who = voters.filter(([, v]) => v === i).map(([id]) => nameOf(id));
            return who.length ? (
              <Text key={i} style={type.small}>
                <Text style={{ fontFamily: fonts.bodyBold }}>{o}:</Text> {who.join(', ')}
              </Text>
            ) : null;
          })}
        </View>
      )}
    </View>
  );
}

/** Ask a poll: a question and 2 to 6 options. */
export function PollComposer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { createPoll } = useStore();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [sending, setSending] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const dupes = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  const ready = !!question.trim() && filled.length >= 2 && !dupes;

  function reset() {
    setQuestion('');
    setOptions(['', '']);
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
        <View style={styles.sheetHead}>
          <Text style={[type.title, { flex: 1 }]}>{tr('📊 Quick poll')}</Text>
          <Button label={tr('Cancel')} small variant="secondary" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={type.bodyStrong}>{tr('Question')}</Text>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            maxLength={140}
            placeholder={tr('Where are we eating on Saturday?')}
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
            autoFocus
          />
          <Text style={type.bodyStrong}>{tr('Options')}</Text>
          {options.map((o, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={o}
                onChangeText={(t) => setOptions((list) => list.map((x, k) => (k === i ? t : x)))}
                maxLength={60}
                placeholder={tr('Option {0}', i + 1)}
                placeholderTextColor={colors.inkSoft}
                style={[styles.input, { flex: 1 }]}
              />
              {options.length > 2 && (
                <Pressable
                  onPress={() => setOptions((list) => list.filter((_, k) => k !== i))}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Remove option')}
                  style={{ padding: 8 }}
                >
                  <Text style={type.bodyStrong}>✕</Text>
                </Pressable>
              )}
            </View>
          ))}
          {options.length < 6 && (
            <Button label={tr('+ Add an option')} small variant="secondary" onPress={() => setOptions((list) => [...list, ''])} />
          )}
          {dupes && <Text style={[type.small, { color: colors.danger }]}>{tr('Two options are the same.')}</Text>}
          <Button
            label={sending ? tr('Sending…') : tr('Send poll')}
            disabled={!ready || sending}
            onPress={async () => {
              setSending(true);
              const ok = await createPoll(question.trim(), filled);
              setSending(false);
              if (ok) {
                reset();
                onClose();
              }
            }}
            style={{ marginTop: 8 }}
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tintSky, borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 14, marginVertical: 4 },
  option: {
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    overflow: 'hidden',
    minHeight: 44,
    justifyContent: 'center',
  },
  optionMine: { borderColor: colors.violet, borderWidth: 3 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.violetSoft },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  radioOn: { backgroundColor: colors.violet, borderColor: colors.violet },
  tick: { color: colors.onAccent, fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 14 },
  optionText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink },
  faces: { flexDirection: 'row', paddingLeft: 6 },
  count: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink, minWidth: 18, textAlign: 'right' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  link: { color: colors.violet, fontFamily: fonts.bodyBold },
  sheet: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 440, alignSelf: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  input: {
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
});
