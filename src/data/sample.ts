// Sample group for the web preview and for running the app before the backend is connected.
import { colors } from '../theme';
import { Member, Message, Plan, Reminder } from '../state/types';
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

export const initialMembers: Member[] = [
  { id: ME, name: 'You', color: colors.violet, points: 85, streak: 6 },
  { id: 'riya', name: 'Riya', color: colors.pink, photo: photos.chai, postedAt: '9:12 am', points: 120, streak: 12 },
  { id: 'kabir', name: 'Kabir', color: colors.mint, photo: photos.metro, postedAt: '10:40 am', points: 105, streak: 9 },
  { id: 'zoya', name: 'Zoya', color: colors.orange, photo: photos.laptop, postedAt: '1:05 pm', points: 70, streak: 4 },
  { id: 'dev', name: 'Dev', color: colors.sky, photo: photos.plant, postedAt: '3:30 pm', points: 55, streak: 2 },
  { id: 'ishaan', name: 'Ishaan', color: colors.sun, points: 20, streak: 0 },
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

export const sampleProgress: Record<string, number> = { riya: 7, kabir: 5, zoya: 2, dev: 0, ishaan: 0 };

export const initialMessages: Message[] = [
  { id: 'm2', type: 'text', memberId: 'riya', text: 'Ishaan ka tile phir se khaali 😭', time: '8:02 am' },
  { id: 'm3', type: 'text', memberId: 'ishaan', text: 'Exam week bro. I will post today, promise.', time: '8:15 am' },
  { id: 'm4', type: 'plan', planId: 'p1', memberId: 'kabir', time: '11:30 am' },
  { id: 'm5', type: 'text', memberId: 'kabir', text: 'Captain duty done. Majnu ka Tilla, Saturday. No excuses.', time: '11:31 am' },
  { id: 'm6', type: 'text', memberId: 'zoya', text: 'In! Somebody book the table for 6.', time: '11:45 am' },
];

const HOUR = 60 * 60 * 1000;

export function initialPlans(now: number): Plan[] {
  return [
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
