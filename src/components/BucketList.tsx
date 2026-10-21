// The group's bucket list: things to do together someday. Anyone adds one; ticking it off needs a photo
// of the group doing it, which also goes to the chat. Done items become a little wall of memories.
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../state/store';
import { UNKNOWN_MEMBER } from '../state/types';
import { pickPhoto } from '../lib/pickPhoto';
import { tr } from '../lib/i18n';
import { colors, fonts, outline, type } from '../theme';
import { Button, Card, SectionTitle } from './ui';

export function BucketList({ onPlan }: { onPlan: (title: string) => void }) {
  const { bucket, members, me, busy, addBucketItem, removeBucketItem, completeBucketItem } = useStore();
  const [text, setText] = useState('');
  const open = bucket.filter((b) => !b.doneAt);
  const done = bucket.filter((b) => b.doneAt).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const name = (id: string | null) => (id === me.id ? tr('you') : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const isAdmin = me.role === 'admin';

  const add = async () => {
    const t = text.trim();
    if (!t) return;
    await addBucketItem(t);
    setText('');
  };
  const tickOff = async (id: string) => {
    const uri = await pickPhoto();
    if (uri) await completeBucketItem(id, uri);
  };

  return (
    <View>
      <SectionTitle title={tr('Bucket list')} />
      <Text style={[type.small, { marginBottom: 10 }]}>
        {tr('Things to do together someday. Tick one off with a photo of you doing it: it goes to the chat too.')}
      </Text>
      <View style={styles.addRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          maxLength={80}
          placeholder={tr('Add something, e.g. Sunrise trek at Triund')}
          placeholderTextColor={colors.inkSoft}
          style={styles.input}
          accessibilityLabel={tr('Add to the bucket list')}
        />
        <Button label={tr('Add')} small onPress={add} disabled={busy || !text.trim()} />
      </View>

      <View style={{ gap: 8, marginTop: 10 }}>
        {open.map((b) => (
          <Card key={b.id} style={styles.item}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{b.title}</Text>
              <Text style={type.small}>{tr('Added by {0}', name(b.createdBy))}</Text>
            </View>
            <View style={styles.actions}>
              <Button label={tr('Plan it')} small variant="secondary" onPress={() => onPlan(b.title)} />
              <Button label={tr('Done 📷')} small onPress={() => tickOff(b.id)} disabled={busy} />
              {(b.createdBy === me.id || isAdmin) && (
                <Pressable onPress={() => removeBucketItem(b.id)} accessibilityRole="button" accessibilityLabel={tr('Remove')} hitSlop={8}>
                  <Text style={styles.remove}>✕</Text>
                </Pressable>
              )}
            </View>
          </Card>
        ))}
        {open.length === 0 && <Text style={[type.body, { color: colors.inkSoft }]}>{tr('Nothing on the list yet. What should you all do someday?')}</Text>}
      </View>

      {done.length > 0 && (
        <>
          <Text style={[type.bodyStrong, { marginTop: 16, marginBottom: 8 }]}>{tr('Done together ({0})', done.length)}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
            {done.map((b) => (
              <View key={b.id} style={styles.memory}>
                {b.photo ? <Image source={b.photo} style={styles.photo} /> : <View style={[styles.photo, { backgroundColor: colors.tintMint }]} />}
                <Text style={styles.memoryTitle} numberOfLines={2}>
                  ✅ {b.title}
                </Text>
                <Text style={type.small}>
                  {tr('by {0} · {1}', name(b.doneBy), new Date(b.doneAt ?? 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}
                </Text>
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.card,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  remove: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.inkSoft, paddingHorizontal: 4 },
  memory: { width: 170, borderRadius: 18, borderWidth: outline, borderColor: colors.ink, backgroundColor: colors.card, padding: 8, gap: 4 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 12 },
  memoryTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
