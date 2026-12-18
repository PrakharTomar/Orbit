// What every screen can read and do. Two versions implement it:
// sampleStore (the demo group, used in the web preview) and liveStore (real data from Supabase).
import { ImageSourcePropType } from 'react-native';
import { GameId, TodayGame, WeeklyGame } from '../lib/daily';
import { NotifyPrefs } from '../lib/notifyPrefs';
import { tr } from '../lib/i18n';
import type { PartyGameId, PartyState, StepSpec } from '../party/types';

/** The quick row of reactions; "+" opens the full picker, and any emoji works. */
export const REACTIONS: string[] = ['❤️', '😂', '🔥', '😮', '😢', '👏'];
export type Emoji = string;
export type Reaction = { memberId: string; emoji: Emoji };
/** What a chat message replies to: another message, or someone's daily photo. */
export type ReplyRef =
  { kind: 'message'; id: string; memberId: string; text: string } | { kind: 'post'; id: string; memberId: string; photo: ImageSourcePropType | null };

// Titles in the points shop, cheapest first (the database has the same list and prices).
export const TITLES = [
  { name: 'Chai Sommelier', price: 30 },
  { name: 'Night Owl', price: 30 },
  { name: 'Snack Bandit', price: 30 },
  { name: 'Meme Dealer', price: 40 },
  { name: 'Metro Navigator', price: 40 },
  { name: 'Professional Overthinker', price: 50 },
  { name: 'Certified Yapper', price: 50 },
  { name: 'Plan Dodger', price: 50 },
  { name: 'Reply Pending', price: 60 },
  { name: 'Side Quest Specialist', price: 60 },
  { name: 'Ghost Mode', price: 60 },
  { name: 'Last Seen Legend', price: 70 },
  { name: 'Plot Twist', price: 80 },
  { name: 'Night Shift Legend', price: 80 },
  { name: 'Main Character Energy', price: 100 },
  { name: 'Chaos Coordinator', price: 100 },
  { name: 'Delulu CEO', price: 120 },
  { name: 'The Lore Keeper', price: 120 },
  { name: 'Certified Menace', price: 150 },
  { name: 'Unhinged Royalty', price: 180 },
  { name: 'The Final Boss', price: 250 },
] as const;
export const PRICES = { freeze: 60, pick: 100 } as const;
export type ShopItem = 'freeze' | 'title' | 'pick';
/** What something in the points shop costs (a title's own price). */
export function shopPrice(item: ShopItem, arg?: string | null): number {
  if (item === 'title') return TITLES.find((t) => t.name === arg)?.price ?? 0;
  return PRICES[item];
}
/** What you've bought with points, and who picked which upcoming game. */
export type Shop = {
  freezes: number; // unused streak freezes you hold (max 2)
  titles: string[]; // titles you own
  picks: Record<string, { memberId: string; gameId: string }>; // day -> who picked that day's game
};

export type Member = {
  id: string;
  name: string;
  color: string;
  photo?: ImageSourcePropType; // today's photo, if posted
  postId?: string; // today's photo, for reactions and replies
  postedAt?: string;
  points: number; // this week
  total: number; // all time, which is what you can bet with
  streak: number;
  title?: string | null; // a title bought in the points shop
  homeStation?: string | null; // nearest metro station to home
  workStation?: string | null; // nearest metro station to work or college
  upiId?: string | null; // for paying back bill splits
  birthday?: Birthday | null; // day and month only
  role?: 'admin' | 'member';
};

export type Birthday = { month: number; day: number }; // month 1-12

/** A secret gift pool for a friend's birthday. The birthday person never sees it. */
export type GiftPool = {
  id: string;
  forId: string;
  organizerId: string;
  idea: string;
  upiId: string | null;
  chips: { memberId: string; amount: number; paid: boolean }[];
};

/** Today's look back: the group's daily photos from a day like "1 month ago today". */
export type Throwback = {
  label: string;
  day: string;
  photos: { memberId: string; image: ImageSourcePropType }[];
  /** When that day's photos have been cleaned up: the weekly collage of its week (Monday = week). */
  collage?: ImageSourcePropType;
  week?: string;
};

/** "I'm at Hauz Khas, free till 7, come by." Hidden once `until` passes or it's ended. */
export type DropIn = { id: string; memberId: string; place: string; note: string | null; until: number; coming: string[]; cant: string[] };

