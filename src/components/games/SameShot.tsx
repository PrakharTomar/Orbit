// Same Shot: at 5 pm everyone gets the same thing to photograph. Post yours to see everyone's, then vote.
import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { istMoment } from '../../lib/dates';
import { pickPhoto } from '../../lib/pickPhoto';
import { colors, type } from '../../theme';
import { Button, Chip } from '../ui';
import { gameStyles, useMembers } from './shared';

export function SameShot() {
  const { gameState, me, playEntry, busy, practice, today } = useStore();
  const { game, entries } = gameState;
  const { nameOf, byId } = useMembers();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (game.id !== 'same-shot') return null;

  const open = practice || now >= istMoment(today, game.opensAt).getTime();
  const shots = entries.filter((e) => e.gameId === 'same-shot' && e.photo);
  const mine = shots.find((e) => e.memberId === me.id);
  const votes = entries.filter((e) => e.gameId === 'same-shot:vote' && e.value);
  const myVote = votes.find((e) => e.memberId === me.id)?.value ?? null;
  const count = (id: string) => votes.filter((v) => v.value === id).length;
  const leader = [...shots].sort((a, b) => count(b.memberId) - count(a.memberId))[0];

  if (!open) {
    return (
      <View style={{ marginTop: 6, gap: 10 }}>
        <Text style={type.body}>At 5 pm everyone gets the same thing to photograph. The prompt stays a secret till then.</Text>
        <Chip label="Opens at 5 pm" color={colors.sun} />
      </View>
    );
  }

  async function shoot() {
    const uri = await pickPhoto();
    if (uri) await playEntry({ gameId: 'same-shot', photoUri: uri, toast: mine ? undefined : '+10  Shot posted!' });
  }

  if (!mine) {
    const others = shots.length;
    return (
      <View style={{ marginTop: 6, gap: 12 }}>
        <Text style={type.small}>Everyone shoots this now:</Text>
        <Text style={gameStyles.big}>{game.prompt}</Text>
        <Button label={busy ? 'Posting…' : 'Add your shot'} disabled={busy} onPress={shoot} style={{ alignSelf: 'flex-start' }} />
        <Text style={type.small}>
          {others ? `${others} friend${others === 1 ? '' : 's'} already shot it. Post yours to see theirs.` : 'Be the first to shoot it.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ marginTop: 6, gap: 10 }}>
      <Text style={gameStyles.big}>{game.prompt}</Text>
      <Text style={type.body}>{myVote ? `You voted for ${nameOf(myVote)}’s shot.` : 'Tap the best shot to vote. You can’t vote for your own.'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {shots.map((s) => {
          const own = s.memberId === me.id;
          const n = count(s.memberId);
          return (
            <Pressable
              key={s.memberId}
              disabled={own || busy}
              onPress={() => playEntry({ gameId: 'same-shot:vote', value: s.memberId })}
              style={[gameStyles.tile, myVote === s.memberId && { borderColor: colors.violet, borderWidth: 4 }]}
              accessibilityRole="button"
              accessibilityLabel={own ? 'Your shot' : `Vote for ${byId(s.memberId).name}'s shot`}
            >
              <Image source={s.photo!} style={gameStyles.photo} />
              <View style={gameStyles.tileTag}>
                <Chip label={nameOf(s.memberId)} color={byId(s.memberId).color} />
                {myVote && n > 0 && <Chip label={`${n} ♥`} color={colors.card} />}
              </View>
            </Pressable>
          );
        })}
      </View>
      {myVote && leader && count(leader.memberId) > 0 && (
        <Text style={type.bodyStrong}>Leading: {nameOf(leader.memberId)}</Text>
      )}
      <Pressable onPress={shoot} accessibilityRole="button" disabled={busy}>
        <Text style={gameStyles.link}>Change your shot</Text>
      </Pressable>
    </View>
  );
}
