// "Today: 3 things" — your photo, the game and the question, with a ring that fills as you go.
// Finishing all three sets off confetti and a little buzz.
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useStore } from '../state/store';
import { hasPlayed } from '../state/gameDerive';
import { success, tap } from '../lib/haptics';
import { colors, fonts, onBright, outline, sticker, type } from '../theme';
import { tr } from '../lib/i18n';

export type TodaySection = 'photo' | 'game' | 'question';

export function useTodayProgress() {
  const { me, gameState, answer } = useStore();
  const items: { key: TodaySection; label: string; done: boolean }[] = [
    { key: 'photo', label: tr('Post your photo'), done: Boolean(me.photo) },
    {
      key: 'game',
      label: tr('Play {0}', gameState.game.name),
      done: hasPlayed(gameState.game, gameState.progress, me.id),
    },
    { key: 'question', label: tr('Answer the question'), done: answer !== null },
  ];
  return { items, done: items.filter((i) => i.done).length };
}

function Ring({ done, total }: { done: number; total: number }) {
  const size = 76;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.card} strokeWidth={stroke} fill="none" />
        {done > 0 && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={done === total ? colors.mint : colors.violet}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${(c * done) / total} ${c}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} stroke={colors.ink} strokeWidth={2} fill="none" />
      </Svg>
      <Text style={styles.ringText}>
        {done}/{total}
      </Text>
    </View>
  );
}

export function TodayChecklist({ onJump, onAllDone }: { onJump: (s: TodaySection) => void; onAllDone: () => void }) {
  const { items, done } = useTodayProgress();
  const all = done === items.length;
  const before = useRef<number | null>(null);

  // Celebrate the moment the last one is ticked (not when opening the app with everything done).
  useEffect(() => {
    if (before.current !== null && done > before.current) {
      if (done === items.length) {
        success();
        onAllDone();
      } else tap();
    }
    before.current = done;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, items.length]);

  return (
    <View style={[styles.card, all && { backgroundColor: colors.tintMint }, sticker(4)]}>
      <Ring done={done} total={items.length} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={type.heading}>{all ? tr('All done. Legend.') : tr('Today: 3 things')}</Text>
        {all ? (
          <Text style={type.small}>{tr('See you tomorrow. Meanwhile, the chat misses you.')}</Text>
        ) : (
          items.map((i) => (
            <Pressable
              key={i.key}
              onPress={() => onJump(i.key)}
              style={styles.row}
              accessibilityRole="button"
              accessibilityState={{ checked: i.done }}
            >
              <View style={[styles.box, i.done && styles.boxDone]}>{i.done && <Text style={styles.tick}>✓</Text>}</View>
              <Text style={[styles.label, i.done && styles.labelDone]} numberOfLines={1}>
                {i.label}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.tintCream,
    borderRadius: 22,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 14,
    marginTop: 14,
  },
  ringText: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDone: { backgroundColor: colors.mint },
  tick: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    lineHeight: 15,
    color: onBright,
  },
  label: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
    flex: 1,
  },
  labelDone: { color: colors.inkSoft, textDecorationLine: 'line-through' },
});