/** "Need to talk?": a quiet signal only the sender and the chosen friends can see. */
export type TalkKind = 'call' | 'vent' | 'company';
export type TalkReply = 'calling' | 'free' | 'later';
export type TalkSignal = {
  id: string;
  fromId: string;
  kind: TalkKind;
  note: string | null;
  until: number;
  to: { memberId: string; reply: TalkReply | null }[];
};

// `day` is the India-time date the message was sent (YYYY-MM-DD), for the date labels in Chat.
export type Message = { day?: string; at?: string } & (
  | { id: string; type: 'text'; memberId: string; text: string; time: string; pending?: boolean; replyTo?: ReplyRef; edited?: boolean }
  | { id: string; type: 'plan'; time: string; planId: string; memberId: string }
  | { id: string; type: 'voice'; time: string; voiceId: string; memberId: string }
  | { id: string; type: 'pledge'; time: string; pledgeId: string; memberId: string }
  | {
      id: string;
      type: 'photo';
      time: string;
      memberId: string;
      photo: ImageSourcePropType | null;
      caption?: string;
      pending?: boolean;
      replyTo?: ReplyRef;
    }
  | { id: string; type: 'audio'; time: string; memberId: string; url: string | null; durationMs: number; pending?: boolean; replyTo?: ReplyRef; expired?: boolean }
  | { id: string; type: 'round'; time: string; memberId: string; roundId: string }
  | { id: string; type: 'poll'; time: string; memberId: string; pollId: string }
  // Someone finished a photo grid: the daily Photo Bingo / Color Hunt (day) or the weekly Alphabet Hunt (its Monday).
  | { id: string; type: 'grid'; time: string; memberId: string; gameId: string; gameDay: string; photo: ImageSourcePropType | null }
);

/** The message pinned to the top of the chat (one per group). */
export type ChatPin = { messageId: string; pinnedBy: string | null; memberId: string; text: string };
/** A message found by chat search (or shown around one). */
export type FoundMessage = { id: string; memberId: string; text: string; at: string };

/** A quick poll in the chat. votes: who picked which option (by index). */
export type Poll = { id: string; question: string; options: string[]; createdBy: string | null; closed: boolean; votes: Record<string, number> };

/** One week in the Memories page: its collage (and the awards that came with it). In the demo the
 *  collage is drawn on the spot from sample photos instead. */
export type Memory = {
  week: string;
  photo: ImageSourcePropType | null;
  awards: string | null;
  demo?: { photos: CollageJob['photos']; preset: number };
};

/** A live round: a game the group plays together, any time. Its moves are prefixed 'live:<code>:'. */
export type LiveRound = {
  id: string;
  code: string;
  gameId: GameId | PartyGameId;
  status: 'lobby' | 'playing' | 'done';
  startedBy: string | null;
  createdAt: string;
  players: { id: string; doneAt: string | null }[]; // in the order they joined
  entries: GameEntry[]; // this round's moves, with the 'live:<code>:' prefix removed from gameId
};

/** Party games talk to the referee (the database, or a local one in the demo) through this. */
export type PartyApi = {
  load: (roundId: string) => Promise<PartyState | null>;
  /** Calls onChange whenever anything in the session changes. Returns a function that stops watching. */
  watch: (roundId: string, onChange: () => void) => () => void;
  begin: (roundId: string, settings: Record<string, unknown>, first: StepSpec) => Promise<boolean>;
  move: (roundId: string, kind: string, value?: string | null, target?: string | null, num?: number | null) => Promise<boolean>;
  /** Moves the session on. Quiet: returns false if someone else already did, or it isn't time yet. */
  advance: (roundId: string, fromMatch: number, fromStep: number, next: StepSpec) => Promise<boolean>;
  spySetup: (roundId: string, crowd: string | null, odd: string | null, spies: string[] | null) => Promise<boolean>;
};

/** Something the group wants to do together. Ticking it off needs a photo. */
export type BucketItem = {
  id: string;
  title: string;
  createdBy: string | null;
  createdAt: number;
  doneAt: number | null;
  doneBy: string | null;
  photo: ImageSourcePropType | null;
};

export type Prediction = { memberId: string; willHappen: boolean; stake: number };

export type Pledge = {
  id: string;
  memberId: string; // who pledged
  body: string;
  deadline: string; // YYYY-MM-DD, last day to do it
  status: 'open' | 'done' | 'failed';
  createdAt: number;
  predictions: Prediction[];
};

