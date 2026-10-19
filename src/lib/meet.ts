// Meet in the middle: finds the metro station that's fairest for everyone (the longest trip is as short
// as possible), and each person's route there.
import { CHANGE_MINUTES, LINES, LineId, WALKS } from '../data/metro';
import { tr } from './i18n';

export type Leg =
  | { kind: 'ride'; line: LineId; from: string; to: string; stops: number; minutes: number }
  | { kind: 'walk'; from: string; to: string; minutes: number };

export type Route = { from: string; minutes: number; legs: Leg[] };

/** Lowercase, one kind of dash, single spaces: so "Dilli Haat – INA" matches "Dilli Haat - INA". */
export function stationKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

type Edge = { to: string; line: LineId | 'walk'; minutes: number };

const names = new Map<string, string>(); // key -> display name
const linesAt = new Map<string, Set<LineId>>();
const edges = new Map<string, Edge[]>(); // "<station>|<line>" -> edges

function addEdge(from: string, line: LineId | 'walk', to: string, minutes: number) {
  const k = `${from}|${line}`;
  edges.set(k, [...(edges.get(k) ?? []), { to, line, minutes }]);
}

for (const line of LINES) {
  for (const seg of line.segments) {
    const keys = seg.stations.map((s) => {
      const k = stationKey(s);
      if (!names.has(k)) names.set(k, s);
      linesAt.set(k, new Set([...(linesAt.get(k) ?? []), line.id]));
      return k;
    });
    const pairs: [string, string][] = keys.slice(1).map((k, i) => [keys[i], k]);
    if (seg.loop) pairs.push([keys[keys.length - 1], keys[0]]);
    for (const [a, b] of pairs) {
      addEdge(a, line.id, b, line.minutesPerStop);
      addEdge(b, line.id, a, line.minutesPerStop);
    }
  }
}
const walkMinutes = new Map<string, Map<string, number>>();
for (const [a, b, m] of WALKS) {
  const ka = stationKey(a);
  const kb = stationKey(b);
  walkMinutes.set(ka, new Map([...(walkMinutes.get(ka) ?? []), [kb, m]]));
  walkMinutes.set(kb, new Map([...(walkMinutes.get(kb) ?? []), [ka, m]]));
}

/** Every station, sorted by name, for the station picker. */
export const STATIONS: string[] = [...names.values()].sort((a, b) => a.localeCompare(b));

export function isStation(name: string | null | undefined): boolean {
  return !!name && names.has(stationKey(name));
}

export function linesOf(name: string): LineId[] {
  return [...(linesAt.get(stationKey(name)) ?? [])];
}

