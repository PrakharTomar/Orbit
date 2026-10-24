// App chrome: the group header with its switcher, the bottom tab bar and the toast.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, onBright, onBrightFill, outline, sticker, textOn, type } from '../theme';
import { ChatIcon, ChevronDown, DiceIcon, FlameIcon, GearIcon, PinIcon, PlusIcon, SunIcon, UsIcon } from './Icons';
import { Toast } from '../state/types';
import { useStore } from '../state/store';
import { Button } from './ui';
import { GroupSetupScreen } from '../screens/GroupSetupScreen';
import { tr } from '../lib/i18n';
import { spot } from '../tour/spots';

export type TabKey = 'today' | 'chat' | 'plans' | 'play' | 'us';

const TABS: { key: TabKey; label: string; color: string; Icon: typeof SunIcon }[] = [
  { key: 'today', label: tr('Today'), color: colors.sun, Icon: SunIcon },
  { key: 'chat', label: tr('Chat'), color: colors.sky, Icon: ChatIcon },
  { key: 'plans', label: tr('Plans'), color: colors.pink, Icon: PinIcon },
  { key: 'play', label: tr('Play'), color: colors.mint, Icon: DiceIcon },
  { key: 'us', label: tr('Us'), color: colors.violetSoft, Icon: UsIcon },
];

export function Header({ onSettings }: { onSettings?: () => void }) {
  const { me, group, groups, switchGroup } = useStore();
  const [open, setOpenState] = useState(false);
  const [adding, setAdding] = useState(false);
  const insets = useSafeAreaInsets();
  // The dimmed background fades in place while only the card slides up from the bottom.
  const slide = useRef(new Animated.Value(0)).current;
  const setOpen = (next: boolean) => {
    if (next) {
      setOpenState(true);
      Animated.timing(slide, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else {
      Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
        setOpenState(false);
        setAdding(false);
      });
    }
  };

  return (
    <View style={styles.header}>
      <Pressable ref={spot('header.group')} collapsable={false} style={styles.groupPill} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Switch group">
        <View style={styles.groupDot} />
        <Text style={styles.groupName} numberOfLines={1}>
          {group?.name ?? tr('Orbit')}
        </Text>
        <ChevronDown />
      </Pressable>
      <View style={styles.stats}>
        <View ref={spot('header.stats')} collapsable={false} style={styles.stats}>
          <View style={[styles.stat, { backgroundColor: colors.card }]} accessibilityLabel={`${me.streak}-day streak`}>
            <FlameIcon size={16} />
            <Text style={styles.statText}>{me.streak}</Text>
          </View>
          <View style={[styles.stat, { backgroundColor: colors.sun }]} accessibilityLabel={`${me.points} points this week`}>
            <Text style={[styles.statText, { color: onBright }]}>{tr('{0} pts', me.points)}</Text>
          </View>
        </View>
        {onSettings && (
          <Pressable ref={spot('header.settings')} collapsable={false} onPress={onSettings} style={styles.gear} accessibilityRole="button" accessibilityLabel={tr('Settings')} hitSlop={6}>
            <GearIcon size={20} />
          </Pressable>
        )}
      </View>

      <Modal visible={open} animationType="none" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: slide }]}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        </Animated.View>
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: 24 + insets.bottom },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [700, 0] }) }] },
          ]}
        >
          {adding ? (
            <View style={{ height: 560 }}>
              <GroupSetupScreen
                onCancel={() => setAdding(false)}
                onDone={() => {
                  setAdding(false);
                  setOpen(false);
                }}
              />
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              <Text style={type.title}>{tr('Your groups')}</Text>
              {groups.map((g) => {
                const on = g.id === group?.id;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => {
                      switchGroup(g.id);
                      setOpen(false);
                    }}
                    style={[styles.groupRow, on && { backgroundColor: colors.violetSoft }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={type.bodyStrong}>{g.name}</Text>
                    <Text style={type.small}>{on ? tr('Open now') : tr('Code {0}', g.inviteCode)}</Text>
                  </Pressable>
                );
              })}
              <Button label={tr('Start or join another group')} variant="sun" icon={<PlusIcon />} onPress={() => setAdding(true)} />
            </ScrollView>
          )}
        </Animated.View>
      </Modal>
    </View>
  );
}

/** A small counter on a tab (new chat messages). Pops when the number goes up. */
function TabBadge({ count }: { count: number }) {
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(count);
  useEffect(() => {
    if (count > last.current) {
      pop.setValue(0.5);
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
    }
    last.current = count;
  }, [count, pop]);
  if (count <= 0) return null;
  return (
    <Animated.View style={[styles.badge, { transform: [{ scale: pop }] }]} pointerEvents="none">
      <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
    </Animated.View>
  );
}

export function TabBar({
  active,
  onChange,
  badges = {},
}: {
  active: TabKey;
  onChange: (t: TabKey) => void;
  badges?: Partial<Record<TabKey, number>>;
}) {
  return (
    <View style={[styles.tabBar, sticker(3)]}>
      {TABS.map(({ key, label, color, Icon }) => {
        const on = key === active;
        return (
          <Pressable
            key={key}
            ref={spot(`tab.${key}`)}
            collapsable={false}
            onPress={() => onChange(key)}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={badges[key] ? `${label}, ${badges[key]} new` : label}
          >
            <View style={[styles.tabIcon, on && { backgroundColor: color, borderColor: colors.ink }]}>
              <Icon size={24} color={on ? textOn(color) : colors.ink} fill={on && textOn(color) === onBright ? onBrightFill : 'none'} />
              <TabBadge count={on ? 0 : (badges[key] ?? 0)} />
            </View>
            <Text style={[styles.tabLabel, on && { fontFamily: fonts.bodyBold, color: colors.ink }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ToastBanner({ toast }: { toast: Toast }) {
  const y = useRef(new Animated.Value(-140)).current;
  useEffect(() => {
    if (!toast) return;
    y.setValue(-140);
    Animated.sequence([
      Animated.spring(y, { toValue: 0, friction: 6, useNativeDriver: true }),
      Animated.delay(toast.kind === 'error' ? 4000 : 2200),
      Animated.timing(y, { toValue: -140, duration: 250, useNativeDriver: true }),
    ]).start();
  }, [toast, y]);
  if (!toast) return null;
  const error = toast.kind === 'error';
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.toast, sticker(3), error && { backgroundColor: colors.tintRed }, { transform: [{ translateY: y }] }]}
    >
      <Text style={[styles.toastText, !error && { color: onBright }]}>{toast.text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  groupPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 11,
    flexShrink: 1,
  },
  groupDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.violet, borderWidth: 2, borderColor: colors.ink },
  groupName: { fontFamily: fonts.display, fontSize: 17, color: colors.ink, flexShrink: 1 },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gear: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 9,
  },
  statText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  backdrop: { backgroundColor: 'rgba(26, 20, 70, 0.35)' },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: outline,
    borderColor: colors.ink,
    maxHeight: '85%',
    overflow: 'hidden', // keeps everything inside the rounded corners
  },
  groupRow: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, padding: 14, backgroundColor: colors.card, gap: 2 },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: colors.card,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 28,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  tabIcon: { width: 44, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  badge: {
    position: 'absolute',
    top: -7,
    right: -9,
    minWidth: 21,
    height: 21,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: colors.pink,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14, color: '#FFFFFF' },
  tabLabel: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.inkSoft },
  toast: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    alignItems: 'center',
    backgroundColor: colors.sun,
    borderWidth: outline,
    borderColor: colors.ink,
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 18,
    zIndex: 50,
  },
  toastText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink, textAlign: 'center' },
});
