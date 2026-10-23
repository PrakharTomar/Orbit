// Whose Photo?: three close-ups cropped from last week's daily photos. Guess whose each one is.
import React, { useMemo } from 'react';
import { Image, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { PastPhoto } from '../../state/types';
import { seeded } from '../../state/gameDerive';
import { weekdayShort } from '../../lib/dates';
import { colors, outline, type } from '../../theme';
import { Avatar } from '../ui';
import { gameStyles, MemberPicker, useMembers } from './shared';
import { tr } from '../../lib/i18n';

const ROUNDS = 3;
const ZOOM = 2.8;

/** The close-ups a player gets (never their own photos): the same on every phone, so results can be scored. */
export function whoseRounds(pastPhotos: PastPhoto[], groupId: string, today: string, playerId: string) {
  const rand = seeded(`${groupId}|${today}|whose`);
  const pool = pastPhotos.filter((p) => p.ownerId !== playerId).sort((a, b) => a.id.localeCompare(b.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = [...pool.filter((p, i) => pool.findIndex((q) => q.ownerId === p.ownerId) === i), ...pool].filter(
    (p, i, all) => all.findIndex((q) => q.id === p.id) === i
  );
  return picked.slice(0, ROUNDS).map((p) => ({ ...p, x: rand(), y: rand() }));
}

export function WhosePhoto() {
  const { gameState, me, group, today, playEntry, busy } = useStore();
  const { pastPhotos, entries } = gameState;
  const { byId, nameOf, others } = useMembers();

  // The same rounds on everyone's phone: shuffled by group and day, one photo per friend where possible.
  const rounds = useMemo(() => whoseRounds(pastPhotos, group?.id ?? 'g', today, me.id), [pastPhotos, group?.id, today, me.id]);

  if (rounds.length === 0) {
    return (
      <Text style={[type.body, { marginTop: 6 }]}>
        {tr('Not enough photos from last week yet. Keep posting your daily photo and this game gets going.')}
      </Text>
    );
  }

  const guesses = new Map(entries.filter((e) => e.gameId === 'whose-photo' && e.memberId === me.id).map((e) => [e.cell, e.value]));
  const current = rounds.findIndex((_, i) => !guesses.has(i));
  const right = rounds.filter((r, i) => guesses.get(i) === r.ownerId).length;
  // Every friend is a choice, so posting count alone doesn't give the answer away.
  const choices = others;

  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      {current >= 0 ? (
        <>
          <Text style={type.body}>{tr('Close-up {0} of {1}. Whose photo is this from?', current + 1, rounds.length)}</Text>
          <View style={{ width: '100%', aspectRatio: 1, borderRadius: 18, borderWidth: outline, borderColor: colors.ink, overflow: 'hidden' }}>
            <Image
              source={rounds[current].photo}
              style={{
                position: 'absolute',
                width: `${ZOOM * 100}%`,
                height: `${ZOOM * 100}%`,
                left: `${-rounds[current].x * (ZOOM - 1) * 100}%`,
                top: `${-rounds[current].y * (ZOOM - 1) * 100}%`,
              }}
              resizeMode="cover"
            />
          </View>
          <MemberPicker
            members={choices}
            verb="Guess"
            disabled={busy}
            onPick={(id) =>
              playEntry({ gameId: 'whose-photo', cell: current, value: id, toast: guesses.size === 0 ? tr('+10  Guess in!') : undefined })
            }
          />
        </>
      ) : (
        <Text style={gameStyles.big}>{tr('You got {0} of {1} right.', right, rounds.length)}</Text>
      )}
      {rounds.map((r, i) =>
        guesses.has(i) ? (
          <View key={r.id} style={gameStyles.row}>
            <View style={{ width: 52, height: 52, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: colors.ink }}>
              <Image source={r.photo} style={gameStyles.photo} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>
                {tr('{0}{1}’s, from {2}', guesses.get(i) === r.ownerId ? tr('Right! ') : tr('Nope. '), byId(r.ownerId).name, weekdayShort(r.day))}
              </Text>
              {guesses.get(i) !== r.ownerId && <Text style={type.small}>{tr('You said {0}.', nameOf(guesses.get(i) ?? ''))}</Text>}
            </View>
            <Avatar member={byId(r.ownerId)} size={30} />
          </View>
        ) : null
      )}
    </View>
  );
}
