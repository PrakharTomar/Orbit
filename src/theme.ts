// Orbit design tokens: one place for colours, type and shapes.
import { Appearance, Platform, ViewStyle } from 'react-native';
import { readThemePref } from './lib/themePref';

// Light and dark palettes. Which one is used comes from Us → Appearance (Light, Dark or System), read at start.
// Tints are the soft card backgrounds; in dark mode they become deep versions of the same hue.
const light = {
  ink: '#1A1446', // text and the chunky outlines
  inkSoft: '#5A5287', // secondary text
  paper: '#F3F0FF', // app background
  card: '#FFFFFF',
  violet: '#6B4EFF', // primary actions
  violetSoft: '#E4DEFF',
  sun: '#FFD23F', // highlights, points
  pink: '#FF5FA2',
  mint: '#3DDC97',
  orange: '#FF8A3D',
  sky: '#4CC3FF',
  line: '#D9D3F5', // quiet dividers
  tintPeach: '#FFE7D6',
  tintLilac: '#E4DEFF',
  tintMint: '#D6F7E8',
  tintPink: '#FFE0EE',
  tintCream: '#FFF6D6',
  tintSky: '#DDF3FF',
  tintGold: '#FFF3C4',
  tintRed: '#FFD6D6',
  onAccent: '#FFFFFF', // text on violet and on dark photo overlays
  onAccentSoft: '#E4DEFF',
  danger: '#B42318',
  success: '#178A5A',
  shadow: '#1A1446',
};

const dark: typeof light = {
  ink: '#F1EEFF',
  inkSoft: '#B7B0DA',
  paper: '#12102A',
  card: '#1E1940',
  violet: '#7B63FF',
  violetSoft: '#2E2660',
  // The brand colours stay bright in dark mode; text and icons on them use onBright (dark navy).
  sun: '#F7C843',
  pink: '#FF6FAE',
  mint: '#42D69A',
  orange: '#FF9550',
  sky: '#5CC6FF',
  line: '#3A3268',
  tintPeach: '#33241D',
  tintLilac: '#272052',
  tintMint: '#14332A',
  tintPink: '#35192C',
  tintCream: '#312B17',
  tintSky: '#142C40',
  tintGold: '#3A3014',
  tintRed: '#43191F',
  onAccent: '#FFFFFF',
  onAccentSoft: '#D9D3F5',
  danger: '#FF8A80',
  success: '#5BE3A6',
  shadow: '#000000',
};

export const themePref = readThemePref();
export const isDark = themePref === 'dark' || (themePref === 'system' && Appearance.getColorScheme() === 'dark');
export const colors = isDark ? dark : light;

/** Text and icon colours for anything sitting on a bright brand colour (sun, pink, mint, orange, sky). */
export const onBright = light.ink;
export const onBrightFill = light.card;

/** Readable text colour on any background (dark text on bright colours, light text on deep ones). */
export function textOn(bg: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(bg);
  if (!m) return colors.ink;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? light.ink : dark.ink;
}

// Each member gets a planet colour.
export const planetColors = [colors.violet, colors.pink, colors.mint, colors.orange, colors.sky, colors.sun];

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodyBold: 'DMSans_700Bold',
};

export const type = {
  hero: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, color: colors.ink, letterSpacing: -0.5 },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: colors.ink, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.displayBold, fontSize: 18, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  bodyStrong: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 17, color: colors.inkSoft },
};

export const outline = 2.5;

// Hard "sticker" shadow, used only on primary elements.
export function sticker(offset = 4): ViewStyle {
  if (Platform.OS === 'web') {
    return { boxShadow: `${offset}px ${offset}px 0 ${colors.shadow}` } as ViewStyle;
  }
  return {
    shadowColor: colors.shadow,
    shadowOffset: { width: offset, height: offset },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: offset + 2,
  };
}
