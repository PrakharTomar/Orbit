// Pieces shared by the game cards: member lookups, a pick-a-friend row, game descriptions and styles.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { Member, UNKNOWN_MEMBER } from '../../state/types';
import { TodayGame } from '../../lib/daily';
import { colors, fonts, onBright, outline } from '../../theme';
import { Avatar } from '../ui';
import { tr } from '../../lib/i18n';

export function useMembers() {
  const { members, me } = useStore();
  const byId = (id: string): Member => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;
  const nameOf = (id: string) => (id === me.id ? 'You' : byId(id).name);
  return { byId, nameOf, others: members.filter((m) => m.id !== me.id) };
}

/** A row of friends' avatars to tap, e.g. to vote or guess. */
export function MemberPicker({
  members,
  onPick,
  disabled,
  selected,
  verb = 'Pick',
}: {
  members: Member[];
  onPick: (id: string) => void;
  disabled?: boolean;
  selected?: string | null;
  verb?: string;
}) {
  return (
    <View style={gameStyles.pickGrid}>
      {members.map((m) => (
        <Pressable
          key={m.id}
          disabled={disabled}
          onPress={() => onPick(m.id)}
          style={[gameStyles.pickBtn, selected === m.id && { backgroundColor: colors.sun }]}
          accessibilityRole="button"
          accessibilityLabel={`${verb} ${m.name}`}
        >
          <Avatar member={m} size={38} />
          <Text style={[gameStyles.pickName, selected === m.id && { color: onBright }]} numberOfLines={1}>
            {m.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One line about a game, for the Play tab. */
export function gameDescription(game: TodayGame, myColor?: string): string {
  switch (game.id) {
    case 'color-hunt':
      return myColor ? tr('Everyone gets their own colour today. Yours is {0}: find 9 things in it.', myColor) : tr('Everyone gets their own colour. Find 9 things in yours.');
    case 'photo-bingo':
      return tr('Snap a photo for all 9 prompts on today’s card.');
    case 'alphabet-live':
      return tr('Find something starting with each of these 9 letters: {0}.', game.letters.join(' '));
    case 'most-likely':
      return game.prompt;
    case 'caption-it':
      return tr('Write the best caption for a photo from the group, then vote.');
    case 'same-shot':
      return tr('At 5 pm everyone photographs the same thing. Then vote for the best shot.');
    case 'whose-photo':
      return tr('Guess whose photo each zoomed-in close-up is from.');
    case 'know-me':
      return tr('Pick a friend’s real answer from their past daily questions.');
    case 'two-truths':
      return tr('Post two truths and a lie about your week. Spot everyone else’s lie.');
    case 'hum-it':
      return tr('Hum a song in a voice note. Guess what everyone else hummed.');
  }
}

export const gameStyles = StyleSheet.create({
  lead: { marginTop: 4, marginBottom: 12 },
  pickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickBtn: {
    width: 72,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  pickName: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  option: {
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  optionRight: { backgroundColor: colors.tintMint },
  optionWrong: { backgroundColor: colors.tintRed },
  input: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  photo: { width: '100%', height: '100%' },
  tile: {
    flex: 1,
    borderRadius: 16,
    borderWidth: outline,
    borderColor: colors.ink,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  tileTag: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', gap: 4 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.violet, textDecorationLine: 'underline' },
  big: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.ink },
  divider: { height: 2, backgroundColor: colors.line, marginVertical: 12, borderRadius: 1 },
});
