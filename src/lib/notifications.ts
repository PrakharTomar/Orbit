// Notifications.
// - Reminders are scheduled on each phone (no server needed, so they stay free). Every member's phone
//   schedules the same group reminders for the same time, so everyone hears at once. Each time the app
//   opens, the next 7 days are rescheduled from the latest group data.
// - Chat messages arrive as pushes sent by the server (see registerPush).
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { dayIST, dayNumber, istMoment, weekdayIndex } from './dates';
import { DEFAULT_PREFS, inQuietHours, NotifyPrefs } from './notifyPrefs';
import { GameId, gameOfTheDay, questionOfTheDay, SAME_SHOT_OPENS, weeklyGame } from './daily';
import { tr } from './i18n';

export type ReminderLike = { title: string; dueDate: string; repeat: 'once' | 'daily' | 'weekly'; time: string };
export type TapData = { tab?: 'today' | 'chat' | 'plans' | 'play' | 'us'; groupId?: string; kind?: string; open?: string };

let prepared: Promise<boolean> | null = null;

export function prepareNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  if (!prepared) {
    prepared = (async () => {
      Notifications.setNotificationHandler({
        handleNotification: async (n) => {
          // A chat push while Orbit is open: the message already shows in the app, so stay quiet.
          const chat = (n.request.content.data as TapData | undefined)?.kind === 'chat';
          return { shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: !chat, shouldShowList: !chat };
        },
      });
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: tr('Reminders and games'),
          importance: Notifications.AndroidImportance.HIGH,
        });
        await Notifications.setNotificationChannelAsync('chat', { name: tr('Chat messages'), importance: Notifications.AndroidImportance.HIGH });
      }
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      if (!current.canAskAgain) return false;
      const asked = await Notifications.requestPermissionsAsync();
      return asked.granted;
    })();
  }
  return prepared;
}

/** 'on', 'off' (blocked in the phone's settings), or 'unsupported' (the web preview). */
export async function notificationStatus(): Promise<'on' | 'off' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'on' : 'off';
}

/** Asks again if allowed; otherwise opens Orbit's page in the phone's settings. */
export async function turnOnNotifications(): Promise<boolean> {
  prepared = null;
  if (await prepareNotifications()) return true;
  await Linking.openSettings();
  return false;
}

/** A notification in 3 seconds, to check they work on this phone. */
export async function sendTest(): Promise<boolean> {
  if (!(await prepareNotifications())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: tr('🪐 Orbit says hi'), body: tr('Notifications work. Your friends can’t escape you now.'), data: { tab: 'us' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: 'default' },
  });
  return true;
}

/** Calls back when someone taps a notification, including the one that opened the app. */
export function onNotificationTap(cb: (data: TapData) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  // The tap that opened Orbit from closed. Cleared once handled, so a later normal launch
  // doesn't jump to that group again.
  Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (!r) return;
      cb((r.notification.request.content.data ?? {}) as TapData);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    })
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) => cb((r.notification.request.content.data ?? {}) as TapData));
  return () => sub.remove();
}

/**
 * This phone's push address, for chat notifications. Needs the app build that includes Firebase;
 * on older builds it quietly returns null.
 */
export async function pushToken(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  try {
    if (!(await prepareNotifications())) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const t = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return t.data;
  } catch {
    return null;
  }
}

// A little variety: the same day always picks the same line, so the group hears the same thing.
const pick = <T>(list: T[], day: string, salt: number) => list[(dayNumber(day) + salt) % list.length];

const GAME_LINES = [
  tr('Five minutes, tops. Beat {group} to it.'),
  tr('Your thumbs need a warm-up. Play before midnight.'),
  tr('Today’s bragging rights are up for grabs.'),
  tr('Someone in {group} is already winning. Fix that.'),
];
const PHOTO_TITLES = [tr('📸 Lunch-break photo?'), tr('📸 Your tile is still empty'), tr('📸 Snap something. Anything.')];
const PHOTO_LINES = [
  tr('One photo and your tile stops looking lonely.'),
  tr('Everyone else’s photos are blurred until you post yours.'),
  tr('Your streak is watching you.'),
];
const LAST_CALL = [tr('⏰ Last call, {group}'), tr('⏰ Midnight is coming'), tr('⏰ 2½ hours to go')];

