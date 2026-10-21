// Word Chain and Fastest Finger: one person knows a word and gives clues; others lock guesses.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../../../state/store';
import { UNKNOWN_MEMBER } from '../../../state/types';
import { matchMoves } from '../../../party/engine';
import { chainFor, chainGiver, chainWord, fastestFinger, ffGiver, ffPoints, wordChain } from '../../../party/games/guessing';
import { givesAway, sameTitle, sameWord } from '../../../party/text';
import { tr } from '../../../lib/i18n';
import { colors, fonts, type } from '../../../theme';
import { Avatar, Button } from '../../ui';
import { Entry, Hero, myMatchMoves, Panel, PersonRow, PointsChip, RightWrong, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

// ---------------------------------------------------------------------------
// Word Chain
// ---------------------------------------------------------------------------

export function WordChainGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const over = r.kind === 'reveal' || r.status === 'done';
  const chain = chainFor(h.ctx, m);
  const d = r.data as { writer?: string; giver?: string; receiver?: string; clues?: number; final?: boolean; fresh?: boolean };
  const myWord = chainWord(h.ctx, m, h.me);
  const cluesForMe = matchMoves(h.ctx, m, 'clue').filter((c) => c.target === h.me && !c.hidden);
  const cluesIGave = d.receiver ? matchMoves(h.ctx, m, 'clue').filter((c) => c.user === h.me && c.target === d.receiver) : [];
  const active = over ? null : r.kind === 'start' ? d.writer : r.kind === 'clue' ? d.giver : d.receiver;

  return (
    <View style={{ gap: 12 }}>
      <ChainLine h={h} chain={chain} active={active ?? null} />
      {!over && r.kind === 'start' && (
        d.writer === h.me ? (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{d.fresh ? tr('The chain broke, so start it again: pick a secret word') : tr('You start! Pick a secret word')}</Text>
            <Text style={type.small}>{tr('Something you can give clues about. Nobody sees it until the end.')}</Text>
            <Entry placeholder={tr('Your word')} button={tr('Lock it')} maxLength={30} onSubmit={(t) => h.move('word', t)} />
          </Panel>
        ) : (
          <Waiting text={tr('{0} is picking a word…', h.nameOf(d.writer))} />
        )
      )}
      {!over && r.kind === 'clue' && (
        d.giver === h.me ? (
          <Panel tint={colors.tintPeach}>
            <Hero kicker={tr('Your word')} text={myWord ?? '?'} />
            <Text style={type.heading}>{tr('Clue {0} of 3 for {1}', (d.clues ?? 0) + 1, h.nameOf(d.receiver))}</Text>
            {cluesIGave.map((c) => (
              <Text key={c.id} style={type.body}>
                • {c.value}
              </Text>
            ))}
            <Entry
              placeholder={tr('A clue (not the word itself)')}
              button={tr('Send clue')}
              maxLength={60}
              check={(t) => (givesAway(t, myWord) ? tr('Your clue can’t contain the word.') : null)}
              onSubmit={(t) => h.move('clue', t, d.receiver)}
            />
          </Panel>
        ) : (
          <Waiting text={tr('{0} is giving {1} clue {2} of 3…', h.nameOf(d.giver), h.nameOf(d.receiver), (d.clues ?? 0) + 1)} />
        )
      )}
      {!over && r.kind === 'guess' && (
        d.receiver === h.me ? (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{tr('Clues from {0}', h.nameOf(d.giver))}</Text>
            {cluesForMe.map((c) => (
              <View key={c.id} style={styles.clue}>
                <Text style={styles.clueNum}>{c.num}</Text>
                <Text style={styles.clueText}>{c.value}</Text>
              </View>
            ))}
            <Text style={type.small}>
              {d.final
                ? tr('That was the last clue: lock your word now.')
                : tr('Lock now for {0} points, or ask for another clue.', Math.max(1, 4 - (d.clues ?? 1)))}
            </Text>
            <Entry placeholder={tr('Your guess (it becomes your word)')} button={tr('Lock')} maxLength={30} onSubmit={(t) => h.move('lock', t)} />
            {!d.final && (d.clues ?? 0) < 3 && <Button label={tr('Another clue, please')} variant="secondary" small onPress={() => h.move('more')} disabled={h.busy} />}
          </Panel>
        ) : (
          <Waiting text={tr('{0} is thinking about the clue…', h.nameOf(d.receiver))} />
        )
      )}
      {!over && myWord && active !== h.me && <Text style={type.small}>{tr('Your word: {0}', myWord)}</Text>}
      {over && <ChainReveal h={h} chain={chain} />}
    </View>
  );
}

