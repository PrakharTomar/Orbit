// A photo shown whole, at its own shape: a tall photo shows tall and a wide one wide, filling the width
// it's given, instead of being cropped into a square. (Very tall or very wide ones are capped and shown
// in full inside the frame.)
import React, { useEffect, useState } from 'react';
import { Image, ImageSourcePropType, ImageStyle, StyleProp, View } from 'react-native';
import { colors } from '../theme';

const TALLEST = 9 / 16; // a phone screenshot
const WIDEST = 2;

function sizeOf(source: ImageSourcePropType): Promise<{ w: number; h: number } | null> {
  const uri = typeof source === 'object' && source && 'uri' in source ? (source as { uri?: string }).uri : undefined;
  if (uri) {
    return new Promise((resolve) => Image.getSize(uri, (w, h) => resolve({ w, h }), () => resolve(null)));
  }
  const asset = Image.resolveAssetSource(source as never);
  return Promise.resolve(asset?.width && asset?.height ? { w: asset.width, h: asset.height } : null);
}

export function FitPhoto({ source, style }: { source: ImageSourcePropType; style?: StyleProp<ImageStyle> }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const key = typeof source === 'object' && source && 'uri' in source ? (source as { uri?: string }).uri : String(source);
  useEffect(() => {
    let live = true;
    sizeOf(source).then((s) => live && setRatio(s ? s.w / s.h : 4 / 5));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const shown = Math.min(WIDEST, Math.max(TALLEST, ratio ?? 4 / 5));
  return (
    <View style={{ width: '100%', aspectRatio: shown }}>
      <Image source={source} resizeMode="contain" style={[{ width: '100%', height: '100%', backgroundColor: colors.line }, style]} />
    </View>
  );
}
