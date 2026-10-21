// Bluff screens: write a fake, pick the truth, see who fooled whom.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../../../state/store';
import { UNKNOWN_MEMBER } from '../../../state/types';
import { bluffFact } from '../../../party/content';
import { matchMoves } from '../../../party/engine';
import { bluff, bluffOptions } from '../../../party/games/guessing';
import { sameTitle } from '../../../party/text';
import { tr } from '../../../lib/i18n';
import { colors, fonts, type } from '../../../theme';
import { Avatar } from '../../ui';
import { Choice, Entry, Hero, myStepMove, Panel, PointsChip, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

export function BluffGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const fact = bluffFact(h.ctx.code, m);
  const over = r.kind === 'reveal' || r.status === 'done';
  const inStep = r.users.includes(h.me);

  return (
    <View style={{ gap: 12 }}>
      <Hero kicker={tr('Fill in the blank (this one is true!)')} text={fact.q} />
      {r.kind === 'write' &&
        (!inStep ? (
          <Waiting text={tr('Everyone is writing a fake answer…')} />
        ) : myStepMove(h, 'fake') ? (
          <Waiting text={tr('Your fake: “{0}”. Waiting for the others…', myStepMove(h, 'fake')?.value)} />
        ) : (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{tr('Write a fake answer that sounds true')}</Text>
            <Text style={type.small}>{tr('Every friend who falls for it gives you a point.')}</Text>
            <Entry
              placeholder={tr('Your fake answer')}
              button={tr('Send')}
              maxLength={40}
              check={(t) => (sameTitle(t, fact.a) ? tr('That’s actually the real answer! Write a fake one.') : null)}
              onSubmit={(t) => h.move('fake', t)}
            />
          </Panel>
        ))}
      {r.kind === 'pick' && <BluffPick h={h} />}
      {over && <BluffReveal h={h} />}
    </View>
  );
}

function BluffPick({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const options = bluffOptions(h.ctx, m).filter((o) => !o.authors.includes(h.me));
  const mine = myStepMove(h, 'pick');
  if (!h.ctx.round.users.includes(h.me)) return <Waiting text={tr('Everyone is hunting for the truth…')} />;
  return (
    <Panel>
      <Text style={type.heading}>{mine ? tr('Locked in. Waiting for the others…') : tr('Which one is true?')}</Text>
      {options.map((o) => (
        <Choice
          key={o.key}
          label={o.text}
          selected={mine?.value === o.key}
          disabled={!!mine || h.busy}
          onPress={() => h.move('pick', o.key)}
        />
      ))}
    </Panel>
  );
}

function BluffReveal({ h }: { h: PartyHandle }) {
  const { members } = useStore();
  const m = h.ctx.round.match;
  const options = bluffOptions(h.ctx, m);
  const picks = matchMoves(h.ctx, m, 'pick');
  const scores = bluff.scores!(h.ctx, m);
  const face = (id: string) => <Avatar key={id} member={members.find((x) => x.id === id) ?? UNKNOWN_MEMBER} size={24} />;
  return (
    <Panel>
      <Text style={type.heading}>{tr('The answers')}</Text>
      {[...options]
        .sort((a, b) => (a.key === 'truth' ? -1 : b.key === 'truth' ? 1 : 0))
        .map((o) => {
          const by = picks.filter((p) => p.value === o.key).map((p) => p.user);
          return (
            <View key={o.key} style={[styles.answer, o.key === 'truth' && { backgroundColor: colors.tintMint }]}>
              <Text style={styles.answerText}>
                {o.key === 'truth' ? '✅ ' : ''}
                {o.text}
              </Text>
              <Text style={type.small}>
                {o.key === 'truth' ? tr('The truth') : tr('Fake by {0}', o.authors.map((a) => h.nameOf(a)).join(' & '))}
              </Text>
              {by.length > 0 && (
                <View style={styles.faces}>
                  <Text style={type.small}>{o.key === 'truth' ? tr('Found by') : tr('Fooled')}</Text>
                  {by.map(face)}
                </View>
              )}
            </View>
          );
        })}
      <Text style={[type.bodyStrong, { marginTop: 4 }]}>{tr('Points this round')}</Text>
      <View style={styles.faces}>
        {h.ctx.players.map((p) => (
          <View key={p} style={styles.scoreItem}>
            {face(p)}
            <PointsChip n={scores[p] ?? 0} />
          </View>
        ))}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  answer: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, padding: 10, gap: 3, backgroundColor: colors.paper },
  answerText: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  faces: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  scoreItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
