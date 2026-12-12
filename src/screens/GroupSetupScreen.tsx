// Start a new group or join a friend's with their invite code. When Orbit is at its user limit
// (migration 0039), new people see "Orbit is full right now" here instead, with Check again.
import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card } from '../components/ui';
import { useStore } from '../state/store';
import { colors, fonts, type } from '../theme';
import { tr } from '../lib/i18n';
import { db } from '../lib/supabase';

export function GroupSetupScreen({ onDone, onCancel, initialCode }: { onDone?: () => void; onCancel?: () => void; initialCode?: string }) {
  const { createGroup, joinGroup, busy, signOut, mode } = useStore();
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode ?? '');
  const [full, setFull] = useState<{ cap: number } | null>(null);
  const [checking, setChecking] = useState(false);

  const checkRoom = useCallback(async () => {
    if (mode !== 'live') return;
    setChecking(true);
    try {
      const { data } = await db().rpc('my_waitlist');
      const w = data as { waiting?: boolean; cap?: number } | null;
      setFull(w?.waiting ? { cap: w.cap ?? 1000 } : null);
    } catch {
      // Offline: show the usual screen; the server still checks when they join.
    } finally {
      setChecking(false);
    }
  }, [mode]);
  useEffect(() => {
    checkRoom();
  }, [checkRoom]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={type.hero}>{tr('Find your orbit')}</Text>
        <Text style={[type.body, { color: colors.inkSoft, marginTop: 6 }]}>
          {tr('A group is up to 15 friends. Start one and share the code, or join with a code a friend sent you.')}
        </Text>

        {full && (
          <Card style={styles.card} tint={colors.tintGold}>
            <Text style={type.heading}>{tr('⏳ Orbit is full right now')}</Text>
            <Text style={type.body}>
              {tr(
                'We’re letting people in a few at a time, and all {0} spots are taken. You’re on the waiting list: when a spot opens, you can start or join a group right here.',
                full.cap.toLocaleString('en-IN')
              )}
            </Text>
            <Button label={checking ? tr('Checking…') : tr('Check again')} variant="secondary" small disabled={checking} onPress={checkRoom} />
          </Card>
        )}

        {!full && (
          <>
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
          </>
        )}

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
