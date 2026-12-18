// Alphabet Hunt (weekly): photograph something starting with every letter, A to Z, by Sunday night.
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { latestCells } from '../../state/gameDerive';
import { pickPhoto } from '../../lib/pickPhoto';
import { colors, fonts, type } from '../../theme';
import { Avatar } from '../ui';
import { Grid } from '../Grid';
import { gameStyles, useMembers } from './shared';
import { tr } from '../../lib/i18n';
import { SendGrid } from '../SendGrid';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function AlphabetHunt() {
  const { weekly, me, members, playEntry, busy } = useStore();
  const { nameOf } = useMembers();
  const mine = latestCells(weekly.entries, 'alphabet-hunt', me.id);
  const started = mine.size > 0;

  async function onLetter(i: number) {
    if (busy) return;
    const uri = await pickPhoto();
    if (uri) await playEntry({ gameId: 'alphabet-hunt', cell: i, photoUri: uri, toast: started ? undefined : tr('+10  Alphabet Hunt started!') });
  }

  const board = members
    .map((m) => ({ m, n: latestCells(weekly.entries, 'alphabet-hunt', m.id).size }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);

  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      <Text style={type.body}>
        {tr('One photo for every letter, by Sunday midnight. Tap a letter to add something that starts with it. You have {0}/26.', mine.size)}
      </Text>
      <Grid columns={6} gap={6}>
        {LETTERS.map((L, i) => {
          const e = mine.get(i);
          return (
            <Pressable
              key={L}
              onPress={() => onLetter(i)}
              style={[styles.tile, e && { borderStyle: 'solid' }]}
              accessibilityRole="button"
              accessibilityLabel={`Letter ${L}`}
            >
              {e?.photo && <Image source={e.photo} style={StyleSheet.absoluteFill} />}
              <Text style={[styles.letter, e && styles.letterOnPhoto]}>{L}</Text>
            </Pressable>
          );
        })}
      </Grid>
      <SendGrid gameId="alphabet-hunt" filled={mine.size} need={26} />
      {board.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={type.small}>{tr('Who’s ahead')}</Text>
          {board.map(({ m, n }) => (
            <View key={m.id} style={gameStyles.row}>
              <Avatar member={m} size={26} />
              <Text style={[type.body, { flex: 1 }]}>{nameOf(m.id)}</Text>
              <Text style={type.bodyStrong}>{n}/26</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  letter: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  letterOnPhoto: {
    position: 'absolute',
    left: 3,
    top: 1,
    fontSize: 13,
    color: colors.onAccent,
    textShadowColor: colors.ink,
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
});
