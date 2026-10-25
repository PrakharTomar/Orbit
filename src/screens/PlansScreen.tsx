// Plans: the weekly captain proposes, everyone votes, and the fuse burns the plan if it doesn't lock in time.
import React, { useEffect, useRef, useState } from 'react';
import { useKeyboardScroll } from '../lib/useKeyboardScroll';
import { useScrollTopOnVisit } from '../lib/tabVisit';
import { Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Button, Card, Chip, SectionTitle } from '../components/ui';
import { FlameIcon, PlusIcon } from '../components/Icons';
import { FreeTimeRadar } from '../components/FreeTimeRadar';
import { IdeasCard, MeetCard } from '../components/Meet';
import { PlanFollowThrough } from '../components/PlanFollowThrough';
import { dayIST, dayName, weekdayShort } from '../lib/dates';
import { timeWords } from '../lib/notifications';
import { useStore } from '../state/store';
import { BucketList } from '../components/BucketList';
import { NewPlan, Plan, planStatus, Rsvp, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, onBright, outline, sticker, textOn, type } from '../theme';
import { tr } from '../lib/i18n';
import { spot, useTourScroll } from '../tour/spots';

const FUSE = 48 * 60 * 60 * 1000;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The time, refreshed every `every` ms. Only the plan cards tick every second (for their countdown);
 * the rest of the page checks every 30 seconds, so the whole tab isn't redrawn each second. */
function useNow(every: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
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
const RSVP_LABEL: Record<Shown, string> = { in: tr('In'), maybe: tr('Maybe'), out: tr('Out'), waiting: tr('Waiting') };
const RSVP_COLOR: Record<Shown, string> = { in: colors.mint, maybe: colors.sun, out: colors.tintRed, waiting: colors.card };

export function PlansScreen() {
  const { plans, members, me, captainId, proposePlan, busy } = useStore();
  // null = form closed; otherwise the form is open, prefilled with these (empty for a blank form).
  const [proposing, setProposing] = useState<NewPlan | null>(null);
  const [openPast, setOpenPast] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  useScrollTopOnVisit(scroll);
  const offset = useRef(0);
  const keyboardRoom = useKeyboardScroll(scroll, offset); // room for the keyboard under a text box
  useTourScroll('plans', scroll, offset);
  const formY = useRef(0);
  const openForm = (prefill: Partial<NewPlan>) => {
    setProposing({
      title: prefill.title ?? proposing?.title ?? '',
      when: prefill.when ?? proposing?.when ?? '',
      where: prefill.where ?? proposing?.where ?? '',
      happensOn: prefill.happensOn !== undefined ? prefill.happensOn : (proposing?.happensOn ?? null),
      startsAt: prefill.startsAt !== undefined ? prefill.startsAt : (proposing?.startsAt ?? null),
    });
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, formY.current - 16), animated: true }), 80);
  };
  const now = useNow(30_000);
  const active = plans.filter((p) => {
    const s = planStatus(p, now);
    // A locked plan stays up top until the day after it happens (or a week, if it has no date).
    return s === 'open' || (s === 'locked' && (p.happensOn ? p.happensOn >= dayIST(-1) : now - p.createdAt < WEEK));
  });
  const past = plans.filter((p) => !active.includes(p));
  const captain = members.find((m) => m.id === captainId);
  const iAmCaptain = captainId === me.id;

  return (
    <ScrollView ref={scroll} onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Text style={type.hero}>{tr('Plans')}</Text>

      {captain && (
        <Card style={styles.captain} tint={iAmCaptain ? colors.tintGold : undefined}>
          <Avatar member={captain} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={type.heading}>{iAmCaptain ? tr('You’re captain this week') : tr('{0} is captain this week', captain.name)}</Text>
            <Text style={type.small}>
              {iAmCaptain ? tr('Your job: propose one plan for the group.') : tr('They propose this week’s plan. Anyone can add more.')}
            </Text>
          </View>
        </Card>
      )}

      <View ref={spot('plans.free')} collapsable={false} style={{ marginBottom: 20 }}>
        <FreeTimeRadar onPlan={(when, day, slot) => openForm({ when, happensOn: day, startsAt: slot === 'lunch' ? '13:00' : '19:00' })} />
      </View>

      <View style={{ marginBottom: 20 }}>
        <MeetCard onPlan={(station) => openForm({ where: `${station} metro` })} />
      </View>

      <View style={{ marginBottom: 20 }}>
        <IdeasCard onPlan={(idea) => openForm({ title: idea.title, where: `${idea.station} metro` })} />
      </View>

      {active.map((p) => (
        <ActivePlan key={p.id} plan={p} />
      ))}
      {active.length === 0 && proposing === null && (
        <Text style={[type.body, { color: colors.inkSoft, marginBottom: 4 }]}>
          {tr('No plan on the table. Plans that don’t happen burn after 48 hours, so start one.')}
        </Text>
      )}

      <View ref={spot('plans.propose')} collapsable={false} onLayout={(e) => (formY.current = e.nativeEvent.layout.y)}>
        {proposing !== null ? (
          <ProposeForm
            key={`${proposing.title}|${proposing.when}|${proposing.where}|${proposing.happensOn}|${proposing.startsAt}`}
            busy={busy}
            initial={proposing}
            onCancel={() => setProposing(null)}
            onSubmit={async (p) => {
              await proposePlan(p);
              setProposing(null);
            }}
          />
        ) : (
          <Button
            label={tr('Propose a plan')}
            variant="sun"
            icon={<PlusIcon />}
            onPress={() => openForm({ title: '', when: '', where: '' })}
            style={{ marginTop: 20 }}
          />
        )}
      </View>

      <View style={{ marginTop: 32 }}>
        <BucketList onPlan={(title) => openForm({ title })} />
      </View>

      {past.length > 0 && (
        <View style={{ marginTop: 32 }}>
          <SectionTitle title={tr('Earlier')} />
          <View style={{ gap: 10 }}>
            {past.map((p) => {
              const locked = planStatus(p, now) === 'locked';
              const ins = Object.values(p.rsvps).filter((v) => v === 'in').length;
              const extras = [p.photos?.length ? tr('{0} photos', p.photos.length) : '', p.split ? tr('bill split') : ''].filter(Boolean).join(' · ');
              return (
                <Card key={p.id}>
                  <Pressable
                    disabled={!locked}
                    onPress={() => setOpenPast(openPast === p.id ? null : p.id)}
                    style={styles.pastRow}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: openPast === p.id }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={type.bodyStrong}>{p.title}</Text>
                      <Text style={type.small}>
                        {p.when}
                        {extras ? ` · ${extras}` : ''}
                      </Text>
                    </View>
                    {locked ? (
                      <Chip label={tr('Locked in, {0} going', ins)} color={colors.mint} />
                    ) : (
                      <View style={styles.burned}>
                        <FlameIcon size={15} />
                        <Text style={styles.burnedText}>{tr('Burned')}</Text>
                      </View>
                    )}
                  </Pressable>
                  {locked && openPast === p.id && <PlanFollowThrough plan={p} past />}
                </Card>
              );
            })}
          </View>
        </View>
      )}
      <View style={{ height: keyboardRoom }} />
    </ScrollView>
  );
}

