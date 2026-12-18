// Chat: the group conversation. Yesterday's collage and new plans appear as cards so everything stays in one place.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Image,
  PanResponder,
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
import { Modal } from '../components/AppModal';
import { Avatar, Card, Chip } from '../components/ui';
import { PlayButton, Recorder, VoiceBubble } from '../components/Voice';
import { pickPhoto } from '../lib/pickPhoto';
import { shareImage } from '../lib/sharePhoto';
import { saveImage } from '../lib/saveImage';
import { SaveImageButton } from '../components/SaveImage';
import { formatDuration } from '../lib/voice';
import { byLabel } from '../components/Pledges';
import { ChevronDown, SendIcon } from '../components/Icons';
import * as Clipboard from 'expo-clipboard';
import { ReactionBar, ReactionPills } from '../components/Reactions';
import { PollCard, PollComposer } from '../components/Poll';
import { ChatSearch } from '../components/ChatSearch';
import { RoundCard } from '../components/LiveRound';
import { GridDoneCard } from '../components/GridDone';
import { ReportPanel } from '../components/Safety';
import { tap } from '../lib/haptics';
import { useStore } from '../state/store';
import { Member, Message, planStatus, Reaction, ReplyRef, UNKNOWN_MEMBER, VoiceNote } from '../state/types';
import { colors, fonts, onBright, outline, type } from '../theme';
import { tr } from '../lib/i18n';
import { quoteText } from '../lib/quoteText';
import { dayNumber, todayIST } from '../lib/dates';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import { spot } from '../tour/spots';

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

