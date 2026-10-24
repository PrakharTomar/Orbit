// Quick feedback, at the very bottom of the Us tab: a star rating and/or a few words. It goes straight to
// Orbit's maker (with a notification), so problems and ideas from friends' phones aren't missed.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card } from './ui';
import { useStore } from '../state/store';
import { sendFeedback } from '../lib/owner';
import { colors, fonts, type } from '../theme';
import { tr } from '../lib/i18n';

const FACES = ['😣', '😕', '🙂', '😄', '🤩'];

export function FeedbackCard() {
  const { mode } = useStore();
  const [stars, setStars] = useState<number | null>(null);
  const [words, setWords] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const ready = stars !== null || words.trim().length > 0;

  async function send() {
    setSending(true);
    setProblem(null);
    const err = mode === 'sample' ? null : await sendFeedback(stars, words.trim());
    setSending(false);
    if (err) {
      setProblem(err);
      return;
    }
    setSent(true);
    setStars(null);
    setWords('');
  }

  if (sent) {
    return (
      <Card tint={colors.tintMint} style={{ gap: 10, alignItems: 'center' }}>
        <Text style={styles.big}>💜</Text>
        <Text style={[type.heading, { textAlign: 'center' }]}>{tr('Thanks! That went straight to Orbit’s maker.')}</Text>
        <Button label={tr('Send more')} small variant="secondary" onPress={() => setSent(false)} />
      </Card>
    );
  }

  return (
    <Card tint={colors.tintLilac} style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={type.heading}>{tr('How’s Orbit working for you?')}</Text>
        <Text style={type.small}>{tr('Something broken, confusing, or something you love? Tell us.')}</Text>
      </View>
      <View style={styles.faces}>
        {FACES.map((f, i) => {
          const n = i + 1;
          const on = stars === n;
          return (
            <Pressable
              key={f}
              onPress={() => setStars(on ? null : n)}
              style={[styles.face, on && styles.faceOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tr('{0} out of 5', n)}
            >
              <Text style={[styles.faceText, stars !== null && !on && { opacity: 0.4 }]}>{f}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={words}
        onChangeText={setWords}
        placeholder={tr('A few words (optional)')}
        placeholderTextColor={colors.inkSoft}
        style={styles.input}
        multiline
        maxLength={1000}
      />
      {problem && <Text style={[type.small, { color: colors.danger }]}>{problem}</Text>}
      <Button label={sending ? tr('Sending…') : tr('Send feedback')} disabled={!ready || sending} onPress={send} />
    </Card>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 34 },
  faces: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  face: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 58,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceOn: { backgroundColor: colors.sun, transform: [{ scale: 1.08 }] },
  faceText: { fontSize: 26 },
  input: {
    minHeight: 80,
    textAlignVertical: 'top',
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
});
