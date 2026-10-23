// The results of a finished group game (chat → See results): how everyone did, and what each person
// made or answered. Tap a name to see their part: their grid, caption, shot, lines, hum, quiz picks…
// The games themselves are untouched; this only reads the round's moves once it's over.
import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { GameEntry, LiveRound, Member, UNKNOWN_MEMBER } from '../state/types';
import { guessMatches, latestCells } from '../state/gameDerive';
import { roundGame } from '../state/roundStore';
import { huntColorOf, isGridGame, TodayGame } from '../lib/daily';
import { colors, fonts, outline, sticker, type } from '../theme';
import { Avatar, Chip } from './ui';
import { GridPicture } from './LiveRound';
import { PlayButton } from './Voice';
import { whoseRounds } from './games/WhosePhoto';
import { tr } from '../lib/i18n';

type Line = { id: string; label: string; detail?: string; good?: boolean };

export function RoundResults({ round }: { round: LiveRound }) {
  const { members, me, gameState, revealed, revealSecret, group } = useStore();
  const game = roundGame(round);
  const entries = round.entries;
  const players = round.players.map((p) => p.id);
  const [picked, setPicked] = useState<string>(players.includes(me.id) ? me.id : (players[0] ?? me.id));
  const byId = (id: string | null | undefined): Member => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const nameOf = (id: string | null | undefined) => (id === me.id ? tr('You') : byId(id).name);
  const of = (gameId: string, who?: string) => entries.filter((e) => e.gameId === gameId && (!who || e.memberId === who));
  const dayOf = (gameId: string, who: string) => of(gameId, who)[0]?.day;
  const secret = (gameId: string, who: string) => {
    const d = dayOf(gameId, who);
    return d ? revealed[`${gameId}|${who}|${d}`] : undefined;
  };

  // Answers stay secret until a game is over; now everyone's can be shown.
  useEffect(() => {
    for (const g of ['two-truths', 'hum-it']) {
      if (game.id !== g) continue;
      for (const who of new Set(of(g).map((e) => e.memberId))) {
        const d = dayOf(g, who);
        if (d && !(`${g}|${who}|${d}` in revealed)) revealSecret(g, who, d);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.id, game.id]);

  // The round-up: who did best (or who did what), one line per player.
  const summary = useMemo<Line[]>(() => {
    const votesFor = (gameId: string) => {
      const t = new Map<string, number>();
      for (const e of of(gameId)) if (e.value) t.set(e.value, (t.get(e.value) ?? 0) + 1);
      return t;
    };
    const ranked = (score: (id: string) => number, unit: (n: number) => string) => {
      const list = players.map((id) => ({ id, n: score(id) })).sort((a, b) => b.n - a.n);
      const best = list[0]?.n ?? 0;
      return list.map(({ id, n }) => ({ id, label: unit(n), good: n > 0 && n === best }));
    };
    if (isGridGame(game.id))
      return ranked(
        (id) => latestCells(entries, game.id, id).size,
        (n) => tr('{0}/9 squares', n)
      );
    if (game.id === 'caption-it' || game.id === 'same-shot') {
      const t = votesFor(`${game.id}:vote`);
      return ranked(
        (id) => t.get(id) ?? 0,
        (n) => (n === 1 ? tr('1 vote') : tr('{0} votes', n))
      );
    }
    if (game.id === 'most-likely') {
      const t = votesFor('most-likely');
      return ranked(
        (id) => t.get(id) ?? 0,
        (n) => (n === 1 ? tr('1 vote') : tr('{0} votes', n))
      );
    }
    if (game.id === 'two-truths')
      // Points for spotting lies, plus one for each friend your lie fooled.
      return ranked(
        (id) => twoTruthsScore(entries, revealed, id),
        (n) => tr('{0} pts', n)
      );
    if (game.id === 'hum-it')
      return ranked(
        (id) => humScore(entries, revealed, id),
        (n) => tr('{0} pts', n)
      );
    if (game.id === 'know-me') {
      const quiz = gameState.quiz;
      return ranked(
        (id) => (quiz ? of('know-me', id).filter((e) => e.value === quiz.featuredId).length : 0),
        (n) => tr('{0} right', n)
      );
    }
    if (game.id === 'whose-photo')
      return ranked(
        (id) => {
          const rs = whoseRounds(gameState.pastPhotos, group?.id ?? 'g', dayOf('whose-photo', id) ?? '', id);
          return of('whose-photo', id).filter((e) => rs[e.cell]?.ownerId === e.value).length;
        },
        (n) => tr('{0} right', n)
      );
    return players.map((id) => ({ id, label: of(game.id, id).length ? tr('Played') : tr('Didn’t play') }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, revealed, game.id, gameState.quiz, gameState.pastPhotos]);

  return (
    <View style={[styles.card, sticker(4)]}>
      <Text style={type.heading}>{tr('🏁 Results')}</Text>
      <Text style={type.small}>{tr('Tap a name to see what they did.')}</Text>
      <View style={{ gap: 6, marginTop: 10 }}>
        {summary.map((l) => (
          <Pressable
            key={l.id}
            onPress={() => setPicked(l.id)}
            style={[styles.row, picked === l.id && styles.rowOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: picked === l.id }}
            accessibilityLabel={`${nameOf(l.id)}, ${l.label}`}
          >
            <Avatar member={byId(l.id)} size={30} />
            <Text style={[type.bodyStrong, { flex: 1 }]} numberOfLines={1}>
              {l.good ? '🏆 ' : ''}
              {nameOf(l.id)}
            </Text>
            <Text style={styles.score}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.detail}>
        <Text style={[type.bodyStrong, { marginBottom: 8 }]}>{picked === me.id ? tr('What you did') : tr('What {0} did', byId(picked).name)}</Text>
        <PlayerDetail game={game} who={picked} round={round} nameOf={nameOf} secret={secret} />
      </View>
    </View>
  );
}

function twoTruthsScore(entries: GameEntry[], revealed: Record<string, string | null>, id: string): number {
  const lie = (author: string) => {
    const d = entries.find((e) => e.gameId === 'two-truths' && e.memberId === author)?.day;
    return d ? revealed[`two-truths|${author}|${d}`] : undefined;
  };
  const spotted = entries.filter(
    (e) =>
      e.memberId === id && e.gameId.startsWith('two-truths:guess:') && e.value != null && e.value === lie(e.gameId.slice('two-truths:guess:'.length))
  ).length;
  const myLie = lie(id);
  const fooled = myLie == null ? 0 : entries.filter((e) => e.gameId === `two-truths:guess:${id}` && e.value != null && e.value !== myLie).length;
  return spotted + fooled;
}

function humScore(entries: GameEntry[], revealed: Record<string, string | null>, id: string): number {
  const song = (author: string) => {
    const d = entries.find((e) => e.gameId === 'hum-it' && e.memberId === author)?.day;
    return d ? revealed[`hum-it|${author}|${d}`] : undefined;
  };
  const guessed = entries.filter((e) => {
    if (e.memberId !== id || !e.gameId.startsWith('hum-it:guess:') || !e.value) return false;
    const s = song(e.gameId.slice('hum-it:guess:'.length));
    return !!s && guessMatches(e.value, s);
  }).length;
  const s = song(id);
  const gotMine = s ? entries.filter((e) => e.gameId === `hum-it:guess:${id}` && e.value && guessMatches(e.value, s)).length : 0;
  return guessed + gotMine;
}

function PlayerDetail({
  game,
  who,
  round,
  nameOf,
  secret,
}: {
  game: TodayGame;
  who: string;
  round: LiveRound;
  nameOf: (id: string | null | undefined) => string;
  secret: (gameId: string, who: string) => string | null | undefined;
}) {
  const { members, gameState, group } = useStore();
  const entries = round.entries;
  const of = (gameId: string, by?: string) => entries.filter((e) => e.gameId === gameId && (!by || e.memberId === by));
  const nothing = <Text style={type.small}>{tr('Didn’t play this one.')}</Text>;

  if (isGridGame(game.id)) {
    const cells = latestCells(entries, game.id, who);
    if (!cells.size) return nothing;
    const colour = huntColorOf(
      game,
      members.map((m) => m.id),
      who
    );
    const title = game.id === 'color-hunt' ? tr('{0} · {1}', nameOf(who), colour.name) : tr('{0} · {1}/9', nameOf(who), cells.size);
    return (
      <GridPicture
        title={title}
        cells={Array.from({ length: 9 }, (_, i) => cells.get(i)?.photo ?? null)}
        accent={game.id === 'color-hunt' ? colour.hex : colors.violet}
      />
    );
  }

  if (game.id === 'caption-it' || game.id === 'same-shot') {
    const mine = of(game.id, who).find((e) => (game.id === 'same-shot' ? e.photo : e.cell === 0 && e.value));
    const votes = of(`${game.id}:vote`).filter((v) => v.value === who);
    const theirVote = of(`${game.id}:vote`, who)[0]?.value;
    return (
      <View style={{ gap: 8 }}>
        {!mine ? (
          nothing
        ) : game.id === 'same-shot' ? (
          <Image source={mine.photo!} style={styles.shot} />
        ) : (
          <Text style={styles.quote}>“{mine.value}”</Text>
        )}
        {mine && (
          <Text style={type.small}>{votes.length ? tr('Votes from {0}', votes.map((v) => nameOf(v.memberId)).join(', ')) : tr('No votes')}</Text>
        )}
        {theirVote && <Text style={type.small}>{tr('Voted for {0}', nameOf(theirVote))}</Text>}
      </View>
    );
  }

  if (game.id === 'most-likely') {
    const v = of('most-likely', who)[0]?.value;
    const got = of('most-likely')
      .filter((e) => e.value === who)
      .map((e) => nameOf(e.memberId));
    return (
      <View style={{ gap: 6 }}>
        <Text style={type.body}>{game.prompt}</Text>
        <Text style={type.small}>{v ? tr('Voted for {0}', nameOf(v)) : tr('Didn’t vote')}</Text>
        <Text style={type.small}>{got.length ? tr('Picked by {0}', got.join(', ')) : tr('Nobody picked them')}</Text>
      </View>
    );
  }

  if (game.id === 'two-truths') {
    const lines = of('two-truths', who)
      .filter((e) => e.value)
      .sort((a, b) => a.cell - b.cell);
    const lie = secret('two-truths', who);
    const guesses = of(`two-truths:guess:${who}`);
    const theirGuesses = entries.filter((e) => e.memberId === who && e.gameId.startsWith('two-truths:guess:'));
    return (
      <View style={{ gap: 8 }}>
        {lines.length < 3
          ? nothing
          : lines.map((l, i) => (
              <View key={i} style={[styles.line, lie != null && String(i) === lie && styles.lie]}>
                <Text style={type.body}>{l.value}</Text>
                {lie != null && String(i) === lie && <Text style={styles.lieTag}>{tr('The lie')}</Text>}
              </View>
            ))}
        {guesses.length > 0 && (
          <Text style={type.small}>
            {guesses
              .map((g) => `${nameOf(g.memberId)} ${lie != null ? (g.value === lie ? tr('spotted it') : tr('was fooled')) : tr('guessed')}`)
              .join(' · ')}
          </Text>
        )}
        {theirGuesses.length > 0 && (
          <Text style={type.small}>
            {tr(
              'Their guesses: {0}',
              theirGuesses
                .map((g) => {
                  const author = g.gameId.slice('two-truths:guess:'.length);
                  const l = secret('two-truths', author);
                  return `${nameOf(author)} ${l != null ? (g.value === l ? '✓' : '✗') : ''}`.trim();
                })
                .join(', ')
            )}
          </Text>
        )}
      </View>
    );
  }

  if (game.id === 'hum-it') {
    const hum = of('hum-it', who).find((e) => e.value);
    const song = secret('hum-it', who);
    const guesses = of(`hum-it:guess:${who}`);
    return (
      <View style={{ gap: 8 }}>
        {!hum ? (
          nothing
        ) : (
          <View style={styles.humRow}>
            <PlayButton playKey={`result-${round.id}-${who}`} url={hum.audioUrl} label={tr('their hum')} />
            <Text style={[type.bodyStrong, { flex: 1 }]}>{song ? tr('Song: {0}', song) : tr('Song hidden')}</Text>
          </View>
        )}
        {guesses.map((g) => (
          <Text key={g.memberId} style={type.small}>
            {nameOf(g.memberId)}: “{g.value}” {song ? (guessMatches(g.value ?? '', song) ? '✓' : '✗') : ''}
          </Text>
        ))}
      </View>
    );
  }

  if (game.id === 'know-me') {
    const quiz = gameState.quiz;
    if (!quiz) return nothing;
    if (who === quiz.featuredId) return <Text style={type.body}>{tr('In the hot seat: the quiz was about them.')}</Text>;
    const picks = new Map(of('know-me', who).map((e) => [e.cell, e.value]));
    if (!picks.size) return nothing;
    return (
      <View style={{ gap: 6 }}>
        {quiz.questions.map((q, i) => {
          const p = picks.get(i);
          if (p === undefined) return null;
          const right = p === quiz.featuredId;
          return (
            <Text key={q.day} style={type.small}>
              {right ? '✓' : '✗'} {q.question} — {tr('picked {0}’s answer', nameOf(p))}
            </Text>
          );
        })}
      </View>
    );
  }

  if (game.id === 'whose-photo') {
    const day = of('whose-photo', who)[0]?.day;
    if (!day) return nothing;
    const rs = whoseRounds(gameState.pastPhotos, group?.id ?? 'g', day, who);
    return (
      <View style={{ gap: 8 }}>
        {of('whose-photo', who)
          .sort((a, b) => a.cell - b.cell)
          .map((g) => {
            const r = rs[g.cell];
            const right = r && r.ownerId === g.value;
            return (
              <View key={g.cell} style={styles.humRow}>
                {r && <Image source={r.photo} style={styles.thumb} />}
                <Text style={[type.small, { flex: 1 }]}>
                  {right ? '✓' : '✗'} {tr('Guessed {0}', nameOf(g.value))}
                  {r && !right ? ` · ${tr('it was {0}’s', nameOf(r.ownerId))}` : ''}
                </Text>
              </View>
            );
          })}
      </View>
    );
  }

  return of(game.id, who).length ? <Chip label={tr('Played')} color={colors.mint} /> : nothing;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tintGold, borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.card,
  },
  rowOn: { borderColor: colors.violet },
  score: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  detail: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ink },
  shot: { width: '100%', aspectRatio: 1, borderRadius: 14, borderWidth: 2, borderColor: colors.ink },
  quote: { fontFamily: fonts.bodyMedium, fontSize: 17, color: colors.ink },
  line: { borderWidth: 2, borderColor: colors.line, borderRadius: 12, padding: 10, gap: 2 },
  lie: { borderColor: colors.danger, backgroundColor: colors.tintRed },
  lieTag: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.danger },
  humRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 56, height: 56, borderRadius: 10, borderWidth: 2, borderColor: colors.ink },
});