export type FreeSlot = 'lunch' | 'evening';
export type FreeTime = { memberId: string; day: string; slot: FreeSlot };

export type VoiceNote = {
  id: string;
  memberId: string;
  day: string; // YYYY-MM-DD
  durationMs: number;
  url: string | null; // temporary link to play it
  time: string;
};

export type Rsvp = 'in' | 'maybe' | 'out';

export type Plan = {
  id: string;
  title: string;
  when: string;
  where: string;
  captainId: string;
  fuseEndsAt: number;
  createdAt: number;
  needed: number;
  rsvps: Record<string, Rsvp>;
  happensOn?: string | null; // YYYY-MM-DD, when picked from the day chips
  startsAt?: string | null; // HH:MM
  checkins?: Record<string, CheckIn>; // on the day: who's on the way or there
  photos?: { id: string; memberId: string; photo: ImageSourcePropType }[]; // the photo dump
  split?: BillSplit | null;
};

export type CheckIn = 'on_way' | 'arrived';
export type BillSplit = { payerId: string; total: number; upiId: string | null; shares: { memberId: string; amount: number; paid: boolean }[] };
export type NewPlan = { title: string; when: string; where: string; happensOn?: string | null; startsAt?: string | null };

export type PlanStatus = 'open' | 'locked' | 'burned';

export function planStatus(p: Plan, now = Date.now()): PlanStatus {
  const ins = Object.values(p.rsvps).filter((v) => v === 'in').length;
  if (ins >= p.needed) return 'locked';
  return p.fuseEndsAt > now ? 'open' : 'burned';
}

export type Reminder = {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  repeat: 'once' | 'daily' | 'weekly';
  time: string; // HH:MM, 24-hour
  setBy: string;
};

export type GroupInfo = { id: string; name: string; inviteCode: string; startDay?: string; role?: 'admin' | 'member' };

export type Report = {
  id: string;
  reporterId: string;
  kind: 'message' | 'post' | 'member';
  targetId: string;
  reason: string;
  resolved: boolean;
  createdAt: number;
};

/** One row of a game: a photo, a text answer, a voice note, a vote or a guess. */
export type GameEntry = {
  memberId: string;
  gameId: string; // e.g. "same-shot", "same-shot:vote", "hum-it:guess:<memberId>"
  cell: number;
  value: string | null;
  photo: ImageSourcePropType | null; // a signed link in the app, a bundled picture in practice rounds
  audioUrl: string | null;
  day: string;
};

/** A photo from earlier in the week, for Whose Photo?. */
export type PastPhoto = { id: string; ownerId: string; photo: ImageSourcePropType; day: string };

/** How Well Do You Know Me: questions about one featured member, built from their past answers. */
export type Quiz = {
  featuredId: string;
  questions: { day: string; question: string; options: { memberId: string; body: string }[] }[];
};

export type Mission = { targetId: string; task: string };
export type MissionReveal = { memberId: string; targetId: string; task: string; weekStart: string };

export type GameState = {
  game: TodayGame;
  myCells: (ImageSourcePropType | null)[]; // photo grid games: my 9 squares
  myValue: string | null; // vote or caption games: my entry
  progress: Record<string, number>; // member id -> squares filled (grid) or 1 if played
  results: { memberId: string; value: string }[]; // vote or caption entries, shown after you play
  captionPhoto?: ImageSourcePropType; // the photo for Caption It
  entries: GameEntry[]; // today's rows for this game, everyone's
  pastPhotos: PastPhoto[]; // Whose Photo?
  quiz: Quiz | null; // How Well Do You Know Me
  pickedBy?: string; // member who picked today's game in the points shop
};

export type WeeklyState = {
  game: WeeklyGame;
  entries: GameEntry[]; // this week's rows, everyone's
  mission: Mission | null; // Secret Mission: yours
  reveal: MissionReveal[]; // Secret Mission: everyone's, for this week on Sunday or last week otherwise
};

export type PlayInput = {
  gameId: string;
  cell?: number;
  value?: string;
  rows?: { cell: number; value: string }[]; // several text cells at once
  photoUri?: string;
  audio?: { uri: string; ms: number };
  secret?: string; // kept private until friends guess
  toast?: string; // shown on success, e.g. "+10  Same Shot posted!"
};

/** One person's month, for Group Wrapped. */
export type WrappedPerson = {
  memberId: string;
  photos: number;
  bestRun: number; // most days in a row with a photo
  points: number;
  messages: number;
  voiceNotes: number;
  games: number;
  pledgesKept: number;
  answers: number;
};