/** Stations matching typed text: names starting with it first, then names containing it. */
export function searchStations(text: string, limit = 8): string[] {
  const q = stationKey(text);
  if (!q) return [];
  const starts = STATIONS.filter((s) => stationKey(s).startsWith(q));
  const words = STATIONS.filter(
    (s) =>
      !starts.includes(s) &&
      stationKey(s)
        .split(/[ \-(]/)
        .some((w) => w.startsWith(q))
  );
  const contains = STATIONS.filter((s) => !starts.includes(s) && !words.includes(s) && stationKey(s).includes(q));
  return [...starts, ...words, ...contains].slice(0, limit);
}

type State = { station: string; line: LineId | 'walk' };
type Found = { minutes: number; prev: string | null; edge: Edge | null };

const explored = new Map<string, Map<string, Found>>();

/** Shortest trips from one station to every station. States are (station, line) so line changes cost time. */
function explore(origin: string) {
  const start = stationKey(origin);
  const cached = explored.get(start);
  if (cached) return cached;
  const best = new Map<string, Found>();
  const queue: { k: string; minutes: number }[] = [];
  const push = (k: string, minutes: number, prev: string | null, edge: Edge | null) => {
    const cur = best.get(k);
    if (cur && cur.minutes <= minutes) return;
    best.set(k, { minutes, prev, edge });
    queue.push({ k, minutes });
  };
  for (const line of linesAt.get(start) ?? []) push(`${start}|${line}`, 0, null, null);
  push(`${start}|walk`, 0, null, null);

  while (queue.length) {
    let i = 0;
    for (let j = 1; j < queue.length; j++) if (queue[j].minutes < queue[i].minutes) i = j;
    const { k, minutes } = queue.splice(i, 1)[0];
    if (best.get(k)!.minutes < minutes) continue;
    const [station, line] = k.split('|') as [string, LineId | 'walk'];
    // Ride to the next station on this line.
    for (const e of edges.get(k) ?? []) push(`${e.to}|${line}`, minutes + e.minutes, k, e);
    // Change to another line here.
    for (const other of linesAt.get(station) ?? []) {
      if (other !== line) push(`${station}|${other}`, minutes + (line === 'walk' ? 0 : CHANGE_MINUTES), k, null);
    }
    // Walk to a nearby station.
    if (line !== 'walk') {
      for (const [to, m] of walkMinutes.get(station) ?? []) push(`${to}|walk`, minutes + m, k, { to, line: 'walk', minutes: m });
    }
  }
  explored.set(start, best);
  return best;
}

function arrival(best: Map<string, Found>, station: string): { k: string; minutes: number } | null {
  let out: { k: string; minutes: number } | null = null;
  for (const line of [...(linesAt.get(station) ?? []), 'walk']) {
    const f = best.get(`${station}|${line}`);
    if (f && (!out || f.minutes < out.minutes)) out = { k: `${station}|${line}`, minutes: f.minutes };
  }
  return out;
}

function routeTo(origin: string, best: Map<string, Found>, station: string): Route | null {
  const end = arrival(best, station);
  if (!end) return null;
  const steps: { from: string; edge: Edge; line: LineId | 'walk' }[] = [];
  let k: string | null = end.k;
  while (k) {
    const f: Found = best.get(k)!;
    if (f.edge && f.prev) steps.unshift({ from: f.prev.split('|')[0], edge: f.edge, line: f.edge.line });
    k = f.prev;
  }
  const legs: Leg[] = [];
  for (const s of steps) {
    const last = legs[legs.length - 1];
    if (s.line === 'walk') {
      legs.push({ kind: 'walk', from: names.get(s.from)!, to: names.get(s.edge.to)!, minutes: s.edge.minutes });
    } else if (last && last.kind === 'ride' && last.line === s.line && stationKey(last.to) === s.from) {
      last.to = names.get(s.edge.to)!;
      last.stops += 1;
      last.minutes += s.edge.minutes;
    } else {
      legs.push({ kind: 'ride', line: s.line, from: names.get(s.from)!, to: names.get(s.edge.to)!, stops: 1, minutes: s.edge.minutes });
    }
  }
  return { from: names.get(stationKey(origin)) ?? origin, minutes: Math.round(end.minutes), legs };
}

export type Meeting = { station: string; longest: number; total: number; routes: Record<string, Route> };

/**
 * The fairest station for a set of people (id -> their station): the longest trip is as short as possible,
 * and among equally fair stations, the one with the least total travel. Returns the best few.
 */
export function fairestStations(origins: Record<string, string>, count = 3): Meeting[] {
  const people = Object.entries(origins).filter(([, s]) => isStation(s));
  if (people.length === 0) return [];
  const maps = people.map(([id, s]) => [id, s, explore(s)] as const);
  const scored: { key: string; longest: number; total: number }[] = [];
  for (const key of names.keys()) {
    let longest = 0;
    let total = 0;
    let ok = true;
    for (const [, , best] of maps) {
      const a = arrival(best, key);
      if (!a) {
        ok = false;
        break;
      }
      longest = Math.max(longest, a.minutes);
      total += a.minutes;
    }
    if (ok) scored.push({ key, longest, total });
  }
  scored.sort((a, b) => a.longest - b.longest || a.total - b.total);
  return scored.slice(0, count).map(({ key, longest, total }) => ({
    station: names.get(key)!,
    longest: Math.round(longest),
    total: Math.round(total),
    routes: Object.fromEntries(maps.map(([id, s, best]) => [id, routeTo(s, best, key)!])),
  }));
}

/** A Google Maps link with public-transport directions between two stations. */
export function mapsLink(from: string, to: string): string {
  const q = (s: string) => encodeURIComponent(`${s} metro station, Delhi NCR`);
  return `https://www.google.com/maps/dir/?api=1&origin=${q(from)}&destination=${q(to)}&travelmode=transit`;
}

/** "Yellow Line to Rajiv Chowk, then Blue Line" style summary. */
export function routeSummary(route: Route, lineName: (id: LineId) => string): string {
  if (route.legs.length === 0) return tr('You’re already there');
  return route.legs
    .map((l, i) =>
      l.kind === 'walk'
        ? tr('walk to {0} ({1} min)', l.to, l.minutes)
        : tr('{0} {1} stop{2}{3}', lineName(l.line), l.stops, l.stops === 1 ? '' : 's', i < route.legs.length - 1 ? tr(' to {0}', l.to) : '')
    )
    .join(tr(', then '));
}

/** The longest of everyone's trips to one station, in minutes (null if nobody has a station). */
export function longestTripTo(origins: string[], station: string): number | null {
  const valid = origins.filter(isStation);
  if (!valid.length || !isStation(station)) return null;
  let longest = 0;
  for (const o of valid) {
    const a = arrival(explore(o), stationKey(station));
    if (a) longest = Math.max(longest, a.minutes);
  }
  return Math.round(longest);
}
