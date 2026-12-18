// The game of the day, playable right on the Today screen, and this week's game.
// Photo games fill a 3×3 grid; Most Likely To is a vote; Caption It is a caption on one group photo, then a vote.
// The V2 games live in ./games.
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { Member, UNKNOWN_MEMBER } from '../state/types';
import { pickPhoto } from '../lib/pickPhoto';
import { colors, fonts, outline, type } from '../theme';
import { PlusIcon } from './Icons';
import { Grid } from './Grid';
import { Avatar, Button, Card, Chip } from './ui';
import { SameShot } from './games/SameShot';
import { WhosePhoto } from './games/WhosePhoto';
import { KnowMe } from './games/KnowMe';
import { TwoTruths } from './games/TwoTruths';
import { HumIt } from './games/HumIt';
import { SecretMission } from './games/SecretMission';
import { AlphabetHunt } from './games/AlphabetHunt';
import { huntColorOf, isGridGame, shortRange } from '../lib/daily';
import { tr } from '../lib/i18n';
import { SendGrid } from './SendGrid';

const TINT: Record<string, string> = {
  'color-hunt': colors.tintPeach,
  'photo-bingo': colors.tintLilac,
  'most-likely': colors.tintMint,
  'caption-it': colors.tintPink,
  'same-shot': colors.tintCream,
  'whose-photo': colors.tintSky,
  'know-me': colors.tintPink,
  'two-truths': colors.tintLilac,
  'hum-it': colors.tintMint,
  'secret-mission': colors.tintLilac,
  'alphabet-hunt': colors.tintPeach,
  'alphabet-live': colors.tintPeach,
};

function GameBody() {
  const { game } = useStore().gameState;
  switch (game.id) {
    case 'color-hunt':
    case 'photo-bingo':
    case 'alphabet-live':
      return <PhotoGrid />;
    case 'most-likely':
      return <Vote />;
    case 'caption-it':
      return <Caption />;
    case 'same-shot':
      return <SameShot />;
    case 'whose-photo':
      return <WhosePhoto />;
    case 'know-me':
      return <KnowMe />;
    case 'two-truths':
      return <TwoTruths />;
    case 'hum-it':
      return <HumIt />;
  }
}

/** This week's game: Secret Mission or Alphabet Hunt. */
export function WeeklyCard() {
  const { weekly } = useStore();
  const { game } = weekly;
  return (
    <Card tint={TINT[game.id]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={[type.heading, { flex: 1 }]}>{game.name}</Text>
        <Chip label={shortRange(game.weekStart, game.weekEnd)} color={colors.card} />
      </View>
      {game.id === 'secret-mission' ? <SecretMission /> : <AlphabetHunt />}
    </Card>
  );
}

export function GameCard() {
  const { gameState, members, me } = useStore();
  const { game } = gameState;
  const others = members
    .filter((m) => m.id !== me.id && (gameState.progress[m.id] ?? 0) > 0)
    .sort((a, b) => (gameState.progress[b.id] ?? 0) - (gameState.progress[a.id] ?? 0));

  return (
    <Card tint={TINT[game.id]}>
      <Text style={type.heading}>{game.name}</Text>
      {gameState.pickedBy && (
        <Text style={[type.small, { marginTop: 2 }]}>
          {tr(
            '🎲 Picked by {0} in the points shop',
            gameState.pickedBy === me.id ? tr('you') : (members.find((m) => m.id === gameState.pickedBy)?.name ?? tr('a friend'))
          )}
        </Text>
      )}
      <GameBody />
      {others.length > 0 && (
        <Text style={[type.small, { marginTop: 10 }]}>
          {isGridGame(game.id)
            ? others
                .slice(0, 2)
                .map((m) => `${m.name} has ${gameState.progress[m.id]}/9`)
                .join('. ') + '.'
            : tr('{0} of {1} friends played.', others.length, members.length - 1)}
        </Text>
      )}
    </Card>
  );
}

function PhotoGrid() {
  const { gameState, fillCell, busy, liveRound, me, members } = useStore();
  const { game, myCells } = gameState;
  const bingo = game.id === 'photo-bingo' ? game.prompts : null;
  const letters = game.id === 'alphabet-live' ? game.letters : null;
  const mine = huntColorOf(game, members.map((m) => m.id), me.id); // Color Hunt: your own colour
  const accent = game.id === 'color-hunt' ? mine.hex : colors.violet;

  // In a live round, your grid is locked once you've tapped Done or the game is over.
  const locked = !!liveRound && (liveRound.status === 'done' || liveRound.players.some((p) => p.id === me.id && p.doneAt));
  async function onCell(i: number) {
    if (busy || locked) return;
    const uri = await pickPhoto();
    if (uri) await fillCell(i, uri);
  }

  return (
    <>
      <Text style={[type.body, { marginTop: 4, marginBottom: 14 }]}>
        {game.id === 'color-hunt' ? (
          <>
            Your colour: <Text style={{ fontFamily: fonts.bodyBold, color: mine.hex }}>{mine.name}</Text>. Find 9 things in it
            {liveRound ? '' : ' before midnight'}. Everyone has a different colour. Tap a square to add a photo.
          </>
        ) : letters ? (
          tr('Find something starting with each letter and snap it. Everyone has the same letters: who finds the best?')
        ) : liveRound ? (
          tr('Snap a photo for every square. Tap a square to add one.')
        ) : (
          tr('Snap a photo for every square before midnight. Tap a square to add one.')
        )}
      </Text>
      <Grid columns={3} gap={8}>
        {myCells.map((uri, i) => (
          <Pressable
            key={i}
            onPress={() => onCell(i)}
            style={[styles.cell, uri ? { borderStyle: 'solid' } : null]}
            accessibilityRole="button"
            accessibilityLabel={letters ? tr('Letter {0}', letters[i]) : bingo ? bingo[i] : `Square ${i + 1}`}
          >
            {uri ? (
              <Image source={uri} style={styles.cellImg} />
            ) : letters ? (
              <Text style={styles.letter}>{letters[i]}</Text>
            ) : bingo ? (
              <Text style={styles.prompt}>{bingo[i]}</Text>
            ) : (
              <PlusIcon color={accent} />
            )}
          </Pressable>
        ))}
      </Grid>
      {!liveRound && (game.id === 'color-hunt' || game.id === 'photo-bingo') && (
        <SendGrid gameId={game.id} filled={myCells.filter(Boolean).length} need={9} />
      )}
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
              <Pressable
                key={m.id}
                disabled={busy}
                onPress={() => playValue(m.id)}
                style={styles.voteBtn}
                accessibilityRole="button"
                accessibilityLabel={`Vote for ${m.name}`}
              >
                <Avatar member={m} size={40} />
                <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
                  {m.name}
                </Text>
              </Pressable>
            ))}
        </View>
        {members.length < 2 && <Text style={type.small}>{tr('Invite friends to vote on each other.')}</Text>}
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
            <Text style={[type.bodyStrong, { flex: 1 }]}>{id === me.id ? tr('You') : byId(id).name}</Text>
            <Text style={type.bodyStrong}>{tr('{0} vote{1}', n, n === 1 ? '' : 's')}</Text>
          </View>
        ))}
      </View>
      <Text style={[type.small, { marginTop: 8 }]}>{tr('You voted for {0}.', byId(myValue).name)}</Text>
    </>
  );
}

