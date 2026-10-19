// The Orbit home-screen widget (Android): the Orbit sun, happy once you've posted today and
// worried while you haven't, your streak, and how the group is doing. Tap to open Orbit.
import React from 'react';
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { tr } from '../lib/i18n';
import { dayIST, todayIST } from '../lib/dates';
import { WidgetData } from './data';

export const WIDGET_NAME = 'OrbitStreak';

type Palette = { bg: `#${string}`; ink: `#${string}`; soft: `#${string}` };
const LIGHT: Palette = { bg: '#F3F0FF', ink: '#1A1446', soft: '#5A5287' };
const DARK: Palette = { bg: '#1E1940', ink: '#F1EEFF', soft: '#B7B0DA' };
const NAVY = '#1A1446';

function sun(happy: boolean, ink: string) {
  const face = happy
    ? `<path d="M23 30q4-5 8 0M33 30q4-5 8 0" fill="none" stroke="${NAVY}" stroke-width="3" stroke-linecap="round"/>
       <circle cx="21" cy="37" r="3" fill="#FF5FA2" opacity=".7"/><circle cx="43" cy="37" r="3" fill="#FF5FA2" opacity=".7"/>
       <path d="M25 39q7 8 14 0" fill="none" stroke="${NAVY}" stroke-width="3" stroke-linecap="round"/>`
    : `<path d="M22 25l7 2M42 25l-7 2" fill="none" stroke="${NAVY}" stroke-width="2.5" stroke-linecap="round"/>
       <circle cx="27" cy="31" r="2.6" fill="${NAVY}"/><circle cx="37" cy="31" r="2.6" fill="${NAVY}"/>
       <ellipse cx="32" cy="41" rx="3.5" ry="4" fill="${NAVY}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <ellipse cx="32" cy="32" rx="30" ry="11" fill="none" stroke="${ink}" stroke-width="2.5" stroke-dasharray="2 5" stroke-linecap="round" transform="rotate(-18 32 32)"/>
    <circle cx="32" cy="32" r="22" fill="#FFD23F" stroke="${NAVY}" stroke-width="3"/>${face}</svg>`;
}

const textOnColor = (hex: string): `#${string}` => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? NAVY : '#FFFFFF';
};

function View({ data, p }: { data: WidgetData | null; p: Palette }) {
  const today = todayIST();
  const postedToday = data?.postedDay === today;
  // A streak survives until midnight after your last post; after that it's gone.
  const alive = !!data && (postedToday || data.postedDay === dayIST(-1));
  const streak = alive ? data!.streak : 0;
  const status = !data ? tr('Tap to set up') : postedToday ? tr('✓ Posted today') : streak > 0 ? tr('Post by midnight!') : tr('Start a streak!');
  const pill = postedToday ? '#3DDC97' : '#FFD23F';

  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel={tr('Orbit: {0}-day streak. {1}', streak, status)}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: p.bg,
        borderRadius: 24,
        borderWidth: 2,
        borderColor: p.ink,
        padding: 12,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <SvgWidget svg={sun(postedToday || !data, p.ink)} style={{ height: 58, width: 58 }} />
        <FlexWidget style={{ flexDirection: 'column', marginLeft: 8 }}>
          <TextWidget text={`🔥 ${streak}`} style={{ fontSize: 30, color: p.ink, fontFamily: 'BricolageGrotesque_800ExtraBold' }} />
          <TextWidget text={tr('day streak')} style={{ fontSize: 12, color: p.soft, fontFamily: 'DMSans_700Bold' }} />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget style={{ backgroundColor: pill, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 2, borderColor: NAVY }}>
        <TextWidget text={status} maxLines={2} truncate="END" style={{ fontSize: 12, color: NAVY, fontFamily: 'DMSans_700Bold' }} />
      </FlexWidget>
      {data && (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
          <FlexWidget
            style={{
              height: 22,
              width: 22,
              borderRadius: 11,
              backgroundColor: data.color as `#${string}`,
              borderWidth: 1.5,
              borderColor: NAVY,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TextWidget
              text={data.name.slice(0, 1).toUpperCase()}
              style={{ fontSize: 11, color: textOnColor(data.color), fontFamily: 'DMSans_700Bold' }}
            />
          </FlexWidget>
          <TextWidget
            text={data.day === today ? tr('{0}/{1} posted', data.posted, data.members) : data.groupName}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 12, color: p.soft, marginLeft: 6, fontFamily: 'DMSans_700Bold' }}
          />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

/** Light and dark versions: Android picks the one that matches the phone. */
export function orbitWidget(data: WidgetData | null) {
  return { light: <View data={data} p={LIGHT} />, dark: <View data={data} p={DARK} /> };
}
