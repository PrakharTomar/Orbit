// What today brings: the game of the day and the daily question.
// Everything is picked from the date and the group, so every member's phone shows the same thing
// without needing a server job.
import { colors } from '../theme';
import { dayIST, dayNumber, weekNumber, weekdayIndex } from './dates';

export type GameId = 'color-hunt' | 'photo-bingo' | 'most-likely' | 'caption-it' | 'same-shot' | 'whose-photo' | 'know-me' | 'two-truths' | 'hum-it';

export type WeeklyGameId = 'secret-mission' | 'alphabet-hunt';

export type TodayGame =
  | { id: 'color-hunt'; name: string; colorName: string; colorHex: string }
  | { id: 'photo-bingo'; name: string; prompts: string[] }
  | { id: 'most-likely'; name: string; prompt: string }
  | { id: 'caption-it'; name: string }
  | { id: 'same-shot'; name: string; prompt: string; opensAt: string }
  | { id: 'whose-photo'; name: string }
  | { id: 'know-me'; name: string }
  | { id: 'two-truths'; name: string }
  | { id: 'hum-it'; name: string };

export type WeeklyGame = { id: WeeklyGameId; name: string; weekStart: string; weekEnd: string };

// V1 rotation, used up to and including 19 Oct 2026 so nobody's game changes mid-day when V2 arrives.
const V1_GAMES: GameId[] = ['color-hunt', 'photo-bingo', 'most-likely', 'caption-it'];
const V2_START = '2026-10-20';
// V2 rotation: 9 games, so no game repeats within 9 days. Games built on a group's history join once
// the group is two weeks old (until then the rotation is the other 7).
const V2_GAMES: GameId[] = ['color-hunt', 'most-likely', 'same-shot', 'two-truths', 'photo-bingo', 'caption-it', 'hum-it', 'whose-photo', 'know-me'];
const HISTORY_GAMES: GameId[] = ['whose-photo', 'know-me'];

export const SAME_SHOT_OPENS = '17:00';
const SAME_SHOT_PROMPTS = [
  'Your view right now',
  'What’s in your hand',
  'Your shoes',
  'The sky above you',
  'The nearest snack',
  'Your workspace',
  'Something blue near you',
  'Your water bottle or cup',
  'The last thing you bought',
  'Your favourite thing in this room',
  'Whatever is on your left',
  'Your evening chai or coffee',
];

const HUNT_COLORS = [
  { name: 'orange', hex: colors.orange },
  { name: 'red', hex: '#E5383B' },
  { name: 'yellow', hex: '#E6B800' },
  { name: 'green', hex: '#2BA84A' },
  { name: 'blue', hex: '#2F80ED' },
  { name: 'pink', hex: colors.pink },
  { name: 'purple', hex: colors.violet },
  { name: 'white', hex: '#8C88A8' },
  { name: 'brown', hex: '#8B5A2B' },
];

const BINGO_PROMPTS = [
  'Something round',
  'A dog or cat',
  'Your lunch',
  'A sign with a typo',
  'Something older than you',
  'Your shoes',
  'A plant',
  'The sky right now',
  'Something red',
  'Your desk',
  'A metro or bus',
  'Street food',
  'A mirror selfie',
  'Something that makes noise',
  'A book or notebook',
  'Chai or coffee',
  'A door',
  'Something tiny',
  'A shadow',
  'Your water bottle',
  'A clock',
  'Something yellow',
  'A queue',
  'Your keys',
  'A poster or ad',
  'Something soft',
  'Your view right now',
  'A bike or scooter',
  'Something you made',
  'A pair of something',
];

const MOST_LIKELY = [
  'Who is most likely to cancel last minute?',
  'Who is most likely to become famous?',
  'Who is most likely to reply after three days?',
  'Who is most likely to get lost in their own city?',
  'Who is most likely to eat the last momo without asking?',
  'Who is most likely to start a startup?',
  'Who is most likely to cry at a movie?',
  'Who is most likely to forget a birthday?',
  'Who is most likely to survive a zombie apocalypse?',
  'Who is most likely to fall asleep at a party?',
  'Who is most likely to argue with a delivery app?',
  'Who is most likely to plan the next trip and then not come?',
];

export const QUESTIONS = [
  'Aaj ki sabse bakwaas meeting kaunsi thi?',
  'What made you laugh today?',
  'Best thing you ate this week?',
  'If you could skip one thing tomorrow, what would it be?',
  'What song is stuck in your head?',
  'Aaj ka sabse bada achievement, chhota hi sahi?',
  'What are you secretly looking forward to?',
  'Which app did you open the most today?',
  'One thing you would tell your college self?',
  'What is your current comfort show?',
  'Worst advice you have ever received?',
  'Where would you go if you got a free day tomorrow?',
  'What is one thing you want to learn this year?',
  'Kis cheez pe sabse zyada paisa udaya is month?',
  'What would your perfect Sunday look like?',
  'Who in this group do you owe a call?',
  'Weirdest thing you saw today?',
  'What is one small win from this week?',
  'Chai or coffee, and why are you wrong?',
  'What are you procrastinating on right now?',
  'Best purchase under 500 rupees?',
  'What is the most Delhi thing that happened to you this week?',
  'If today had a title, what would it be?',
  'What is something you changed your mind about recently?',
];

const GAME_NAMES: Record<GameId | WeeklyGameId, string> = {
  'color-hunt': 'Color Hunt',
  'photo-bingo': 'Photo Bingo',
  'most-likely': 'Most Likely To',
  'caption-it': 'Caption It',
  'same-shot': 'Same Shot',
  'whose-photo': 'Whose Photo?',
  'know-me': 'How Well Do You Know Me',
  'two-truths': 'Two Truths and a Lie',
  'hum-it': 'Hum It',
  'secret-mission': 'Secret Mission',
  'alphabet-hunt': 'Alphabet Hunt',
};

