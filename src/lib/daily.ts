// What today brings: the game of the day and the daily question.
// Everything is picked from the date and the group, so every member's phone shows the same thing
// without needing a server job.
import { colors } from '../theme';
import { dayNumber } from './dates';

export type GameId = 'color-hunt' | 'photo-bingo' | 'most-likely' | 'caption-it';

export type TodayGame =
  | { id: 'color-hunt'; name: string; colorName: string; colorHex: string }
  | { id: 'photo-bingo'; name: string; prompts: string[] }
  | { id: 'most-likely'; name: string; prompt: string }
  | { id: 'caption-it'; name: string };

// V1 rotation. The other seven games join in V2.
const V1_GAMES: GameId[] = ['color-hunt', 'photo-bingo', 'most-likely', 'caption-it'];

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
  'Something round', 'A dog or cat', 'Your lunch', 'A sign with a typo', 'Something older than you',
  'Your shoes', 'A plant', 'The sky right now', 'Something red', 'Your desk', 'A metro or bus',
  'Street food', 'A mirror selfie', 'Something that makes noise', 'A book or notebook', 'Chai or coffee',
  'A door', 'Something tiny', 'A shadow', 'Your water bottle', 'A clock', 'Something yellow',
  'A queue', 'Your keys', 'A poster or ad', 'Something soft', 'Your view right now', 'A bike or scooter',
  'Something you made', 'A pair of something',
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

const GAME_NAMES: Record<GameId, string> = {
  'color-hunt': 'Color Hunt',
  'photo-bingo': 'Photo Bingo',
  'most-likely': 'Most Likely To',
  'caption-it': 'Caption It',
};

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

/** The game of the day for a group. With 4 games in V1, the same game never repeats within 4 days. */
export function gameOfTheDay(groupId: string, day: string): TodayGame {
  const n = dayNumber(day);
  const id = V1_GAMES[(n + hash(groupId)) % V1_GAMES.length];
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
    default:
      return { id: 'caption-it', name: GAME_NAMES['caption-it'] };
  }
}

/** The daily question, the same for the whole group. */
export function questionOfTheDay(groupId: string, day: string): string {
  return QUESTIONS[(dayNumber(day) + hash(groupId)) % QUESTIONS.length];
}

export function gameName(id: GameId): string {
  return GAME_NAMES[id];
}
