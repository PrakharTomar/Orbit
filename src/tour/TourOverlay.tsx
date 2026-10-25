// The app tour on screen: everything dims, a spotlight glides from one thing to the next (switching tabs
// and scrolling as needed), and a card explains each one. Skip any time; Android's back button skips too.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { TabKey } from '../components/Chrome';
import { Confetti } from '../components/Confetti';
import { colors, fonts, outline, sticker, type } from '../theme';
import { tr } from '../lib/i18n';
import { measureSpot, Rect, tourScroller } from './spots';
import { TOUR, TourStep } from './steps';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Hole = Rect & { r: number };

/** Finds the step's target, scrolling its tab first if it's off screen. */
async function locate(step: TourStep, H: number): Promise<Rect | null> {
  if (!step.target) return null;
  // Tab buttons and the top bar sit outside the tabs and never scroll; things inside a tab are measured
  // against their tab (see measureSpot) and might be below the fold.
  const inTab = step.tab && !/^(tab|header)\./.test(step.target) ? step.tab : undefined;
  const target = step.target;
  const measure = () => measureSpot(target, inTab);
  let r = await measure();
  if (!r) return null;
  const scroller = inTab ? tourScroller(inTab) : undefined;
  const top = 120;
  const bottom = H - 330; // room for the card under it
  const shown = Math.min(r.h, H * 0.38);
  if (scroller && (r.y < top || r.y + shown > bottom)) {
    scroller.scrollTo(scroller.offset() + r.y - 140);
    // Wait until the scroll has settled, then use where the spot ended up. (On Android the scroll starts
    // a moment later, so "hasn't moved yet" mustn't count as settled: give it at least ~0.5 s, then
    // wait for two readings in a row that agree.)
    let last = Number.NaN;
    for (let n = 0; n < 16; n++) {
      await wait(140);
      const now = await measure();
      if (!now) return null;
      r = now;
      if (n >= 3 && Math.abs(now.y - last) < 1) break;
      last = now.y;
    }
  }
  return r;
}

/** The spotlight around a target: a circle for small round things, else a rounded box (not too tall). */
function holeFor(r: Rect, shape: TourStep['shape'], H: number): Hole {
  if (shape === 'circle') {
    const size = Math.max(r.w, r.h) + 14;
    return { x: r.x + r.w / 2 - size / 2, y: r.y + r.h / 2 - size / 2, w: size, h: size, r: size / 2 };
  }
  const pad = 8;
  return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: Math.min(r.h + pad * 2, H * 0.4), r: 20 };
}

