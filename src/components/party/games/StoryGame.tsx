// One Sentence Story: write your sentence seeing only the one before it; then the whole story is
// revealed, one sentence at a time.
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { matchMoves } from '../../../party/engine';
import { storySentences, storyTurns, storyWriter } from '../../../party/games/group';
import { oneSentence } from '../../../party/text';
import { tr } from '../../../lib/i18n';
import { colors, fonts, onBright, type } from '../../../theme';
import { Entry, Panel, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

export function StoryGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const over = r.kind === 'reveal' || r.status === 'done';
  const turn = Number(r.data?.turn) || 1;
  const turns = storyTurns(h.ctx);
  const theme = String(r.settings?.theme ?? '').trim();
  const writer = r.users[0] ?? storyWriter(h.ctx, m, turn);
  const mine = matchMoves(h.ctx, m, 'sentence').filter((s) => s.user === h.me);

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.meta}>
        <Text style={styles.metaText}>{tr('Story {0}', m)}</Text>
        {theme ? <Text style={styles.theme}>{tr('Theme: {0}', theme)}</Text> : null}
        {!over && <Text style={styles.metaText}>{tr('Sentence {0} of {1}', turn, turns)}</Text>}
      </View>
      {!over &&
        (writer === h.me && r.users.includes(h.me) && !mine.some((s) => s.step === r.step) ? (
          <Panel tint={colors.tintPeach}>
            <Text style={type.heading}>{tr('Your turn!')}</Text>
            {h.ctx.prompt ? (
              <View style={styles.prev}>
                <Text style={styles.prevLabel}>{tr('The sentence before yours')}</Text>
                <Text style={styles.prevText}>{h.ctx.prompt}</Text>
              </View>
            ) : (
              <Text style={type.body}>{turn === 1 ? tr('You’re starting the story. Set the scene!') : tr('Nobody has written yet. Start it off!')}</Text>
            )}
            <Text style={type.small}>{tr('Add exactly one sentence. You won’t see the rest of the story until the end.')}</Text>
            <Entry
              placeholder={tr('Your sentence')}
              button={tr('Add it')}
              maxLength={200}
              multiline
              check={(t) => (oneSentence(t) ? null : tr('Just one sentence, please.'))}
              onSubmit={(t) => h.move('sentence', t)}
            />
          </Panel>
        ) : (
          <Waiting text={tr('{0} is writing sentence {1}…', h.nameOf(writer), turn)} />
        ))}
      {!over && mine.length > 0 && (
        <Panel>
          <Text style={type.small}>{tr('Your sentences so far')}</Text>
          {mine.map((s) => (
            <Text key={s.id} style={type.body}>
              “{s.value}”
            </Text>
          ))}
        </Panel>
      )}
      {over && <StoryReveal h={h} />}
    </View>
  );
}

/** The finished story, one sentence after another. */
function StoryReveal({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const lines = storySentences(h.ctx, m);
  const anims = useRef<Animated.Value[]>([]);
  while (anims.current.length < lines.length) anims.current.push(new Animated.Value(0));
  useEffect(() => {
    Animated.stagger(
      1100,
      anims.current.slice(0, lines.length).map((v) => Animated.timing(v, { toValue: 1, duration: 600, useNativeDriver: true }))
    ).start();
  }, [lines.length]);
  if (!lines.length) return <Waiting text={tr('No sentences were written in this story.')} />;
  return (
    <Panel tint={colors.tintCream}>
      <Text style={type.heading}>{tr('📖 The whole story')}</Text>
      {lines.map((s, i) => {
        const v = anims.current[i];
        return (
          <Animated.View key={s.id} style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
            <Text style={styles.line}>{s.value}</Text>
            <Text style={styles.by}>— {h.nameOf(s.user)}</Text>
          </Animated.View>
        );
      })}
    </Panel>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  metaText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  theme: { fontFamily: fonts.bodyBold, fontSize: 13, color: onBright, backgroundColor: colors.sun, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  prev: { borderLeftWidth: 4, borderLeftColor: colors.violet, paddingLeft: 10, gap: 2 },
  prevLabel: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  prevText: { fontFamily: fonts.bodyMedium, fontSize: 17, lineHeight: 23, color: colors.ink },
  line: { fontFamily: fonts.bodyMedium, fontSize: 18, lineHeight: 25, color: colors.ink },
  by: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.violet, marginBottom: 6 },
});
