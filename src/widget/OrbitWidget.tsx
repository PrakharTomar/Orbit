// The Orbit home-screen widget (Android): the Orbit sun (happy once you've posted today, worried
// while you haven't), your streak, your avatar, and a row of the last few days with a tick for every
// day of your streak. The row always ends on today, so the ticks slide back one day at a time.
import React from 'react';
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { tr } from '../lib/i18n';
import { dayIST, todayIST } from '../lib/dates';
import { WidgetData } from './data';

export const WIDGET_NAME = 'OrbitStreak';

type Hex = `#${string}`;
type Palette = { from: Hex; to: Hex; ink: Hex; soft: Hex; tick: Hex; tickMark: Hex; empty: Hex };
const NAVY: Hex = '#1A1446';
const LIGHT: Palette = {
  from: '#F6F2FF',
  to: '#E6DDFF',
  ink: NAVY,
  soft: '#6A62A0',
  tick: '#6B4EFF',
  tickMark: '#FFFFFF',
  empty: '#B9B0E3',
};
const DARK: Palette = {
  from: '#2A2259',
  to: '#1B163C',
  ink: '#F1EEFF',
  soft: '#B7B0DA',
  tick: '#FFD23F',
  tickMark: NAVY,
  empty: '#5B5390',
};

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

function sun(happy: boolean, ring: string) {
  const face = happy
    ? `<path d="M23 30q4-5 8 0M33 30q4-5 8 0" fill="none" stroke="${NAVY}" stroke-width="3" stroke-linecap="round"/>
       <circle cx="21" cy="37" r="3" fill="#FF5FA2" fill-opacity="0.7"/><circle cx="43" cy="37" r="3" fill="#FF5FA2" fill-opacity="0.7"/>
       <path d="M25 39q7 8 14 0" fill="none" stroke="${NAVY}" stroke-width="3" stroke-linecap="round"/>`
    : `<path d="M22 25l7 2M42 25l-7 2" fill="none" stroke="${NAVY}" stroke-width="2.5" stroke-linecap="round"/>
       <circle cx="27" cy="31" r="2.6" fill="${NAVY}"/><circle cx="37" cy="31" r="2.6" fill="${NAVY}"/>
       <ellipse cx="32" cy="41" rx="3.5" ry="4" fill="${NAVY}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <ellipse cx="32" cy="32" rx="30" ry="11" fill="none" stroke="${ring}" stroke-width="2.5" stroke-dasharray="2 5" stroke-linecap="round" transform="rotate(-18 32 32)"/>
    <circle cx="32" cy="32" r="22" fill="#FFD23F" stroke="${NAVY}" stroke-width="3"/>${face}</svg>`;
}

type DotKind = 'tick' | 'today' | 'empty';

/** One day in the row: a filled tick for a streak day, a bold ring for today, a faint ring otherwise. */
function dot(kind: DotKind, p: Palette) {
  const body =
    kind === 'tick'
      ? `<circle cx="16" cy="16" r="15" fill="${p.tick}"/>
         <path d="M9.5 16.5l4.5 4.5 8.5-9" fill="none" stroke="${p.tickMark}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`
      : kind === 'today'
        ? `<circle cx="16" cy="16" r="13.5" fill="none" stroke="${p.ink}" stroke-width="3"/>`
        : `<circle cx="16" cy="16" r="13.5" fill="none" stroke="${p.empty}" stroke-width="2.5"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${body}</svg>`;
}

const textOnColor = (hex: string): Hex => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? NAVY : '#FFFFFF';
};
const safeColor = (c: string | undefined): Hex => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? (c as Hex) : '#6B4EFF');

