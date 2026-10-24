// Settings: everything about you and the app (the Us tab keeps the group things). Opened from the ⚙️
// button in the top bar; it covers the tabs, and the back button or ‹ brings you back.
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, ScrollViewInstance, Share, StyleSheet, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, Chip, SectionTitle } from '../components/ui';
import { MyStations } from '../components/Meet';
import { AppearanceCard } from '../components/Appearance';
import { ProfileCard } from '../components/ProfileCard';
import { WidgetCard } from '../components/WidgetCard';
import { FeedbackCard } from '../components/Feedback';
import { OwnerStatsEntry } from '../components/OwnerStats';
import { notificationStatus, sendTest, turnOnNotifications } from '../lib/notifications';
import { NotifyPrefs } from '../lib/notifyPrefs';
import { useKeyboardScroll } from '../lib/useKeyboardScroll';
import { inviteLink } from '../lib/invite';
import { useStore } from '../state/store';
import { BackIcon } from '../components/Icons';
import { colors, fonts, outline, type } from '../theme';
import { tr } from '../lib/i18n';

export function SettingsScreen({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const keyboardRoom = useKeyboardScroll(scroll, offset); // room for the keyboard under a text box
  const { me, group, members } = useStore();

  return (
    <View style={styles.screen}>
      <View style={styles.head}>
        <Pressable onPress={onClose} style={styles.back} accessibilityRole="button" accessibilityLabel={tr('Back')} hitSlop={8}>
          <BackIcon />
        </Pressable>
        <Text style={type.hero}>{tr('Settings')}</Text>
      </View>
      <ScrollView
        ref={scroll}
        onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <OwnerStatsEntry />
        <ProfileCard />
        <Pressable onPress={onTour} style={styles.tour} accessibilityRole="button">
          <Text style={styles.tourEmoji}>🎬</Text>
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>{tr('Watch the app tour')}</Text>
            <Text style={type.small}>{tr('A quick, fun walk through every tab')}</Text>
          </View>
          <Text style={styles.tourGo}>▶</Text>
        </Pressable>

        <View style={{ marginTop: 28 }}>
          <SectionTitle title={tr('Your metro stations')} />
          <MyStations key={`${me.homeStation}|${me.workStation}`} />
        </View>

        {group && <Invite name={group.name} code={group.inviteCode} count={members.length} />}

        <View style={{ marginTop: 28 }}>
          <WidgetCard />
        </View>

        <View style={{ marginTop: 28 }}>
          <SectionTitle title={tr('Appearance and language')} />
          <AppearanceCard />
        </View>

        <View style={{ marginTop: 28 }}>
          <SectionTitle title={tr('Notifications')} />
          <NotificationsCard />
        </View>

        <View style={{ marginTop: 28 }}>
          <SectionTitle title={tr('Feedback')} />
          <FeedbackCard />
        </View>

        <AccountActions />
        <View style={{ height: keyboardRoom }} />
      </ScrollView>
    </View>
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

/** Sign out, leave the group, delete your account. */
function AccountActions() {
  const { signOut, leaveGroup, deleteAccount, group, mode, busy } = useStore();
  const [confirm, setConfirm] = useState<null | 'leave' | 'delete'>(null);

  return (
    <View style={{ marginTop: 36 }}>
      <SectionTitle title={tr('Account')} />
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

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.paper },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: outline,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 },
  tour: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    backgroundColor: colors.tintGold,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  tourEmoji: { fontSize: 26 },
  tourGo: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  code: { fontFamily: fonts.display, fontSize: 36, letterSpacing: 8, color: colors.ink, textAlign: 'center' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  quietChip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.card },
  optionText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  settingRow: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: colors.card },
});
