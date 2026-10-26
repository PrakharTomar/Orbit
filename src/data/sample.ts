// Sample group for the web preview and for running the app before the backend is connected.
import { colors } from '../theme';
import { FreeTime, Member, Message, Plan, Pledge, Poll, Reaction, Reminder } from '../state/types';
import { dayIST } from '../lib/dates';

export const photos = {
  sunset: require('../../assets/samples/sunset.jpg'),
  chai: require('../../assets/samples/chai.jpg'),
  laptop: require('../../assets/samples/laptop.jpg'),
  metro: require('../../assets/samples/metro.jpg'),
  plant: require('../../assets/samples/plant.jpg'),
  night: require('../../assets/samples/night.jpg'),
  momos: require('../../assets/samples/momos.jpg'),
  cricket: require('../../assets/samples/cricket.jpg'),
};

export const ME = 'me';
export const SAMPLE_GROUP = { id: 'sample-gang', name: 'The Gang', inviteCode: 'GANG42' };

// When each person last had the chat open. You last read before this morning's plan, so the demo chat
// shows an "unread" divider.
export const initialSeen: Record<string, string | null> = { [ME]: `${dayIST(0)}T05:50:00Z` };

export const initialMembers: Member[] = [
  {
    id: ME,
    name: 'You',
    color: colors.violet,
    role: 'admin',
    points: 85,
    total: 340,
    streak: 6,
    homeStation: 'Rajouri Garden',
    workStation: 'Cyber City',
  },
  {
    id: 'riya',
    name: 'Riya',
    color: colors.pink,
    photo: photos.chai,
    postId: 'post-riya',
    postedAt: '9:12 am',
    points: 120,
    total: 410,
    streak: 12,
    homeStation: 'Vishwavidyalaya',
    workStation: 'Nehru Place',
  },
  {
    id: 'kabir',
    name: 'Kabir',
    color: colors.mint,
    photo: photos.metro,
    postId: 'post-kabir',
    postedAt: '10:40 am',
    points: 105,
    total: 385,
    streak: 9,
    title: 'Metro Navigator',
    homeStation: 'Noida Sector 62',
    workStation: 'Noida Sector 18',
  },
  {
    id: 'zoya',
    name: 'Zoya',
    color: colors.orange,
    photo: photos.laptop,
    postId: 'post-zoya',
    postedAt: '1:05 pm',
    points: 70,
    total: 300,
    streak: 4,
    homeStation: 'Saket',
    workStation: 'Rajiv Chowk',
  },
  {
    id: 'dev',
    name: 'Dev',
    color: colors.sky,
    photo: photos.plant,
    postId: 'post-dev',
    postedAt: '3:30 pm',
    points: 55,
    total: 255,
    streak: 2,
    homeStation: 'Dwarka Sector 10',
    workStation: 'Delhi Aerocity',
  },
  { id: 'ishaan', name: 'Ishaan', color: colors.sun, points: 20, total: 190, streak: 0 },
];

export const yesterdayCollage = [photos.sunset, photos.momos, photos.night, photos.cricket, photos.chai, photos.metro];

export const sampleAnswers = [
  { memberId: 'riya', text: 'A 45-minute call that could have been one WhatsApp message.' },
  { memberId: 'kabir', text: 'Standup where nobody stood up.' },
  { memberId: 'zoya', text: 'Group project meeting. Only I came.' },
  { memberId: 'dev', text: 'HR explaining the new leave policy. Twice.' },
];

export const sampleVotes = [
  { memberId: 'riya', value: 'ishaan' },
  { memberId: 'kabir', value: 'ishaan' },
  { memberId: 'zoya', value: 'dev' },
];

export const sampleCaptions = [
  { memberId: 'riya', value: 'When the momos arrive before the friends do' },
  { memberId: 'kabir', value: 'Dinner of champions' },
];

export const sampleProgress: Record<string, number> = { riya: 9, kabir: 5, zoya: 2, dev: 0, ishaan: 0 };

