// How Well Do You Know Me: today's featured friend, and their real answers to past daily questions
// mixed with everyone else's. Pick theirs.
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../state/store';
import { colors, type } from '../../theme';
import { Avatar, Button } from '../ui';
import { gameStyles, useMembers } from './shared';

export function KnowMe() {
  const { gameState, me, members, playEntry, busy } = useStore();
  const { quiz, entries } = gameState;
  const { byId } = useMembers();

  if (!quiz || quiz.questions.length === 0) {
    return (
      <Text style={[type.body, { marginTop: 6 }]}>
        This quiz is built from your daily-question answers, and there aren’t enough yet. Answer tonight’s question and it’ll be ready next time.
      </Text>
    );
  }

  const star = byId(quiz.featuredId);
  const total = quiz.questions.length;

  // The featured member sees how well friends know them.
  if (quiz.featuredId === me.id) {
    const played = entries.some((e) => e.gameId === 'know-me' && e.memberId === me.id);
    const scores = members
      .filter((m) => m.id !== me.id)
      .map((m) => ({
        m,
        n: entries.filter((e) => e.gameId === 'know-me' && e.memberId === m.id && e.value === me.id).length,
        tried: entries.some((e) => e.gameId === 'know-me' && e.memberId === m.id),
      }))
      .filter((s) => s.tried)
      .sort((a, b) => b.n - a.n);
    return (
      <View style={{ marginTop: 6, gap: 10 }}>
        <Text style={gameStyles.big}>Today’s quiz is about you!</Text>
        <Text style={type.body}>Friends are picking your answers from {total} past questions. Here’s how well they know you.</Text>
        {scores.length === 0 && <Text style={type.small}>Nobody has played yet.</Text>}
        {scores.map(({ m, n }) => (
          <View key={m.id} style={gameStyles.row}>
            <Avatar member={m} size={30} />
            <Text style={[type.bodyStrong, { flex: 1 }]}>{m.name}</Text>
            <Text style={type.bodyStrong}>
              {n}/{total}
            </Text>
          </View>
        ))}
        {!played && (
          <Button
            label="Take the hot seat"
            small
            disabled={busy}
            onPress={() => playEntry({ gameId: 'know-me', cell: 0, value: 'featured', toast: '+10  You’re in the hot seat!' })}
            style={{ alignSelf: 'flex-start' }}
          />
        )}
      </View>
    );
  }

  const picks = new Map(entries.filter((e) => e.gameId === 'know-me' && e.memberId === me.id).map((e) => [e.cell, e.value]));
  const current = quiz.questions.findIndex((_, i) => !picks.has(i));
  const right = quiz.questions.filter((_, i) => picks.get(i) === quiz.featuredId).length;

  return (
    <View style={{ marginTop: 6, gap: 12 }}>
      <View style={gameStyles.row}>
        <Avatar member={star} size={40} />
        <Text style={[type.body, { flex: 1 }]}>
          Today’s quiz is about <Text style={type.bodyStrong}>{star.name}</Text>. Pick their real answer.
        </Text>
      </View>

      {quiz.questions.map((q, i) => {
        const pick = picks.get(i);
        if (pick === undefined && i !== current) return null;
        return (
          <View key={q.day} style={{ gap: 8 }}>
            <Text style={type.small}>
              Question {i + 1} of {total}
            </Text>
            <Text style={type.bodyStrong}>{q.question}</Text>
            {q.options.map((o) => {
              const isStar = o.memberId === quiz.featuredId;
              const chosen = pick === o.memberId;
              return (
                <Pressable
                  key={o.memberId}
                  disabled={pick !== undefined || busy}
                  onPress={() =>
                    playEntry({ gameId: 'know-me', cell: i, value: o.memberId, toast: picks.size === 0 ? '+10  Quiz started!' : undefined })
                  }
                  style={[gameStyles.option, pick !== undefined && isStar && gameStyles.optionRight, chosen && !isStar && gameStyles.optionWrong]}
                  accessibilityRole="button"
                >
                  <Text style={type.body}>{o.body}</Text>
                  {pick !== undefined && (isStar || chosen) && (
                    <Text style={[type.small, { color: colors.ink }]}>{isStar ? `${star.name}’s answer` : `${byId(o.memberId).name}’s answer`}</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        );
      })}

      {current < 0 && (
        <Text style={gameStyles.big}>
          You got {right} of {total}. {right === total ? 'Best friend energy.' : right === 0 ? 'Do you even know them?' : 'Not bad.'}
        </Text>
      )}
    </View>
  );
}
