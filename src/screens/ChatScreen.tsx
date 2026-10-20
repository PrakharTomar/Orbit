// Chat: the group conversation. Yesterday's collage and new plans appear as cards so everything stays in one place.
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  TextInputInstance,
  View,
  ViewInstance,
} from 'react-native';
import { Avatar, Card, Chip } from '../components/ui';
import { Collage } from '../components/Collage';
import { VoiceBubble } from '../components/Voice';
import { byLabel } from '../components/Pledges';
import { SendIcon } from '../components/Icons';
import { ReactionBar, ReactionPills } from '../components/Reactions';
import { ReportPanel } from '../components/Safety';
import { tap } from '../lib/haptics';
import { useStore } from '../state/store';
import { Message, planStatus, ReplyRef, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, onBright, outline, type } from '../theme';
import { tr } from '../lib/i18n';
import { dayNumber, todayIST } from '../lib/dates';
import { useKeyboardInset } from '../lib/useKeyboardInset';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** WhatsApp-style day label: Today, Yesterday, a weekday this past week, otherwise the date. */
export function chatDayLabel(day: string, now = Date.now()): string {
  const today = todayIST(now);
  const ago = dayNumber(today) - dayNumber(day);
  if (ago <= 0) return tr('Today');
  if (ago === 1) return tr('Yesterday');
  const d = new Date(`${day}T00:00:00Z`);
  if (ago < 7) return tr(WEEKDAYS[d.getUTCDay()]);
  const label = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${day.slice(0, 4)}`;
}

export function ChatScreen({ onOpenPlans, onOpenPlay }: { onOpenPlans: () => void; onOpenPlay: () => void }) {
  const { messages, members, me, plans, sendMessage, yesterday, group, busy, voiceNotes, pledges, reactions, react, isAdmin, deleteMessage } =
    useStore();
  const { markChatSeen } = useStore();
  // While you're on this screen the group's notification is cleared and its unread count reset,
  // including for messages that arrive while you're reading.
  useEffect(() => {
    markChatSeen();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && markChatSeen());
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id, messages.length]);
  const [reporting, setReporting] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [picked, setPicked] = useState<Message | null>(null); // long-pressed message: react or reply
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const input = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const root = useRef<ViewInstance>(null);
  // Android: lift the message bar above the keyboard, then show the newest messages.
  const keyboardInset = useKeyboardInset(root, () => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50));
  // Where each day's label sits in the list, so the floating label at the top can follow your scrolling.
  const dayTops = useRef<Record<string, number>>({});
  const [floatingDay, setFloatingDay] = useState<string | null>(null);
  const dragging = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstDay = messages.find((m) => m.day)?.day ?? null;

  function onScroll(y: number) {
    if (!dragging.current && !hideTimer.current) return; // ignore the automatic jump to the newest message
    let current = firstDay;
    let best = -1;
    for (const [day, top] of Object.entries(dayTops.current)) {
      if (top <= y + 12 && top > best) {
        best = top;
        current = day;
      }
    }
    setFloatingDay(current);
  }
  function hideSoon() {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      hideTimer.current = null;
      if (!dragging.current) setFloatingDay(null);
    }, 1500);
  }
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    const reply = replyTo ?? undefined;
    setReplyTo(null);
    await sendMessage(text, reply);
  }

  function render(msg: Message, prev?: Message) {
    if (msg.type === 'plan') {
      const plan = plans.find((p) => p.id === msg.planId);
      if (!plan) return null;
      const ins = Object.values(plan.rsvps).filter((v) => v === 'in').length;
      const status = planStatus(plan);
      return (
        <Card key={msg.id} tint={colors.tintPink} style={styles.systemCard}>
          <Text style={type.small}>{tr('{0} proposed a plan', msg.memberId === me.id ? tr('You') : byId(msg.memberId).name)}</Text>
          <Text style={type.heading}>{plan.title}</Text>
          <Text style={type.body}>{tr('{0}, near {1}', plan.when, plan.where)}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
            <Chip
              label={status === 'locked' ? tr('Locked in') : status === 'burned' ? tr('Burned') : tr('{0} of {1} in', ins, plan.needed)}
              color={status === 'locked' ? colors.mint : colors.card}
            />
            <Pressable onPress={onOpenPlans} accessibilityRole="button">
              <Text style={styles.link}>{tr('Open plan')}</Text>
            </Pressable>
          </View>
        </Card>
      );
    }
    if (msg.type === 'pledge') {
      const pledge = pledges.find((p) => p.id === msg.pledgeId);
      if (!pledge) return null;
      const bets = pledge.predictions.length;
      const status = pledge.status === 'done' ? 'Kept' : pledge.status === 'failed' ? 'Broken' : `${bets} bet${bets === 1 ? '' : 's'}`;
      return (
        <Card key={msg.id} tint={colors.tintCream} style={styles.systemCard}>
          <Text style={type.small}>
            {tr('{0} pledged, {1}', msg.memberId === me.id ? tr('You') : byId(msg.memberId).name, byLabel(pledge.deadline))}
          </Text>
          <Text style={type.heading}>{pledge.body}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
            <Chip label={status} color={pledge.status === 'done' ? colors.mint : pledge.status === 'failed' ? colors.tintRed : colors.card} />
            <Pressable onPress={onOpenPlay} accessibilityRole="button">
              <Text style={styles.link}>{pledge.status === 'open' && msg.memberId !== me.id ? tr('Place a bet') : tr('Open')}</Text>
            </Pressable>
          </View>
        </Card>
      );
    }
    const mine = msg.memberId === me.id;
    const sender = byId(msg.memberId);
    const sameAsPrev = (prev?.type === 'text' || prev?.type === 'voice') && prev.memberId === msg.memberId;
    const pending = msg.type === 'text' && msg.pending;
    const list = reactions[`message:${msg.id}`];
    return (
      <View key={msg.id} style={[styles.row, mine && { justifyContent: 'flex-end' }, sameAsPrev && !list?.length && { marginTop: -6 }]}>
        {!mine && (sameAsPrev ? <View style={{ width: 32 }} /> : <Avatar member={sender} size={32} />)}
        <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
          <Pressable
            disabled={pending}
            onLongPress={() => {
              tap();
              setPicked(msg);
            }}
            delayLongPress={300}
            style={[styles.bubble, mine ? styles.mine : styles.theirs, pending && { opacity: 0.6 }, picked?.id === msg.id && styles.picked]}
            accessibilityHint="Press and hold to react or reply"
          >
            {!mine && !sameAsPrev && (
              <Text style={styles.sender}>
                {sender.name}
                {sender.title ? <Text style={styles.senderTitle}> · {sender.title}</Text> : null}
              </Text>
            )}
            {msg.type === 'text' && msg.replyTo && <Quote reply={msg.replyTo} mine={mine} />}
            {msg.type === 'voice' ? (
              <VoiceBubble note={voiceNotes.find((n) => n.id === msg.voiceId)} mine={mine} />
            ) : (
              <Text style={[type.body, mine && { color: colors.onAccent }]}>{msg.text}</Text>
            )}
            <Text style={[styles.time, mine && { color: colors.onAccentSoft }]}>{msg.time}</Text>
          </Pressable>
          <ReactionPills list={list} meId={me.id} onPress={() => setPicked(msg)} />
        </View>
      </View>
    );
  }

  return (
    <View ref={root} style={{ flex: 1, paddingBottom: keyboardInset }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scroll}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y)}
            onScrollBeginDrag={() => {
              dragging.current = true;
              if (hideTimer.current) clearTimeout(hideTimer.current);
              hideTimer.current = null;
            }}
            onScrollEndDrag={() => {
              dragging.current = false;
              hideSoon();
            }}
            onMomentumScrollEnd={hideSoon}
          >
            {yesterday.length > 0 && (
              <Card style={styles.systemCard}>
                <Text style={type.heading}>{tr('Yesterday’s collage')}</Text>
                <View style={{ marginVertical: 8 }}>
                  <Collage photos={yesterday} gap={5} radius={10} />
                </View>
                <Text style={type.small}>{tr('{0} of {1} posted.', yesterday.length, members.length)}</Text>
              </Card>
            )}
            {messages.length === 0 && (
              <Text style={[type.small, { textAlign: 'center', marginTop: 24 }]}>
                {tr('No messages yet. Say hi to {0}.', group?.name ?? tr('the group'))}
              </Text>
            )}
            {messages.map((m, i) => {
              const prevDay = messages
                .slice(0, i)
                .reverse()
                .find((p) => p.day)?.day;
              const newDay = !!m.day && m.day !== prevDay;
              const row = render(m, newDay ? undefined : messages[i - 1]);
              if (!newDay) return row;
              return (
                <React.Fragment key={`day-${m.day}-${m.id}`}>
                  <View
                    style={styles.dayRow}
                    onLayout={(e) => {
                      dayTops.current[m.day!] = e.nativeEvent.layout.y;
                    }}
                  >
                    <Text style={styles.dayPill}>{chatDayLabel(m.day!)}</Text>
                  </View>
                  {row}
                </React.Fragment>
              );
            })}
          </ScrollView>
          {floatingDay && (
            <View style={styles.floatingDay} pointerEvents="none">
              <Text style={styles.dayPill}>{chatDayLabel(floatingDay)}</Text>
            </View>
          )}
        </View>
        {picked && (picked.type === 'text' || picked.type === 'voice') && (
          <View style={styles.actions}>
            <Text style={type.small} numberOfLines={1}>
              {picked.memberId === me.id ? tr('You') : byId(picked.memberId).name}: {picked.type === 'text' ? picked.text : tr('Voice note')}
            </Text>
            <ReactionBar
              mine={reactions[`message:${picked.id}`]?.find((r) => r.memberId === me.id)?.emoji ?? null}
              onPick={(e) => {
                react('message', picked.id, e);
                setPicked(null);
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => {
                  setReplyTo({
                    kind: 'message',
                    id: picked.id,
                    memberId: picked.memberId,
                    text: picked.type === 'text' ? picked.text : tr('Voice note'),
                  });
                  setPicked(null);
                  setTimeout(() => input.current?.focus(), 50);
                }}
                style={styles.actionBtn}
                accessibilityRole="button"
              >
                <Text style={type.bodyStrong}>{tr('↩ Reply')}</Text>
              </Pressable>
              {(picked.memberId === me.id || isAdmin) && !picked.id.startsWith('tmp-') && (
                <Pressable
                  onPress={() => {
                    deleteMessage(picked.id);
                    setPicked(null);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={[type.bodyStrong, { color: colors.danger }]}>{tr('Delete')}</Text>
                </Pressable>
              )}
              {picked.memberId !== me.id && (
                <Pressable onPress={() => setReporting(picked.id)} style={styles.actionBtn} accessibilityRole="button">
                  <Text style={type.bodyStrong}>{tr('Report')}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => setPicked(null)} style={styles.actionBtn} accessibilityRole="button">
                <Text style={type.bodyStrong}>{tr('Cancel')}</Text>
              </Pressable>
            </View>
            {reporting === picked.id && (
              <ReportPanel
                kind="message"
                targetId={picked.id}
                onDone={() => {
                  setReporting(null);
                  setPicked(null);
                }}
              />
            )}
          </View>
        )}
        {replyTo && (
          <View style={styles.replyBar}>
            <View style={{ flex: 1 }}>
              <Quote reply={replyTo} mine={false} />
            </View>
            <Pressable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel="Cancel reply" style={{ padding: 6 }}>
              <Text style={type.bodyStrong}>✕</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.composer}>
          <TextInput
            ref={input}
            value={draft}
            onChangeText={setDraft}
            maxLength={2000}
            placeholder={tr('Message {0}', group?.name ?? tr('the group'))}
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
            onSubmitEditing={send}
            returnKeyType="send"
          />
          <Pressable onPress={send} style={styles.send} accessibilityRole="button" accessibilityLabel="Send message">
            <SendIcon color={onBright} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** The bit of the original shown above a reply: a line of their message, or a thumbnail of their photo. */
function Quote({ reply, mine }: { reply: ReplyRef; mine: boolean }) {
  const { members, me } = useStore();
  const isMe = reply.memberId === me.id;
  const who = isMe ? tr('You') : (members.find((m) => m.id === reply.memberId) ?? UNKNOWN_MEMBER).name;
  const ink = mine ? colors.onAccent : colors.ink;
  return (
    <View style={[styles.quote, { borderLeftColor: mine ? colors.sun : colors.violet }]}>
      {reply.kind === 'post' && reply.photo && <Image source={reply.photo} style={styles.quoteThumb} />}
      <View style={{ flexShrink: 1 }}>
        <Text style={[styles.sender, { color: ink, marginBottom: 0 }]}>
          {reply.kind === 'post' ? (isMe ? tr('Your photo') : tr('{0}’s photo', who)) : who}
        </Text>
        {reply.kind === 'message' && (
          <Text style={[type.small, { color: mine ? colors.onAccentSoft : colors.inkSoft }]} numberOfLines={2}>
            {reply.text}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 14 },
  systemCard: { gap: 4 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  picked: { borderColor: colors.sun, borderWidth: 3 },
  senderTitle: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.violet },
  actions: {
    marginHorizontal: 12,
    marginBottom: 6,
    padding: 12,
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: outline,
    borderColor: colors.ink,
  },
  actionBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, borderWidth: 2, borderColor: colors.ink },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 12,
    marginBottom: 4,
    padding: 8,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  quote: { flexDirection: 'row', alignItems: 'center', gap: 8, borderLeftWidth: 3, paddingLeft: 8, marginBottom: 4 },
  quoteThumb: { width: 36, height: 36, borderRadius: 8 },
  bubble: { borderRadius: 20, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 14, paddingVertical: 9 },
  mine: { backgroundColor: colors.violet, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.card, borderBottomLeftRadius: 6 },
  sender: { fontFamily: fonts.bodyBold, fontSize: 13, marginBottom: 2, color: colors.ink },
  dayRow: { alignItems: 'center', marginVertical: 4 },
  dayPill: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  floatingDay: { position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center' },
  time: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.inkSoft, marginTop: 3, alignSelf: 'flex-end' },
  composer: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 8, paddingTop: 4, alignItems: 'center' },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.sun,
    borderWidth: outline,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