function ChainLine({ h, chain, active }: { h: PartyHandle; chain: string[]; active: string | null }) {
  const { members } = useStore();
  return (
    <View style={styles.line}>
      {chain.map((u, i) => (
        <React.Fragment key={u}>
          {i > 0 && <Text style={styles.arrow}>→</Text>}
          <View style={[styles.node, active === u && { borderColor: colors.violet, backgroundColor: colors.tintLilac }]}>
            <Avatar member={members.find((x) => x.id === u) ?? UNKNOWN_MEMBER} size={26} />
            <Text style={styles.nodeName} numberOfLines={1}>
              {h.nameOf(u)}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

function ChainReveal({ h, chain }: { h: PartyHandle; chain: string[] }) {
  const m = h.ctx.round.match;
  const scores = wordChain.scores!(h.ctx, m);
  return (
    <Panel>
      <Text style={type.heading}>{tr('The whole chain')}</Text>
      {chain.map((u) => {
        const started = matchMoves(h.ctx, m, 'word').find((x) => x.user === u);
        const lock = matchMoves(h.ctx, m, 'lock').find((x) => x.user === u);
        const giver = chainGiver(h.ctx, m, u);
        const clues = matchMoves(h.ctx, m, 'clue').filter((c) => c.target === u && c.user === giver);
        const right = !!lock && !!giver && (sameWord(lock.value, chainWord(h.ctx, m, giver)) || sameTitle(lock.value, chainWord(h.ctx, m, giver)));
        return (
          <View key={u} style={styles.revealItem}>
            {clues.length > 0 && <Text style={type.small}>{tr('Clues from {0}: {1}', h.nameOf(giver), clues.map((c) => `“${c.value}”`).join(', '))}</Text>}
            <PersonRow
              id={u}
              h={h}
              note={started ? tr('Started with: {0}', started.value) : lock ? tr('Locked: {0}', lock.value) : tr('Skipped')}
              right={
                <View style={styles.right}>
                  {lock ? <RightWrong right={right} /> : null}
                  <PointsChip n={scores[u] ?? 0} />
                </View>
              }
            />
          </View>
        );
      })}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Fastest Finger
// ---------------------------------------------------------------------------

export function FastestFingerGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const giver = ffGiver(h.ctx, m);
  const over = r.kind === 'reveal' || r.status === 'done';
  const hints = matchMoves(h.ctx, m, 'hint').sort((a, b) => (a.num ?? 0) - (b.num ?? 0));
  const myWord = myMatchMoves(h, 'word')[0]?.value ?? null;
  const myGuess = myMatchMoves(h, 'guess')[0];
  const locked = matchMoves(h.ctx, m, 'guess').length;
  const guessers = h.ctx.players.filter((p) => p !== giver);

  return (
    <View style={{ gap: 12 }}>
      <Text style={type.small}>{tr('Round {0}: {1} gives the hints', m, h.nameOf(giver))}</Text>
      {!over && r.kind === 'word' && (
        giver === h.me ? (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{tr('Pick a secret word')}</Text>
            <Entry placeholder={tr('Your word')} button={tr('Lock it')} maxLength={30} onSubmit={(t) => h.move('word', t)} />
          </Panel>
        ) : (
          <Waiting text={tr('{0} is picking a word…', h.nameOf(giver))} />
        )
      )}
      {(r.kind === 'hints' || over) && (
        <Panel>
          <Text style={type.heading}>{hints.length ? tr('Hints') : tr('Waiting for the first hint…')}</Text>
          {hints.map((x) => (
            <View key={x.id} style={styles.clue}>
              <Text style={styles.clueNum}>{x.num}</Text>
              <Text style={styles.clueText}>{x.value}</Text>
            </View>
          ))}
          {!over && <Text style={type.small}>{tr('{0} of {1} locked in', locked, guessers.length)}</Text>}
        </Panel>
      )}
      {!over && r.kind === 'hints' && giver === h.me && (
        <Panel tint={colors.tintPeach}>
          <Hero kicker={tr('Your word')} text={myWord ?? '?'} />
          <Entry
            placeholder={tr('Next hint')}
            button={tr('Give hint')}
            maxLength={60}
            check={(t) => (givesAway(t, myWord) ? tr('A hint can’t contain the word.') : null)}
            onSubmit={(t) => h.move('hint', t)}
            disabled={hints.length >= 10}
          />
          <Button label={tr('Reveal now')} small variant="secondary" onPress={h.skip} disabled={h.busy} />
        </Panel>
      )}
      {!over && r.kind === 'hints' && giver !== h.me && (
        myGuess ? (
          <Waiting text={tr('Locked: “{0}” after hint {1}. Waiting for the others…', myGuess.value, myGuess.num)} />
        ) : hints.length ? (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{tr('Lock your guess now for {0} points', ffPoints(hints.length))}</Text>
            <Text style={type.small}>{tr('Or wait for another hint (fewer points). A wrong guess costs 1 point. One guess only!')}</Text>
            <Entry placeholder={tr('Your guess')} button={tr('Lock')} maxLength={30} onSubmit={(t) => h.move('guess', t)} />
          </Panel>
        ) : null
      )}
      {over && <FastestReveal h={h} />}
    </View>
  );
}

function FastestReveal({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const word = matchMoves(h.ctx, m, 'word')[0]?.value;
  const scores = fastestFinger.scores!(h.ctx, m);
  const guesses = matchMoves(h.ctx, m, 'guess').sort((a, b) => (a.num ?? 0) - (b.num ?? 0));
  return (
    <View style={{ gap: 12 }}>
      <Hero kicker={tr('The word was')} text={word ?? tr('(no word)')} tint={colors.tintMint} />
      <Panel>
        {guesses.length === 0 && <Text style={type.body}>{tr('Nobody guessed.')}</Text>}
        {guesses.map((g) => (
          <PersonRow
            key={g.id}
            id={g.user}
            h={h}
            note={tr('“{0}” after hint {1}', g.value, g.num)}
            right={<PointsChip n={scores[g.user] ?? 0} />}
          />
        ))}
      </Panel>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  arrow: { fontFamily: fonts.display, fontSize: 16, color: colors.inkSoft },
  node: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 2, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 6, paddingVertical: 3 },
  nodeName: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink, maxWidth: 70 },
  clue: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, backgroundColor: colors.tintLilac, paddingHorizontal: 10, paddingVertical: 6 },
  clueNum: { fontFamily: fonts.display, fontSize: 16, color: colors.violet, width: 18 },
  clueText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink, flex: 1 },
  revealItem: { gap: 4, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.line },
  right: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
