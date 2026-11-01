// What today brings: the game of the day and the daily question.
// Everything is picked from the date and the group, so every member's phone shows the same thing
// without needing a server job.
import { colors } from '../theme';
import { dayIST, dayNumber, weekNumber, weekdayIndex } from './dates';
import { tr } from './i18n';
import { MORE_QUESTIONS } from './questions';

export type GameId =
  | 'color-hunt'
  | 'photo-bingo'
  | 'most-likely'
  | 'caption-it'
  | 'same-shot'
  | 'whose-photo'
  | 'know-me'
  | 'two-truths'
  | 'hum-it'
  | 'alphabet-live'; // Alphabet Hunt played live (any time): 9 letters, not part of the daily rotation

export type WeeklyGameId = 'secret-mission' | 'alphabet-hunt';

export type TodayGame =
  | { id: 'color-hunt'; name: string; colorName: string; colorHex: string; palette: HuntColor[] } // palette: everyone's colours, in order
  | { id: 'photo-bingo'; name: string; prompts: string[] }
  | { id: 'alphabet-live'; name: string; letters: string[]; prompts: string[] }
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
  tr('Your view right now'),
  tr('What’s in your hand'),
  tr('Your shoes'),
  tr('The sky above you'),
  tr('The nearest snack'),
  tr('Your workspace'),
  tr('Something blue near you'),
  tr('Your water bottle or cup'),
  tr('The last thing you bought'),
  tr('Your favourite thing in this room'),
  tr('Whatever is on your left'),
  tr('Your evening chai or coffee'),
];

export type HuntColor = { name: string; hex: string };

// 16 colours, so even a full group of 15 gets one each.
const HUNT_COLORS: HuntColor[] = [
  { name: 'orange', hex: colors.orange },
  { name: 'red', hex: '#E5383B' },
  { name: 'yellow', hex: '#E6B800' },
  { name: 'green', hex: '#2BA84A' },
  { name: 'blue', hex: '#2F80ED' },
  { name: 'pink', hex: colors.pink },
  { name: 'purple', hex: colors.violet },
  { name: 'white', hex: '#8C88A8' },
  { name: 'brown', hex: '#8B5A2B' },
  { name: 'black', hex: '#3A3A3A' },
  { name: 'grey', hex: '#7D8597' },
  { name: 'gold', hex: '#C9A227' },
  { name: 'sky blue', hex: '#4CC3F0' },
  { name: 'maroon', hex: '#800020' },
  { name: 'teal', hex: '#139A8C' },
  { name: 'cream', hex: '#C8B68E' },
];

/**
 * Color Hunt: everyone gets their own colour. The day's palette is shuffled for the group, and members
 * take colours in the order they joined, so nobody in the group shares one (and every phone agrees).
 */
export function huntColorOf(game: TodayGame, memberIds: string[], memberId: string): HuntColor {
  if (game.id !== 'color-hunt') return { name: '', hex: colors.violet };
  const i = Math.max(0, memberIds.indexOf(memberId));
  return game.palette[i % game.palette.length];
}

const BINGO_PROMPTS = [
  tr('Something round'),
  tr('A dog or cat'),
  tr('Your lunch'),
  tr('A sign with a typo'),
  tr('Something older than you'),
  tr('Your shoes'),
  tr('A plant'),
  tr('The sky right now'),
  tr('Something red'),
  tr('Your desk'),
  tr('A metro or bus'),
  tr('Street food'),
  tr('A mirror selfie'),
  tr('Something that makes noise'),
  tr('A book or notebook'),
  tr('Chai or coffee'),
  tr('A door'),
  tr('Something tiny'),
  tr('A shadow'),
  tr('Your water bottle'),
  tr('A clock'),
  tr('Something yellow'),
  tr('A queue'),
  tr('Your keys'),
  tr('A poster or ad'),
  tr('Something soft'),
  tr('Your view right now'),
  tr('A bike or scooter'),
  tr('Something you made'),
  tr('A pair of something'),
];

const MOST_LIKELY = [
  tr('Who is most likely to cancel last minute?'),
  tr('Who is most likely to become famous?'),
  tr('Who is most likely to reply after three days?'),
  tr('Who is most likely to get lost in their own city?'),
  tr('Who is most likely to eat the last momo without asking?'),
  tr('Who is most likely to start a startup?'),
  tr('Who is most likely to cry at a movie?'),
  tr('Who is most likely to forget a birthday?'),
  tr('Who is most likely to survive a zombie apocalypse?'),
  tr('Who is most likely to fall asleep at a party?'),
  tr('Who is most likely to argue with a delivery app?'),
  tr('Who is most likely to plan the next trip and then not come?'),
];

