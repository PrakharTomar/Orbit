// Us → the "You" card: your avatar and name, and changing the name your group sees.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { tr } from '../lib/i18n';
import { colors, fonts, outline, sticker, type } from '../theme';
import { Avatar, Button } from './ui';

// Letters, numbers, spaces and a little punctuation; emoji are fine too. Up to 30 characters.
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export function ProfileCard() {
  const { me, setName, busy, mode } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setDraft] = useState(me.name);
  const next = clean(name);
  const ok = next.length >= 1 && next.length <= 30 && next !== me.name;

  return (
    <View style={[styles.card, sticker(4)]}>
      <View style={styles.row}>
        <Avatar member={me} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={type.small}>{tr('Your name in the group')}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {me.name}
          </Text>
        </View>
        {!editing && (
          <Button
            label={tr('Change')}
            small
            variant="secondary"
            onPress={() => {
              setDraft(me.name);
              setEditing(true);
            }}
          />
        )}
      </View>
      {editing && (
        <View style={{ gap: 8, marginTop: 12 }}>
          <TextInput
            value={name}
            onChangeText={setDraft}
            maxLength={30}
            autoFocus
            placeholder={tr('What should friends call you?')}
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
            accessibilityLabel={tr('Your name')}
            returnKeyType="done"
          />
          <Text style={type.small}>{tr('Everyone in your groups sees this name. Your avatar uses its first letter.')}</Text>
          <View style={styles.row}>
            <Button
              label={busy ? tr('Saving…') : tr('Save')}
              small
              disabled={busy || !ok}
              onPress={async () => {
                if (await setName(next)) setEditing(false);
              }}
            />
            <Button label={tr('Cancel')} small variant="secondary" onPress={() => setEditing(false)} />
          </View>
          {mode === 'sample' && <Text style={type.small}>{tr('Preview: only changes the sample group.')}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, backgroundColor: colors.card, borderRadius: 22, borderWidth: outline, borderColor: colors.ink, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.ink },
  input: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
