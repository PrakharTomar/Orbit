// The owner's stats page: who's using Orbit and how much, which games get played, what people say in
// feedback, and any crashes. Only Orbit's owners see the button (and only they can load the numbers).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { useKeyboardScroll } from '../lib/useKeyboardScroll';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, Chip, SectionTitle } from './ui';
import { useStore } from '../state/store';
import { amOwner, loadOwnerStats, onStatsRequest, OwnerStats, takeStatsRequest } from '../lib/owner';
import { gameName, GameId } from '../lib/daily';
import { isPartyGame, partyDef } from '../party';
import { dayNumber, shortDate, timeLabel, todayIST } from '../lib/dates';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';

const TAB_NAMES: Record<string, string> = { today: 'Today', chat: 'Chat', plans: 'Plans', play: 'Play', us: 'Us' };
const TAB_COLORS: Record<string, string> = { today: colors.sun, chat: colors.violet, plans: colors.mint, play: colors.pink, us: colors.sky };

function nameOfGame(id: string): string {
  if (isPartyGame(id)) return partyDef(id).name;
  return gameName(id as GameId) ?? id;
}

/** "today", "yesterday", "3 days ago" */
function ago(day: string | null, today: string): string {
  if (!day) return 'not since stats began';
  const n = dayNumber(today) - dayNumber(day);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}

function when(at: string): string {
  const t = Date.parse(at);
  return isNaN(t) ? '' : `${shortDate(todayIST(t))}, ${timeLabel(at)}`;
}

/** The button on the Settings page (owners only). Also opens itself when a crash or feedback notification is tapped. */
export function OwnerStatsEntry() {
  const { mode } = useStore();
  const [owner, setOwner] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (mode !== 'live') return;
    let alive = true;
    amOwner().then((o) => {
      if (!alive) return;
      setOwner(o);
      if (o && takeStatsRequest()) setOpen(true);
    });
    return () => {
      alive = false;
    };
  }, [mode]);
  useEffect(
    () =>
      onStatsRequest(() => {
        if (owner && takeStatsRequest()) setOpen(true);
      }),
    [owner]
  );
  if (!owner) return null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.entry, sticker(4)]} accessibilityRole="button">
        <Text style={styles.entryEmoji}>📊</Text>
        <View style={{ flex: 1 }}>
          <Text style={[type.heading, { color: onBright }]}>Orbit stats</Text>
          <Text style={[type.small, { color: onBright }]}>Usage, games, feedback and crashes · only you see this</Text>
        </View>
        <Text style={[type.heading, { color: onBright }]}>›</Text>
      </Pressable>
      {open && <OwnerStatsPage onClose={() => setOpen(false)} />}
    </>
  );
}

export function OwnerStatsPage({ onClose, sample }: { onClose: () => void; sample?: OwnerStats }) {
  const [stats, setStats] = useState<OwnerStats | null>(sample ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!sample);
  const load = useCallback(async () => {
    if (sample) return;
    setLoading(true);
    const r = await loadOwnerStats();
    setStats(r.stats ?? null);
    setError(r.error);
    setLoading(false);
  }, [sample]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Text style={[type.title, { flex: 1 }]}>📊 Orbit stats</Text>
          <Button label={loading ? '…' : 'Refresh'} small variant="secondary" onPress={load} disabled={loading} />
          <Button label="Close" small variant="secondary" onPress={onClose} />
        </View>
        {!stats ? (
          <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
            {loading ? <ActivityIndicator color={colors.violet} /> : <Text style={type.body}>{error ?? 'Couldn’t load the stats.'}</Text>}
          </View>
        ) : (
          <StatsBody s={stats} />
        )}
      </SafeAreaView>
    </Modal>
  );
}