export function TourOverlay({ onTab, onDone }: { onTab: (t: TabKey) => void; onDone: () => void }) {
  const { width: W, height: H } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [hole, setHole] = useState<Hole | null>(null);
  const [burst, setBurst] = useState(0);
  const dir = useRef(1); // which way we're going, so a missing target is skipped in the same direction
  const shownTab = useRef<TabKey | null>(null);
  const ending = useRef(false);

  // The spotlight (JS-driven, since it changes size) and the fades.
  const x = useRef(new Animated.Value(W / 2)).current;
  const y = useRef(new Animated.Value(H / 2)).current;
  const w = useRef(new Animated.Value(0)).current;
  const h = useRef(new Animated.Value(0)).current;
  const r = useRef(new Animated.Value(0)).current;
  const dim = useRef(new Animated.Value(0)).current;
  const card = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(dim, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [dim, glow]);

  useEffect(() => {
    let alive = true;
    const step = TOUR[i];
    Animated.timing(card, { toValue: 0, duration: 110, useNativeDriver: true }).start();
    (async () => {
      if (step.tab && step.tab !== shownTab.current) {
        shownTab.current = step.tab;
        onTab(step.tab);
        await wait(340); // let the tab appear
      } else {
        await wait(130);
      }
      if (!alive) return;
      const found = await locate(step, H);
      if (!alive) return;
      if (step.target && !found) {
        // Not on screen right now (say, nothing pinned in the chat): skip it.
        const next = i + dir.current;
        if (next >= 0 && next < TOUR.length) setI(next);
        else finish();
        return;
      }
      const to: Hole = found ? holeFor(found, step.shape, H) : { x: W / 2, y: H / 2, w: 0, h: 0, r: 0 };
      const ease = Easing.inOut(Easing.cubic);
      Animated.parallel(
        (
          [
            [x, to.x],
            [y, to.y],
            [w, to.w],
            [h, to.h],
            [r, to.r],
          ] as const
        ).map(([v, value]) => Animated.timing(v, { toValue: value, duration: 340, easing: ease, useNativeDriver: false }))
      ).start();
      setHole(found ? to : null);
      if (i === TOUR.length - 1) setBurst((b) => b + 1);
      await wait(found ? 260 : 120);
      if (!alive) return;
      Animated.timing(card, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  function finish() {
    if (ending.current) return;
    ending.current = true;
    Animated.timing(dim, { toValue: 0, duration: 220, useNativeDriver: false }).start(() => onDone());
  }
  const next = () => {
    dir.current = 1;
    if (i >= TOUR.length - 1) finish();
    else setI(i + 1);
  };
  const back = () => {
    dir.current = -1;
    if (i > 0) setI(i - 1);
  };

  const step = TOUR[i];
  const first = i === 0;
  const last = i === TOUR.length - 1;
  const B = Math.max(W, H) * 2; // the dim area is one huge border around the spotlight
  const cardW = Math.min(W - 32, 420);
  const cardLeft = (W - cardW) / 2;
  const below = hole ? hole.y + hole.h / 2 < H * 0.5 : false;
  // The card sits under the spotlight (or above it, for things low on the screen), never off screen.
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const cardPos = !hole
    ? { top: H * 0.28 }
    : below
      ? { top: clamp(hole.y + hole.h + 18, 60, H - 300) }
      : { bottom: clamp(H - hole.y + 18, 100, H - 220) };

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={finish}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: dim }]}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Animated.subtract(x, B),
            top: Animated.subtract(y, B),
            width: Animated.add(w, B * 2),
            height: Animated.add(h, B * 2),
            borderWidth: B,
            borderRadius: Animated.add(r, B),
            borderColor: 'rgba(14, 10, 38, 0.76)',
          }}
        />
        {hole && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: Animated.subtract(x, 5),
              top: Animated.subtract(y, 5),
              width: Animated.add(w, 10),
              height: Animated.add(h, 10),
              borderRadius: Animated.add(r, 5),
              borderWidth: 3,
              borderColor: colors.sun,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
            }}
          />
        )}

        <Animated.View
          style={[
            styles.card,
            sticker(5),
            { width: cardW, left: cardLeft, ...cardPos },
            { opacity: card, transform: [{ translateY: card.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
          ]}
        >
          <View style={styles.cardHead}>
            <Text style={styles.emoji}>{step.emoji}</Text>
            <Text style={[type.title, { flex: 1, fontSize: 22, lineHeight: 26 }]}>{step.title}</Text>
          </View>
          <Text style={type.body}>{step.body}</Text>

          {!first && !last && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(i / (TOUR.length - 1)) * 100}%` }]} />
            </View>
          )}

          <View style={styles.row}>
            {!last && (
              <Pressable onPress={finish} hitSlop={8} accessibilityRole="button" style={{ marginRight: 'auto' }}>
                <Text style={styles.skip}>{first ? tr('Skip') : tr('Skip tour')}</Text>
              </Pressable>
            )}
            {!first && !last && (
              <Pressable onPress={back} style={[styles.btn, styles.btnGhost]} accessibilityRole="button">
                <Text style={styles.btnGhostText}>{tr('Back')}</Text>
              </Pressable>
            )}
            <Pressable onPress={next} style={[styles.btn, last && { flex: 1 }]} accessibilityRole="button">
              <Text style={styles.btnText}>{first ? tr('Show me around') : last ? tr('Let’s go!') : tr('Next')}</Text>
            </Pressable>
          </View>
        </Animated.View>
        <Confetti burst={burst} />
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 24,
    padding: 16,
    gap: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emoji: { fontSize: 34 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden', marginTop: 2 },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.violet },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  skip: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.inkSoft },
  btn: {
    backgroundColor: colors.violet,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  btnText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onAccent },
  btnGhost: { backgroundColor: colors.card },
  btnGhostText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
});

