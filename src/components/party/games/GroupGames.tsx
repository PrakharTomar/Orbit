// Would You Rather, Mind Meld and Secret Majority screens.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../../../state/store';
import { UNKNOWN_MEMBER } from '../../../state/types';
import { wyrQuestion } from '../../../party/content';
import { matchMoves } from '../../../party/engine';
import { majorityFor, majorityResult, meldGroups, meldPrompt, mindMeld, secretMajority } from '../../../party/games/group';
import { tr } from '../../../lib/i18n';
import { colors, fonts, type } from '../../../theme';
import { Avatar, Button } from '../../ui';
import { Choice, Entry, Hero, myStepMove, Panel, PersonRow, PointsChip, Waiting } from '../kit';
import { PartyHandle } from '../usePartySession';

function Faces({ ids, size = 24 }: { ids: string[]; size?: number }) {
  const { members } = useStore();
  return (
    <View style={styles.faces}>
      {ids.map((id) => (
        <Avatar key={id} member={members.find((x) => x.id === id) ?? UNKNOWN_MEMBER} size={size} />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Would You Rather
// ---------------------------------------------------------------------------

export function WouldYouRatherGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const [a, b] = wyrQuestion(h.ctx.code, m);
  const mine = myStepMove(h, 'pick');
  const over = r.kind === 'reveal' || r.status === 'done';
  const picks = matchMoves(h.ctx, m, 'pick');
  const total = Math.max(1, picks.length);
  const last = r.kind === 'reveal' && h.def.nextMatch(h.ctx) === null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.wyrTitle}>{tr('Would you rather…')}</Text>
      {(['a', 'b'] as const).map((side) => {
        const label = side === 'a' ? a : b;
        const who = picks.filter((p) => p.value === side).map((p) => p.user);
        if (over) {
          const share = who.length / total;
          return (
            <View key={side} style={styles.bar}>
              <View style={[styles.barFill, { width: `${share * 100}%`, backgroundColor: side === 'a' ? colors.tintPink : colors.tintSky }]} />
              <Text style={styles.barLabel}>{label}</Text>
              <View style={styles.barFoot}>
                <Faces ids={who} />
                <Text style={styles.barPct}>{Math.round(share * 100)}%</Text>
              </View>
            </View>
          );
        }
        return (
          <Choice
            key={side}
            label={label}
            tint={side === 'a' ? colors.tintPink : colors.tintSky}
            selected={mine?.value === side}
            disabled={!!mine || !r.users.includes(h.me) || h.busy}
            onPress={() => h.move('pick', side)}
          />
        );
      })}
      {!over && mine && <Waiting text={tr('Locked in! Waiting for the others…')} />}
      {r.kind === 'reveal' && r.status === 'playing' && (
        <Text style={[type.small, { textAlign: 'center' }]}>
          {last ? tr('That was the last question.') : tr('Next question in {0}s…', h.secondsLeft ?? 0)}
        </Text>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Mind Meld
// ---------------------------------------------------------------------------

export function MindMeldGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const over = r.kind === 'reveal' || r.status === 'done';
  if (r.kind === 'prompt' && r.status === 'playing') {
    return r.users.includes(h.me) ? (
      <Panel tint={colors.tintPeach}>
        <Text style={type.heading}>{tr('Write the prompt for round {0}', m)}</Text>
        <Text style={type.small}>{tr('Something everyone answers with one word, like “A street food”.')}</Text>
        <Entry placeholder={tr('Your prompt')} button={tr('Send')} maxLength={80} onSubmit={(t) => h.move('prompt', t)} />
      </Panel>
    ) : (
      <Waiting text={tr('{0} is writing the prompt…', h.nameOf(h.round.startedBy))} />
    );
  }
  const mine = myStepMove(h, 'word');
  return (
    <View style={{ gap: 12 }}>
      <Hero kicker={tr('Round {0} · one word', m)} text={meldPrompt(h.ctx, m)} />
      {!over &&
        (!r.users.includes(h.me) ? (
          <Waiting text={tr('Everyone is answering…')} />
        ) : mine ? (
          <Waiting text={tr('You said “{0}”. Waiting for the others…', mine.value)} />
        ) : (
          <Panel tint={colors.tintPeach}>
            <Text style={type.small}>{tr('Answer with the word you think the others will pick. Locked once sent!')}</Text>
            <Entry
              placeholder={tr('One word')}
              button={tr('Lock')}
              maxLength={30}
              check={(t) => (/\s/.test(t.trim()) ? tr('Just one word.') : null)}
              onSubmit={(t) => h.move('word', t)}
            />
          </Panel>
        ))}
      {over && <MeldReveal h={h} />}
    </View>
  );
}

function MeldReveal({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const groups = meldGroups(h.ctx, m);
  const scores = mindMeld.scores!(h.ctx, m);
  const answered = new Set(groups.flatMap((g) => g.users));
  const missed = h.ctx.players.filter((p) => !answered.has(p));
  const allSame = groups.length === 1 && groups[0].users.length >= 2;
  return (
    <Panel>
      {allSame && <Text style={styles.big}>{tr('🧠 Total mind meld! +3 bonus each')}</Text>}
      {groups.map((g) => (
        <View key={g.key} style={[styles.group, g.users.length >= 2 && { backgroundColor: colors.tintMint }]}>
          <Text style={styles.groupWord}>{g.word}</Text>
          <View style={styles.groupFoot}>
            <Faces ids={g.users} />
            <PointsChip n={scores[g.users[0]] ?? 0} />
          </View>
        </View>
      ))}
      {missed.length > 0 && <Text style={type.small}>{tr('No answer in time: {0}', missed.map((p) => h.nameOf(p)).join(', '))}</Text>}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Secret Majority
// ---------------------------------------------------------------------------

export function SecretMajorityGame({ h }: { h: PartyHandle }) {
  const r = h.ctx.round;
  const m = r.match;
  const over = r.kind === 'reveal' || r.status === 'done';
  if (r.kind === 'question' && r.status === 'playing') {
    return r.users.includes(h.me) ? <QuestionForm h={h} /> : <Waiting text={tr('{0} is writing the question…', h.nameOf(h.round.startedBy))} />;
  }
  const q = majorityFor(h.ctx, m);
  return (
    <View style={{ gap: 12 }}>
      <Hero kicker={r.kind === 'predict' ? tr('Step 1 · predict the crowd') : r.kind === 'vote' ? tr('Step 2 · your own vote') : tr('Results')} text={q.q} />
      {!over && r.kind === 'predict' && <Predict h={h} options={q.options} />}
      {!over && r.kind === 'vote' && <Vote h={h} options={q.options} />}
      {over && <MajorityReveal h={h} />}
    </View>
  );
}

function QuestionForm({ h }: { h: PartyHandle }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '', '', '']);
  const filled = opts.map((o) => o.trim()).filter(Boolean);
  const ok = q.trim().length > 3 && filled.length >= 2 && new Set(filled.map((o) => o.toLowerCase())).size === filled.length;
  return (
    <Panel tint={colors.tintPeach}>
      <Text style={type.heading}>{tr('Write the question for round {0}', h.ctx.round.match)}</Text>
      <TextInput value={q} onChangeText={setQ} maxLength={120} placeholder={tr('Your question')} placeholderTextColor={colors.inkSoft} style={styles.input} />
      {opts.map((o, i) => (
        <TextInput
          key={i}
          value={o}
          onChangeText={(t) => setOpts((all) => all.map((x, j) => (j === i ? t : x)))}
          maxLength={40}
          placeholder={i < 2 ? tr('Answer {0}', i + 1) : tr('Answer {0} (optional)', i + 1)}
          placeholderTextColor={colors.inkSoft}
          style={styles.input}
        />
      ))}
      <Button label={tr('Send question')} disabled={!ok || h.busy} onPress={() => h.move('question', JSON.stringify({ q: q.trim(), options: filled }))} />
    </Panel>
  );
}

function Predict({ h, options }: { h: PartyHandle; options: string[] }) {
  const mine = myStepMove(h, 'predict');
  const [choice, setChoice] = useState<number | null>(null);
  const [count, setCount] = useState(1);
  const players = h.ctx.players.length;
  if (!h.ctx.round.users.includes(h.me)) return <Waiting text={tr('Everyone is predicting…')} />;
  if (mine) {
    return <Waiting text={tr('Prediction locked: “{0}” with {1} votes. Waiting for the others…', options[Number(mine.value)] ?? '?', mine.num ?? 0)} />;
  }
  return (
    <Panel tint={colors.tintPeach}>
      <Text style={type.heading}>{tr('Which answer will get the most votes?')}</Text>
      {options.map((o, i) => (
        <Choice key={i} label={o} selected={choice === i} onPress={() => setChoice(i)} />
      ))}
      <Text style={type.bodyStrong}>{tr('How many votes will it get? (bonus point if exact)')}</Text>
      <View style={styles.stepper}>
        <Pressable onPress={() => setCount((c) => Math.max(1, c - 1))} accessibilityRole="button" accessibilityLabel={tr('Fewer')} style={styles.stepBtn}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>{count}</Text>
        <Pressable onPress={() => setCount((c) => Math.min(players, c + 1))} accessibilityRole="button" accessibilityLabel={tr('More')} style={styles.stepBtn}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
        <Text style={type.small}>{tr('of {0} players', players)}</Text>
      </View>
      <Button label={tr('Lock prediction')} disabled={choice === null || h.busy} onPress={() => choice !== null && h.move('predict', String(choice), null, count)} />
    </Panel>
  );
}

function Vote({ h, options }: { h: PartyHandle; options: string[] }) {
  const mine = myStepMove(h, 'vote');
  if (!h.ctx.round.users.includes(h.me)) return <Waiting text={tr('Everyone is voting…')} />;
  return (
    <Panel tint={colors.tintSky}>
      <Text style={type.heading}>{mine ? tr('Vote locked. Waiting for the others…') : tr('Now vote for your own favourite')}</Text>
      <Text style={type.small}>{tr('Not your prediction: what you really pick.')}</Text>
      {options.map((o, i) => (
        <Choice key={i} label={o} selected={mine?.value === String(i)} disabled={!!mine || h.busy} onPress={() => h.move('vote', String(i))} />
      ))}
    </Panel>
  );
}

function MajorityReveal({ h }: { h: PartyHandle }) {
  const m = h.ctx.round.match;
  const { q, counts, winners, top } = majorityResult(h.ctx, m);
  const votes = matchMoves(h.ctx, m, 'vote');
  const predictions = matchMoves(h.ctx, m, 'predict');
  const scores = secretMajority.scores!(h.ctx, m);
  return (
    <View style={{ gap: 12 }}>
      <Panel>
        {q.options.map((o, i) => {
          const share = top ? counts[i] / Math.max(1, ...counts) : 0;
          const win = winners.includes(i);
          return (
            <View key={i} style={{ gap: 4 }}>
              <View style={styles.voteHead}>
                <Text style={[type.bodyStrong, { flex: 1 }]}>
                  {win ? '👑 ' : ''}
                  {o}
                </Text>
                <Text style={styles.voteCount}>{counts[i]}</Text>
              </View>
              <View style={styles.voteTrack}>
                <View style={[styles.voteFill, { width: `${share * 100}%`, backgroundColor: win ? colors.sun : colors.violetSoft }]} />
              </View>
              <Faces ids={votes.filter((v) => v.value === String(i)).map((v) => v.user)} size={20} />
            </View>
          );
        })}
        {winners.length > 1 && <Text style={type.small}>{tr('A tie! Predicting any of the tied answers counts.')}</Text>}
        {!top && <Text style={type.small}>{tr('Nobody voted, so nobody scores this round.')}</Text>}
      </Panel>
      <Panel>
        <Text style={type.heading}>{tr('Predictions')}</Text>
        {predictions.length === 0 && <Text style={type.body}>{tr('No predictions this round.')}</Text>}
        {predictions.map((p) => (
          <PersonRow
            key={p.id}
            id={p.user}
            h={h}
            note={tr('“{0}” with {1} votes', q.options[Number(p.value)] ?? '?', p.num ?? 0)}
            right={<PointsChip n={scores[p.user] ?? 0} />}
          />
        ))}
      </Panel>
    </View>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  wyrTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, textAlign: 'center' },
  bar: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.card, padding: 12, gap: 6 },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  barLabel: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  barFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barPct: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  big: { fontFamily: fonts.display, fontSize: 18, color: colors.ink, textAlign: 'center' },
  group: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, padding: 10, gap: 6, backgroundColor: colors.paper },
  groupWord: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  groupFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: {
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.paper,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  stepText: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  stepValue: { fontFamily: fonts.display, fontSize: 26, color: colors.ink, minWidth: 30, textAlign: 'center' },
  voteHead: { flexDirection: 'row', alignItems: 'center' },
  voteCount: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  voteTrack: { height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden', backgroundColor: colors.card },
  voteFill: { height: '100%' },
});