/** Every game, for the library on the Play tab. */
export const GAME_LIBRARY: { id: GameId | WeeklyGameId; name: string; blurb: string; weekly: boolean; history: boolean }[] = [
  { id: 'color-hunt', name: 'Color Hunt', blurb: 'Fill a 3×3 grid with 9 photos of one colour.', weekly: false, history: false },
  { id: 'photo-bingo', name: 'Photo Bingo', blurb: 'Snap a photo for every prompt on the card.', weekly: false, history: false },
  { id: 'most-likely', name: 'Most Likely To', blurb: 'Vote on who in the group fits today’s prompt.', weekly: false, history: false },
  { id: 'caption-it', name: 'Caption It', blurb: 'One group photo, everyone writes a caption, best one wins.', weekly: false, history: false },
  { id: 'same-shot', name: 'Same Shot', blurb: 'At 5 pm everyone photographs the same thing. Vote for the best.', weekly: false, history: false },
  {
    id: 'two-truths',
    name: 'Two Truths and a Lie',
    blurb: 'Post three things about your week. Friends spot the lie.',
    weekly: false,
    history: false,
  },
  { id: 'hum-it', name: 'Hum It', blurb: 'Hum a song in a voice note. Friends guess the song.', weekly: false, history: false },
  { id: 'whose-photo', name: 'Whose Photo?', blurb: 'Guess whose zoomed-in photo this is.', weekly: false, history: true },
  {
    id: 'know-me',
    name: 'How Well Do You Know Me',
    blurb: 'Pick a friend’s real answer from their past daily questions.',
    weekly: false,
    history: true,
  },
  { id: 'secret-mission', name: 'Secret Mission', blurb: 'A secret task on a secret target, revealed Sunday.', weekly: true, history: false },
  {
    id: 'alphabet-hunt',
    name: 'Alphabet Hunt',
    blurb: 'Photograph something for every letter, A to Z, over the week.',
    weekly: true,
    history: false,
  },
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Small seeded random generator so a day always gives the same picks.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rotationId(groupId: string, day: string, groupStart?: string): GameId {
  const n = dayNumber(day);
  if (day < V2_START) return V1_GAMES[(n + hash(groupId)) % V1_GAMES.length];
  const mature = !groupStart || dayNumber(day) - dayNumber(groupStart) >= 14;
  const list = mature ? V2_GAMES : V2_GAMES.filter((g) => !HISTORY_GAMES.includes(g));
  return list[(n + hash(groupId)) % list.length];
}

/**
 * The game of the day for a group. `groupStart` (the day the group was created) holds back the two
 * history games for a group's first two weeks. `force` builds a specific game, for practice rounds.
 */
export function gameOfTheDay(groupId: string, day: string, groupStart?: string, force?: GameId): TodayGame {
  const id = force ?? rotationId(groupId, day, groupStart);
  const rand = seeded(hash(groupId + day));
  switch (id) {
    case 'color-hunt': {
      const c = HUNT_COLORS[Math.floor(rand() * HUNT_COLORS.length)];
      return { id, name: GAME_NAMES[id], colorName: c.name, colorHex: c.hex };
    }
    case 'photo-bingo': {
      const pool = [...BINGO_PROMPTS];
      const prompts: string[] = [];
      while (prompts.length < 9) prompts.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      return { id, name: GAME_NAMES[id], prompts };
    }
    case 'most-likely':
      return { id, name: GAME_NAMES[id], prompt: MOST_LIKELY[Math.floor(rand() * MOST_LIKELY.length)] };
    case 'same-shot':
      return { id, name: GAME_NAMES[id], prompt: SAME_SHOT_PROMPTS[Math.floor(rand() * SAME_SHOT_PROMPTS.length)], opensAt: SAME_SHOT_OPENS };
    case 'whose-photo':
    case 'know-me':
    case 'two-truths':
    case 'hum-it':
      return { id, name: GAME_NAMES[id] };
    default:
      return { id: 'caption-it', name: GAME_NAMES['caption-it'] };
  }
}

/** Monday of the week (India time) that a day falls in. */
export function weekStartOf(day: string): string {
  const back = (weekdayIndex(day) + 6) % 7;
  return addDays(day, -back);
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

/** This week's game, Monday to Sunday. The two weekly games take turns. */
export function weeklyGame(day: string, force?: WeeklyGameId): WeeklyGame {
  const weekStart = weekStartOf(day);
  const id: WeeklyGameId = force ?? (weekNumber(day) % 2 === 0 ? 'secret-mission' : 'alphabet-hunt');
  return { id, name: GAME_NAMES[id], weekStart, weekEnd: addDays(weekStart, 6) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "20–26 Oct", or "27 Oct – 2 Nov" across months. */
export function shortRange(from: string, to: string): string {
  const [, fm, fd] = from.split('-').map(Number);
  const [, tm, td] = to.split('-').map(Number);
  return fm === tm ? `${fd}–${td} ${MONTHS[tm - 1]}` : `${fd} ${MONTHS[fm - 1]} – ${td} ${MONTHS[tm - 1]}`;
}

/** Whether a game id is one of the games that use a player's whole 3×3 photo grid. */
export const isGridGame = (id: string) => id === 'color-hunt' || id === 'photo-bingo';

export { dayIST };

/** The daily question, the same for the whole group. */
export function questionOfTheDay(groupId: string, day: string): string {
  return QUESTIONS[(dayNumber(day) + hash(groupId)) % QUESTIONS.length];
}

export function gameName(id: GameId | WeeklyGameId): string {
  return GAME_NAMES[id];
}
