// Real data: Google sign-in, groups, photos, chat, plans and reminders, all from Supabase.
// Whenever anyone in the group changes something, the app reloads the group's data within a moment.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Session } from '@supabase/supabase-js';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { db } from '../lib/supabase';
import { dayIST, dayNumber, timeLabel, todayIST, weekNumber } from '../lib/dates';
import { gameOfTheDay, questionOfTheDay } from '../lib/daily';
import { uploadPhoto, viewUrls } from '../lib/photos';
import { uploadVoice } from '../lib/voice';
import { scheduleWeek } from '../lib/notifications';
import { authParams } from '../lib/authParams';
import { FreeTime, GameState, GroupInfo, Member, Message, Plan, Pledge, Reminder, Rsvp, Status, Store, Toast, VoiceNote } from './types';
import { StoreContext } from './context';

WebBrowser.maybeCompleteAuthSession();

const LAST_GROUP = 'orbit:lastGroup';
const redirectTo = makeRedirectUri({ scheme: 'orbit', path: 'auth-callback' });
const GRID_GAMES = ['color-hunt', 'photo-bingo'];


type GroupData = {
  members: Member[];
  captainId: string | null;
  yesterday: ImageSourcePropType[];
  messages: Message[];
  plans: Plan[];
  reminders: Reminder[];
  answer: string | null;
  answers: { memberId: string; text: string }[];
  gameState: GameState;
  postedToday: boolean;
  myPhotoPath: string | null;
  voiceNotes: VoiceNote[];
  myVoicePath: string | null;
  pledges: Pledge[];
  freeTimes: FreeTime[];
};

const PLACEHOLDER_ME: Member = { id: 'me', name: 'You', color: '#6B4EFF', points: 0, total: 0, streak: 0 };

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/network|fetch/i.test(msg)) return 'No internet connection. Check it and try again.';
  return msg;
}

async function loadGroups(uid: string): Promise<GroupInfo[]> {
  const { data, error } = await db()
    .from('group_members')
    .select('joined_at, groups(id, name, invite_code)')
    .eq('user_id', uid)
    .order('joined_at');
  if (error) throw error;
  return (data ?? [])
    .map((r: any) => r.groups)
    .filter(Boolean)
    .map((g: any) => ({ id: g.id, name: g.name, inviteCode: g.invite_code }));
}

