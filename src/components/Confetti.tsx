// A short burst of confetti, drawn over the screen when you finish all three things for the day.
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

const PALETTE = [colors.violet, colors.pink, colors.sun, colors.mint, colors.orange, colors.sky];
const PIECES = 36;

export function Confetti({ burst }: { burst: number }) {
  const t = useRef(new Animated.Value(0)).current;
  const { width, height } = Dimensions.get('window');
  // Each piece gets its own direction, spin and colour; re-rolled for every burst.
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => ({
        color: PALETTE[i % PALETTE.length],
        dx: (Math.random() - 0.5) * width * 1.1,
        rise: 120 + Math.random() * 160,
        fall: height * (0.55 + Math.random() * 0.35),
        spin: (Math.random() - 0.5) * 6,
        w: 6 + Math.random() * 6,
        h: 10 + Math.random() * 8,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [burst]
  );

  useEffect(() => {
    if (!burst) return;
    t.setValue(0);
    Animated.timing(t, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [burst, t]);

  if (!burst) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: width / 2,
            top: height * 0.3,
            width: p.w,
            height: p.h,
            borderRadius: 2,
            backgroundColor: p.color,
            opacity: t.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
              { translateY: t.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, -p.rise, p.fall - p.rise] }) },
              { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0rad', `${p.spin * Math.PI}rad`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}
