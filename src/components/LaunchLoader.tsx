// The launch animation: the Orbit planet with its two moons rolling around the ring, shown while
// the app starts and loads your group. Its first frame matches the phone's launch screen
// (assets/splash-logo.png), so the hand-over from launch screen to app is seamless.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { colors } from '../theme';
import { tr } from '../lib/i18n';

const NAVY = '#1A1446';
const BOX = 200; // drawn in a 200×200 box…
const K = 1.25; // …shown 25% bigger, centred on the screen
const SIZE = BOX * K;
const C = BOX / 2;
const RX = 70; // the ring
const RY = 24;
const TILT = 20; // degrees
const PERIOD = 1600; // one lap of the ring, in ms
const MOON = 13 * K;
const STARTED = Date.now(); // shared, so the animation doesn't restart when the screen changes

/** Where a moon sits on the tilted ring at a given angle (radians), in the 200×200 box. */
function onRing(theta: number) {
  const x = RX * Math.cos(theta);
  const y = RY * Math.sin(theta);
  const t = (TILT * Math.PI) / 180;
  return { x: C + x * Math.cos(t) - y * Math.sin(t), y: C + x * Math.sin(t) + y * Math.cos(t), front: Math.sin(theta) > 0 };
}

const STEPS = 48;
const INPUT = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
function track(start: number) {
  const pts = INPUT.map((p) => onRing(start + p * 2 * Math.PI));
  return {
    x: pts.map((q) => q.x * K - MOON / 2),
    y: pts.map((q) => q.y * K - MOON / 2),
    front: pts.map((q) => (q.front ? 1 : 0)),
    scale: pts.map((q) => (q.front ? 1.1 : 0.85)),
  };
}
// The moons start where the launch screen draws them: pink top-left, mint bottom-right.
export const MOON_STARTS = [
  { start: (200 * Math.PI) / 180, color: '#FF5FA2' },
  { start: (20 * Math.PI) / 180, color: '#3DDC97' },
];
const TRACKS = MOON_STARTS.map((m) => ({ ...m, ...track(m.start) }));

function Moon({ t, tr: k, color, layer }: { t: Animated.Value; tr: (typeof TRACKS)[number]; color: string; layer: 'back' | 'front' }) {
  const translateX = t.interpolate({ inputRange: INPUT, outputRange: k.x });
  const translateY = t.interpolate({ inputRange: INPUT, outputRange: k.y });
  const scale = t.interpolate({ inputRange: INPUT, outputRange: k.scale });
  // The front copy only shows on the near half of the ring, where the moon passes in front of the planet.
  const opacity = layer === 'front' ? t.interpolate({ inputRange: INPUT, outputRange: k.front }) : 1;
  return <Animated.View style={[styles.moon, { backgroundColor: color, opacity, transform: [{ translateX }, { translateY }, { scale }] }]} />;
}

/** Layers, back to front: the ring, (moons behind), the planet, the ring's near arc, (moons in front). */
function Planet({ part, ring }: { part: 'ring' | 'planet' | 'front'; ring: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${BOX} ${BOX}`} style={StyleSheet.absoluteFill}>
      <G transform={`rotate(${TILT} ${C} ${C})`}>
        {part === 'ring' ? (
          <Ellipse cx={C} cy={C} rx={RX} ry={RY} fill="none" stroke={ring} strokeWidth={8} />
        ) : part === 'planet' ? (
          <Circle cx={C} cy={C} r={36} fill="#FFD23F" stroke={NAVY} strokeWidth={5} />
        ) : (
          <Path d={`M${C - RX} ${C} A${RX} ${RY} 0 0 0 ${C + RX} ${C}`} fill="none" stroke={ring} strokeWidth={8} />
        )}
      </G>
    </Svg>
  );
}

export function LaunchLoader({ done = false, onGone }: { done?: boolean; onGone?: () => void }) {
  const t = useRef(new Animated.Value(((Date.now() - STARTED) % PERIOD) / PERIOD)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [slow, setSlow] = useState(false);
  const ring = colors.ink;

  useEffect(() => {
    let alive = true;
    const lap = (from: number) => {
      t.setValue(from);
      Animated.timing(t, { toValue: 1, duration: (1 - from) * PERIOD, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (finished && alive) lap(0);
      });
    };
    lap(((Date.now() - STARTED) % PERIOD) / PERIOD);
    const timer = setTimeout(() => setSlow(true), 6000);
    return () => {
      alive = false;
      t.stopAnimation();
      clearTimeout(timer);
    };
  }, [t]);

  useEffect(() => {
    if (done) Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => onGone?.());
  }, [done, fade, onGone]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.wrap, { opacity: fade }]}
      pointerEvents={done ? 'none' : 'auto'}
      accessibilityLabel={tr('Loading your group…')}
    >
      <View style={styles.box}>
        <Planet part="ring" ring={ring} />
        {TRACKS.map((k) => (
          <Moon key={`b${k.color}`} t={t} tr={k} color={k.color} layer="back" />
        ))}
        <Planet part="planet" ring={ring} />
        <Planet part="front" ring={ring} />
        {TRACKS.map((k) => (
          <Moon key={`f${k.color}`} t={t} tr={k} color={k.color} layer="front" />
        ))}
      </View>
      <Text style={[styles.slow, { opacity: slow ? 1 : 0 }]}>{tr('Still connecting…')}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  box: { width: SIZE, height: SIZE },
  moon: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: MOON,
    height: MOON,
    borderRadius: MOON / 2,
    borderWidth: 3,
    borderColor: NAVY,
  },
  slow: { position: 'absolute', bottom: 80, color: colors.inkSoft, fontSize: 13 },
});