export const initialMessages: Message[] = [
  { id: 'm1', at: `${dayIST(-3)}T16:10:00Z`, day: dayIST(-3), type: 'pledge', pledgeId: 'pl1', memberId: 'kabir', time: '9:40 pm' },
  {
    id: 'm2',
    at: `${dayIST(-1)}T02:32:00Z`,
    day: dayIST(-1),
    type: 'text',
    memberId: 'riya',
    text: 'Ishaan ka tile phir se khaali 😭',
    time: '8:02 am',
  },
  {
    id: 'm3',
    at: `${dayIST(-1)}T02:45:00Z`,
    day: dayIST(-1),
    type: 'text',
    memberId: 'ishaan',
    text: 'Exam week bro. I will post today, promise.',
    time: '8:15 am',
    replyTo: { kind: 'message', id: 'm2', memberId: 'riya', text: 'Ishaan ka tile phir se khaali 😭' },
  },
  { id: 'm3p', at: `${dayIST(-1)}T13:30:00Z`, day: dayIST(-1), type: 'poll', pollId: 'poll1', memberId: 'zoya', time: '7:00 pm' },
  { id: 'm4', at: `${dayIST(0)}T06:00:00Z`, day: dayIST(0), type: 'plan', planId: 'p1', memberId: 'kabir', time: '11:30 am' },
  { id: 'm4g', at: `${dayIST(0)}T06:20:00Z`, day: dayIST(0), type: 'grid', gameId: 'photo-bingo', gameDay: dayIST(0), memberId: 'riya', time: '11:50 am', photo: null },
  {
    id: 'm5',
    at: `${dayIST(0)}T06:01:00Z`,
    day: dayIST(0),
    type: 'text',
    memberId: 'kabir',
    text: 'Captain duty done. Majnu ka Tilla, Saturday. No excuses.',
    time: '11:31 am',
  },
  {
    id: 'm6',
    at: `${dayIST(0)}T06:15:00Z`,
    day: dayIST(0),
    type: 'text',
    memberId: 'zoya',
    text: 'In! Somebody book the table for 6.',
    time: '11:45 am',
  },
];

export const initialPolls: Record<string, Poll> = {
  poll1: {
    id: 'poll1',
    question: 'Saturday food: what are we feeling?',
    options: ['Momos 🥟', 'Chaat', 'Biryani'],
    createdBy: 'zoya',
    closed: false,
    votes: { zoya: 0, kabir: 0, riya: 2 },
  },
};

export const initialReactions: Record<string, Reaction[]> = {
  'message:m2': [
    { memberId: 'kabir', emoji: '😂' },
    { memberId: 'zoya', emoji: '😂' },
  ],
  'message:m6': [{ memberId: 'kabir', emoji: '🔥' }],
  'post:post-riya': [
    { memberId: 'kabir', emoji: '❤️' },
    { memberId: 'zoya', emoji: '🔥' },
  ],
};

const HOUR = 60 * 60 * 1000;