function StatsBody({ s }: { s: OwnerStats }) {
  const [metric, setMetric] = useState<'people' | 'opens' | 'minutes'>('people');
  const [copied, setCopied] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [feedbackQuery, setFeedbackQuery] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const keyboardRoom = useKeyboardScroll(scroll, offset); // keeps a search box above the keyboard
  const people = s.members.filter((m) => matches(peopleQuery, m.name, m.groups));
  const feedback = s.feedback.filter((f) => matches(feedbackQuery, f.name, f.groups, f.body));
  const last7 = s.days.slice(-7);
  const personDays = last7.reduce((n, d) => n + d.people, 0);
  const perPerson = personDays ? Math.round(s.minutes_7 / personDays) : 0;
  const max = Math.max(1, ...s.days.map((d) => d[metric]));
  const tabTotal = Object.values(s.tabs).reduce((n, v) => n + (v ?? 0), 0);
  const tabRows = Object.entries(s.tabs).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const gameMax = Math.max(1, ...s.games.map((g) => g.daily + g.players));
  const noUsage = s.active_30 === 0;

  async function copyErrors() {
    const text = s.errors
      .slice(0, 10)
      .map((e) => `${when(e.at)} · ${e.name}\n${e.message}\n${e.context ?? ''}`)
      .join('\n\n');
    await Clipboard.setStringAsync(`Orbit errors:\n\n${text}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <ScrollView
      ref={scroll}
      onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={32}
      contentContainerStyle={styles.body}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* The big numbers */}
      <View style={styles.tiles}>
        <Tile n={s.people} label="people" sub={s.new_people_7 ? `+${s.new_people_7} this week` : 'no one new this week'} tint={colors.tintGold} />
        <Tile n={s.groups} label="groups" sub={`avg ${s.groups ? Math.round((s.people / s.groups) * 10) / 10 : 0} people`} tint={colors.tintSky} />
        <Tile n={s.active_today} label="active today" sub={`${s.active_7} this week · ${s.active_30} this month`} tint={colors.tintMint} />
        <Tile n={perPerson} label="min a day" sub="per active person (7 days)" tint={colors.tintPink} />
      </View>
      {noUsage && (
        <Card tint={colors.tintCream}>
          <Text style={type.small}>Usage counting starts with this update, so “active” and minutes fill in as people open Orbit. Games, messages and the rest below go back further.</Text>
        </Card>
      )}

      {/* Last 14 days */}
      <View style={styles.section}>
        <SectionTitle title="Last 14 days" />
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['people', 'opens', 'minutes'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMetric(m)} style={[styles.toggle, metric === m && styles.toggleOn]} accessibilityRole="button">
                <Text style={[styles.toggleText, metric === m && { color: colors.onAccent }]}>
                  {m === 'people' ? 'People' : m === 'opens' ? 'App opens' : 'Minutes'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.chart}>
            {s.days.map((d, i) => {
              const v = d[metric];
              const isToday = i === s.days.length - 1;
              return (
                <View key={d.day} style={styles.barCol}>
                  <Text style={styles.barValue}>{v || ''}</Text>
                  <View style={[styles.bar, { height: Math.max(3, (v / max) * 110) }, isToday && { backgroundColor: colors.sun }]} />
                  <Text style={styles.barDay}>{Number(d.day.slice(8))}</Text>
                </View>
              );
            })}
          </View>
          <Text style={type.small}>
            This week: {s.opens_7} opens, {s.minutes_7} minutes in total.
          </Text>
        </Card>
      </View>

      {/* Tabs */}
      <View style={styles.section}>
        <SectionTitle title="Where the time goes" action={<Chip label="30 days" />} />
        <Card style={{ gap: 10 }}>
          {tabRows.length === 0 ? (
            <Text style={type.small}>No usage counted yet.</Text>
          ) : (
            tabRows.map(([k, v]) => (
              <View key={k} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={type.bodyStrong}>{TAB_NAMES[k] ?? k}</Text>
                  <Text style={type.small}>
                    {v} min · {tabTotal ? Math.round(((v ?? 0) / tabTotal) * 100) : 0}%
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${tabTotal ? ((v ?? 0) / tabTotal) * 100 : 0}%`, backgroundColor: TAB_COLORS[k] ?? colors.violet }]} />
                </View>
              </View>
            ))
          )}
        </Card>
      </View>

      {/* Games */}
      <View style={styles.section}>
        <SectionTitle title="Most played games" action={<Chip label="30 days" />} />
        <Card style={{ gap: 12 }}>
          {s.games.length === 0 && <Text style={type.small}>No games played yet.</Text>}
          {s.games.map((g, i) => (
            <View key={g.id} style={{ gap: 4 }}>
              <View style={styles.rowBetween}>
                <Text style={[type.bodyStrong, { flex: 1 }]} numberOfLines={1}>
                  {i + 1}. {nameOfGame(g.id)}
                </Text>
                <Text style={type.small}>{g.daily + g.players} plays</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${((g.daily + g.players) / gameMax) * 100}%`, backgroundColor: i === 0 ? colors.sun : colors.violet }]} />
              </View>
              <Text style={styles.tiny}>
                {[g.daily ? `${g.daily} daily` : null, g.rounds ? `${g.rounds} live round${g.rounds === 1 ? '' : 's'} (${g.players} players)` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          ))}
        </Card>
      </View>

      {/* This week */}
      <View style={styles.section}>
        <SectionTitle title="This week in Orbit" />
        <View style={styles.tiles}>
          <Tile n={s.week.messages} label={s.week.messages === 1 ? 'message' : 'messages'} small />
          <Tile n={s.week.photos} label={s.week.photos === 1 ? 'daily photo' : 'daily photos'} small />
          <Tile n={s.week.answers} label={s.week.answers === 1 ? 'answer' : 'answers'} small />
          <Tile n={s.week.rounds} label={s.week.rounds === 1 ? 'live game' : 'live games'} small />
          <Tile n={s.week.plans} label={s.week.plans === 1 ? 'plan' : 'plans'} small />
        </View>
      </View>

      {/* Feedback */}
      <View style={styles.section}>
        <SectionTitle
          title="Feedback"
          action={<Chip label={s.rating.count ? `${s.rating.average} ★ from ${s.rating.count}` : 'no ratings yet'} color={colors.tintGold} />}
        />
        {s.feedback.length === 0 ? (
          <Card>
            <Text style={type.small}>Nothing yet. People can send it from ⚙️ Settings → Feedback.</Text>
          </Card>
        ) : (
          <View style={{ gap: 8 }}>
            <SearchBar value={feedbackQuery} onChange={setFeedbackQuery} placeholder="Search by name, group or words" />
            <Text style={styles.tiny}>{countLine(feedback.length, s.feedback.length, 'message', 'messages', feedbackQuery)}</Text>
            <ScrollBox empty={feedback.length === 0 ? `Nothing matches “${feedbackQuery.trim()}”.` : null}>
              {feedback.map((f, i) => (
                <View key={f.id} style={[styles.boxRow, i === feedback.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[type.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
                      {f.name}
                      {f.rating ? `  ${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}` : ''}
                    </Text>
                    <Text style={styles.tiny}>{when(f.at)}</Text>
                  </View>
                  {f.groups ? (
                    <Text style={styles.tiny} numberOfLines={1}>
                      {f.groups}
                    </Text>
                  ) : null}
                  {f.body ? (
                    <Text style={type.body} selectable>
                      {f.body}
                    </Text>
                  ) : null}
                </View>
              ))}
            </ScrollBox>
          </View>
        )}
      </View>

      {/* Problems */}
      <View style={styles.section}>
        <SectionTitle title="Crashes and errors" action={<Chip label={`${s.errors_7} this week`} color={s.errors_7 ? colors.tintRed : colors.tintMint} />} />
        <View style={{ gap: 10 }}>
          {s.errors.length === 0 ? (
            <Card tint={colors.tintMint}>
              <Text style={type.body}>No problems reported. 🎉</Text>
            </Card>
          ) : (
            <>
              <Button label={copied ? 'Copied ✓' : 'Copy the latest 10 (to send to Claude)'} small variant="secondary" onPress={copyErrors} />
              {s.errors.map((e) => (
                <Card key={e.id} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={type.bodyStrong}>{e.name}</Text>
                    <Text style={styles.tiny}>{when(e.at)}</Text>
                  </View>
                  <Text style={type.body} selectable numberOfLines={4}>
                    {e.message}
                  </Text>
                  {e.context ? (
                    <Text style={styles.tiny} selectable numberOfLines={2}>
                      {e.context}
                    </Text>
                  ) : null}
                </Card>
              ))}
            </>
          )}
          {s.refusals_7 > 0 && (
            <Text style={type.small}>
              Not counted: {s.refusals_7} times this week the app said no on purpose (like “three games are already open”) or the server hiccuped.
            </Text>
          )}
        </View>
      </View>

      {/* People */}
      <View style={styles.section}>
        <SectionTitle title="People" action={<Chip label="30 days" />} />
        <View style={{ gap: 8 }}>
          <SearchBar value={peopleQuery} onChange={setPeopleQuery} placeholder="Search by name or group" />
          <Text style={styles.tiny}>{countLine(people.length, s.members.length, 'person', 'people', peopleQuery)}</Text>
          <ScrollBox empty={people.length === 0 ? `No one matches “${peopleQuery.trim()}”.` : null}>
            {people.map((m, i) => (
              <View key={m.id} style={[styles.person, i === people.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={type.bodyStrong} numberOfLines={1}>
                    {m.name ?? 'No name yet'}
                  </Text>
                  <Text style={styles.tiny} numberOfLines={1}>
                    {m.groups ?? 'no group'}
                    {m.version ? ` · ${m.version}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={type.small}>{ago(m.last_active, s.today)}</Text>
                  <Text style={styles.tiny}>
                    {m.days_30} {m.days_30 === 1 ? 'day' : 'days'} · {m.minutes_30} min
                  </Text>
                </View>
              </View>
            ))}
          </ScrollBox>
        </View>
      </View>

      {/* Space */}
      <View style={styles.section}>
        <SectionTitle title="Free plan space" />
        <Card style={{ gap: 12 }}>
          <Meter label="Database" used={s.storage.database_mb} of={500} />
          <Meter label="Photos and voice notes" used={s.storage.files_mb} of={1024} />
          <Text style={styles.tiny}>Supabase free plan limits. Detailed traffic (requests, bandwidth): supabase.com → your project → Reports.</Text>
        </Card>
      </View>
      <View style={{ height: keyboardRoom }} />
    </ScrollView>
  );
}

