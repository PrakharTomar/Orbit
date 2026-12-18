// Sample rounds for every game, so the web preview and practice rounds show friends playing too.
import { dayIST } from '../lib/dates';
import { GameEntry, Mission, MissionReveal, PastPhoto, Quiz } from '../state/types';
import { ME, photos, sampleCaptions, sampleProgress, sampleVotes } from './sample';

const gridPhotos = [photos.chai, photos.metro, photos.plant, photos.sunset, photos.momos, photos.night, photos.laptop, photos.cricket, photos.chai];

function entry(memberId: string, gameId: string, day: string, extra: Partial<GameEntry> = {}): GameEntry {
  return { memberId, gameId, cell: 0, value: null, photo: null, audioUrl: null, day, ...extra };
}

/** Everyone else's rows for today's games and this week's game. */
export function sampleEntries(today: string, weekStart: string): { today: GameEntry[]; week: GameEntry[] } {
  const rows: GameEntry[] = [];

  // Photo grids: friends part-way through.
  for (const gameId of ['color-hunt', 'photo-bingo']) {
    for (const [id, n] of Object.entries(sampleProgress)) {
      for (let i = 0; i < n; i++) rows.push(entry(id, gameId, today, { cell: i, photo: gridPhotos[(i + id.length) % gridPhotos.length] }));
    }
  }
  for (const v of sampleVotes) rows.push(entry(v.memberId, 'most-likely', today, { value: v.value }));
  for (const c of sampleCaptions) rows.push(entry(c.memberId, 'caption-it', today, { value: c.value }));
  rows.push(entry('zoya', 'caption-it:vote', today, { value: 'riya' }));

  // Same Shot: three shots in, two votes.
  rows.push(entry('riya', 'same-shot', today, { photo: photos.chai }));
  rows.push(entry('kabir', 'same-shot', today, { photo: photos.metro }));
  rows.push(entry('zoya', 'same-shot', today, { photo: photos.sunset }));
  rows.push(entry('riya', 'same-shot:vote', today, { value: 'kabir' }));
  rows.push(entry('zoya', 'same-shot:vote', today, { value: 'kabir' }));

  // Whose Photo? and Know Me: a couple of friends have guessed.
  rows.push(entry('riya', 'whose-photo', today, { value: 'kabir' }));
  rows.push(entry('kabir', 'whose-photo', today, { value: 'zoya' }));
  rows.push(entry('kabir', 'know-me', today, { value: 'riya' }));

  // Two Truths and a Lie.
  const truths: Record<string, string[]> = {
    kabir: ['I took the Blue Line the wrong way on Monday', 'I finished a whole book this week', 'My manager praised my Excel sheet'],
    zoya: ['I cried at a dog video on Insta', 'I tried the new momo place in Lajpat', 'I woke up at 5 am to go running'],
  };
  for (const [id, lines] of Object.entries(truths)) lines.forEach((value, cell) => rows.push(entry(id, 'two-truths', today, { cell, value })));
  rows.push(entry('riya', 'two-truths:guess:kabir', today, { value: '1' }));

  // Hum It (practice hums have no sound).
  rows.push(entry('riya', 'hum-it', today, { value: 'sample' }));
  rows.push(entry('dev', 'hum-it', today, { value: 'sample' }));

  const week: GameEntry[] = [];
  // Emulator tests only: your own grids are already full, so the "Send to chat" step can be tested.
  if (process.env.EXPO_PUBLIC_FULL_GRID) {
    for (const gameId of ['color-hunt', 'photo-bingo'])
      for (let i = 0; i < 9; i++) rows.push(entry(ME, gameId, today, { cell: i, photo: gridPhotos[i] }));
    for (let i = 0; i < 26; i++) week.push(entry(ME, 'alphabet-hunt', weekStart, { cell: i, photo: gridPhotos[i % gridPhotos.length] }));
  }
  [0, 1, 2, 12, 18].forEach((cell, i) => week.push(entry('riya', 'alphabet-hunt', weekStart, { cell, photo: gridPhotos[i] })));
  [0, 7, 11].forEach((cell, i) => week.push(entry('kabir', 'alphabet-hunt', weekStart, { cell, photo: gridPhotos[i + 3] })));
  week.push(entry('riya', 'secret-mission', weekStart, { value: 'done' }));

  return { today: rows, week };
}

/** The secrets behind Two Truths (which line is the lie) and Hum It (the song). */
export const sampleSecrets: Record<string, string> = {
  'two-truths|kabir': '1',
  'two-truths|zoya': '2',
  'hum-it|riya': 'Kesariya',
  'hum-it|dev': 'Tum Hi Ho',
};

export function samplePastPhotos(): PastPhoto[] {
  return [
    { id: 'pp1', ownerId: 'riya', photo: photos.sunset, day: dayIST(-2) },
    { id: 'pp2', ownerId: 'kabir', photo: photos.momos, day: dayIST(-3) },
    { id: 'pp3', ownerId: 'zoya', photo: photos.night, day: dayIST(-4) },
    { id: 'pp4', ownerId: 'dev', photo: photos.cricket, day: dayIST(-5) },
    { id: 'pp5', ownerId: 'ishaan', photo: photos.plant, day: dayIST(-6) },
    { id: 'pp6', ownerId: ME, photo: photos.laptop, day: dayIST(-3) },
  ];
}

export function sampleQuiz(): Quiz {
  return {
    featuredId: 'riya',
    questions: [
      {
        day: dayIST(-3),
        question: 'What’s one food you could eat every day?',
        options: [
          { memberId: 'kabir', body: 'Rajma chawal, no debate' },
          { memberId: 'riya', body: 'Maggi at 2 am' },
          { memberId: 'zoya', body: 'Chole bhature' },
          { memberId: 'dev', body: 'Dal makhani' },
        ],
      },
      {
        day: dayIST(-5),
        question: 'Where would you go if you got a free day off tomorrow?',
        options: [
          { memberId: 'zoya', body: 'Sleep. Just sleep.' },
          { memberId: 'dev', body: 'A drive to Murthal' },
          { memberId: 'riya', body: 'Sunder Nursery with a book' },
          { memberId: 'ishaan', body: 'Gaming marathon' },
        ],
      },
      {
        day: dayIST(-8),
        question: 'What song is stuck in your head?',
        options: [
          { memberId: 'riya', body: 'Something from the Aashiqui 2 album' },
          { memberId: 'kabir', body: 'The Duolingo jingle' },
          { memberId: 'ishaan', body: 'Pasoori' },
        ],
      },
    ],
  };
}

export const sampleMission: Mission = { targetId: 'zoya', task: 'Make them say "banana" in the group chat' };

export function sampleReveal(weekStart: string): MissionReveal[] {
  return [
    { memberId: 'riya', targetId: 'kabir', task: 'Get them to send you a selfie', weekStart },
    { memberId: 'kabir', targetId: 'zoya', task: 'Get them to recommend you a movie', weekStart },
    { memberId: 'zoya', targetId: 'dev', task: 'Make them reply to a message with only emojis', weekStart },
    { memberId: 'dev', targetId: 'ishaan', task: 'Get them to say "chalo milte hain"', weekStart },
    { memberId: 'ishaan', targetId: ME, task: 'Get them to share a song with you', weekStart },
    { memberId: ME, targetId: 'riya', task: 'Make them use the word "legend" in the chat', weekStart },
  ];
}