export function ChatScreen({
  onOpenPlans,
  onOpenPlay,
  active = true,
  visit = 0,
  isOpen,
}: {
  onOpenPlans: () => void;
  onOpenPlay: () => void;
  active?: boolean;
  visit?: number; // goes up each time you come back to the chat tab
  isOpen?: () => boolean; // whether the chat tab is the one on screen right now
}) {
  const { messages, members, seenAt, me, plans, group, voiceNotes, pledges, reactions, react, isAdmin, deleteMessage } = useStore();
  const { markChatSeen, typing, pin, pinMessage, unpinMessage } = useStore();
  const [searching, setSearching] = useState(false);
  const [contextId, setContextId] = useState<string | null>(null);
  // The chat stays alive in the background when you switch tabs (so it opens instantly), so everything
  // that happens "when you open the chat" runs when it becomes the visible tab.
  // (A sleeping tab can still be re-run by React with its old props, so "is the chat open right now?"
  // is asked of the app, which always knows.)
  const isOpenNow = () => (isOpen ? isOpen() : active);
  const activeRef = useRef(active);
  activeRef.current = active;
  // While you're on this screen the group's notification is cleared and its unread count reset,
  // including for messages that arrive while you're reading.
  useEffect(() => {
    if (!active || !isOpenNow()) return;
    markChatSeen();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && activeRef.current && isOpenNow() && markChatSeen());
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id, messages.length, active]);
  const [reporting, setReporting] = useState<string | null>(null);
  const [picked, setPicked] = useState<Message | null>(null); // long-pressed message: react or reply
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null); // your text message being edited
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

  function onScroll(y: number, viewH: number, contentH: number) {
    const fromBottom = contentH - (y + viewH);
    atBottom.current = fromBottom < 120;
    setShowJump(fromBottom > 300);
    if (atBottom.current) setNewCount(0);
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

  // ---- Where you are in the chat
  // Opening the chat lands on the first message you haven't read (with an "unread" divider), and new
  // messages only pull you down if you're already at the bottom. Otherwise a ↓ button counts them.
  // Worked out once when the chat opens (like WhatsApp, the divider doesn't move while you're reading).
  const findUnread = () => {
    const seen = seenAt[me.id];
    if (!seen) return { id: null as string | null, count: 0 };
    const i = messages.findIndex((m) => m.at && m.memberId !== me.id && Date.parse(m.at) > Date.parse(seen));
    return i < 0 ? { id: null, count: 0 } : { id: messages[i].id, count: messages.slice(i).filter((m) => m.memberId !== me.id).length };
  };
  const [unread, setUnread] = useState(findUnread);
  const unreadCount = unread.count;
  const dividerY = useRef<number | null>(null);
  const openedAt = useRef(Date.now());
  const atBottom = useRef(true);
  const followNext = useRef(false);
  const [showJump, setShowJump] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const seenLength = useRef(messages.length);
  useEffect(() => {
    const added = messages.slice(seenLength.current);
    seenLength.current = messages.length;
    if (!added.length) return;
    if (atBottom.current || added.some((m) => m.memberId === me.id)) followNext.current = true;
    else setNewCount((c) => c + added.filter((m) => m.memberId !== me.id).length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);
  function onContentSize() {
    // For the first moment after opening, keep settling on the starting point while the list lays out.
    if (Date.now() - openedAt.current < 900) {
      if (unreadCount > 0 && dividerY.current !== null) scroll.current?.scrollTo({ y: Math.max(0, dividerY.current - 80), animated: false });
      else scroll.current?.scrollToEnd({ animated: false });
      return;
    }
    if (followNext.current || atBottom.current) {
      followNext.current = false;
      scroll.current?.scrollToEnd({ animated: true });
    }
  }
  // Coming back to the chat tab: work out the unread divider again and land on it (or the newest message).
  // (The chat sleeps while another tab is open, so it can't notice you leaving; the app counts your
  // visits instead. Leaving marks everything read, so the unread line only shows what came after.)
  const [lastVisit, setLastVisit] = useState(visit);
  if (visit !== lastVisit) {
    setLastVisit(visit);
    setUnread(findUnread());
    setNewCount(0);
    setPicked(null);
  }
  useEffect(() => {
    if (visit === 0) return;
    dividerY.current = null;
    openedAt.current = Date.now();
    setTimeout(() => onContentSize(), 150);
    setTimeout(() => onContentSize(), 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit]);

  function jumpToLatest() {
    tap();
    setNewCount(0);
    scroll.current?.scrollToEnd({ animated: true });
  }

  // ---- Tap a quote to see the original
  const msgTops = useRef<Record<string, number>>({});
  const [flash, setFlash] = useState<string | null>(null);
  function jumpTo(id: string) {
    const y = msgTops.current[id];
    if (y === undefined) return;
    scroll.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400);
  }

  // A pinned or found message: jump to it if it's on screen, otherwise show it with the messages around it.
  function openMessage(id: string) {
    if (msgTops.current[id] !== undefined) jumpTo(id);
    else {
      setContextId(id);
      setSearching(true);
    }
  }

  function startReply(msg: Message) {
    if (msg.id.startsWith('tmp-')) return;
    setEditing(null);
    setReplyTo({ kind: 'message', id: msg.id, memberId: msg.memberId, text: previewText(msg) });
    setPicked(null);
    setTimeout(() => input.current?.focus(), 50);
  }

  // Back closes the long-press menu or the reply you're writing first (before leaving the chat).
  useEffect(() => {
    if (!picked && !replyTo) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (picked) setPicked(null);
      else setReplyTo(null);
      return true;
    });
    return () => sub.remove();
  }, [picked, replyTo]);

  // ---- "Copied" note
  const [copied, setCopied] = useState(false);

  // ---- Seen by: under your latest message, who has opened the chat since you sent it.
  const myLast = [...messages].reverse().find((m) => m.memberId === me.id && isBubble(m) && m.at);
  const others = members.filter((m) => m.id !== me.id);
  const seenBy =
    myLast && !(myLast.type === 'text' && myLast.pending)
      ? others.filter((m) => seenAt[m.id] && Date.parse(seenAt[m.id]!) >= Date.parse(myLast.at!))
      : [];
  const seenLabel = !seenBy.length
    ? null
    : seenBy.length === others.length
      ? tr('Seen by everyone')
      : seenBy.length <= 3
        ? tr('Seen by {0}', seenBy.map((m) => m.name).join(', '))
        : tr(
            'Seen by {0} and {1} more',
            seenBy
              .slice(0, 2)
              .map((m) => m.name)
              .join(', '),
            seenBy.length - 2
          );

  const typingNames = typing.map((id) => byId(id).name);
  const typingLabel = !typingNames.length
    ? null
    : typingNames.length === 1
      ? tr('{0} is typing…', typingNames[0])
      : typingNames.length === 2
        ? tr('{0} and {1} are typing…', typingNames[0], typingNames[1])
        : tr('{0} people are typing…', typingNames.length);

  // ---- Photos
  const [viewing, setViewing] = useState<Extract<Message, { type: 'photo' }> | null>(null);

  // What a message bubble can do, kept in one stable holder so unchanged bubbles never redraw.
  const bubbleActs = useRef<BubbleActs>(null as unknown as BubbleActs);
  bubbleActs.current = {
    reply: (m) => startReply(m),
    pick: (m) => setPicked(m),
    jump: (id) => jumpTo(id),
    view: (m) => setViewing(m as Extract<Message, { type: 'photo' }>),
    top: (id, y) => {
      msgTops.current[id] = y;
    },
  };

  // Plans, pledges, games, polls and photo-game cards can be swiped to reply to, like any message.
  function render(msg: Message, prev?: Message) {
    const node = renderInner(msg, prev);
    if (!node || isBubble(msg)) return node;
    return (
      <SwipeToReply
        key={msg.id}
        enabled
        onReply={() => startReply(msg)}
        onLayout={(y) => {
          msgTops.current[msg.id] = y;
        }}
      >
        {node}
      </SwipeToReply>
    );
  }

  function renderInner(msg: Message, prev?: Message) {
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
    if (msg.type === 'round') {
      return (
        <View key={msg.id}>
          <RoundCard roundId={msg.roundId} />
        </View>
      );
    }
    if (msg.type === 'grid') {
      return (
        <View key={msg.id}>
          <GridDoneCard msg={msg} />
        </View>
      );
    }
    if (msg.type === 'poll') {
      return (
        <View key={msg.id}>
          <PollCard pollId={msg.pollId} askedBy={msg.memberId} />
        </View>
      );
    }
    const sameAsPrev = !!prev && isBubble(prev) && prev.memberId === msg.memberId;
    return (
      <Bubble
        key={msg.id}
        msg={msg}
        mine={msg.memberId === me.id}
        sender={byId(msg.memberId)}
        sameAsPrev={sameAsPrev}
        list={reactions[`message:${msg.id}`]}
        highlighted={picked?.id === msg.id || flash === msg.id}
        seen={myLast?.id === msg.id ? seenLabel : null}
        note={msg.type === 'voice' ? voiceNotes.find((n) => n.id === msg.voiceId) : undefined}
        meId={me.id}
        act={bubbleActs}
      />
    );
  }

  // The message list is only rebuilt when something in it changes (not on every keystroke, scroll or
  // "typing…" signal), which keeps the chat smooth.
  const rows = useMemo(() => {
    let lastDay: string | undefined;
    return messages.map((m, i) => {
      const prevDay = lastDay;
      if (m.day) lastDay = m.day;
      const newDay = !!m.day && m.day !== prevDay;
      const unreadHere = m.id === unread.id && unreadCount > 0;
      const row = render(m, newDay || unreadHere ? undefined : messages[i - 1]);
      const divider = unreadHere ? (
        <View
          key={`unread-${m.id}`}
          style={styles.unreadRow}
          onLayout={(e) => {
            dividerY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.unreadText}>{unreadCount === 1 ? tr('1 unread message') : tr('{0} unread messages', unreadCount)}</Text>
        </View>
      ) : null;
      if (!newDay)
        return divider ? (
          <React.Fragment key={`u-${m.id}`}>
            {divider}
            {row}
          </React.Fragment>
        ) : (
          row
        );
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
          {divider}
          {row}
        </React.Fragment>
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, reactions, picked, flash, plans, pledges, members, voiceNotes, seenLabel, myLast?.id, unread, me.id]);

  return (
    <View ref={root} style={{ flex: 1, paddingBottom: keyboardInset }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>
          {pin && (
            <View style={styles.pinBar}>
              <Pressable
                onPress={() => openMessage(pin.messageId)}
                style={styles.pinMain}
                accessibilityRole="button"
                accessibilityLabel={tr('Pinned message: {0}', pin.text)}
              >
                <Text style={styles.pinIcon}>📌</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pinWho} numberOfLines={1}>
                    {pin.memberId === me.id ? tr('You') : byId(pin.memberId).name}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {pin.text}
                  </Text>
                </View>
              </Pressable>
              <Pressable onPress={unpinMessage} style={styles.pinBtn} accessibilityRole="button" accessibilityLabel={tr('Unpin')} hitSlop={8}>
                <Text style={styles.pinBtnText}>✕</Text>
              </Pressable>
              <Pressable
                ref={spot('chat.search')}
                collapsable={false}
                onPress={() => setSearching(true)}
                style={styles.pinBtn}
                accessibilityRole="button"
                accessibilityLabel={tr('Search the chat')}
                hitSlop={8}
              >
                <Text style={styles.pinBtnText}>🔍</Text>
              </Pressable>
            </View>
          )}
          <ScrollView
            ref={scroll}
            contentContainerStyle={styles.list}
            onContentSizeChange={onContentSize}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y, e.nativeEvent.layoutMeasurement.height, e.nativeEvent.contentSize.height)}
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
            {messages.length === 0 && (
              <Text style={[type.small, { textAlign: 'center', marginTop: 24 }]}>
                {tr('No messages yet. Say hi to {0}.', group?.name ?? tr('the group'))}
              </Text>
            )}
            {rows}
          </ScrollView>
          {!pin && (
            <Pressable
              ref={spot('chat.search')}
              collapsable={false}
              onPress={() => setSearching(true)}
              style={styles.searchFab}
              accessibilityRole="button"
              accessibilityLabel={tr('Search the chat')}
            >
              <Text style={styles.pinBtnText}>🔍</Text>
            </Pressable>
          )}
          <ChatSearch
            visible={searching}
            context={contextId}
            onClose={() => {
              setSearching(false);
              setContextId(null);
            }}
            onJump={jumpTo}
            isLoaded={(id) => msgTops.current[id] !== undefined}
          />
          {floatingDay && (
            <View style={styles.floatingDay} pointerEvents="none">
              <Text style={styles.dayPill}>{chatDayLabel(floatingDay)}</Text>
            </View>
          )}
          {(showJump || newCount > 0) && (
            <Pressable
              onPress={jumpToLatest}
              style={styles.jump}
              accessibilityRole="button"
              accessibilityLabel={newCount ? tr('{0} new messages. Go to the latest', newCount) : tr('Go to the latest message')}
            >
              <ChevronDown size={20} />
              {newCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{newCount > 99 ? '99+' : newCount}</Text>
                </View>
              )}
            </Pressable>
          )}
          {copied && (
            <View style={styles.floatingNote} pointerEvents="none">
              <Text style={styles.dayPill}>{tr('Copied')}</Text>
            </View>
          )}
          {typingLabel && (
            <View style={styles.typingRow} pointerEvents="none">
              <Text style={styles.typingText}>{typingLabel}</Text>
            </View>
          )}
        </View>
        {picked && isBubble(picked) && (
          <View style={styles.actions}>
            <Text style={type.small} numberOfLines={1}>
              {picked.memberId === me.id ? tr('You') : byId(picked.memberId).name}: {previewText(picked)}
            </Text>
            <ReactionBar
              mine={reactions[`message:${picked.id}`]?.find((r) => r.memberId === me.id)?.emoji ?? null}
              onPick={(e) => {
                react('message', picked.id, e);
                setPicked(null);
              }}
            />
            <View style={styles.actionRow}>
              <Pressable onPress={() => startReply(picked)} style={styles.actionBtn} accessibilityRole="button">
                <Text style={type.bodyStrong}>{tr('↩ Reply')}</Text>
              </Pressable>
              {picked.type === 'text' && picked.memberId === me.id && !picked.id.startsWith('tmp-') && picked.at && Date.now() - Date.parse(picked.at) < EDIT_WINDOW_MS && (
                <Pressable
                  onPress={() => {
                    setEditing({ id: picked.id, text: picked.text });
                    setReplyTo(null);
                    setPicked(null);
                    setTimeout(() => input.current?.focus(), 50);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={type.bodyStrong}>{tr('✏️ Edit')}</Text>
                </Pressable>
              )}
              {picked.type === 'text' && (
                <Pressable
                  onPress={async () => {
                    await Clipboard.setStringAsync(picked.text).catch(() => {});
                    tap();
                    setPicked(null);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={type.bodyStrong}>{tr('Copy')}</Text>
                </Pressable>
              )}
              {picked.type !== 'voice' && !picked.id.startsWith('tmp-') && (
                <Pressable
                  onPress={() => {
                    const id = picked.id;
                    setPicked(null);
                    if (pin?.messageId === id) unpinMessage();
                    else pinMessage(id);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={type.bodyStrong}>{pin?.messageId === picked.id ? tr('Unpin') : tr('📌 Pin')}</Text>
                </Pressable>
              )}
              {picked.type === 'photo' && photoUri(picked) && (
                <Pressable
                  onPress={() => {
                    const uri = photoUri(picked);
                    setPicked(null);
                    if (uri) saveImage(uri);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={type.bodyStrong}>{tr('Save to phone')}</Text>
                </Pressable>
              )}
              {picked.type === 'photo' && photoUri(picked) && (
                <Pressable
                  onPress={() => {
                    const uri = photoUri(picked);
                    setPicked(null);
                    if (uri) shareImage(uri);
                  }}
                  style={styles.actionBtn}
                  accessibilityRole="button"
                >
                  <Text style={type.bodyStrong}>{tr('Share')}</Text>
                </Pressable>
              )}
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
        {editing && (
          <View style={styles.replyBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sender}>{tr('Editing message')}</Text>
              <Text style={type.small} numberOfLines={1}>
                {editing.text}
              </Text>
            </View>
            <Pressable onPress={() => setEditing(null)} accessibilityRole="button" accessibilityLabel={tr('Cancel edit')} style={{ padding: 6 }}>
              <Text style={type.bodyStrong}>✕</Text>
            </Pressable>
          </View>
        )}
        <Composer inputRef={input} replyTo={replyTo} clearReply={() => setReplyTo(null)} editing={editing} clearEditing={() => setEditing(null)} />
        <PhotoViewer
          photo={viewing}
          who={viewing ? (viewing.memberId === me.id ? tr('You') : byId(viewing.memberId).name) : ''}
          onClose={() => setViewing(null)}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

/** The message bar, with its own state: typing here doesn't redraw the chat above it. */
type BubbleActs = {
  reply: (m: Message) => void;
  pick: (m: Message) => void;
  jump: (id: string) => void;
  view: (m: Message) => void;
  top: (id: string, y: number) => void;
};

/**
 * One chat message (text, photo or voice). Drawn on its own and skipped when nothing about it changed,
 * so a new message, a reaction or someone reading the chat redraws one bubble, not the whole chat.
 */
const Bubble = React.memo(function Bubble({
  msg,
  mine,
  sender,
  sameAsPrev,
  list,
  highlighted,
  seen,
  note,
  meId,
  act,
}: {
  msg: Message;
  mine: boolean;
  sender: Member;
  sameAsPrev: boolean;
  list: Reaction[] | undefined;
  highlighted: boolean;
  seen: string | null;
  note: VoiceNote | undefined;
  meId: string;
  act: React.RefObject<BubbleActs>;
}) {
  const pending = 'pending' in msg && !!msg.pending;
  return (
    <SwipeToReply
      enabled={!pending}
      onReply={() => act.current.reply(msg)}
      onLayout={(y) => act.current.top(msg.id, y)}
      style={[sameAsPrev && !list?.length && { marginTop: -6 }]}
    >
      <View style={[styles.row, mine && { justifyContent: 'flex-end' }]}>
        {!mine && (sameAsPrev ? <View style={{ width: 32 }} /> : <Avatar member={sender} size={32} />)}
        <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
          <Pressable
            disabled={pending}
            onLongPress={() => {
              tap();
              act.current.pick(msg);
            }}
            delayLongPress={300}
            style={[styles.bubble, mine ? styles.mine : styles.theirs, pending && { opacity: 0.6 }, highlighted && styles.picked]}
            accessibilityHint={tr('Press and hold to react, reply or copy. Swipe right to reply.')}
          >
            {!mine && !sameAsPrev && (
              <Text style={styles.sender}>
                {sender.name}
                {sender.title ? <Text style={styles.senderTitle}> · {sender.title}</Text> : null}
              </Text>
            )}
            {msg.type !== 'voice' && 'replyTo' in msg && msg.replyTo && (
              <Quote reply={msg.replyTo} mine={mine} onPress={msg.replyTo.kind === 'message' ? () => act.current.jump(msg.replyTo!.id) : undefined} />
            )}
            {msg.type === 'voice' ? (
              <VoiceBubble note={note} mine={mine} />
            ) : msg.type === 'photo' ? (
              <>
                {msg.photo ? (
                  <Pressable
                    onPress={() => act.current.view(msg)}
                    onLongPress={() => {
                      tap();
                      act.current.pick(msg);
                    }}
                    delayLongPress={300}
                    disabled={pending}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={tr('Open photo')}
                  >
                    <Image source={msg.photo} style={styles.chatPhoto} />
                  </Pressable>
                ) : (
                  <Text style={[type.small, mine && { color: colors.onAccentSoft }]}>{tr('This photo is no longer available.')}</Text>
                )}
                {msg.caption ? <Text style={[type.body, { marginTop: 6 }, mine && { color: colors.onAccent }]}>{msg.caption}</Text> : null}
                {msg.photo && isGamePicture(msg.caption) ? <SaveImageButton uri={photoUri(msg)} style={styles.savePill} /> : null}
              </>
            ) : msg.type === 'audio' && msg.expired ? (
              // Chat voice notes are kept for 60 days (see the storage clean-up job).
              <Text style={[type.small, mine && { color: colors.onAccentSoft }]}>{tr('🎙️ This voice note has expired (they last 60 days).')}</Text>
            ) : msg.type === 'audio' ? (
              <View style={styles.audioRow}>
                <PlayButton playKey={`chat-${msg.id}`} url={msg.url} label={tr('voice note')} />
                <View style={[styles.wave, { backgroundColor: mine ? colors.onAccentSoft : colors.inkSoft }]} />
                <Text style={[styles.audioLen, mine && { color: colors.onAccent }]}>{formatDuration(msg.durationMs)}</Text>
              </View>
            ) : msg.type === 'text' ? (
              <Text style={[type.body, mine && { color: colors.onAccent }]}>{msg.text}</Text>
            ) : null}
            <Text style={[styles.time, mine && { color: colors.onAccentSoft }]}>
              {msg.type === 'text' && msg.edited ? `${tr('edited')} · ` : ''}
              {msg.time}
            </Text>
          </Pressable>
          <ReactionPills list={list} meId={meId} onPress={() => act.current.pick(msg)} />
          {seen ? <Text style={styles.seen}>{seen}</Text> : null}
        </View>
      </View>
    </SwipeToReply>
  );
});

function Composer({
  inputRef,
  replyTo,
  clearReply,
  editing,
  clearEditing,
}: {
  inputRef: React.RefObject<TextInputInstance | null>;
  replyTo: ReplyRef | null;
  clearReply: () => void;
  editing: { id: string; text: string } | null;
  clearEditing: () => void;
}) {
  const { group, busy, sendMessage, editMessage, sendTyping, sendPhoto, sendAudio, voiceSupported } = useStore();
  const [draft, setDraft] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const input = inputRef;
  const setReplyTo = (r: null) => r === null && clearReply();

  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  async function attach() {
    setMenu(false);
    const uri = await pickPhoto();
    // The photo waits above the box: tap send as it is, or type a caption first (optional).
    if (uri) setPendingPhoto(uri);
  }

  // Starting an edit puts the message's text in the box; cancelling (or sending) empties it again.
  const lastEdit = useRef<string | null>(null);
  useEffect(() => {
    if (editing && lastEdit.current !== editing.id) setDraft(editing.text);
    else if (!editing && lastEdit.current) setDraft('');
    lastEdit.current = editing?.id ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  async function send() {
    const text = draft.trim();
    if (editing) {
      if (!text || busy) return;
      const id = editing.id;
      const ok = text === editing.text ? true : await editMessage(id, text);
      if (ok) clearEditing();
      return;
    }
    if (pendingPhoto) {
      const uri = pendingPhoto;
      setPendingPhoto(null);
      setDraft('');
      const reply = replyTo ?? undefined;
      setReplyTo(null);
      await sendPhoto(uri, text || undefined, reply);
      return;
    }
    if (!text || busy) return;
    setDraft('');
    const reply = replyTo ?? undefined;
    setReplyTo(null);
    await sendMessage(text, reply);
  }

  return (
    <>
      {pendingPhoto && (
        <View style={styles.replyBar}>
          <Image source={{ uri: pendingPhoto }} style={styles.pendingThumb} />
          <Text style={[type.small, { flex: 1 }]}>{tr('Tap send, or add a caption first (optional).')}</Text>
          <Pressable onPress={() => setPendingPhoto(null)} accessibilityRole="button" accessibilityLabel={tr('Remove photo')} style={{ padding: 6 }}>
            <Text style={type.bodyStrong}>✕</Text>
          </Pressable>
        </View>
      )}
      {recording && (
        <View style={styles.actions}>
          <Recorder
            intro={tr('Tap the button and talk. Up to a minute.')}
            sendLabel={tr('Send voice note')}
            onCancel={() => setRecording(false)}
            onSend={async (uri, ms) => {
              setRecording(false);
              const reply = replyTo ?? undefined;
              setReplyTo(null);
              await sendAudio(uri, ms, reply);
            }}
          />
        </View>
      )}
      {menu && (
        <View style={styles.attachMenu}>
          <Pressable onPress={attach} style={styles.attachChoice} accessibilityRole="button">
            <Text style={type.bodyStrong}>{tr('📷 Photo')}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMenu(false);
              setAsking(true);
            }}
            style={styles.attachChoice}
            accessibilityRole="button"
          >
            <Text style={type.bodyStrong}>{tr('📊 Poll')}</Text>
          </Pressable>
        </View>
      )}
      <PollComposer visible={asking} onClose={() => setAsking(false)} />
      <View ref={spot('chat.composer')} collapsable={false} style={styles.composer}>
        <Pressable
          onPress={() => setMenu((m) => !m)}
          style={[styles.attach, menu && { backgroundColor: colors.sun }]}
          accessibilityRole="button"
          accessibilityLabel={tr('Send a photo or a poll')}
        >
          <Text style={styles.attachText}>{menu ? '✕' : '＋'}</Text>
        </Pressable>
        <TextInput
          ref={input}
          value={draft}
          onChangeText={(t) => {
            setDraft(t);
            if (t.trim()) sendTyping();
          }}
          maxLength={2000}
          placeholder={tr('Message {0}', group?.name ?? tr('the group'))}
          placeholderTextColor={colors.inkSoft}
          style={styles.input}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        {!draft.trim() && !pendingPhoto && voiceSupported ? (
          <Pressable
            onPress={() => setRecording((r) => !r)}
            style={[styles.send, recording && { backgroundColor: colors.pink }]}
            accessibilityRole="button"
            accessibilityLabel={tr('Record a voice note')}
          >
            <Text style={styles.micText}>🎙️</Text>
          </Pressable>
        ) : (
          <Pressable onPress={send} style={styles.send} accessibilityRole="button" accessibilityLabel="Send message">
            <SendIcon color={onBright} />
          </Pressable>
        )}
      </View>
    </>
  );
}

/** A chat bubble (text, photo or voice), as opposed to a plan, pledge or game card. */
const EDIT_WINDOW_MS = 15 * 60 * 1000; // matches public.edit_message

function isBubble(m: Message): m is Extract<Message, { type: 'text' | 'voice' | 'photo' | 'audio' }> {
  return m.type === 'text' || m.type === 'voice' || m.type === 'photo' || m.type === 'audio';
}

/** One line describing a message, for replies and the long-press menu. */
function previewText(m: Message): string {
  if (m.type === 'text') return m.text;
  if (m.type === 'photo') return m.caption ? `📷 ${m.caption}` : tr('📷 Photo');
  if (m.type === 'audio' || m.type === 'voice') return tr('🎙️ Voice note');
  return quoteText(m.type);
}

/** A game's grid picture or the weekly collage (their captions start with these): these get a Save button. */
function isGamePicture(caption?: string): boolean {
  return !!caption && /^(🎨|🧩|🔤|🖼️)/u.test(caption);
}

/** The web link of a chat photo, for saving or sharing it. */
function photoUri(m: Message): string | null {
  if (m.type !== 'photo' || !m.photo || typeof m.photo !== 'object' || !('uri' in m.photo)) return null;
  return (m.photo as { uri?: string }).uri ?? null;
}

/** A chat photo full screen, with Save / share. */
function PhotoViewer({ photo, who, onClose }: { photo: Extract<Message, { type: 'photo' }> | null; who: string; onClose: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const uri = photo ? photoUri(photo) : null;
  return (
    <Modal visible={!!photo} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.viewer}>
        <View style={styles.viewerHead}>
          <View style={{ flex: 1 }}>
            <Text style={[type.bodyStrong, { color: '#FFFFFF' }]}>{who}</Text>
            {photo && <Text style={[type.small, { color: '#D9D6EE' }]}>{photo.time}</Text>}
          </View>
          <SaveImageButton uri={uri} style={styles.viewerBtn} onNote={setNote} />
          <Pressable
            onPress={async () => {
              if (!uri) return;
              const ok = await shareImage(uri);
              if (!ok) setNote(tr('Couldn’t open sharing on this phone.'));
            }}
            style={styles.viewerBtn}
            accessibilityRole="button"
          >
            <Text style={type.bodyStrong}>{tr('Share')}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.viewerBtn} accessibilityRole="button" accessibilityLabel={tr('Close')}>
            <Text style={type.bodyStrong}>✕</Text>
          </Pressable>
        </View>
        {photo?.photo && <Image source={photo.photo} style={{ flex: 1 }} resizeMode="contain" />}
        {photo?.caption ? <Text style={styles.viewerCaption}>{photo.caption}</Text> : null}
        {note && <Text style={styles.viewerCaption}>{note}</Text>}
      </View>
    </Modal>
  );
}

/** The bit of the original shown above a reply: a line of their message, or a thumbnail of their photo. */
function Quote({ reply, mine, onPress }: { reply: ReplyRef; mine: boolean; onPress?: () => void }) {
  const { members, me } = useStore();
  const isMe = reply.memberId === me.id;
  const who = isMe ? tr('You') : (members.find((m) => m.id === reply.memberId) ?? UNKNOWN_MEMBER).name;
  const ink = mine ? colors.onAccent : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.quote, { borderLeftColor: mine ? colors.sun : colors.violet }]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={onPress ? tr('Shows the original message') : undefined}
    >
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
    </Pressable>
  );
}

/** A chat row you can swipe right to reply to (with a little ↩ that appears as you pull). */
function SwipeToReply({
  enabled,
  onReply,
  onLayout,
  style,
  children,
}: {
  enabled: boolean;
  onReply: () => void;
  onLayout: (y: number) => void;
  style?: any;
  children: React.ReactNode;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const fired = useRef(false);
  const reply = useRef(onReply);
  reply.current = onReply;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => enabled && g.dx > 12 && Math.abs(g.dy) < Math.abs(g.dx) * 0.5,
        onPanResponderGrant: () => {
          fired.current = false;
        },
        onPanResponderMove: (_e, g) => {
          const v = Math.max(0, Math.min(g.dx, 90));
          x.setValue(v);
          if (v >= 64 && !fired.current) {
            fired.current = true;
            tap();
          }
        },
        onPanResponderRelease: () => {
          if (fired.current) reply.current();
          Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
        },
        onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
        onPanResponderTerminationRequest: () => false,
      }),
    [enabled, x]
  );
  return (
    <View style={style} onLayout={(e) => onLayout(e.nativeEvent.layout.y)}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.swipeIcon,
          {
            opacity: x.interpolate({ inputRange: [0, 64], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: x.interpolate({ inputRange: [0, 64], outputRange: [0.5, 1], extrapolate: 'clamp' }) }],
          },
        ]}
      >
        <Text style={styles.swipeText}>↩</Text>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  savePill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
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
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: {
    flexGrow: 1,
    minWidth: '22%',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  seen: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.inkSoft, marginTop: 3 },
  chatPhoto: { width: 220, height: 220, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 170 },
  wave: { flex: 1, height: 4, borderRadius: 2, opacity: 0.6 },
  audioLen: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pendingThumb: { width: 44, height: 44, borderRadius: 10, borderWidth: 2, borderColor: colors.ink },
  attach: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 12,
    marginTop: 4,
    marginBottom: 2,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.tintGold,
  },
  pinMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pinIcon: { fontSize: 16 },
  pinWho: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  pinBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  pinBtnText: { fontSize: 14, color: colors.ink },
  searchFab: {
    position: 'absolute',
    top: 8,
    right: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  attachMenu: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  attachChoice: {
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  attachText: { fontFamily: fonts.bodyBold, fontSize: 20, color: colors.ink },
  micText: { fontSize: 20 },
  viewer: { flex: 1, backgroundColor: '#0E0B22', paddingTop: 44, paddingBottom: 24 },
  viewerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  viewerBtn: { backgroundColor: colors.card, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 12, paddingVertical: 6 },
  viewerCaption: { fontFamily: fonts.body, fontSize: 15, color: '#FFFFFF', paddingHorizontal: 16, paddingTop: 10 },
  unreadRow: { alignItems: 'center', backgroundColor: colors.violetSoft, borderRadius: 999, paddingVertical: 4, marginVertical: 2 },
  unreadText: { fontFamily: fonts.bodyBold, fontSize: 12, color: onBright },
  jump: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.mint,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 11, color: onBright },
  floatingNote: { position: 'absolute', bottom: 16, left: 0, right: 0, alignItems: 'center' },
  typingRow: { position: 'absolute', left: 16, bottom: 6 },
  typingText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.inkSoft,
    backgroundColor: colors.paper,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  swipeIcon: { position: 'absolute', left: 4, top: 0, bottom: 0, justifyContent: 'center' },
  swipeText: { fontFamily: fonts.bodyBold, fontSize: 20, color: colors.inkSoft },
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
