// If a screen crashes, show a friendly card with a restart button instead of a blank app.
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { reportError } from '../lib/errors';
import { colors, type } from '../theme';
import { Button } from './ui';
import { tr } from '../lib/i18n';

type State = { failed: boolean };

/**
 * `local`: a small boundary around one part (like a game), so a bug there shows a note in that spot and
 * the rest of the app carries on, instead of the whole-app "Orbit tripped" screen.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode; local?: boolean; onClose?: () => void }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    reportError(error, `screen ${(info.componentStack ?? '').trim().split('\n')[0] ?? ''}`.slice(0, 120));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.local) {
      return (
        <View style={styles.local}>
          <Text style={type.heading}>{tr('Something went wrong here')}</Text>
          <Text style={[type.body, { textAlign: 'center' }]}>{tr('We’ve been told about it. Try again, or close this and open it once more.')}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label={tr('Try again')} small onPress={() => this.setState({ failed: false })} />
            {this.props.onClose && <Button label={tr('Close')} small variant="secondary" onPress={this.props.onClose} />}
          </View>
        </View>
      );
    }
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
  local: { alignItems: 'center', gap: 10, padding: 20, margin: 16, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.card },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colors.paper },
});
