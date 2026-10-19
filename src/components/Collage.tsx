// A 3-column grid of square photos, used for the daily collage.
import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { Grid } from './Grid';

export function Collage({ photos, gap = 6, radius = 12 }: { photos: ImageSourcePropType[]; gap?: number; radius?: number }) {
  return (
    <Grid columns={3} gap={gap}>
      {photos.map((src, i) => (
        <View key={i} style={[styles.cell, { borderRadius: radius }]}>
          <Image source={src} style={styles.img} resizeMode="cover" />
        </View>
      ))}
    </Grid>
  );
}

const styles = StyleSheet.create({
  img: { width: '100%', height: '100%' },
  cell: { flex: 1, overflow: 'hidden', borderWidth: 2, borderColor: colors.ink },
});
