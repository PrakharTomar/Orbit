// Orbit design tokens: one place for colours, type and shapes.
import { Platform, ViewStyle } from 'react-native';

export const colors = {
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
};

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
    return { boxShadow: `${offset}px ${offset}px 0 ${colors.ink}` } as ViewStyle;
  }
  return {
    shadowColor: colors.ink,
    shadowOffset: { width: offset, height: offset },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: offset + 2,
  };
}