const dayAfter = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** "18:30" -> "6:30 pm" */
export function timeWords(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

type Planned = { at: Date; title: string; body: string; tab: TapData['tab']; kind: keyof NotifyPrefs };

export async function scheduleWeek(opts: {
  groupId: string;
  groupName: string;
  groupStart?: string;
  postedToday: boolean;
  playedToday: boolean;
  answeredToday: boolean;
  reminders: ReminderLike[];
  picks?: Record<string, GameId>; // games bought in the points shop, by day
  plans?: { title: string; where: string; happensOn: string; startsAt: string | null }[]; // locked plans you're in
  prefs?: NotifyPrefs;
}) {
  if (!(await prepareNotifications())) return;
  const now = Date.now();
  const planned: Planned[] = [];
  const g = (s: string) => s.replace('{group}', opts.groupName);

  for (let offset = 0; offset < 7; offset++) {
    const day = dayIST(offset);
    const isToday = offset === 0;
    const posted = isToday && opts.postedToday;
    const played = isToday && opts.playedToday;
    const answered = isToday && opts.answeredToday;
    const game = gameOfTheDay(opts.groupId, day, opts.groupStart, opts.picks?.[day]);

    planned.push({
      at: istMoment(day, '08:00'),
      title: tr('🎲 Today’s game: {0}', game.name),
      body: g(pick(GAME_LINES, day, 0)),
      tab: 'today',
      kind: 'game',
    });
    if (!posted)
      planned.push({ at: istMoment(day, '13:00'), title: pick(PHOTO_TITLES, day, 1), body: pick(PHOTO_LINES, day, 2), tab: 'today', kind: 'photo' });
    if (game.id === 'same-shot' && !played) {
      planned.push({
        at: istMoment(day, SAME_SHOT_OPENS),
        title: tr('📷 Same Shot: {0}', game.prompt),
        body: tr('Everyone shoots it now. Best shot wins the vote.'),
        tab: 'today',
        kind: 'game',
      });
    }
    if (!answered)
      planned.push({
        at: istMoment(day, '20:00'),
        title: tr('🤔 Tonight’s question is up'),
        body: questionOfTheDay(opts.groupId, day),
        tab: 'today',
        kind: 'question',
      });

    const left = [!posted && tr('your photo'), !played && tr('today’s game')].filter(Boolean) as string[];
    if (left.length) {
      // Any one of the day's three things keeps the streak, so only mention it if nothing is done yet.
      const atRisk = !posted && !played && !answered;
      planned.push({
        at: istMoment(day, '21:30'),
        title: g(pick(LAST_CALL, day, 3)),
        body: tr(
          atRisk ? '{0} {1} still waiting. Don’t break the streak.' : '{0} {1} still waiting.',
          left.join(' and '),
          left.length > 1 ? tr('are') : tr('is')
        ).replace(/^./, (c) => c.toUpperCase()),
        tab: 'today',
        kind: 'lastCall',
      });
    }

    const weekday = weekdayIndex(day);
    if (weekday === 1) {
      const wk = weeklyGame(day);
      planned.push({
        at: istMoment(day, '09:00'),
        title: tr('🗓️ This week: {0}', wk.name),
        body: wk.id === 'secret-mission' ? tr('Your secret target is waiting on the Play tab. Shh.') : tr('26 letters, 7 days. A to Z, go.'),
        tab: 'play',
        kind: 'weekly',
      });
    }
    if (weekday === 0 && weeklyGame(day).id === 'secret-mission') {
      planned.push({
        at: istMoment(day, '10:00'),
        title: tr('🕵️ Missions revealed!'),
        body: tr('See who had you, and their proof. Play tab.'),
        tab: 'play',
        kind: 'weekly',
      });
    }

    for (const p of opts.plans ?? []) {
      if (p.happensOn !== day) continue;
      const time = p.startsAt ? tr(' at {0}', timeWords(p.startsAt)) : '';
      planned.push({
        at: istMoment(day, '09:00'),
        title: tr('📍 Today: {0}', p.title),
        body: tr('{0}{1}. Tap “On my way” when you leave.', p.where, time),
        tab: 'plans',
        kind: 'plans',
      });
      if (p.startsAt) {
        const [h, m] = p.startsAt.split(':').map(Number);
        const before = h * 60 + m - 60;
        if (before > 9 * 60) {
          planned.push({
            at: istMoment(day, `${String(Math.floor(before / 60)).padStart(2, '0')}:${String(before % 60).padStart(2, '0')}`),
            title: tr('⏰ {0} in an hour', p.title),
            body: tr('Meet at {0}. Leaving soon?', p.where),
            tab: 'plans',
            kind: 'plans',
          });
        }
      }
    }

    for (const r of opts.reminders) {
      if (day > r.dueDate) continue;
      const due = day === r.dueDate;
      const weeklyHit = (Date.parse(r.dueDate) - Date.parse(day)) % (7 * 86400000) === 0;
      if (r.repeat === 'daily' || (r.repeat === 'weekly' && weeklyHit) || due) {
        const daysLeft = Math.round((Date.parse(r.dueDate) - Date.parse(day)) / 86400000);
        planned.push({
          at: istMoment(day, r.time),
          title: `🔔 ${r.title}`,
          body: due ? 'It’s today!' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} to go.`,
          tab: 'us',
          kind: 'reminders',
        });
      }
    }
  }

  const prefs = opts.prefs ?? DEFAULT_PREFS;
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const p of planned) {
    if (p.at.getTime() <= now + 30_000) continue;
    if (!prefs[p.kind]) continue;
    // Quiet hours: nudges are skipped; reminders and plans wait until quiet hours end.
    const hhmm = new Date(p.at.getTime() + 5.5 * 3600_000).toISOString().slice(11, 16);
    if (inQuietHours(hhmm, prefs)) {
      if (p.kind !== 'reminders' && p.kind !== 'plans') continue;
      const day = new Date(p.at.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
      const end = istMoment(hhmm >= prefs.quietTo! ? dayAfter(day) : day, prefs.quietTo!);
      p.at = end;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title: p.title, body: p.body, data: { tab: p.tab, groupId: opts.groupId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: 'default' },
    });
  }
}

/** You're looking at this group's chat: clear its chat notification from the phone's tray. */
export async function clearChatNotification(groupId: string) {
  if (Platform.OS === 'web') return;
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    for (const n of shown) {
      const d = n.request.content.data as TapData | undefined;
      // A notification Orbit showed itself has the tag as its id; one Android showed while Orbit was
      // closed gets an id like "expo-notifications://foreign_notifications?tag=chat-<group>&id=0".
      if (n.request.identifier.includes(`chat-${groupId}`) || (d?.kind === 'chat' && d.groupId === groupId)) {
        await Notifications.dismissNotificationAsync(n.request.identifier);
      }
    }
  } catch {
    // Clearing the tray is a nicety; never let it get in the way.
  }
}
