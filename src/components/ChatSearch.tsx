// Chat search: type a word, see every message with it (the whole chat, newest first). Tap one to jump to
// it in the chat; if it's too old to be on screen, it opens here with the messages around it.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Modal } from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { FoundMessage, UNKNOWN_MEMBER } from '../state/types';
import { colors, fonts, outline, type } from '../theme';
import { Avatar, Button } from './ui';
import { shortDate, timeLabel, todayIST } from '../lib/dates';
import { tr } from '../lib/i18n';

/** "12 Oct, 7:40 pm" */
function when(at: string): string {
  const t = Date.parse(at);
  if (isNaN(t)) return '';
  return `${shortDate(todayIST(t))}, ${timeLabel(at)}`;
}

/** The text with every match of the words in bold. */
function Highlight({ text, words }: { text: string; words: string }) {
  const q = words.trim().toLowerCase();
  if (q.length < 2) return <Text style={type.body}>{text}</Text>;
  const parts: { t: string; hit: boolean }[] = [];
  let i = 0;
  const lower = text.toLowerCase();
  while (i < text.length) {
    const j = lower.indexOf(q, i);
    if (j < 0) {
      parts.push({ t: text.slice(i), hit: false });
      break;
    }
    if (j > i) parts.push({ t: text.slice(i, j), hit: false });
    parts.push({ t: text.slice(j, j + q.length), hit: true });
    i = j + q.length;
  }
  return (
    <Text style={type.body} numberOfLines={3}>
      {parts.map((p, k) => (
        <Text key={k} style={p.hit ? styles.hit : undefined}>
          {p.t}
        </Text>
      ))}
    </Text>
  );
}

export function ChatSearch({
  visible,
  context,
  onClose,
  onJump,
  isLoaded,
}: {
  visible: boolean;
  context?: string | null; // open straight on this message (with the messages around it)
  onClose: () => void;
  onJump: (messageId: string) => void;
  isLoaded: (messageId: string) => boolean;
}) {
  const { searchMessages, messageContext, members, me } = useStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoundMessage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [around, setAround] = useState<{ id: string; list: FoundMessage[] } | null>(null);
  const asked = useRef(0);
  const nameOf = (id: string) => (id === me.id ? tr('You') : (members.find((m) => m.id === id) ?? UNKNOWN_MEMBER).name);
  const memberOf = (id: string) => members.find((m) => m.id === id) ?? UNKNOWN_MEMBER;

  // Search as you type (a moment after you stop).
  useEffect(() => {
    if (!visible) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      return;
    }
    const n = ++asked.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const found = await searchMessages(q);
      if (n !== asked.current) return;
      setResults(found);
      setLoading(false);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, visible]);

  async function showAround(id: string) {
    setAround({ id, list: [] });
    const list = await messageContext(id);
    setAround({ id, list });
  }

  useEffect(() => {
    if (visible && context) showAround(context);
    if (!visible) {
      setAround(null);
      setQuery('');
      setResults(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, context]);

  function open(id: string) {
    if (isLoaded(id)) {
      onClose();
      setTimeout(() => onJump(id), 250);
    } else showAround(id);
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={around && !context ? () => setAround(null) : onClose}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.head}>
          {around ? (
            <Text style={[type.title, { flex: 1 }]}>{tr('In the chat')}</Text>
          ) : (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={tr('Search the chat')}
              placeholderTextColor={colors.inkSoft}
              style={styles.input}
              autoFocus
              returnKeyType="search"
            />
          )}
          <Button
            label={around && !context ? tr('Back') : tr('Close')}
            small
            variant="secondary"
            onPress={around && !context ? () => setAround(null) : onClose}
          />
        </View>

        {around ? (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            {around.list.length === 0 ? (
              <ActivityIndicator color={colors.violet} style={{ marginTop: 30 }} />
            ) : (
              around.list.map((m) => (
                <View key={m.id} style={[styles.result, m.id === around.id && styles.focus]}>
                  <Avatar member={memberOf(m.memberId)} size={30} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.meta}>
                      {nameOf(m.memberId)} · {when(m.at)}
                    </Text>
                    <Highlight text={m.text} words={m.id === around.id ? query : ''} />
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
            {query.trim().length < 2 ? (
              <Text style={[type.small, { textAlign: 'center', marginTop: 20 }]}>{tr('Type a word or two to find old messages.')}</Text>
            ) : loading && !results ? (
              <ActivityIndicator color={colors.violet} style={{ marginTop: 30 }} />
            ) : results && results.length === 0 ? (
              <Text style={[type.small, { textAlign: 'center', marginTop: 20 }]}>{tr('Nothing found for “{0}”.', query.trim())}</Text>
            ) : (
              (results ?? []).map((m) => (
                <Pressable key={m.id} onPress={() => open(m.id)} style={styles.result} accessibilityRole="button">
                  <Avatar member={memberOf(m.memberId)} size={30} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.meta}>
                      {nameOf(m.memberId)} · {when(m.at)}
                    </Text>
                    <Highlight text={m.text} words={query} />
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.paper, width: '100%', maxWidth: 440, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  input: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  result: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.line,
    padding: 10,
  },
  focus: { borderColor: colors.violet, borderWidth: outline, backgroundColor: colors.violetSoft },
  meta: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  hit: { fontFamily: fonts.bodyBold, backgroundColor: colors.tintGold },
});
