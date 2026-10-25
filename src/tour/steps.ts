// The app tour, step by step. New people see it once after joining their first group, and anyone can
// replay it from Settings → "Watch the app tour".
//
// KEEP THIS IN STEP WITH THE APP: when a feature is added, moved or removed, add, move or drop its step
// here (and mark the thing on screen with ref={spot('…')}). A step whose target isn't on screen (say, no
// pinned message) is skipped automatically, and scripts/tour-check.mjs checks every target still exists.
import type { TabKey } from '../components/Chrome';
import { tr } from '../lib/i18n';

export type TourStep = {
  /** Which tab to show first (the tour switches there). */
  tab?: TabKey;
  /** What to shine the spotlight on (a spot('…') name). No target: the card sits in the middle. */
  target?: string;
  /** 'circle' for small round things like tab icons; otherwise a rounded box. */
  shape?: 'circle' | 'box';
  emoji: string;
  title: string;
  body: string;
};

export const TOUR: TourStep[] = [
  {
    tab: 'today',
    emoji: '🪐',
    title: tr('Welcome to Orbit!'),
    body: tr('Your group’s own little universe. Let me show you around. It takes about a minute, promise.'),
  },

  // Today
  {
    tab: 'today',
    target: 'tab.today',
    shape: 'circle',
    emoji: '🌞',
    title: tr('Today is home base'),
    body: tr('Everything happening in your group today lands here. Tip: swipe left or right to hop between tabs.'),
  },
  {
    tab: 'today',
    target: 'today.checklist',
    emoji: '✅',
    title: tr('Your 3 daily things'),
    body: tr('A photo, the game and the question. Do just one to keep your streak alive. Do all three to show off.'),
  },
  {
    tab: 'today',
    target: 'today.ring',
    emoji: '🪐',
    title: tr('The orbit'),
    body: tr('Everyone’s a planet. Post today’s photo and yours lights up. When the whole group posts, the orbit starts spinning.'),
  },
  {
    tab: 'today',
    target: 'today.post',
    emoji: '📸',
    title: tr('One photo a day'),
    body: tr('Your chai, your commute, your chaos. Friends’ photos stay blurred until you post yours, so no lurking!'),
  },
  {
    tab: 'today',
    target: 'today.game',
    emoji: '🎮',
    title: tr('Game of the day'),
    body: tr('A fresh mini game every morning at 8. Play before midnight to earn points.'),
  },
  {
    tab: 'today',
    target: 'today.question',
    emoji: '💭',
    title: tr('The daily question'),
    body: tr('One question for the whole group. Everyone’s answers show up once you’ve answered. No peeking.'),
  },
  {
    tab: 'today',
    target: 'header.stats',
    emoji: '🔥',
    title: tr('Streak and points'),
    body: tr('Your streak, and your points this week. The leaderboard resets every Monday, so anyone can win.'),
  },
  {
    tab: 'today',
    target: 'header.group',
    emoji: '👥',
    title: tr('Your groups'),
    body: tr('Tap here to switch groups or start a new one. Up to 15 friends in each.'),
  },

  // Chat
  {
    tab: 'chat',
    target: 'tab.chat',
    shape: 'circle',
    emoji: '💬',
    title: tr('Chat'),
    body: tr('Your group chat, with a few superpowers.'),
  },
  {
    tab: 'chat',
    target: 'chat.composer',
    emoji: '➕',
    title: tr('More than messages'),
    body: tr('Tap ＋ for photos and quick polls, 🎙️ for a voice note. Long-press any message to react, reply or pin it.'),
  },
  {
    tab: 'chat',
    target: 'chat.search',
    shape: 'circle',
    emoji: '🔍',
    title: tr('Find anything'),
    body: tr('Search every old message. That address someone sent weeks ago? Found in two seconds.'),
  },

  // Plans
  {
    tab: 'plans',
    target: 'tab.plans',
    shape: 'circle',
    emoji: '📍',
    title: tr('Plans'),
    body: tr('Where plans actually happen, instead of dying in the chat.'),
  },
  {
    tab: 'plans',
    target: 'plans.free',
    emoji: '🗓️',
    title: tr('When is everyone free?'),
    body: tr('Tap the times you’re free this week. Orbit spots when most of the group can make it.'),
  },
  {
    tab: 'plans',
    target: 'plans.propose',
    emoji: '✋',
    title: tr('Propose a plan'),
    body: tr('What, when, where. Friends tap In, Maybe or Out. A plan nobody joins burns after 48 hours, so don’t wait!'),
  },

  // Play
  {
    tab: 'play',
    target: 'tab.play',
    shape: 'circle',
    emoji: '🎲',
    title: tr('Play'),
    body: tr('Games for your group, any time you’re bored.'),
  },
  {
    tab: 'play',
    target: 'play.today',
    emoji: '🏁',
    title: tr('Today’s game, live'),
    body: tr('See who’s played today’s game and who’s slacking.'),
  },
  {
    tab: 'play',
    target: 'play.party',
    emoji: '🎉',
    title: tr('Party games'),
    body: tr('Spy Among Us, Most Likely To and lots more. Start one and everyone gets a ping to join live.'),
  },

  // Us
  {
    tab: 'us',
    target: 'tab.us',
    shape: 'circle',
    emoji: '🫶',
    title: tr('Us'),
    body: tr('Your group’s page.'),
  },
  {
    tab: 'us',
    target: 'us.week',
    emoji: '🏆',
    title: tr('This week’s leaderboard'),
    body: tr('Who’s leading, who’s on a streak. Bragging rights reset every Monday.'),
  },
  {
    tab: 'us',
    target: 'us.wrapped',
    emoji: '🎁',
    title: tr('Group Wrapped'),
    body: tr('Your group’s month in numbers: photos, plans, games and who showed up the most.'),
  },
  {
    tab: 'us',
    target: 'us.shop',
    emoji: '🛍️',
    title: tr('Points shop'),
    body: tr('Spend your points on titles, streak freezes or picking tomorrow’s game.'),
  },
  {
    tab: 'us',
    target: 'us.birthdays',
    emoji: '🎂',
    title: tr('Birthdays'),
    body: tr('Add yours so nobody forgets, and chip in for gifts together.'),
  },
  {
    tab: 'us',
    target: 'us.reminders',
    emoji: '⏰',
    title: tr('Group reminders'),
    body: tr('Exams, rent day, a friend’s big day. Set it once and the whole group gets reminded.'),
  },

  // Settings
  {
    tab: 'us',
    target: 'header.settings',
    shape: 'circle',
    emoji: '⚙️',
    title: tr('Settings'),
    body: tr('Your name, metro stations, invites, notifications and feedback. You can replay this tour from here too.'),
  },

  {
    tab: 'today',
    emoji: '🚀',
    title: tr('You’re in orbit!'),
    body: tr('That’s the tour. Now go post today’s photo and see who’s next.'),
  },
];
