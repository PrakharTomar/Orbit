// Throwbacks: which past days the Today screen looks back to. The longest ago that has photos wins.
// Months are counted on the calendar (19 Oct -> 19 Sep); a day that doesn't exist that month
// moves to the month's last day (31 Mar -> 28/29 Feb). On Sundays it also looks back one week.
import { weekdayIndex } from './dates';
import { tr } from './i18n';

export type ThrowbackDay = { day: string; label: string };

function monthsAgo(today: string, months: number): string {
  const [y, m, d] = today.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export function throwbackDays(today: string): ThrowbackDay[] {
  const days: ThrowbackDay[] = [
    { day: monthsAgo(today, 12), label: tr('1 year ago today') },
    { day: monthsAgo(today, 6), label: tr('6 months ago today') },
    { day: monthsAgo(today, 3), label: tr('3 months ago today') },
    { day: monthsAgo(today, 1), label: tr('1 month ago today') },
  ];
  if (weekdayIndex(today) === 0) {
    const t = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86400_000).toISOString().slice(0, 10);
    days.push({ day: t, label: tr('This day last week') });
  }
  return days;
}
