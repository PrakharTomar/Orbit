// The demo group. Used by the web preview, and by the app until the backend is connected.
// Everything happens on this device only.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  initialFreeTimes,
  initialMembers,
  initialSeen,
  initialMessages,
  initialPlans,
  initialPledges,
  initialReactions,
  initialReminders,
  initialPolls,
  ME,
  photos,
  SAMPLE_GROUP,
  sampleAnswers,
  yesterdayCollage,
} from '../data/sample';
import { sampleWrapped } from '../data/sampleWrapped';
import { sampleEntries, sampleMission, samplePastPhotos, sampleQuiz, sampleReveal, sampleSecrets } from '../data/sampleGames';
import { dayNumber, todayIST, weekdayIndex } from '../lib/dates';
import { addDays, gameOfTheDay, GameId, questionOfTheDay, weeklyGame, WeeklyGameId } from '../lib/daily';
import { Platform } from 'react-native';
import { birthdayIn } from '../lib/birthdays';
import {
  DropIn,
  TalkSignal,
  FreeTime,
  GameEntry,
  LiveRound,
  BucketItem,
  GiftPool,
  shopPrice,
  Reaction,
  Shop,
  Member,
  Message,
  Plan,
  Pledge,
  PlayInput,
  Reminder,
  Rsvp,
  Status,
  Store,
  Toast,
  Poll,
} from './types';
import { StoreHost } from './context';
import { deriveGame } from './gameDerive';
import { DEFAULT_PREFS, NotifyPrefs } from '../lib/notifyPrefs';
import { tr } from '../lib/i18n';
import { LocalSession } from '../party/local';
import { botMove } from '../party/bots';
import type { PartyGameId } from '../party/types';

