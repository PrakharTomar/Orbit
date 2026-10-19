// The demo group. Used by the web preview, and by the app until the backend is connected.
// Everything happens on this device only.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  initialFreeTimes,
  initialMembers,
  initialMessages,
  initialPlans,
  initialPledges,
  initialReminders,
  ME,
  SAMPLE_GROUP,
  sampleAnswers,
  sampleCaptions,
  sampleProgress,
  sampleVotes,
  yesterdayCollage,
} from '../data/sample';
import { dayNumber, todayIST } from '../lib/dates';
import { gameOfTheDay, questionOfTheDay } from '../lib/daily';
import { FreeTime, Member, Message, Plan, Pledge, Reminder, Rsvp, Status, Store, Toast } from './types';
import { StoreContext } from './context';

function timeNow() {
  const d = new Date();
  const h = d.getHours();
  return `${h % 12 || 12}:${d.getMinutes().toString().padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export function SampleStoreProvider({ children }: { children: React.ReactNode }) {
  const today = todayIST();
  const [status, setStatus] = useState<Status>('signedOut');
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [cells, setCells] = useState<(string | null)[]>(Array(9).fill(null));
  const [myValue, setMyValue] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [plans, setPlans] = useState<Plan[]>(() => initialPlans(Date.now()));
  const [reminders, setReminders] = useState<Reminder[]>(initialReminders);
  const [pledges, setPledges] = useState<Pledge[]>(() => initialPledges(Date.now()));
  const [freeTimes, setFreeTimes] = useState<FreeTime[]>(initialFreeTimes);
  const [toast, setToast] = useState<Toast>(null);
  const key = useRef(0);

  const game = useMemo(() => gameOfTheDay(SAMPLE_GROUP.id, today), [today]);

  const celebrate = useCallback((points: number, text: string) => {
    setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, points: m.points + points, total: m.total + points } : m)));
    key.current += 1;
    setToast({ key: key.current, text: `+${points}  ${text}`, kind: 'points' });
  }, []);

  const postPhoto = useCallback(
    async (uri: string) => {
      const first = !members.find((m) => m.id === ME)?.photo;
      setMembers((ms) =>
        ms.map((m) => (m.id === ME ? { ...m, photo: { uri }, postedAt: timeNow(), streak: first ? m.streak + 1 : m.streak } : m))
      );
      if (first) celebrate(10, 'Photo posted. Streak saved!');
    },
    [members, celebrate]
  );

  const fillCell = useCallback(
    async (index: number, uri: string) => {
      const next = [...cells];
      next[index] = uri;
      setCells(next);
      if (next.every(Boolean) && !cells.every(Boolean)) celebrate(10, `${game.name} done!`);
    },
    [cells, celebrate, game.name]
  );

  const playValue = useCallback(
    async (value: string) => {
      const first = myValue === null;
      setMyValue(value);
      if (first) celebrate(10, game.id === 'most-likely' ? 'Vote in!' : 'Caption in!');
    },
    [myValue, celebrate, game.id]
  );

  const store = useMemo<Store>(() => {
    const myCellCount = cells.filter(Boolean).length;
    const textGame = game.id === 'most-likely' || game.id === 'caption-it';
    const otherResults = game.id === 'most-likely' ? sampleVotes : game.id === 'caption-it' ? sampleCaptions : [];
    const progress: Record<string, number> = textGame
      ? Object.fromEntries([...otherResults.map((r) => [r.memberId, 1]), [ME, myValue ? 1 : 0]])
      : { ...sampleProgress, [ME]: myCellCount };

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
      me: members.find((m) => m.id === ME)!,
      captainId: 'kabir',
      yesterday: yesterdayCollage,
      postPhoto,
      gameState: {
        game,
        myCells: cells,
        myValue,
        progress,
        results: myValue ? [...otherResults, { memberId: ME, value: myValue }] : [],
        captionPhoto: yesterdayCollage[dayNumber(today) % yesterdayCollage.length],
      },
      fillCell,
      playValue,
      question: questionOfTheDay(SAMPLE_GROUP.id, today),
      answer,
      answers: answer === null ? [] : [{ memberId: ME, text: answer }, ...sampleAnswers],
      answerQuestion: async (text) => {
        setAnswer(text);
        celebrate(5, 'Answer in. Here’s what everyone said.');
      },
      voiceSupported: false,
      voiceNotes: [],
      postVoice: async () => {},
      messages,
      sendMessage: async (text) => {
        setMessages((ms) => [...ms, { id: `m${Date.now()}`, type: 'text', memberId: ME, text, time: timeNow() }]);
      },
      plans,
      rsvp: async (planId: string, value: Rsvp) => {
        setPlans((ps) => ps.map((p) => (p.id === planId ? { ...p, rsvps: { ...p.rsvps, [ME]: value } } : p)));
      },
      proposePlan: async (p) => {
        const id = `p${Date.now()}`;
        const now = Date.now();
        setPlans((ps) => [
          { id, ...p, captainId: ME, fuseEndsAt: now + 48 * 3600 * 1000, createdAt: now, needed: 4, rsvps: { [ME]: 'in' } },
          ...ps,
        ]);
        setMessages((ms) => [...ms, { id: `m${now}`, type: 'plan', planId: id, memberId: ME, time: timeNow() }]);
      },
      reminders,
      addReminder: async (r) => {
        setReminders((rs) => [...rs, { ...r, id: `r${Date.now()}`, setBy: ME }].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      },
      pledges,
      makePledge: async (body, deadline) => {
        const now = Date.now();
        const id = `pl${now}`;
        setPledges((ps) => [{ id, memberId: ME, body, deadline, status: 'open', createdAt: now, predictions: [] }, ...ps]);
        setMessages((ms) => [...ms, { id: `m${now}`, type: 'pledge', pledgeId: id, memberId: ME, time: timeNow() }]);
      },
      predict: async (pledgeId, willHappen, stake) => {
        setPledges((ps) => ps.map((p) => (p.id === pledgeId ? { ...p, predictions: [...p.predictions, { memberId: ME, willHappen, stake }] } : p)));
        setMembers((ms) => ms.map((m) => (m.id === ME ? { ...m, points: m.points - stake, total: m.total - stake } : m)));
      },
      resolvePledge: async (pledgeId, done) => {
        setPledges((ps) => ps.map((p) => (p.id === pledgeId ? { ...p, status: done ? 'done' : 'failed' } : p)));
        if (done) celebrate(25, 'Pledge kept!');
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
  }, [status, toast, today, members, postPhoto, game, cells, myValue, fillCell, playValue, answer, messages, plans, reminders, pledges, freeTimes, celebrate]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}
