// The full emoji picker for reactions: opened from "+" in the reaction row. A bottom sheet with a
// few tabs of hand-picked emojis (what friends actually react with), plus your recent ones first.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal } from './AppModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, outline } from '../theme';
import { tr } from '../lib/i18n';
import { tap } from '../lib/haptics';

const SETS: { key: string; label: string; emojis: string[] }[] = [
  {
    key: 'faces',
    label: '😀',
    emojis: [
      '😂',
      '🤣',
      '😭',
      '🥹',
      '😊',
      '😍',
      '🥰',
      '😘',
      '😜',
      '🤪',
      '😎',
      '🥳',
      '🤩',
      '😏',
      '😌',
      '🤭',
      '🫣',
      '😴',
      '🤯',
      '😱',
      '😳',
      '🥺',
      '😤',
      '😡',
      '🤔',
      '🙄',
      '😬',
      '🫠',
      '🤗',
      '😇',
      '🤡',
      '💀',
    ],
  },
  {
    key: 'hands',
    label: '👍',
    emojis: ['👍', '👎', '👏', '🙌', '🙏', '💪', '🤝', '✌️', '🤞', '👌', '🫶', '👀', '🤙', '👋', '🫡', '🤌', '☝️', '✋', '🙋', '🤷', '🤦', '💅'],
  },
  {
    key: 'hearts',
    label: '❤️',
    emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🩷', '💔', '❤️‍🔥', '💕', '💯', '✨', '⭐', '🌟', '💥', '💫'],
  },
  {
    key: 'fun',
    label: '🎉',
    emojis: [
      '🔥',
      '🎉',
      '🎂',
      '🎁',
      '🍕',
      '🍔',
      '🍜',
      '☕',
      '🍻',
      '🧋',
      '🏏',
      '⚽',
      '🎮',
      '🎵',
      '🎬',
      '📸',
      '🚇',
      '🛺',
      '📍',
      '💸',
      '🏆',
      '🥂',
      '🙈',
      '🐐',
    ],
  },
];

const RECENT_KEY = 'orbit.recentEmojis';

export async function rememberEmoji(e: string) {
  try {
    const now = JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) ?? '[]') as string[];
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify([e, ...now.filter((x) => x !== e)].slice(0, 16)));
  } catch {
    // Recents are a nicety.
  }
}

export function EmojiPicker({
  open,
  current,
  onPick,
  onClose,
}: {
  open: boolean;
  current: string | null;
  onPick: (e: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('recent');
  const [recent, setRecent] = useState<string[]>([]);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!open) return;
    AsyncStorage.getItem(RECENT_KEY)
      .then((v) => {
        const list = v ? (JSON.parse(v) as string[]) : [];
        setRecent(list);
        setTab(list.length ? 'recent' : 'faces');
      })
      .catch(() => setTab('faces'));
    slide.setValue(0);
    Animated.timing(slide, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, slide]);

  const tabs = [...(recent.length ? [{ key: 'recent', label: '🕘', emojis: recent }] : []), ...SETS];
  const shown = tabs.find((t) => t.key === tab) ?? tabs[0];

  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: slide }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={tr('Close')} />
      </Animated.View>
      <View style={{ flex: 1 }} pointerEvents="box-none" />
      <Animated.View
        style={[
          styles.sheet,
          { paddingBottom: 12 + insets.bottom },
          { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) }] },
        ]}
      >
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((t) => (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[styles.tab, t.key === shown.key && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: t.key === shown.key }}
            >
              <Text style={styles.tabEmoji}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={styles.grid}>
          {shown.emojis.map((e) => (
            <Pressable
              key={e}
              onPress={() => {
                tap();
                rememberEmoji(e);
                onPick(e);
              }}
              style={[styles.cell, e === current && styles.cellOn]}
              accessibilityRole="button"
              accessibilityLabel={`React ${e}`}
            >
              <Text style={styles.emoji}>{e}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(26, 20, 70, 0.35)' },
  sheet: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: outline,
    borderColor: colors.ink,
    paddingTop: 12,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  tabs: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 999, borderWidth: 2, borderColor: 'transparent' },
  tabOn: { borderColor: colors.ink, backgroundColor: colors.card },
  tabEmoji: { fontSize: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' },
  cell: { width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  cellOn: { backgroundColor: colors.violetSoft },
  emoji: { fontSize: 28, fontFamily: fonts.body },
});
