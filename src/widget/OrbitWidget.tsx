// The Orbit home-screen widget (Android): the group as a tiny solar system (a planet per friend, lit
// once they've posted today, travelling round the orbit through the day), your streak with its flame,
// what to do next, and the last few days as a row of bars ending on today. The artwork is SVG (art.ts);
// the text is real text in Orbit's fonts.
import React from 'react';
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { tr } from '../lib/i18n';
import { dayIST, todayIST } from '../lib/dates';
import { WidgetData } from './data';
import { cardSvg, Day, flameSvg, orbitSvg, PAL, Theme, weekSvg } from './art';

export const WIDGET_NAME = 'OrbitStreak';

type Hex = `#${string}`;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
type DotKind = Day['kind'];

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
        ? tr('Streak safe today')
        : tr('Posted today')
      : streak > 0
        ? tr('Post by midnight!')
        : tr('Start a streak!');
  const freshCounts = !!data && data.day === today;
  const members = Math.max(1, data?.members ?? 1);
  const posted = freshCounts ? Math.min(members, Math.max(postedToday ? 1 : 0, data!.posted ?? 0)) : postedToday ? 1 : 0;
  const ist = new Date(now + 5.5 * 3600e3);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return { postedToday, streak, row, status, members, posted, minutes, alive };
}

const sizeOf = (n: number | undefined, fallback: number) => (n && n > 0 ? n : fallback);

function View({ data, t, w, h, days }: { data: WidgetData | null; t: Theme; w: number; h: number; days: number }) {
  const m = widgetModel(data, days);
  const p = PAL[t];
  const compact = h < 100; // a one-row widget: no day letters, the status moves up next to the number
  const pad = compact ? 10 : 14;
  const orb = Math.round(Math.min(h - pad * 2 + 6, 104));
  const textW = w - pad * 2 - orb - 10;
  const big = compact ? 26 : Math.round(Math.min(34, 26 + (h - 100) / 8));
  const statusColor: Hex = m.postedToday ? (t === 'dark' ? '#7FF0C0' : '#12A86C') : m.streak > 0 ? (t === 'dark' ? '#FFD23F' : '#D9570B') : (p.soft as Hex);
  const chip = data ? `${m.posted}/${m.members}` : '';
  return (
    <OverlapWidget
      clickAction="OPEN_APP"
      accessibilityLabel={tr('Orbit: {0}-day streak. {1}', m.streak, m.status)}
      style={{ height: 'match_parent', width: 'match_parent', borderRadius: 24 }}
    >
      <SvgWidget svg={cardSvg(w, h, t)} style={{ height: 'match_parent', width: 'match_parent' }} />
      <FlexWidget style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingHorizontal: pad - 4, paddingVertical: pad - 4 }}>
        <SvgWidget svg={orbitSvg(orb, t, data ? m.members : 5, data ? m.posted : 3, m.minutes)} style={{ height: orb, width: orb }} />
        <FlexWidget style={{ flex: 1, height: 'match_parent', flexDirection: 'column', justifyContent: 'center', marginLeft: 8 }}>
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
            <SvgWidget svg={flameSvg(Math.round(big * 0.8), m.streak > 0, t)} style={{ height: Math.round(big * 0.8), width: Math.round(big * 0.8) }} />
            <TextWidget text={String(m.streak)} style={{ fontSize: big, color: p.ink as Hex, fontFamily: 'BricolageGrotesque_800ExtraBold', marginLeft: 4 }} />
            <FlexWidget style={{ flexDirection: 'column', marginLeft: 6, flex: 1 }}>
              <TextWidget text={compact ? m.status : tr('day streak')} maxLines={1} truncate="END" style={{ fontSize: 12, color: (compact ? statusColor : p.soft) as Hex, fontFamily: 'DMSans_700Bold' }} />
            </FlexWidget>
            {chip ? (
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: (t === 'dark' ? '#FFFFFF1F' : '#1A14460F') as Hex }}>
                <TextWidget text={chip} style={{ fontSize: 11, color: p.ink as Hex, fontFamily: 'DMSans_700Bold' }} />
                <TextWidget text={` ${tr('today')}`} style={{ fontSize: 11, color: p.soft as Hex, fontFamily: 'DMSans_700Bold' }} />
              </FlexWidget>
            ) : null}
          </FlexWidget>
          {compact ? null : (
            <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, marginBottom: 6 }}>
              <FlexWidget style={{ height: 6, width: 6, borderRadius: 3, backgroundColor: statusColor, marginRight: 6 }} />
              <TextWidget text={m.status} maxLines={1} truncate="END" style={{ fontSize: 12, color: statusColor, fontFamily: 'DMSans_700Bold' }} />
            </FlexWidget>
          )}
          <SvgWidget
            svg={weekSvg(textW, compact ? 8 : 21, m.row, t, !compact)}
            style={{ height: compact ? 8 : 21, width: textW, marginTop: compact ? 6 : 0 }}
          />
        </FlexWidget>
      </FlexWidget>
    </OverlapWidget>
  );
}

/** How many days fit: a full week on a wide widget, five when it's squeezed. */
export const daysFor = (widthDp?: number) => (widthDp && widthDp < 250 ? 5 : 7);

/** Light and dark versions: Android picks the one that matches the phone. */
export function orbitWidget(data: WidgetData | null, widthDp?: number, heightDp?: number) {
  const w = sizeOf(widthDp, 320);
  const h = sizeOf(heightDp, 120);
  const days = daysFor(widthDp);
  return {
    light: <View data={data} t="light" w={w} h={h} days={days} />,
    dark: <View data={data} t="dark" w={w} h={h} days={days} />,
  };
}