export function initialPlans(now: number): Plan[] {
  return [
    {
      id: 'p2',
      title: 'Chai and Maggi at Kamla Nagar',
      when: 'Today, 7 pm',
      where: 'Vishwavidyalaya metro',
      captainId: 'riya',
      fuseEndsAt: now + 20 * HOUR,
      createdAt: now - 28 * HOUR,
      needed: 4,
      rsvps: { riya: 'in', me: 'in', kabir: 'in', zoya: 'in', dev: 'maybe' },
      happensOn: dayIST(0),
      startsAt: '19:00',
      checkins: { kabir: 'on_way', riya: 'arrived' },
      photos: [],
      split: null,
    },
    {
      id: 'p1',
      title: 'Momos at Majnu ka Tilla',
      when: 'Saturday, 6 pm',
      where: 'Vidhan Sabha metro',
      captainId: 'kabir',
      fuseEndsAt: now + 31 * HOUR + 14 * 60 * 1000,
      createdAt: now - 17 * HOUR,
      needed: 4,
      rsvps: { kabir: 'in', zoya: 'in', riya: 'in', dev: 'maybe' },
    },
    {
      id: 'p0',
      title: 'Lodhi Garden picnic',
      when: 'Last Sunday',
      where: 'JLN Stadium metro',
      captainId: 'riya',
      fuseEndsAt: now - 200 * HOUR,
      createdAt: now - 248 * HOUR,
      needed: 4,
      rsvps: { riya: 'in', me: 'in', kabir: 'in', zoya: 'in', dev: 'out', ishaan: 'in' },
      photos: [
        { id: 'pp1', memberId: 'riya', photo: photos.sunset },
        { id: 'pp2', memberId: 'kabir', photo: photos.momos },
        { id: 'pp3', memberId: 'zoya', photo: photos.night },
      ],
      split: {
        payerId: 'riya',
        total: 2000,
        upiId: 'riya@okaxis',
        shares: [
          { memberId: 'riya', amount: 400, paid: true },
          { memberId: 'me', amount: 400, paid: false },
          { memberId: 'kabir', amount: 400, paid: true },
          { memberId: 'zoya', amount: 400, paid: false },
          { memberId: 'ishaan', amount: 400, paid: false },
        ],
      },
    },
    {
      id: 'pb',
      title: 'Bowling in Saket',
      when: 'Two weeks ago',
      where: 'Saket metro',
      captainId: 'dev',
      fuseEndsAt: now - 300 * HOUR,
      createdAt: now - 348 * HOUR,
      needed: 4,
      rsvps: { dev: 'in', me: 'maybe', riya: 'out', kabir: 'in' },
    },
  ];
}

export const initialReminders: Reminder[] = [
  { id: 'r2', title: 'Riya’s birthday', dueDate: dayIST(9), repeat: 'once', time: '00:00', setBy: 'kabir' },
  { id: 'r3', title: 'Rent due', dueDate: dayIST(14), repeat: 'weekly', time: '10:00', setBy: 'dev' },
  { id: 'r1', title: 'DBMS exam', dueDate: dayIST(25), repeat: 'daily', time: '21:00', setBy: 'zoya' },
];

export function initialPledges(now: number): Pledge[] {
  return [
    {
      id: 'pl1',
      memberId: 'kabir',
      body: 'Gym 4 times this week',
      deadline: dayIST(4, now),
      status: 'open',
      createdAt: now - 20 * HOUR,
      predictions: [
        { memberId: 'riya', willHappen: false, stake: 25 },
        { memberId: 'zoya', willHappen: true, stake: 10 },
        { memberId: 'dev', willHappen: false, stake: 50 },
      ],
    },
    {
      id: 'pl2',
      memberId: 'ishaan',
      body: 'Finish the DBMS notes before the exam',
      deadline: dayIST(2, now),
      status: 'open',
      createdAt: now - 6 * HOUR,
      predictions: [{ memberId: 'riya', willHappen: true, stake: 10 }],
    },
    {
      id: 'pl0',
      memberId: 'riya',
      body: 'Wake up at 6 every day for a week',
      deadline: dayIST(-2, now),
      status: 'done',
      createdAt: now - 200 * HOUR,
      predictions: [
        { memberId: 'kabir', willHappen: false, stake: 25 },
        { memberId: ME, willHappen: true, stake: 25 },
      ],
    },
  ];
}

export function initialFreeTimes(): FreeTime[] {
  const sat = (6 - new Date(`${dayIST(0)}T00:00:00Z`).getUTCDay() + 7) % 7 || 7;
  return [
    { memberId: 'riya', day: dayIST(sat), slot: 'evening' },
    { memberId: 'kabir', day: dayIST(sat), slot: 'evening' },
    { memberId: 'zoya', day: dayIST(sat), slot: 'evening' },
    { memberId: 'dev', day: dayIST(1), slot: 'lunch' },
    { memberId: 'zoya', day: dayIST(1), slot: 'lunch' },
    { memberId: 'ishaan', day: dayIST(2), slot: 'evening' },
  ];
}
