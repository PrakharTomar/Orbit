// The points shop: spend points on a streak freeze, a title, or tomorrow's game.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { PRICES, TITLES, UNKNOWN_MEMBER } from '../state/types';
import { addDays, GAME_LIBRARY } from '../lib/daily';
import { colors, fonts, onBright, type } from '../theme';
import { Button, Card, Chip } from './ui';
import { tr } from '../lib/i18n';

const DAILY_GAMES = GAME_LIBRARY.filter((g) => !g.weekly);

export function ShopSection() {
  const { me, shop, buy, setTitle, busy, today, members } = useStore();
  const [choosing, setChoosing] = useState<null | 'title' | 'pick'>(null);
  const tomorrow = addDays(today, 1);
  const pick = shop.picks[tomorrow];
  const picker = pick ? (pick.memberId === me.id ? 'You' : (members.find((m) => m.id === pick.memberId) ?? UNKNOWN_MEMBER).name) : null;
  const can = (price: number) => me.total >= price && !busy;

  return (
    <View style={{ gap: 10 }}>
      <Text style={type.small}>{tr('You have {0} points to spend. Points come from photos, games, answers and winning bets.', me.total)}</Text>

      <Card style={styles.item}>
        <Text style={styles.icon}>❄️</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{tr('Streak freeze')}</Text>
          <Text style={type.small}>{tr('Miss a day without losing your streak. Used automatically at midnight. You hold {0}/2.', shop.freezes)}</Text>
        </View>
        <Button label={`${PRICES.freeze}`} small disabled={!can(PRICES.freeze) || shop.freezes >= 2} onPress={() => buy('freeze')} />
      </Card>

      <Card style={{ ...styles.item, flexWrap: 'wrap' }}>
        <Text style={styles.icon}>🏷️</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{tr('A title{0}', me.title ? `: ${me.title}` : '')}</Text>
          <Text style={type.small}>
            {tr('Shown with your name on the leaderboard and in chat. {0} points each; wearing one you own is free.', PRICES.title)}
          </Text>
        </View>
        <Button
          label={choosing === 'title' ? tr('Done') : tr('Browse')}
          small
          variant="secondary"
          onPress={() => setChoosing(choosing === 'title' ? null : 'title')}
        />
        {choosing === 'title' && (
          <View style={styles.choices}>
            {TITLES.map((t) => {
              const owned = shop.titles.includes(t);
              const wearing = me.title === t;
              return (
                <Pressable
                  key={t}
                  disabled={busy || (!owned && !can(PRICES.title))}
                  onPress={() => (owned ? setTitle(wearing ? null : t) : buy('title', t))}
                  style={[styles.choice, wearing && { backgroundColor: colors.sun }, !owned && !can(PRICES.title) && { opacity: 0.45 }]}
                  accessibilityRole="button"
                  accessibilityLabel={owned ? (wearing ? `Take off ${t}` : `Wear ${t}`) : `Buy ${t} for ${PRICES.title} points`}
                >
                  <Text style={[styles.choiceText, wearing && { color: onBright }]}>{t}</Text>
                  <Text style={[styles.choiceNote, wearing && { color: onBright }]}>
                    {wearing ? tr('Wearing') : owned ? tr('Wear') : tr('{0} pts', PRICES.title)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      <Card style={{ ...styles.item, flexWrap: 'wrap' }}>
        <Text style={styles.icon}>🎲</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{tr('Pick tomorrow’s game')}</Text>
          <Text style={type.small}>
            {pick
              ? tr('{0} picked tomorrow’s game: {1}.', picker, DAILY_GAMES.find((g) => g.id === pick.gameId)?.name ?? pick.gameId)
              : tr('Choose what the whole group plays tomorrow. First come, first served. {0} points.', PRICES.pick)}
          </Text>
        </View>
        {!pick && (
          <Button
            label={choosing === 'pick' ? tr('Cancel') : tr('Choose')}
            small
            variant="secondary"
            disabled={!can(PRICES.pick) && choosing !== 'pick'}
            onPress={() => setChoosing(choosing === 'pick' ? null : 'pick')}
          />
        )}
        {choosing === 'pick' && !pick && (
          <View style={styles.choices}>
            {DAILY_GAMES.map((g) => (
              <Pressable
                key={g.id}
                disabled={busy}
                onPress={async () => (await buy('pick', g.id)) && setChoosing(null)}
                style={styles.choice}
                accessibilityRole="button"
                accessibilityLabel={`Pick ${g.name} for tomorrow`}
              >
                <Text style={styles.choiceText}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Card>
      {me.total < PRICES.title && <Chip label={tr('Keep playing to earn points')} color={colors.card} />}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { fontSize: 26 },
  choices: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  choice: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.paper },
  choiceText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  choiceNote: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.inkSoft },
});