/** Every word you type has to appear somewhere in the name, group(s) or text (any case). */
function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = fields.filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}

/** "12 people" or, while searching, "3 of 12 people" */
function countLine(shown: number, total: number, one: string, many: string, query: string): string {
  const noun = total === 1 ? one : many;
  return query.trim() ? `${shown} of ${total} ${noun}` : `${total} ${noun}${total > 5 ? ' · scroll inside the box' : ''}`;
}

function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={styles.search}>
      <Text style={{ fontSize: 15 }}>🔍</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.inkSoft}
        style={styles.searchInput}
        returnKeyType="search"
        autoCorrect={false}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Text style={styles.clear}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A box that stays the same size however long the list gets; the list scrolls inside it. */
function ScrollBox({ children, empty }: { children: React.ReactNode; empty: string | null }) {
  return (
    <View style={[styles.board, styles.box, sticker(4)]}>
      {empty ? (
        <Text style={[type.small, { padding: 16 }]}>{empty}</Text>
      ) : (
        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
          {children}
        </ScrollView>
      )}
    </View>
  );
}

function Tile({ n, label, sub, tint = colors.card, small }: { n: number; label: string; sub?: string; tint?: string; small?: boolean }) {
  return (
    <View style={[styles.tile, small && styles.tileSmall, { backgroundColor: tint }]}>
      <Text style={[styles.tileN, small && { fontSize: 24, lineHeight: 28 }]}>{n}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
      {sub ? <Text style={styles.tiny}>{sub}</Text> : null}
    </View>
  );
}

