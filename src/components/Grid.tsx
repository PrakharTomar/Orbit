// A grid with exact cell sizes: it measures its own width, then sizes every cell in pixels.
// (Percent widths that also grow made Android draw tiles shorter than the space they took.)
import React, { useState } from 'react';
import { View, ViewStyle } from 'react-native';

export function Grid({
  columns,
  gap,
  aspect = 1, // height ÷ width of each cell
  children,
  style,
}: {
  columns: number;
  gap: number;
  aspect?: number;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const [width, setWidth] = useState(0);
  const cell = width > 0 ? Math.floor((width - gap * (columns - 1)) / columns) : 0;
  const items = React.Children.toArray(children);
  return (
    <View
      style={[{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: gap }, style]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {cell > 0 &&
        items.map((child, i) => (
          <View key={i} style={{ width: cell, height: Math.round(cell * aspect) }}>
            {child}
          </View>
        ))}
    </View>
  );
}
