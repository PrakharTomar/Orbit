// Hand-drawn style icons, all on a 24×24 grid.
import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

type Props = { size?: number; color?: string; fill?: string };

const stroke = { strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function SunIcon({ size = 26, color = colors.ink, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={4.5} stroke={color} fill={fill} {...stroke} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const r = (a * Math.PI) / 180;
        return (
          <Line
            key={a}
            x1={12 + Math.cos(r) * 7.5}
            y1={12 + Math.sin(r) * 7.5}
            x2={12 + Math.cos(r) * 10}
            y2={12 + Math.sin(r) * 10}
            stroke={color}
            {...stroke}
          />
        );
      })}
    </Svg>
  );
}

export function ChatIcon({ size = 26, color = colors.ink, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9l-5 4v-4H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"
        stroke={color}
        fill={fill}
        {...stroke}
      />
    </Svg>
  );
}

export function PinIcon({ size = 26, color = colors.ink, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 22s7-7.2 7-12.5a7 7 0 1 0-14 0C5 14.8 12 22 12 22z" stroke={color} fill={fill} {...stroke} />
      <Circle cx={12} cy={9.5} r={2.5} stroke={color} fill={colors.card} {...stroke} />
    </Svg>
  );
}

export function DiceIcon({ size = 26, color = colors.ink, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={3} y={3} width={18} height={18} rx={5} stroke={color} fill={fill} {...stroke} />
      <Circle cx={8.5} cy={8.5} r={1.4} fill={color} />
      <Circle cx={15.5} cy={15.5} r={1.4} fill={color} />
      <Circle cx={12} cy={12} r={1.4} fill={color} />
    </Svg>
  );
}

export function UsIcon({ size = 26, color = colors.ink, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={8.5} cy={8} r={3.5} stroke={color} fill={fill} {...stroke} />
      <Circle cx={16.5} cy={9.5} r={3} stroke={color} fill={fill} {...stroke} />
      <Path d="M2.5 20c0-3.6 2.7-6 6-6s6 2.4 6 6" stroke={color} fill={fill} {...stroke} />
      <Path d="M15 14.2c3.4-.6 6.5 1.6 6.5 5.3" stroke={color} fill="none" {...stroke} />
    </Svg>
  );
}

export function PlusIcon({ size = 20, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1={12} y1={5} x2={12} y2={19} stroke={color} {...stroke} strokeWidth={2.8} />
      <Line x1={5} y1={12} x2={19} y2={12} stroke={color} {...stroke} strokeWidth={2.8} />
    </Svg>
  );
}

export function SendIcon({ size = 22, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M3.5 11.5L20.5 4l-6.5 17-3-7.5-7.5-2z" stroke={color} fill="none" {...stroke} />
    </Svg>
  );
}

export function ChevronDown({ size = 16, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 9l6 6 6-6" stroke={color} fill="none" {...stroke} strokeWidth={2.8} />
    </Svg>
  );
}

export function LockIcon({ size = 16, color = colors.inkSoft }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={5} y={10.5} width={14} height={10} rx={2.5} stroke={color} fill="none" {...stroke} />
      <Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke={color} fill="none" {...stroke} />
    </Svg>
  );
}

export function FlameIcon({ size = 18, color = colors.orange }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 22c4 0 7-2.8 7-6.8 0-4.2-3.3-6.4-4.4-10.7-2.5 1.6-3.4 4-3.6 5.9-1-1-1.6-2.3-1.8-3.6C7 8.6 5 11.7 5 15.2 5 19.2 8 22 12 22z"
        fill={color}
        stroke={colors.ink}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CameraIcon({ size = 22, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M4 7.5h3l1.8-2.5h6.4L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 4 7.5z"
        stroke={color}
        fill="none"
        {...stroke}
      />
      <Circle cx={12} cy={13.5} r={3.6} stroke={color} fill="none" {...stroke} />
    </Svg>
  );
}

export function BellIcon({ size = 18, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2z" stroke={color} fill="none" {...stroke} />
      <Path d="M10 21a2.2 2.2 0 0 0 4 0" stroke={color} fill="none" {...stroke} />
    </Svg>
  );
}

/** A classic cog (six rounded teeth around a ring). */
export function GearIcon({ size = 20, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke={color}
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} fill="none" strokeWidth={2} />
    </Svg>
  );
}

export function BackIcon({ size = 22, color = colors.ink }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M15 5l-7 7 7 7" stroke={color} fill="none" {...stroke} strokeWidth={2.8} />
    </Svg>
  );
}
