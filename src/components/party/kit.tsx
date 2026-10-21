// Building blocks shared by the party game screens.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { useStore } from '../../state/store';
import { UNKNOWN_MEMBER } from '../../state/types';
import { leaderboard, matchMoves, stepMoves } from '../../party/engine';
import { PartyDef } from '../../party/types';
import { tr } from '../../lib/i18n';
import { colors, fonts, onBright, outline, sticker, type } from '../../theme';
import { Avatar, Button } from '../ui';
import { PartyHandle } from './usePartySession';

/** Lets the drawing pad stop the screen scrolling while a finger is drawing. */
export const ScrollLock = React.createContext<(locked: boolean) => void>(() => {});

/** A rounded box. */
export function Panel({ children, tint, style }: { children: React.ReactNode; tint?: string; style?: ViewStyle }) {
  return <View style={[styles.panel, tint ? { backgroundColor: tint } : null, style]}>{children}</View>;
}

/** Big text for the thing everyone is looking at (a prompt, your word...). */
export function Hero({ kicker, text, tint = colors.tintLilac }: { kicker?: string; text: string; tint?: string }) {
  return (
    <View style={[styles.hero, { backgroundColor: tint }, sticker(3)]}>
      {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
      <Text style={styles.heroText}>{text}</Text>
    </View>
  );
}

export function Waiting({ text }: { text: string }) {
  return (
    <View style={styles.waiting}>
      <Text style={styles.waitingDot}>⏳</Text>
      <Text style={[type.body, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

/** A text box with a button. `check` returns a problem to show, or null when it's fine. */
export function Entry({
  placeholder,
  button,
  onSubmit,
  maxLength = 80,
  check,
  multiline,
  disabled,
  autoFocus,
}: {
  placeholder: string;
  button: string;
  onSubmit: (text: string) => Promise<boolean | void> | void;
  maxLength?: number;
  check?: (text: string) => string | null;
  multiline?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const { busy } = useStore();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    const p = check?.(t) ?? null;
    setProblem(p);
    if (p) return;
    const ok = await onSubmit(t);
    if (ok !== false) setText('');
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.entryRow}>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            if (problem) setProblem(null);
          }}
          placeholder={placeholder}
          placeholderTextColor={colors.inkSoft}
          maxLength={maxLength}
          multiline={multiline}
          autoFocus={autoFocus}
          editable={!disabled}
          onSubmitEditing={multiline ? undefined : submit}
          style={[styles.input, multiline && { minHeight: 70, textAlignVertical: 'top' }]}
          accessibilityLabel={placeholder}
        />
        <Button label={button} small onPress={submit} disabled={disabled || busy || !text.trim()} />
      </View>
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
    </View>
  );
}

/** A big tappable answer. */
export function Choice({
  label,
  sub,
  onPress,
  selected,
  disabled,
  tint = colors.card,
}: {
  label: string;
  sub?: string;
  onPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
  tint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.choice,
        { backgroundColor: selected ? colors.sun : tint, opacity: disabled && !selected ? 0.55 : 1 },
        pressed && { transform: [{ translateY: 1 }] },
      ]}
    >
      <Text style={[styles.choiceText, selected && { color: onBright }]}>{label}</Text>
      {sub ? <Text style={[type.small, selected && { color: onBright }]}>{sub}</Text> : null}
    </Pressable>
  );
}

