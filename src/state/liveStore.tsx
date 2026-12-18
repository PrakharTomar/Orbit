// Real data: Google sign-in, groups, photos, chat, plans and reminders, all from Supabase.
// Whenever anyone in the group changes something, the app reloads the group's data within a moment.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ImageSourcePropType, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Session } from '@supabase/supabase-js';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { db } from '../lib/supabase';
import { dayIST, dayNumber, mondayOf, timeLabel, todayIST, weekNumber } from '../lib/dates';
import { GameId, gameOfTheDay, questionOfTheDay, weeklyGame } from '../lib/daily';
import { uploadPhoto, viewUrls } from '../lib/photos';
import { uploadVoice } from '../lib/voice';
import { clearChatNotification, pushToken, scheduleWeek } from '../lib/notifications';
import { DEFAULT_PREFS, loadPrefs, NotifyPrefs, savePrefs, serverPrefs } from '../lib/notifyPrefs';
import { authParams } from '../lib/authParams';
import { reportError } from '../lib/errors';
import { throwbackDays } from '../lib/throwback';
import { updateWidget } from '../widget';
import {
  planStatus,
  Report,
  BillSplit,
  GiftPool,
  DropIn,
  TalkSignal,
  Throwback,
  CheckIn,
  Emoji,
  Shop,
  FreeTime,
  GameEntry,
  BucketItem,
  PartyApi,
  Poll,
  ChatPin,
  FoundMessage,
  Memory,
  Reaction,
  ReplyRef,
  GameState,
  GroupInfo,
  LiveRound,
  Member,
  Message,
  Mission,
  MissionReveal,
  PastPhoto,
  Plan,
  Pledge,
  Quiz,
  Reminder,
  Rsvp,
  Status,
  Store,
  Toast,
  VoiceNote,
  WeeklyState,
} from './types';
import { deriveGame, hasPlayed } from './gameDerive';
import { StoreHost } from './context';
import { lang, tr, trMessage } from '../lib/i18n';
import { quoteText } from '../lib/quoteText';

WebBrowser.maybeCompleteAuthSession();

const LAST_GROUP = 'orbit:lastGroup';
const redirectTo = makeRedirectUri({ scheme: 'orbit', path: 'auth-callback' });

// Runs an optional query: when the game doesn't need it, resolves to an empty result.
const none = Promise.resolve({ data: null, error: null });

type GroupData = {
  members: Member[];
  /** When each person last had the chat open. Kept apart from members, so someone reading the chat
   * doesn't redraw everything that shows people. */
  seen: Record<string, string | null>;
  captainId: string | null;
  yesterday: ImageSourcePropType[];
  messages: Message[];
  plans: Plan[];
  reminders: Reminder[];
  answer: string | null;
  answers: { memberId: string; text: string }[];
  gameState: GameState;
  weekly: WeeklyState;
  postedToday: boolean;
  myPhotoPath: string | null;
  voiceNotes: VoiceNote[];
  myVoicePath: string | null;
  pledges: Pledge[];
  freeTimes: FreeTime[];
  reactions: Record<string, Reaction[]>;
  shop: Shop;
  blocked: string[];
  reports: Report[];
  giftPools: GiftPool[];
  throwback: Throwback | null;
  dropIns: DropIn[];
  talkSignals: TalkSignal[];
  rounds: LiveRound[];
  bucket: BucketItem[];
  polls: Record<string, Poll>;
  pin: ChatPin | null;
};

/**
 * A fresh load keeps the parts that didn't change as they were (same objects), so screens only redraw
 * what actually changed, and a load where nothing changed redraws nothing at all. It looks a few levels
 * deep: in a list (messages, members…) every item that's unchanged stays the same object, matched by
 * its id, so one new photo in the chat redraws one message, not all of them.
 */
function sameJson(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
const idOf = (x: unknown): string | undefined =>
  x && typeof x === 'object' && 'id' in x && (typeof (x as { id: unknown }).id === 'string' || typeof (x as { id: unknown }).id === 'number')
    ? String((x as { id: unknown }).id)
    : undefined;
const isPlain = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;

function share(a: unknown, b: unknown, depth: number): unknown {
  if (a === b) return a;
  if (depth <= 0) return sameJson(a, b) ? a : b;
  if (Array.isArray(a) && Array.isArray(b)) {
    const old = new Map<string, unknown>();
    a.forEach((x, i) => old.set(idOf(x) ?? `#${i}`, x));
    let all = a.length === b.length;
    const out = b.map((x, i) => {
      const was = old.get(idOf(x) ?? `#${i}`);
      const kept = was === undefined ? x : share(was, x, depth - 1);
      if (kept !== a[i]) all = false;
      return kept;
    });
    return all ? a : out;
  }
  if (isPlain(a) && isPlain(b)) {
    const keys = Object.keys(b);
    let all = keys.length === Object.keys(a).length;
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      out[k] = share(a[k], b[k], depth - 1);
      if (out[k] !== a[k]) all = false;
    }
    return all ? a : out;
  }
  return sameJson(a, b) ? a : b;
}

function keepSame<T extends Record<string, unknown>>(prev: T, next: T): T {
  return share(prev, next, 3) as T;
}

const EMPTY_SEEN: Record<string, string | null> = {};
const PLACEHOLDER_ME: Member = { id: 'me', name: 'You', color: '#6B4EFF', points: 0, total: 0, streak: 0 };

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/network|fetch/i.test(msg)) return tr('No internet connection. Check it and try again.');
  // Messages from the database ("Pick at least one friend") are translated here too.
  return trMessage(msg);
}

function toSplit(s: any): BillSplit | null {
  if (!s) return null;
  return {
    payerId: s.payer,
    total: Number(s.total),
    upiId: s.upi_id ?? null,
    shares: (s.split_shares ?? []).map((x: any) => ({ memberId: x.user_id, amount: Number(x.amount), paid: x.paid })),
  };
}

async function loadGroups(uid: string): Promise<GroupInfo[]> {
  const { data, error } = await db()
    .from('group_members')
    .select('joined_at, role, groups(id, name, invite_code, created_at)')
    .eq('user_id', uid)
    .order('joined_at');
  if (error) throw error;
  return (data ?? [])
    .filter((r: any) => r.groups)
    .map((r: any) => ({
      id: r.groups.id,
      name: r.groups.name,
      inviteCode: r.groups.invite_code,
      startDay: r.groups.created_at ? todayIST(Date.parse(r.groups.created_at)) : undefined,
      role: r.role,
    }));
}

// The last 100 chat messages, with the message or photo each reply quotes.
// A reply points at another row of the same table, so "messages!reply_to" is ambiguous: it can mean
// the message quoted OR the replies to this message (it came back as the latter, which made every
// quote read "Former member: Deleted message"). Naming the column itself (rt:reply_to) always means
// "the message this one replies to". If the quoted parts ever fail to load, the chat still loads without them,
// so one broken piece can't stop the whole group from opening.
// (Both selects are written out in full so scripts/api-check.mjs can find and test them.)
/** One line for a message (pins, search): its text, or what kind of thing it is. */
function messageLine(m: { kind?: string; body?: string | null }, planTitle?: string, pollQuestion?: string): string {
  switch (m.kind) {
    case 'photo':
      return m.body ? `📷 ${m.body}` : tr('📷 Photo');
    case 'audio':
    case 'voice':
      return tr('🎙️ Voice note');
    case 'plan':
      return `📍 ${planTitle ?? tr('A plan')}`;
    case 'poll':
      return `📊 ${pollQuestion ?? tr('A poll')}`;
    case 'pledge':
      return tr('🤞 A pledge');
    default:
      return m.body ?? '';
  }
}

async function loadMessages(gid: string) {
  const full = await db()
    .from('messages')
    .select(
      'id, user_id, kind, body, plan_id, voice_id, pledge_id, photo_path, audio_path, duration_ms, round_id, poll_id, game_id, game_day, created_at, edited_at, reply_to, reply_post, rt:reply_to(user_id, body, kind), rp:reply_post(user_id, photo_path)'
    )
    .eq('group_id', gid)
    .order('created_at', { ascending: false })
    .limit(100);
  if (!full.error) return full;
  reportError(full.error, 'load-messages');
  return db()
    .from('messages')
    .select(
      'id, user_id, kind, body, plan_id, voice_id, pledge_id, photo_path, audio_path, duration_ms, round_id, poll_id, game_id, game_day, created_at, edited_at, reply_to, reply_post'
    )
    .eq('group_id', gid)
    .order('created_at', { ascending: false })
    .limit(100);
}

