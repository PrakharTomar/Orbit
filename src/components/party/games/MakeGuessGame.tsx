// Draw & Guess and Emoji Charades: make yours, guess everyone else's, then the big reveal
// (where a maker can accept a guess that was close enough).
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CHARADE_IDEAS, drawChoices } from '../../../party/content';
import { matchMoves } from '../../../party/engine';
import { CHARADES, DRAW, drawGuess, emojiCharades, guessRight, makers } from '../../../party/games/guessing';
import { emojiOnly } from '../../../party/text';
import { PartyMove } from '../../../party/types';
import { tr } from '../../../lib/i18n';
import { colors, fonts, onBright, type } from '../../../theme';
import { Button } from '../../ui';
import { DrawingPad, DrawingView } from '../Drawing';
import { Choice, Entry, Hero, myMatchMoves, Panel, PersonRow, PointsChip, RightWrong, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

type Mode = 'draw' | 'charades';
const cfgOf = (mode: Mode) => (mode === 'draw' ? DRAW : CHARADES);

export function MakeGuessGame({ h, mode }: { h: PartyHandle; mode: Mode }) {
  const r = h.ctx.round;
  const over = r.kind === 'reveal' || r.status === 'done';
  return (
    <View style={{ gap: 12 }}>
      {r.kind === (mode === 'draw' ? 'draw' : 'make') && <MakeStep h={h} mode={mode} />}
      {r.kind === 'guess' && <GuessStep h={h} mode={mode} />}
      {over && <Reveal h={h} mode={mode} />}
    </View>
  );
}

/** What others see of a piece: the drawing, or the emojis (with "Movie"/"Song"). */
function Piece({ move, mode, size = 220 }: { move: PartyMove | undefined; mode: Mode; size?: number }) {
  if (!move) return null;
  if (mode === 'draw') return <DrawingView data={move.value} size={size} />;
  return (
    <View style={styles.emojiBox}>
      <Text style={styles.emojiKind}>{move.num === 1 ? tr('🎵 Song') : tr('🎬 Movie')}</Text>
      <Text style={styles.emojis}>{move.value}</Text>
    </View>
  );
}

function MakeStep({ h, mode }: { h: PartyHandle; mode: Mode }) {
  const r = h.ctx.round;
  const cfg = cfgOf(mode);
  const answer = myMatchMoves(h, cfg.answerKind)[0];
  const shown = myMatchMoves(h, cfg.showKind)[0];
  if (!r.users.includes(h.me)) return <Waiting text={mode === 'draw' ? tr('Everyone is drawing…') : tr('Everyone is making theirs…')} />;
  if (shown) {
    return (
      <View style={{ gap: 10, alignItems: 'center' }}>
        <Piece move={shown} mode={mode} size={180} />
        <Waiting text={tr('Yours is in ({0}). Waiting for the others…', answer?.value ?? '')} />
      </View>
    );
  }
  return mode === 'draw' ? <DrawMake h={h} word={answer?.value ?? null} /> : <CharadeMake h={h} title={answer?.value ?? null} />;
}

function DrawMake({ h, word }: { h: PartyHandle; word: string | null }) {
  const choices = drawChoices(h.ctx.code, h.ctx.round.match, h.me);
  if (!word) {
    return (
      <Panel tint={colors.tintPeach}>
        <Text style={type.heading}>{tr('Pick a word to draw')}</Text>
        <Text style={type.small}>{tr('Only you will see it.')}</Text>
        {choices.map((w) => (
          <Choice key={w} label={w} onPress={() => h.move('word', w)} disabled={h.busy} />
        ))}
      </Panel>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Hero kicker={tr('Draw this (no letters!)')} text={word} />
      <DrawingPad onDone={(data) => h.move('drawing', data)} disabled={h.busy} />
    </View>
  );
}

function CharadeMake({ h, title }: { h: PartyHandle; title: string | null }) {
  const [kind, setKind] = useState<0 | 1>(0);
  const [name, setName] = useState('');
  const [emojis, setEmojis] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const idea = () => {
    const pool = CHARADE_IDEAS.filter((i) => (kind === 1 ? i.kind === 'song' : i.kind === 'movie'));
    setName(pool[Math.floor(Math.random() * pool.length)].title);
  };
  if (title) {
    // The name is saved; just the emojis left (e.g. after the app was closed in between).
    return (
      <Panel tint={colors.tintPeach}>
        <Text style={type.heading}>{tr('Now tell “{0}” in emojis', title)}</Text>
        <Entry placeholder="🦁👑" button={tr('Send')} maxLength={40} check={(t) => (emojiOnly(t) ? null : tr('Emojis only: no letters or numbers.'))} onSubmit={(t) => h.move('emojis', t, null, kind)} />
      </Panel>
    );
  }
  const send = async () => {
    if (!name.trim()) return setProblem(tr('Write the movie or song name first.'));
    if (!emojiOnly(emojis)) return setProblem(tr('Emojis only: no letters or numbers.'));
    setProblem(null);
    if (await h.move('title', name.trim(), null, kind)) await h.move('emojis', emojis.trim(), null, kind);
  };
  return (
    <Panel tint={colors.tintPeach}>
      <Text style={type.heading}>{tr('Pick a movie or song')}</Text>
      <View style={styles.row}>
        {[tr('🎬 Movie'), tr('🎵 Song')].map((label, i) => (
          <Pressable key={label} onPress={() => setKind(i as 0 | 1)} accessibilityRole="button" style={[styles.toggle, kind === i && { backgroundColor: colors.sun }]}>
            <Text style={[styles.toggleText, kind === i && { color: onBright }]}>{label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={idea} accessibilityRole="button" style={styles.toggle}>
          <Text style={styles.toggleText}>{tr('💡 Idea')}</Text>
        </Pressable>
      </View>
      <TextInput value={name} onChangeText={setName} maxLength={80} placeholder={tr('Its name (only you see this)')} placeholderTextColor={colors.inkSoft} style={styles.input} />
      <TextInput value={emojis} onChangeText={setEmojis} maxLength={40} placeholder={tr('Now tell it in emojis 🎬🦁👑')} placeholderTextColor={colors.inkSoft} style={[styles.input, { fontSize: 22 }]} />
      {problem ? <Text style={styles.warn}>{problem}</Text> : null}
      <Button label={tr('Send')} onPress={send} disabled={h.busy || !name.trim() || !emojis.trim()} />
    </Panel>
  );
}

function GuessStep({ h, mode }: { h: PartyHandle; mode: Mode }) {
  const cfg = cfgOf(mode);
  const m = h.ctx.round.match;
  const show = matchMoves(h.ctx, m, cfg.showKind);
  const others = makers(h.ctx, cfg).filter((u) => u !== h.me);
  const myGuesses = matchMoves(h.ctx, m, 'guess').filter((g) => g.user === h.me);
  const left = others.filter((u) => !myGuesses.some((g) => g.target === u));
  if (!h.ctx.round.users.includes(h.me)) return <Waiting text={tr('Everyone is guessing…')} />;
  return (
    <View style={{ gap: 12 }}>
      <Text style={type.heading}>{left.length ? tr('Guess each one ({0} left)', left.length) : tr('All guessed! Waiting for the others…')}</Text>
      {others.map((u) => {
        const mine = myGuesses.find((g) => g.target === u);
        return (
          <Panel key={u}>
            <PersonRow id={u} h={h} note={mine ? tr('Your guess: {0}', mine.value) : undefined} />
            <View style={{ alignItems: 'center' }}>
              <Piece move={show.find((s) => s.user === u)} mode={mode} />
            </View>
            {!mine && <Entry placeholder={mode === 'draw' ? tr('What is it?') : tr('Which movie or song?')} button={tr('Guess')} maxLength={80} onSubmit={(t) => h.move('guess', t, u)} />}
          </Panel>
        );
      })}
    </View>
  );
}

function Reveal({ h, mode }: { h: PartyHandle; mode: Mode }) {
  const cfg = cfgOf(mode);
  const def = mode === 'draw' ? drawGuess : emojiCharades;
  const m = h.ctx.round.match;
  const show = matchMoves(h.ctx, m, cfg.showKind);
  const answers = matchMoves(h.ctx, m, cfg.answerKind);
  const guesses = matchMoves(h.ctx, m, 'guess');
  const scores = useMemo(() => def.scores!(h.ctx, m), [def, h.ctx, m]);
  const canAccept = h.ctx.round.kind === 'reveal' && h.ctx.round.status === 'playing';
  return (
    <View style={{ gap: 12 }}>
      {makers(h.ctx, cfg, m).map((u) => {
        const answer = answers.find((a) => a.user === u)?.value ?? '?';
        return (
          <Panel key={u}>
            <PersonRow id={u} h={h} note={tr('It was: {0}', answer)} right={<PointsChip n={scores[u] ?? 0} />} />
            <View style={{ alignItems: 'center' }}>
              <Piece move={show.find((s) => s.user === u)} mode={mode} size={180} />
            </View>
            {guesses
              .filter((g) => g.target === u)
              .map((g) => {
                const right = guessRight(h.ctx, cfg, g);
                return (
                  <View key={g.id} style={styles.guessRow}>
                    <Text style={[type.body, { flex: 1 }]}>
                      <Text style={type.bodyStrong}>{h.nameOf(g.user)}: </Text>
                      {g.value}
                    </Text>
                    {!right && canAccept && u === h.me ? <Button label={tr('Close enough')} small variant="secondary" onPress={() => h.move('accept', null, g.user)} disabled={h.busy} /> : <RightWrong right={right} />}
                  </View>
                );
              })}
          </Panel>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  emojiBox: { borderWidth: 2.5, borderColor: colors.ink, borderRadius: 18, backgroundColor: colors.tintCream, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', gap: 6, minWidth: 220 },
  emojiKind: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  emojis: { fontSize: 38, lineHeight: 46, textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toggle: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  toggleText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  input: {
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
  warn: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.danger },
  guessRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
