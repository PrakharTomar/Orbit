// What every screen can read and do. Two versions implement it:
// sampleStore (the demo group, used in the web preview) and liveStore (real data from Supabase).
import { ImageSourcePropType } from 'react-native';
import { TodayGame } from '../lib/daily';

export type Member = {
  id: string;
  name: string;
  color: string;
  photo?: ImageSourcePropType; // today's photo, if posted
  postedAt?: string;
  points: number; // this week
  streak: number;
};

export type Message =
  | { id: string; type: 'text'; memberId: string; text: string; time: string }
  | { id: string; type: 'plan'; time: string; planId: string; memberId: string }
  | { id: string; type: 'voice'; time: string; voiceId: string; memberId: string };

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
};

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

export type GroupInfo = { id: string; name: string; inviteCode: string };

export type GameState = {
  game: TodayGame;
  myCells: (string | null)[]; // photo grid games: my 9 squares
  myValue: string | null; // vote or caption games: my entry
  progress: Record<string, number>; // member id -> squares filled (grid) or 1 if played
  results: { memberId: string; value: string }[]; // vote or caption entries, shown after you play
  captionPhoto?: ImageSourcePropType; // the photo for Caption It
};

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

  question: string;
  answer: string | null;
  answers: { memberId: string; text: string }[];
  answerQuestion: (text: string) => Promise<void>;

  messages: Message[];
  sendMessage: (text: string) => Promise<void>;

  voiceSupported: boolean; // false in the web preview
  voiceNotes: VoiceNote[]; // the last 7 days, oldest first
  postVoice: (uri: string, durationMs: number) => Promise<void>;

  plans: Plan[];
  rsvp: (planId: string, value: Rsvp) => Promise<void>;
  proposePlan: (p: { title: string; when: string; where: string }) => Promise<void>;

  reminders: Reminder[];
  addReminder: (r: Omit<Reminder, 'id' | 'setBy'>) => Promise<void>;
};

export const UNKNOWN_MEMBER: Member = { id: 'unknown', name: 'Former member', color: '#D9D3F5', points: 0, streak: 0 };
