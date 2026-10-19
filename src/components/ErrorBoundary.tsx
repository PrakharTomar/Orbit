// If a screen crashes, show a friendly card with a restart button instead of a blank app.
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { reportError } from '../lib/errors';
import { colors, type } from '../theme';
import { Button } from './ui';
import { tr } from '../lib/i18n';

type State = { failed: boolean };

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    reportError(error, `screen ${(info.componentStack ?? '').trim().split('\n')[0] ?? ''}`.slice(0, 120));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.wrap}>
        <Text style={type.title}>{tr('Oops, Orbit tripped')}</Text>
        <Text style={[type.body, { textAlign: 'center' }]}>{tr('We’ve been told about it. Restart and you’ll be back where you were.')}</Text>
        <Button
          label={tr('Restart Orbit')}
          onPress={() =>
            Platform.OS === 'web' ? this.setState({ failed: false }) : Updates.reloadAsync().catch(() => this.setState({ failed: false }))
          }
        />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colors.paper },
});
