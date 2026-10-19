// Notifications are scheduled on each phone (no push server, so they stay free).
// Every member's phone schedules the same group reminders for the same time, so everyone hears at once.
// Each time the app opens, the next 7 days are rescheduled from the latest group data.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { dayIST, istMoment } from './dates';
import { gameOfTheDay, SAME_SHOT_OPENS } from './daily';

export type ReminderLike = { title: string; dueDate: string; repeat: 'once' | 'daily' | 'weekly'; time: string };

let prepared: Promise<boolean> | null = null;

export function prepareNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  if (!prepared) {
    prepared = (async () => {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: false,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Orbit',
          importance: Notifications.AndroidImportance.HIGH,
        });
      }
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      const asked = await Notifications.requestPermissionsAsync();
      return asked.granted;
    })();
  }
  return prepared;
}

type Planned = { at: Date; title: string; body: string };

export async function scheduleWeek(opts: {
  groupId: string;
  groupName: string;
  groupStart?: string;
  postedToday: boolean;
  reminders: ReminderLike[];
}) {
  if (!(await prepareNotifications())) return;
  const now = Date.now();
  const planned: Planned[] = [];

  for (let offset = 0; offset < 7; offset++) {
    const day = dayIST(offset);
    const game = gameOfTheDay(opts.groupId, day, opts.groupStart);
    planned.push({ at: istMoment(day, '08:00'), title: `Game of the day: ${game.name}`, body: `${opts.groupName} plays before midnight.` });
    if (game.id === 'same-shot') {
      planned.push({ at: istMoment(day, SAME_SHOT_OPENS), title: 'Same Shot is open', body: `${game.prompt}. Everyone shoots it now.` });
    }
    planned.push({ at: istMoment(day, '20:00'), title: 'Daily question is up', body: 'Answer it to see what everyone said.' });
    if (!(offset === 0 && opts.postedToday)) {
      planned.push({ at: istMoment(day, '21:30'), title: 'Your tile is still empty', body: 'Post today’s photo to keep your streak.' });
    }
    for (const r of opts.reminders) {
      if (day > r.dueDate) continue;
      const due = day === r.dueDate;
      const weeklyHit = (Date.parse(r.dueDate) - Date.parse(day)) % (7 * 86400000) === 0;
      if (r.repeat === 'daily' || (r.repeat === 'weekly' && weeklyHit) || due) {
        const left = Math.round((Date.parse(r.dueDate) - Date.parse(day)) / 86400000);
        planned.push({
          at: istMoment(day, r.time),
          title: r.title,
          body: due ? 'It’s today!' : `${left} day${left === 1 ? '' : 's'} to go.`,
        });
      }
    }
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const p of planned) {
    if (p.at.getTime() <= now + 30_000) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: p.title, body: p.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: 'default' },
    });
  }
}

