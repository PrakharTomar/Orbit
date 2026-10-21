// Spy Among Us screens: picking words, the clue rounds, voting, and the reveal.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { matchMoves, stepMoves } from '../../../party/engine';
import { spy as spyDef, spyRoundOf } from '../../../party/games/spy';
import { givesAway } from '../../../party/text';
import { tr } from '../../../lib/i18n';
import { colors, fonts, onBright, type } from '../../../theme';
import { Button } from '../../ui';
import { Entry, Hero, Panel, PersonRow, PointsChip, RightWrong, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

export function SpyGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  if (r.kind === 'setup' && r.status === 'playing') return <SpySetup h={h} />;
  const words = h.ctx.words.filter((w) => w.match === m);
  const mine = words.find((w) => w.user === h.me);
  const moderator = words.find((w) => w.role === 'moderator')?.user ?? null;
  const iModerate = moderator === h.me;
  const over = r.kind === 'reveal' || r.status === 'done';
  const players = h.ctx.players.filter((p) => p !== moderator);
  const myVote = matchMoves(h.ctx, m, 'vote').find((v) => v.user === h.me);
  const roundNo = Number(r.data?.round) || 1;

  return (
    <View style={{ gap: 12 }}>
      {iModerate ? (
        <Hero kicker={tr('You’re the moderator')} text={tr('{0} vs {1}', words.find((w) => w.role === 'crowd')?.word ?? '?', words.find((w) => w.role === 'spy')?.word ?? '?')} />
      ) : mine?.word ? (
        <Hero kicker={tr('Your secret word')} text={mine.word} />
      ) : (
        <Waiting text={tr('You joined during this game. You’ll get a word in the next one.')} />
      )}
      {moderator && !iModerate ? <Text style={type.small}>{tr('{0} is moderating this game.', h.nameOf(moderator))}</Text> : null}

      <ClueTable h={h} players={players} />

      {!over && <SpyTurn h={h} players={players} roundNo={roundNo} iModerate={iModerate} myVote={myVote ?? null} myWord={mine?.word ?? null} />}
      {over && <SpyReveal h={h} />}
    </View>
  );
}

/** Before each game: the host deals Orbit's words, or someone moderates. */
function SpySetup({ h }: { h: PartyHandle }) {
  const [moderating, setModerating] = useState(false);
  const [crowd, setCrowd] = useState('');
  const [odd, setOdd] = useState('');
  const [spies, setSpies] = useState<string[]>([]);
  const others = h.ctx.players.filter((p) => p !== h.me);
  const enoughCrowd = others.length - spies.length >= 2;
  const canDeal = crowd.trim() && odd.trim() && crowd.trim().toLowerCase() !== odd.trim().toLowerCase() && spies.length > 0 && enoughCrowd;

  if (moderating) {
    return (
      <Panel>
        <Text style={type.heading}>{tr('You’re the moderator')}</Text>
        <Text style={type.small}>{tr('Type two words that are different but very similar. You sit this game out.')}</Text>
        <TextInput value={crowd} onChangeText={setCrowd} maxLength={40} placeholder={tr('Main word (most people get this)')} placeholderTextColor={colors.inkSoft} style={styles.input} />
        <TextInput value={odd} onChangeText={setOdd} maxLength={40} placeholder={tr('Odd word (the spy gets this)')} placeholderTextColor={colors.inkSoft} style={styles.input} />
        <Text style={type.bodyStrong}>{tr('Who gets the odd word?')}</Text>
        <View style={styles.chips}>
          {others.map((p) => {
            const on = spies.includes(p);
            return (
              <Pressable
                key={p}
                onPress={() => setSpies((s) => (on ? s.filter((x) => x !== p) : [...s, p]))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.chip, on && { backgroundColor: colors.sun }]}
              >
                <Text style={[styles.chipText, on && { color: onBright }]}>{h.nameOf(p)}</Text>
              </Pressable>
            );
          })}
        </View>
        {!enoughCrowd ? <Text style={styles.warn}>{tr('At least two players need the main word.')}</Text> : null}
        <View style={styles.row}>
          <Button label={tr('Back')} small variant="secondary" onPress={() => setModerating(false)} />
          <Button label={tr('Deal the words')} small disabled={!canDeal || h.busy} onPress={() => h.spySetup(crowd.trim(), odd.trim(), spies)} />
        </View>
      </Panel>
    );
  }
  return (
    <Panel>
      <Text style={type.heading}>{tr('Game {0}: pick the words', h.ctx.round.match)}</Text>
      <Text style={type.body}>{tr('Orbit can deal a random pair (one random spy), or someone can be the moderator and choose the words.')}</Text>
      {h.isHost ? (
        <Button label={tr('Deal Orbit’s words')} onPress={() => h.spySetup(null, null, null)} disabled={h.busy} />
      ) : (
        <Waiting text={tr('Waiting for {0} to deal, or be the moderator yourself.', h.nameOf(h.round.startedBy))} />
      )}
      {others.length >= 3 ? (
        <Button label={tr('I’ll be the moderator')} variant="secondary" onPress={() => setModerating(true)} />
      ) : (
        <Text style={type.small}>{tr('A moderator needs at least 4 players (they sit out).')}</Text>
      )}
    </Panel>
  );
}

