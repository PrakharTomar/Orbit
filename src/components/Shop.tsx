// The points shop: spend points on a streak freeze, a title, or tomorrow's game.
// Nothing is bought on a single tap: choosing something shows its price, and "Buy" confirms it.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../state/store';
import { PRICES, ShopItem, TITLES, UNKNOWN_MEMBER } from '../state/types';
import { addDays, GAME_LIBRARY } from '../lib/daily';
import { colors, fonts, onBright, type } from '../theme';
import { Button, Card, Chip } from './ui';
import { tr } from '../lib/i18n';

const DAILY_GAMES = GAME_LIBRARY.filter((g) => !g.weekly);

export function ShopSection() {
  const { me, shop, buy, setTitle, busy, today, members } = useStore();
  const [choosing, setChoosing] = useState<null | 'title' | 'pick'>(null);
  // What you're about to buy, waiting for you to confirm.
  const [pending, setPending] = useState<null | { item: ShopItem; arg?: string; label: string; price: number }>(null);
  async function confirm() {
    if (!pending) return;
    const ok = await buy(pending.item, pending.arg);
    if (ok) {
      setPending(null);
      if (pending.item === 'pick') setChoosing(null);
    }
  }
  const Confirm = ({ item }: { item: ShopItem }) =>
    pending?.item === item ? (
      <View style={styles.confirm}>
        <Text style={type.bodyStrong}>{tr('Buy {0} for {1} points?', pending.label, pending.price)}</Text>
        <Text style={type.small}>
          {me.total >= pending.price
            ? tr('You have {0}; you’ll have {1} left.', me.total, me.total - pending.price)
            : tr('You need {0} more points.', pending.price - me.total)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <Button label={tr('Buy for {0}', pending.price)} small disabled={busy || me.total < pending.price} onPress={confirm} />
          <Button label={tr('Cancel')} small variant="secondary" onPress={() => setPending(null)} />
        </View>
      </View>
    ) : null;
  const tomorrow = addDays(today, 1);
  const pick = shop.picks[tomorrow];
  const picker = pick ? (pick.memberId === me.id ? 'You' : (members.find((m) => m.id === pick.memberId) ?? UNKNOWN_MEMBER).name) : null;
  const can = (price: number) => me.total >= price && !busy;

  return (
    <View style={{ gap: 10 }}>
      <Text style={type.small}>{tr('You have {0} points to spend. Points come from photos, games, answers and winning bets.', me.total)}</Text>

      <Card style={{ ...styles.item, flexWrap: 'wrap' }}>
        <Text style={styles.icon}>❄️</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{tr('Streak freeze')}</Text>
          <Text style={type.small}>{tr('Miss a day without losing your streak. Used automatically at midnight. You hold {0}/2.', shop.freezes)}</Text>
        </View>
        <Button
          label={`${PRICES.freeze}`}
          small
          disabled={shop.freezes >= 2 || pending?.item === 'freeze'}
          onPress={() => setPending({ item: 'freeze', label: tr('a streak freeze'), price: PRICES.freeze })}
        />
        <Confirm item="freeze" />
      </Card>

      <Card style={{ ...styles.item, flexWrap: 'wrap' }}>
        <Text style={styles.icon}>🏷️</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{tr('A title{0}', me.title ? `: ${me.title}` : '')}</Text>
          <Text style={type.small}>
            {tr('Shown with your name on the leaderboard and in chat. Tap one to see its price; wearing one you own is free.')}
          </Text>
        </View>
        <Button
          label={choosing === 'title' ? tr('Done') : tr('Browse')}
          small
          variant="secondary"
          onPress={() => {
            setChoosing(choosing === 'title' ? null : 'title');
            setPending(null);
          }}
        />
        {choosing === 'title' && (
          <View style={styles.choices}>
            {TITLES.map(({ name: t, price }) => {
              const owned = shop.titles.includes(t);
              const wearing = me.title === t;
              const chosen = pending?.item === 'title' && pending.arg === t;
              return (
                <Pressable
                  key={t}
                  disabled={busy}
                  onPress={() =>
                    owned ? setTitle(wearing ? null : t) : setPending(chosen ? null : { item: 'title', arg: t, label: `“${t}”`, price })
                  }
                  style={[
                    styles.choice,
                    wearing && { backgroundColor: colors.sun },
                    chosen && { borderColor: colors.violet, backgroundColor: colors.violetSoft },
                    !owned && me.total < price && !chosen && { opacity: 0.45 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={owned ? (wearing ? `Take off ${t}` : `Wear ${t}`) : `${t}, ${price} points`}
                >
                  <Text style={[styles.choiceText, wearing && { color: onBright }]}>{t}</Text>
                  <Text style={[styles.choiceNote, wearing && { color: onBright }]}>
                    {wearing ? tr('Wearing') : owned ? tr('Wear') : tr('{0} pts', price)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {choosing === 'title' && <Confirm item="title" />}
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
            onPress={() => {
              setChoosing(choosing === 'pick' ? null : 'pick');
              setPending(null);
            }}
          />
        )}
        {choosing === 'pick' && !pick && (
          <View style={styles.choices}>
            {DAILY_GAMES.map((g) => (
              <Pressable
                key={g.id}
                disabled={busy}
                onPress={() => setPending({ item: 'pick', arg: g.id, label: g.name, price: PRICES.pick })}
                style={[
                  styles.choice,
                  pending?.item === 'pick' && pending.arg === g.id && { borderColor: colors.violet, backgroundColor: colors.violetSoft },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Pick ${g.name} for tomorrow`}
              >
                <Text style={styles.choiceText}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {choosing === 'pick' && !pick && <Confirm item="pick" />}
      </Card>
      {me.total < TITLES[0].price && <Chip label={tr('Keep playing to earn points')} color={colors.card} />}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { fontSize: 26 },
  choices: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  choice: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.paper },
  choiceText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  confirm: {
    width: '100%',
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.violet,
    backgroundColor: colors.violetSoft,
    gap: 2,
  },
  choiceNote: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.inkSoft },
});
