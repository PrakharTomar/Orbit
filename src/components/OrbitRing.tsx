// The Today hero: every member circles the day's progress.
// Members who posted today are lit up in their planet colour; the rest are dashed outlines.
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Member } from '../state/types';
import { colors, fonts, onBright, outline } from '../theme';
import { Avatar } from './ui';
import { tr } from '../lib/i18n';

const SIZE = 300;
const RING = 112; // radius of the orbit path
const AVATAR = 50;

export function OrbitRing({ members, meId }: { members: Member[]; meId: string }) {
  const posted = members.filter((m) => m.photo).length;
  const me = members.find((m) => m.id === meId);
  const pop = useRef(new Animated.Value(1)).current;
  const mePosted = Boolean(me?.photo);
  // Bigger groups get smaller planets so 15 people still fit around the ring.
  const size = members.length > 10 ? 34 : members.length > 7 ? 42 : AVATAR;
  const showNames = members.length <= 8;

  useEffect(() => {
    if (!mePosted) return;
    pop.setValue(0.4);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [mePosted, pop]);

  return (
    <View style={styles.wrap} accessibilityLabel={`${posted} of ${members.length} friends posted today`}>
      <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RING} stroke={colors.ink} strokeWidth={2} strokeDasharray="3 9" strokeLinecap="round" fill="none" />
      </Svg>

      <View style={styles.sun}>
        <Text style={styles.count}>
          {posted}/{members.length}
        </Text>
        <Text style={styles.caption}>{tr('posted today')}</Text>
      </View>

      {members.map((m, i) => {
        const angle = ((-90 + (i * 360) / members.length) * Math.PI) / 180;
        const x = SIZE / 2 + Math.cos(angle) * RING - size / 2;
        const y = SIZE / 2 + Math.sin(angle) * RING - size / 2;
        const isMe = m.id === meId;
        const node = <Avatar member={m} size={size} dashed={!m.photo} />;
        return (
          <View key={m.id} style={[styles.planet, { left: x, top: y, width: size }]}>
            {isMe ? <Animated.View style={{ transform: [{ scale: pop }] }}>{node}</Animated.View> : node}
            {showNames && (
              <Text style={[styles.name, isMe && { fontFamily: fonts.bodyBold, color: colors.ink }]} numberOfLines={1}>
                {isMe ? tr('You') : m.name}
              </Text>
            )}
          </View>
        );
      })}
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
  count: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: onBright },
  caption: { fontFamily: fonts.bodyBold, fontSize: 13, color: onBright },
  planet: { position: 'absolute', alignItems: 'center' },
  name: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.inkSoft, marginTop: 2, width: 70, textAlign: 'center' },
});
