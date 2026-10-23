// The Today hero: every member circles the day's progress.
// Members who posted today are lit up in their planet colour; the rest are dashed outlines.
// Once everyone has posted, the whole group starts slowly orbiting the sun (letters stay upright).
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Member } from '../state/types';
import { colors, fonts, onBright, outline } from '../theme';
import { Avatar } from './ui';
import { tr } from '../lib/i18n';

const SIZE = 300;
const RING = 112; // radius of the orbit path
const AVATAR = 50;
const LABEL = 18; // room for a name under a planet
const LAP = 30_000; // one full orbit, in ms

export function OrbitRing({ members, meId }: { members: Member[]; meId: string }) {
  const posted = members.filter((m) => m.photo).length;
  const me = members.find((m) => m.id === meId);
  const pop = useRef(new Animated.Value(1)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const mePosted = Boolean(me?.photo);
  const allIn = members.length >= 2 && posted === members.length;
  // Bigger groups get smaller planets so 15 people still fit around the ring.
  const size = members.length > 10 ? 34 : members.length > 7 ? 42 : AVATAR;
  const showNames = members.length <= 8;

  const [calm, setCalm] = useState(false); // the phone's "reduce motion" setting
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setCalm)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!mePosted) return;
    pop.setValue(0.4);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [mePosted, pop]);

  // Everyone's in: orbit. It eases into motion, then goes round and round at a steady pace.
  useEffect(() => {
    if (!allIn || calm) {
      spin.stopAnimation();
      Animated.timing(spin, { toValue: 0, duration: 0, useNativeDriver: true }).start();
      return;
    }
    let alive = true;
    spin.setValue(0);
    const loop = () =>
      Animated.timing(spin, { toValue: 1, duration: LAP, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (finished && alive) {
          spin.setValue(0);
          loop();
        }
      });
    loop();
    return () => {
      alive = false;
      spin.stopAnimation();
    };
  }, [allIn, calm, spin]);

  const turn = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const unturn = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });

  return (
    <View style={styles.wrap} accessibilityLabel={allIn ? tr('Everyone posted today') : `${posted} of ${members.length} friends posted today`}>
      <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RING} stroke={colors.ink} strokeWidth={2} strokeDasharray="3 9" strokeLinecap="round" fill="none" />
      </Svg>

      <View style={[styles.sun, allIn && styles.sunAllIn]}>
        <Text style={styles.count}>
          {posted}/{members.length}
        </Text>
        <Text style={styles.caption}>{allIn ? tr('everyone’s in! 🎉') : tr('posted today')}</Text>
      </View>

      {/* The planets ride on a disc that turns around the sun; each planet turns back the other way
          by the same amount, so faces and names stay upright and every planet stays on the ring. */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: turn }] }]} pointerEvents="box-none">
        {members.map((m, i) => {
          const angle = ((-90 + (i * 360) / members.length) * Math.PI) / 180;
          const cx = SIZE / 2 + Math.cos(angle) * RING;
          const cy = SIZE / 2 + Math.sin(angle) * RING;
          const isMe = m.id === meId;
          const node = <Avatar member={m} size={size} dashed={!m.photo} />;
          return (
            // Centred on the planet itself (room for the name above and below), so it turns in place.
            <Animated.View
              key={m.id}
              style={[
                styles.planet,
                { left: cx - 40, top: cy - size / 2 - LABEL, width: 80, height: size + LABEL * 2, transform: [{ rotate: unturn }] },
              ]}
            >
              {isMe ? <Animated.View style={{ transform: [{ scale: pop }] }}>{node}</Animated.View> : node}
              {showNames && (
                <Text style={[styles.name, { top: LABEL + size + 2 }, isMe && { fontFamily: fonts.bodyBold, color: colors.ink }]} numberOfLines={1}>
                  {isMe ? tr('You') : m.name}
                </Text>
              )}
            </Animated.View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE, alignSelf: 'center' },
  sun: {
    position: 'absolute',
    left: SIZE / 2 - 64,
    top: SIZE / 2 - 64,
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: colors.sun,
    borderWidth: outline,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sunAllIn: { backgroundColor: colors.mint },
  count: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: onBright },
  caption: { fontFamily: fonts.bodyBold, fontSize: 13, color: onBright, textAlign: 'center' },
  planet: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  name: { position: 'absolute', left: 0, right: 0, fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.inkSoft, textAlign: 'center' },
});