export const QUESTIONS = [
  tr('What was the most pointless meeting or class you sat through today?'),
  tr('What made you laugh today?'),
  tr('Best thing you ate this week?'),
  tr('If you could skip one thing tomorrow, what would it be?'),
  tr('What song is stuck in your head?'),
  tr('What was your biggest win today, even a small one?'),
  tr('What are you secretly looking forward to?'),
  tr('Which app did you open the most today?'),
  tr('One thing you would tell your college self?'),
  tr('What is your current comfort show?'),
  tr('Worst advice you have ever received?'),
  tr('Where would you go if you got a free day tomorrow?'),
  tr('What is one thing you want to learn this year?'),
  tr('What did you spend the most money on this month?'),
  tr('What would your perfect Sunday look like?'),
  tr('Who in this group do you owe a call?'),
  tr('Weirdest thing you saw today?'),
  tr('What is one small win from this week?'),
  tr('Chai or coffee, and why are you wrong?'),
  tr('What are you procrastinating on right now?'),
  tr('Best purchase under 500 rupees?'),
  tr('What is the most Delhi thing that happened to you this week?'),
  tr('If today had a title, what would it be?'),
  tr('What is something you changed your mind about recently?'),
];

const GAME_NAMES: Record<GameId | WeeklyGameId, string> = {
  'color-hunt': 'Color Hunt',
  'photo-bingo': 'Photo Bingo',
  'alphabet-live': 'Alphabet Hunt',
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
  { id: 'color-hunt', name: 'Color Hunt', blurb: tr('Everyone gets their own colour. Fill a 3×3 grid with 9 photos of it.'), weekly: false, history: false },
  { id: 'photo-bingo', name: 'Photo Bingo', blurb: tr('Snap a photo for every prompt on the card.'), weekly: false, history: false },
  { id: 'most-likely', name: 'Most Likely To', blurb: tr('Vote on who in the group fits today’s prompt.'), weekly: false, history: false },
  { id: 'caption-it', name: 'Caption It', blurb: tr('One group photo, everyone writes a caption, best one wins.'), weekly: false, history: false },
  { id: 'same-shot', name: 'Same Shot', blurb: tr('At 5 pm everyone photographs the same thing. Vote for the best.'), weekly: false, history: false },
  {
    id: 'two-truths',
    name: 'Two Truths and a Lie',
    blurb: tr('Post three things about your week. Friends spot the lie.'),
    weekly: false,
    history: false,
  },
  { id: 'hum-it', name: 'Hum It', blurb: tr('Hum a song in a voice note. Friends guess the song.'), weekly: false, history: false },
  { id: 'whose-photo', name: 'Whose Photo?', blurb: tr('Guess whose zoomed-in photo this is.'), weekly: false, history: true },
  {
    id: 'know-me',
    name: 'How Well Do You Know Me',
    blurb: tr('Pick a friend’s real answer from their past daily questions.'),
    weekly: false,
    history: true,
  },
  { id: 'secret-mission', name: 'Secret Mission', blurb: tr('A secret task on a secret target, revealed Sunday.'), weekly: true, history: false },
  {
    id: 'alphabet-hunt',
    name: 'Alphabet Hunt',
    blurb: tr('Photograph something for every letter, A to Z, over the week.'),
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
      const pool = [...HUNT_COLORS];
      const palette: HuntColor[] = [];
      while (pool.length) palette.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      return { id, name: GAME_NAMES[id], colorName: palette[0].name, colorHex: palette[0].hex, palette };
    }
    case 'alphabet-live': {
      // 9 letters, leaving out the near-impossible ones.
      const pool = 'ABCDEFGHIJKLMNOPRSTUVW'.split('');
      const letters: string[] = [];
      while (letters.length < 9) letters.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      letters.sort();
      return { id, name: GAME_NAMES[id], letters, prompts: letters.map((l) => tr('Something starting with {0}', l)) };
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
export const isGridGame = (id: string) => id === 'color-hunt' || id === 'photo-bingo' || id === 'alphabet-live';

export { dayIST };

// From this day the question comes from the big list (the first 24 plus MORE_QUESTIONS). Days before it
// keep the question they had, so past answers (and the Know Me quiz) still match their question.
const BIG_LIST_START = '2026-11-02';
const ALL_QUESTIONS = [...QUESTIONS, ...MORE_QUESTIONS];
const orderCache = new Map<string, number[]>();

/** One group's shuffled order of every question, worked out once. Every lap (about a year) follows it,
 *  so a question only comes back after all the others have had their day. */
function questionOrder(groupId: string): number[] {
  let order = orderCache.get(groupId);
  if (!order) {
    const rand = seeded(hash(groupId) ^ 0x9e3779b1);
    order = ALL_QUESTIONS.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (orderCache.size > 20) orderCache.clear();
    orderCache.set(groupId, order);
  }
  return order;
}

/** The daily question, the same for the whole group. A group sees every question once before any repeats. */
export function questionOfTheDay(groupId: string, day: string): string {
  if (day < BIG_LIST_START) return QUESTIONS[(dayNumber(day) + hash(groupId)) % QUESTIONS.length];
  const n = dayNumber(day) - dayNumber(BIG_LIST_START);
  return ALL_QUESTIONS[questionOrder(groupId)[n % ALL_QUESTIONS.length]];
}

export function gameName(id: GameId | WeeklyGameId): string {
  return GAME_NAMES[id];
}
