// Small reusable pieces: buttons, cards, avatars, chips.
import React from 'react';
import { Pressable, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { colors, fonts, outline, sticker, textOn, type } from '../theme';
import { Member } from '../state/types';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'sun';
  icon?: React.ReactNode;
  style?: ViewStyle;
  small?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', icon, style, small, disabled }: ButtonProps) {
  const bg = variant === 'primary' ? colors.violet : variant === 'sun' ? colors.sun : colors.card;
  const fg = variant === 'primary' ? colors.onAccent : textOn(bg);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.5 : 1 },
        pressed ? { transform: [{ translateX: 2 }, { translateY: 2 }], ...sticker(1) } : sticker(small ? 2 : 4),
        style,
      ]}
    >
      {icon}
      <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style, tint }: { children: React.ReactNode; style?: ViewStyle; tint?: string }) {
  return <View style={[styles.card, tint ? { backgroundColor: tint } : null, style]}>{children}</View>;
}

export function Avatar({ member, size = 40, dashed, style }: { member: Member; size?: number; dashed?: boolean; style?: ViewStyle }) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: dashed ? colors.paper : member.color,
          borderWidth: outline,
          borderColor: colors.ink,
          borderStyle: dashed ? 'dashed' : 'solid',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.42, color: dashed ? colors.inkSoft : textOn(member.color) }}>
        {member.name[0]}
      </Text>
    </View>
  );
}

export function Chip({ label, color = colors.card, textStyle, style }: { label: string; color?: string; textStyle?: TextStyle; style?: ViewStyle }) {
  return (
    <View style={[styles.chip, { backgroundColor: color }, style]}>
      <Text style={[styles.chipText, { color: textOn(color) }, textStyle]}>{label}</Text>
    </View>
  );
}

export function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={type.title}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: outline,
    borderColor: colors.ink,
  },
  buttonSmall: { paddingVertical: 8, paddingHorizontal: 14 },
  buttonText: { fontFamily: fonts.bodyBold, fontSize: 16 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: outline,
    borderColor: colors.ink,
    padding: 16,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingVertical: 5,
    paddingHorizontal: 11,
    alignSelf: 'flex-start',
  },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
});
