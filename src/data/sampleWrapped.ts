// A made-up month for the demo group's Group Wrapped.
import { Member, Wrapped } from '../state/types';
import { seeded } from '../state/gameDerive';
import { todayIST } from '../lib/dates';

export function sampleWrapped(day: string, members: Member[]): Wrapped {
  const month = day.slice(0, 7);
  const current = todayIST().slice(0, 7) === month;
  const days = current ? Number(todayIST().slice(8)) : 30;
  const rand = seeded(`wrapped|${month}`);
  const people = members
    .map((m, i) => {
      const photos = Math.max(1, Math.round(days * (0.95 - i * 0.12) - rand() * 3));
      return {
        memberId: m.id,
        photos,
        bestRun: Math.max(1, Math.round(photos * (0.5 + rand() * 0.4))),
        points: photos * 10 + Math.round(rand() * 120),
        messages: Math.round(20 + rand() * 180),
        voiceNotes: Math.round(rand() * days * 0.6),
        games: Math.round(days * (0.4 + rand() * 0.5)),
        pledgesKept: Math.round(rand() * 3),
        answers: Math.round(days * (0.3 + rand() * 0.6)),
      };
    })
    .sort((a, b) => b.points - a.points);
  const sum = (k: keyof (typeof people)[number]) => people.reduce((s, p) => s + (p[k] as number), 0);
  return {
    month,
    days,
    members: members.length,
    photos: sum('photos'),
    fullHouseDays: Math.round(days * 0.2),
    bestDay: `${month}-${String(Math.min(days, 12)).padStart(2, '0')}`,
    messages: sum('messages'),
    voiceNotes: sum('voiceNotes'),
    voiceMs: sum('voiceNotes') * 38_000,
    plans: 5,
    plansLocked: 3,
    pledges: sum('pledgesKept') + 2,
    pledgesKept: sum('pledgesKept'),
    games: sum('games'),
    people,
  };
}
