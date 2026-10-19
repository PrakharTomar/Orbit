// Us → Home screen widget (Android app only): add the Orbit widget with one tap.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { pinWidget, widgetSupported } from '../widget';
import { tr } from '../lib/i18n';
import { colors, type } from '../theme';
import { Button, Card } from './ui';

export function WidgetCard() {
  const [note, setNote] = useState<string | null>(null);
  if (!widgetSupported) return null;
  return (
    <Card tint={colors.tintGold} style={{ gap: 10 }}>
      <Text style={type.bodyStrong}>{tr('🔥 Streak widget')}</Text>
      <Text style={type.small}>{tr('See your streak on your home screen. The Orbit sun smiles once you’ve posted today.')}</Text>
      <View style={{ flexDirection: 'row' }}>
        <Button
          label={tr('Add to home screen')}
          small
          onPress={async () => {
            const ok = await pinWidget();
            setNote(ok ? null : tr('Long-press your home screen, tap Widgets, then find Orbit.'));
          }}
        />
      </View>
      {note && <Text style={type.small}>{note}</Text>}
    </Card>
  );
}
