// A 3-column grid of square photos, used for the daily collage.
import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

export function Collage({ photos, gap = 6, radius = 12 }: { photos: ImageSourcePropType[]; gap?: number; radius?: number }) {
  return (
    <View style={[styles.grid, { gap }]}>
      {photos.map((src, i) => (
        <View key={i} style={[styles.cell, { borderRadius: radius }]}>
          <Image source={src} style={styles.img} resizeMode="cover" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  img: { width: '100%', height: '100%' },
  cell: { width: '31.5%', aspectRatio: 1, flexGrow: 1, overflow: 'hidden', borderWidth: 2, borderColor: colors.ink },
});