function ActivePlan({ plan }: { plan: Plan }) {
  const now = useNow(1000);
  const { members, me, rsvp, busy } = useStore();
  const left = plan.fuseEndsAt - now;
  const share = Math.max(0, Math.min(1, left / FUSE));
  const ins = Object.values(plan.rsvps).filter((v) => v === 'in').length;
  const mine = plan.rsvps[me.id];
  const locked = planStatus(plan, now) === 'locked';
  const captain = members.find((m) => m.id === plan.captainId) ?? UNKNOWN_MEMBER;

  return (
    <View style={[styles.plan, sticker(5)]}>
      <Text style={type.small}>{plan.captainId === me.id ? tr('Your plan') : tr('{0}’s plan', captain.name)}</Text>
      <Text style={type.title}>{plan.title}</Text>
      <Text style={[type.body, { marginTop: 2 }]}>{tr('{0}, meet at {1}', plan.when, plan.where)}</Text>

      {locked ? (
        <>
          <View style={styles.lockedBanner}>
            <Text style={styles.lockedText}>{tr('Locked in. {0} of you are going!', ins)}</Text>
          </View>
          <PlanFollowThrough plan={plan} />
        </>
      ) : (
        <View style={{ marginTop: 16 }}>
          <View style={styles.fuseRow}>
            <FlameIcon />
            <Text style={styles.fuseText}>{tr('Burns in {0}', formatLeft(left))}</Text>
          </View>
          <View style={styles.fuseTrack}>
            <View style={[styles.fuseFill, { width: `${share * 100}%` }]} />
          </View>
          <Text style={[type.small, { marginTop: 6 }]}>{tr('{0} of {1} in. It locks when {2} people say in.', ins, plan.needed, plan.needed)}</Text>
        </View>
      )}

      <View style={styles.people}>
        {members.map((m) => {
          const v: Shown = plan.rsvps[m.id] ?? 'waiting';
          return (
            <View key={m.id} style={styles.person}>
              <Avatar member={m} size={36} />
              <Chip
                label={RSVP_LABEL[v]}
                color={RSVP_COLOR[v]}
                textStyle={{ fontSize: 11 }}
                style={{ paddingVertical: 2, paddingHorizontal: 7, alignSelf: 'center' }}
              />
            </View>
          );
        })}
      </View>

      <Text style={[type.bodyStrong, { marginTop: 16, marginBottom: 8 }]}>{tr('Are you coming?')}</Text>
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
              <Text style={[styles.segText, on && { fontFamily: fonts.display, color: textOn(RSVP_COLOR[v]) }]}>{RSVP_LABEL[v]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const TIMES: [string, string][] = [
  ['13:00', '1 pm'],
  ['16:00', '4 pm'],
  ['18:00', '6 pm'],
  ['19:00', '7 pm'],
  ['20:30', '8:30 pm'],
];

function ProposeForm({
  onSubmit,
  onCancel,
  busy,
  initial,
}: {
  onSubmit: (p: NewPlan) => void;
  onCancel: () => void;
  busy: boolean;
  initial: NewPlan;
}) {
  const [title, setTitle] = useState(initial.title);
  const [when, setWhen] = useState(initial.when);
  const [where, setWhere] = useState(initial.where);
  const [day, setDay] = useState<string | null>(initial.happensOn ?? null);
  const [time, setTime] = useState<string | null>(initial.startsAt ?? null);
  const days = Array.from({ length: 7 }, (_, i) => dayIST(i));
  // Picking a day or time writes the "when" for you (you can still edit it).
  const pick = (d: string | null, t: string | null) => {
    setDay(d);
    setTime(t);
    if (d) setWhen(`${dayName(d)}${t ? `, ${timeWords(t)}` : ''}`);
  };
  const ready = title.trim() && when.trim() && where.trim();
  return (
    <Card style={{ marginTop: 20 }} tint={colors.tintCream}>
      <Text style={type.heading}>{tr('New plan')}</Text>
      <Text style={[type.small, { marginTop: 2 }]}>{tr('The group gets 48 hours to lock it in.')}</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        placeholder={tr('What? e.g. Chole bhature in Kamla Nagar')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <Text style={[type.small, { marginTop: 12 }]}>{tr('When? Pick a day so everyone gets a reminder on the day.')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 6 }}>
        {days.map((d) => (
          <Pressable
            key={d}
            onPress={() => pick(day === d ? null : d, time)}
            style={[styles.pick, day === d && styles.pickOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: day === d }}
          >
            <Text style={[styles.pickText, day === d && { color: onBright }]}>
              {dayName(d) === 'Today' || dayName(d) === 'Tomorrow' ? tr(dayName(d)) : weekdayShort(d)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 6 }}>
        {TIMES.map(([t, label]) => (
          <Pressable
            key={t}
            onPress={() => pick(day, time === t ? null : t)}
            style={[styles.pick, time === t && styles.pickOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: time === t }}
          >
            <Text style={[styles.pickText, time === t && { color: onBright }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <TextInput
        value={when}
        onChangeText={setWhen}
        maxLength={60}
        placeholder={tr('When? e.g. Sunday, 1 pm')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <TextInput
        value={where}
        onChangeText={setWhere}
        maxLength={60}
        placeholder={tr('Meet at which metro station?')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button
          label={busy ? tr('Sending…') : tr('Send to group')}
          small
          disabled={!ready || busy}
          onPress={() => onSubmit({ title: title.trim(), when: when.trim(), where: where.trim(), happensOn: day, startsAt: day ? time : null })}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  captain: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 20 },
  plan: {
    backgroundColor: colors.tintPink,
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
  lockedText: { fontFamily: fonts.display, fontSize: 18, color: onBright },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  person: { alignItems: 'center', gap: 4 },
  segment: {
    flexDirection: 'row',
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  segBtn: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  segDivider: { borderRightWidth: 2, borderRightColor: colors.ink },
  segText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  pick: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card },
  pickOn: { backgroundColor: colors.sun },
  pickText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  burned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.paper,
  },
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