async function loadGroupData(gid: string, uid: string, today: string): Promise<GroupData> {
  const yesterdayDay = dayIST(-1);
  const game = gameOfTheDay(gid, today);
  const c = db();
  const weekStart = dayIST(-6);
  // Fail any pledges nobody marked in time, so payouts show up before the group loads.
  await c.rpc('settle_pledges', { gid }).then(
    () => undefined,
    () => undefined
  );
  const [membersRes, scoresRes, postsRes, msgRes, plansRes, remRes, ansRes, gameRes, voiceRes, pledgeRes, freeRes] = await Promise.all([
    c.from('group_members').select('user_id, color, joined_at, profiles(name)').eq('group_id', gid).order('joined_at'),
    c.rpc('group_scores', { gid }),
    c.from('daily_posts').select('user_id, day, photo_path, created_at').eq('group_id', gid).in('day', [today, yesterdayDay]),
    c.from('messages').select('id, user_id, kind, body, plan_id, voice_id, pledge_id, created_at').eq('group_id', gid).order('created_at', { ascending: false }).limit(100),
    c
      .from('plans')
      .select('id, created_by, title, when_text, where_text, needed, fuse_ends_at, created_at, plan_rsvps(user_id, value)')
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(20),
    c.from('reminders').select('id, created_by, title, due_date, repeat, remind_at').eq('group_id', gid).gte('due_date', today).order('due_date'),
    c.from('daily_answers').select('user_id, body').eq('group_id', gid).eq('day', today),
    c.from('game_entries').select('user_id, game_id, cell, photo_path, value').eq('group_id', gid).eq('day', today).eq('game_id', game.id),
    c.from('voice_notes').select('id, user_id, day, audio_path, duration_ms, created_at').eq('group_id', gid).gte('day', weekStart).order('day').order('created_at'),
    c
      .from('pledges')
      .select('id, user_id, body, deadline, status, created_at, predictions(user_id, will_happen, stake)')
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(30),
    c.from('availability').select('user_id, day, slot').eq('group_id', gid).gte('day', today),
  ]);
  for (const r of [membersRes, scoresRes, postsRes, msgRes, plansRes, remRes, ansRes, gameRes, voiceRes, pledgeRes, freeRes]) {
    if (r.error) throw r.error;
  }

  const posts = (postsRes.data ?? []) as any[];
  const entries = (gameRes.data ?? []) as any[];
  const mine = entries.filter((e) => e.user_id === uid);
  const paths = [
    ...posts.map((p) => p.photo_path as string),
    ...mine.filter((e) => e.photo_path).map((e) => e.photo_path as string),
  ];
  const voiceRows = (voiceRes.data ?? []) as any[];
  const [urls, voiceUrls] = await Promise.all([
    paths.length ? viewUrls(paths) : Promise.resolve({} as Record<string, string>),
    voiceRows.length ? viewUrls(voiceRows.map((v) => v.audio_path as string), 'voice') : Promise.resolve({} as Record<string, string>),
  ]);
  const voiceNotes: VoiceNote[] = voiceRows.map((v) => ({
    id: v.id,
    memberId: v.user_id,
    day: v.day,
    durationMs: v.duration_ms,
    url: voiceUrls[v.audio_path] ?? null,
    time: timeLabel(v.created_at),
  }));

  const scores = new Map<string, any>(((scoresRes.data ?? []) as any[]).map((s) => [s.user_id, s]));
  const todayPosts = new Map<string, any>(posts.filter((p) => p.day === today).map((p) => [p.user_id, p]));
  const memberRows = (membersRes.data ?? []) as any[];
  const members: Member[] = memberRows.map((m) => {
    const post = todayPosts.get(m.user_id);
    const s = scores.get(m.user_id);
    return {
      id: m.user_id,
      name: m.profiles?.name ?? 'Friend',
      color: m.color,
      photo: post && urls[post.photo_path] ? { uri: urls[post.photo_path] } : undefined,
      postedAt: post ? timeLabel(post.created_at) : undefined,
      points: s?.week_points ?? 0,
      total: s?.total_points ?? 0,
      streak: s?.streak ?? 0,
    };
  });

  const yesterday = posts
    .filter((p) => p.day === yesterdayDay && urls[p.photo_path])
    .map((p) => ({ uri: urls[p.photo_path] }));

  const messages: Message[] = ((msgRes.data ?? []) as any[])
    .reverse()
    .map((m): Message => {
      const base = { id: String(m.id), memberId: m.user_id ?? 'unknown', time: timeLabel(m.created_at) };
      if (m.kind === 'plan') return { ...base, type: 'plan', planId: m.plan_id };
      if (m.kind === 'voice') return { ...base, type: 'voice', voiceId: m.voice_id };
      if (m.kind === 'pledge') return { ...base, type: 'pledge', pledgeId: m.pledge_id };
      return { ...base, type: 'text', text: m.body ?? '' };
    });

  const plans: Plan[] = ((plansRes.data ?? []) as any[]).map((p) => ({
    id: p.id,
    title: p.title,
    when: p.when_text,
    where: p.where_text,
    captainId: p.created_by ?? 'unknown',
    fuseEndsAt: Date.parse(p.fuse_ends_at),
    createdAt: Date.parse(p.created_at),
    needed: p.needed,
    rsvps: Object.fromEntries((p.plan_rsvps ?? []).map((r: any) => [r.user_id, r.value as Rsvp])),
  }));

  const reminders: Reminder[] = ((remRes.data ?? []) as any[]).map((r) => ({
    id: r.id,
    title: r.title,
    dueDate: r.due_date,
    repeat: r.repeat,
    time: String(r.remind_at).slice(0, 5),
    setBy: r.created_by ?? 'unknown',
  }));

  const answerRows = (ansRes.data ?? []) as any[];
  const myAnswer = answerRows.find((a) => a.user_id === uid);
  const answers = myAnswer
    ? [myAnswer, ...answerRows.filter((a) => a.user_id !== uid)].map((a) => ({ memberId: a.user_id, text: a.body }))
    : [];

  const isGrid = GRID_GAMES.includes(game.id);
  const myCells: (string | null)[] = Array(9).fill(null);
  for (const e of mine) if (e.photo_path && urls[e.photo_path]) myCells[e.cell] = urls[e.photo_path];
  const myValue = mine.find((e) => e.value)?.value ?? null;
  const progress: Record<string, number> = {};
  for (const e of entries) progress[e.user_id] = isGrid ? (progress[e.user_id] ?? 0) + (e.photo_path ? 1 : 0) : 1;
  const results = myValue ? entries.filter((e) => e.value).map((e) => ({ memberId: e.user_id, value: e.value as string })) : [];
  const captionSource = yesterday.length ? yesterday : members.filter((m) => m.photo).map((m) => m.photo!);
  const captionPhoto = captionSource.length ? captionSource[dayNumber(today) % captionSource.length] : undefined;

  const pledges: Pledge[] = ((pledgeRes.data ?? []) as any[])
    // Keep open pledges and anything settled in the last two weeks.
    .filter((p) => p.status === 'open' || p.deadline >= dayIST(-14))
    .map((p) => ({
      id: p.id,
      memberId: p.user_id,
      body: p.body,
      deadline: p.deadline,
      status: p.status,
      createdAt: Date.parse(p.created_at),
      predictions: (p.predictions ?? []).map((x: any) => ({ memberId: x.user_id, willHappen: x.will_happen, stake: x.stake })),
    }));
  const freeTimes: FreeTime[] = ((freeRes.data ?? []) as any[]).map((f) => ({ memberId: f.user_id, day: f.day, slot: f.slot }));

  const order = memberRows.map((m) => m.user_id as string);
  const captainId = order.length ? order[weekNumber(today) % order.length] : null;

  return {
    members,
    captainId,
    yesterday,
    messages,
    plans,
    reminders,
    answer: myAnswer?.body ?? null,
    answers,
    gameState: { game, myCells, myValue, progress, results, captionPhoto },
    postedToday: todayPosts.has(uid),
    myPhotoPath: todayPosts.get(uid)?.photo_path ?? null,
    voiceNotes,
    myVoicePath: voiceRows.find((v) => v.user_id === uid && v.day === today)?.audio_path ?? null,
    pledges,
    freeTimes,
  };
}