/** A person: avatar and name in a row, with something on the right. */
export function PersonRow({ id, h, right, note }: { id: string; h: PartyHandle; right?: React.ReactNode; note?: string }) {
  const { members } = useStore();
  const m = members.find((x) => x.id === id) ?? UNKNOWN_MEMBER;
  return (
    <View style={styles.personRow}>
      <Avatar member={m} size={30} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{h.nameOf(id)}</Text>
        {note ? <Text style={type.small}>{note}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function PointsChip({ n }: { n: number }) {
  const bg = n > 0 ? colors.mint : n < 0 ? colors.tintRed : colors.card;
  return (
    <View style={[styles.points, { backgroundColor: bg }]}>
      <Text style={styles.pointsText}>{n > 0 ? `+${n}` : String(n)}</Text>
    </View>
  );
}

export function RightWrong({ right }: { right: boolean }) {
  return <Text style={{ fontSize: 18 }}>{right ? '✅' : '❌'}</Text>;
}

/** The timer, as a shrinking bar. */
export function Countdown({ secondsLeft, total }: { secondsLeft: number | null; total: number | null }) {
  if (secondsLeft === null) return null;
  const share = total ? Math.max(0, Math.min(1, secondsLeft / total)) : 1;
  const low = secondsLeft <= 10;
  return (
    <View style={styles.countRow} accessibilityLabel={tr('{0} seconds left', secondsLeft)}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: low ? colors.pink : colors.mint }]} />
      </View>
      <Text style={[styles.countText, low && { color: colors.danger }]}>
        {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
      </Text>
    </View>
  );
}

/** Everyone in the session: a tick once they've moved this step, a ring when it's their turn. */
export function PlayerStrip({ h }: { h: PartyHandle }) {
  const { members } = useStore();
  const r = h.ctx.round;
  const moved = new Set(stepMoves(h.ctx).map((m) => m.user));
  return (
    <View style={styles.strip}>
      {h.ctx.players.map((id) => {
        const m = members.find((x) => x.id === id) ?? UNKNOWN_MEMBER;
        const waitingFor = r.users.includes(id);
        const turn = r.turn === id;
        const sitting = r.status === 'playing' && r.kind !== 'reveal' && r.kind !== 'setup' && !waitingFor && !turn;
        return (
          <View key={id} style={[styles.stripItem, sitting && { opacity: 0.4 }]}>
            <View style={[styles.ring, turn && { borderColor: colors.violet }]}>
              <Avatar member={m} size={32} />
            </View>
            <Text style={styles.stripName} numberOfLines={1}>
              {h.nameOf(id)}
            </Text>
            {waitingFor && moved.has(id) ? <Text style={styles.tick}>✓</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/** Points so far. */
export function Leaderboard({ h, title, highlight }: { h: PartyHandle; title?: string; highlight?: number }) {
  const { members } = useStore();
  const board = leaderboard(h.def, h.ctx);
  const medals = ['🥇', '🥈', '🥉'];
  const last = highlight && h.def.scores ? h.def.scores(h.ctx, highlight) : null;
  return (
    <Panel>
      <Text style={type.heading}>{title ?? tr('Leaderboard')}</Text>
      {board.map((r, i) => (
        <View key={r.user} style={styles.boardRow}>
          <Text style={styles.medal}>{medals[i] ?? `${i + 1}.`}</Text>
          <Avatar member={members.find((x) => x.id === r.user) ?? UNKNOWN_MEMBER} size={26} />
          <Text style={[type.bodyStrong, { flex: 1 }]}>{h.nameOf(r.user)}</Text>
          {last && r.user in last ? <PointsChip n={last[r.user]} /> : null}
          <Text style={styles.boardPoints}>{r.points}</Text>
        </View>
      ))}
    </Panel>
  );
}

/** How to play (and how points work). */
export function HowTo({ def, open: startOpen = true }: { def: PartyDef; open?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <Panel tint={colors.tintCream}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" style={styles.howHead}>
        <Text style={[type.heading, { flex: 1 }]}>{tr('How to play')}</Text>
        <Text style={type.bodyStrong}>{open ? '–' : '+'}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 6, marginTop: 6 }}>
          {def.howTo.map((line, i) => (
            <View key={i} style={styles.howRow}>
              <Text style={styles.howNum}>{i + 1}</Text>
              <Text style={[type.body, { flex: 1 }]}>{tr(line)}</Text>
            </View>
          ))}
          {def.scoring.length > 0 && (
            <>
              <Text style={[type.bodyStrong, { marginTop: 6 }]}>{tr('Points')}</Text>
              {def.scoring.map((line, i) => (
                <Text key={i} style={type.body}>
                  • {tr(line)}
                </Text>
              ))}
            </>
          )}
        </View>
      )}
    </Panel>
  );
}

/** My move of a kind in the current step (or match), if any. */
export const myStepMove = (h: PartyHandle, kind: string) => stepMoves(h.ctx, kind).find((m) => m.user === h.me) ?? null;
export const myMatchMoves = (h: PartyHandle, kind: string) => matchMoves(h.ctx, h.ctx.round.match, kind).filter((m) => m.user === h.me);

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, padding: 14, gap: 8 },
  hero: { borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 16, gap: 4, alignItems: 'center' },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.6 },
  heroText: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink, textAlign: 'center' },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.tintSky },
  waitingDot: { fontSize: 18 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
  },
  problem: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.danger },
  choice: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  choiceText: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  points: { borderRadius: 10, borderWidth: 1.5, borderColor: colors.ink, paddingHorizontal: 7, paddingVertical: 1 },
  pointsText: { fontFamily: fonts.bodyBold, fontSize: 13, color: onBright },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flex: 1, height: 10, borderRadius: 5, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden', backgroundColor: colors.card },
  fill: { height: '100%' },
  countText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink, width: 42, textAlign: 'right' },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stripItem: { alignItems: 'center', width: 54 },
  ring: { borderWidth: 3, borderColor: 'transparent', borderRadius: 24, padding: 1 },
  stripName: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.ink, maxWidth: 54 },
  tick: { position: 'absolute', top: -2, right: 4, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.success },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  medal: { width: 26, fontSize: 16, textAlign: 'center' },
  boardPoints: { fontFamily: fonts.display, fontSize: 18, color: colors.ink, minWidth: 28, textAlign: 'right' },
  howHead: { flexDirection: 'row', alignItems: 'center' },
  howRow: { flexDirection: 'row', gap: 8 },
  howNum: { fontFamily: fonts.display, fontSize: 15, color: colors.violet, width: 16 },
});
