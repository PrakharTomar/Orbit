// Settings used by several games.
import { Setting } from '../types';

const secs = (s: number) => (s < 60 ? `${s} sec` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} sec` : `${s / 60} min`);

/** A timer setting with "No timer" plus the given lengths. */
export function timerSetting(options: number[], def: number | null, label = 'Time to answer', allowOff = true, key = 'timer'): Setting {
  return {
    key,
    label,
    type: 'choice',
    options: [...(allowOff ? [{ value: null, label: 'No timer' }] : []), ...options.map((s) => ({ value: s, label: secs(s) }))],
    default: def,
  };
}

export function roundsSetting(options: number[], def: number, label = 'Rounds', key = 'rounds'): Setting {
  return { key, label, type: 'choice', options: options.map((n) => ({ value: n, label: String(n) })), default: def };
}

/** Where questions come from: a category, everything mixed, or the host writes them. */
export function sourceSetting(categories: string[], customLabel: string): Setting {
  return {
    key: 'source',
    label: 'Questions',
    type: 'choice',
    options: [{ value: 'Mixed', label: 'Mixed' }, ...categories.map((c) => ({ value: c, label: c })), { value: 'custom', label: customLabel }],
    default: 'Mixed',
  };
}

/** Default settings for a game, from its setting list. */
export function defaults(settings: Setting[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const s of settings) out[s.key] = s.default;
  return out;
}