export function LiveStoreProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [groups, setGroups] = useState<GroupInfo[] | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [data, setData] = useState<GroupData | null>(null);
  const [today, setToday] = useState(todayIST());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const toastKey = useRef(0);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifSignature = useRef('');

  const uid = session?.user.id ?? null;
  const group = groups?.find((g) => g.id === groupId) ?? null;

  const show = useCallback((text: string, kind: 'points' | 'error') => {
    toastKey.current += 1;
    setToast({ key: toastKey.current, text, kind });
  }, []);

  // Sign-in state
  useEffect(() => {
    db().auth.getSession().then(({ data: d }) => {
      setSession(d.session);
      setAuthChecked(true);
    });
    const { data: sub } = db().auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // The day flips at midnight IST even if the app stays open.
  useEffect(() => {
    const t = setInterval(() => setToday(todayIST()), 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setToday(todayIST()));
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);

  // Groups for the signed-in person
  const refreshGroups = useCallback(async () => {
    if (!uid) return;
    const gs = await loadGroups(uid);
    setGroups(gs);
    const last = await AsyncStorage.getItem(LAST_GROUP).catch(() => null);
    setGroupId((current) => {
      if (current && gs.some((g) => g.id === current)) return current;
      if (last && gs.some((g) => g.id === last)) return last;
      return gs[0]?.id ?? null;
    });
  }, [uid]);

  useEffect(() => {
    setGroups(null);
    setData(null);
    if (uid) refreshGroups().catch((e) => show(friendly(e), 'error'));
  }, [uid, refreshGroups, show]);

  // Group data, plus live updates
  const reload = useCallback(async () => {
    if (!uid || !groupId) return;
    try {
      setData(await loadGroupData(groupId, uid, today));
    } catch (e) {
      show(friendly(e), 'error');
    }
  }, [uid, groupId, today, show]);

  const reloadSoon = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(reload, 400);
  }, [reload]);

  useEffect(() => {
    if (!groupId) return;
    AsyncStorage.setItem(LAST_GROUP, groupId).catch(() => {});
    setData(null);
    reload();
    const channel = db().channel(`group-${groupId}`);
    const tables = ['messages', 'daily_posts', 'plans', 'reminders', 'daily_answers', 'game_entries', 'group_members', 'points_ledger', 'voice_notes', 'pledges', 'availability'];
    for (const table of tables) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `group_id=eq.${groupId}` }, reloadSoon);
    }
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'plan_rsvps' }, reloadSoon);
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'predictions' }, reloadSoon);
    channel.subscribe();
    return () => {
      db().removeChannel(channel);
    };
  }, [groupId, reload, reloadSoon]);

  // Keep the next week of notifications in step with the group.
  useEffect(() => {
    if (!data || !group) return;
    const sig = JSON.stringify([group.id, group.name, today, data.postedToday, data.reminders]);
    if (sig === notifSignature.current) return;
    notifSignature.current = sig;
    scheduleWeek({ groupId: group.id, groupName: group.name, postedToday: data.postedToday, reminders: data.reminders }).catch(() => {});
  }, [data, group, today]);

  // Runs an action, shows any error in plain words, then refreshes.
  const act = useCallback(
    async (fn: () => Promise<void>, refresh: 'data' | 'groups' | 'none' = 'data') => {
      setBusy(true);
      try {
        await fn();
        if (refresh === 'data') await reload();
        if (refresh === 'groups') await refreshGroups();
      } catch (e) {
        show(friendly(e), 'error');
      } finally {
        setBusy(false);
      }
    },
    [reload, refreshGroups, show]
  );

  const store = useMemo<Store>(() => {
    const status: Status = !authChecked
      ? 'loading'
      : !session
        ? 'signedOut'
        : groups === null
          ? 'loading'
          : groups.length === 0 || !group
            ? 'needsGroup'
            : data === null
              ? 'loading'
              : 'ready';
    const members = data?.members ?? [];
    const me = members.find((m) => m.id === uid) ?? { ...PLACEHOLDER_ME, id: uid ?? 'me' };
    const gid = groupId ?? '';
    const game = data?.gameState.game ?? gameOfTheDay(gid || 'none', today);

    return {
      mode: 'live',
      status,
      busy,
      toast,

      signIn: () =>
        act(async () => {
          const { data: d, error } = await db().auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo, skipBrowserRedirect: true },
          });
          if (error) throw error;
          const res = await WebBrowser.openAuthSessionAsync(d?.url ?? '', redirectTo);
          if (res.type !== 'success') return;
          const params = authParams(res.url);
          if (params.error) throw new Error(`Google sign-in failed: ${params.error_description ?? params.error}. Try again.`);
          if (params.code) {
            const { error: e2 } = await db().auth.exchangeCodeForSession(params.code);
            if (e2) throw e2;
          } else if (params.access_token) {
            const { error: e2 } = await db().auth.setSession({ access_token: params.access_token, refresh_token: params.refresh_token });
            if (e2) throw e2;
          }
        }, 'none'),
      signOut: () => act(async () => void (await db().auth.signOut()), 'none'),
      deleteAccount: () =>
        act(async () => {
          const { error } = await db().rpc('delete_my_account');
          if (error) throw error;
          await db().auth.signOut();
        }, 'none'),

      groups: groups ?? [],
      group,
      switchGroup: (id) => setGroupId(id),
      createGroup: (name) =>
        act(async () => {
          const { data: g, error } = await db().rpc('create_group', { p_name: name });
          if (error) throw error;
          setGroupId((g as any).id);
        }, 'groups'),
      joinGroup: (code) =>
        act(async () => {
          const { data: g, error } = await db().rpc('join_group', { p_code: code });
          if (error) throw error;
          setGroupId((g as any).id);
        }, 'groups'),
      leaveGroup: () =>
        act(async () => {
          const { error } = await db().from('group_members').delete().eq('group_id', gid).eq('user_id', uid!);
          if (error) throw error;
          setGroupId(null);
        }, 'groups'),

      today,
      members,
      me,
      captainId: data?.captainId ?? null,
      yesterday: data?.yesterday ?? [],

      postPhoto: (uri) =>
        act(async () => {
          const first = !data?.postedToday;
          const path = await uploadPhoto(uri, gid, uid!, today);
          const { error } = await db()
            .from('daily_posts')
            .upsert({ group_id: gid, user_id: uid, day: today, photo_path: path }, { onConflict: 'group_id,user_id,day' });
          if (error) throw error;
          if (data?.myPhotoPath) await db().storage.from('photos').remove([data.myPhotoPath]);
          if (first) show('+10  Photo posted. Streak saved!', 'points');
        }),

      gameState: data?.gameState ?? { game, myCells: Array(9).fill(null), myValue: null, progress: {}, results: [] },
      fillCell: (index, uri) =>
        act(async () => {
          const before = data?.gameState.myCells.filter(Boolean).length ?? 0;
          const path = await uploadPhoto(uri, gid, uid!, today);
          const { error } = await db()
            .from('game_entries')
            .upsert(
              { group_id: gid, user_id: uid, day: today, game_id: game.id, cell: index, photo_path: path },
              { onConflict: 'group_id,user_id,day,game_id,cell' }
            );
          if (error) throw error;
          const had = data?.gameState.myCells[index];
          if (before === 8 && !had) show(`+10  ${game.name} done!`, 'points');
        }),
      playValue: (value) =>
        act(async () => {
          const first = !data?.gameState.myValue;
          const { error } = await db()
            .from('game_entries')
            .upsert(
              { group_id: gid, user_id: uid, day: today, game_id: game.id, cell: 0, value },
              { onConflict: 'group_id,user_id,day,game_id,cell' }
            );
          if (error) throw error;
          if (first) show(game.id === 'most-likely' ? '+10  Vote in!' : '+10  Caption in!', 'points');
        }),

      question: questionOfTheDay(gid || 'none', today),
      answer: data?.answer ?? null,
      answers: data?.answers ?? [],
      answerQuestion: (text) =>
        act(async () => {
          const { error } = await db().from('daily_answers').insert({ group_id: gid, user_id: uid, day: today, body: text });
          if (error) throw error;
          show('+5  Answer in. Here’s what everyone said.', 'points');
        }),

      voiceSupported: true,
      voiceNotes: data?.voiceNotes ?? [],
      postVoice: (uri, durationMs) =>
        act(async () => {
          const first = !data?.myVoicePath;
          const path = await uploadVoice(uri, gid, uid!, today);
          const ms = Math.max(1000, Math.min(60_000, Math.round(durationMs)));
          const { error } = await db()
            .from('voice_notes')
            .upsert({ group_id: gid, user_id: uid, day: today, audio_path: path, duration_ms: ms }, { onConflict: 'group_id,user_id,day' });
          if (error) throw error;
          if (data?.myVoicePath) await db().storage.from('voice').remove([data.myVoicePath]);
          if (first) show('+5  Voice note posted!', 'points');
        }),

      messages: data?.messages ?? [],
      sendMessage: (text) =>
        act(async () => {
          const { error } = await db().from('messages').insert({ group_id: gid, user_id: uid, body: text });
          if (error) throw error;
        }),

      plans: data?.plans ?? [],
      rsvp: (planId, value) =>
        act(async () => {
          const { error } = await db()
            .from('plan_rsvps')
            .upsert({ plan_id: planId, user_id: uid, value, updated_at: new Date().toISOString() }, { onConflict: 'plan_id,user_id' });
          if (error) throw new Error('This plan has burned, so RSVPs are closed.');
        }),
      proposePlan: (p) =>
        act(async () => {
          const needed = Math.max(2, Math.min(4, members.length));
          const { error } = await db()
            .from('plans')
            .insert({ group_id: gid, created_by: uid, title: p.title, when_text: p.when, where_text: p.where, needed });
          if (error) throw error;
        }),

      pledges: data?.pledges ?? [],
      makePledge: (body, deadline) =>
        act(async () => {
          const { error } = await db().from('pledges').insert({ group_id: gid, user_id: uid, body, deadline });
          if (error) throw error;
          show('Pledge posted. Friends can bet on you now.', 'points');
        }),
      predict: (pledgeId, willHappen, stake) =>
        act(async () => {
          const { error } = await db().rpc('predict', { p_pledge: pledgeId, p_yes: willHappen, p_stake: stake });
          if (error) throw error;
          show(`Bet placed: ${stake} points on “${willHappen ? 'it’ll happen' : 'no chance'}”.`, 'points');
        }),
      resolvePledge: (pledgeId, done) =>
        act(async () => {
          const { error } = await db().rpc('resolve_pledge', { p_pledge: pledgeId, p_done: done });
          if (error) throw error;
          show(done ? '+25  Pledge kept!' : 'Pledge closed. The doubters win this one.', 'points');
        }),

      freeTimes: data?.freeTimes ?? [],
      toggleFree: (day, slot) =>
        act(async () => {
          const mineNow = data?.freeTimes.some((f) => f.memberId === uid && f.day === day && f.slot === slot);
          const q = mineNow
            ? db().from('availability').delete().eq('group_id', gid).eq('user_id', uid!).eq('day', day).eq('slot', slot)
            : db().from('availability').insert({ group_id: gid, user_id: uid, day, slot });
          const { error } = await q;
          if (error) throw error;
        }),

      reminders: data?.reminders ?? [],
      addReminder: (r) =>
        act(async () => {
          const { error } = await db()
            .from('reminders')
            .insert({ group_id: gid, created_by: uid, title: r.title, due_date: r.dueDate, repeat: r.repeat, remind_at: r.time });
          if (error) throw error;
        }),
    };
  }, [authChecked, session, groups, group, groupId, data, uid, today, busy, toast, act, show]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}