function timeNow() {
  const d = new Date();
  const h = d.getHours();
  return `${h % 12 || 12}:${d.getMinutes().toString().padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/**
 * practice: a practice round of one game, opened from the games library. It starts signed in,
 * nothing leaves the phone and no points are given.
 */
/** One line for a demo message (pins, search). */
function demoLine(m: Message): string {
  if (m.type === 'text') return m.text;
  if (m.type === 'photo') return m.caption ? `📷 ${m.caption}` : tr('📷 Photo');
  if (m.type === 'audio' || m.type === 'voice') return tr('🎙️ Voice note');
  if (m.type === 'plan') return tr('📍 A plan');
  if (m.type === 'poll') return tr('📊 A poll');
  return '';
}

export function SampleStoreProvider({ children, practice }: { children: React.ReactNode; practice?: { game?: GameId; weekly?: WeeklyGameId } }) {
  const today = todayIST();
  const isPractice = !!practice;
  const [status, setStatus] = useState<Status>(isPractice ? 'ready' : 'signedOut');
  // Sample birthdays: Kabir's is today, Riya's is in 5 days (with a gift pool going), Zoya's in a few weeks.
  // Demo only: after you send a message, Riya "types" for a moment and then has seen it.
  const [typing, setTyping] = useState<string[]>([]);
  // Demo live rounds: friends join a moment after you start, and finish a moment after you.
  type DemoRound = Omit<LiveRound, 'entries'>;
  const [demoRounds, setDemoRounds] = useState<DemoRound[]>([]);
  const patchRound = (id: string, f: (r: DemoRound) => DemoRound) => setDemoRounds((rs) => rs.map((r) => (r.id === id ? f(r) : r)));
  const demoRoundsRef = useRef(demoRounds);
  demoRoundsRef.current = demoRounds;
  // Demo party games: a local referee per round (same rules as the database), with pretend friends.
  const partySessions = useRef(new Map<string, LocalSession>());
  const partyWatchers = useRef(new Map<string, Set<() => void>>());
  const botPlans = useRef(new Set<string>());
  const notifyParty = useRef((rid: string) => {
    partyWatchers.current.get(rid)?.forEach((f) => f());
    const s = partySessions.current.get(rid);
    if (!s || s.round.status !== 'playing') return;
    for (const bot of s.players.filter((p) => p !== ME)) {
      const key = `${rid}|${s.round.version}|${bot}`;
      if (botPlans.current.has(key) || !botMove(s, bot)) continue;
      botPlans.current.add(key);
      setTimeout(
        () => {
          try {
            botMove(s, bot)?.();
          } catch {
            // the step moved on meanwhile
          }
          notifyParty.current(rid);
        },
        900 + Math.random() * 2400
      );
    }
  });
  const [bucket, setBucket] = useState<BucketItem[]>(() => [
    {
      id: 'b1',
      title: 'Sunrise at Sunset Point, Mount Abu',
      createdBy: 'riya',
      createdAt: Date.now() - 9 * 86400_000,
      doneAt: null,
      doneBy: null,
      photo: null,
    },
    {
      id: 'b2',
      title: 'Paranthe Wali Gali at midnight',
      createdBy: 'kabir',
      createdAt: Date.now() - 20 * 86400_000,
      doneAt: Date.now() - 3 * 86400_000,
      doneBy: 'zoya',
      photo: yesterdayCollage[0],
    },
    {
      id: 'b3',
      title: 'A road trip to Rishikesh, all of us',
      createdBy: ME,
      createdAt: Date.now() - 30 * 86400_000,
      doneAt: null,
      doneBy: null,
      photo: null,
    },
  ]);
  const [seenAt, setSeenAt] = useState<Record<string, string | null>>(initialSeen);
  const [members, setMembers] = useState<Member[]>(() => {
    const bdays: Record<string, number> = { kabir: 0, riya: 5, zoya: 23, dev: 140 };
    return initialMembers.map((m) => (m.id in bdays ? { ...m, birthday: birthdayIn(bdays[m.id], todayIST()) } : m));
  });
  const [talkSignals, setTalkSignals] = useState<TalkSignal[]>(() => [
    {
      id: 'talk-dev',
      fromId: 'dev',
      kind: 'company',
      note: 'Exam stress. Chai later?',
      until: Date.now() + 5 * 3600_000,
      to: [
        { memberId: ME, reply: null },
        { memberId: 'riya', reply: 'free' },
      ],
    },
  ]);
  const [dropIns, setDropIns] = useState<DropIn[]>(() => [
    {
      id: 'drop-zoya',
      memberId: 'zoya',
      place: 'Hauz Khas Village',
      note: 'Got a table at the lake café',
      until: Date.now() + 100 * 60_000,
      coming: ['kabir'],
      cant: [],
    },
  ]);
  const [giftPools, setGiftPools] = useState<GiftPool[]>([
    {
      id: 'pool-riya',
      forId: 'riya',
      organizerId: 'kabir',
      idea: 'Coldplay tickets (the good seats)',
      upiId: 'kabir@okaxis',
      chips: [
        { memberId: 'kabir', amount: 800, paid: true },
        { memberId: 'zoya', amount: 500, paid: false },
      ],
    },
  ]);
  const game = useMemo(() => gameOfTheDay(SAMPLE_GROUP.id, today, undefined, practice?.game ?? (process.env.EXPO_PUBLIC_FULL_GRID ? 'photo-bingo' : undefined)), [today, practice?.game]);
  const week = useMemo(() => weeklyGame(today, practice?.weekly ?? (process.env.EXPO_PUBLIC_FULL_GRID ? 'alphabet-hunt' : undefined)), [today, practice?.weekly]);
  const seeds = useMemo(() => sampleEntries(today, week.weekStart), [today, week.weekStart]);
  const [entries, setEntries] = useState<GameEntry[]>(seeds.today);
  const [weekEntries, setWeekEntries] = useState<GameEntry[]>(seeds.week);
  const [secrets, setSecrets] = useState<Record<string, string>>(sampleSecrets);
  const [revealed, setRevealed] = useState<Record<string, string | null>>({});
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>(initialReactions);
  const [myUpi, setMyUpi] = useState<string | null>(null);
  const [notifyPrefs, setNotifyPrefs] = useState<NotifyPrefs>(DEFAULT_PREFS);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [shop, setShop] = useState<Shop>({ freezes: 1, titles: [], picks: {} });
  const [answer, setAnswer] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [polls, setPolls] = useState<Record<string, Poll>>(initialPolls);
  const [pinId, setPinId] = useState<string | null>('m5'); // the demo starts with Kabir's plan message pinned
  const [madeCollage, setMadeCollage] = useState<string | null>(null); // the emulator test's collage
  const voteAs = (pollId: string, memberId: string, option: number | null) =>
    setPolls((ps) => {
      const p = ps[pollId];
      if (!p || p.closed) return ps;
      const votes = { ...p.votes };
      if (option === null) delete votes[memberId];
      else votes[memberId] = option;
      return { ...ps, [pollId]: { ...p, votes } };
    });
  const [plans, setPlans] = useState<Plan[]>(() => initialPlans(Date.now()));
  const [reminders, setReminders] = useState<Reminder[]>(initialReminders);
  const [pledges, setPledges] = useState<Pledge[]>(() => initialPledges(Date.now()));
  const [freeTimes, setFreeTimes] = useState<FreeTime[]>(initialFreeTimes);
  const [toast, setToast] = useState<Toast>(null);
  const key = useRef(0);
  const collageMade = useRef(false);

  const celebrate = useCallback(
    (points: number, text: string) => {
      key.current += 1;
      if (isPractice) {
        setToast({ key: key.current, text: tr('Nice! Practice rounds don’t give points.'), kind: 'points' });
        return;
      }
      setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, points: m.points + points, total: m.total + points } : m)));
      setToast({ key: key.current, text: `+${points}  ${text}`, kind: 'points' });
    },
    [isPractice]
  );

  /** Runs a demo referee call; shows its complaint (e.g. "Time's up") as a toast. */
  const demoTry = (fn: () => void): boolean => {
    try {
      fn();
      return true;
    } catch (e) {
      key.current += 1;
      setToast({ key: key.current, text: tr(e instanceof Error ? e.message : String(e)), kind: 'error' });
      return false;
    }
  };

  const playEntry = useCallback(
    async (input: PlayInput) => {
      const made: GameEntry[] = input.rows
        ? input.rows.map((r) => ({ memberId: ME, gameId: input.gameId, cell: r.cell, value: r.value, photo: null, audioUrl: null, day: today }))
        : [
            {
              memberId: ME,
              gameId: input.gameId,
              cell: input.cell ?? 0,
              value: input.audio ? input.audio.uri : (input.value ?? null),
              photo: input.photoUri ? { uri: input.photoUri } : null,
              audioUrl: input.audio?.uri ?? null,
              day: today,
            },
          ];
      const merge = (list: GameEntry[]) => [
        ...list.filter((e) => !made.some((m) => m.memberId === e.memberId && m.gameId === e.gameId && m.cell === e.cell && m.day === e.day)),
        ...made,
      ];
      if (input.gameId.startsWith(week.id)) setWeekEntries(merge);
      else setEntries(merge);
      if (input.secret) setSecrets((s) => ({ ...s, [`${input.gameId}|${ME}`]: input.secret! }));
      if (input.toast) {
        const m = input.toast.match(/^\+(\d+)\s+(.*)$/);
        if (m) celebrate(Number(m[1]), m[2]);
      }
      return true;
    },
    [today, week.id, celebrate]
  );

  const postPhoto = useCallback(
    async (uri: string) => {
      const first = !members.find((m) => m.id === ME)?.photo;
      setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, photo: { uri }, postedAt: timeNow(), streak: first ? m.streak + 1 : m.streak } : m)));
      if (first) celebrate(10, tr('Photo posted. Streak saved!'));
    },
    [members, celebrate]
  );

  const store = useMemo<Store>(() => {
    const { myCells, myValue, progress, results } = deriveGame(game, entries, ME);

    return {
      mode: 'sample',
      status,
      busy: false,
      toast,
      signIn: async () => setStatus('ready'),
      signOut: async () => setStatus('signedOut'),
      deleteAccount: async () => setStatus('signedOut'),
      groups: [SAMPLE_GROUP],
      group: SAMPLE_GROUP,
      switchGroup: () => {},
      createGroup: async () => setStatus('ready'),
      joinGroup: async () => setStatus('ready'),
      leaveGroup: async () => setStatus('needsGroup'),
      today,
      members,
      seenAt,
      me: members.find((m) => m.id === ME)!,
      captainId: 'kabir',
      yesterday: yesterdayCollage,
      postPhoto,
      gameState: {
        game,
        myCells,
        myValue,
        progress,
        results,
        captionPhoto: yesterdayCollage[dayNumber(today) % yesterdayCollage.length],
        entries,
        pastPhotos: samplePastPhotos(),
        quiz: sampleQuiz(),
      },
      fillCell: async (index, uri) => {
        const had = myCells[index];
        const before = myCells.filter(Boolean).length;
        await playEntry({ gameId: game.id, cell: index, photoUri: uri, toast: before === 8 && !had ? tr('+10  {0} done!', game.name) : undefined });
      },
      playValue: async (value) => {
        await playEntry({
          gameId: game.id,
          value,
          toast: myValue ? undefined : game.id === 'most-likely' ? tr('+10  Vote in!') : tr('+10  Caption in!'),
        });
      },
      weekly: {
        game: week,
        entries: weekEntries,
        mission: sampleMission,
        reveal: sampleReveal(weekdayIndex(today) === 0 ? week.weekStart : addDays(week.weekStart, -7)),
      },
      playEntry,
      revealed,
      revealSecret: async (gameId, authorId, day) => {
        setRevealed((r) => ({ ...r, [`${gameId}|${authorId}|${day ?? today}`]: secrets[`${gameId}|${authorId}`] ?? null }));
      },
      practice: isPractice,
      submitGrid: async (gameId) => {
        const gameDay = gameId === 'alphabet-hunt' ? week.weekStart : today;
        setMessages((ms) =>
          ms.some((m) => m.type === 'grid' && m.memberId === ME && m.gameId === gameId && m.gameDay === gameDay)
            ? ms
            : [...ms, { id: `g${Date.now()}`, type: 'grid', memberId: ME, gameId, gameDay, photo: null, time: timeNow(), day: todayIST(), at: new Date().toISOString() }]
        );
        return true;
      },
      attachGridPicture: async (messageId, uri) => {
        setMessages((ms) => ms.map((m) => (m.id === messageId && m.type === 'grid' ? { ...m, photo: { uri } } : m)));
      },
      rounds: demoRounds.map((r) => ({
        ...r,
        entries: entries
          .filter((e) => e.gameId.startsWith(`live:${r.code}:`))
          .map((e) => ({ ...e, gameId: e.gameId.slice(`live:${r.code}:`.length) })),
      })),
      startRound: async (gameId) => {
        const id = `round-${Date.now()}`;
        const code = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
        const at = new Date().toISOString();
        setDemoRounds((rs) => [{ id, code, gameId, status: 'lobby', startedBy: ME, createdAt: at, players: [{ id: ME, doneAt: null }] }, ...rs]);
        setMessages((ms) => [...ms, { id: `g${Date.now()}`, type: 'round', memberId: ME, roundId: id, time: timeNow(), day: todayIST(), at }]);
        setTimeout(() => patchRound(id, (r) => ({ ...r, players: [...r.players, { id: 'riya', doneAt: null }] })), 1200);
        setTimeout(() => patchRound(id, (r) => ({ ...r, players: [...r.players, { id: 'kabir', doneAt: null }] })), 2400);
        setTimeout(() => patchRound(id, (r) => (r.status === 'lobby' ? { ...r, players: [...r.players, { id: 'zoya', doneAt: null }] } : r)), 3600);
        return id;
      },
      joinRound: async (rid) =>
        patchRound(rid, (r) => (r.players.some((p) => p.id === ME) ? r : { ...r, players: [...r.players, { id: ME, doneAt: null }] })),
      beginRound: async (rid) => {
        const r = demoRounds.find((x) => x.id === rid);
        if (r && r.players.length < 2) {
          key.current += 1;
          setToast({ key: key.current, text: tr('Wait for at least one friend to join'), kind: 'error' });
          return;
        }
        patchRound(rid, (x) => ({ ...x, status: 'playing' }));
        // In the demo, Zoya plays her part a moment later, so the results show more than just yours.
        if (r && !isPractice)
          setTimeout(() => {
            const g = `live:${r.code}:${r.gameId}`;
            const row = (gameId: string, cell: number, value: string | null, photo: GameEntry['photo'] = null): GameEntry => ({
              memberId: 'zoya',
              gameId,
              cell,
              value,
              photo,
              audioUrl: null,
              day: today,
            });
            const pics = Object.values(photos);
            let add: GameEntry[] = [];
            if (['color-hunt', 'photo-bingo', 'alphabet-live'].includes(r.gameId))
              add = Array.from({ length: 7 }, (_, i) => row(g, i, null, pics[(i * 3) % pics.length]));
            else if (r.gameId === 'caption-it') add = [row(g, 0, 'When the chai hits different ☕'), row(`${g}:vote`, 0, ME)];
            else if (r.gameId === 'same-shot') add = [row(g, 0, null, photos.sunset), row(`${g}:vote`, 0, ME)];
            else if (r.gameId === 'two-truths') {
              add = ['I have met a cricketer', 'I can’t swim', 'I ate 30 momos once'].map((l, i) => row(g, i, l));
              setSecrets((x) => ({ ...x, [`${g}|zoya`]: '1' }));
            }
            if (add.length) setEntries((es) => [...es, ...add]);
          }, 1200);
      },
      finishMyRound: async (rid) => {
        patchRound(rid, (r) => ({ ...r, players: r.players.map((p) => (p.id === ME ? { ...p, doneAt: new Date().toISOString() } : p)) }));
        setTimeout(
          () =>
            patchRound(rid, (r) => ({
              ...r,
              status: 'done',
              players: r.players.map((p) => ({ ...p, doneAt: p.doneAt ?? new Date().toISOString() })),
            })),
          1500
        );
      },
      endRound: async (rid) => {
        patchRound(rid, (r) => ({ ...r, status: 'done' }));
        partySessions.current.get(rid)?.end();
        notifyParty.current(rid);
      },
      party: {
        load: async (rid) => {
          const s = partySessions.current.get(rid);
          if (s) return s.state(ME);
          const r = demoRoundsRef.current.find((x) => x.id === rid);
          if (!r) return null;
          return {
            round: { status: r.status, settings: {}, match: 0, step: 0, kind: null, users: [], turn: null, data: {}, endsAt: null, version: 0 },
            moves: [],
            words: [],
            prompt: null,
            clockOffset: 0,
          };
        },
        watch: (rid, onChange) => {
          const set = partyWatchers.current.get(rid) ?? new Set();
          set.add(onChange);
          partyWatchers.current.set(rid, set);
          return () => set.delete(onChange);
        },
        begin: async (rid, settings, first) => {
          const r = demoRoundsRef.current.find((x) => x.id === rid);
          if (!r) return false;
          const s = new LocalSession(
            r.gameId as PartyGameId,
            r.code,
            ME,
            r.players.map((p) => p.id)
          );
          if (!demoTry(() => s.begin(ME, settings, first))) return false;
          partySessions.current.set(rid, s);
          patchRound(rid, (x) => ({ ...x, status: 'playing' }));
          notifyParty.current(rid);
          return true;
        },
        move: async (rid, kind, value = null, target = null, num = null) => {
          const s = partySessions.current.get(rid);
          const ok = !!s && demoTry(() => s.move(ME, kind, value, target, num));
          notifyParty.current(rid);
          return ok;
        },
        advance: async (rid, fm, fs, next) => {
          const s = partySessions.current.get(rid);
          let ok = false;
          try {
            ok = !!s && s.advance(ME, fm, fs, next);
          } catch {
            ok = false;
          }
          notifyParty.current(rid);
          return ok;
        },
        spySetup: async (rid, crowd, odd, spies) => {
          const s = partySessions.current.get(rid);
          const ok = !!s && demoTry(() => s.spySetup(ME, crowd, odd, spies));
          notifyParty.current(rid);
          return ok;
        },
      },
      pin: (() => {
        const m = messages.find((x) => x.id === pinId);
        return m ? { messageId: m.id, pinnedBy: 'zoya', memberId: m.memberId, text: demoLine(m) } : null;
      })(),
      pinMessage: async (id) => {
        setPinId(id);
        key.current += 1;
        setToast({ key: key.current, text: tr('📌 Pinned to the top of the chat'), kind: 'points' });
      },
      unpinMessage: async () => setPinId(null),
      searchMessages: async (q) => {
        const words = q.trim().toLowerCase();
        if (words.length < 2) return [];
        return messages
          .filter((m) => (m.type === 'text' || m.type === 'photo') && demoLine(m).toLowerCase().includes(words))
          .reverse()
          .map((m) => ({ id: m.id, memberId: m.memberId, text: demoLine(m), at: m.at ?? '' }));
      },
      messageContext: async (id) => {
        const i = messages.findIndex((m) => m.id === id);
        if (i < 0) return [];
        return messages.slice(Math.max(0, i - 4), i + 5).map((m) => ({ id: m.id, memberId: m.memberId, text: demoLine(m), at: m.at ?? '' }));
      },
      polls,
      createPoll: async (question, options) => {
        const id = `poll${Date.now()}`;
        setPolls((ps) => ({ ...ps, [id]: { id, question, options, createdBy: ME, closed: false, votes: {} } }));
        setMessages((ms) => [
          ...ms,
          { id: `m${Date.now()}`, type: 'poll', pollId: id, memberId: ME, time: timeNow(), day: todayIST(), at: new Date().toISOString() },
        ]);
        if (!isPractice) {
          // A couple of friends vote a moment later.
          setTimeout(() => voteAs(id, 'riya', 0), 1500);
          setTimeout(() => voteAs(id, 'kabir', options.length - 1), 2600);
        }
        return true;
      },
      votePoll: async (pollId, option) => voteAs(pollId, ME, option),
      closePoll: async (pollId) => setPolls((ps) => (ps[pollId] ? { ...ps, [pollId]: { ...ps[pollId], closed: true } } : ps)),
      loadMemories: async () => {
        // The demo draws a few past weeks from the sample photos (and shows the emulator's real collage).
        const monday = addDays(today, -((weekdayIndex(today) + 6) % 7));
        const pics = Object.values(photos);
        const ids = members.map((m) => m.id);
        const demo = (weeksAgo: number, n: number) => {
          const week = addDays(monday, -7 * weeksAgo);
          return {
            week,
            photo: null,
            awards:
              weeksAgo === 1
                ? '🏅 Last week’s awards\n📸 Photo of the week: Riya (5 reactions)\n🔥 Every single day: Kabir (7/7 days)\n🏆 Top scorer: Zoya (140 pts)'
                : null,
            demo: {
              preset: (weeksAgo * 7) % 24,
              photos: Array.from({ length: n }, (_, i) => ({
                memberId: ids[(i + weeksAgo) % ids.length],
                day: addDays(week, i % 7),
                photo: pics[(i + weeksAgo) % pics.length],
              })),
            },
          };
        };
        const list = [demo(1, 18), demo(2, 9), demo(3, 26), demo(4, 14), demo(5, 6)];
        return madeCollage ? [{ week: list[0].week, photo: { uri: madeCollage }, awards: list[0].awards }, ...list.slice(1)] : list;
      },
      bucket,
      addBucketItem: async (title) => {
        setBucket((b) => [
          { id: `b${Date.now()}`, title: title.trim(), createdBy: ME, createdAt: Date.now(), doneAt: null, doneBy: null, photo: null },
          ...b,
        ]);
      },
      removeBucketItem: async (id) => setBucket((b) => b.filter((x) => x.id !== id)),
      completeBucketItem: async (id, photoUri) => {
        const item = bucket.find((x) => x.id === id);
        setBucket((b) => b.map((x) => (x.id === id ? { ...x, doneAt: Date.now(), doneBy: ME, photo: { uri: photoUri } } : x)));
        if (item) {
          setMessages((ms) => [
            ...ms,
            {
              id: `p${Date.now()}`,
              type: 'photo',
              memberId: ME,
              photo: { uri: photoUri },
              caption: tr('✅ Bucket list: {0}', item.title),
              time: timeNow(),
              day: todayIST(),
              at: new Date().toISOString(),
            },
          ]);
        }
        key.current += 1;
        setToast({ key: key.current, text: tr('Ticked off! The photo is in the chat too.'), kind: 'points' });
      },
      question: questionOfTheDay(SAMPLE_GROUP.id, today),
      answer,
      answers: answer === null ? [] : [{ memberId: ME, text: answer }, ...sampleAnswers],
      answerQuestion: async (text) => {
        setAnswer(text);
        celebrate(5, tr('Answer in. Here’s what everyone said.'));
      },
      voiceSupported: Platform.OS !== 'web',
      voiceNotes: [],
      postVoice: async () => {},
      messages: messages.filter((m) => !(m.type !== 'plan' && m.type !== 'pledge' && blocked.includes(m.memberId))),
      sendPhoto: async (uri, caption, replyTo) => {
        const at = new Date().toISOString();
        setMessages((ms) => [
          ...ms,
          { id: `p${Date.now()}`, type: 'photo', memberId: ME, photo: { uri }, caption, time: timeNow(), day: todayIST(), at, replyTo },
        ]);
      },
      sendAudio: async (uri, durationMs, replyTo) => {
        const at = new Date().toISOString();
        setMessages((ms) => [
          ...ms,
          { id: `a${Date.now()}`, type: 'audio', memberId: ME, url: uri, durationMs, time: timeNow(), day: todayIST(), at, replyTo },
        ]);
      },
      sendMessage: async (text, replyTo) => {
        const at = new Date().toISOString();
        setMessages((ms) => [...ms, { id: `m${Date.now()}`, type: 'text', memberId: ME, text, time: timeNow(), day: todayIST(), at, replyTo }]);
        if (!isPractice) {
          setTimeout(() => setTyping(['riya']), 600);
          setTimeout(() => {
            setTyping([]);
            setSeenAt((s) => ({ ...s, riya: new Date().toISOString() }));
          }, 2600);
          setTimeout(() => {
            const now = new Date();
            setMessages((ms) => [
              ...ms,
              { id: `r${now.getTime()}`, type: 'text', memberId: 'riya', text: 'Haha 😂', time: timeNow(), day: todayIST(), at: now.toISOString() },
            ]);
          }, 3400);
        }
      },
      editMessage: async (id, text) => {
        const t = text.trim();
        if (!t) return false;
        setMessages((ms) => ms.map((m) => (m.id === id && m.type === 'text' && m.text !== t ? { ...m, text: t, edited: true } : m)));
        return true;
      },
      shop,
      buy: async (item, arg) => {
        const me = members.find((m) => m.id === ME)!;
        key.current += 1;
        const price = shopPrice(item, arg);
        if (me.total < price) {
          setToast({ key: key.current, text: tr('You need {0} points (you have {1})', price, me.total), kind: 'error' });
          return false;
        }
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, total: m.total - price, title: item === 'title' ? arg : m.title } : m)));
        setShop((s) =>
          item === 'freeze'
            ? { ...s, freezes: s.freezes + 1 }
            : item === 'title'
              ? { ...s, titles: [...s.titles, arg!] }
              : { ...s, picks: { ...s.picks, [addDays(today, 1)]: { memberId: ME, gameId: arg! } } }
        );
        setToast({
          key: key.current,
          text:
            item === 'freeze'
              ? tr('Streak freeze ready ❄️')
              : item === 'title'
                ? tr('You’re now “{0}”', arg)
                : tr('Tomorrow’s game is yours to pick. Done!'),
          kind: 'points',
        });
        return true;
      },
      setTitle: async (title) => setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, title } : m))),
      reactions,
      react: async (kind, id, emoji) => {
        const key = `${kind}:${id}`;
        setReactions((all) => {
          const list = (all[key] ?? []).filter((r) => r.memberId !== ME);
          return { ...all, [key]: emoji ? [...list, { memberId: ME, emoji }] : list };
        });
      },
      plans,
      rsvp: async (planId: string, value: Rsvp) => {
        setPlans((ps) => ps.map((p) => (p.id === planId ? { ...p, rsvps: { ...p.rsvps, [ME]: value } } : p)));
      },
      proposePlan: async (p) => {
        const id = `p${Date.now()}`;
        const now = Date.now();
        setPlans((ps) => [{ id, ...p, captainId: ME, fuseEndsAt: now + 48 * 3600 * 1000, createdAt: now, needed: 4, rsvps: { [ME]: 'in' } }, ...ps]);
        setMessages((ms) => [...ms, { id: `m${now}`, type: 'plan', planId: id, memberId: ME, time: timeNow(), day: todayIST() }]);
      },
      checkIn: async (planId, status) => {
        setPlans((ps) =>
          ps.map((p) => {
            if (p.id !== planId) return p;
            const checkins = { ...(p.checkins ?? {}) };
            if (status) checkins[ME] = status;
            else delete checkins[ME];
            return { ...p, checkins };
          })
        );
      },
      addPlanPhoto: async (planId, uri) => {
        setPlans((ps) =>
          ps.map((p) => (p.id === planId ? { ...p, photos: [...(p.photos ?? []), { id: `ph${Date.now()}`, memberId: ME, photo: { uri } }] } : p))
        );
      },
      splitBill: async (planId, total, people, upiId) => {
        const everyone = [...new Set([ME, ...people])];
        const each = Math.round((total / everyone.length) * 100) / 100;
        setPlans((ps) =>
          ps.map((p) =>
            p.id === planId
              ? {
                  ...p,
                  split: { payerId: ME, total, upiId: upiId || null, shares: everyone.map((m) => ({ memberId: m, amount: each, paid: m === ME })) },
                }
              : p
          )
        );
        if (upiId) setMyUpi(upiId);
        return true;
      },
      markPaid: async (planId, memberId, paid) => {
        setPlans((ps) =>
          ps.map((p) =>
            p.id === planId && p.split
              ? { ...p, split: { ...p.split, shares: p.split.shares.map((s) => (s.memberId === memberId ? { ...s, paid } : s)) } }
              : p
          )
        );
      },
      myUpi,
      isAdmin: true,
      renameGroup: async () => {},
      resetInvite: async () => {},
      removeMember: async (id) => setMembers((ms) => ms.filter((m) => m.id !== id)),
      makeAdmin: async (id) => setMembers((ms) => ms.map((m) => (m.id === id ? { ...m, role: 'admin' } : m))),
      markChatSeen: () => setSeenAt((s) => ({ ...s, [ME]: new Date().toISOString() })),
      typing,
      sendTyping: () => {},
      deleteMessage: async (id) => setMessages((ms) => ms.filter((m) => m.id !== id)),
      blocked,
      block: async (id, on) => setBlocked((b) => (on ? [...b, id] : b.filter((x) => x !== id))),
      report: async () => {
        key.current += 1;
        setToast({ key: key.current, text: tr('Thanks. The group admins have been told.'), kind: 'points' });
      },
      reports: [],
      resolveReport: async () => {},
      notifyPrefs,
      setNotifyPrefs: async (p) => setNotifyPrefs(p),
      reminders,
      addReminder: async (r) => {
        setReminders((rs) => [...rs, { ...r, id: `r${Date.now()}`, setBy: ME }].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      },
      removeReminder: async (id) => setReminders((rs) => rs.filter((r) => r.id !== id)),
      pledges,
      makePledge: async (body, deadline) => {
        const now = Date.now();
        const id = `pl${now}`;
        setPledges((ps) => [{ id, memberId: ME, body, deadline, status: 'open', createdAt: now, predictions: [] }, ...ps]);
        setMessages((ms) => [...ms, { id: `m${now}`, type: 'pledge', pledgeId: id, memberId: ME, time: timeNow(), day: todayIST() }]);
      },
      predict: async (pledgeId, willHappen, stake) => {
        setPledges((ps) => ps.map((p) => (p.id === pledgeId ? { ...p, predictions: [...p.predictions, { memberId: ME, willHappen, stake }] } : p)));
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, points: m.points - stake, total: m.total - stake } : m)));
      },
      resolvePledge: async (pledgeId, done) => {
        setPledges((ps) => ps.map((p) => (p.id === pledgeId ? { ...p, status: done ? 'done' : 'failed' } : p)));
        if (done) celebrate(25, tr('Pledge kept!'));
      },
      loadWrapped: async (day) => sampleWrapped(day, members),
      setBirthday: async (b) => {
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, birthday: b } : m)));
        key.current += 1;
        setToast({ key: key.current, text: b ? tr('Birthday saved 🎂') : tr('Birthday removed'), kind: 'points' });
      },
      // The preview always shows a throwback, so the card can be seen before a group is a month old.
      throwback: {
        label: '1 month ago today',
        day: addDays(today, -30),
        photos: [
          { memberId: 'riya', image: photos.momos },
          { memberId: 'kabir', image: photos.cricket },
          { memberId: 'zoya', image: photos.sunset },
          { memberId: 'dev', image: photos.night },
        ],
      },
      // The emulator test app makes a demo collage once per launch (to test the real maker).
      collageJob: async () => {
        if (Platform.OS === 'web' || process.env.EXPO_PUBLIC_SAMPLE_APP !== '1' || isPractice || collageMade.current) return null;
        collageMade.current = true;
        const monday = addDays(today, -((weekdayIndex(today) + 6) % 7) - 7);
        const pics = Object.values(photos);
        const ids = members.map((m) => m.id);
        return {
          week: monday,
          photos: Array.from({ length: 21 }, (_, i) => ({
            memberId: ids[i % ids.length],
            day: addDays(monday, i % 7),
            photo: pics[i % pics.length],
          })),
        };
      },
      postCollage: async (_job, uri, _preset, caption) => {
        setMadeCollage(uri);
        setMessages((ms) => [
          ...ms,
          {
            id: `p${Date.now()}`,
            type: 'photo',
            memberId: ME,
            photo: { uri },
            caption,
            time: timeNow(),
            day: todayIST(),
            at: new Date().toISOString(),
          },
        ]);
        return true;
      },
      talkSignals: talkSignals.filter((t) => t.until > Date.now()),
      sendTalk: async (people, kind, note) => {
        setTalkSignals((ts) => [
          ...ts.filter((t) => t.fromId !== ME),
          {
            id: `talk-${Date.now()}`,
            fromId: ME,
            kind,
            note: note.trim() || null,
            until: Date.now() + 6 * 3600_000,
            to: people.map((p) => ({ memberId: p, reply: null })),
          },
        ]);
        key.current += 1;
        setToast({ key: key.current, text: tr('Sent. Only they can see it 💜'), kind: 'points' });
        return true;
      },
      replyTalk: async (id, reply) =>
        setTalkSignals((ts) => ts.map((t) => (t.id !== id ? t : { ...t, to: t.to.map((r) => (r.memberId === ME ? { ...r, reply } : r)) }))),
      endTalk: async (id) => setTalkSignals((ts) => ts.filter((t) => t.id !== id)),
      dropIns: dropIns.filter((d) => d.until > Date.now()),
      startDropIn: async (place, note, minutes) => {
        setDropIns((ds) => [
          ...ds.filter((d) => d.memberId !== ME),
          { id: `drop-${Date.now()}`, memberId: ME, place, note: note.trim() || null, until: Date.now() + minutes * 60_000, coming: [], cant: [] },
        ]);
        key.current += 1;
        setToast({ key: key.current, text: tr('Dropped in. The group knows 📍'), kind: 'points' });
        return true;
      },
      endDropIn: async (id) => setDropIns((ds) => ds.filter((d) => d.id !== id)),
      replyDropIn: async (id, coming) =>
        setDropIns((ds) =>
          ds.map((d) =>
            d.id !== id
              ? d
              : {
                  ...d,
                  coming: coming ? [...d.coming.filter((x) => x !== ME), ME] : d.coming.filter((x) => x !== ME),
                  cant: coming ? d.cant.filter((x) => x !== ME) : [...d.cant.filter((x) => x !== ME), ME],
                }
          )
        ),
      giftPools: giftPools.filter((p) => p.forId !== ME),
      startGiftPool: async (forId, idea, upiId) => {
        if (giftPools.some((p) => p.forId === forId)) return false;
        setGiftPools((ps) => [{ id: `pool-${forId}`, forId, organizerId: ME, idea, upiId: upiId.trim() || null, chips: [] }, ...ps]);
        if (upiId.trim()) setMyUpi(upiId.trim());
        key.current += 1;
        setToast({ key: key.current, text: tr('Gift pool started. Shh! 🎁'), kind: 'points' });
        return true;
      },
      chipIn: async (poolId, amount) => {
        setGiftPools((ps) =>
          ps.map((p) =>
            p.id !== poolId
              ? p
              : {
                  ...p,
                  chips: [
                    ...p.chips.filter((c) => c.memberId !== ME),
                    { memberId: ME, amount, paid: p.chips.find((c) => c.memberId === ME)?.paid ?? false },
                  ],
                }
          )
        );
      },
      markChipPaid: async (poolId, memberId, paid) => {
        setGiftPools((ps) =>
          ps.map((p) => (p.id !== poolId ? p : { ...p, chips: p.chips.map((c) => (c.memberId === memberId ? { ...c, paid } : c)) }))
        );
      },
      setName: async (name) => {
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, name } : m)));
        key.current += 1;
        setToast({ key: key.current, text: tr('Name saved ✏️'), kind: 'points' });
        return true;
      },
      setStations: async (home, work) => {
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, homeStation: home, workStation: work } : m)));
      },
      freeTimes,
      toggleFree: async (day, slot) => {
        setFreeTimes((fs) =>
          fs.some((f) => f.memberId === ME && f.day === day && f.slot === slot)
            ? fs.filter((f) => !(f.memberId === ME && f.day === day && f.slot === slot))
            : [...fs, { memberId: ME, day, slot }]
        );
      },
    };
  }, [
    demoRounds,
    polls,
    pinId,
    madeCollage,
    bucket,
    typing,
    talkSignals,
    dropIns,
    giftPools,
    blocked,
    notifyPrefs,
    myUpi,
    shop,
    reactions,
    status,
    toast,
    today,
    members,
    seenAt,
    postPhoto,
    game,
    week,
    entries,
    weekEntries,
    playEntry,
    revealed,
    secrets,
    isPractice,
    answer,
    messages,
    plans,
    reminders,
    pledges,
    freeTimes,
    celebrate,
  ]);

  return <StoreHost value={store}>{children}</StoreHost>;
}