/** Everything the widget shows, worked out from the saved numbers and today's date. */
export function widgetModel(data: WidgetData | null, days: number, now = Date.now()) {
  const today = todayIST(now);
  const postedToday = data?.postedDay === today;
  // A streak survives until midnight after the last day you did something; after that it's gone.
  const alive = !!data && (postedToday || data.postedDay === dayIST(-1, now));
  const streak = alive ? Math.max(0, data!.streak) : 0;
  const lastTick = postedToday ? 0 : -1; // the newest day with a tick, counted back from today
  const row = Array.from({ length: days }, (_, i) => {
    const offset = i - (days - 1); // oldest first, today last
    const tick = alive && offset <= lastTick && offset > lastTick - streak;
    const kind: DotKind = tick ? 'tick' : offset === 0 ? 'today' : 'empty';
    return { label: weekday(dayIST(offset, now)), kind, isToday: offset === 0 };
  });
  const status = !data
    ? tr('Tap to set up')
    : postedToday
      ? data.photoToday === false
        ? tr('✓ Streak safe today')
        : tr('✓ Posted today')
      : streak > 0
        ? tr('Post by midnight!')
        : tr('Start a streak!');
  return { postedToday, streak, row, status };
}

function View({ data, p, days, k }: { data: WidgetData | null; p: Palette; days: number; k: number }) {
  const m = widgetModel(data, days);
  const z = (n: number) => Math.round(n * k); // everything grows a little on a taller widget
  const color = safeColor(data?.color);
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel={tr('Orbit: {0}-day streak. {1}', m.streak, m.status)}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundGradient: { from: p.from, to: p.to, orientation: 'TOP_BOTTOM' },
        borderRadius: 26,
        borderWidth: 2,
        borderColor: p.ink,
        paddingHorizontal: 14,
        paddingVertical: z(10),
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <SvgWidget svg={sun(m.postedToday || !data, p.ink)} style={{ height: z(46), width: z(46) }} />
        <FlexWidget style={{ flexDirection: 'column', marginLeft: 8, flex: 1 }}>
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TextWidget text={`🔥 ${m.streak}`} style={{ fontSize: z(26), color: p.ink, fontFamily: 'BricolageGrotesque_800ExtraBold' }} />
            <TextWidget text={tr('day streak')} style={{ fontSize: z(12), color: p.soft, marginLeft: 6, fontFamily: 'DMSans_700Bold' }} />
          </FlexWidget>
          <TextWidget
            text={m.status}
            maxLines={1}
            truncate="END"
            style={{ fontSize: z(12), color: m.postedToday ? p.soft : p.ink, fontFamily: 'DMSans_700Bold' }}
          />
        </FlexWidget>
        {data ? (
          <FlexWidget
            style={{
              height: 30,
              width: 30,
              borderRadius: 15,
              backgroundColor: color,
              borderWidth: 2,
              borderColor: NAVY,
              alignItems: 'center',
              justifyContent: 'center',
              marginLeft: 6,
            }}
          >
            <TextWidget
              text={(data.name || '?').slice(0, 1).toUpperCase()}
              style={{ fontSize: 14, color: textOnColor(color), fontFamily: 'DMSans_700Bold' }}
            />
          </FlexWidget>
        ) : null}
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        {m.row.map((d, i) => (
          <FlexWidget key={i} style={{ flexDirection: 'column', alignItems: 'center' }}>
            <TextWidget
              text={d.label}
              style={{ fontSize: z(11), color: d.isToday ? p.ink : p.soft, fontFamily: 'DMSans_700Bold', marginBottom: z(4) }}
            />
            <SvgWidget svg={dot(d.kind, p)} style={{ height: z(28), width: z(28) }} />
          </FlexWidget>
        ))}
      </FlexWidget>
    </FlexWidget>
  );
}

/** How many days fit: a full week on a wide widget, five when it's squeezed. */
export const daysFor = (widthDp?: number) => (widthDp && widthDp < 250 ? 5 : 7);
/** Taller widgets get bigger dots and text, so there's no empty band in the middle. */
export const scaleFor = (heightDp?: number) => (!heightDp ? 1 : Math.max(1, Math.min(1.35, heightDp / 140)));

/** Light and dark versions: Android picks the one that matches the phone. */
export function orbitWidget(data: WidgetData | null, widthDp?: number, heightDp?: number) {
  const days = daysFor(widthDp);
  const k = scaleFor(heightDp);
  return {
    light: <View data={data} p={LIGHT} days={days} k={k} />,
    dark: <View data={data} p={DARK} days={days} k={k} />,
  };
}