/** A group's month in numbers. */
export type Wrapped = {
  month: string; // YYYY-MM
  days: number; // days counted so far
  members: number;
  photos: number;
  fullHouseDays: number; // days everyone posted
  bestDay: string | null;
  messages: number;
  voiceNotes: number;
  voiceMs: number;
  plans: number;
  plansLocked: number;
  pledges: number;
  pledgesKept: number;
  games: number;
  people: WrappedPerson[]; // most points first
};

/** Last week's daily photos, for the weekly collage. week is the Monday (YYYY-MM-DD). */
export type CollageJob = { week: string; photos: { memberId: string; day: string; photo: ImageSourcePropType }[] };

export type Toast = { key: number; text: string; kind: 'points' | 'error' } | null;

export type Status = 'loading' | 'signedOut' | 'needsGroup' | 'ready';

export type Store = {
  mode: 'sample' | 'live';
  status: Status;
  busy: boolean;
  toast: Toast;

  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;

  groups: GroupInfo[];
  group: GroupInfo | null;
  switchGroup: (id: string) => void;
  createGroup: (name: string) => Promise<void>;
  joinGroup: (code: string) => Promise<void>;
  leaveGroup: () => Promise<void>;

  today: string;
  members: Member[];
  me: Member;
  captainId: string | null;
  yesterday: ImageSourcePropType[];

  postPhoto: (uri: string) => Promise<void>;

  gameState: GameState;
  fillCell: (index: number, uri: string) => Promise<void>;
  playValue: (value: string) => Promise<void>;
  weekly: WeeklyState;
  playEntry: (input: PlayInput) => Promise<boolean>; // true when saved
  revealed: Record<string, string | null>; // "<game>|<author>|<day>" -> secret, once you may see it
  revealSecret: (gameId: string, authorId: string, day?: string) => Promise<void>; // 'two-truths', 'hum-it', or a live round's 'live:<code>:<game>'; day defaults to today

  /** Attach the picture of your finished grid to its chat card (made off screen by GridPictureMaker). */
  attachGridPicture: (messageId: string, uri: string) => Promise<void>;
  /** Post your finished photo grid to the chat (the last step, after you have looked it over). */
  submitGrid: (gameId: 'color-hunt' | 'photo-bingo' | 'alphabet-hunt') => Promise<boolean>;

  rounds: LiveRound[]; // live rounds from the last two days, newest first
  startRound: (gameId: GameId | PartyGameId) => Promise<string | null>; // the new round's id
  joinRound: (roundId: string) => Promise<void>;
  beginRound: (roundId: string) => Promise<void>;
  finishMyRound: (roundId: string) => Promise<void>;
  endRound: (roundId: string) => Promise<void>;
  liveRound?: LiveRound; // set inside a live round's screen
  party: PartyApi;

  bucket: BucketItem[]; // the group's bucket list, newest first
  addBucketItem: (title: string) => Promise<void>;
  removeBucketItem: (id: string) => Promise<void>;
  completeBucketItem: (id: string, photoUri: string) => Promise<void>;
  practice: boolean; // true inside a practice round

  question: string;
  answer: string | null;
  answers: { memberId: string; text: string }[];
  answerQuestion: (text: string) => Promise<void>;

  messages: Message[];
  /** When each person last had this group's chat open (for "Seen by" and unread counts). */
  seenAt: Record<string, string | null>;
  sendMessage: (text: string, replyTo?: ReplyRef) => Promise<void>;
  /** Change the text of your own message (allowed for 15 minutes after sending). */
  editMessage: (id: string, text: string) => Promise<boolean>;
  sendPhoto: (uri: string, caption?: string, replyTo?: ReplyRef) => Promise<void>;
  sendAudio: (uri: string, durationMs: number, replyTo?: ReplyRef) => Promise<void>;
  reactions: Record<string, Reaction[]>; // "message:<id>" or "post:<id>" -> everyone's reactions
  react: (kind: 'message' | 'post', id: string, emoji: Emoji | null) => Promise<void>; // null removes yours

  voiceSupported: boolean; // false in the web preview
  voiceNotes: VoiceNote[]; // the last 7 days, oldest first
  postVoice: (uri: string, durationMs: number) => Promise<void>;

  plans: Plan[];
  rsvp: (planId: string, value: Rsvp) => Promise<void>;
  proposePlan: (p: NewPlan) => Promise<void>;
  checkIn: (planId: string, status: CheckIn | null) => Promise<void>;
  addPlanPhoto: (planId: string, uri: string) => Promise<void>;
  splitBill: (planId: string, total: number, people: string[], upiId: string) => Promise<boolean>;
  markPaid: (planId: string, memberId: string, paid: boolean) => Promise<void>;
  myUpi: string | null;

  reminders: Reminder[];
  addReminder: (r: Omit<Reminder, 'id' | 'setBy'>) => Promise<void>;
  removeReminder: (id: string) => Promise<void>; // the person who set it, or an admin

  pledges: Pledge[]; // newest first: open ones plus recently settled
  makePledge: (body: string, deadline: string) => Promise<void>;
  predict: (pledgeId: string, willHappen: boolean, stake: number) => Promise<void>;
  resolvePledge: (pledgeId: string, done: boolean) => Promise<void>;

  setStations: (home: string | null, work: string | null) => Promise<void>;
  setName: (name: string) => Promise<boolean>;

  throwback: Throwback | null;

  pin: ChatPin | null;
  pinMessage: (messageId: string) => Promise<void>;
  unpinMessage: () => Promise<void>;
  searchMessages: (query: string) => Promise<FoundMessage[]>;
  messageContext: (messageId: string) => Promise<FoundMessage[]>;
  polls: Record<string, Poll>;
  createPoll: (question: string, options: string[]) => Promise<boolean>;
  votePoll: (pollId: string, option: number | null) => Promise<void>;
  closePoll: (pollId: string) => Promise<void>;
  /** Every weekly collage, newest first (loaded when the Memories page opens). */
  loadMemories: () => Promise<Memory[]>;

  /** The weekly collage: last week's photos if this phone should make the collage now, else null. */
  collageJob: () => Promise<CollageJob | null>;
  /** Posts the finished collage (a picture on the phone) to the chat. */
  postCollage: (job: CollageJob, uri: string, preset: number, caption: string) => Promise<boolean>;

  // Need to talk
  talkSignals: TalkSignal[];
  sendTalk: (people: string[], kind: TalkKind, note: string) => Promise<boolean>;
  replyTalk: (id: string, reply: TalkReply) => Promise<void>;
  endTalk: (id: string) => Promise<void>;

  // Drop-ins
  dropIns: DropIn[];
  startDropIn: (place: string, note: string, minutes: number) => Promise<boolean>;
  endDropIn: (id: string) => Promise<void>;
  replyDropIn: (id: string, coming: boolean) => Promise<void>;

  // Birthdays
  setBirthday: (b: Birthday | null) => Promise<void>;
  giftPools: GiftPool[];
  startGiftPool: (forId: string, idea: string, upiId: string) => Promise<boolean>;
  chipIn: (poolId: string, amount: number) => Promise<void>;
  markChipPaid: (poolId: string, memberId: string, paid: boolean) => Promise<void>;

  // Group admin and safety
  isAdmin: boolean;
  renameGroup: (name: string) => Promise<void>;
  resetInvite: () => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  makeAdmin: (memberId: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  /** You're looking at the chat: resets the unread count in the group's notification and clears it. */
  markChatSeen: (now?: boolean) => void; // now: tell the server straight away (leaving the chat)
  /** People typing in the chat right now (not you). */
  typing: string[];
  /** Tell the group you're typing (call it as you type; it's throttled). */
  sendTyping: () => void;
  blocked: string[]; // people you've blocked: their messages and photos are hidden
  block: (memberId: string, on: boolean) => Promise<void>;
  report: (kind: Report['kind'], targetId: string, reason: string) => Promise<void>;
  reports: Report[]; // admins: reports in this group
  resolveReport: (id: string) => Promise<void>;

  notifyPrefs: NotifyPrefs;
  setNotifyPrefs: (p: NotifyPrefs) => Promise<void>;

  shop: Shop;
  buy: (item: ShopItem, arg?: string) => Promise<boolean>; // true when bought
  setTitle: (title: string | null) => Promise<void>;

  loadWrapped: (day: string) => Promise<Wrapped | null>; // the month that day falls in

  freeTimes: FreeTime[]; // this week, everyone
  toggleFree: (day: string, slot: FreeSlot) => Promise<void>;
};

export const UNKNOWN_MEMBER: Member = { id: 'unknown', name: tr('Former member'), color: '#D9D3F5', points: 0, total: 0, streak: 0 };