async function loadGroupData(gid: string, uid: string, today: string, startDay?: string): Promise<GroupData> {
  const yesterdayDay = dayIST(-1);
  const week = weeklyGame(today);
  const c = db();
  const weekStart = dayIST(-6);
  // Fail any pledges nobody marked in time (so payouts show up), and read game picks from the
  // points shop, since a pick decides today's game.
  const [, picksRes, roundsRes] = await Promise.all([
    c.rpc('settle_pledges', { gid }).then(
      () => undefined,
      () => undefined
    ),
    c.from('game_picks').select('day, user_id, game_id').eq('group_id', gid).gte('day', today),
    c
      .from('game_rounds')
      .select('id, code, game_id, status, started_by, created_at, round_players(user_id, done_at, joined_at)')
      .eq('group_id', gid)
      .gte('created_at', new Date(Date.now() - 2 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(20),
  ]);
  // Live rounds from the last two days. Open ones may need extra data (Whose Photo?, Know Me).
  const roundRows = (roundsRes.error ? [] : (roundsRes.data ?? [])) as any[];
  const roundGames = new Set(roundRows.filter((r) => r.status !== 'done').map((r) => r.game_id as string));
  const picks: Shop['picks'] = {};
  for (const p of (picksRes.data ?? []) as any[]) picks[String(p.day)] = { memberId: p.user_id, gameId: p.game_id };
  const game = gameOfTheDay(gid, today, startDay, picks[today]?.gameId as GameId | undefined);
  const [
    membersRes,
    scoresRes,
    postsRes,
    msgRes,
    plansRes,
    remRes,
    ansRes,
    gameRes,
    voiceRes,
    pledgeRes,
    freeRes,
    weekRes,
    pastRes,
    quizRes,
    missionRes,
    revealRes,
    reactRes,
    titlesRes,
    freezeRes,
    blocksRes,
    reportsRes,
    poolsRes,
    throwbackRes,
    dropRes,
    talkRes,
    liveRes,
    bucketRes,
    collageBackRes,
    pollsRes,
    pinRes,
  ] = await Promise.all([
    c
      .from('group_members')
      .select('user_id, color, role, joined_at, chat_seen_at, profiles(name, home_station, work_station, upi_id, birth_month, birth_day)')
      .eq('group_id', gid)
      .order('joined_at'),
    c.rpc('group_scores', { gid }),
    c.from('daily_posts').select('id, user_id, day, photo_path, created_at').eq('group_id', gid).in('day', [today, yesterdayDay]),
    loadMessages(gid),
    c
      .from('plans')
      .select(
        'id, created_by, title, when_text, where_text, needed, fuse_ends_at, created_at, happens_on, starts_at, plan_rsvps(user_id, value), plan_checkins(user_id, status), plan_photos(id, user_id, photo_path, created_at), plan_splits(payer, total, upi_id, split_shares(user_id, amount, paid))'
      )
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(20),
    c.from('reminders').select('id, created_by, title, due_date, repeat, remind_at').eq('group_id', gid).gte('due_date', today).order('due_date'),
    c.from('daily_answers').select('user_id, body').eq('group_id', gid).eq('day', today),
    c
      .from('game_entries')
      .select('user_id, game_id, cell, photo_path, value, day')
      .eq('group_id', gid)
      .eq('day', today)
      .like('game_id', `${game.id}%`),
    c
      .from('voice_notes')
      .select('id, user_id, day, audio_path, duration_ms, created_at')
      .eq('group_id', gid)
      .gte('day', weekStart)
      .order('day')
      .order('created_at'),
    c
      .from('pledges')
      .select('id, user_id, body, deadline, status, created_at, predictions(user_id, will_happen, stake)')
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(30),
    c.from('availability').select('user_id, day, slot').eq('group_id', gid).gte('day', today),
    c
      .from('game_entries')
      .select('user_id, game_id, cell, photo_path, value, day')
      .eq('group_id', gid)
      .gte('day', week.weekStart)
      .like('game_id', `${week.id}%`),
    game.id === 'whose-photo' || roundGames.has('whose-photo')
      ? c.from('daily_posts').select('id, user_id, day, photo_path').eq('group_id', gid).gte('day', dayIST(-7)).lte('day', dayIST(-2))
      : none,
    game.id === 'know-me' || roundGames.has('know-me') ? c.rpc('know_me_quiz', { gid, d: today }) : none,
    week.id === 'secret-mission' ? c.rpc('my_mission', { gid }) : none,
    week.id === 'secret-mission' ? c.rpc('mission_reveal', { gid }) : none,
    c.from('reactions').select('user_id, target_kind, target_id, emoji').eq('group_id', gid).order('created_at', { ascending: false }).limit(600),
    c.from('member_titles').select('user_id, title, active').eq('group_id', gid),
    c.from('streak_freezes').select('id', { count: 'exact', head: true }).eq('group_id', gid).eq('user_id', uid).is('used_on', null),
    c.from('blocks').select('blocked_id').eq('user_id', uid),
    c
      .from('reports')
      .select('id, reporter, target_kind, target_id, reason, resolved, created_at')
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(50),
    // Gift pools started in the last 60 days (the database hides your own from you).
    c
      .from('gift_pools')
      .select('id, for_user, organizer, idea, upi_id, gift_chips(user_id, amount, paid)')
      .eq('group_id', gid)
      .gte('created_at', new Date(Date.now() - 60 * 86400_000).toISOString())
      .order('created_at', { ascending: false }),
    // Daily photos from "1 month ago today" and the like.
    c
      .from('daily_posts')
      .select('user_id, day, photo_path')
      .eq('group_id', gid)
      .in(
        'day',
        throwbackDays(today).map((t) => t.day)
      )
      .neq('photo_path', 'expired'),
    c
      .from('drop_ins')
      .select('id, user_id, place, note, until, drop_in_replies(user_id, coming)')
      .eq('group_id', gid)
      .eq('ended', false)
      .gt('until', new Date().toISOString())
      .order('until'),
    // Only signals you sent or were sent to come back (the database hides the rest).
    c
      .from('talk_signals')
      .select('id, user_id, kind, note, until, talk_signal_to(user_id, reply)')
      .eq('group_id', gid)
      .eq('ended', false)
      .gt('until', new Date().toISOString()),
    roundRows.length
      ? c
          .from('game_entries')
          .select('user_id, game_id, cell, photo_path, value, day')
          .eq('group_id', gid)
          .like('game_id', 'live:%')
          .gte('created_at', new Date(Date.now() - 2 * 86400000).toISOString())
      : none,
    c
      .from('bucket_items')
      .select('id, title, created_by, created_at, done_at, done_by, photo_path')
      .eq('group_id', gid)
      .order('created_at', { ascending: false })
      .limit(200),
    // Weekly collages from the weeks of "1 month ago today" and the like (the daily photos are gone by then).
    c
      .from('weekly_collages')
      .select('week_start, photo_path')
      .eq('group_id', gid)
      .eq('status', 'done')
      .in(
        'week_start',
        throwbackDays(today).map((t) => mondayOf(t.day))
      ),
    // Polls from the last 60 days with their votes.
    c
      .from('polls')
      .select('id, question, options, created_by, closed_at, poll_votes(user_id, option)')
      .eq('group_id', gid)
      .gte('created_at', new Date(Date.now() - 60 * 86400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(60),
    // The pinned message, with enough of it to show at the top of the chat.
    c.from('chat_pins').select('message_id, pinned_by, m:message_id(user_id, kind, body, plan_id, poll_id)').eq('group_id', gid).maybeSingle(),
  ]);
  const talkSignals: TalkSignal[] = ((talkRes.error ? [] : (talkRes.data ?? [])) as any[]).map((t) => ({
    id: t.id,
    fromId: t.user_id,
    kind: t.kind,
    note: t.note ?? null,
    until: Date.parse(t.until),
    to: ((t.talk_signal_to ?? []) as any[]).map((r) => ({ memberId: r.user_id as string, reply: r.reply ?? null })),
  }));
  const dropIns: DropIn[] = ((dropRes.error ? [] : (dropRes.data ?? [])) as any[]).map((d) => ({
    id: d.id,
    memberId: d.user_id,
    place: d.place,
    note: d.note ?? null,
    until: Date.parse(d.until),
    coming: ((d.drop_in_replies ?? []) as any[]).filter((r) => r.coming).map((r) => r.user_id as string),
    cant: ((d.drop_in_replies ?? []) as any[]).filter((r) => !r.coming).map((r) => r.user_id as string),
  }));
  const throwbackRows = (throwbackRes.error ? [] : (throwbackRes.data ?? [])) as any[];
  const liveRows = ((liveRes as any)?.error ? [] : ((liveRes as any)?.data ?? [])) as any[];
  const bucketRows = (bucketRes.error ? [] : (bucketRes.data ?? [])) as any[];
  const collageBackRows = (collageBackRes.error ? [] : (collageBackRes.data ?? [])) as any[];
  // The longest ago wins: that day's photos if they're still kept, otherwise that week's collage.
  const throwbackPick = throwbackDays(today).find(
    (t) => throwbackRows.some((r) => r.day === t.day) || collageBackRows.some((r) => r.week_start === mondayOf(t.day) && r.photo_path !== 'expired')
  );
  const throwbackCollage = throwbackRows.some((r) => r.day === throwbackPick?.day)
    ? null
    : (collageBackRows.find((r) => r.week_start === mondayOf(throwbackPick?.day ?? '')) ?? null);
  const giftPools: GiftPool[] = ((poolsRes.error ? [] : (poolsRes.data ?? [])) as any[]).map((p) => ({
    id: p.id,
    forId: p.for_user,
    organizerId: p.organizer,
    idea: p.idea,
    upiId: p.upi_id ?? null,
    chips: ((p.gift_chips ?? []) as any[]).map((ch) => ({ memberId: ch.user_id, amount: Number(ch.amount), paid: !!ch.paid })),
  }));
  const blocked = ((blocksRes.error ? [] : (blocksRes.data ?? [])) as any[]).map((b) => b.blocked_id as string);
  const reports: Report[] = ((reportsRes.error ? [] : (reportsRes.data ?? [])) as any[]).map((r) => ({
    id: r.id,
    reporterId: r.reporter,
    kind: r.target_kind,
    targetId: r.target_id,
    reason: r.reason,
    resolved: r.resolved,
    createdAt: Date.parse(r.created_at),
  }));
  const titleRows = (titlesRes.error ? [] : (titlesRes.data ?? [])) as any[];
  const activeTitle = new Map(titleRows.filter((t) => t.active).map((t) => [t.user_id, t.title as string]));
  const shop: Shop = {
    freezes: freezeRes.count ?? 0,
    titles: titleRows.filter((t) => t.user_id === uid).map((t) => t.title),
    picks,
  };
  for (const r of [membersRes, scoresRes, postsRes, msgRes, plansRes, remRes, ansRes, gameRes, voiceRes, pledgeRes, freeRes, weekRes]) {
    if (r.error) throw r.error;
  }
  // The extra game queries are best-effort: if one fails, that game just shows less.

  const posts = (postsRes.data ?? []) as any[];
  const entryRows = (gameRes.data ?? []) as any[];
  const weekRows = (weekRes.data ?? []) as any[];
  const pastRows = (pastRes.error ? [] : (pastRes.data ?? [])) as any[];
  const paths = [
    ...posts.map((p) => p.photo_path as string),
    ...entryRows.filter((e) => e.photo_path).map((e) => e.photo_path as string),
    ...weekRows.filter((e) => e.photo_path).map((e) => e.photo_path as string),
    ...pastRows.map((p) => p.photo_path as string),
    ...((msgRes.data ?? []) as any[]).filter((m) => m.rp?.photo_path).map((m) => m.rp.photo_path as string),
    ...((msgRes.data ?? []) as any[]).filter((m) => m.photo_path && m.photo_path !== 'expired').map((m) => m.photo_path as string),
    ...((plansRes.data ?? []) as any[]).flatMap((p) => (p.plan_photos ?? []).map((ph: any) => ph.photo_path as string)),
    ...throwbackRows.filter((r) => r.day === throwbackPick?.day).map((r) => r.photo_path as string),
    ...(throwbackCollage ? [throwbackCollage.photo_path as string] : []),
    ...liveRows.filter((e) => e.photo_path).map((e) => e.photo_path as string),
    ...bucketRows.filter((b) => b.photo_path && b.photo_path !== 'expired').map((b) => b.photo_path as string),
  ];
  const voiceRows = (voiceRes.data ?? []) as any[];
  // Games keep a voice note's path in the entry's value (Hum It, Secret Mission proof).
  const isVoicePath = (v: unknown) => typeof v === 'string' && v.endsWith('.m4a');
  const gameVoice = [...entryRows, ...weekRows, ...liveRows].filter((e) => isVoicePath(e.value)).map((e) => e.value as string);
  const chatVoice = ((msgRes.data ?? []) as any[]).filter((m) => isVoicePath(m.audio_path)).map((m) => m.audio_path as string);
  const voicePaths = [...voiceRows.map((v) => v.audio_path as string), ...gameVoice, ...chatVoice];
  const [urls, voiceUrls] = await Promise.all([
    paths.length ? viewUrls(paths) : Promise.resolve({} as Record<string, string>),
    voicePaths.length ? viewUrls(voicePaths, 'voice') : Promise.resolve({} as Record<string, string>),
  ]);
  const toEntry = (e: any): GameEntry => ({
    memberId: e.user_id,
    gameId: e.game_id,
    cell: e.cell,
    value: e.value,
    photo: e.photo_path && urls[e.photo_path] ? { uri: urls[e.photo_path] } : null,
    audioUrl: isVoicePath(e.value) ? (voiceUrls[e.value] ?? null) : null,
    day: e.day,
  });
  const entries = entryRows.map(toEntry);
  const rounds: LiveRound[] = roundRows.map((r) => {
    const prefix = `live:${r.code}:`;
    return {
      id: r.id,
      code: r.code,
      gameId: r.game_id,
      status: r.status,
      startedBy: r.started_by,
      createdAt: r.created_at,
      players: ((r.round_players ?? []) as any[])
        .sort((a, b) => String(a.joined_at).localeCompare(String(b.joined_at)))
        .map((p) => ({ id: p.user_id, doneAt: p.done_at })),
      entries: liveRows
        .filter((e) => String(e.game_id).startsWith(prefix))
        .map((e) => ({ ...toEntry(e), gameId: String(e.game_id).slice(prefix.length) })),
    };
  });
  const weekEntries = weekRows.map(toEntry);
  const pastPhotos: PastPhoto[] = pastRows
    .filter((p) => urls[p.photo_path])
    .map((p) => ({ id: p.id, ownerId: p.user_id, photo: { uri: urls[p.photo_path] }, day: p.day }));
  let quiz: Quiz | null = null;
  const quizRows = (quizRes.error ? [] : (quizRes.data ?? [])) as any[];
  if (quizRows.length) {
    const byDay = new Map<string, { memberId: string; body: string }[]>();
    for (const r of quizRows) {
      const d = String(r.q_day);
      byDay.set(d, [...(byDay.get(d) ?? []), { memberId: r.option_user, body: r.body }]);
    }
    quiz = {
      featuredId: quizRows[0].featured,
      questions: [...byDay.entries()].map(([d, options]) => ({ day: d, question: questionOfTheDay(gid, d), options })),
    };
  }
  const missionRow = (missionRes.error ? [] : (missionRes.data ?? []))[0] as any;
  const mission: Mission | null = missionRow ? { targetId: missionRow.target, task: missionRow.task } : null;
  const reveal: MissionReveal[] = ((revealRes.error ? [] : (revealRes.data ?? [])) as any[]).map((r) => ({
    memberId: r.user_id,
    targetId: r.target,
    task: r.task,
    weekStart: String(r.week_start),
  }));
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
      role: m.role,
      photo: post && urls[post.photo_path] ? { uri: urls[post.photo_path] } : undefined,
      postId: post?.id,
      title: activeTitle.get(m.user_id) ?? null,
      postedAt: post ? timeLabel(post.created_at) : undefined,
      points: s?.week_points ?? 0,
      total: s?.total_points ?? 0,
      streak: s?.streak ?? 0,
      homeStation: m.profiles?.home_station ?? null,
      upiId: m.profiles?.upi_id ?? null,
      birthday: m.profiles?.birth_month ? { month: m.profiles.birth_month, day: m.profiles.birth_day } : null,
      workStation: m.profiles?.work_station ?? null,
    };
  });
  const seen: Record<string, string | null> = Object.fromEntries(memberRows.map((m) => [m.user_id as string, m.chat_seen_at ?? null]));

  const yesterday = posts.filter((p) => p.day === yesterdayDay && urls[p.photo_path]).map((p) => ({ uri: urls[p.photo_path] }));

  const rows = ((msgRes.data ?? []) as any[]).reverse();
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  // The quoted message: from the link if it came back as a single row, otherwise from the loaded chat.
  const quoted = (m: any) => (m.rt && !Array.isArray(m.rt) ? m.rt : byId.get(String(m.reply_to)));
  const messages: Message[] = rows.map((m): Message => {
    const base = {
      id: String(m.id),
      memberId: m.user_id ?? 'unknown',
      time: timeLabel(m.created_at),
      day: todayIST(Date.parse(m.created_at)),
      at: String(m.created_at),
    };
    if (m.kind === 'plan') return { ...base, type: 'plan', planId: m.plan_id };
    if (m.kind === 'voice') return { ...base, type: 'voice', voiceId: m.voice_id };
    if (m.kind === 'pledge') return { ...base, type: 'pledge', pledgeId: m.pledge_id };
    if (m.kind === 'round') return { ...base, type: 'round', roundId: m.round_id };
    if (m.kind === 'poll') return { ...base, type: 'poll', pollId: m.poll_id };
    if (m.kind === 'grid' && m.game_id && m.game_day)
      return { ...base, type: 'grid', gameId: m.game_id, gameDay: m.game_day, photo: m.photo_path && urls[m.photo_path] ? { uri: urls[m.photo_path] } : null };
    let replyTo: ReplyRef | undefined;
    if (m.reply_to) {
      const q = quoted(m);
      replyTo = {
        kind: 'message',
        id: String(m.reply_to),
        memberId: q?.user_id ?? 'unknown',
        text: q ? quoteText(q.kind, q.body) : tr('Earlier message'),
      };
    } else if (m.reply_post)
      replyTo = {
        kind: 'post',
        id: m.reply_post,
        memberId: (Array.isArray(m.rp) ? m.rp[0] : m.rp)?.user_id ?? 'unknown',
        photo: (() => {
          const rp = Array.isArray(m.rp) ? m.rp[0] : m.rp;
          return rp && urls[rp.photo_path] ? { uri: urls[rp.photo_path] } : null;
        })(),
      };
    if (m.kind === 'photo')
      return { ...base, type: 'photo', photo: urls[m.photo_path] ? { uri: urls[m.photo_path] } : null, caption: m.body ?? undefined, replyTo };
    if (m.kind === 'audio')
      return { ...base, type: 'audio', url: voiceUrls[m.audio_path] ?? null, durationMs: m.duration_ms ?? 0, replyTo, expired: m.audio_path === 'expired' };
    return { ...base, type: 'text', text: m.body ?? '', replyTo, edited: !!m.edited_at };
  });

  const reactions: Record<string, Reaction[]> = {};
  for (const r of (reactRes.error ? [] : (reactRes.data ?? [])) as any[]) {
    const k = `${r.target_kind}:${r.target_id}`;
    (reactions[k] ??= []).push({ memberId: r.user_id, emoji: r.emoji as Emoji });
  }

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
    happensOn: p.happens_on ?? null,
    startsAt: p.starts_at ? String(p.starts_at).slice(0, 5) : null,
    checkins: Object.fromEntries((p.plan_checkins ?? []).map((c: any) => [c.user_id, c.status as CheckIn])),
    photos: [...(p.plan_photos ?? [])]
      .sort((a: any, b: any) => a.created_at.localeCompare(b.created_at))
      .filter((ph: any) => urls[ph.photo_path])
      .map((ph: any) => ({ id: ph.id, memberId: ph.user_id, photo: { uri: urls[ph.photo_path] } })),
    split: toSplit(Array.isArray(p.plan_splits) ? p.plan_splits[0] : p.plan_splits),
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
  const answers = myAnswer ? [myAnswer, ...answerRows.filter((a) => a.user_id !== uid)].map((a) => ({ memberId: a.user_id, text: a.body })) : [];

  const { myCells, myValue, progress, results } = deriveGame(game, entries, uid);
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
    seen,
    captainId,
    yesterday,
    messages,
    plans,
    reminders,
    answer: myAnswer?.body ?? null,
    answers,
    gameState: { game, myCells, myValue, progress, results, captionPhoto, entries, pastPhotos, quiz, pickedBy: picks[today]?.memberId },
    weekly: { game: week, entries: weekEntries, mission, reveal },
    postedToday: todayPosts.has(uid),
    myPhotoPath: todayPosts.get(uid)?.photo_path ?? null,
    voiceNotes,
    myVoicePath: voiceRows.find((v) => v.user_id === uid && v.day === today)?.audio_path ?? null,
    pledges,
    freeTimes,
    reactions,
    shop,
    blocked,
    reports,
    giftPools,
    dropIns,
    talkSignals,
    rounds,
    pin: (() => {
      const p = pinRes.error ? null : (pinRes.data as any);
      const m = p ? (Array.isArray(p.m) ? p.m[0] : p.m) : null;
      if (!p || !m) return null;
      const plan = ((plansRes.data ?? []) as any[]).find((x) => x.id === m.plan_id);
      const poll = ((pollsRes.data ?? []) as any[]).find((x) => x.id === m.poll_id);
      return {
        messageId: String(p.message_id),
        pinnedBy: p.pinned_by ?? null,
        memberId: m.user_id ?? 'unknown',
        text: messageLine(m, plan?.title, poll?.question),
      };
    })(),
    polls: Object.fromEntries(
      ((pollsRes.error ? [] : (pollsRes.data ?? [])) as any[]).map((p) => [
        p.id,
        {
          id: p.id,
          question: p.question,
          options: p.options ?? [],
          createdBy: p.created_by ?? null,
          closed: !!p.closed_at,
          votes: Object.fromEntries(((p.poll_votes ?? []) as any[]).filter((v) => v.option !== null).map((v) => [v.user_id, v.option as number])),
        } as Poll,
      ])
    ),
    bucket: bucketRows.map((b) => ({
      id: b.id,
      title: b.title,
      createdBy: b.created_by ?? null,
      createdAt: Date.parse(b.created_at),
      doneAt: b.done_at ? Date.parse(b.done_at) : null,
      doneBy: b.done_by ?? null,
      photo: b.photo_path && urls[b.photo_path] ? { uri: urls[b.photo_path] } : null,
    })),
    throwback: throwbackPick
      ? {
          ...throwbackPick,
          photos: throwbackRows
            .filter((r) => r.day === throwbackPick.day && urls[r.photo_path])
            .map((r) => ({ memberId: r.user_id as string, image: { uri: urls[r.photo_path] } })),
          collage: throwbackCollage && urls[throwbackCollage.photo_path] ? { uri: urls[throwbackCollage.photo_path] } : undefined,
          week: throwbackCollage ? mondayOf(throwbackPick.day) : undefined,
        }
      : null,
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
  const [revealed, setRevealed] = useState<Record<string, string | null>>({});
  const [prefs, setPrefs] = useState<NotifyPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    loadPrefs().then(setPrefs);
  }, []);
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
    db()
      .auth.getSession()
      .then(({ data: d }) => {
        setSession(d.session);
        setAuthChecked(true);
        // On the web, Google's one-time code has been used by now: tidy it out of the address bar.
        if (Platform.OS === 'web' && typeof window !== 'undefined' && /[?&]code=/.test(window.location.search)) {
          window.history.replaceState(null, '', '/');
        }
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
      const next = await loadGroupData(groupId, uid, today, groups?.find((g) => g.id === groupId)?.startDay);
      setData((prev) => (prev ? keepSame(prev, next) : next));
    } catch (e) {
      reportError(e, 'load group');
      show(friendly(e), 'error');
    }
  }, [uid, groupId, today, show, groups]);

  const reloadSoon = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(reload, 400);
  }, [reload]);

  // Chat's fast lane: a new text message goes straight into the list, without reloading the whole group.
  // tempId = the "Sending…" copy shown while your own message was on its way.
  const addTextMessage = useCallback((row: any, tempId?: string, reply?: ReplyRef) => {
    setData((d) => {
      if (!d) return d;
      const id = String(row.id);
      // Work out what it replies to from what's already on screen.
      let replyTo = reply;
      if (!replyTo && row.reply_to) {
        const orig = d.messages.find((m) => m.id === String(row.reply_to));
        replyTo = {
          kind: 'message',
          id: String(row.reply_to),
          memberId: orig?.memberId ?? 'unknown',
          text: orig ? quoteText(orig.type, orig.type === 'text' ? orig.text : orig.type === 'photo' ? orig.caption : null) : tr('Earlier message'),
        };
      } else if (!replyTo && row.reply_post) {
        const owner = d.members.find((m) => m.postId === row.reply_post);
        replyTo = { kind: 'post', id: row.reply_post, memberId: owner?.id ?? 'unknown', photo: owner?.photo ?? null };
      }
      const msg: Message = {
        id,
        type: 'text',
        memberId: row.user_id ?? 'unknown',
        text: row.body ?? '',
        time: timeLabel(row.created_at),
        day: todayIST(Date.parse(row.created_at)),
        at: String(row.created_at),
        replyTo,
      };
      const isMyCopy = (m: Message) =>
        m.id === tempId || (!tempId && m.type === 'text' && m.pending && m.memberId === msg.memberId && m.text === msg.text);
      if (d.messages.some((m) => m.id === id)) return { ...d, messages: d.messages.filter((m) => m.id !== tempId) };
      const at = d.messages.findIndex(isMyCopy);
      const messages = at >= 0 ? d.messages.map((m, i) => (i === at ? msg : m)) : [...d.messages, msg];
      return { ...d, messages };
    });
  }, []);

  const setReaction = useCallback((key: string, memberId: string, emoji: Emoji | null) => {
    setData((d) => {
      if (!d) return d;
      const list = (d.reactions[key] ?? []).filter((r) => r.memberId !== memberId);
      return { ...d, reactions: { ...d.reactions, [key]: emoji ? [...list, { memberId, emoji }] : list } };
    });
  }, []);

  // A poll vote (yours at once, others' as they come in), without a full reload.
  const setPollVote = useCallback((pollId: string, memberId: string, option: number | null) => {
    setData((d) => {
      const p = d?.polls[pollId];
      if (!d || !p) return d;
      const votes = { ...p.votes };
      if (option === null || option === undefined) delete votes[memberId];
      else votes[memberId] = option;
      return { ...d, polls: { ...d.polls, [pollId]: { ...p, votes } } };
    });
  }, []);

  // "Seen" times change every time someone reads the chat, so they're patched in place (no reload).
  const membersRef = useRef<Member[]>([]);
  membersRef.current = data?.members ?? [];
  const roundStatusRef = useRef<Record<string, string>>({});
  roundStatusRef.current = Object.fromEntries((data?.rounds ?? []).map((r) => [r.id, r.status]));
  const setSeen = useCallback((memberId: string, at: string | null) => {
    setData((d) => (d && d.seen[memberId] !== at ? { ...d, seen: { ...d.seen, [memberId]: at } } : d));
  }, []);

  // Who's typing: each "typing" signal counts for 4 seconds; a message from them clears it.
  const [typingMap, setTypingMap] = useState<Record<string, number>>({});
  const channelRef = useRef<ReturnType<typeof db>['channel'] extends (...a: any) => infer C ? C | null : any>(null);
  const lastTypingSent = useRef(0);
  const stopTyping = useCallback((who: string) => {
    setTypingMap((t) => {
      if (!(who in t)) return t;
      const next = { ...t };
      delete next[who];
      return next;
    });
  }, []);
  useEffect(() => {
    if (!Object.keys(typingMap).length) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingMap((t) => {
        const live = Object.fromEntries(Object.entries(t).filter(([, until]) => until > now));
        return Object.keys(live).length === Object.keys(t).length ? t : live;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [typingMap]);

  // Marking the chat as read is throttled: at most one call every few seconds while you're reading.
  const lastSeenCall = useRef(0);
  const seenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!groupId) return;
    AsyncStorage.setItem(LAST_GROUP, groupId).catch(() => {});
    setData(null);
    reload();
    const channel = db().channel(`group-${groupId}`);
    const tables = [
      'messages',
      'daily_posts',
      'plans',
      'reminders',
      'daily_answers',
      'game_entries',
      'group_members',
      'points_ledger',
      'voice_notes',
      'pledges',
      'availability',
      'member_titles',
      'game_picks',
      'reports',
      'gift_pools',
      'drop_ins',
      'talk_signals',
      'game_rounds',
      'bucket_items',
      'polls',
      'chat_pins',
    ];
    for (const table of tables) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `group_id=eq.${groupId}` }, (change: any) => {
        if (table === 'messages' && change.eventType === 'INSERT') stopTyping(change.new?.user_id);
        if (table === 'messages' && change.eventType === 'INSERT' && change.new?.kind === 'text') addTextMessage(change.new);
        else if (table === 'messages' && change.eventType === 'UPDATE' && change.new?.kind === 'text' && change.new?.edited_at) {
          // Someone edited a message: change just that one.
          const row = change.new;
          setData((d) =>
            d ? { ...d, messages: d.messages.map((m) => (m.id === String(row.id) && m.type === 'text' ? { ...m, text: row.body ?? m.text, edited: true } : m)) } : d
          );
        } else if (table === 'group_members' && change.eventType === 'UPDATE' && isSeenOnly(change.new))
          setSeen(change.new.user_id, change.new.chat_seen_at);
        // A party game moving on changes its round row on every move; the game screen follows those
        // itself, so the app only reloads when a round starts or ends.
        else if (table === 'game_rounds' && change.eventType === 'UPDATE' && roundStatusRef.current[change.new?.id] === change.new?.status) return;
        else reloadSoon();
      });
    }
    // Only someone's "last read" time changed (same colour and role as we have): no reload needed.
    function isSeenOnly(row: any) {
      const m = membersRef.current.find((x) => x.id === row?.user_id);
      return !!m && m.color === row.color && (m.role ?? 'member') === row.role;
    }
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'poll_votes', filter: `group_id=eq.${groupId}` }, (change: any) => {
      const row = change.new;
      if (row?.poll_id && row?.user_id) setPollVote(row.poll_id, row.user_id, row.option ?? null);
    });
    // Reactions also skip the full reload: they're applied straight to the list.
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, (change: any) => {
      const row = change.eventType === 'DELETE' ? change.old : change.new;
      if (!row?.target_kind || !row?.target_id || !row?.user_id) return;
      if (change.eventType !== 'DELETE' && row.group_id !== groupId) return;
      setReaction(`${row.target_kind}:${row.target_id}`, row.user_id, change.eventType === 'DELETE' ? null : row.emoji);
    });
    for (const t of [
      'plan_rsvps',
      'plan_checkins',
      'plan_photos',
      'plan_splits',
      'split_shares',
      'gift_chips',
      'drop_in_replies',
      'talk_signal_to',
      'round_players',
    ]) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, reloadSoon);
    }
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'predictions' }, reloadSoon);
    channel.on('broadcast', { event: 'typing' }, ({ payload }: any) => {
      const who = payload?.u;
      if (typeof who === 'string' && who !== uid) setTypingMap((t) => ({ ...t, [who]: Date.now() + 4000 }));
    });
    channel.subscribe();
    channelRef.current = channel;
    // Live updates pause while the app is in the background, so catch up when it comes back.
    const resume = AppState.addEventListener('change', (s) => s === 'active' && reloadSoon());
    return () => {
      resume.remove();
      channelRef.current = null;
      setTypingMap({});
      db().removeChannel(channel);
    };
  }, [groupId, uid, reload, reloadSoon, addTextMessage, setReaction, setSeen, stopTyping]);

  // Keep the next week of notifications in step with the group.
  useEffect(() => {
    if (!data || !group) return;
    const playedToday = hasPlayed(data.gameState.game, data.gameState.progress, uid ?? '');
    const answeredToday = data.answer !== null;
    const picks = Object.fromEntries(Object.entries(data.shop.picks).map(([d, p]) => [d, p.gameId as GameId]));
    const myPlans = data.plans
      .filter((p) => p.happensOn && p.rsvps[uid ?? ''] === 'in' && planStatus(p) === 'locked')
      .map((p) => ({ title: p.title, where: p.where, happensOn: p.happensOn!, startsAt: p.startsAt ?? null }));
    const sig = JSON.stringify([
      group.id,
      group.name,
      group.startDay,
      today,
      data.postedToday,
      playedToday,
      answeredToday,
      data.reminders,
      picks,
      myPlans,
      prefs,
    ]);
    if (sig === notifSignature.current) return;
    notifSignature.current = sig;
    scheduleWeek({
      groupId: group.id,
      groupName: group.name,
      groupStart: group.startDay,
      postedToday: data.postedToday,
      playedToday,
      answeredToday,
      reminders: data.reminders,
      picks,
      plans: myPlans,
      prefs,
    }).catch(() => {});
  }, [data, group, today, uid, prefs]);

  // Keep the Android home-screen widget current: your streak, today's post, and the group's.
  useEffect(() => {
    if (!data || !group || !uid) return;
    const meNow = data.members.find((m) => m.id === uid);
    if (!meNow) return;
    const activeToday = data.postedToday || data.answer !== null || hasPlayed(data.gameState.game, data.gameState.progress, uid);
    updateWidget({
      name: meNow.name,
      color: meNow.color,
      streak: meNow.streak,
      // Any of the day's 3 things keeps the streak; a live streak with none done today means yesterday.
      postedDay: activeToday ? today : meNow.streak > 0 ? dayIST(-1) : null,
      photoToday: data.postedToday,
      day: today,
      groupName: group.name,
      posted: data.members.filter((m) => m.photo).length,
      members: data.members.length,
    }).catch(() => {});
  }, [data, group, uid, today]);

  // Tell the server which language your notifications should be in (Us → Appearance).
  useEffect(() => {
    if (!uid) return;
    db()
      .from('profiles')
      .update({ lang })
      .eq('id', uid)
      .then(() => {});
  }, [uid]);

  // Tell the server where to send chat pushes for this phone (only on app builds that support it).
  const pushRef = useRef<string | null>(null);
  useEffect(() => {
    if (!uid) return;
    pushToken().then((t) => {
      if (!t) return;
      pushRef.current = t;
      db()
        .rpc('register_push_token', { t })
        .then(() => {});
    });
  }, [uid]);

  // Runs an action, shows any error in plain words, then refreshes. Buttons unlock as soon as the action
  // itself is done; the refresh that follows happens in the background (it can take a second or two).
  const act = useCallback(
    async (fn: () => Promise<void>, refresh: 'data' | 'groups' | 'none' = 'data') => {
      setBusy(true);
      try {
        await fn();
      } catch (e) {
        reportError(e, 'action');
        show(friendly(e), 'error');
        setBusy(false);
        return;
      }
      setBusy(false);
      try {
        if (refresh === 'data') await reload();
        if (refresh === 'groups') await refreshGroups();
      } catch (e) {
        reportError(e, 'refresh');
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
    const game = data?.gameState.game ?? gameOfTheDay(gid || 'none', today, group?.startDay);

    // Shows a change to a live round straight away (the database confirms it a moment later).
    const patchRound = (rid: string, f: (r: LiveRound) => LiveRound) =>
      setData((d) => (d ? { ...d, rounds: d.rounds.map((r) => (r.id === rid ? f(r) : r)) } : d));

    // Party games: every call goes to the database, which referees (see migration 0024).
    const ok = async (fn: () => Promise<void>) => {
      let done = false;
      await act(async () => {
        await fn();
        done = true;
      }, 'none');
      return done;
    };
    const party: PartyApi = {
      load: async (rid) => {
        const asked = Date.now();
        const { data: st, error } = await db().rpc('party_state', { rid });
        if (error || !st) return null;
        const x = st as any;
        const back = Date.now();
        return {
          round: {
            status: x.round.status,
            settings: x.round.settings ?? {},
            match: x.round.match,
            step: x.round.step,
            kind: x.round.kind ?? null,
            users: x.round.users ?? [],
            turn: x.round.turn ?? null,
            data: x.round.data ?? {},
            endsAt: x.round.endsAt ?? null,
            version: x.round.version ?? 0,
          },
          moves: x.moves ?? [],
          words: x.words ?? [],
          prompt: x.prompt ?? null,
          tally: x.tally ?? undefined,
          clockOffset: Date.parse(x.now) - (asked + back) / 2,
        };
      },
      watch: (rid, onChange) => {
        const ch = db().channel(`party-${rid}-${Math.random().toString(36).slice(2, 8)}`);
        ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rounds', filter: `id=eq.${rid}` }, () => onChange());
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'round_players', filter: `round_id=eq.${rid}` }, () => onChange());
        ch.subscribe();
        const resume = AppState.addEventListener('change', (st) => st === 'active' && onChange());
        return () => {
          resume.remove();
          db().removeChannel(ch);
        };
      },
      begin: (rid, settings, first) =>
        ok(async () => {
          const { error } = await db().rpc('begin_party', { rid, s: settings, first });
          if (error) throw error;
        }),
      move: (rid, kind, value = null, target = null, num = null) =>
        ok(async () => {
          const { error } = await db().rpc('party_move', { rid, kind, val: value, tgt: target, n: num });
          if (error) throw error;
        }),
      advance: async (rid, fm, fs, next) => {
        const { data: moved, error } = await db().rpc('party_advance', { rid, fm, fs, next });
        return !error && moved === true;
      },
      spySetup: (rid, crowd, odd, spies) =>
        ok(async () => {
          const { error } = await db().rpc('spy_setup', { rid, crowd, odd, spies });
          if (error) throw error;
        }),
    };

    // Saves a game row (with any photo or voice note uploaded first) and optional secret.
    const playEntry: Store['playEntry'] = async (input) => {
      let saved = false;
      await act(async () => {
        let photoPath: string | null = null;
        let value: string | null = input.value ?? null;
        if (input.photoUri) photoPath = await uploadPhoto(input.photoUri, gid, uid!, today);
        if (input.audio) value = await uploadVoice(input.audio.uri, gid, uid!, today);
        const rows = input.rows
          ? input.rows.map((r) => ({ cell: r.cell, value: r.value, photo_path: null as string | null }))
          : [{ cell: input.cell ?? 0, value, photo_path: photoPath }];
        const { error } = await db()
          .from('game_entries')
          .upsert(
            rows.map((r) => ({ group_id: gid, user_id: uid, day: today, game_id: input.gameId, ...r })),
            { onConflict: 'group_id,user_id,day,game_id,cell' }
          );
        if (error) throw error;
        if (input.secret) {
          const { error: e2 } = await db()
            .from('game_secrets')
            .upsert(
              { group_id: gid, user_id: uid, day: today, game_id: input.gameId, secret: input.secret },
              { onConflict: 'group_id,user_id,day,game_id' }
            );
          if (e2) throw e2;
        }
        if (input.toast) show(input.toast, 'points');
        saved = true;
      });
      return saved;
    };

    return {
      mode: 'live',
      status,
      busy,
      toast,

      signIn: () =>
        act(async () => {
          if (Platform.OS === 'web') {
            // The web version goes to Google and comes straight back to this page.
            const { error } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/` } });
            if (error) throw error;
            return;
          }
          const { data: d, error } = await db().auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo, skipBrowserRedirect: true },
          });
          if (error) throw error;
          const res = await WebBrowser.openAuthSessionAsync(d?.url ?? '', redirectTo);
          if (res.type !== 'success') return;
          const params = authParams(res.url);
          if (params.error) throw new Error(tr('Google sign-in failed: {0}. Try again.', params.error_description ?? params.error));
          if (params.code) {
            const { error: e2 } = await db().auth.exchangeCodeForSession(params.code);
            if (e2) throw e2;
          } else if (params.access_token) {
            const { error: e2 } = await db().auth.setSession({ access_token: params.access_token, refresh_token: params.refresh_token });
            if (e2) throw e2;
          }
        }, 'none'),
      signOut: () =>
        act(async () => {
          // Stop chat pushes to this phone for the account that's leaving.
          if (pushRef.current) await db().rpc('unregister_push_token', { t: pushRef.current });
          await db().auth.signOut();
        }, 'none'),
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
      seenAt: data?.seen ?? EMPTY_SEEN,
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
          if (first) show(tr('+10  Photo posted. Streak saved!'), 'points');
        }),

      gameState: data?.gameState ?? {
        game,
        myCells: Array(9).fill(null),
        myValue: null,
        progress: {},
        results: [],
        entries: [],
        pastPhotos: [],
        quiz: null,
      },
      fillCell: async (index, uri) => {
        const before = data?.gameState.myCells.filter(Boolean).length ?? 0;
        const had = data?.gameState.myCells[index];
        await playEntry({ gameId: game.id, cell: index, photoUri: uri, toast: before === 8 && !had ? tr('+10  {0} done!', game.name) : undefined });
      },
      playValue: async (value) => {
        const first = !data?.gameState.myValue;
        await playEntry({
          gameId: game.id,
          cell: 0,
          value,
          toast: first ? (game.id === 'most-likely' ? tr('+10  Vote in!') : tr('+10  Caption in!')) : undefined,
        });
      },
      weekly: data?.weekly ?? { game: weeklyGame(today), entries: [], mission: null, reveal: [] },
      playEntry,
      revealed,
      revealSecret: async (gameId, authorId, day) => {
        const d = day ?? today;
        const key = `${gameId}|${authorId}|${d}`;
        const { data: s, error } = await db().rpc('reveal_secret', { gid, author: authorId, d, gname: gameId });
        if (!error) setRevealed((r) => ({ ...r, [key]: (s as string | null) ?? null }));
      },
      practice: false,

      submitGrid: async (gameId) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('submit_grid', { gid, game: gameId, d: today });
          if (error) throw error;
          ok = true;
        });
        return ok;
      },
      attachGridPicture: async (messageId, uri) => {
        if (!gid || !uid) return;
        const path = await uploadPhoto(uri, gid, uid, today, 0.8);
        const { error } = await db().rpc('set_grid_picture', { mid: Number(messageId), path });
        if (error) throw error;
      },

      rounds: data?.rounds ?? [],
      startRound: async (gameId) => {
        let id: string | null = null;
        await act(async () => {
          const { data: r, error } = await db().rpc('start_round', { gid, game: gameId });
          if (error) throw error;
          id = (r as any)?.id ?? null;
        });
        return id;
      },
      joinRound: (rid) =>
        act(async () => {
          patchRound(rid, (r) => (r.players.some((p) => p.id === uid) ? r : { ...r, players: [...r.players, { id: uid!, doneAt: null }] }));
          const { error } = await db().rpc('join_round', { rid });
          if (error) throw error;
        }),
      beginRound: (rid) =>
        act(async () => {
          const { error } = await db().rpc('begin_round', { rid });
          if (error) throw error;
        }),
      finishMyRound: (rid) =>
        act(async () => {
          patchRound(rid, (r) => ({ ...r, players: r.players.map((p) => (p.id === uid ? { ...p, doneAt: new Date().toISOString() } : p)) }));
          const { error } = await db().rpc('finish_my_round', { rid });
          if (error) throw error;
        }),
      endRound: (rid) =>
        act(async () => {
          patchRound(rid, (r) => ({ ...r, status: 'done' }));
          const { error } = await db().rpc('end_round', { rid });
          if (error) throw error;
        }),
      party,

      pin: data?.pin ?? null,
      pinMessage: (messageId) =>
        act(async () => {
          const { error } = await db().rpc('pin_message', { mid: Number(messageId) });
          if (error) throw error;
          show(tr('📌 Pinned to the top of the chat'), 'points');
        }),
      unpinMessage: () =>
        act(async () => {
          const { error } = await db().rpc('unpin_message', { gid });
          if (error) throw error;
        }),
      searchMessages: async (query) => {
        if (!gid || query.trim().length < 2) return [];
        const { data: rows, error } = await db().rpc('search_messages', { gid, q: query.trim() });
        if (error) {
          show(friendly(error), 'error');
          return [];
        }
        return ((rows ?? []) as any[]).map((r) => ({
          id: String(r.id),
          memberId: r.user_id ?? 'unknown',
          text: messageLine(r),
          at: String(r.created_at),
        }));
      },
      messageContext: async (messageId) => {
        const { data: rows, error } = await db().rpc('message_context', { mid: Number(messageId) });
        if (error) return [];
        return ((rows ?? []) as any[]).map((r) => ({
          id: String(r.id),
          memberId: r.user_id ?? 'unknown',
          text: messageLine(r),
          at: String(r.created_at),
        }));
      },
      polls: data?.polls ?? {},
      createPoll: async (question, options) => {
        try {
          const { error } = await db().rpc('create_poll', { gid, q: question, opts: options });
          if (error) throw error;
          reload();
          return true;
        } catch (e) {
          show(friendly(e), 'error');
          return false;
        }
      },
      votePoll: async (pollId, option) => {
        if (uid) setPollVote(pollId, uid, option); // shows at once
        const { error } = await db().rpc('vote_poll', { pid: pollId, opt: option });
        if (error) {
          show(friendly(error), 'error');
          reload();
        }
      },
      closePoll: (pollId) =>
        act(async () => {
          const { error } = await db().rpc('close_poll', { pid: pollId });
          if (error) throw error;
        }),
      loadMemories: async () => {
        if (!gid) return [];
        const { data: rows, error } = await db()
          .from('weekly_collages')
          .select('week_start, photo_path, awards')
          .eq('group_id', gid)
          .eq('status', 'done')
          .order('week_start', { ascending: false })
          .limit(60);
        if (error) {
          show(friendly(error), 'error');
          return [];
        }
        const list = (rows ?? []) as any[];
        const urls = await viewUrls(list.map((r) => r.photo_path as string).filter((p) => p && p !== 'expired'));
        return list.map((r) => ({
          week: String(r.week_start),
          photo: urls[r.photo_path] ? { uri: urls[r.photo_path] } : null,
          awards: r.awards ?? null,
        }));
      },
      bucket: data?.bucket ?? [],
      addBucketItem: (title) =>
        act(async () => {
          const { error } = await db().from('bucket_items').insert({ group_id: gid, created_by: uid, title: title.trim() });
          if (error) throw error;
        }),
      removeBucketItem: (id) =>
        act(async () => {
          const { error } = await db().from('bucket_items').delete().eq('id', id);
          if (error) throw error;
        }),
      completeBucketItem: (id, photoUri) =>
        act(async () => {
          const path = await uploadPhoto(photoUri, gid, uid!, today);
          const { error } = await db().rpc('complete_bucket_item', { bid: id, path });
          if (error) throw error;
          show(tr('Ticked off! The photo is in the chat too.'), 'points');
        }),

      question: questionOfTheDay(gid || 'none', today),
      answer: data?.answer ?? null,
      answers: (data?.answers ?? []).filter((a) => !data?.blocked.includes(a.memberId)),
      answerQuestion: (text) =>
        act(async () => {
          const { error } = await db().from('daily_answers').insert({ group_id: gid, user_id: uid, day: today, body: text });
          if (error) throw error;
          show(tr('+5  Answer in. Here’s what everyone said.'), 'points');
        }),

      voiceSupported: Platform.OS !== 'web',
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
          if (first) show(tr('+5  Voice note posted!'), 'points');
        }),

      // Messages from people you've blocked are hidden (plan and pledge cards stay).
      messages: (data?.messages ?? []).filter((m) => !(m.type !== 'plan' && m.type !== 'pledge' && data?.blocked.includes(m.memberId))),
      // Photos and voice notes show at once as "Sending…" while they upload, then the chat reloads.
      sendPhoto: async (uri, caption, replyTo) => {
        const tempId = `tmp-${Date.now()}`;
        const temp: Message = {
          id: tempId,
          type: 'photo',
          memberId: uid!,
          photo: { uri },
          caption,
          time: tr('Sending…'),
          day: todayIST(),
          at: new Date().toISOString(),
          pending: true,
          replyTo,
        };
        setData((d) => (d ? { ...d, messages: [...d.messages, temp] } : d));
        try {
          const path = await uploadPhoto(uri, gid, uid!, today);
          const { error } = await db()
            .from('messages')
            .insert({
              group_id: gid,
              user_id: uid,
              kind: 'photo',
              photo_path: path,
              body: caption?.trim() || null,
              reply_to: replyTo?.kind === 'message' ? Number(replyTo.id) : null,
              reply_post: replyTo?.kind === 'post' ? replyTo.id : null,
            });
          if (error) throw error;
          await reload();
        } catch (e) {
          setData((d) => (d ? { ...d, messages: d.messages.filter((m) => m.id !== tempId) } : d));
          show(friendly(e), 'error');
        }
      },
      sendAudio: async (uri, durationMs, replyTo) => {
        const tempId = `tmp-${Date.now()}`;
        const ms = Math.max(500, Math.min(180_000, Math.round(durationMs)));
        const temp: Message = {
          id: tempId,
          type: 'audio',
          memberId: uid!,
          url: null,
          durationMs: ms,
          time: tr('Sending…'),
          day: todayIST(),
          at: new Date().toISOString(),
          pending: true,
          replyTo,
        };
        setData((d) => (d ? { ...d, messages: [...d.messages, temp] } : d));
        try {
          const path = await uploadVoice(uri, gid, uid!, today);
          const { error } = await db()
            .from('messages')
            .insert({
              group_id: gid,
              user_id: uid,
              kind: 'audio',
              audio_path: path,
              duration_ms: ms,
              reply_to: replyTo?.kind === 'message' ? Number(replyTo.id) : null,
              reply_post: replyTo?.kind === 'post' ? replyTo.id : null,
            });
          if (error) throw error;
          await reload();
        } catch (e) {
          setData((d) => (d ? { ...d, messages: d.messages.filter((m) => m.id !== tempId) } : d));
          show(friendly(e), 'error');
        }
      },
      // Shows the message at once as "Sending…", then swaps in the saved one. No full reload.
      sendMessage: async (text, replyTo) => {
        const tempId = `tmp-${Date.now()}`;
        setData((d) =>
          d
            ? {
                ...d,
                messages: [
                  ...d.messages,
                  {
                    id: tempId,
                    type: 'text',
                    memberId: uid!,
                    text,
                    time: 'Sending…',
                    day: todayIST(),
                    at: new Date().toISOString(),
                    pending: true,
                    replyTo,
                  },
                ],
              }
            : d
        );
        const { data: row, error } = await db()
          .from('messages')
          .insert({
            group_id: gid,
            user_id: uid,
            body: text,
            reply_to: replyTo?.kind === 'message' ? Number(replyTo.id) : null,
            reply_post: replyTo?.kind === 'post' ? replyTo.id : null,
          })
          .select('id, user_id, kind, body, created_at, reply_to, reply_post')
          .single();
        if (error || !row) {
          setData((d) => (d ? { ...d, messages: d.messages.filter((m) => m.id !== tempId) } : d));
          show(friendly(error ?? new Error('Message not sent')), 'error');
          return;
        }
        addTextMessage(row, tempId, replyTo);
      },
      editMessage: async (id, text) => {
        const t = text.trim();
        if (!t) return false;
        const { error } = await db().rpc('edit_message', { mid: Number(id), new_body: t });
        if (error) {
          show(/15 minutes/.test(error.message) ? tr('You can only edit a message for 15 minutes.') : friendly(error), 'error');
          return false;
        }
        setData((d) =>
          d ? { ...d, messages: d.messages.map((m) => (m.id === id && m.type === 'text' && m.text !== t ? { ...m, text: t, edited: true } : m)) } : d
        );
        return true;
      },
      isAdmin: group?.role === 'admin',
      renameGroup: (name) =>
        act(async () => {
          const { error } = await db().rpc('rename_group', { gid, new_name: name });
          if (error) throw error;
        }, 'groups'),
      resetInvite: () =>
        act(async () => {
          const { error } = await db().rpc('reset_invite', { gid });
          if (error) throw error;
          show(tr('New invite code ready. The old one no longer works.'), 'points');
        }, 'groups'),
      removeMember: (memberId) =>
        act(async () => {
          const { error } = await db().rpc('remove_member', { gid, who: memberId });
          if (error) throw error;
        }),
      makeAdmin: (memberId) =>
        act(async () => {
          const { error } = await db().rpc('make_admin', { gid, who: memberId });
          if (error) throw error;
        }),
      markChatSeen: (now) => {
        if (!gid) return;
        clearChatNotification(gid);
        if (uid) setSeen(uid, new Date().toISOString()); // the chat badge and unread line go at once
        const call = () => {
          lastSeenCall.current = Date.now();
          seenTimer.current = null;
          db()
            .rpc('mark_chat_seen', { gid })
            .then(
              () => {},
              () => {}
            );
        };
        if (now || Date.now() - lastSeenCall.current > 4000) {
          if (seenTimer.current) clearTimeout(seenTimer.current);
          call();
        } else if (!seenTimer.current) seenTimer.current = setTimeout(call, 4000);
      },
      typing: Object.entries(typingMap)
        .filter(([id, until]) => until > Date.now() && id !== uid && !(data?.blocked ?? []).includes(id))
        .map(([id]) => id),
      sendTyping: () => {
        if (!channelRef.current || Date.now() - lastTypingSent.current < 2500) return;
        lastTypingSent.current = Date.now();
        channelRef.current.send({ type: 'broadcast', event: 'typing', payload: { u: uid } }).catch(() => {});
      },
      deleteMessage: async (messageId) => {
        setData((d) => (d ? { ...d, messages: d.messages.filter((m) => m.id !== messageId) } : d));
        const { error } = await db().from('messages').delete().eq('id', Number(messageId));
        if (error) {
          show(friendly(error), 'error');
          reloadSoon();
        }
      },
      blocked: data?.blocked ?? [],
      block: (memberId, on) =>
        act(async () => {
          const { error } = on
            ? await db().from('blocks').insert({ user_id: uid, blocked_id: memberId })
            : await db().from('blocks').delete().match({ user_id: uid, blocked_id: memberId });
          if (error) throw error;
          show(on ? tr('Blocked. You won’t see their messages or photos.') : tr('Unblocked.'), 'points');
        }),
      report: (kind, targetId, reason) =>
        act(async () => {
          const { error } = await db().from('reports').insert({ group_id: gid, target_kind: kind, target_id: targetId, reason });
          if (error) throw error;
          show(tr('Thanks. The group admins have been told.'), 'points');
        }),
      reports: data?.reports ?? [],
      resolveReport: (id) =>
        act(async () => {
          const { error } = await db().from('reports').update({ resolved: true }).eq('id', id);
          if (error) throw error;
        }),
      notifyPrefs: prefs,
      setNotifyPrefs: async (p) => {
        setPrefs(p);
        await savePrefs(p);
        await db()
          .from('profiles')
          .update({ notify_prefs: serverPrefs(p) })
          .eq('id', uid);
      },
      shop: data?.shop ?? { freezes: 0, titles: [], picks: {} },
      buy: async (item, arg) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('shop_buy', { gid, item, arg: arg ?? null });
          if (error) throw error;
          ok = true;
          show(
            item === 'freeze'
              ? tr('Streak freeze ready ❄️')
              : item === 'title'
                ? tr('You’re now “{0}”', arg)
                : tr('Tomorrow’s game is yours to pick. Done!'),
            'points'
          );
        });
        return ok;
      },
      setTitle: (title) =>
        act(async () => {
          const { error } = await db().rpc('set_title', { gid, t: title });
          if (error) throw error;
        }),
      reactions: data?.reactions ?? {},
      react: async (kind, id, emoji) => {
        const key = `${kind}:${id}`;
        const before = data?.reactions[key]?.find((r) => r.memberId === uid)?.emoji ?? null;
        setReaction(key, uid!, emoji); // show it straight away
        const q = emoji
          ? db()
              .from('reactions')
              .upsert({ group_id: gid, user_id: uid, target_kind: kind, target_id: id, emoji }, { onConflict: 'target_kind,target_id,user_id' })
          : db().from('reactions').delete().match({ target_kind: kind, target_id: id, user_id: uid });
        const { error } = await q;
        if (error) {
          setReaction(key, uid!, before);
          show(friendly(error), 'error');
        }
      },

      plans: data?.plans ?? [],
      rsvp: (planId, value) =>
        act(async () => {
          const { error } = await db()
            .from('plan_rsvps')
            .upsert({ plan_id: planId, user_id: uid, value, updated_at: new Date().toISOString() }, { onConflict: 'plan_id,user_id' });
          if (error) throw new Error(tr('This plan has burned, so RSVPs are closed.'));
        }),
      proposePlan: (p) =>
        act(async () => {
          const needed = Math.max(2, Math.min(4, members.length));
          const { error } = await db()
            .from('plans')
            .insert({
              group_id: gid,
              created_by: uid,
              title: p.title,
              when_text: p.when,
              where_text: p.where,
              needed,
              happens_on: p.happensOn ?? null,
              starts_at: p.startsAt ?? null,
            });
          if (error) throw error;
        }),
      checkIn: (planId, status) =>
        act(async () => {
          const { error } = status
            ? await db()
                .from('plan_checkins')
                .upsert({ plan_id: planId, user_id: uid, status, updated_at: new Date().toISOString() }, { onConflict: 'plan_id,user_id' })
            : await db().from('plan_checkins').delete().match({ plan_id: planId, user_id: uid });
          if (error) throw error;
        }),
      addPlanPhoto: (planId, uri) =>
        act(async () => {
          const first = !data?.plans.find((p) => p.id === planId)?.photos?.some((ph) => ph.memberId === uid);
          const path = await uploadPhoto(uri, gid, uid!, today);
          const { error } = await db().from('plan_photos').insert({ plan_id: planId, user_id: uid, photo_path: path });
          if (error) throw error;
          if (first) show(tr('+5  Added to the photo dump!'), 'points');
        }),
      splitBill: async (planId, total, people, upiId) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('split_bill', { pid: planId, amount: total, people, upi: upiId.trim() || null });
          if (error) throw error;
          ok = true;
          show(tr('Bill split. Everyone’s been told their share.'), 'points');
        });
        return ok;
      },
      markPaid: (planId, memberId, paid) =>
        act(async () => {
          const { error } = await db().rpc('mark_paid', { pid: planId, who: memberId, is_paid: paid });
          if (error) throw error;
        }),
      myUpi: data?.members.find((m) => m.id === uid)?.upiId ?? null,

      pledges: data?.pledges ?? [],
      makePledge: (body, deadline) =>
        act(async () => {
          const { error } = await db().from('pledges').insert({ group_id: gid, user_id: uid, body, deadline });
          if (error) throw error;
          show(tr('Pledge posted. Friends can bet on you now.'), 'points');
        }),
      predict: (pledgeId, willHappen, stake) =>
        act(async () => {
          const { error } = await db().rpc('predict', { p_pledge: pledgeId, p_yes: willHappen, p_stake: stake });
          if (error) throw error;
          show(tr('Bet placed: {0} points on “{1}”.', stake, willHappen ? tr('it’ll happen') : tr('no chance')), 'points');
        }),
      resolvePledge: (pledgeId, done) =>
        act(async () => {
          const { error } = await db().rpc('resolve_pledge', { p_pledge: pledgeId, p_done: done });
          if (error) throw error;
          show(done ? tr('+25  Pledge kept!') : tr('Pledge closed. The doubters win this one.'), 'points');
        }),

      loadWrapped: async (day) => {
        const { data: w, error } = await db().rpc('group_wrapped', { gid, m: day });
        if (error || !w) return null;
        const r = w as any;
        return {
          month: r.month,
          days: r.days,
          members: r.members,
          photos: r.photos,
          fullHouseDays: r.full_house_days,
          bestDay: r.best_day ?? null,
          messages: r.messages,
          voiceNotes: r.voice_notes,
          voiceMs: r.voice_ms,
          plans: r.plans,
          plansLocked: r.plans_locked,
          pledges: r.pledges,
          pledgesKept: r.pledges_kept,
          games: r.games,
          people: (r.people ?? []).map((p: any) => ({
            memberId: p.user_id,
            photos: p.photos,
            bestRun: p.best_run,
            points: p.points,
            messages: p.messages,
            voiceNotes: p.voice_notes,
            games: p.games,
            pledgesKept: p.pledges_kept,
            answers: p.answers,
          })),
        };
      },
      setBirthday: (b) =>
        act(async () => {
          const { error } = await db()
            .from('profiles')
            .update({ birth_month: b?.month ?? null, birth_day: b?.day ?? null })
            .eq('id', uid);
          if (error) throw error;
          show(b ? tr('Birthday saved 🎂') : tr('Birthday removed'), 'points');
        }),
      throwback: data?.throwback ?? null,
      collageJob: async () => {
        if (!gid || !uid) return null;
        try {
          const { data: week, error } = await db().rpc('collage_job', { gid });
          if (error || !week) return null;
          const { data: rows, error: e2 } = await db().rpc('collage_photos', { gid, wk: week });
          if (e2 || !rows?.length) return null;
          const urls = await viewUrls((rows as any[]).map((r) => r.photo_path as string));
          const photos = (rows as any[])
            .filter((r) => urls[r.photo_path])
            .map((r) => ({ memberId: r.user_id as string, day: String(r.day), photo: { uri: urls[r.photo_path] } }));
          return photos.length ? { week: String(week), photos } : null;
        } catch {
          return null;
        }
      },
      postCollage: async (job, uri, preset, caption) => {
        if (!gid || !uid) return false;
        try {
          const path = await uploadPhoto(uri, gid, uid, `collage-${job.week}`, 0.85);
          const { error } = await db().rpc('finish_collage', { gid, wk: job.week, path, preset, caption });
          if (error) {
            await db().storage.from('photos').remove([path]);
            reportError(error, 'weekly collage post');
            return false;
          }
          reload();
          return true;
        } catch (e) {
          reportError(e, 'weekly collage upload');
          return false;
        }
      },
      dropIns: data?.dropIns ?? [],
      talkSignals: data?.talkSignals ?? [],
      sendTalk: async (people, kind, note) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('send_talk_signal', { gid, people, kind, note });
          if (error) throw error;
          show(tr('Sent. Only they can see it 💜'), 'points');
          ok = true;
        });
        return ok;
      },
      replyTalk: (id, reply) =>
        act(async () => {
          const { error } = await db().rpc('reply_talk_signal', { sid: id, answer: reply });
          if (error) throw error;
        }),
      endTalk: (id) =>
        act(async () => {
          const { error } = await db().rpc('end_talk_signal', { sid: id });
          if (error) throw error;
        }),
      startDropIn: async (place, note, minutes) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('start_drop_in', { gid, place, note, minutes });
          if (error) throw error;
          show(tr('Dropped in. The group knows 📍'), 'points');
          ok = true;
        });
        return ok;
      },
      endDropIn: (id) =>
        act(async () => {
          const { error } = await db().rpc('end_drop_in', { did: id });
          if (error) throw error;
        }),
      replyDropIn: (id, coming) =>
        act(async () => {
          const { error } = await db().rpc('reply_drop_in', { did: id, is_coming: coming });
          if (error) throw error;
        }),
      giftPools: data?.giftPools ?? [],
      startGiftPool: async (forId, idea, upiId) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().rpc('start_gift_pool', { gid, who: forId, idea, upi: upiId.trim() || null });
          if (error) throw error;
          show(tr('Gift pool started. Shh! 🎁'), 'points');
          ok = true;
        });
        return ok;
      },
      chipIn: (poolId, amount) =>
        act(async () => {
          const { error } = await db().rpc('chip_in', { pid: poolId, amount });
          if (error) throw error;
        }),
      markChipPaid: (poolId, memberId, paid) =>
        act(async () => {
          const { error } = await db().rpc('mark_chip_paid', { pid: poolId, who: memberId, is_paid: paid });
          if (error) throw error;
        }),
      setName: async (name) => {
        let ok = false;
        await act(async () => {
          const { error } = await db().from('profiles').update({ name }).eq('id', uid);
          if (error) throw error;
          show(tr('Name saved ✏️'), 'points');
          ok = true;
        });
        return ok;
      },
      setStations: (home, work) =>
        act(async () => {
          const { error } = await db().from('profiles').update({ home_station: home, work_station: work }).eq('id', uid);
          if (error) throw error;
          show(tr('Stations saved'), 'points');
        }),
      freeTimes: data?.freeTimes ?? [],
      toggleFree: (day, slot) =>
        act(async () => {
          const mineNow = data?.freeTimes.some((f) => f.memberId === uid && f.day === day && f.slot === slot);
          const q = mineNow
            ? db().from('availability').delete().eq('group_id', gid).eq('user_id', uid!).eq('day', day).eq('slot', slot)
            : // a quick double tap sends two of these; the second just does nothing
              db()
                .from('availability')
                .upsert({ group_id: gid, user_id: uid, day, slot }, { onConflict: 'group_id,user_id,day,slot', ignoreDuplicates: true });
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
      removeReminder: (id) =>
        act(async () => {
          const { data: gone, error } = await db().from('reminders').delete().eq('id', id).select('id');
          if (error) throw error;
          if (!gone?.length) throw new Error(tr('Only the person who set it (or an admin) can cancel it'));
          show(tr('Reminder cancelled'), 'points');
        }),
    };
  }, [
    authChecked,
    session,
    groups,
    group,
    groupId,
    data,
    uid,
    today,
    busy,
    toast,
    act,
    show,
    revealed,
    addTextMessage,
    setReaction,
    setPollVote,
    prefs,
    typingMap,
  ]);

  return <StoreHost value={store}>{children}</StoreHost>;
}
