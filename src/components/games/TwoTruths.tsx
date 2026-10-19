// Two Truths and a Lie: post three things about your week and mark the lie (kept secret).
// Then tap the line you think is each friend's lie; their answer shows once you've guessed.
import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useStore } from '../../state/store';
import { colors, onBright, type } from '../../theme';
import { Avatar, Button, Chip } from '../ui';
import { gameStyles, useMembers } from './shared';
import { tr } from '../../lib/i18n';

export function TwoTruths() {
  const { gameState, me, playEntry, busy, revealed, revealSecret, today } = useStore();
  const { entries } = gameState;
  const { byId } = useMembers();
  const [lines, setLines] = useState(['', '', '']);
  const [lie, setLie] = useState<number | null>(null);

  const linesOf = (id: string) =>
    entries
      .filter((e) => e.gameId === 'two-truths' && e.memberId === id && e.value)
      .sort((a, b) => a.cell - b.cell)
      .map((e) => e.value as string);
  const mine = linesOf(me.id);
  const posted = mine.length >= 3;
  const authors = [...new Set(entries.filter((e) => e.gameId === 'two-truths' && e.memberId !== me.id).map((e) => e.memberId))].filter(
    (id) => linesOf(id).length >= 3
  );
  const myGuess = (author: string) => entries.find((e) => e.gameId === `two-truths:guess:${author}` && e.memberId === me.id)?.value ?? null;
  const key = (author: string) => `two-truths|${author}|${today}`;

  // Fetch answers we're allowed to see: our own, and any friend we've already guessed.
  useEffect(() => {
    const need = [...(posted ? [me.id] : []), ...authors.filter((a) => myGuess(a) !== null)].filter((a) => !(key(a) in revealed));
    for (const a of need) revealSecret('two-truths', a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, posted]);

  if (!posted) {
    const ready = lines.every((l) => l.trim()) && lie !== null;
    return (
      <View style={{ marginTop: 6, gap: 10 }}>
        <Text style={type.body}>
          {tr('Write three things about your week. Two true, one made up. Tap “Lie” on the fake one. Only you can see which it is.')}
        </Text>
        {lines.map((l, i) => (
          <View key={i} style={gameStyles.row}>
            <TextInput
              value={l}
              onChangeText={(t) => setLines((ls) => ls.map((x, j) => (j === i ? t : x)))}
              maxLength={120}
              placeholder={i === 0 ? tr('I took the metro the wrong way…') : tr('Thing {0}', i + 1)}
              placeholderTextColor={colors.inkSoft}
              style={[gameStyles.input, { flex: 1 }]}
            />
            <Pressable
              onPress={() => setLie(i)}
              style={[gameStyles.option, { paddingHorizontal: 10 }, lie === i && { backgroundColor: colors.pink }]}
              accessibilityRole="radio"
              accessibilityState={{ selected: lie === i }}
              accessibilityLabel={`Thing ${i + 1} is the lie`}
            >
              <Text style={[type.bodyStrong, lie === i && { color: onBright }]}>{tr('Lie')}</Text>
            </Pressable>
          </View>
        ))}
        <Button
          label={busy ? tr('Posting…') : tr('Post')}
          small
          disabled={!ready || busy}
          onPress={() =>
            playEntry({
              gameId: 'two-truths',
              rows: lines.map((value, cell) => ({ cell, value: value.trim() })),
              secret: String(lie),
              toast: tr('+10  Posted! Now spot their lies.'),
            })
          }
          style={{ alignSelf: 'flex-start' }}
        />
        {authors.length > 0 && (
          <Text style={type.small}>
            {tr('{0} friend{1} posted. Post yours to start guessing.', authors.length, authors.length === 1 ? tr(' has') : tr('s have'))}
          </Text>
        )}
      </View>
    );
  }

  const myLie = revealed[key(me.id)];
  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      <View style={{ gap: 6 }}>
        <Text style={type.small}>{tr('Yours')}</Text>
        {mine.map((l, i) => (
          <View key={i} style={[gameStyles.option, String(i) === myLie && { backgroundColor: colors.tintPink }]}>
            <Text style={type.body}>{l}</Text>
            {String(i) === myLie && <Text style={type.small}>{tr('Your lie')}</Text>}
          </View>
        ))}
        <Text style={type.small}>
          {tr('{0} friends have guessed yours.', entries.filter((e) => e.gameId === `two-truths:guess:${me.id}`).length)}
        </Text>
      </View>

      {authors.length === 0 && <Text style={type.body}>{tr('Nobody else has posted yet. Check back later.')}</Text>}
      {authors.map((a) => {
        const guess = myGuess(a);
        const answer = revealed[key(a)];
        return (
          <View key={a} style={{ gap: 6 }}>
            <View style={gameStyles.row}>
              <Avatar member={byId(a)} size={28} />
              <Text style={[type.bodyStrong, { flex: 1 }]}>{byId(a).name}</Text>
              {guess !== null && answer != null && (
                <Chip label={guess === answer ? tr('Spotted it!') : tr('Fooled you')} color={guess === answer ? colors.mint : colors.tintRed} />
              )}
            </View>
            {linesOf(a).map((l, i) => {
              const isLie = answer != null && String(i) === answer;
              const picked = guess === String(i);
              return (
                <Pressable
                  key={i}
                  disabled={guess !== null || busy}
                  onPress={async () => {
                    if (await playEntry({ gameId: `two-truths:guess:${a}`, value: String(i) })) await revealSecret('two-truths', a);
                  }}
                  style={[gameStyles.option, isLie && gameStyles.optionWrong, picked && !isLie && { borderColor: colors.violet, borderWidth: 3 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${l}. Tap if this is the lie`}
                >
                  <Text style={type.body}>{l}</Text>
                  {(isLie || picked) && <Text style={type.small}>{isLie ? tr('The lie') : tr('Your guess')}</Text>}
                </Pressable>
              );
            })}
            {guess === null && <Text style={type.small}>{tr('Tap the one you think is the lie.')}</Text>}
          </View>
        );
      })}
    </View>
  );
}
