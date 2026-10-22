// Orbit's day runs on India time: it flips at midnight IST for everyone in the group.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in India as YYYY-MM-DD. */
export function todayIST(now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** A date in India, shifted by whole days, as YYYY-MM-DD. */
export function dayIST(offsetDays: number, now = Date.now()): string {
  return todayIST(now + offsetDays * DAY_MS);
}

/** Days since 1 Jan 1970 for a YYYY-MM-DD date. Used to rotate daily content. */
export function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/** Week number, with weeks starting on Monday. Used to rotate the captain. */
export function weekNumber(day: string): number {
  // 1 Jan 1970 was a Thursday; shifting by 3 days makes weeks start on Monday.
  return Math.floor((dayNumber(day) + 3) / 7);
}

/** The exact moment a given IST date and HH:MM time happens. */
export function istMoment(day: string, hhmm: string): Date {
  return new Date(Date.parse(`${day}T${hhmm.slice(0, 5)}:00Z`) - IST_OFFSET_MS);
}

/** Whole days from today (IST) until a YYYY-MM-DD date. */
export function daysUntil(day: string, now = Date.now()): number {
  return dayNumber(day) - dayNumber(todayIST(now));
}

/** "9:12 am" in India time. */
export function timeLabel(iso: string): string {
  const d = new Date(Date.parse(iso) + IST_OFFSET_MS);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes().toString().padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD date. */
export function weekdayIndex(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** "Sat" for a YYYY-MM-DD date. */
export function weekdayShort(day: string): string {
  return WEEKDAYS[weekdayIndex(day)];
}

/** "Today", "Tomorrow" or "Saturday", relative to today in India. */
export function dayName(day: string, now = Date.now()): string {
  const d = daysUntil(day, now);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  return WEEKDAYS_LONG[weekdayIndex(day)];
}

/** "12 Nov" for a YYYY-MM-DD date. */
export function shortDate(day: string): string {
  return `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}

/** Reads dates typed like "15 Nov" and returns the next such date as YYYY-MM-DD, or null. */
export function parseShortDate(text: string, now = Date.now()): string | null {
  const m = text.trim().match(/^(\d{1,2})\s*([a-zA-Z]{3})/);
  if (!m) return null;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  const day = Number(m[1]);
  if (month < 0 || day < 1 || day > 31) return null;
  const today = todayIST(now);
  let year = Number(today.slice(0, 4));
  const pad = (n: number) => n.toString().padStart(2, '0');
  let candidate = `${year}-${pad(month + 1)}-${pad(day)}`;
  if (Number.isNaN(Date.parse(candidate)) || new Date(candidate).getUTCDate() !== day) return null;
  if (candidate < today) {
    year += 1;
    candidate = `${year}-${pad(month + 1)}-${pad(day)}`;
  }
  return candidate;
}

/** The Monday of the week a YYYY-MM-DD date is in. */
export function mondayOf(day: string): string {
  if (!day) return day;
  const back = (weekdayIndex(day) + 6) % 7;
  return new Date(Date.parse(`${day}T00:00:00Z`) - back * DAY_MS).toISOString().slice(0, 10);
}
