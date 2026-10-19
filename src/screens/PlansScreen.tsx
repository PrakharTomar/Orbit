// Plans: the weekly captain proposes, everyone votes, and the fuse burns the plan if it doesn't lock in time.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Button, Card, Chip, SectionTitle } from '../components/ui';
import { FlameIcon, PlusIcon } from '../components/Icons';
import { FreeTimeRadar } from '../components/FreeTimeRadar';
import { IdeasCard, MeetCard } from '../components/Meet';
import { useStore } from '../state/store';
import { Plan, planStatus, Rsvp, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, outline, sticker, type } from '../theme';

const FUSE = 48 * 60 * 60 * 1000;
const WEEK = 7 * 24 * 60 * 60 * 1000;

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function formatLeft(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m ${sec.toString().padStart(2, '0')}s`;
}

type Shown = Rsvp | 'waiting';
const RSVP_LABEL: Record<Shown, string> = { in: 'In', maybe: 'Maybe', out: 'Out', waiting: 'Waiting' };
const RSVP_COLOR: Record<Shown, string> = { in: colors.mint, maybe: colors.sun, out: '#FFB3B3', waiting: colors.card };

export function PlansScreen() {
  const { plans, members, me, captainId, proposePlan, busy } = useStore();
  // null = form closed; otherwise the form is open, prefilled with these (empty for a blank form).
  const [proposing, setProposing] = useState<{ title: string; when: string; where: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const formY = useRef(0);
  const openForm = (prefill: { title?: string; when?: string; where?: string }) => {
    setProposing({
      title: prefill.title ?? proposing?.title ?? '',
      when: prefill.when ?? proposing?.when ?? '',
      where: prefill.where ?? proposing?.where ?? '',
    });
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, formY.current - 16), animated: true }), 80);
  };
  const now = useNow();
  const active = plans.filter((p) => {
    const s = planStatus(p, now);
    return s === 'open' || (s === 'locked' && now - p.createdAt < WEEK);
  });
  const past = plans.filter((p) => !active.includes(p));
  const captain = members.find((m) => m.id === captainId);
  const iAmCaptain = captainId === me.id;

  return (
    <ScrollView ref={scroll} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Text style={type.hero}>Plans</Text>

      {captain && (
        <Card style={styles.captain} tint={iAmCaptain ? '#FFF3C4' : undefined}>
          <Avatar member={captain} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={type.heading}>{iAmCaptain ? 'You’re captain this week' : `${captain.name} is captain this week`}</Text>
            <Text style={type.small}>{iAmCaptain ? 'Your job: propose one plan for the group.' : 'They propose this week’s plan. Anyone can add more.'}</Text>
          </View>
        </Card>
      )}

      <View style={{ marginBottom: 20 }}>
        <FreeTimeRadar onPlan={(when) => openForm({ when })} />
      </View>

      <View style={{ marginBottom: 20 }}>
        <MeetCard onPlan={(station) => openForm({ where: `${station} metro` })} />
      </View>

      <View style={{ marginBottom: 20 }}>
        <IdeasCard onPlan={(idea) => openForm({ title: idea.title, where: `${idea.station} metro` })} />
      </View>

      {active.map((p) => (
        <ActivePlan key={p.id} plan={p} now={now} />
      ))}
      {active.length === 0 && proposing === null && (
        <Text style={[type.body, { color: colors.inkSoft, marginBottom: 4 }]}>No plan on the table. Plans that don’t happen burn after 48 hours, so start one.</Text>
      )}

      <View onLayout={(e) => (formY.current = e.nativeEvent.layout.y)}>
        {proposing !== null ? (
          <ProposeForm
            key={`${proposing.title}|${proposing.when}|${proposing.where}`}
            busy={busy}
            initialWhen={proposing.when}
            initialWhere={proposing.where}
            initialTitle={proposing.title}
            onCancel={() => setProposing(null)}
            onSubmit={async (p) => {
              await proposePlan(p);
              setProposing(null);
            }}
          />
        ) : (
          <Button label="Propose a plan" variant="sun" icon={<PlusIcon />} onPress={() => openForm({ title: '', when: '', where: '' })} style={{ marginTop: 20 }} />
        )}
      </View>

      {past.length > 0 && (
        <View style={{ marginTop: 32 }}>
          <SectionTitle title="Earlier" />
          <View style={{ gap: 10 }}>
            {past.map((p) => {
              const locked = planStatus(p, now) === 'locked';
              const ins = Object.values(p.rsvps).filter((v) => v === 'in').length;
              return (
                <Card key={p.id} style={styles.pastRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{p.title}</Text>
                    <Text style={type.small}>{p.when}</Text>
                  </View>
                  {locked ? (
                    <Chip label={`Locked in, ${ins} going`} color={colors.mint} />
                  ) : (
                    <View style={styles.burned}>
                      <FlameIcon size={15} />
                      <Text style={styles.burnedText}>Burned</Text>
                    </View>
                  )}
                </Card>
              );
            })}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function ActivePlan({ plan, now }: { plan: Plan; now: number }) {
  const { members, me, rsvp, busy } = useStore();
  const left = plan.fuseEndsAt - now;
  const share = Math.max(0, Math.min(1, left / FUSE));
  const ins = Object.values(plan.rsvps).filter((v) => v === 'in').length;
  const mine = plan.rsvps[me.id];
  const locked = planStatus(plan, now) === 'locked';
  const captain = members.find((m) => m.id === plan.captainId) ?? UNKNOWN_MEMBER;

  return (
    <View style={[styles.plan, sticker(5)]}>
      <Text style={type.small}>{plan.captainId === me.id ? 'Your plan' : `${captain.name}’s plan`}</Text>
      <Text style={type.title}>{plan.title}</Text>
      <Text style={[type.body, { marginTop: 2 }]}>
        {plan.when}, meet at {plan.where}
      </Text>

      {locked ? (
        <View style={styles.lockedBanner}>
          <Text style={styles.lockedText}>Locked in. {ins} of you are going!</Text>
        </View>
      ) : (
        <View style={{ marginTop: 16 }}>
          <View style={styles.fuseRow}>
            <FlameIcon />
            <Text style={styles.fuseText}>Burns in {formatLeft(left)}</Text>
          </View>
          <View style={styles.fuseTrack}>
            <View style={[styles.fuseFill, { width: `${share * 100}%` }]} />
          </View>
          <Text style={[type.small, { marginTop: 6 }]}>
            {ins} of {plan.needed} in. It locks when {plan.needed} people say in.
          </Text>
        </View>
      )}

      <View style={styles.people}>
        {members.map((m) => {
          const v: Shown = plan.rsvps[m.id] ?? 'waiting';
          return (
            <View key={m.id} style={styles.person}>
              <Avatar member={m} size={36} />
              <Chip label={RSVP_LABEL[v]} color={RSVP_COLOR[v]} textStyle={{ fontSize: 11 }} style={{ paddingVertical: 2, paddingHorizontal: 7, alignSelf: 'center' }} />
            </View>
          );
        })}
      </View>

      <Text style={[type.bodyStrong, { marginTop: 16, marginBottom: 8 }]}>Are you coming?</Text>
      <View style={styles.segment}>
        {(['in', 'maybe', 'out'] as Rsvp[]).map((v, i) => {
          const on = mine === v;
          return (
            <Pressable
              key={v}
              disabled={busy}
              onPress={() => rsvp(plan.id, v)}
              style={[styles.segBtn, i < 2 && styles.segDivider, on && { backgroundColor: RSVP_COLOR[v] }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.segText, on && { fontFamily: fonts.display }]}>{RSVP_LABEL[v]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ProposeForm({
  onSubmit,
  onCancel,
  busy,
  initialWhen = '',
  initialWhere = '',
  initialTitle = '',
}: {
  onSubmit: (p: { title: string; when: string; where: string }) => void;
  onCancel: () => void;
  busy: boolean;
  initialWhen?: string;
  initialWhere?: string;
  initialTitle?: string;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [when, setWhen] = useState(initialWhen);
  const [where, setWhere] = useState(initialWhere);
  const ready = title.trim() && when.trim() && where.trim();
  return (
    <Card style={{ marginTop: 20 }} tint="#FFF6D6">
      <Text style={type.heading}>New plan</Text>
      <Text style={[type.small, { marginTop: 2 }]}>The group gets 48 hours to lock it in.</Text>
      <TextInput value={title} onChangeText={setTitle} maxLength={80} placeholder="What? e.g. Chole bhature in Kamla Nagar" placeholderTextColor={colors.inkSoft} style={styles.input} />
      <TextInput value={when} onChangeText={setWhen} maxLength={60} placeholder="When? e.g. Sunday, 1 pm" placeholderTextColor={colors.inkSoft} style={styles.input} />
      <TextInput value={where} onChangeText={setWhere} maxLength={60} placeholder="Meet at which metro station?" placeholderTextColor={colors.inkSoft} style={styles.input} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button label={busy ? 'Sending…' : 'Send to group'} small disabled={!ready || busy} onPress={() => onSubmit({ title: title.trim(), when: when.trim(), where: where.trim() })} />
        <Button label="Cancel" small variant="secondary" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  captain: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 20 },
  plan: {
    backgroundColor: '#FFE0EE',
    borderRadius: 26,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 18,
    marginBottom: 14,
  },
  fuseRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  fuseText: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  fuseTrack: { height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card, overflow: 'hidden' },
  fuseFill: { height: '100%', backgroundColor: colors.orange },
  lockedBanner: { marginTop: 14, backgroundColor: colors.mint, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, padding: 12 },
  lockedText: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  person: { alignItems: 'center', gap: 4 },
  segment: { flexDirection: 'row', borderWidth: outline, borderColor: colors.ink, borderRadius: 999, overflow: 'hidden', backgroundColor: colors.card },
  segBtn: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  segDivider: { borderRightWidth: 2, borderRightColor: colors.ink },
  segText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  burned: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.paper },
  burnedText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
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
    marginTop: 10,
  },
});