function Meter({ label, used, of }: { label: string; used: number; of: number }) {
  const pct = Math.min(100, (used / of) * 100);
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.rowBetween}>
        <Text style={type.bodyStrong}>{label}</Text>
        <Text style={type.small}>
          {used} MB of {of >= 1024 ? `${of / 1024} GB` : `${of} MB`}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(1, pct)}%`, backgroundColor: pct > 80 ? colors.danger : colors.mint }]} />
      </View>
    </View>
  );
}

/** Made-up numbers for the web preview of this page. */
export const SAMPLE_OWNER_STATS: OwnerStats = {
  today: '2026-10-24',
  people: 9,
  new_people_7: 9,
  groups: 5,
  active_today: 6,
  active_7: 9,
  active_30: 9,
  opens_7: 143,
  minutes_7: 812,
  days: Array.from({ length: 14 }, (_, i) => {
    const people = i < 4 ? 0 : [3, 5, 7, 6, 8, 9, 7, 8, 9, 6][i - 4];
    return { day: `2026-10-${String(11 + i).padStart(2, '0')}`, people, opens: people * 3 + (i % 3), minutes: people * 14 + (i % 4) * 5 };
  }),
  tabs: { today: 310, chat: 420, play: 260, plans: 45, us: 60 },
  games: [
    { id: 'most-likely', daily: 5, rounds: 2, players: 8 },
    { id: 'spy', daily: 0, rounds: 3, players: 11 },
    { id: 'secret-mission', daily: 9, rounds: 0, players: 0 },
    { id: 'story', daily: 0, rounds: 3, players: 9 },
    { id: 'two-truths', daily: 3, rounds: 1, players: 3 },
  ],
  week: { messages: 244, photos: 28, answers: 23, plans: 1, rounds: 31 },
  members: [
    { id: '1', name: 'Prakhar', groups: 'The Psychopaths, Test', joined: null, last_active: '2026-10-24', days_30: 5, minutes_30: 212, version: '1.3.3 android' },
    { id: '2', name: 'Ritik', groups: 'The Psychopaths', joined: null, last_active: '2026-10-23', days_30: 4, minutes_30: 96, version: '1.3.3 android' },
    { id: '3', name: 'Tina', groups: 'The Psychopaths', joined: null, last_active: '2026-10-20', days_30: 2, minutes_30: 31, version: '1.3.2 android' },
    { id: '4', name: 'Harsh', groups: 'Gang', joined: null, last_active: null, days_30: 0, minutes_30: 0, version: null },
    ...['Aditi', 'Kabir', 'Meera', 'Rohan', 'Sana', 'Vikram', 'Neha', 'Arjun', 'Isha', 'Dev', 'Zoya', 'Kunal', 'Pooja', 'Yash', 'Ananya', 'Rahul'].map(
      (name, i) => ({
        id: `x${i}`,
        name,
        groups: ['Hostel Gang', 'Office Lunch', 'School Friends', 'The Psychopaths'][i % 4],
        joined: null,
        last_active: `2026-10-${String(24 - (i % 6)).padStart(2, '0')}`,
        days_30: 6 - (i % 6),
        minutes_30: 120 - i * 6,
        version: '1.3.3 android',
      })
    ),
  ],
  rating: { average: 4, count: 8 },
  feedback: [
    { id: 2, name: 'Ritik', rating: 5, body: 'Spy Among Us is too good 😂 add more word pairs', context: 'Us tab · 1.3.3 android', at: '2026-10-24T06:10:00Z', groups: 'The Psychopaths' },
    { id: 1, name: 'Tina', rating: 4, body: 'Chat photos take a while to load sometimes', context: 'Us tab · 1.3.3 android', at: '2026-10-23T15:22:00Z', groups: 'The Psychopaths' },
    ...[
      ['Aditi', 5, 'The daily photo ring spinning is so cute'],
      ['Kabir', 3, 'Notifications come a little late for me'],
      ['Meera', 4, 'Love the weekly collage!'],
      ['Rohan', 2, 'Hard to find the reminders, maybe move them up'],
      ['Sana', 5, null],
      ['Vikram', 4, 'Can we have more Most Likely To prompts'],
    ].map(([name, rating, body], i) => ({
      id: 100 + i,
      name: name as string,
      rating: rating as number,
      body: body as string | null,
      context: 'Us tab · 1.3.3 android',
      at: `2026-10-${String(22 - i).padStart(2, '0')}T10:00:00Z`,
      groups: ['Hostel Gang', 'Office Lunch', 'School Friends'][i % 3],
    })),
  ],
  errors_7: 1,
  refusals_7: 11,
  errors: [
    { id: 9, name: 'Ritik', message: "Cannot read property 'q' of undefined", context: 'screen at BluffGame · 1.3.3 android', at: '2026-10-22T14:10:47Z' },
  ],
  storage: { database_mb: 16, files_mb: 7 },
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 440, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  body: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  section: { marginTop: 14 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.sun,
    borderRadius: 20,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 14,
    marginTop: 12,
  },
  entryEmoji: { fontSize: 30 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, padding: 12, gap: 1 },
  tileSmall: { flexBasis: '30%', padding: 10 },
  tileN: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, color: onBright },
  tileLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: onBright },
  tiny: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  toggle: { borderWidth: 2, borderColor: colors.ink, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.card },
  toggleOn: { backgroundColor: colors.violet },
  toggleText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 150 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  bar: { width: '100%', borderRadius: 6, backgroundColor: colors.violet, borderWidth: 1.5, borderColor: colors.ink },
  barValue: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.ink },
  barDay: { fontFamily: fonts.bodyMedium, fontSize: 10, color: colors.inkSoft },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  board: { backgroundColor: colors.card, borderRadius: 20, borderWidth: outline, borderColor: colors.ink, overflow: 'hidden' },
  box: { maxHeight: 380 },
  boxRow: { gap: 3, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 2, borderBottomColor: colors.line },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, paddingVertical: 9, ...({ outlineWidth: 0 } as object) },
  clear: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.inkSoft },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 2, borderBottomColor: colors.line },
});
