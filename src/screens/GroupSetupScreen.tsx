// Start a new group or join a friend's with their invite code.
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card } from '../components/ui';
import { useStore } from '../state/store';
import { colors, fonts, type } from '../theme';
import { tr } from '../lib/i18n';

export function GroupSetupScreen({ onDone, onCancel, initialCode }: { onDone?: () => void; onCancel?: () => void; initialCode?: string }) {
  const { createGroup, joinGroup, busy, signOut, mode } = useStore();
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode ?? '');

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={type.hero}>{tr('Find your orbit')}</Text>
        <Text style={[type.body, { color: colors.inkSoft, marginTop: 6 }]}>
          {tr('A group is up to 15 friends. Start one and share the code, or join with a code a friend sent you.')}
        </Text>

        <Card style={styles.card} tint={colors.tintCream}>
          <Text style={type.heading}>{tr('Join a group')}</Text>
          <TextInput
            value={code}
            onChangeText={(t) =>
              setCode(
                t
                  .toUpperCase()
                  .replace(/[^0-9A-Z]/g, '')
                  .slice(0, 6)
              )
            }
            placeholder={tr('6-letter invite code')}
            placeholderTextColor={colors.inkSoft}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[styles.input, styles.codeInput]}
          />
          <Button
            label={busy ? tr('Joining…') : tr('Join group')}
            disabled={busy || code.length !== 6}
            onPress={async () => {
              await joinGroup(code);
              onDone?.();
            }}
          />
        </Card>

        <Card style={styles.card}>
          <Text style={type.heading}>{tr('Start a new group')}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={40}
            placeholder={tr('Group name, e.g. The Gang')}
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
          />
          <Button
            label={busy ? tr('Creating…') : tr('Create group')}
            variant="sun"
            disabled={busy || !name.trim()}
            onPress={async () => {
              await createGroup(name.trim());
              onDone?.();
            }}
          />
          <Text style={[type.small, { marginTop: 10 }]}>{tr('You’ll get an invite code to send to your friends.')}</Text>
        </Card>

        <View style={{ marginTop: 20, gap: 10 }}>
          {onCancel && <Button label={tr('Back')} variant="secondary" small onPress={onCancel} />}
          {!onCancel && mode === 'live' && <Button label={tr('Sign out')} variant="secondary" small onPress={signOut} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 },
  card: { marginTop: 20, gap: 12 },
  input: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  codeInput: { fontFamily: fonts.display, fontSize: 24, letterSpacing: 6, textAlign: 'center' },
});
