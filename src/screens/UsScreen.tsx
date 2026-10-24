// Us: this week's leaderboard, inviting friends, group reminders, and account settings.
import React, { useEffect, useRef, useState } from 'react';
import { useKeyboardScroll } from '../lib/useKeyboardScroll';
import { useScrollTopOnVisit } from '../lib/tabVisit';
import { AppState, Pressable, ScrollView, ScrollViewInstance, Share, Switch, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Avatar, Button, Card, Chip, SectionTitle } from '../components/ui';
import { MyStations } from '../components/Meet';
import { ShopSection } from '../components/Shop';
import { GroupSection } from '../components/Safety';
import { WrappedSection } from '../components/Wrapped';
import { notificationStatus, sendTest, turnOnNotifications } from '../lib/notifications';
import { NotifyPrefs } from '../lib/notifyPrefs';
import { BellIcon, FlameIcon, PlusIcon } from '../components/Icons';
import { daysUntil, parseShortDate, shortDate } from '../lib/dates';
import { useStore } from '../state/store';
import { inviteLink } from '../lib/invite';
import { HomeScreenTip } from '../components/InviteBits';
import { AppearanceCard } from '../components/Appearance';
import { ProfileCard } from '../components/ProfileCard';
import { WidgetCard } from '../components/WidgetCard';
import { BirthdaysSection } from '../components/Birthdays';
import { FeedbackCard } from '../components/Feedback';
import { OwnerStatsEntry } from '../components/OwnerStats';
import { Reminder, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { tr } from '../lib/i18n';

const REPEAT_LABEL: Record<Reminder['repeat'], string> = { once: tr('On the day'), daily: tr('Every day'), weekly: tr('Every week') };

function clock(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${m.toString().padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export function UsScreen() {
  const scroll = useRef<ScrollViewInstance>(null);
  useScrollTopOnVisit(scroll);
  const offset = useRef(0);
  const keyboardRoom = useKeyboardScroll(scroll, offset); // room for the keyboard under a text box
  const { members, me, reminders, group, removeReminder, isAdmin, busy } = useStore();
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const ranked = [...members].sort((a, b) => b.points - a.points || b.streak - a.streak);
  const byId = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const topStreak = [...members].sort((a, b) => b.streak - a.streak)[0];

  return (
    <ScrollView
      ref={scroll}
      onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={32}
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={type.hero}>{tr('Us')}</Text>
      <OwnerStatsEntry />
      <View style={{ marginTop: 10 }}>
        <HomeScreenTip />
      </View>
      <ProfileCard />
      <View style={{ marginTop: 12 }}>
        <WidgetCard />
      </View>

      <View style={{ marginTop: 16 }}>
        <SectionTitle title={tr('This week')} action={<Chip label={tr('Resets Monday')} color={colors.card} />} />
        <View style={[styles.board, sticker(5)]}>
          {ranked.map((m, i) => (
            <View key={m.id} style={[styles.rankRow, i === 0 && styles.first, i === ranked.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.rank}>{i + 1}</Text>
              <Avatar member={m} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>
                  {m.id === me.id ? tr('You') : m.name}
                  {m.title ? <Text style={styles.title}> · {m.title}</Text> : null}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <FlameIcon size={13} />
                  <Text style={type.small}>{m.streak ? tr('{0}-day streak', m.streak) : tr('No streak yet')}</Text>
                </View>
              </View>
              <Text style={styles.points}>{m.points}</Text>
            </View>
          ))}
        </View>
        {topStreak && topStreak.streak > 1 && (
          <Text style={[type.small, { marginTop: 8 }]}>
            {tr('{0} the longest streak: {1} days.', topStreak.id === me.id ? tr('You have') : tr('{0} has', topStreak.name), topStreak.streak)}
          </Text>
        )}
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Points shop')} />
        <ShopSection />
      </View>

      {group && <Invite name={group.name} code={group.inviteCode} count={members.length} />}

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Birthdays')} />
        <BirthdaysSection />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Group Wrapped')} />
        <WrappedSection />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Group reminders')} />
        <Text style={[type.body, { marginBottom: 12 }]}>
          {tr('Set one and everyone in {0} gets the same notification at the same time.', group?.name ?? tr('the group'))}
        </Text>
        <View style={{ gap: 10 }}>
          {reminders.map((r) => {
            const d = daysUntil(r.dueDate);
            return (
              <Card key={r.id} style={styles.reminder}>
                <View style={styles.days}>
                  <Text style={styles.daysNum}>{d}</Text>
                  <Text style={styles.daysLabel}>{d === 1 ? tr('day') : tr('days')}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{r.title}</Text>
                  <Text style={type.small}>{tr('{0}, set by {1}', shortDate(r.dueDate), r.setBy === me.id ? tr('you') : byId(r.setBy).name)}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                    <BellIcon size={14} color={colors.inkSoft} />
                    <Text style={type.small}>{tr('{0} at {1}', REPEAT_LABEL[r.repeat], clock(r.time))}</Text>
                  </View>
                  {cancelling === r.id && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <Button
                        label={tr('Yes, cancel it')}
                        small
                        disabled={busy}
                        onPress={async () => {
                          await removeReminder(r.id);
                          setCancelling(null);
                        }}
                      />
                      <Button label={tr('Keep it')} small variant="secondary" onPress={() => setCancelling(null)} />
                    </View>
                  )}
                </View>
                {(r.setBy === me.id || isAdmin) && cancelling !== r.id && (
                  <Pressable
                    onPress={() => setCancelling(r.id)}
                    style={styles.cancelReminder}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Cancel reminder: {0}', r.title)}
                    hitSlop={8}
                  >
                    <Text style={styles.cancelReminderText}>✕</Text>
                  </Pressable>
                )}
              </Card>
            );
          })}
          {reminders.length === 0 && <Text style={type.small}>{tr('No reminders yet. Add an exam, a birthday or a rent date.')}</Text>}
        </View>
        {adding ? (
          <AddReminder onDone={() => setAdding(false)} />
        ) : (
          <Button label={tr('Add a reminder')} variant="sun" icon={<PlusIcon />} onPress={() => setAdding(true)} style={{ marginTop: 16 }} />
        )}
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Your metro stations')} />
        <MyStations key={`${me.homeStation}|${me.workStation}`} />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Group and safety')} />
        <GroupSection key={group?.name} />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Appearance and language')} />
        <AppearanceCard />
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionTitle title={tr('Notifications')} />
        <NotificationsCard />
      </View>

      <Settings />

      <View style={{ marginTop: 36 }}>
        <SectionTitle title={tr('Feedback')} />
        <FeedbackCard />
      </View>
      <View style={{ height: keyboardRoom }} />
    </ScrollView>
  );
}

function Invite({ name, code, count }: { name: string; code: string; count: number }) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(code);
  const message = tr(
    'Join our group "{0}" on Orbit! Tap to join: {1}\n\nAlready have the app? Choose "Join a group" and enter {2}',
    name,
    link,
    code
  );
  return (
    <View style={{ marginTop: 28 }}>
      <SectionTitle title={tr('Invite friends')} action={<Chip label={`${count}/15`} color={colors.card} />} />
      <Card tint={colors.violetSoft} style={{ gap: 12 }}>
        <Text style={type.body}>{tr('Send the link. It opens the Orbit app on Android, or Orbit on the web on iPhones.')}</Text>
        <Text style={styles.code} selectable accessibilityLabel={`Invite code ${code.split('').join(' ')}`}>
          {code}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={tr('Share invite')} small onPress={() => Share.share({ message })} disabled={count >= 15} />
          <Button
            label={copied ? tr('Copied') : tr('Copy link')}
            small
            variant="secondary"
            onPress={async () => {
              await Clipboard.setStringAsync(link);
              setCopied(true);
            }}
          />
        </View>
        {count >= 15 && <Text style={type.small}>{tr('This group is full. Groups hold up to 15 people.')}</Text>}
      </Card>
    </View>
  );
}

function AddReminder({ onDone }: { onDone: () => void }) {
  const { addReminder, busy } = useStore();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [repeat, setRepeat] = useState<Reminder['repeat']>('daily');
  const [time, setTime] = useState('21:00');
  const parsed = parseShortDate(date);
  const ready = title.trim() && parsed;

  return (
    <Card style={{ marginTop: 16 }} tint={colors.tintCream}>
      <Text style={type.heading}>{tr('New group reminder')}</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={tr('What? e.g. Marketing exam')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      <TextInput
        value={date}
        onChangeText={setDate}
        maxLength={12}
        placeholder={tr('Date, e.g. 15 Nov')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
      />
      {date.length > 2 && !parsed && <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>{tr('Write the date like 15 Nov.')}</Text>}

      <Text style={[type.bodyStrong, { marginTop: 14, marginBottom: 6 }]}>{tr('Remind everyone')}</Text>
      <Options
        value={repeat}
        onChange={setRepeat}
        options={[
          ['once', tr('On the day')],
          ['daily', tr('Daily')],
          ['weekly', tr('Weekly')],
        ]}
      />
      <Text style={[type.bodyStrong, { marginTop: 12, marginBottom: 6 }]}>{tr('At')}</Text>
      <TimePicker value={time} onChange={setTime} />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Button
          label={busy ? tr('Adding…') : tr('Add reminder')}
          small
          disabled={!ready || busy}
          onPress={async () => {
            if (!parsed) return;
            await addReminder({ title: title.trim(), dueDate: parsed, repeat, time });
            onDone();
          }}
        />
        <Button label={tr('Cancel')} small variant="secondary" onPress={onDone} />
      </View>
    </Card>
  );
}

/** Notification settings: whether they're on, what you get, quiet hours, and a test button. */
function NotificationsCard() {
  const { notifyPrefs, setNotifyPrefs } = useStore();
  const [state, setState] = useState<'on' | 'off' | 'unsupported' | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    notificationStatus().then(setState);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && notificationStatus().then(setState));
    return () => sub.remove();
  }, []);
  if (state === null) return null;
  const set = (patch: Partial<NotifyPrefs>) => setNotifyPrefs({ ...notifyPrefs, ...patch });
  const quiet = notifyPrefs.quietFrom && notifyPrefs.quietTo ? `${notifyPrefs.quietFrom}-${notifyPrefs.quietTo}` : 'off';

  return (
    <Card style={{ gap: 12 }} tint={state === 'off' ? colors.tintRed : undefined}>
      {state === 'unsupported' ? (
        <Text style={type.small}>{tr('Notifications arrive in the Orbit app on your phone. Your choices here are saved for it.')}</Text>
      ) : (
        <>
          <Text style={type.bodyStrong}>{state === 'on' ? tr('Notifications are on') : tr('Notifications are off for Orbit')}</Text>
          {state === 'on' ? (
            <View style={{ gap: 6 }}>
              <Button
                label={sent ? tr('Sent! Check your notifications') : tr('Send me a test')}
                small
                variant="secondary"
                onPress={async () => setSent(await sendTest())}
                style={{ alignSelf: 'flex-start' }}
              />
              {sent && (
                <Text style={type.small}>{tr('Nothing showed up? Check that battery saver isn’t blocking Orbit in your phone’s settings.')}</Text>
              )}
            </View>
          ) : (
            <Button
              label={tr('Turn on notifications')}
              small
              onPress={async () => (await turnOnNotifications()) && setState('on')}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
        </>
      )}

      <View style={{ gap: 2 }}>
        {NOTIFY_ROWS.map(([key, label, hint]) => (
          <View key={key} style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{label}</Text>
              <Text style={type.small}>{hint}</Text>
            </View>
            <Switch
              value={notifyPrefs[key] as boolean}
              onValueChange={(v) => set({ [key]: v } as Partial<NotifyPrefs>)}
              trackColor={{ true: colors.violet, false: colors.line }}
              thumbColor={colors.onAccent}
              accessibilityLabel={label}
            />
          </View>
        ))}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={type.bodyStrong}>{tr('Quiet hours')}</Text>
        <Text style={type.small}>{tr('No buzzing in this window. Friends’ reminders and plans wait until it ends.')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(
            [
              ['off', 'Off'],
              ['22:00-07:00', '10 pm–7 am'],
              ['23:00-08:00', '11 pm–8 am'],
              ['00:00-09:00', '12 am–9 am'],
            ] as const
          ).map(([v, label]) => {
            const on = quiet === v;
            return (
              <Pressable
                key={v}
                onPress={() => {
                  const [from, to] = v === 'off' ? [null, null] : v.split('-');
                  set({ quietFrom: from, quietTo: to });
                }}
                style={[styles.quietChip, on && { backgroundColor: colors.violet }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.optionText, on && { color: colors.onAccent }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Card>
  );
}

const NOTIFY_ROWS: [keyof NotifyPrefs, string, string][] = [
  ['chat', tr('Chat messages'), tr('When a friend posts in the group')],
  ['reactions', 'Reactions', tr('When someone reacts to you')],
  ['plans', 'Plans', tr('On the day, check-ins and bill splits')],
  ['game', tr('Game of the day'), tr('8 am, plus Same Shot at 5 pm')],
  ['photo', tr('Photo nudge'), tr('1 pm, only if you haven’t posted')],
  ['question', 'Tonight’s question', '8 pm'],
  ['lastCall', tr('Last call'), tr('9:30 pm, if something’s left')],
  ['weekly', tr('Weekly game and Sunday episode'), tr('Monday morning and Sunday evening')],
  ['reminders', tr('Group reminders'), tr('Exams, birthdays and the rest')],
];

function Settings() {
  const { signOut, leaveGroup, deleteAccount, group, mode, busy } = useStore();
  const [confirm, setConfirm] = useState<null | 'leave' | 'delete'>(null);

  return (
    <View style={{ marginTop: 36 }}>
      <SectionTitle title={tr('Settings')} />
      {confirm ? (
        <Card tint={colors.tintRed} style={{ gap: 12 }}>
          <Text style={type.heading}>{confirm === 'leave' ? tr('Leave {0}?', group?.name ?? tr('this group')) : tr('Delete your account?')}</Text>
          <Text style={type.body}>
            {confirm === 'leave'
              ? tr('You stop seeing this group. You can rejoin later with its invite code.')
              : tr('This removes your profile, photos, messages and points from every group. It cannot be undone.')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label={confirm === 'leave' ? tr('Leave group') : tr('Delete account')}
              small
              disabled={busy}
              onPress={async () => {
                if (confirm === 'leave') await leaveGroup();
                else await deleteAccount();
                setConfirm(null);
              }}
            />
            <Button label={tr('Keep it')} small variant="secondary" onPress={() => setConfirm(null)} />
          </View>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          <Row label={tr('Sign out')} onPress={signOut} />
          <Row label={tr('Leave {0}', group?.name ?? tr('group'))} onPress={() => setConfirm('leave')} />
          <Row label={tr('Delete my account')} onPress={() => setConfirm('delete')} danger />
          {mode === 'sample' && <Text style={type.small}>{tr('Preview: these actions only reset the sample group.')}</Text>}
        </View>
      )}
    </View>
  );
}

function Row({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={styles.settingRow} accessibilityRole="button">
      <Text style={[type.bodyStrong, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

/** Pick any time: hour 1–12, minute 0–59 (quick 5-minute steps plus ±1), and am/pm. Value is "HH:MM" (24-hour). */
function TimePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [h24, m] = value.split(':').map(Number);
  const pm = h24 >= 12;
  const h12 = h24 % 12 || 12;
  const set = (hour12: number, minute: number, isPm: boolean) => {
    const h = (hour12 % 12) + (isPm ? 12 : 0);
    onChange(`${String(h).padStart(2, '0')}:${String((minute + 60) % 60).padStart(2, '0')}`);
  };
  const chip = (on: boolean) => [styles.timeChip, on && { backgroundColor: colors.violet, borderColor: colors.violet }];
  const chipText = (on: boolean) => [styles.timeChipText, on && { color: colors.onAccent }];
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.timeShow}>
        <Text style={styles.timeBig}>
          {h12}:{String(m).padStart(2, '0')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[false, true].map((isPm) => (
            <Pressable
              key={String(isPm)}
              onPress={() => set(h12, m, isPm)}
              style={chip(pm === isPm)}
              accessibilityRole="button"
              accessibilityState={{ selected: pm === isPm }}
            >
              <Text style={chipText(pm === isPm)}>{isPm ? 'PM' : 'AM'}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Text style={type.small}>{tr('Hour')}</Text>
      <View style={styles.timeGrid}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
          <Pressable key={h} onPress={() => set(h, m, pm)} style={chip(h === h12)} accessibilityRole="button" accessibilityLabel={`${h} o'clock`}>
            <Text style={chipText(h === h12)}>{h}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={type.small}>{tr('Minute')}</Text>
      <View style={styles.timeGrid}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map((mm) => (
          <Pressable key={mm} onPress={() => set(h12, mm, pm)} style={chip(mm === m)} accessibilityRole="button" accessibilityLabel={`${mm} minutes`}>
            <Text style={chipText(mm === m)}>:{String(mm).padStart(2, '0')}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Pressable onPress={() => set(h12, m - 1, pm)} style={chip(false)} accessibilityRole="button" accessibilityLabel={tr('One minute earlier')}>
          <Text style={chipText(false)}>−1 min</Text>
        </Pressable>
        <Pressable onPress={() => set(h12, m + 1, pm)} style={chip(false)} accessibilityRole="button" accessibilityLabel={tr('One minute later')}>
          <Text style={chipText(false)}>+1 min</Text>
        </Pressable>
        <Text style={type.small}>{tr('for any minute')}</Text>
      </View>
    </View>
  );
}

function Options<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            style={[styles.option, on && { backgroundColor: colors.violet }]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.optionText, on && { color: colors.onAccent }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 },
  timeShow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timeBig: { fontFamily: fonts.display, fontSize: 34, color: colors.ink },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  timeChip: {
    minWidth: 44,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: colors.card,
  },
  timeChipText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  board: { backgroundColor: colors.card, borderRadius: 24, borderWidth: outline, borderColor: colors.ink, overflow: 'hidden' },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 2,
    borderBottomColor: colors.line,
  },
  first: { backgroundColor: colors.tintGold },
  rank: { fontFamily: fonts.display, fontSize: 20, color: colors.ink, width: 22 },
  points: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  title: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.violet },
  quietChip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.card },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  code: { fontFamily: fonts.display, fontSize: 36, letterSpacing: 8, color: colors.ink, textAlign: 'center' },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  cancelReminder: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    alignSelf: 'flex-start',
  },
  cancelReminderText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  days: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: colors.sun,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysNum: { fontFamily: fonts.display, fontSize: 22, lineHeight: 24, color: onBright },
  daysLabel: { fontFamily: fonts.bodyBold, fontSize: 11, color: onBright },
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
  option: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 8,
    backgroundColor: colors.card,
  },
  optionText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  settingRow: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: colors.card },
});
