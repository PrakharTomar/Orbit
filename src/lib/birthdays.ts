// Birthday maths, all in India time. A 29 February birthday counts as 28 February in other years
// (the server's morning message does the same).
import { Birthday } from '../state/types';
import { tr } from './i18n';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (month: number, year = 2000) => [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

function onYear(b: Birthday, year: number): number {
  const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
  return Date.UTC(year, b.month - 1, day);
}

/** Days from today (YYYY-MM-DD) until the next birthday: 0 means today. */
export function daysUntilBirthday(b: Birthday, today: string): number {
  const [y, m, d] = today.split('-').map(Number);
  const now = Date.UTC(y, m - 1, d);
  const thisYear = onYear(b, y);
  const next = thisYear >= now ? thisYear : onYear(b, y + 1);
  return Math.round((next - now) / 86400_000);
}

export const birthdayLabel = (b: Birthday) => `${b.day} ${MONTHS[b.month - 1]}`;

export function countdownLabel(days: number): string {
  if (days === 0) return tr('Today! 🎂');
  if (days === 1) return tr('Tomorrow');
  if (days < 7) return tr('In {0} days', days);
  const weeks = Math.round(days / 7);
  if (days < 60) return weeks === 1 ? tr('In 1 week') : tr('In {0} weeks', weeks);
  return tr('In {0} months', Math.round(days / 30));
}

/** The birthday this many days from today, for sample data. */
export function birthdayIn(days: number, today: string): Birthday {
  const t = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400_000);
  return { month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}
