// Draw & Guess: a finger-drawing pad, and a view of a saved drawing. A drawing is saved as short text
// (colour, width and points of each stroke on a 300×300 board), so it needs no upload and looks sharp.
import React, { useContext, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { tr } from '../../lib/i18n';
import { colors, fonts } from '../../theme';
import { Button } from '../ui';
import { ScrollLock } from './kit';

const BOARD = 300;
const INKS = ['#1A1446', '#E5484D', '#2F7CF6', '#1E9E5A', '#F28C28', '#8B5A2B', '#B14FD8'];
type Stroke = { color: string; width: number; pts: [number, number][] };

export const MAX_DRAWING = 30000;

export function encodeDrawing(strokes: Stroke[]): string {
  return strokes
    .filter((s) => s.pts.length)
    .map((s) => `${s.color}|${s.width}|${s.pts.map(([x, y]) => `${x},${y}`).join(' ')}`)
    .join(';');
}

export function decodeDrawing(text: string | null | undefined): Stroke[] {
  if (!text) return [];
  return text
    .split(';')
    .map((part) => {
      const [color, width, pts] = part.split('|');
      return {
        color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#1A1446',
        width: Math.min(20, Math.max(1, Number(width) || 6)),
        pts: (pts ?? '')
          .split(' ')
          .map((p) => p.split(',').map(Number) as [number, number])
          .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)),
      };
    })
    .filter((s) => s.pts.length);
}

const pathOf = (pts: [number, number][]) =>
  pts.length === 1 ? `M${pts[0][0]} ${pts[0][1]} l0.1 0` : `M${pts[0][0]} ${pts[0][1]}` + pts.slice(1).map(([x, y]) => ` L${x} ${y}`).join('');

/** A saved drawing. */
export function DrawingView({ data, size = 220 }: { data: string | null | undefined; size?: number }) {
  const strokes = useMemo(() => decodeDrawing(data), [data]);
  return (
    <View style={[styles.board, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${BOARD} ${BOARD}`}>
        <Rect x={0} y={0} width={BOARD} height={BOARD} fill="#FFFFFF" />
        {strokes.map((s, i) => (
          <Path key={i} d={pathOf(s.pts)} stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ))}
      </Svg>
    </View>
  );
}

/** The drawing pad. */
export function DrawingPad({ onDone, disabled }: { onDone: (data: string) => void; disabled?: boolean }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(INKS[0]);
  const [width, setWidth] = useState(6);
  const [size, setSize] = useState(BOARD);
  const live = useRef<Stroke | null>(null);
  const lockScroll = useContext(ScrollLock);
  const lockRef = useRef(lockScroll);
  lockRef.current = lockScroll;
  const [, redraw] = useState(0);
  const settings = useRef({ color, width, size });
  settings.current = { color, width, size };

  const toBoard = (x: number, y: number): [number, number] => {
    const k = BOARD / settings.current.size;
    return [Math.round(Math.max(0, Math.min(BOARD, x * k))), Math.round(Math.max(0, Math.min(BOARD, y * k)))];
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          lockRef.current(true);
          live.current = { color: settings.current.color, width: settings.current.width, pts: [toBoard(e.nativeEvent.locationX, e.nativeEvent.locationY)] };
          redraw((n) => n + 1);
        },
        onPanResponderMove: (e) => {
          const s = live.current;
          if (!s) return;
          const p = toBoard(e.nativeEvent.locationX, e.nativeEvent.locationY);
          const last = s.pts[s.pts.length - 1];
          if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= 3) {
            s.pts.push(p);
            redraw((n) => n + 1);
          }
        },
        onPanResponderTerminate: () => {
          lockRef.current(false);
          live.current = null;
          redraw((n) => n + 1);
        },
        onPanResponderRelease: () => {
          lockRef.current(false);
          const s = live.current;
          live.current = null;
          if (s) setStrokes((all) => [...all, s]);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const data = encodeDrawing(strokes);
  const tooBig = data.length > MAX_DRAWING;
  const shown = live.current ? [...strokes, live.current] : strokes;

  return (
    <View style={{ gap: 10 }}>
      <View
        style={[styles.board, { width: '100%', aspectRatio: 1 }]}
        onLayout={(e) => setSize(e.nativeEvent.layout.width)}
        {...responder.panHandlers}
        accessibilityLabel={tr('Drawing board')}
      >
        <Svg width="100%" height="100%" viewBox={`0 0 ${BOARD} ${BOARD}`} pointerEvents="none">
          <Rect x={0} y={0} width={BOARD} height={BOARD} fill="#FFFFFF" />
          {shown.map((s, i) => (
            <Path key={i} d={pathOf(s.pts)} stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
      </View>
      <View style={styles.tools}>
        {INKS.map((c) => (
          <Pressable
            key={c}
            onPress={() => setColor(c)}
            accessibilityRole="button"
            accessibilityLabel={tr('Colour')}
            style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchOn]}
          />
        ))}
        <Pressable onPress={() => setWidth((w) => (w === 6 ? 12 : w === 12 ? 3 : 6))} accessibilityRole="button" style={styles.tool}>
          <Text style={styles.toolText}>{width === 3 ? tr('Thin') : width === 6 ? tr('Medium') : tr('Thick')}</Text>
        </Pressable>
      </View>
      <View style={styles.tools}>
        <Button label={tr('Undo')} small variant="secondary" onPress={() => setStrokes((s) => s.slice(0, -1))} disabled={!strokes.length} />
        <Button label={tr('Clear')} small variant="secondary" onPress={() => setStrokes([])} disabled={!strokes.length} />
        <View style={{ flex: 1 }} />
        <Button label={tr('Done drawing')} small onPress={() => onDone(data)} disabled={disabled || !strokes.length || tooBig} />
      </View>
      {tooBig ? <Text style={styles.warn}>{tr('That drawing is too detailed to send. Undo a few lines.')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderWidth: 2.5, borderColor: colors.ink, borderRadius: 16, overflow: 'hidden', backgroundColor: '#FFFFFF', alignSelf: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.ink },
  swatchOn: { transform: [{ scale: 1.2 }], borderWidth: 3 },
  tool: { borderWidth: 2, borderColor: colors.ink, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.card },
  toolText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  warn: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.danger },
});
