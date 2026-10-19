// Chat: the group conversation. Yesterday's collage and new plans appear as cards so everything stays in one place.
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Card, Chip } from '../components/ui';
import { Collage } from '../components/Collage';
import { VoiceBubble } from '../components/Voice';
import { byLabel } from '../components/Pledges';
import { SendIcon } from '../components/Icons';
import { useStore } from '../state/store';
import { Message, planStatus, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, outline, type } from '../theme';

export function ChatScreen({ onOpenPlans, onOpenPlay }: { onOpenPlans: () => void; onOpenPlay: () => void }) {
  const { messages, members, me, plans, sendMessage, yesterday, group, busy, voiceNotes, pledges } = useStore();
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    await sendMessage(text);
  }

  function render(msg: Message, prev?: Message) {
    if (msg.type === 'plan') {
      const plan = plans.find((p) => p.id === msg.planId);
      if (!plan) return null;
      const ins = Object.values(plan.rsvps).filter((v) => v === 'in').length;
      const status = planStatus(plan);
      return (
        <Card key={msg.id} tint="#FFE0EE" style={styles.systemCard}>
          <Text style={type.small}>{msg.memberId === me.id ? 'You' : byId(msg.memberId).name} proposed a plan</Text>
          <Text style={type.heading}>{plan.title}</Text>
          <Text style={type.body}>
            {plan.when}, near {plan.where}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
            <Chip
              label={status === 'locked' ? 'Locked in' : status === 'burned' ? 'Burned' : `${ins} of ${plan.needed} in`}
              color={status === 'locked' ? colors.mint : colors.card}
            />
            <Pressable onPress={onOpenPlans} accessibilityRole="button">
              <Text style={styles.link}>Open plan</Text>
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
        <Card key={msg.id} tint="#FFF6D6" style={styles.systemCard}>
          <Text style={type.small}>
            {msg.memberId === me.id ? 'You' : byId(msg.memberId).name} pledged, {byLabel(pledge.deadline)}
          </Text>
          <Text style={type.heading}>{pledge.body}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
            <Chip label={status} color={pledge.status === 'done' ? colors.mint : pledge.status === 'failed' ? '#FFB3B3' : colors.card} />
            <Pressable onPress={onOpenPlay} accessibilityRole="button">
              <Text style={styles.link}>{pledge.status === 'open' && msg.memberId !== me.id ? 'Place a bet' : 'Open'}</Text>
            </Pressable>
          </View>
        </Card>
      );
    }
    const mine = msg.memberId === me.id;
    const sender = byId(msg.memberId);
    const sameAsPrev = (prev?.type === 'text' || prev?.type === 'voice') && prev.memberId === msg.memberId;
    return (
      <View key={msg.id} style={[styles.row, mine && { justifyContent: 'flex-end' }, sameAsPrev && { marginTop: -6 }]}>
        {!mine && (sameAsPrev ? <View style={{ width: 32 }} /> : <Avatar member={sender} size={32} />)}
        <View style={[styles.bubble, mine ? styles.mine : styles.theirs, msg.type === 'text' && msg.pending && { opacity: 0.6 }]}>
          {!mine && !sameAsPrev && <Text style={styles.sender}>{sender.name}</Text>}
          {msg.type === 'voice' ? (
            <VoiceBubble note={voiceNotes.find((n) => n.id === msg.voiceId)} mine={mine} />
          ) : (
            <Text style={[type.body, mine && { color: '#FFFFFF' }]}>{msg.text}</Text>
          )}
          <Text style={[styles.time, mine && { color: '#E4DEFF' }]}>{msg.time}</Text>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        showsVerticalScrollIndicator={false}
      >
        {yesterday.length > 0 && (
          <Card style={styles.systemCard}>
            <Text style={type.heading}>Yesterday’s collage</Text>
            <View style={{ marginVertical: 8 }}>
              <Collage photos={yesterday} gap={5} radius={10} />
            </View>
            <Text style={type.small}>
              {yesterday.length} of {members.length} posted.
            </Text>
          </Card>
        )}
        {messages.length === 0 && <Text style={[type.small, { textAlign: 'center', marginTop: 24 }]}>No messages yet. Say hi to {group?.name ?? 'the group'}.</Text>}
        {messages.map((m, i) => render(m, messages[i - 1]))}
      </ScrollView>
      <View style={styles.composer}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          maxLength={2000}
          placeholder={`Message ${group?.name ?? 'the group'}`}
          placeholderTextColor={colors.inkSoft}
          style={styles.input}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        <Pressable onPress={send} style={styles.send} accessibilityRole="button" accessibilityLabel="Send message">
          <SendIcon />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 14 },
  systemCard: { gap: 4 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bubble: { maxWidth: '78%', borderRadius: 20, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 14, paddingVertical: 9 },
  mine: { backgroundColor: colors.violet, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.card, borderBottomLeftRadius: 6 },
  sender: { fontFamily: fonts.bodyBold, fontSize: 13, marginBottom: 2, color: colors.ink },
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
