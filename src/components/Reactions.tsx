// Reactions: the emoji row you pick from, the little counts under a message or photo,
// and the photo viewer where you react to or reply to someone's daily photo.
import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View, ViewInstance } from 'react-native';
import { Modal } from './AppModal';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { Emoji, Member, Reaction, REACTIONS } from '../state/types';
import { tap } from '../lib/haptics';
import { colors, fonts, outline, type } from '../theme';
import { Avatar, Button } from './ui';
import { ReportPanel } from './Safety';
import { EmojiPicker } from './EmojiPicker';
import { tr } from '../lib/i18n';
import { imageUri, SaveImageButton } from './SaveImage';

/** The quick emojis, plus "+" for the full picker. Tapping your current one removes it. */
export function ReactionBar({ mine, onPick }: { mine: Emoji | null; onPick: (e: Emoji | null) => void }) {
  const [more, setMore] = useState(false);
  // If you reacted with something from the picker, it shows at the front of the row so you can undo it.
  const quick = mine && !REACTIONS.includes(mine) ? [mine, ...REACTIONS.slice(0, 5)] : REACTIONS;
  return (
    <View style={styles.bar}>
      {quick.map((e) => (
        <Pressable
          key={e}
          onPress={() => {
            tap();
            onPick(mine === e ? null : e);
          }}
          style={[styles.barBtn, mine === e && styles.barBtnOn]}
          accessibilityRole="button"
          accessibilityLabel={mine === e ? `Remove ${e}` : `React ${e}`}
        >
          <Text style={styles.barEmoji}>{e}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => setMore(true)}
        style={[styles.barBtn, styles.moreBtn]}
        accessibilityRole="button"
        accessibilityLabel={tr('More emojis')}
      >
        <Text style={styles.moreText}>＋</Text>
      </Pressable>
      <EmojiPicker
        open={more}
        current={mine}
        onClose={() => setMore(false)}
        onPick={(e) => {
          setMore(false);
          onPick(mine === e ? null : e);
        }}
      />
    </View>
  );
}

/** Counts like "😂 2  🔥 1" under a message; yours is outlined. */
export function ReactionPills({ list, meId, onPress, light }: { list: Reaction[] | undefined; meId: string; onPress?: () => void; light?: boolean }) {
  if (!list?.length) return null;
  const counts = new Map<Emoji, number>();
  for (const r of list) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  const mine = list.find((r) => r.memberId === meId)?.emoji;
  return (
    <Pressable onPress={onPress} style={styles.pills} accessibilityRole="button" accessibilityLabel={`${list.length} reactions`}>
      {[...counts.entries()].map(([e, n]) => (
        <View key={e} style={[styles.pill, light && { backgroundColor: colors.card }, e === mine && styles.pillMine]}>
          <Text style={styles.pillText}>
            {e}
            {n > 1 ? ` ${n}` : ''}
          </Text>
        </View>
      ))}
    </Pressable>
  );
}

/** Full-screen view of a friend's daily photo: react, see who reacted, or reply in the chat. */
export function PhotoSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { reactions, react, me, members, sendMessage } = useStore();
  const [reporting, setReporting] = useState(false);
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // The keyboard would cover the reply box at the bottom: the sheet lifts itself above it (the photo shrinks).
  const root = useRef<ViewInstance>(null);
  const keyboard = useKeyboardInset(root);
  if (!member?.photo || !member.postId) return null;
  const key = `post:${member.postId}`;
  const list = reactions[key] ?? [];
  const mine = list.find((r) => r.memberId === me.id)?.emoji ?? null;
  const isMe = member.id === me.id;
  const nameOf = (id: string) => (id === me.id ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Someone'));

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} transparent>
      <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
        <View ref={root} collapsable={false} style={{ flex: 1, paddingBottom: keyboard }}>
          <View style={styles.sheetHead}>
            <Avatar member={member} size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodyStrong, { color: colors.onAccent }]}>{isMe ? tr('Your photo') : tr('{0}’s photo', member.name)}</Text>
              {member.postedAt && <Text style={[type.small, { color: colors.onAccentSoft }]}>{tr('Posted at {0}', member.postedAt)}</Text>}
            </View>
            <SaveImageButton uri={imageUri(member.photo)} style={styles.saveBtn} onNote={setNote} />
            <Button label={tr('Close')} small variant="secondary" onPress={onClose} />
          </View>
          <View style={styles.photoWrap}>
            <Image source={member.photo} style={styles.photo} resizeMode="contain" />
          </View>
          <View style={{ gap: 12, padding: 16 }}>
            {note && <Text style={[type.small, { color: colors.onAccent, textAlign: 'center' }]}>{note}</Text>}
            <ReactionBar mine={mine} onPick={(e) => react('post', member.postId!, e)} />
            {list.length > 0 && (
              <Text style={[type.small, { color: colors.onAccentSoft, textAlign: 'center' }]}>
                {list.map((r) => `${nameOf(r.memberId)} ${r.emoji}`).join('   ')}
              </Text>
            )}
            {!isMe &&
              (reporting ? (
                <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 10 }}>
                  <ReportPanel kind="post" targetId={member.postId} onDone={() => setReporting(false)} />
                </View>
              ) : (
                <Pressable onPress={() => setReporting(true)} accessibilityRole="button">
                  <Text style={[type.small, { color: colors.onAccentSoft, textAlign: 'center', textDecorationLine: 'underline' }]}>
                    {tr('Report this photo')}
                  </Text>
                </Pressable>
              ))}
            {!isMe &&
              (sent ? (
                <Text style={[type.bodyStrong, { color: colors.onAccent, textAlign: 'center' }]}>{tr('Sent to the chat ✓')}</Text>
              ) : (
                <View style={styles.replyRow}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    maxLength={2000}
                    placeholder={tr('Reply to {0}’s photo', member.name)}
                    placeholderTextColor={colors.inkSoft}
                    style={styles.replyInput}
                  />
                  <Button
                    label={tr('Send')}
                    small
                    variant="sun"
                    disabled={!draft.trim()}
                    onPress={async () => {
                      await sendMessage(draft.trim(), { kind: 'post', id: member.postId!, memberId: member.id, photo: member.photo ?? null });
                      setDraft('');
                      setSent(true);
                    }}
                  />
                </View>
              ))}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    padding: 4,
  },
  barBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  barBtnOn: { backgroundColor: colors.violetSoft },
  barEmoji: { fontSize: 24 },
  moreBtn: { borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  moreText: { fontFamily: fonts.bodyBold, fontSize: 20, color: colors.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  pill: { backgroundColor: colors.paper, borderRadius: 999, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 7, paddingVertical: 1 },
  pillMine: { borderColor: colors.violet },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  sheet: { flex: 1, backgroundColor: '#130F2B' }, // solid, so the screen behind doesn't show through
  saveBtn: { backgroundColor: colors.card, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 12, paddingVertical: 6 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  photoWrap: { flex: 1, margin: 16, borderRadius: 20, overflow: 'hidden', borderWidth: outline, borderColor: colors.ink, backgroundColor: '#000' },
  photo: { width: '100%', height: '100%' },
  replyRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  replyInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
