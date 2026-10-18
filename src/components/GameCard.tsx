// The game of the day, playable right on the Today screen.
// Photo games fill a 3×3 grid; Most Likely To is a vote; Caption It is a caption on one group photo.
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { Member, UNKNOWN_MEMBER } from '../state/types';
import { pickPhoto } from '../lib/pickPhoto';
import { colors, fonts, outline, type } from '../theme';
import { PlusIcon } from './Icons';
import { Avatar, Button, Card } from './ui';

const TINT: Record<string, string> = {
  'color-hunt': '#FFE7D6',
  'photo-bingo': '#E4DEFF',
  'most-likely': '#D6F7E8',
  'caption-it': '#FFE0EE',
};

export function GameCard() {
  const { gameState, members, me } = useStore();
  const { game } = gameState;
  const others = members
    .filter((m) => m.id !== me.id && (gameState.progress[m.id] ?? 0) > 0)
    .sort((a, b) => (gameState.progress[b.id] ?? 0) - (gameState.progress[a.id] ?? 0));

  return (
    <Card tint={TINT[game.id]}>
      <Text style={type.heading}>{game.name}</Text>
      {game.id === 'color-hunt' || game.id === 'photo-bingo' ? <PhotoGrid /> : game.id === 'most-likely' ? <Vote /> : <Caption />}
      {others.length > 0 && (
        <Text style={[type.small, { marginTop: 10 }]}>
          {game.id === 'color-hunt' || game.id === 'photo-bingo'
            ? others.slice(0, 2).map((m) => `${m.name} has ${gameState.progress[m.id]}/9`).join('. ') + '.'
            : `${others.length} of ${members.length - 1} friends played.`}
        </Text>
      )}
    </Card>
  );
}

function PhotoGrid() {
  const { gameState, fillCell, busy } = useStore();
  const { game, myCells } = gameState;
  const bingo = game.id === 'photo-bingo' ? game.prompts : null;
  const accent = game.id === 'color-hunt' ? game.colorHex : colors.violet;

  async function onCell(i: number) {
    if (busy) return;
    const uri = await pickPhoto();
    if (uri) await fillCell(i, uri);
  }

  return (
    <>
      <Text style={[type.body, { marginTop: 4, marginBottom: 14 }]}>
        {game.id === 'color-hunt' ? (
          <>
            Find 9 things that are <Text style={{ fontFamily: fonts.bodyBold, color: game.colorHex }}>{game.colorName}</Text> before midnight. Tap a
            square to add a photo.
          </>
        ) : (
          'Snap a photo for every square before midnight. Tap a square to add one.'
        )}
      </Text>
      <View style={styles.grid}>
        {myCells.map((uri, i) => (
          <Pressable
            key={i}
            onPress={() => onCell(i)}
            style={[styles.cell, uri ? { borderStyle: 'solid' } : null]}
            accessibilityRole="button"
            accessibilityLabel={bingo ? bingo[i] : `Square ${i + 1}`}
          >
            {uri ? (
              <Image source={{ uri }} style={styles.cellImg} />
            ) : bingo ? (
              <Text style={styles.prompt}>{bingo[i]}</Text>
            ) : (
              <PlusIcon color={accent} />
            )}
          </Pressable>
        ))}
      </View>
    </>
  );
}

function Vote() {
  const { gameState, members, me, playValue, busy } = useStore();
  const { game, myValue, results } = gameState;
  const byId = (id: string): Member => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  if (game.id !== 'most-likely') return null;

  if (!myValue) {
    return (
      <>
        <Text style={[type.body, { marginTop: 4, marginBottom: 14 }]}>{game.prompt}</Text>
        <View style={styles.voteGrid}>
          {members
            .filter((m) => m.id !== me.id)
            .map((m) => (
              <Pressable key={m.id} disabled={busy} onPress={() => playValue(m.id)} style={styles.voteBtn} accessibilityRole="button" accessibilityLabel={`Vote for ${m.name}`}>
                <Avatar member={m} size={40} />
                <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
                  {m.name}
                </Text>
              </Pressable>
            ))}
        </View>
        {members.length < 2 && <Text style={type.small}>Invite friends to vote on each other.</Text>}
      </>
    );
  }

  const tally = new Map<string, number>();
  for (const r of results) tally.set(r.value, (tally.get(r.value) ?? 0) + 1);
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <Text style={[type.body, { marginTop: 4, marginBottom: 12 }]}>{game.prompt}</Text>
      <View style={{ gap: 8 }}>
        {ranked.map(([id, n]) => (
          <View key={id} style={styles.tallyRow}>
            <Avatar member={byId(id)} size={32} />
            <Text style={[type.bodyStrong, { flex: 1 }]}>{id === me.id ? 'You' : byId(id).name}</Text>
            <Text style={type.bodyStrong}>
              {n} vote{n === 1 ? '' : 's'}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[type.small, { marginTop: 8 }]}>You voted for {byId(myValue).name}.</Text>
    </>
  );
}

function Caption() {
  const { gameState, members, me, playValue, busy } = useStore();
  const { myValue, results, captionPhoto } = gameState;
  const [draft, setDraft] = useState('');
  const byId = (id: string): Member => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  if (!captionPhoto) {
    return <Text style={[type.body, { marginTop: 6 }]}>Caption It needs a photo from the group. Post today’s photo and come back.</Text>;
  }
  return (
    <>
      <Text style={[type.body, { marginTop: 4, marginBottom: 12 }]}>Write the best caption for this photo from the group.</Text>
      <View style={styles.captionPhoto}>
        <Image source={captionPhoto} style={styles.cellImg} />
      </View>
      {!myValue ? (
        <>
          <TextInput value={draft} onChangeText={setDraft} maxLength={140} placeholder="Your caption" placeholderTextColor={colors.inkSoft} style={styles.input} />
          <Button label="Send caption" small disabled={busy || !draft.trim()} onPress={() => playValue(draft.trim())} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          {results.map((r) => (
            <View key={r.memberId} style={styles.tallyRow}>
              <Avatar member={byId(r.memberId)} size={30} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>{r.memberId === me.id ? 'You' : byId(r.memberId).name}</Text>
                <Text style={type.body}>{r.value}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    width: '31%',
    flexGrow: 1,
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: outline,
    borderStyle: 'dashed',
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 6,
  },
  cellImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  prompt: { fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 15, color: colors.ink, textAlign: 'center' },
  voteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  voteBtn: {
    width: 76,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  tallyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  captionPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 16, borderWidth: outline, borderColor: colors.ink, overflow: 'hidden' },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 12,
    marginBottom: 12,
  },
});
