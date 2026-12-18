// The last step of a photo grid: look it over, then send it to the chat (nothing is posted until you tap).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { todayIST } from '../lib/dates';
import { colors, type } from '../theme';
import { Button } from './ui';
import { tr } from '../lib/i18n';

export type GridGame = 'color-hunt' | 'photo-bingo' | 'alphabet-hunt';

/** Shown under a grid once every square is filled: "Send to chat", then "Sent to chat ✓". */
export function SendGrid({ gameId, filled, need }: { gameId: GridGame; filled: number; need: number }) {
  const { messages, me, weekly, submitGrid, busy, practice } = useStore();
  if (practice || filled < need) return null; // (a practice round with a pretend group posts nothing)
  const day = gameId === 'alphabet-hunt' ? weekly.game.weekStart : todayIST();
  const sent = messages.some((m) => m.type === 'grid' && m.memberId === me.id && m.gameId === gameId && m.gameDay === day);
  if (sent)
    return (
      <View style={styles.box}>
        <Text style={type.bodyStrong}>{tr('Sent to chat ✓')}</Text>
        <Text style={type.small}>{tr('Your friends can see it now. Retaking a photo here won’t post it again.')}</Text>
      </View>
    );
  return (
    <View style={styles.box}>
      <Text style={type.bodyStrong}>{tr('All done! Check your grid')}</Text>
      <Text style={type.small}>{tr('Tap any square to retake it. Nobody sees this until you send it.')}</Text>
      <Button label={tr('Send to chat')} onPress={() => submitGrid(gameId)} disabled={busy} small />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, gap: 6, padding: 12, borderRadius: 14, backgroundColor: colors.card, alignItems: 'flex-start' },
});