/** Everyone's clues so far, by round. */
function ClueTable({ h, players }: { h: PartyHandle; players: string[] }) {
  const m = h.ctx.round.match;
  const clues = matchMoves(h.ctx, m, 'clue').filter((c) => !c.hidden);
  const votes = matchMoves(h.ctx, m, 'vote');
  if (!clues.length && !votes.length) return null;
  return (
    <Panel>
      <Text style={type.heading}>{tr('Clues')}</Text>
      {players.map((p) => {
        const mine = clues.filter((c) => c.user === p).sort((a, b) => a.step - b.step);
        const voted = votes.find((v) => v.user === p);
        return (
          <View key={p} style={styles.clueRow}>
            <Text style={styles.clueName} numberOfLines={1}>
              {h.nameOf(p)}
            </Text>
            <View style={styles.clueList}>
              {mine.map((c) => (
                <View key={c.id} style={styles.cluePill}>
                  <Text style={styles.clueRound}>{spyRoundOf(h.ctx, c.step)}</Text>
                  <Text style={styles.clueText}>{c.value}</Text>
                </View>
              ))}
              {voted ? <Text style={styles.voted}>{tr('🗳️ voted')}</Text> : null}
            </View>
          </View>
        );
      })}
    </Panel>
  );
}

function SpyTurn({
  h,
  players,
  roundNo,
  iModerate,
  myVote,
  myWord,
}: {
  h: PartyHandle;
  players: string[];
  roundNo: number;
  iModerate: boolean;
  myVote: { target: string | null; num: number | null } | null;
  myWord: string | null;
}) {
  const r = h.ctx.round;
  const [suspect, setSuspect] = useState<string | null>(null);
  const waiting = r.users.includes(h.me);
  const done = stepMoves(h.ctx).some((x) => x.user === h.me);
  const title = r.kind === 'vote' ? tr('Final vote') : tr('Clue round {0} of 3', roundNo);

  if (iModerate) return <Waiting text={tr('{0}. You’re moderating: watch the clues roll in.', title)} />;
  if (myVote) {
    return <Waiting text={tr('You voted for {0}. Your vote is locked; you sit out the rest of the clue rounds.', h.nameOf(myVote.target))} />;
  }
  if (!waiting) return <Waiting text={tr('{0}. Waiting for the players…', title)} />;
  if (done) return <Waiting text={tr('Clue in! Waiting for the others…')} />;

  const canVote = r.kind === 'clue2' || r.kind === 'clue3' || r.kind === 'vote';
  const points = r.kind === 'clue2' ? 3 : r.kind === 'clue3' ? 2 : 1;
  const suspects = players.filter((p) => p !== h.me);
  return (
    <Panel tint={colors.tintPeach}>
      <Text style={type.heading}>{title}</Text>
      {r.kind !== 'vote' && (
        <>
          <Text style={type.small}>{tr('Describe your word without giving it away. If you might be the spy, blend in!')}</Text>
          <Entry
            placeholder={tr('Your clue')}
            button={tr('Send clue')}
            maxLength={40}
            check={(t) => (givesAway(t, myWord) ? tr('Your clue can’t contain your word.') : null)}
            onSubmit={(t) => h.move('clue', t)}
          />
        </>
      )}
      {canVote && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={type.bodyStrong}>
            {r.kind === 'vote' ? tr('Who is the spy? Everyone must vote now.') : tr('…or lock your vote now for {0} points if you’re right.', points)}
          </Text>
          <View style={styles.chips}>
            {suspects.map((p) => (
              <Pressable
                key={p}
                onPress={() => setSuspect(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: suspect === p }}
                style={[styles.chip, suspect === p && { backgroundColor: colors.sun }]}
              >
                <Text style={[styles.chipText, suspect === p && { color: onBright }]}>{h.nameOf(p)}</Text>
              </Pressable>
            ))}
          </View>
          <Button label={suspect ? tr('Lock vote: {0}', h.nameOf(suspect)) : tr('Pick someone')} small disabled={!suspect || h.busy} onPress={() => suspect && h.move('vote', null, suspect)} />
        </View>
      )}
    </Panel>
  );
}

function SpyReveal({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const words = h.ctx.words.filter((w) => w.match === m);
  const spies = words.filter((w) => w.role === 'spy');
  const crowd = words.find((w) => w.role === 'crowd');
  const votes = matchMoves(h.ctx, m, 'vote');
  const scores = spyDef.scores!(h.ctx, m);
  if (!spies.length) return <Waiting text={tr('Revealing…')} />;
  return (
    <View style={{ gap: 12 }}>
      <Hero
        kicker={tr('The spy was')}
        text={spies.map((s) => `${h.nameOf(s.user)} · ${s.word}`).join('\n')}
        tint={colors.tintPink}
      />
      <Text style={[type.body, { textAlign: 'center' }]}>{tr('Everyone else had: {0}', crowd?.word ?? '?')}</Text>
      <Panel>
        <Text style={type.heading}>{tr('Votes')}</Text>
        {words
          .filter((w) => w.role !== 'moderator')
          .map((w) => {
            const v = votes.find((x) => x.user === w.user);
            const right = !!v?.target && spies.some((s) => s.user === v.target);
            return (
              <PersonRow
                key={w.user}
                id={w.user}
                h={h}
                note={
                  w.role === 'spy'
                    ? tr('The spy 🕵️')
                    : v
                      ? tr('Voted {0} after round {1}', h.nameOf(v.target), v.num ?? 3)
                      : tr('Didn’t vote')
                }
                right={
                  <View style={styles.row}>
                    {v && w.role !== 'spy' ? <RightWrong right={right} /> : null}
                    <PointsChip n={scores[w.user] ?? 0} />
                  </View>
                }
              />
            );
          })}
      </Panel>
    </View>
  );
}

const styles = StyleSheet.create({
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.card },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  warn: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.danger },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'flex-end' },
  clueRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  clueName: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink, width: 70, paddingTop: 4 },
  clueList: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cluePill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.tintLilac },
  clueRound: { fontFamily: fonts.display, fontSize: 12, color: colors.violet },
  clueText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink },
  voted: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft, paddingTop: 4 },
});
