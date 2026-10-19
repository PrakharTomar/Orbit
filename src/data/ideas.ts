// Things to do in Delhi NCR, each near a metro station. Three are suggested to each group every week.
import { seeded } from '../state/gameDerive';
import { weekNumber } from '../lib/dates';

export type Idea = { title: string; blurb: string; station: string; kind: 'Food' | 'Outdoors' | 'Culture' | 'Hangout' };

export const IDEAS: Idea[] = [
  {
    title: 'Picnic at Sunder Nursery',
    blurb: 'Lawns, old tombs and lily ponds. Bring a mat and snacks.',
    station: 'Jawaharlal Nehru Stadium',
    kind: 'Outdoors',
  },
  {
    title: 'Evening walk in Lodhi Garden',
    blurb: 'Walk past the tombs, then coffee in Khan Market or Meherchand.',
    station: 'Jor Bagh',
    kind: 'Outdoors',
  },
  { title: 'Hauz Khas lake and fort', blurb: 'Sunset by the lake, then dinner in the village.', station: 'Hauz Khas', kind: 'Hangout' },
  { title: 'Momos and laphing at Majnu ka Tilla', blurb: 'Tibetan food, tiny cafés and plenty of browsing.', station: 'Vidhan Sabha', kind: 'Food' },
  {
    title: 'Paranthe Wali Gali crawl',
    blurb: 'Stuffed paranthas, then jalebis and a walk through Chandni Chowk.',
    station: 'Chandni Chowk',
    kind: 'Food',
  },
  {
    title: 'Humayun’s Tomb at golden hour',
    blurb: 'One of Delhi’s best sights. Go an hour before sunset.',
    station: 'Sarai Kale Khan - Nizamuddin',
    kind: 'Culture',
  },
  {
    title: 'Qutub Minar and Mehrauli ruins',
    blurb: 'See the Minar, then wander the Archaeological Park next door.',
    station: 'Qutab Minar',
    kind: 'Culture',
  },
  { title: 'Kamla Nagar street food', blurb: 'Chole bhature, momos and cheap shopping near North Campus.', station: 'Vishwavidyalaya', kind: 'Food' },
  { title: 'Dilli Haat food stalls', blurb: 'Food from every state in one place, plus craft stalls.', station: 'Dilli Haat - INA', kind: 'Food' },
  { title: 'Sarojini Nagar haul', blurb: 'Bargain-hunting challenge: best find under ₹300 wins.', station: 'Sarojini Nagar', kind: 'Hangout' },
  { title: 'Connaught Place and Janpath', blurb: 'Wander the circles, shop Janpath, end at a rooftop.', station: 'Rajiv Chowk', kind: 'Hangout' },
  { title: 'Agrasen ki Baoli', blurb: 'A stepwell hidden behind CP’s office blocks. Great photos.', station: 'Barakhamba Road', kind: 'Culture' },
  { title: 'Kartavya Path and India Gate', blurb: 'Evening stroll, ice cream and the lights.', station: 'Central Secretariat', kind: 'Outdoors' },
  {
    title: 'Akshardham water show',
    blurb: 'The temple complex and the evening show. Phones stay in lockers.',
    station: 'Akshardham',
    kind: 'Culture',
  },
  { title: 'Dinner at Cyber Hub', blurb: 'Lots of places to eat in one spot. Easy for the Gurgaon crowd.', station: 'Cyber City', kind: 'Food' },
  { title: 'Garden of Five Senses', blurb: 'Sculptures, flowers and quiet corners in Saidulajab.', station: 'Saket', kind: 'Outdoors' },
  { title: 'Champa Gali cafés', blurb: 'Fairy lights, little cafés and craft shops off Saket.', station: 'Saket', kind: 'Hangout' },
  { title: 'Lajpat Nagar market and chaat', blurb: 'Shopping, then golgappe at the central market.', station: 'Lajpat Nagar', kind: 'Food' },
  { title: 'Jama Masjid and old Delhi food', blurb: 'Climb the minaret, then kebabs in the lanes around it.', station: 'Jama Masjid', kind: 'Food' },
  { title: 'Red Fort light and sound show', blurb: 'The fort by evening, with the show on its history.', station: 'Lal Qila', kind: 'Culture' },
  { title: 'Okhla Bird Sanctuary walk', blurb: 'Morning walk with binoculars. Best in winter.', station: 'Okhla Bird Sanctuary', kind: 'Outdoors' },
  { title: 'A play at Mandi House', blurb: 'Catch whatever’s on at the theatres around Mandi House.', station: 'Mandi House', kind: 'Culture' },
  { title: 'Sunday book market', blurb: 'Second-hand books by the kilo near Delhi Gate. Sundays only.', station: 'Delhi Gate', kind: 'Hangout' },
  { title: 'Lotus Temple', blurb: 'Quiet, calm and beautiful. Pair it with Nehru Place momos.', station: 'Kalkaji Mandir', kind: 'Culture' },
  {
    title: 'Langar at Bangla Sahib',
    blurb: 'Help in the kitchen or just eat together, then sit by the sarovar.',
    station: 'Patel Chowk',
    kind: 'Culture',
  },
  {
    title: 'National Museum afternoon',
    blurb: 'Thousands of years of history. Pick one gallery each and swap stories.',
    station: 'Central Secretariat',
    kind: 'Culture',
  },
  { title: 'Purana Qila boating', blurb: 'Pedal boats by the old fort walls.', station: 'Supreme Court', kind: 'Outdoors' },
  { title: 'Mall of India, Noida', blurb: 'Food court, games and a movie, all under one roof.', station: 'Noida Sector 18', kind: 'Hangout' },
  { title: 'Khan Market café hop', blurb: 'Pick three cafés and rate the coffee.', station: 'Khan Market', kind: 'Food' },
  {
    title: 'Board games night',
    blurb: 'Find a board game café near Hauz Khas or bring cards to someone’s place.',
    station: 'Green Park',
    kind: 'Hangout',
  },
];

/** This week's three ideas for a group, the same on everyone's phone. */
export function weeklyIdeas(groupId: string, day: string, count = 3): Idea[] {
  const rand = seeded(`${groupId}|ideas|${weekNumber(day)}`);
  const pool = [...IDEAS];
  const out: Idea[] = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