function Caption() {
  const { gameState, members, me, playValue, playEntry, busy } = useStore();
  const { myValue, results, captionPhoto, entries } = gameState;
  const votes = entries.filter((e) => e.gameId === 'caption-it:vote' && e.value);
  const myVote = votes.find((v) => v.memberId === me.id)?.value ?? null;
  const count = (id: string) => votes.filter((v) => v.value === id).length;
  const [draft, setDraft] = useState('');
  const byId = (id: string): Member => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  if (!captionPhoto) {
    return <Text style={[type.body, { marginTop: 6 }]}>{tr('Caption It needs a photo from the group. Post today’s photo and come back.')}</Text>;
  }
  return (
    <>
      <Text style={[type.body, { marginTop: 4, marginBottom: 12 }]}>{tr('Write the best caption for this photo from the group.')}</Text>
      <View style={styles.captionPhoto}>
        <Image source={captionPhoto} style={styles.cellImg} />
      </View>
      {!myValue ? (
        <>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={140}
            placeholder={tr('Your caption')}
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
          />
          <Button
            label={tr('Send caption')}
            small
            disabled={busy || !draft.trim()}
            onPress={() => playValue(draft.trim())}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          <Text style={type.small}>{myVote ? tr('Votes so far') : tr('Tap the best caption to vote for it.')}</Text>
          {[...results]
            .sort((a, b) => (myVote ? count(b.memberId) - count(a.memberId) : 0))
            .map((r) => {
              const own = r.memberId === me.id;
              return (
                <Pressable
                  key={r.memberId}
                  disabled={own || busy}
                  onPress={() => playEntry({ gameId: 'caption-it:vote', value: r.memberId })}
                  style={[styles.captionRow, myVote === r.memberId && { borderColor: colors.violet, borderWidth: 3 }]}
                  accessibilityRole="button"
                  accessibilityLabel={own ? 'Your caption' : `Vote for ${byId(r.memberId).name}'s caption`}
                >
                  <Avatar member={byId(r.memberId)} size={30} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{own ? tr('You') : byId(r.memberId).name}</Text>
                    <Text style={type.body}>{r.value}</Text>
                  </View>
                  {myVote && <Text style={type.bodyStrong}>{count(r.memberId)} ♥</Text>}
                </Pressable>
              );
            })}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  cell: {
    flex: 1,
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
  letter: { fontFamily: fonts.display, fontSize: 34, color: colors.ink },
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
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    padding: 10,
  },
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
